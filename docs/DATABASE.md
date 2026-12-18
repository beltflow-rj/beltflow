# Modelo de dados

## Estado implementado (Sprint 01)
Migration: `supabase/migrations/20261218000100_foundation.sql`. Seed sintético: `supabase/seed.sql`. Testes: `supabase/tests/database/00–05` (pgTAP, 56 asserções).

### Tabelas
| Tabela | Colunas principais | Acesso (authenticated) |
|---|---|---|
| `profiles` | `id` (= auth.users.id), `full_name` | SELECT próprio e de colegas de academia; UPDATE só `full_name` do próprio |
| `academies` | `id`, `name`, `slug` (único, `^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$`), `status` (`active`/`suspended`), `created_by` | SELECT se membro ativo ou Super Admin; UPDATE só `name` por owner/admin |
| `academy_memberships` | `academy_id`, `user_id`, `role` (`owner`/`admin`/`instructor`/`financial`), `status` (`active`/`suspended`/`removed`), `permissions text[]` (lista fechada: `graduation.approve`), `invited_by` | SELECT pela equipe da academia (removidos só para owner/admin); escrita **somente via RPC** |
| `academy_invitations` | `academy_id`, `email` (minúsculo), `role`, `token_hash` (SHA-256), `expires_at` (7 dias), `accepted_at/by`, `revoked_at` | SELECT por owner/admin, **sem** a coluna `token_hash`; escrita via RPC |
| `platform_admins` | `user_id` | Nenhum acesso direto; concessão só por SQL administrativo (auditado) |
| `audit_logs` | `academy_id`, `actor_id`, `action`, `entity`, `entity_id`, `old_data`, `new_data` (sem `token_hash`) | SELECT por owner/admin da academia; plataforma (academy_id nulo) por Super Admin; escrita só por trigger |

Restrições: uma membership por (academia, usuário); **um único owner ativo por academia** (índice parcial); um convite pendente por (academia, e-mail). `updated_at` por trigger. Perfil criado automaticamente no cadastro (`on_auth_user_created`).

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| Função | Quem pode | Observações |
|---|---|---|
| `create_academy(name, slug, owner_email)` | Super Admin | Cria academia + convite de owner; devolve o token em claro uma única vez |
| `create_invitation(academy_id, email, role)` | owner (admin/instructor/financial); admin (instructor/financial) | Bloqueia membro já ativo e convite pendente duplicado |
| `revoke_invitation(id)` | quem poderia criar aquele convite | |
| `get_invitation_preview(token)` | autenticado com o token | Nome da academia, papel, e-mail mascarado, status |
| `accept_invitation(token)` | usuário com **e-mail confirmado igual** ao do convite | Uso único; reativa vínculo removido; devolve o slug |
| `change_member_role(membership_id, role)` | owner/admin conforme matriz | Não altera a si mesmo, não altera owner, não promove a owner |
| `remove_member(membership_id)` | owner/admin conforme matriz | Soft delete (`status = removed`); acesso cai imediatamente |
| `is_platform_admin()` | autenticado | |

Auxiliares em schema `private` (não exposto na API): `is_academy_member`, `has_academy_role`, `shares_academy_with`, `can_manage_role`, `actor_role`, `current_user_email`, `audit_row`, `handle_new_user`.

### Matriz de gestão de papéis
| Ator \ alvo | admin | instructor | financial | owner |
|---|---|---|---|---|
| owner | ✅ | ✅ | ✅ | ❌ |
| admin | ❌ | ✅ | ✅ | ❌ |
| instructor / financial | ❌ | ❌ | ❌ | ❌ |

Transferência de propriedade: fluxo dedicado futuro (não existe na Sprint 01).

### Decisões de modelagem (auditoria A1–A10)
- A1: nomes de colunas em inglês (`amount_cents`, `reference_month`, `due_date` nas próximas sprints).
- A3: aluno terá cadastro próprio (`students`) com `profile_id` opcional; o enum de papéis é só de equipe. Aluno/responsável entram nas Sprints 02/07.
- A4/D6: ver tabela acima. A5: `platform_admins`. A6: auditoria por trigger desde já. A7: tabelas globais (`championships`, `platform_plans`) — leitura autenticada, escrita só Super Admin (quando criadas). A8: vínculo de responsável criado pela equipe e aceito por convite. A9: templates de faixas copiados para a academia (validar com o mestre). A10: D5.
- Status `suspended` da academia ainda não bloqueia acesso (entra com a cobrança da plataforma, Sprint 09).

### Configuração relevante (`supabase/config.jsonc`)
`auto_expose_new_tables = false` (grants explícitos), confirmação de e-mail obrigatória, senha ≥ 10 com letras e dígitos, troca de senha exige sessão recente, redirects permitidos apenas para `/auth/confirm`. **Replicar no projeto remoto** (ver `DEPLOYMENT.md`).

## Estado implementado (Sprint 02)
Migrations:
- `supabase/migrations/20261219000100_students.sql`: tabelas, RLS, RPCs e Storage.
- `supabase/migrations/20261219000200_guardian_create_and_link.sql`: a RPC `create_and_link_guardian`, para cadastrar e vincular o responsável na mesma transação.
- `supabase/migrations/20261219000300_security_hardening.sql`: correções da revisão de segurança (ver "Endurecimento" abaixo).

Extensões novas: `unaccent` e `pg_trgm` (schema `extensions`). Testes: `supabase/tests/database/06–11` (pgTAP; o total do projeto está no relatório da sprint).

### Tabelas
| Tabela | Colunas principais | Acesso (authenticated) |
|---|---|---|
| `academy_settings` | `academy_id` (PK), `timezone` (lista fechada com os 16 fusos do Brasil, padrão `America/Sao_Paulo`), `phone`, `city`, `state` (UF) | SELECT por membros da academia; escrita só pela RPC `update_academy_settings`. Nasce junto com a academia (trigger) |
| `academy_counters` | `academy_id`, `next_registration` | Nenhum acesso direto; só `create_student` usa, com lock de linha |
| `students` | `full_name`, `search_name` (sem acento, por trigger), `birth_date` (≥ 1900-01-01), `email`, `phone`, `status`, `registration_number` (único por academia, nunca reaproveitado), `enrolled_on`, `declared_belt`, `declared_degree` (0–10), `photo_path`, `data_notice_version`, `data_notice_confirmed_by`, `data_notice_confirmed_at`, `archived_at`, `profile_id` (nulo até o portal) | SELECT por membros da academia, todas as colunas (inclusive o financeiro, ver `SECURITY.md`); escrita só por RPC |
| `student_status_events` | `from_status`, `to_status`, `reason` (≤ 280), `changed_by`, `changed_at` | SELECT por membros; **imutável**: trigger recusa UPDATE e DELETE, inclusive de funções privilegiadas |
| `student_notes` | `body` (1–2000), `author_id`, `created_at` | SELECT só por owner, admin e instructor (**o financeiro não lê**); escrita por RPC |
| `guardians` | `full_name`, `search_name`, `email`, `phone` (exige pelo menos um dos dois), `profile_id` (nulo até o portal) | SELECT por membros; escrita por RPC |
| `student_guardians` | `relationship`, `is_legal_guardian`, `linked_by`, `linked_at` | SELECT por membros; escrita por RPC. FKs compostas `(academy_id, student_id)` e `(academy_id, guardian_id)` impedem vínculo entre academias, mesmo por SQL direto |
| `instructors` | `full_name`, `belt`, `degree`, `active`, `membership_id` (opcional, único, FK composta com a academia) | SELECT por membros; escrita por RPC (owner e admin) |

- **Enums:** `student_status` (`experimental`, `active`, `on_leave`, `inactive`, `cancelled`), `guardian_relationship` (`mother`, `father`, `legal_guardian`, `grandparent`, `other`) e `belt_color` (20 faixas adulto e infantil, padrão IBJJF).
- **Ajuste na fundação:** `academy_memberships` ganhou `unique (academy_id, id)`, base da FK composta dos professores.
- **Índices:** `students (academy_id, status)` parcial sem arquivados; GIN trigram em `students.search_name` e `guardians.search_name`; eventos por aluno e por academia; observações por aluno.
- **Auditoria:** `academy_settings`, `students`, `guardians`, `student_guardians` e `instructors` entram no `audit_row`.

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| Função | Quem pode | Regras |
|---|---|---|
| `update_academy_settings(academy_id, name, timezone, phone, city, state)` | owner, admin | também renomeia a academia |
| `create_student(academy_id, ...)` | owner, admin, instructor | status inicial só `experimental` ou `active`; nascimento não futuro (no fuso da academia); menor não entra ativo; ciência obrigatória; matrícula sequencial sem corrida; grava o evento "Cadastro" |
| `update_student(student_id, ...)` | owner, admin, instructor | mesmas regras de data; um aluno ativo não pode virar menor sem responsável legal |
| `change_student_status(student_id, to, reason)` | owner, admin, instructor | professor não cancela nem reativa cancelado; arquivado não muda; status igual é recusado; menor só fica ativo com responsável legal; grava o evento |
| `set_student_archived(student_id, archived)` | owner, admin | arquivar preserva o histórico; não há exclusão física pela interface |
| `set_student_photo(student_id, path)` | owner, admin, instructor | o caminho precisa começar com `academy_id/student_id/` |
| `add_student_note(student_id, body)` | owner, admin, instructor | |
| `create_guardian(academy_id, ...)` e `update_guardian(guardian_id, ...)` | owner, admin, instructor | |
| `create_and_link_guardian(student_id, name, email, phone, relationship, is_legal)` | owner, admin | cria o responsável na academia do aluno e o vincula na mesma transação: se o vínculo falhar, nada fica gravado (sem responsável órfão nem duplicado numa nova tentativa). É a RPC usada pela ficha do aluno |
| `link_guardian(student_id, guardian_id, relationship, is_legal)` | owner, admin | responsável de outra academia é tratado como inexistente; vínculo duplicado é recusado |
| `unlink_guardian(student_id, guardian_id)` | owner, admin | não remove o único responsável legal de um menor ativo |
| `save_instructor(academy_id, instructor_id, ...)` | owner, admin | o membro ligado precisa estar ativo na mesma academia; um membro por professor |

- **Auxiliares novos em `private`:** `normalize_search`, `set_search_name`, `academy_timezone`, `today_in`, `is_minor`, `has_legal_guardian`, `require_role`, `init_academy_rows`, `forbid_change`, `photo_academy`.
- **Erros de negócio** (chaves traduzidas em `src/lib/errors.ts`, conferidas por teste unitário): `minor_requires_guardian`, `birth_date_in_future`, `data_notice_required`, `status_unchanged`, `student_archived`, `invalid_initial_status`, `already_linked`, `invalid_photo_path`, `immutable_record`, além de `forbidden`, `not_found` e `not_authenticated`.

### Endurecimento (migration `20261219000300_security_hardening.sql`)
- **Motivo do status:** `authenticated` lê todas as colunas de `student_status_events`, menos `reason` (privilégio por coluna). O motivo sai pela RPC `student_status_reasons(student_id)`, só para owner, admin e instructor.
- **`set_student_photo` devolve o caminho anterior** (lido sob `FOR UPDATE`), para a ação apagar o arquivo exato. Ela também exige três coisas:
  - o padrão `academia/aluno/<uuid>.(jpg|png|webp)`;
  - que o objeto exista no bucket;
  - que um menor tenha responsável legal (`minor_photo_requires_guardian`).
- **Storage:**
  - sem policy de UPDATE: não dá para sobrescrever nem fazer upsert;
  - o INSERT exige nome no padrão e um aluno existente na academia;
  - o DELETE recusa a foto atual de um aluno, que só muda pela RPC.
  - Auxiliares: `private.photo_student`, `private.photo_student_exists`, `private.is_current_student_photo`. Índice parcial `students_photo_path_idx`.
- **`save_instructor`:** só liga acessos de owner, admin ou instructor.
- **CHECKs novos:**
  - e-mail estrito, só minúsculas e até 254 caracteres, em alunos e responsáveis;
  - versão do texto de ciência em formato curto;
  - grau só com faixa, em alunos e professores;
  - `enrolled_on >= birth_date`.
- **Seed:** telefones fictícios com DDD 20 (não atribuído no Brasil).

### Storage
- Bucket **privado** `student-photos`: até 2 MB, só JPEG, PNG ou WebP (defesa em profundidade). O app aceita até 900 KB e grava sempre JPEG de no máximo 800 px, regravado no servidor e sem metadados (ADR-0009).
- Caminho `academy_id/student_id/<uuid>.<ext>`. As policies de SELECT, INSERT, UPDATE e DELETE liberam só owner, admin e instructor da academia do primeiro segmento do caminho.
- A aplicação exibe a foto por URL assinada de 5 minutos e apaga o arquivo antigo ao trocar ou remover.

### Seed de demonstração (100% fictício)
"Academia Demo" (`/app/academia-demo`) com dono, admin, professor e financeiro (`demo.*@beltflow.test`), 3 professores, 30 alunos (21 ativos; 10 menores, cada um com responsável legal) e os eventos iniciais de status. Os e-mails do seed não repetem os dos testes pgTAP.

## Planejamento original (proposta para as próximas sprints)
Já implementadas na Sprint 02, com os nomes e colunas acima: `academy_settings`, `students`, `guardians`, `student_guardians` e `instructors`.

UUIDs, created_at/updated_at quando aplicável, chaves estrangeiras, índices por academy_id e consultas, restrições de unicidade. Entidades privadas de academia possuem academy_id; referências entre entidades devem impedir associação cruzada por FK composta ou mecanismo equivalente. Histórico financeiro e graduação não deve ser sobrescrito silenciosamente.

| Tabela | Campos/relações essenciais |
|---|---|
| academy_settings | academy_id, timezone, branding, regras |
| branches | academy_id, nome, endereço |
| students | academy_id, profile_id opcional, nome, nascimento, status, matrícula |
| guardians | academy_id, profile_id opcional, contatos |
| student_guardians | academy_id, student_id, guardian_id, vínculo verificado |
| instructors | academy_id, membership_id |
| classes | academy_id, branch_id, instructor_id, nome |
| class_schedules | academy_id, class_id, dia, horário |
| class_sessions | academy_id, class_id, início, status |
| enrollments | academy_id, student_id, class_id, vigência |
| attendance | academy_id, session_id, student_id, status, registrado_por; único sessão/aluno |
| belt_systems | academy_id, nome, categoria |
| belt_levels | academy_id, system_id, faixa, grau, ordem |
| graduation_rules | academy_id, belt_level_id, critérios versionados |
| graduations | academy_id, student_id, belt_level_id, data, approved_by, motivo |
| evaluation_criteria | academy_id, nome, escala |
| technical_evaluations | academy_id, student_id, criterion_id, nota, professor, data |
| membership_plans | academy_id, nome, valor_centavos |
| student_subscriptions | academy_id, student_id, plan_id, vigência |
| invoices | academy_id, subscription_id, competência, vencimento, valor, status |
| payments | academy_id, invoice_id, valor, data, referência, registrado_por |
| certificate_templates | academy_id, versão, configuração |
| certificates | academy_id, graduation_id, template_version, snapshot, arquivo, token público opcional |
| championships | evento, organizador, data, local, URL oficial, status |
| competition_entries | academy_id, championship_id, student_id, categoria |
| competition_results | academy_id, entry_id, resultado |
| academy_websites | academy_id, conteúdo, slug, publicado |
| leads | academy_id, contato, status, origem |
| lead_activities | academy_id, lead_id, ação, data |
| notifications | academy_id, destinatário, tipo, status |
| automation_rules | academy_id, tipo, configuração, ativo |
| automation_runs | academy_id, rule_id, dedupe_key, resultado |
| platform_plans | nome, preço, limites |
| platform_subscriptions | academy_id, plan_id, status, provedor |
| consents | academy_id, titular/responsável, finalidade, versão, data, revogação |

Implementar somente tabelas necessárias por sprint. Definir transações para graduação e emissão, reconciliação de pagamentos, cancelamento/estorno, regras de competência e índices após análise. Não guardar informações médicas sem necessidade. Seed exclusivamente sintético.
