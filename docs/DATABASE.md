# Modelo de dados

## Estado implementado (Sprint 01)
Migration: `supabase/migrations/20261218000100_foundation.sql`. Seed sintético: `supabase/seed.sql`. Testes: `supabase/tests/database/*.sql` (pgTAP, 55 asserções).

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

## Planejamento original (proposta para as próximas sprints)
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
