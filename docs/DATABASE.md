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
| `audit_logs` | `academy_id`, `actor_id`, `action`, `entity`, `entity_id`, `old_data`, `new_data` (sem `token_hash`) | **Sem SELECT direto desde a Sprint 06b** (grant e policy removidos; RLS ligada sem policy). Leitura só pela RPC `audit_feed` (dono; Super Admin com academia nula). Escrita só por trigger |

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
- Status `suspended` da academia: desde a Sprint 09a é **somente leitura** (guarda de escrita `private.require_writable_academy`; ver a seção 09a). Ele acompanha a assinatura da BeltFlow (`suspended` ou `cancelled`).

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

## Estado implementado (Sprint 03)
Migration: `supabase/migrations/20261220000100_classes_attendance.sql` (tipos, tabelas, RLS, RPCs). Decisões D-S3-1 a D-S3-10 em `DECISIONS.md`. Os testes pgTAP da sprint ficam em `supabase/tests/database/`; o total está no relatório da sprint.

### Tabelas
| Tabela | Colunas principais | Acesso (authenticated) |
|---|---|---|
| `classes` (turmas) | `name` (2–80, único entre as turmas não arquivadas da academia, sem diferenciar maiúsculas nem espaços nas pontas), `audience` (`kids`, `adults`, `all`), `min_age` e `max_age` (0–99, mínimo ≤ máximo), `default_instructor_id`, `capacity` (1–500, só informativa, D-S3-8), `archived_at`, `created_by` | SELECT por membros da academia, inclusive o financeiro; escrita só por RPC. **Arquivada = inativa** (não há coluna `active`) |
| `class_schedules` (grade semanal) | `class_id`, `weekday` (0–6, **0 = domingo**, como `extract(dow)` e `getUTCDay()`), `starts_at` (`time` na hora **local** da academia, minuto cheio, antes de 24:00), `duration_minutes` (15–300), `active` | SELECT por membros; escrita só por `save_class`. Um horário por turma, dia e hora. O horário que sai da grade é **desativado, nunca apagado**, para as aulas guardarem de onde vieram |
| `class_enrollments` (aluno na turma) | `class_id`, `student_id`, `starts_on`, `ends_on` (último dia matriculado, inclusive), `enrolled_by`, `ended_by` | SELECT por membros; escrita por `enroll_student` e `unenroll_student`. **Uma matrícula aberta** por aluno e turma (índice parcial `class_enrollments_open_unique`); o histórico fica |
| `class_sessions` (aula) | `class_id`, `schedule_id` (nulo = aula extra), `session_date` (data local), `starts_at` (`timestamptz`), `duration_minutes`, `instructor_id`, `status` (`open`, `closed`, `cancelled`), `opened_by/at`, `closed_by/at`, `cancelled_by/at`, `cancel_reason` (3–300) | SELECT por membros; escrita por RPC. **Uma aula por turma e início** (`unique (class_id, starts_at)`) **e uma por horário da grade e data local** (índice parcial `class_sessions_schedule_date_unique`, que não depende do fuso), criada na hora em que a chamada é aberta (D-S3-5). Motivo obrigatório se, e só se, cancelada |
| `attendance` (presença) | `session_id`, `student_id`, `status` (`present`, `absent`, `excused`), `drop_in` (avulso), `recorded_by`, `recorded_at`, `id` (identifica a linha na auditoria) | SELECT só por owner, admin e instructor: **o financeiro não lê o detalhe** (D-S3-10). Escrita por RPC. **Chave primária `(session_id, student_id)`: um registro por aluno e aula.** Avulso só pode estar presente (`attendance_drop_in_present`, vale até para SQL direto) |

- **Enums:** `class_audience` (`kids`, `adults`, `all`), `session_status` (`open`, `closed`, `cancelled`) e `attendance_status` (`present`, `absent`, `excused`).
- **Isolamento:** chaves compostas `(academy_id, ...)` em todas as referências (turma, horário, professor, aluno e aula). Um vínculo entre academias é recusado pelo banco, mesmo por SQL direto. Turmas, grade, matrículas e aulas têm `unique (academy_id, id)`; `attendance` tem `unique (id)`, porque nada a referencia.
- **CHECKs com nome explícito** (o teste unitário db-mirror lê os nomes), por exemplo `classes_name_length`, `class_schedules_whole_minute`, `class_enrollments_date_order` e `class_sessions_cancel_consistency`.
- **Matrícula que cobre o dia D:** `starts_on <= D` e (`ends_on` nulo ou `ends_on >= D`). Rematricular no mesmo dia pode sobrepor linhas, então a pergunta "estava matriculado em D?" é sempre feita com `EXISTS`, nunca com join.
- **Índices:** nome único da turma (parcial, sem arquivadas); grade ativa por academia e dia da semana; matrículas abertas por aluno e todas as matrículas por turma e aluno; aulas por academia e data, por turma e início e (único, parcial) por horário da grade e data; presenças por aluno e por academia.
- **Auditoria:** as cinco tabelas entram no `audit_row`. Corrigir uma presença depois de a chamada fechar fica registrado: quem mudou, quando, o antes e o depois. A grade (`save_class`) e as presenças (`record_attendance`) só são regravadas quando mudam de fato, sem linhas de auditoria repetidas.

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| Função | Quem pode | Regras |
|---|---|---|
| `save_class(academy_id, class_id, name, audience, min_age, max_age, default_instructor_id, capacity, schedules)` | owner, admin | `class_id` nulo cria; senão edita (turma arquivada: `class_archived`). Professor padrão ativo e da mesma academia. Nome repetido: `class_name_taken`, inclusive com dois gestores gravando ao mesmo tempo. `schedules` é uma lista JSON de até 28 itens `{"weekday": 0-6, "starts_at": "HH:MM", "duration_minutes": 15-300}`, sem chave a mais e sem dia e hora repetidos (senão, `invalid_schedule`). Substitui a grade ativa numa transação: os horários enviados ficam ativos e os outros são desativados |
| `set_class_archived(class_id, archived)` | owner, admin | Arquivar de novo mantém a data do primeiro arquivamento. Desarquivar com o nome já em uso: `class_name_taken` |
| `enroll_student(class_id, student_id, starts_on default null)` | owner, admin, instructor (D-S3-2); data anterior a hoje só owner e admin (D-10c-1) | Turma arquivada: `class_archived`. Aluno da mesma academia, não arquivado e `experimental`, `active` ou `on_leave` (senão, `student_not_eligible`). Matrícula aberta repetida: `already_enrolled`. Sem `starts_on` (ou com hoje), começa hoje, no fuso da academia. **Sprint 10c:** com data anterior, só dono e admin (`enrollment_backdate_forbidden`), até 30 dias e nunca no futuro (`enrollment_start_out_of_range`), nunca antes de `students.enrolled_on` (`enrollment_before_student`) nem até o último dia de uma matrícula anterior na mesma turma (`enrollment_overlaps_previous`); não grava falta nas aulas já fechadas (D-10c-2). A faixa etária **não bloqueia** (D-S3-6). O caminho retroativo trava as matrículas do aluno na turma (`FOR UPDATE`) antes de conferir a sobreposição, para não correr com um "Remover da turma" simultâneo. Migrations `20261231000300_enrollment_backdate.sql` e `000400_enrollment_backdate_review.sql`, pgTAP 46 e 47 |
| `unenroll_student(class_id, student_id)` | owner, admin, instructor | Sem matrícula aberta: `not_enrolled`. `ends_on` = hoje, no fuso da academia |
| `open_session(class_id, schedule_id, session_date, start_time, duration_minutes)` | owner, admin, instructor | **Idempotente:** abrir de novo, ou em dois celulares ao mesmo tempo, devolve a mesma aula, qualquer que seja o status dela. O horário da grade vale pela data local: se o fuso da academia mudar, o mesmo horário na mesma data continua sendo a mesma aula; a aula extra vale pelo instante de início. Data obrigatória, finita e de 2000-01-01 em diante (`invalid_session`) e não futura (`session_in_future`). Com `schedule_id`: horário da turma, ativo (`schedule_inactive`) e do mesmo dia da semana (`schedule_weekday_mismatch`); hora e duração vêm da grade. Sem ele (aula extra): hora em minuto cheio, antes de 24:00, e duração de 15 a 300 (`invalid_session`). O início é a hora local convertida pelo fuso da academia. O professor responsável é o padrão da turma, se ainda estiver ativo |
| `record_attendance(session_id, entries)` | owner, admin, instructor | `entries`: lista JSON de 1 a 300 itens `{"student_id": uuid, "status": "present" \| "absent" \| "excused" \| null}`, sem aluno repetido (`invalid_attendance`). `null` apaga a marcação. Aluno da academia; marcação **nova** só para aluno não arquivado e `experimental`, `active` ou `on_leave` (`student_not_eligible`). Corrigir ou apagar uma marcação que já existe vale para qualquer aluno, inclusive quem foi cancelado, inativado ou arquivado depois da aula. O `drop_in` é calculado no banco (sem matrícula cobrindo a data da aula) e o avulso só pode ser marcado presente. Recusa aula cancelada e aula futura. Vale também com a chamada fechada (correção). Devolve quantas linhas mudaram |
| `close_session(session_id)` | owner, admin, instructor | Lança falta para quem estava matriculado na data, `experimental` ou `active`, não arquivado e sem marcação. **Aluno trancado (`on_leave`) não leva falta.** Já fechada: devolve 0. Devolve quantas faltas criou |
| `cancel_session(session_id, reason)` | owner, admin, instructor | Motivo de 3 a 300 caracteres (`reason_required`). Não cancela aula fechada (`session_closed`) nem aula com marcações (`session_has_attendance`). Já cancelada: não faz nada |
| `set_session_instructor(session_id, instructor_id)` | owner, admin, instructor | Nulo tira o professor; senão, professor ativo da mesma academia (D-S3-9). Não vale para aula cancelada |
| `student_attendance_summary(student_id, from, to)` | owner, admin, instructor, financial | Devolve `present`, `absent` e `excused` do aluno em aulas não canceladas do período, mais o percentual `rate` (ver Frequência, abaixo). Período obrigatório, com datas finitas, `from <= to` e `to - from` de no máximo 366 dias (`invalid_period`). Dono, admin e professor escolhem o período e recebem as contagens. O **financeiro recebe só o `rate`** (as contagens vêm nulas) e **só pede os últimos 30 dias até hoje** (outro período: `forbidden`), porque com o período à escolha o número remontaria a chamada dia a dia. É o único jeito de o financeiro ver a frequência (só o percentual, D-S3-10) |

- **Janela do professor (D-S3-4):** o professor só abre, marca, corrige, fecha, cancela ou troca o professor de uma aula até **48 horas depois do fim dela** (`starts_at` + duração + 48 h); depois disso, `correction_window_expired`. Dono e admin não têm janela. A regra está no auxiliar `private.session_window_open`, que só roda dentro das RPCs e não é executável pelo `authenticated`. Ela é espelhada em `canEditSession` (TypeScript).
- **Concorrência:** `record_attendance`, `close_session`, `cancel_session` e `set_session_instructor` travam a linha da aula (`FOR UPDATE`), então duas gravações da mesma chamada entram em fila. A chave primária de `attendance` e as unicidades de `class_sessions` (turma e início; horário da grade e data) garantem o registro único. Foi conferido com duas conexões simultâneas: a mesma aula e um único registro por aluno.
- **Erros de negócio novos** (traduzidos em `src/lib/errors.ts`): `class_archived`, `class_name_taken`, `invalid_schedule`, `student_not_eligible`, `already_enrolled`, `not_enrolled`, `invalid_session`, `session_in_future`, `schedule_inactive`, `schedule_weekday_mismatch`, `correction_window_expired`, `session_cancelled`, `session_closed`, `session_has_attendance`, `reason_required`, `invalid_attendance` e `invalid_period`, além de `not_found`, `forbidden` e `not_authenticated`.

### Frequência (OUTCOMES, D-S3-3)
Calculada no banco, por `private.attendance_rate`, e devolvida em `rate` por `student_attendance_summary`: **presenças ÷ (presenças + faltas)**, em percentual inteiro arredondado para o inteiro mais próximo (o meio vai para cima: 7 presenças e 1 falta dão 88%). A falta justificada sai do denominador, a aula cancelada nunca conta e a presença avulsa conta como presença. Sem presença nem falta no período, a frequência fica vazia (não é zero). Como o fechamento da chamada grava as faltas explicitamente, as "aulas em que o aluno estava matriculado e elegível" são as linhas gravadas.

### Seed de demonstração (Sprint 03)
- **Turmas:**
  - "Adulto — Fundamentos": segunda, quarta e sexta às 19:00, 90 min, 16+, capacidade 30;
  - "Kids — 6 a 11 anos": terça e quinta às 17:30, 60 min;
  - "Treino livre": todo dia às 07:00, 60 min, para sempre haver aula hoje.
- **Matrículas pela idade:** adultos no Adulto, crianças de 6 a 11 no Kids, e os de 12 anos e alguns adultos no Treino livre. Há uma matrícula encerrada, para o histórico.
- **Aulas dos últimos 10 dias (sem hoje):** fechadas, com presenças sempre iguais (presente, falta e justificada), uma presença avulsa e uma aula cancelada com motivo.
- As datas seguem o "hoje" no fuso da academia, e o seed respeita todas as regras do banco.

## Estado implementado (Sprint 04 — graduação, em andamento)
Migrations `20261221000100_graduation.sql`, `20261221000200_graduation_performance.sql` e `20261221000300_graduation_history_order.sql`. Plano aprovado: `docs/sprints/SPRINT_04_PLAN.md`; contrato dos testes: `docs/sprints/sprint-04/contract-db.md`.

### Tabelas
| Tabela | Campos principais | Acesso e regras |
|---|---|---|
| `belt_systems` (trilha) | `track` (`kids`, `adults`), `template_version` (`ibjjf-3.3-2026-06`), `reviewed_by/at` | Uma por academia e trilha, criada com a academia (trigger `academies_init_graduation`) e copiada do padrão (D-S4-4). `reviewed_at` nulo = "padrão a confirmar" |
| `belt_levels` (faixa da trilha) | `belt`, `position`, `active`, `max_degrees`, `min_months_in_belt`, `degree_min_months`, `belt_min_classes`, `degree_min_classes`, `require_all_degrees` | Uma linha por faixa, só com os **critérios da academia** (o dono edita por `save_belt_system`). Número nulo = não se aplica. O tempo e as aulas de um passo vêm da faixa ATUAL |
| `graduations` (histórico) | `level_id`, `degree`, `kind` (`starting_point`, `promotion`, `track_change`), `graduated_on`, `belt_since` e `prior_kids_belt` (só no ponto de partida), `within_official`, `within_academy`, `official_exceptions`, `criteria_snapshot`, `justification`, `notes`, `approved_by/at`, cópia do aprovador (`approver_name/belt/degree`), anulação (`voided_by/at`, `void_reason`, `voider_name`) | **Imutável** (`graduations_guard`, sem exceção para trigger aninhado): só a anulação, uma vez. Trigger `graduations_approver_guard`: todo INSERT tem aprovador ativo (e igual a `auth.uid()` com sessão). Um passo ativo por aluno, faixa e grau, e um ponto de partida ativo por aluno. Fora da regra ou do critério só com justificativa (10–500). Aluno `on delete restrict` |
| `student_ranks` (faixa atual) | `track`, `belt`, `degree`, `belt_since`, `last_graduated_on`, `graduation_id`, `level_id` | Fonte única da faixa atual, regravada só por `private.refresh_student_rank`, na mesma transação de cada RPC. Sem linha = faixa não confirmada |
| `private.official_belt_rule_rows` | regras oficiais por template e faixa | Sem acesso pela API. Lida por `private.official_belt_rules` |

- **RLS:** só SELECT, e só dono, admin e professor nas quatro tabelas (D-S4-13). O financeiro vê faixa, grau e trilha atuais só pela RPC `student_belts`.
- **CHECK novo em tabela antiga:** `academy_memberships_permissions_instructor_only` (só professor tem permissão extra; D-S4-18 a).
- **Versionamento dos critérios (D-S4-16):** sem tabela de versões. Cada graduação guarda a cópia dos critérios que valiam (`criteria_snapshot`); as mudanças de critério ficam no `audit_logs`.

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| RPC | Quem | O que faz |
|---|---|---|
| `save_belt_system(system, levels)` | dono | Salva os critérios de uma trilha inteira (JSON estrito) e marca a trilha como revisada |
| `set_graduation_approver(membership, allowed)` | dono | Liga ou desliga "Aprova graduações" de um professor ativo |
| `confirm_starting_belt(...)` | aprovador | Ponto de partida do histórico (a faixa que o aluno já tem); trava a faixa declarada para sempre |
| `approve_graduation(...)` | aprovador | Aprova um passo, recalculando as duas situações na data escolhida |
| `void_graduation(graduation, reason)` | aprovador (professor só o que aprovou) | Anula o passo ativo mais recente, com motivo |
| `graduation_eligibility(academy, student, on)` | dono, admin, professor | Calcula os passos de cada aluno (pronto, próximo, sem critério, ainda não, passagem, a confirmar) |
| `student_belts(academy)` | todos | Faixa, grau e trilha atuais |

- **Aprovador:** dono, ou professor com `graduation.approve`, sempre com ficha de professor ativa com faixa (D-S4-1, D-S4-14).
- **Cálculo:** só no banco, em `private.step_criteria` (regras 5 a 8 do plano: idade do ano, meses completos, aulas presentes em aulas não canceladas, dados parciais antes da primeira chamada da academia, reduções oficiais pelo histórico ou por exceção declarada, 75 % para "próximo").
- **Ordem do histórico:** data da graduação, instante da aprovação e, no empate, ponto de partida, trilha, faixa e grau (`20261221000300`).
- **Desempenho (A12):** 500 alunos e 20 mil presenças em cerca de 190 ms no banco local (`docs/sprints/sprint-04/perf-eligibility.sql`; eram 4,3 s antes de `20261221000200`).
- **Indicador do OaaS:** graduações aprovadas por mês, dentro e fora dos critérios, sem anuladas e sem ponto de partida:
  `select to_char(graduated_on, 'YYYY-MM'), count(*) filter (where within_official and within_academy), count(*) filter (where not (within_official and within_academy)) from graduations where academy_id = $1 and voided_at is null and kind <> 'starting_point' group by 1` (testado no pgTAP 18).

### Seed de demonstração (Sprint 04)
Login `demo.aprovador@beltflow.test` (professor com a marca, "Professora Convidada (teste)", preta com 1 grau). A maioria dos alunos com faixa confirmada, um em cada quatro "a confirmar", e os registros 31 a 34: passagem para o adulto, ex-azul juvenil pronta para a marrom (III b), marrom pronto para a preta e uma graduação anulada.

## Estado implementado (Sprint 05 — mensalidades, em andamento)
Migrations `20261223000100_finance.sql` e `20261223000200_finance_review_fixes.sql` (correções da revisão adversarial). Valores sempre em **centavos inteiros**; datas no fuso da academia (`private.today_in`).

### Tabelas
| Tabela | Campos principais | Acesso |
|---|---|---|
| `membership_plans` (planos) | `name` (2–80, único entre os não arquivados, sem diferenciar maiúsculas), `amount_cents` (1 a 10.000.000), `description` (até 300), `archived_at` | SELECT por dono, admin e financeiro; escrita só por RPC. Arquivar em vez de apagar; mudar o valor não muda mensalidades já geradas |
| `student_subscriptions` (plano do aluno) | `student_id`, `plan_id`, `starts_on`, `ends_on`, `discount_kind` (`none`, `percent` 1–99, `fixed` em centavos, `scholarship`), `discount_value`, `due_day` (1–31, nulo = padrão da academia), `notes` | Idem. **Uma aberta por aluno** (índice parcial) e **sem sobreposição** de períodos (conferida na RPC, que trava a linha do aluno) |
| `invoices` (mensalidades) | `student_id`, `subscription_id`, `plan_id`, `competence` (dia 1 do mês), `due_on` (dentro da competência), `base_amount_cents`, `discount_cents`, `amount_cents` (≥ 1, copiado na geração), `paid_cents`, `status` (`open`, `partial`, `paid`, `cancelled`), `cancel_reason` (3–300), `generated_by/at`, `cancelled_by/at` | Idem. **Uma não cancelada por aluno e competência** (`invoices_student_competence_unique`) e uma por assinatura e competência. "Vencida" é calculada (aberta ou parcial com `due_on` antes de hoje). Sem DELETE; status e `paid_cents` só pela função interna `refresh_invoice` |
| `payments` (pagamentos) | `invoice_id`, `amount_cents`, `paid_on` (até hoje, no máximo um ano antes da competência), `method` (`pix`, `cash`, `card`, `transfer`, `other`), `reference` (até 120), `recorded_by/at`, `reversed_by/at`, `reversal_reason` (10–300) | Idem. **Imutável**: só o estorno, uma vez, com motivo (trigger `payments_guard`) |

Chaves compostas `(academy_id, ...)` em todas as referências; auditoria nas quatro tabelas; `academy_settings.default_due_day` (1–31) é o vencimento padrão.

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| Função | Quem | Regra |
|---|---|---|
| `update_finance_settings(academy, due_day)` | dono, financeiro | Vencimento padrão da academia |
| `save_membership_plan(academy, plan, name, amount_cents, description)` | dono, financeiro | Cria (plano nulo) ou edita; nome repetido → `plan_name_taken`; entrada inválida → `invalid_amount` / `invalid_finance_input` |
| `set_plan_archived(plan, archived)` | dono, financeiro | Recusa arquivar com aluno ligado (`plan_in_use`) |
| `subscribe_student(student, plan, starts_on, discount_kind, discount_value, due_day, notes)` | dono, financeiro | Abre ou troca o plano (a aberta termina no dia anterior). Recusa sobreposição com qualquer assinatura do aluno (`subscription_overlap`) e troca a partir de um mês já cobrado pela assinatura antiga (`subscription_has_invoices`) |
| `end_subscription(subscription, ends_on)` | dono, financeiro | Recusa encerrar antes de um mês já cobrado (`subscription_has_invoices`) |
| `generate_invoices(academy, competence)` | dono, financeiro | Idempotente; até o mês seguinte ao de hoje. **Uma por aluno e mês:** vale a assinatura que começou primeiro no mês (mês cheio, D-S5-1); aluno arquivado, bolsa e valor zero não geram; vencimento nunca antes do início. Uma geração por academia por vez, por trava consultiva (`pg_advisory_xact_lock`), sem travar a linha da academia |
| `cancel_invoice(invoice, reason)` | dono, financeiro | Só sem pagamento ativo (`invoice_has_payments`) |
| `record_payment(invoice, amount_cents, paid_on, method, reference)` | dono, financeiro | Parcial aceito (D-S5-2); nunca passa do saldo (trava a mensalidade) |
| `reverse_payment(payment, reason)` | dono, financeiro | Uma vez, com motivo; recalcula a mensalidade na mesma transação |
| `finance_summary(academy, competence)` | dono, admin, financeiro | Previsto, recebido, em aberto, vencido, contagens e inadimplência (valor vencido em aberto ÷ valor vencido no mês, OUTCOMES). `received_cents` = pago contra mensalidades daquele mês, não o caixa do período |

Todas as travas de linha são `FOR NO KEY UPDATE` (não conflitam com as FKs nem com a auditoria). Testes: pgTAP `21_finance.sql` e `22_finance_review.sql`.

### Pendências conhecidas (achados baixos da revisão)
- Quem não é da academia distingue um ID existente de outra academia (`forbidden`) de um inexistente (`not_found`); IDs são UUID aleatórios. Mesmo padrão das sprints anteriores.
- `service_role` ainda pode dar TRUNCATE em `payments` e `invoices` (pula os triggers de imutabilidade).
- Mensalidade cancelada por engano não é gerada de novo para a mesma assinatura e mês.

## Estado implementado (Sprint 06a — certificados, em andamento)
Migrations `20261224000100_certificates.sql`, `20261224000200_certificate_candidates_student.sql` (filtro por aluno, pedido da frente TELAS) e `20261224000300_certificates_review_fixes.sql` (correções da revisão do banco; não destrutiva: recria funções e acrescenta dois triggers). `20261224000400_certificate_default_text.sql` (revisão de UX M7; não destrutiva) recria só `private.init_certificate_settings`: a versão 1 das academias novas sai com o texto "Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}." (o padrão da coluna `body` continua o antigo e não é usado por outro caminho; academias existentes e certificados emitidos não mudam). Contrato: `docs/sprints/sprint-06/CONTRACT_06A.md`, seções 1 a 3. O PDF não é guardado: sai na hora do snapshot.

### Tabelas
| Tabela | Campos principais | Acesso |
|---|---|---|
| `academies.degree_certificates` (coluna nova) | `boolean`, padrão `false` (D-S6-2) | Só o Super Admin muda, pela RPC `set_degree_certificates`; o UPDATE direto de `academies` continua só em `name` |
| `certificate_settings` (modelo) | PK `(academy_id, version)`; `template_key` (`classic`, `modern`, `minimal`), `accent_color` (`^#[0-9A-F]{6}$`), `title` (3–60), `body` (10–400, só os campos `{nome}`, `{faixa}`, `{data}`, `{cidade}`, `{academia}`: a leitura é a de `unknownBodyFields`, chaves sem outra chave dentro), `lineage_line` (até 120), `extra_signatures` (lista de 0 a 2 `{name 2–60, role 2–40}`), `logo_path` (`<academy_id>/certificate-logo-<uuid>.png\|jpg`), `created_by/at` | SELECT por dono e admin (`seeCertificateSettings`). **Imutável e versionado**: cada gravação cria a versão seguinte; vale a maior. Toda academia nasce com a versão 1 (padrões das colunas, trigger `academies_init_certificate_settings`; as existentes receberam a 1 na migration) |
| `certificate_counters` | PK `(academy_id, year)`, `last_number` | Sem grant e sem policy: só a emissão usa, com a linha travada (`FOR NO KEY UPDATE`). Sem auditoria (como `academy_counters`): o número fica no INSERT auditado do certificado |
| `certificates` | `graduation_id` (FK composta), `settings_version` (FK composta para o modelo), `render_version` (≥ 1), `number` (`AAAA-NNNN`, único por academia; passa de 4 dígitos se a academia emitir mais de 9.999 no ano), `snapshot` (as 19 chaves de `CertificateSnapshot`, conferidas por CHECK), `issued_by/at`, `request_id` (único por academia), `revoked_by/at`, `revocation_reason` (3–300) | SELECT por dono, admin e professor (`seeCertificates`); o financeiro não vê (D-S4-13). **Um ativo por graduação** (índice parcial). **Imutável**: só o cancelamento, uma vez (trigger `certificates_guard`, sem exceção de `pg_trigger_depth`) |

Auditoria (`audit_row`) em `certificate_settings` e `certificates`; a mudança de `degree_certificates` entra pela auditoria de `academies`. `issued_by`, `revoked_by` e `created_by` sem FK, como nos outros registros imutáveis.

**Snapshot** (montado na emissão): aluno `student_name` (`students.full_name`), `belt_color`, `degree`, `is_kids_belt` (a trilha do nível da graduação é `kids`; a branca existe nas duas trilhas, então a cor não basta), `graduated_on`; academia `academy_name` e `academy_city` (de `academy_settings.city`); aprovador `approver_name/belt/degree` (as cópias da graduação); modelo `template_key`, `accent_color`, `title`, `body`, `lineage_line`, `extra_signatures`, `logo_path` (versão em vigor); emissão `number` e `issued_on` (no fuso da academia).

### Regra do certificado
`private.graduation_certifiable(graduation_id)` é a única regra (o TypeScript lê o que o banco devolve): graduação não anulada; `track_change` sim; `promotion` para outro nível da tabela que o do passo ativo anterior do aluno (mesma ordem de `refresh_student_rank`; passos anulados não contam) sim, inclusive infantil → adulto (verde infantil → azul, cinza infantil → branca adulta); grau (mesmo nível) só com `academies.degree_certificates`; `starting_point` nunca. **A marca vale na hora da emissão** (DECISIONS, para o fundador confirmar): desligá-la não cancela o que já foi emitido, e o grau emitido continua listado (para baixar e cancelar), com `certifiable = false`; ligá-la torna certificáveis também os graus antigos.

**Ninguém emite nem cancela o próprio certificado** (DECISIONS, professor que também é aluno): `issue_certificate` e `revoke_certificate` recusam com `cannot_graduate_self` quando o aluno da graduação está ligado ao perfil de quem chama (`students.profile_id = auth.uid()`), a mesma regra de `approve_graduation` e `void_graduation`, que vale também para o dono; o lote pula esse aluno. A cascata da anulação não passa por essa checagem.

### Funções (RPC, `SECURITY DEFINER`, `search_path = ''`)
| Função | Quem | Regra |
|---|---|---|
| `issue_certificate(graduation, request_id, render_version)` | dono; professor com a marca "Aprova graduações"; nunca o próprio (`cannot_graduate_self`) | Academia da graduação. Trava a graduação (`FOR NO KEY UPDATE`), depois o contador. Reenvio com o mesmo `request_id` devolve o mesmo id; se esse certificado já foi cancelado → `certificate_already_revoked`; o mesmo `request_id` para outra graduação → `invalid_certificate_input`; outro com um ativo → `certificate_already_issued`; fora da regra (na hora da emissão) → `certificate_not_eligible`; número que já existe (contador fora do lugar) → `certificate_number_conflict` |
| `issue_certificates_for_date(academy, date, render_version)` | idem | Emite os certificáveis da data sem ativo e devolve quantos. Trava as graduações da data (ordem de id), **guarda os ids travados e percorre só eles** (uma graduação aprovada depois da trava fica para o próximo lote; uma anulação ou emissão avulsa que chegou antes é vista: a anulada sai, a que já tem ativo é pulada). Mesma ordem de travas da emissão avulsa, sem deadlock. Pula o aluno ligado a quem chama. Números em ordem alfabética dos alunos |
| `revoke_certificate(certificate, reason)` | dono (qualquer um); professor com a marca (só os que emitiu, `certificate_revoke_not_own`); nunca o próprio (`cannot_graduate_self`) | Uma vez (`certificate_already_revoked`), motivo 3–300 (`reason_required`). Academia do certificado |
| `save_certificate_settings(academy, template_key, accent_color, title, body, lineage_line, extra_signatures, logo_path)` | só o dono (D-S6-3) | Devolve a versão nova. Textos aparados; qualquer regra quebrada → `invalid_certificate_settings`; o logo precisa existir no bucket, na pasta da academia. Trava a linha da academia (`FOR NO KEY UPDATE`) antes de calcular a versão: duas gravações entram em fila |
| `set_degree_certificates(academy, enabled)` | só o Super Admin | Idempotente; `not_found` para academia inexistente |
| `certificate_candidates(academy, from, to, student default null)` | dono, admin, professor | Graduações do período que são certificáveis **ou já tiveram certificado** (ativo ou cancelado; anuladas e pontos de partida ficam fora), até 366 dias; com o aluno, sem limite, e aluno de outra academia → `not_found`. Certificado: o ativo; sem ativo, o último cancelado (`revoked = true`); sem nenhum, nulos. Devolve também `issued_by_name` e `revoked_by_name` (perfil, ou nulo) e `certifiable` (dá para emitir agora). Com o aluno, uma consulta própria (índice `graduations_student_idx`); sem, a da academia. Recriada em 20261224000300 (tipo de retorno novo: DROP + CREATE, grants de novo) |
| `void_graduation` (recriada) | como na Sprint 04 | A definição em vigor, igual, mais a cascata: cancela o certificado ativo da graduação na mesma transação, por quem anulou, com o motivo `Graduação anulada: <motivo>` (cortado em 300) |

Chaves de erro novas: `certificate_not_eligible`, `certificate_already_issued`, `certificate_not_found`, `certificate_already_revoked`, `certificate_revoke_not_own`, `invalid_certificate_input`, `invalid_certificate_settings` e, na revisão, `certificate_number_conflict` (o `unique_violation` é separado pelo nome da constraint, `certificates_academy_id_number_key`, com `get stacked diagnostics`) (e as antigas `not_found`, `forbidden`, `reason_required`, `invalid_period`, `not_authenticated`, `cannot_graduate_self`).

**TRUNCATE recusado** em `certificates` e `certificate_settings` (triggers `certificates_no_truncate` e `certificate_settings_no_truncate`, `BEFORE TRUNCATE FOR EACH STATEMENT`, com `private.forbid_change`, que só levanta `immutable_record`): o TRUNCATE não passa pelos triggers de linha nem pela auditoria.

**Oráculo de existência** (mantido de propósito): as RPCs que recebem o id de uma graduação ou de um certificado respondem `not_found`/`certificate_not_found` antes de conferir o papel, como as outras do projeto; quem é de fora descobre só que o UUID existe, nunca os dados.

### Storage
Bucket privado `academy-assets`, PNG ou JPEG até 1 MB, caminho `<academy_id>/certificate-logo-<uuid>.png|jpg`. Lê: dono, admin e professor. Envia: só o dono. Sem UPDATE (nada se sobrescreve). Apaga: só o dono, e só o logo que nenhuma versão do modelo usa (`private.is_certificate_logo_in_use`).

### Testes
pgTAP `26_certificates.sql` (184 asserções: estrutura, regra, emissão e idempotência, número por academia e ano, matriz de papéis, imutabilidade, cancelamento, lote, modelo, Storage, isolamento por UUID conhecido, cascata e filtro por aluno; I9, I12, I15 e L2 ajustados ao grau já emitido que continua listado) e `27_certificates_review.sql` (71 asserções: as correções da revisão e as lacunas — verde infantil → azul, cinza infantil → branca adulta, promoção depois de troca anulada, grau e faixa no mesmo dia nas duas ordens, grau logo depois do ponto de partida com a marca ligada, snapshot sem cidade, cascata sem ativo, ordem alfabética dos números no lote, DELETE do logo por admin e professor, leitura do logo de outra academia). Concorrência com conexões de verdade (gravam uma academia sintética no banco local, que o `db:reset` limpa): `node supabase/tests/concurrency/certificate_numbering.mjs` (5 emissões avulsas e um lote ao mesmo tempo) e `node supabase/tests/concurrency/certificate_review.mjs` (anulação antes e depois do lote, avulsa antes do lote e duas avulsas da mesma graduação). Sabotagens S45 a S81 (grupo `06a`, arquivos 18, 26 e 27) e mutações C01 a C24 (C23 e C24: a cascata da anulação e a trava do contador, agora conferidas pelo db-mirror).

### Seed de demonstração (Sprint 06a)
Academia Demo: versão 2 do modelo (`modern`, linhagem e uma assinatura extra), a promoção infantil do registro 3 (amarela e branca → amarela) e três certificados emitidos pela aprovadora: o da Bia (registro 32, roxa) cancelado com motivo e emitido de novo, e o do Bruno (registro 3, amarela, infantil). Ficam 2 ativos e 1 cancelado.

### Pendências e riscos conhecidos
- Se a emissão falha depois de numerar, a transação inteira desfaz, inclusive o contador: não fica buraco na numeração. Um certificado cancelado mantém o número (não é reutilizado).
- O snapshot copia o nome de alunos, inclusive menores (LGPD): o fluxo de exclusão a pedido do titular precisa cobrir `certificates.snapshot` e as cópias no `audit_logs`.
- Sem a trava do contador, um número repetido cairia no unique; a trava impede isso, e o script de concorrência confere. Se o contador for mexido à mão, a emissão recusa com `certificate_number_conflict` (nada é gravado) até alguém acertar o contador.
- A anulação ao mesmo tempo que o lote não deixa certificado ativo em graduação anulada: o lote só percorre as graduações que travou (S70 e o script `certificate_review.mjs`). A janela antiga (uma graduação aprovada entre a trava e o laço) não se reproduz de fora de forma determinística; o que a cobre é a regra estrutural (pgTAP 27 A3 e db-mirror).
- Toda academia nasce com a versão 1 do modelo, imutável e sem TRUNCATE: nenhuma academia pode ser apagada (DECISIONS, para o fundador confirmar).

## Sprint 06b — histórico de alterações (migration `20261225000100_audit_feed.sql`)
Contrato: `docs/sprints/sprint-06/CONTRACT_06B.md` (D-S6-4: só o dono vê; a leitura passa a ser só pela tela).

### Mudança em tabela antiga
- `audit_logs`: `revoke all` de `public`, `anon` e `authenticated` e `drop policy audit_logs_select`. A RLS continua ligada, sem policy: mesmo um grant devolvido por engano não mostra nenhuma linha (pgTAP 28, B3). Nada foi apagado nem reescrito.
- Índice novo `audit_logs_academy_actor_idx (academy_id, actor_id, created_at desc)` (filtro por pessoa e lista de pessoas); o `(academy_id, created_at desc)` da fundação continua.

### Mapa (schema `private`, sem grant para ninguém, RLS ligada)
| Tabela | Campos | Regras |
|---|---|---|
| `private.audit_entities` | `entity` (PK), `kind` (`payments`, `graduation`, `attendance`, `students`, `team`, `settings`), `label`, `noun` | Uma linha por tabela com o trigger `audit_row` (24) |
| `private.audit_field_map` | PK `(entity, column_name)`, `label`, `show_value`, `listed`, `format`, `value_domain`, `position` | **Negação por padrão:** coluna fora do mapa aparece só como "Outro campo", sem conteúdo; `show_value = false` mostra só "alterado"/"preenchido"/"apagado". Sensíveis sempre `false`: observações, justificativas, motivos, telefones, e-mails, nomes de pessoas, data de nascimento, foto, referência do pagamento, descrição do plano, `snapshot`, `criteria_snapshot`, assinaturas e logo. `listed = false` = ruído (ids, carimbos de quem e quando) |
| `private.audit_value_labels` | PK `(domain, value)`, `label` | Rótulos pt-BR dos enums (os mesmos do app; valor sem rótulo vira "valor não reconhecido") |

### Funções
| Função | Quem | Regras |
|---|---|---|
| `audit_feed(academy, from, to, actor, kind, cursor)` | **dono** (`require_role` com `'owner'` literal); com academia nula, só a Super Admin, só as linhas sem academia | 50 por página, `created_at desc, id desc`, cursor `created_at|id` (formato fixo, senão `invalid_cursor`); período padrão os últimos 30 dias, no máximo 366 e fim até amanhã (`invalid_period`); `kind` fora da lista = `invalid_kind`. Consulta de texto fixo com `EXECUTE ... USING` (filtros só como parâmetros, plano feito com os valores). Devolve dia e hora no fuso da academia, quem, tipo, frase, assunto, mudanças (jsonb `{field, shown, from, to}`), cursor e `has_more` |
| `audit_actors(academy)` | as mesmas | Pessoas distintas do histórico (salto pelo índice novo), com o nome da mesma regra |
| `private.audit_actor_name` | interna | "Sistema" sem ator; "Conta removida" sem perfil; **"Equipe BeltFlow" para quem nunca teve vínculo com a academia** (o nome de quem é de fora nunca aparece); senão o nome do perfil |
| `private.audit_action_text` | interna | Frase ("registrou um pagamento", "cancelou um certificado", "anulou uma graduação"); tabela fora do mapa = "criou/alterou/apagou um registro" |
| `private.audit_subject` | interna | Sobre quem: o registro **atual** (aluno, turma, plano), sempre da mesma academia; se o registro sumir, o assunto some |
| `private.audit_changes`, `private.audit_format` | internas | O resumo pelo mapa; dinheiro em R$, datas dd/mm/aaaa, hora no fuso da academia, texto cortado em 80 caracteres |

### Testes
pgTAP `28_audit_feed.sql` (72 asserções: SELECT direto recusado para dono e admin, grant sem policy não mostra nada, só o dono, isolamento, plataforma, nada sensível no texto com observação, justificativa, motivo, telefone, e-mail, referência, descrição, data de nascimento e nome antigo conhecidos, negação por padrão para coluna e tabela fora do mapa, "Sistema", "Conta removida" e "Equipe BeltFlow", filtros, período, paginação estável com 120 linhas no mesmo instante, cursor e tipo inválidos, índice). Os testes `02` e `17` deixaram de ler o `audit_logs` como dono (passam a esperar `permission denied` ou leem como `postgres`). Sabotagens S82 a S106 (grupo `06b`), mutações A01 a A11 e o teste estático `tests/unit/audit-map.test.ts` (toda tabela com `audit_row` e toda coluna dela no mapa; sensível nunca liberado; rótulos iguais aos do app). Desempenho: `node supabase/tests/perf/audit_feed.mjs` (100 mil linhas numa academia sintética, nos últimos 30 dias, transação desfeita): **~9 ms** de mediana no pior cenário (meta 300 ms).

### Ao criar uma tabela auditada nova
Inclua a tabela em `private.audit_entities` e **cada coluna** em `private.audit_field_map` (numa migration nova, com `insert`): o teste estático falha se faltar. Na dúvida, `show_value = false`.

## Sprint 07a — portais do aluno e do responsável (migrations `20261226000100_portal.sql`, `20261226000200_portal_today_pending.sql` e `20261226000300_portal_review_fixes.sql`)
Contrato: `docs/sprints/sprint-07/CONTRACT_07A.md`; plano: `docs/sprints/SPRINT_07_PLAN.md` (seções 3, 5, 6, 7 e 9). Nenhuma policy nova nas tabelas da equipe: o portal lê só pelas RPCs `portal_*`.

### Tabela nova e mudanças
| Tabela ou mudança | Colunas | Acesso |
|---|---|---|
| `portal_invitations` | `academy_id`, `kind` (`student`/`guardian`, CHECK nomeado), `student_id` ou `guardian_id` (FK compostas com a academia; um dos dois, `portal_invitations_target`), `email` (cópia minúscula do cadastro), `token_hash` (SHA-256, único), `expires_at` (7 dias), `created_by`, `accepted_at/by`, `accepted_terms_version` (obrigatória no aceite), `revoked_at/by` | SELECT por **dono, admin e professor** (`can.seePortalAccess`), **sem** a coluna `token_hash` (grant por coluna); escrita só pelas RPCs; auditada (o `audit_row` tira o hash). Um convite pendente por cadastro (índices parciais em `student_id` e `guardian_id`) |
| `students.profile_id`, `guardians.profile_id` | — | Índices únicos parciais `(academy_id, profile_id) where profile_id is not null`: uma conta é no máximo um aluno e um responsável por academia. Escrita só pelo aceite e por `revoke_portal_access` |
| `student_guardians.verified_by`, `verified_at` | CHECK `student_guardians_verified` | Lidas pela equipe (grant da tabela); escritas só por `verify_guardian_link` e pelos triggers |

### Triggers
- `student_guardians_reset_verification` (BEFORE UPDATE): mudar `relationship` ou `is_legal_guardian` apaga a conferência.
- `student_guardians_revoke_invitations` (AFTER UPDATE/DELETE): desvincular, ou mudar a relação ou a marca, revoga os convites pendentes do responsável.
- `guardians_email_changed`: e-mail do responsável trocado revoga os convites pendentes, apaga a conferência de todos os vínculos dele e **desliga a conta** (000300; a pessoa do e-mail novo precisa de convite novo). Exceção: o UPDATE que troca o e-mail e o `profile_id` juntos (só o seed e a manutenção) mantém a conta nova.
- `students_email_changed`: e-mail do aluno trocado revoga os convites pendentes e **desliga a conta** (000300), com a mesma exceção.
- `graduations_not_own_student` (BEFORE INSERT/UPDATE OF voided_at) e `certificates_not_own_student` (BEFORE INSERT/UPDATE OF revoked_at): `cannot_graduate_self` também para quem é **responsável** do aluno (qualquer vínculo, por `guardians.profile_id` ou, desde a 000300, pelo e-mail confirmado igual ao do cadastro do aluno ou do responsável), em qualquer caminho de escrita. O lote `issue_certificates_for_date` (recriado) pula o filho de quem chama.

### Funções
| Função | Quem | Regras |
|---|---|---|
| `private.portal_can_see_student(academia, aluno)` | interna | Aluno da academia, não arquivado, não cancelado, academia ativa; e (a) conta ligada ao aluno com 18 anos ou mais, ou (b) conta de responsável com vínculo de **responsável legal conferido** e aluno **menor**; a conferência feita pela própria conta ligada não vale (000300). Idade por `private.is_minor_on(nascimento, private.today_in(academia))` (a mesma conta de `is_minor`; quem nasceu em 29/02 faz 18 em 01/03) |
| `private.acts_on_own_student(aluno)` | interna | Quem chama é o próprio aluno ou responsável dele, pela conta ligada ou pelo e-mail confirmado igual ao do cadastro (000300: o professor pai sem conta no portal também é barrado) |
| `create_portal_invitation(p_academy_id, p_kind, p_target_id)` → `(invitation_id, token, expires_at)` | dono e admin (`managePortalAccess`) | E-mail do cadastro (sem campo livre); menor recusado (`portal_minor_no_account`); cancelado ou arquivado recusado; token devolvido uma vez |
| `revoke_portal_invitation(p_invitation_id)` | dono e admin | Só pendente (`portal_invitation_closed`). Quem não é da academia do convite recebe `not_found` (000300) |
| `revoke_portal_access(p_academy_id, p_kind, p_target_id)` | dono e admin | Desliga a conta do cadastro e revoga os convites pendentes; no responsável, apaga também a conferência dos vínculos (000300); o acesso cai na hora |
| `verify_guardian_link(p_student_id, p_guardian_id)` | dono e admin (`verifyGuardianLink`) | `cannot_verify_own_link` pela conta ligada **ou pelo e-mail do cadastro** igual ao e-mail confirmado de quem confere (000300: vale antes de ligar a conta); quem não é da academia do aluno recebe `not_found`; já conferido = nada muda |
| `get_portal_invitation_preview(p_token)` | conta logada | Academia, tipo, e-mail mascarado, situação |
| `accept_portal_invitation(p_token, p_terms_version)` → slug | conta logada | E-mail **confirmado** igual ao do convite e ao do cadastro atual; uso único; validade; regras da idade e da situação de novo; grava a versão dos termos; quem criou o convite não o aceita (`portal_invitation_own`, 000300); no responsável, apaga as conferências feitas pela própria conta |
| `portal_contexts()` | conta logada | `(academy_slug, academy_name, student_id, student_name, relation)`: `self`, `guardian` ou **`pending_guardian`** (vínculo legal ainda não conferido com um menor ativo: só a academia, `student_id` e `student_name` nulos) |
| `portal_overview(p_academy_slug, p_student_id)` | conta que vê o aluno | Nome, relação, faixa atual, frequência de 30 e 90 dias, semanas seguidas com presença, próximo horário (sem aula cancelada), mensalidade em aberto mais próxima e **`today`** (hoje no fuso da academia) |
| `portal_graduations`, `portal_attendance` (até 91 dias, começo a partir de hoje-91 e fim até amanhã no fuso da academia, `invalid_period`), `portal_invoices`, `portal_certificates` (só ativos de graduação não anulada), `portal_certificate_snapshot(p_academy_slug, p_certificate_id)` (idem), `portal_schedule` (com **`today`**) | conta que vê o aluno | Lista fechada da seção 3.4 do plano. Recusa sempre `not_found` (a página responde 404). O slug resolve a academia; nenhuma aceita `academy_id` |

### Storage
Policy `academy_assets_portal_select`: a conta do portal lê **só** o logo gravado no snapshot de um certificado ativo, de graduação não anulada (000300), de um aluno que ela vê (`private.portal_can_read_certificate_logo`; índice `certificates_logo_path_idx` em `snapshot->>'logo_path'` dos ativos), para o PDF do portal sair com os mesmos bytes do da equipe.

### Histórico (06b)
`portal_invitations` e as duas colunas novas entram no mapa (`e-mail` e `token_hash` nunca mostram o valor). Frases novas ("convidou para o portal", "aceitou um convite do portal", "ligou uma conta do portal a um aluno", "revogou o acesso de um aluno ao portal", "confirmou o vínculo de um responsável"). Quem aceitou um convite do portal e não é da equipe aparece como **"Aluno (portal)"** ou **"Responsável (portal)"**, nunca como "Equipe BeltFlow".

### Chaves de erro novas
`portal_minor_no_account`, `portal_invitation_invalid`, `portal_invitation_closed`, `portal_invitation_email_mismatch`, `portal_invitation_pending`, `portal_invitation_no_email`, `portal_invitation_invalid_kind`, `portal_invitation_already_linked`, `portal_invitation_account_linked`, `portal_invitation_student_unavailable`, `portal_invitation_terms_required`, `cannot_verify_own_link`, `portal_invitation_own` (000300) (mais as já existentes `not_found`, `forbidden`, `email_not_confirmed`, `invalid_period`, `cannot_graduate_self`).

### Testes
pgTAP `29_portal.sql` (159 asserções): estrutura e grants; idades (17 anos e 364 dias, 18 anos, 29/02); convite e aceite; conferência; visibilidade (P1, P2, linha pendente sem dado do aluno); **P5** (a conta do aluno e a do responsável leem zero linhas em todas as tabelas de `public` e nenhuma RPC da equipe tem sucesso, chamada com a academia e o id reais); colunas exatas das RPCs; **P9** (o dono que é pai não confirma, não aprova, não anula, não emite nem cancela; o lote pula o filho); triggers; **P10** (dono e admin de B). Sabotagens S107 a S144 (grupo `07a`; S78 e S79 passam a tirar também a defesa nova) e mutações P01 a P10 (C03 aponta para a migration da 07a).

### Correções das revisões (migration `20261226000300_portal_review_fixes.sql`)
Não destrutiva (funções, triggers e um índice). Ataques fechados: (1) o dono ou admin conferia o próprio vínculo cadastrando o responsável com o próprio e-mail e conferindo antes de ligar a conta, e mantinha o acesso ao menor depois de sair da equipe; (2) quem criou o convite o aceitava (ex.: trocar o e-mail do aluno adulto pelo próprio); (3) trocar o e-mail do responsável e conferir de novo devolvia o acesso à conta antiga; (4) revogar o acesso não apagava a conferência; (5) `verify_guardian_link` e `revoke_portal_invitation` revelavam se um UUID existe em outra academia; (6) a frequência aceitava qualquer período passado; (7) certificado de graduação anulada (lista, PDF e logo); (8) o professor pai sem conta ligada aprovava e emitia para o filho; (9) o convite não devolvia a validade; (10) índice da policy do logo. Decisões: trocar o e-mail desliga a conta (aluno e responsável); o UPDATE que troca e-mail e conta juntos mantém a conta (para o seed). pgTAP `30_portal_review.sql` (56 asserções, o ataque exato de cada correção); `29_portal.sql` K6, K9 e K11 passam de `forbidden` a `not_found`. Sabotagens S145 a S164 (S142 e S143 reescritas para o texto novo).

### Seed (07a)
`demo.aluno@beltflow.test` (Bia, registro 32, adulta com certificados), `demo.responsavel@beltflow.test` (responsável legal conferido da Lia, 9 anos, e do Davi, 14), `demo.naoconferido@beltflow.test` (responsável legal não conferido do Leo, nascido em 29/02), o Rui (17 anos e 364 dias) e o Caio (18 completos) com um responsável conferido sem conta, um convite pendente e um vencido. Idades calculadas a partir de hoje no fuso da academia, no momento do `db:reset`.

## Sprint 07b — site da academia e CRM de interessados (migrations `20261227000100_crm_site.sql`, `20261227000200_crm_site_fixes.sql`, `20261227000300_lead_outcome_list.sql`, `20261227000400_crm_site_review_fixes.sql` e `20261227000500_crm_conversion_guardian.sql`)
Contrato: `docs/sprints/sprint-07/CONTRACT_07B.md`; plano: `docs/sprints/SPRINT_07_PLAN.md` (seções 4, 5, 6, 7 e 9). Não destrutivas. Etapa, origem, motivo da perda, período, tipo de evento, canal e resultado são **texto com CHECK nomeado** (não enum): a lista cresce numa migration sem `ALTER TYPE`.

### Tabelas novas e mudanças
| Tabela ou mudança | Colunas | Acesso |
|---|---|---|
| `leads` | `academy_id`, `full_name`, `phone`, `email`, `for_minor`, `participant_first_name` (uma palavra, só quando é para um filho menor), `participant_age` (3–99), `class_id` e `trial_class_id` (FK compostas com `classes`), `preferred_period` (`morning`/`afternoon`/`evening`), `message` (até 500), `source` (`site`, `walk_in`, `instagram`, `referral`, `phone`, `other`), `stage` (`new`, `contacted`, `trial_scheduled`, `converted`, `lost`), `trial_on`, `lost_reason` (`price`, `schedule`, `distance`, `no_response`, `other`), `consent_text_version`, `consent_at`, `suspected_spam`, `converted_student_id` (FK composta com `students`), `last_activity_at`, `anonymized_at`, `created_by` (nulo quando veio do site) | SELECT por **dono e admin** (`can.seeLeads`, D-S7-11); escrita só pelas RPCs; auditada **com máscara**. CHECKs nomeados: `leads_minor` (para mim nunca é menor de 18; para filho exige idade < 18 e primeiro nome), `leads_contact` (nome e telefone ou e-mail enquanto aberto), `leads_cleared` (anonimizado ou convertido sem nenhum dado pessoal), `leads_lost`, `leads_converted`, `leads_trial`, `leads_site_consent`, `leads_spam` (quarentena só de pedido novo do site) e os de formato. Índices para a lista (S10), as etapas, as aulas de hoje, a quarentena, a deduplicação e o prazo de guarda |
| `lead_events` | `lead_id` (FK composta, cascata), `kind` (`stage_change`, `contact_attempt`, `trial_scheduled`, `site_request`, `note`), `from_stage`, `to_stage`, `channel` (`whatsapp`, `phone`, `in_person`, `instagram`, `other`), `outcome` (`reached`, `no_answer`, `left_message`, 000300), `note` (até 300; até 500 no `site_request`), `trial_on`, `trial_class_id`, `lost_reason`, `actor_id`; e, só no `site_request` (000400, `lead_events_request_fields`), os campos **não pessoais** do pedido repetido: `for_minor`, `participant_age` (3–99), `class_id` (FK composta com `classes`), `preferred_period` | SELECT por dono e admin. Imutável (`lead_events_guard`): só a anonimização (limpa `note` e `outcome`) e o DELETE em cascata do lead. Auditada com máscara |
| `academy_sites` | `academy_id` (PK), `headline` (2–80), `about` (até 1500), `address_line`, `whatsapp` (só dígitos, com DDI), `instagram` (só o usuário), `contact_email`, `logo_path` (`<academy_id>/logo-<uuid>.png\|jpg`), `published`, `published_at/by`, `unpublished_at/by`, `privacy_text_version`, `updated_by` | SELECT pela equipe da academia (prévia) e pela **equipe BeltFlow** (editor); o anônimo nunca lê a tabela. Escrita só pelas RPCs. Auditada (`audit_row`) |
| `public_rate_limits` | `bucket` (`lead_ip`, `lead_ip_wide` — 000400, `lead_academy`), `key_hash` (o HMAC do IP /64 ou IPv4, o HMAC do /48 do IPv6, ou o id da academia), `window_start`, `count` | RLS ligada, **sem grant e sem policy**: só `submit_public_lead` usa |
| `classes.show_on_site` | boolean, padrão `false` | Escrita por `set_class_show_on_site`; mapa do histórico |

### Funções
| Função | Quem | Regras |
|---|---|---|
| `public_site(p_slug text)` → `jsonb` | **só `anon`** (o `authenticated` não executa: o site usa um cliente sem cookies) | Lista fechada: `name`, `city`, `state`, `headline`, `about`, `address_line`, `whatsapp`, `instagram`, `contact_email`, `logo_path`, `privacy_text_version`, `classes` (`id`, `name`, `audience`, `min_age`, `max_age`, `schedules`: `weekday`, `starts_at` "HH:MI", `duration_minutes`). Só turmas `show_on_site`, não arquivadas, e a grade ativa; sem professor. Academia inexistente, suspensa ou sem site publicado: `null` (a página dá 404 igual) |
| `submit_public_lead(p_slug text, p_payload jsonb, p_ip_hash text, p_ip_wide_hash text default null)` → `void` (assinatura de 000400; a de 3 argumentos foi removida) | **só `service_role`** | `p_ip_hash`: HMAC-SHA-256 em hex minúsculo (64), calculado no servidor (`lead_invalid_ip_hash` para outra coisa); `p_ip_wide_hash`: o HMAC do /48 do IPv6 (nulo no IPv4), mesmo formato. Payload estrito: `full_name`, `phone`, `email`, `for_minor`, `participant_first_name`, `participant_age`, `class_id` (turma do site), `preferred_period`, `message`, `consent_text_version` (**só versões de `private.site_consent_versions()`**, hoje `2026-12-site-provisorio`; outra → `lead_consent_required`). Textos livres sem caractere de controle nem de direção (`private.has_unsafe_text`). Limite por IP: **5 em 10 minutos e 20 em 24 h** (janelas de 1 minuto, trava consultiva; a recusa não conta); pelo prefixo largo: **60 em 24 h** → `rate_limited`. Apaga janelas com mais de 25 h e a quarentena com mais de 7 dias **só da academia do pedido** (sob a trava dela; a limpeza global fica no `anonymize_stale_leads`). **Enchente** (academia acima de **200 pedidos em 24 h**): o pedido entra em quarentena (`suspected_spam`), até **500**; cheia, **sai o pedido em quarentena mais antigo** e o novo fica. **Deduplicação** (fora da enchente): o mesmo telefone ou e-mail, o mesmo `for_minor` e o mesmo primeiro nome do participante (sem diferenciar maiúsculas), num lead aberto **fora da quarentena** criado nas últimas 24 h, não muda nada no lead: vira um evento `site_request` com a mensagem e os campos não pessoais do pedido novo, **no máximo 3 por lead em 24 h** (acima, nada é gravado). Filho diferente ou "para mim" com o mesmo contato é lead novo. Resposta igual em todos os casos aceitos |
| `create_lead(p_academy_id, p_source, p_full_name, p_phone, p_email, p_for_minor, p_participant_first_name, p_participant_age, p_class_id, p_preferred_period, p_message)` → `uuid` | dono e admin (`manageLeads`) | Origem nunca `site` (`lead_invalid_source`); mesmas validações de campo do site (idade opcional) |
| `update_lead_stage(p_lead_id, p_stage, p_trial_on, p_trial_class_id, p_lost_reason)` | dono e admin | Para frente pode pular; `lost` de qualquer etapa aberta com motivo da lista; `lost` só reabre para `contacted` (e limpa `trial_on` e `trial_class_id`, 000400); reagendar a aula pode (para a mesma data e turma não grava nada, nem evento); `converted` só pela conversão; aula a partir de hoje no fuso da academia, turma da academia não arquivada. Evento `stage_change` ou `trial_scheduled` |
| `add_lead_event(p_lead_id, p_kind, p_channel, p_outcome, p_note)` → `uuid` | dono e admin | `contact_attempt` (canal obrigatório, resultado da lista) ou `note`; nota até 300, sem caractere de controle nem de direção (`lead_invalid_payload`; quebra de linha pode). A tentativa de contato num lead `new` o leva a `contacted` (com o evento) |
| `convert_lead_to_student(p_lead_id, p_full_name, p_birth_date, p_email, p_phone, p_status, p_enrolled_on, p_declared_belt, p_declared_degree, p_notice_version, p_guardian_full_name, p_guardian_email, p_guardian_phone, p_guardian_relationship, p_guardian_is_legal)` → `uuid` (aluno; os 5 do responsável com `default null`, assinatura de 000500; a de 10 argumentos foi removida) | dono e admin | Confere antes o nome (2–120, sem controle nem direção: `lead_conversion_invalid_name`) e o e-mail (`lead_conversion_invalid_email`), chama **`create_student`** (as mesmas regras) e liga o lead na mesma transação; o lead perde nome, contato, primeiro nome e mensagem; perdido não converte (`lead_not_open`). **Lead de criança (`for_minor`, 000500):** o responsável é obrigatório (nome e parentesco: `lead_conversion_guardian_required`; nome 2–120 sem controle: `lead_conversion_invalid_guardian_name`; e-mail: `lead_conversion_invalid_guardian_email`; telefone 10–13 dígitos: `lead_conversion_invalid_guardian_phone`; telefone ou e-mail: `lead_conversion_guardian_contact_required`); na mesma transação cria o aluno, o responsável e o vínculo (**`create_and_link_guardian`**, legal por padrão) e, se o status pedido é ativo e o aluno é menor, ele nasce Experimental e é ativado por **`change_student_status`** (que exige o responsável legal: `minor_requires_guardian`, e tudo é desfeito); só então o contato do lead é limpo. Lead de adulto: os parâmetros do responsável são ignorados |
| `delete_lead(p_lead_id)`, `release_spam_lead(p_lead_id)`, `discard_spam_leads(p_academy_id)` → `integer` | **dono** (`deleteLead`) | Excluir apaga o lead e o histórico; liberar tira da quarentena; descartar apaga toda a quarentena |
| `anonymize_stale_leads(p_now timestamptz default now())` → `integer` | **sem grant para `authenticated`** (postgres/pg_cron ou `service_role`) | Lead não convertido, fora da quarentena, sem atividade (no lead **ou no histórico**) há 180 dias, **datas no fuso da academia**: limpa nome, contato, primeiro nome, mensagem e as notas e resultados do histórico; guarda etapa, origem, idade e datas. Também apaga a quarentena com mais de 7 dias. O agendamento entra com o Supabase de nuvem |
| `set_class_show_on_site(p_class_id, p_show)` | dono e admin (`showOnSite`) | Turma arquivada não vai para o site |
| `set_site_published(p_academy_id, p_published)` | **dono** (`publishSite`) | Grava quem e quando (publicar e despublicar); sem conteúdo, `site_not_configured`; repetir o estado não grava nada |
| `platform_save_academy_site(p_slug, p_headline, p_about, p_address_line, p_whatsapp, p_instagram, p_contact_email, p_logo_path, p_privacy_text_version)` → `text` | **só `platform_admins`** (D-S7-6) | Toca só `academy_sites` daquela academia; o logo tem de estar no `site-assets`, na pasta da academia; devolve o caminho do logo anterior quando trocado ou tirado (a aplicação apaga o objeto), senão `null`; não mexe na publicação. Chamada, endereço, e-mail e versão sem caractere de controle nem de direção; o "sobre" aceita quebra de linha (000400) |
| `private.audit_row_masked(colunas...)` | gatilho | Grava no `audit_logs` as colunas passadas como `oculto` (ou `alterado` no lado novo, quando mudaram); nulo continua nulo. Em `leads` (nome, telefone, e-mail, primeiro nome, mensagem) e `lead_events` (nota, resultado). **INSERT e DELETE de lead em quarentena não são gravados** (000400: a enchente não faz o `audit_logs` crescer); a liberação pelo dono (UPDATE) continua auditada |
| `private.has_unsafe_text(p_text, p_multiline)` | auxiliar (sem grant) | Verdadeiro com caractere de controle (`[[:cntrl:]]`) ou de direção (U+202A–U+202E, U+2066–U+2069); nos campos de várias linhas (mensagem, nota, "sobre"), `\n`, `\r` e tab valem |
| `private.site_consent_versions()` → `text[]` | auxiliar (sem grant) | Versões aceitas do texto de consentimento do site. Mudou `SITE_CONSENT_VERSION` (`src/components/site/legal.ts`): migration nova com a versão aqui (`tests/unit/site-consent-version.test.ts` falha antes) |

Ordem do `revoke`: toda migration que repetir `revoke execute on all functions in schema public from public, anon` devolve **logo depois** `grant execute on function public.public_site(text) to anon` (o pgTAP positivo A7 e o `01_rls_baseline` quebram sem isso).

### Storage
Bucket **público** `site-assets` (1 MB, PNG e JPEG; o conteúdo é público pela URL). Policies só para a equipe BeltFlow: SELECT, INSERT (nome `<academy_id>/logo-<uuid>.png|jpg` de uma academia que existe; 000200 corrige a conferência) e DELETE (o logo em uso não sai). O anônimo **não lista** o bucket; o dono da academia não envia.

### Histórico (06b)
`leads` e `lead_events` (tipo `students`) e `academy_sites` (tipo `settings`) entram no mapa; `classes.show_on_site` também. As colunas mascaradas nunca mostram o valor; o teste estático confere a lista do gatilho e os rótulos das listas fechadas contra o app.

### Chaves de erro novas
`lead_invalid_payload`, `lead_invalid_ip_hash`, `lead_invalid_name`, `lead_contact_required`, `lead_invalid_phone`, `lead_invalid_email`, `lead_invalid_age`, `lead_minor_self`, `lead_invalid_participant_name`, `lead_invalid_period`, `lead_message_too_long`, `lead_invalid_class`, `lead_consent_required`, `lead_invalid_source`, `lead_invalid_stage`, `lead_invalid_transition`, `lead_stage_unchanged`, `lead_conversion_required`, `lead_trial_date_required`, `lead_trial_date_past`, `lead_lost_reason_required`, `lead_invalid_event_kind`, `lead_invalid_channel`, `lead_invalid_outcome`, `lead_note_required`, `lead_note_too_long`, `lead_in_quarantine`, `lead_anonymized`, `lead_already_converted`, `lead_not_open`, `lead_not_in_quarantine`, `site_not_configured`, `site_invalid_input`, `site_invalid_headline`, `site_invalid_about`, `site_invalid_address`, `site_invalid_whatsapp`, `site_invalid_instagram`, `site_invalid_email`, `site_invalid_logo`, `site_invalid_privacy_version`, `rate_limited`, `lead_conversion_invalid_name` e `lead_conversion_invalid_email` (000400), `lead_conversion_guardian_required`, `lead_conversion_invalid_guardian_name`, `lead_conversion_invalid_guardian_email`, `lead_conversion_invalid_guardian_phone` e `lead_conversion_guardian_contact_required` (000500) (mais as já existentes `not_found`, `forbidden`, `not_authenticated`, `class_archived`, `immutable_record` e as do `create_student` na conversão).

### Testes
pgTAP `31_crm_site.sql` (202 asserções): estrutura, grants e RLS (o anon executa só `public_site`, positivo e negativo); chaves exatas do `public_site`; publicar e despublicar; o formulário (aceite, recusas, deduplicação sem mudar nenhum campo, limite por IP e janelas, quarentena, teto e limpeza); CHECKs; funil e conversão pelas regras do `create_student`; papéis; isolamento por UUID conhecido e a porta da plataforma; anonimização com relógio fixo (a borda de 180 dias no fuso da academia) e o `audit_logs` sem nenhum dado pessoal. `01_rls_baseline` passa a aceitar só `public.public_site` para o anon. Sabotagens S165 a S213 (grupo `07b`); mutações L01 a L18; correções da revisão (000400): pgTAP `32_crm_site_review.sql` (68 asserções: grants da nova assinatura, enchente com 701 hashes — o pedido legítimo fica na quarentena e o mais antigo sai, o `audit_logs` não cresce —, deduplicação, 3 eventos por dia, consentimento, controle e direção, prefixo largo 60/dia, conversão, funil e limpeza por academia) e sabotagens S214 a S237; conversão da criança com o responsável (000500): pgTAP `33_crm_conversion_guardian.sql` (43 asserções: só a assinatura nova e do authenticated; a criança nasce com o responsável legal com o contato do lead, editável; ativa nasce Experimental e é ativada; recusas desfazem tudo e o lead continua com o contato; adulto não muda; papéis; outra academia) e sabotagens S238 a S246; o E31 do `31_crm_site` passa o responsável não legal; `tests/unit/audit-map.test.ts` reconhece o gatilho mascarado. Desempenho (S10): `supabase/tests/perf/crm_leads.mjs` (10 mil leads, RLS ligada).

### Seed (07b)
Site publicado da Academia Demo (`/a/academia-demo`), com as turmas Adulto — Fundamentos, Kids — 6 a 11 anos e Treino livre no site e a turma Competição (sem grade) fora; a Academia Vizinha (`/a/academia-vizinha`) com site não publicado e sem equipe; interessados em todas as etapas (dois do site, um para um filho; recepção; contatado; aula hoje e daqui a 3 dias; perdido; convertido ligado a um aluno experimental existente; um anonimizado; um em quarentena).

## Sprint 08a — ações da academia e resultados (migrations `20261228000100_actions.sql`, `20261228000200_results.sql`, `20261228000300_actions_refresh_array.sql` e `20261228000400_actions_review_fixes.sql`)
Contrato: `docs/sprints/sprint-08/CONTRACT_08A.md`; plano: `docs/sprints/SPRINT_08_PLAN.md` (seções 3, 5, 6, 7 e 9). Não destrutivas. Tipo, situação, assunto, evento, canal, resultado e motivo são **texto com CHECK nomeado**. Nenhuma mensagem sai do banco nem do app (D-S8-4); nenhum aviso decide graduação.

### Tabelas novas e mudanças
| Tabela ou mudança | Colunas | Acesso |
|---|---|---|
| `alert_settings` | `academy_id` (PK), `absence_short_days` (7), `absence_long_days` (15), `invoice_overdue_days` (3), `lead_unattended_hours` (24), `certificate_pending_days` (7), `class_low_rate` (50, %), `class_low_weeks` (4), `enabled_kinds` (os 7), `pilot_started_on`, `last_refreshed_at`, `updated_by/at`. CHECKs: dias 1–90, horas 1–168, % 10–90, semanas 2–12, **leve < abandono** (`alert_settings_absence_order`), sinais da lista | SELECT pela equipe (RLS); escrita só por `save_alert_settings` (dono) e pela atualização (`last_refreshed_at`). Uma linha por academia (gatilho `academies_init_alert_settings` + backfill) |
| `alerts` | `kind` (`absence_short`, `absence_long`, `invoice_overdue`, `lead_unattended`, `graduation_ready`, `certificate_pending`, `class_low_attendance`), `subject_type` (`student`, `invoice`, `lead`, `graduation`, `class`), `subject_id`, `student_id` (FK composta; nulo em interessado e turma), `dedupe_key` (**único por academia**, `alerts_dedupe_unique`), `status` (`open`, `snoozed`, `done`, `dismissed`, `resolved`, `expired`), `opened_at`, `snoozed_until`, `closed_at`, `close_reason`, `evidence` (`{"type","id"}`; **obrigatória** em done/resolved/expired), `details` (sem dado pessoal) | **Sem SELECT direto** (RLS ligada, nenhum grant): leitura só pelas funções, com o filtro por papel |
| `alert_events` | `kind` (`opened`, `action`, `snooze`, `dismiss`, `auto_close`, `reopen`), `channel` (`whatsapp`, `phone`, `in_person`, `other`), `outcome` (`reached`, `no_answer`, `left_message`), `reason` (dispensa: `handled_elsewhere`, `student_notified`, `not_applicable`, `other` com nota; ou o motivo do fechamento automático), `note` (até 300), `snoozed_until`, `evidence` (só no `auto_close`), `actor_id` (nulo = sistema) | Sem SELECT direto. Imutável (`alert_events_guard`): só a cascata da limpeza e o `set null` do autor |
| `message_templates` | PK (`academy_id`, `kind`: `absence_short`, `absence_long`, `invoice_overdue`, `lead_unattended`), `body` (1–500), `version`, `updated_by/at`. Sem linha = texto padrão do app | SELECT pela equipe; escrita só por `save_message_template` (dono) |
| `students.contact_opt_out`, `guardians.contact_opt_out` | boolean, padrão `false` ("não quer mensagens") | Só por `set_contact_opt_out` (dono e admin); auditado |

### Os sinais (`private.refresh_alerts_core(academia, hoje, agora, com_elegibilidade)`)
| Sinal | Abre quando | Chave (episódio) | Fecha sozinho com a evidência |
|---|---|---|---|
| Sem treinar / possível abandono | Aluno **ativo**, não arquivado, que já treinou, com N dias de calendário desde a última presença em aula não cancelada (no fuso da academia). Afastado, inativo, cancelado, arquivado, experimental e "nunca treinou" não abrem | `absence:<aluno>:<última presença>`: o leve **vira** possível abandono no mesmo aviso (`details.escalated_on`) | Presença nova (`attendance`); mudança de situação ou arquivamento (`student_status`); a presença do episódio corrigida → `expired` (`attendance_corrected`) |
| Mensalidade vencida | Fatura `open`/`partial` vencida há N dias (`details.amount_cents` = saldo) | `invoice_overdue:<fatura>` | Paga (`payment`, o pagamento); cancelada → `expired` (`invoice_cancelled`). Estorno reabre (`reopen`) |
| Interessado sem atendimento | Lead `new` há N horas, fora da quarentena, não anonimizado | `lead_unattended:<lead>` | Saiu de `new` (`lead_stage`, o evento do lead); apagado, anonimizado ou em quarentena → `expired` (`lead_removed`) |
| Pronto para avaliação | `situation = 'ready'` no cálculo da Sprint 04 (`private.graduation_eligibility_rows`) | `graduation_ready:<aluno>:<graduation_id do passo atual>` | Graduou (`graduated`, a graduação nova); deixou de ser elegível (`not_eligible`) |
| Certificado pendente | Graduação certificável (regra da 06a), sem certificado ativo, aprovada há N dias e **nos últimos 90 dias** | `certificate_pending:<graduação>` | Certificado emitido (`certificate_issued`); graduação anulada ou não certificável → `expired`. Certificado cancelado reabre |
| Turma com baixa frequência | `private.attendance_rate` da turma abaixo do limite nas últimas N semanas, com pelo menos 4 aulas não canceladas | `class_low_attendance:<turma>` | Voltou ao limite (`class_recovered`, com a frequência e a janela); arquivada → `expired` |

- Com ação registrada, o fechamento automático dá `done`; sem ação, `resolved`. O **dispensado não volta** no mesmo episódio; o fechado sozinho reabre quando a condição volta (`reopen`). Silêncio vencido volta para a lista (a lista já o mostra aberto no dia).
- Sinal desligado não abre aviso novo; o aberto dele só fecha pela condição.
- As condições do dia ficam numa lista em memória (`private.alert_condition[]`, migration 000300), sem tabela temporária (o `db lint` não enxerga tabela temporária). `get_alert` e `alert_history` são `VOLATILE` (chamam `private.alert_row`, que pode travar a linha).
- A elegibilidade (o passo caro: o cálculo da Sprint 04 aluno por aluno) roda na **primeira atualização do dia**, quando o dono força ou depois de mudar as configurações (`save_alert_settings` zera `last_refreshed_at`); nas outras, o aviso aberto só fecha se o passo atual mudou. Em produção, a rodada da madrugada (`pg_cron`) cobre isso.
- `public.graduation_eligibility` virou um invólucro de `private.graduation_eligibility_rows` (o mesmo cálculo, mesmo papel e mesmas recusas): a atualização roda com qualquer papel e sem sessão.

### Quem vê (tabela 6, D-S8-3): `private.alert_kinds_for(papel, aprova)` = `alertKindsFor` (`src/lib/permissions/roles.ts`)
Dono: os 7. Admin: todos menos "pronto para avaliação". Professor: ausência (só dos alunos com matrícula aberta numa turma ativa em que ele é o professor padrão, `classes.default_instructor_id` = a ficha ATIVA ligada ao vínculo) e certificado pendente; com a marca `graduation.approve`, também "pronto para avaliação". Financeiro: mensalidade. `private.alert_in_scope` aplica isso em `list_alerts`, `alert_counts`, `get_alert`, `alert_history`, `act_on_alert`, `snooze_alert` e `dismiss_alert` (aviso fora do escopo ou de outra academia: `alert_not_found`).

### Funções
| Função | Quem | Regras |
|---|---|---|
| `refresh_academy_alerts(p_academy_id, p_force default false)` → `integer` | membro ativo; `p_force` só o dono | Sem `p_force`, devolve 0 se a última atualização tem menos de 10 minutos (antes e depois da trava consultiva `pg_advisory_xact_lock('alerts:<academia>')`). Devolve o número de mudanças (abertos, reabertos, atualizados, fechados, silêncios vencidos). Idempotente |
| `list_alerts(p_academy_id, p_kind, p_subject_id, p_include_snoozed)` | membro | Abertos (e silenciados, se pedido), o mais antigo primeiro; `p_subject_id` = o assunto **ou o aluno** (a ficha do aluno traz as mensalidades). `details` ganha os campos do dia (`days`, `hours`). `contact`: adulto → ele; menor → o responsável **legal** (o que pode receber primeiro); `blocked_reason` `opt_out` (sem telefone nem WhatsApp), `no_phone`, `no_legal_guardian`; interessado → o contato do lead; os outros tipos → nulo |
| `alert_counts(p_academy_id)` → `(kind, open_count)` | membro | Todos os tipos do papel, com zero |
| `get_alert(p_alert_id)` | quem vê | **Acréscimo ao contrato**: as colunas da lista + `closed_at`, `close_reason`, `evidence` (cabeçalho do histórico, também do aviso fechado) |
| `alert_history(p_alert_id)` → `(id, kind, channel, outcome, reason, note, snoozed_until, actor_name, created_at, evidence)` | quem vê | `evidence` no fim é **acréscimo ao contrato** (o fechamento automático) |
| `act_on_alert(p_alert_id, p_channel, p_outcome, p_note)` → `uuid` | quem vê | Canal e resultado da lista (obrigatórios), nota até 300 sem caractere de controle (quebra de linha pode): `alert_invalid_action`; fechado: `alert_closed`; o silenciado volta a aberto |
| `snooze_alert(p_alert_id, p_until)` | quem vê | De amanhã a hoje + 30 (fuso da academia): `alert_invalid_snooze` |
| `dismiss_alert(p_alert_id, p_reason, p_note)` | quem vê | Motivo da lista; `other` exige nota: `alert_invalid_reason` |
| `save_alert_settings(p_academy_id, p_settings jsonb)` | dono | Só as chaves da tabela; chave ausente mantém o valor; inteiros nas faixas; leve < abandono; sinais da lista sem repetição; piloto `AAAA-MM-DD` de 2020 até hoje ou nulo. Tudo o mais: `alert_settings_invalid` |
| `save_message_template(p_academy_id, p_kind, p_body)` | dono | Até 500, sem controle (quebra de linha pode), aparado; texto novo sobe a versão; vazio apaga a linha (`message_template_invalid`) |
| `set_contact_opt_out(p_subject_type, p_subject_id, p_value)` | dono, admin | `student` ou `guardian` (`invalid_kind`); de outra academia: `not_found`; repetir o valor não grava |
| `purge_old_alerts()` → `integer` | **só `service_role`** | Apaga avisos fechados há mais de 13 meses, com o histórico (D-S8-13) |
| `academy_results(p_academy_id, p_month)` → `(metric, numerator, denominator, value, window_start, window_end)` | dono, admin | Os 8 indicadores em ordem fixa: `attendance_rate`, `delinquency_rate` (centavos), `lead_conversion`, `retention`, `reengagement`, `paid_after_reminder` (numerador em centavos, denominador = faturas lembradas, `value` nulo), `graduations`, `new_enrollments` (contagem, denominador nulo). `value` = % com 1 casa, nulo sem denominador. Janela: o mês, até hoje no corrente. Mês inválido, futuro ou antes de 2020: `results_invalid_month` |
| `academy_results_rows(p_academy_id, p_month, p_metric)` → `(row_type, row_id, label, occurred_on, in_numerator)` | dono, admin | A lista de prova: os registros do denominador (ou da contagem), marcando os do numerador (`results_invalid_metric`). As duas funções somam a MESMA lista (`private.results_rows`) |

Definições dos indicadores (`private.results_rows`): frequência = presenças ÷ (presenças + faltas) nas aulas não canceladas do mês; inadimplência = saldo das faturas abertas e parciais ÷ valor das faturas não canceladas da competência já vencidas (a regra do `finance_summary`); conversão = leads criados no mês (fora da quarentena) cujo aluno convertido passou a ativo em `student_status_events` (D-S7-15); retenção = ativos no início do mês ainda ativos no fim (`private.student_status_at`, pelo histórico de situações; sem histórico, a situação atual de quem já existia); reengajamento = avisos de ausência com a primeira ação no mês em que o aluno treinou de novo em até 14 dias; recebido após lembrete = pagamentos (sem estorno) em até 14 dias da primeira ação nas faturas lembradas no mês; avaliações = graduações do mês (anuladas e ponto de partida fora), numerador dentro dos critérios; novas matrículas = alunos que passaram a ativo no mês.

### Histórico (06b)
`alert_settings` e `message_templates` (tipo `settings`) e as colunas `contact_opt_out` entram no mapa. A gravação de `last_refreshed_at` **não** entra no `audit_logs` (o gatilho do UPDATE tem a condição). `alerts` e `alert_events` ficam fora (são o próprio registro; `tests/unit/audit-map.test.ts` confere).

### Chaves de erro novas
`alert_not_found`, `alert_closed`, `alert_invalid_action`, `alert_invalid_snooze`, `alert_invalid_reason`, `alert_settings_invalid`, `message_template_invalid`, `results_invalid_month`, `results_invalid_metric` (e as existentes `forbidden`, `not_found`, `not_authenticated`, `invalid_kind`, `immutable_record`).

### Testes
pgTAP `34_actions.sql` (188 asserções, relógio fixo em 15/06/2026: estrutura e grants; os 7 sinais e os casos de borda; as bordas de 7 e 15 dias; deduplicação, índice único e idempotência; papéis e o filtro do professor; contato; agir, silenciar, dispensar e histórico; fechamento com evidência, reabertura, episódio novo e a escalada no mesmo aviso; sinal desligado; configurações e modelos; "não quer mensagens"; guarda; isolamento por UUID conhecido; trava de 10 minutos) e `35_results.sql` (46 asserções: os 8 indicadores de março de 2026 com os valores escritos à mão e a lista de prova de cada um; recusas; papéis; isolamento). Sabotagens S247 a S300 (grupo `08a`); S20 e S23b passam a mutar `private.graduation_eligibility_rows`. Mutações K01 a K20 (`scripts/db-mirror-mutations.mjs`). Desempenho (A9): `supabase/tests/perf/actions_refresh.mjs` (2 mil alunos, 100 mil presenças, 20 mil mensalidades, 1.200 com faixa) e a corrida de duas sessões (A2).

### Seed (08a)
Na Academia Demo: quatro alunos fictícios na turma "Competição" (6 aulas, 40% de frequência) com a última presença há 8 (uma criança, a mensagem vai ao responsável legal), 9, 13 e 18 dias; um interessado novo há 30 horas; uma graduação de faixa de 10 dias sem certificado; depois a atualização: avisos abertos de cada tipo, um silenciado (possível abandono, 3 dias), um feito (interessado contatado) e um dispensado (mensalidade "já resolvido fora do app").

### Correções das revisões (migration `20261228000400_actions_review_fixes.sql`, 20/12/2026)
Fonte: `docs/sprints/sprint-08/REVIEWS_08A.md`, itens 1 a 25. Não destrutiva (colunas novas, um CHECK ampliado, uma visão privada, funções recriadas; as RPCs de um aviso trocam de assinatura e as antigas saem). O que vale agora (onde contradiz as tabelas acima, vale isto):

| Mudança | Como fica |
|---|---|
| `alert_settings` | Colunas novas `last_refresh_error_at` (a última falha da rodada) e `graduation_refreshed_on` (o dia da última conferência de "pronto para avaliação"). Operacionais: fora do `audit_logs` (o gatilho do UPDATE ignora as três colunas da rodada), no mapa com `listed = false` |
| `alert_events.outcome` | Ganha `message_sent` ("Mensagem enviada": o "Sim, mandei" depois de abrir o WhatsApp) |
| `alert_events` | `TRUNCATE` recusado (`alert_events_no_truncate`). A guarda ganha uma exceção controlada: só `private.purge_lead_alert_notes` troca a nota (por nula, ou pelo texto fixo "Nota apagada com os dados do interessado." na dispensa "outro", que exige nota) |
| Ausência | Os dias contam de `greatest(última presença, última volta à ativa)` (`student_status_events`, `to_status = 'active'` vindo de outra situação). A chave é `absence:<aluno>:<essa data>` em `to_char(..., 'YYYY-MM-DD')`; `details.since` guarda a volta quando ela é a referência. O aviso de um episódio anterior fecha com a volta à ativa como evidência |
| Escalada | O leve **dispensado** que vira possível abandono volta a `open` (evento `reopen`); o **silenciado** acorda. Possível abandono, mensalidade, interessado, certificado e pronto para avaliação dispensados continuam dispensados (o mesmo fato) |
| Turma | Chave `class_low_attendance:<turma>:<dia em que abriu>` (o episódio). Fecha como `class_recovered` **só** com ≥ 4 aulas e frequência ≥ limite; com poucas aulas ou sem chamada, continua aberto. A turma dispensada guarda `details.episode_ended_on` quando recupera de verdade (ou é arquivada); a próxima queda abre aviso novo, sem herdar abertura nem ações |
| Pronto para avaliação | A graduação do passo anulada fecha `expired`/`graduation_voided` (evidência: a graduação anulada). `not_eligible` grava `{"type": "eligibility_check", "id": null, "on": dia}` |
| Evidências | Arquivado: `{"type": "archived", "id": aluno, "archived_at"}`; mudança de situação: o evento que levou à situação atual (sem ele, `{"type": "student"}`) |
| Rodadas | `refresh_academy_alerts` é **leve** (sem a elegibilidade): sem `p_force`, 10 minutos; com `p_force` (só o dono), no máximo uma por minuto; falha registrada em `last_refresh_error_at` e 1 minuto sem repetir; não regrava `last_refreshed_at` se a configuração mudou enquanto rodava (`updated_at`). `refresh_graduation_alerts(p_academy_id)` (novo): "pronto para avaliação", só para quem vê o tipo (dono e professor aprovador; os outros recebem 0), uma vez por dia. `refresh_alerts_nightly()` (novo, só `service_role`): a rodada completa de todas as academias ativas, para o `pg_cron` da madrugada. `private.refresh_alerts_core` ganha `p_light` (padrão `true`) |
| `list_alerts` | `(p_academy_id, p_kind, p_subject_id, p_include_snoozed, p_limit default null, p_offset default 0)`. Uma consulta só: a página de ids (ordem de urgência `private.alert_urgency_order()` = `ALERT_URGENCY_ORDER`, depois a data do fato, abertura e id) junta a visão `private.alert_list` (nome, contato, dias, `fact_on` e `last_action`). Colunas novas: `fact_on` (vencimento; referência da ausência; dia do pedido do interessado; dia da graduação do certificado; abertura nos outros) e `last_action` (`{at, channel, outcome, actor_name}`). `p_limit` de 1 a 500 |
| RPCs de um aviso | `get_alert(p_academy_id, p_alert_id)` (+ `fact_on`, `last_action`), `alert_history(p_academy_id, p_alert_id)`, `act_on_alert(p_academy_id, p_alert_id, p_channel, p_outcome, p_note)`, `snooze_alert(p_academy_id, p_alert_id, p_until)`, `dismiss_alert(p_academy_id, p_alert_id, p_reason, p_note)`: o aviso de outra academia (mesmo de quem é da equipe das duas) dá `alert_not_found`. `private.alert_row(academia, aviso, trava)` confere a academia **antes** do `FOR UPDATE` |
| Escopo do professor | `alert_in_scope` exige `starts_on <= hoje` na matrícula |
| Caracteres | `private.alert_text_unsafe` (notas e modelos): controle (o tab e o `\r` inclusive; só `\n` passa), U+2028, U+2029 e direção invisível. A mesma lista do app (`UNSAFE_CHAR_RANGES`); o `db-mirror` compara |
| Corrida da ação | `close_alert` trava o aviso e só então olha as ações: a ação gravada enquanto a rodada esperava dá `done` |
| Interessado apagado ou anonimizado | `delete_lead` e `anonymize_stale_leads` (também na limpeza da quarentena) apagam as notas dos eventos dos avisos dele |
| Resultados | `academy_results` ganha `data_purged` (reengajamento e recebido após lembrete em mês anterior à guarda de 13 meses). `academy_results_rows` ganha `num_weight`, `den_weight` (centavos nos indicadores em dinheiro), `related_on` (vencimento ou último pagamento na janela) e `observing` (ação com menos de 14 dias: pesos zero, fora do denominador). Retenção: o arquivado sai na data do arquivamento. Novas matrículas: a volta de afastamento **não** conta; a de inativo ou cancelado conta (rematrícula) |

Testes: `37_actions_review.sql` (110 asserções, as bordas de cada prazo, a rodada sem a elegibilidade e cada correção), `34` e `35` nas assinaturas novas. Sabotagens S301 a S347 (e S249, S253, S254, S256, S263, S271 a S275, S280 a S282, S286, S299 e S300 atualizadas). Mutações K21 a K31 (e K06 a K10, K12, K13, K15 e L05 na migration nova). Desempenho: o script reprova as duas rodadas da página e a lista da Visão geral acima de 500 ms e confere as duas corridas (a segunda sessão vê a primeira e sai; a ação durante o fechamento vira `done`).

## Sprint 08b — campeonatos (migrations `20261229000100_championships.sql` e `20261229000200_results_rows_student.sql`)
Contrato: `docs/sprints/sprint-08/CONTRACT_08B.md` (seção 1); plano: `docs/sprints/SPRINT_08_PLAN.md` (seções 4, 5, 6, 7 e 9, C1 a C5). Não destrutivas: três tabelas novas e funções novas; `academy_results_rows` é recriada com uma coluna a mais. Organizador, situação, divisão de idade, situação da inscrição e colocação são **texto com CHECK nomeado**. Nenhuma integração: só o link oficial, conferido por gente (D-S8-9, D-S8-11); nada de peso medido (D-S8-10).

### Tabelas novas
| Tabela | Colunas | Acesso |
|---|---|---|
| `championships` | `academy_id` (**nulo = catálogo da BeltFlow**; com valor = evento local da academia; nunca muda, gatilho `championships_guard`), `name` (3–120), `organizer` (`ibjjf`, `cbjj`, `cbjje`, `ajp`, `state_federation`, `other`), `organizer_state` (UF, **só e sempre** com `state_federation`), `city` (2–80), `state` (UF), `starts_on`, `ends_on` (≥ início; entre 2000 e 2100), `registration_deadline` (≤ fim), `official_url` (`private.is_safe_official_url`), `status` (`announced`, `registration_open`, `registration_closed`, `finished`, `cancelled`), `checked_at` (a última conferência; a escrita pelas RPCs grava agora), `notes` (até 300), `created_by`, `created_at`, `updated_at`, `archived_at` | SELECT só das colunas públicas (sem `created_by`): o **catálogo** para quem tem vínculo ativo em alguma academia (`private.is_team_member()`) e para a plataforma; o **evento da academia** para dono, admin e professor dela (o financeiro não). A conta do portal não lê nada por SELECT direto (invariante da 07a). Escrita só pelas RPCs |
| `competition_entries` | `academy_id`, `championship_id`, `student_id` (FK composta com a academia), `belt` (`belt_color`), `age_division` (`kids`, `infant`, `juvenile`, `adult`, `master_1` a `master_7`), `weight_division` (**só o nome**, 1–40, recusa dígito seguido de `kg`, `quilo`, `kilo` ou `lb`), `is_open_class`, `status` (`interested`, `registered`, `confirmed`, `withdrew`), `created_by/at`, `updated_at`. Único `(championship_id, student_id, age_division, weight_division, is_open_class)` (`competition_entries_unique`). Gatilho `competition_entries_guard`: o evento é do catálogo ou da mesma academia (`championship_not_found`); academia, evento e aluno não mudam (`immutable_record`) | RLS ligada, **nenhum grant**: leitura e escrita só pelas funções |
| `competition_results` | `academy_id`, `entry_id` (**único**: um resultado por inscrição; FK composta com a academia), `placement` (`gold`, `silver`, `bronze`, `participated`, `disqualified`, `no_show`), `recorded_by`, `recorded_at`, `notes` (até 300) | Idem |

### O link oficial (`private.is_safe_official_url`, a mesma regra no CHECK e nas RPCs)
`https://` + host com domínio (rótulos de letras, dígitos e hífen; TLD de 2 a 63 letras; porta opcional; **sem `usuário@`**), depois caminho, consulta ou âncora opcionais; de 12 a 300 caracteres; sem espaço, caractere de controle, U+00A0, U+2028/2029, direção invisível (U+202A–202E, U+2066–2069), aspas, `<`, `>` nem barra invertida. O banco nunca busca nada no endereço.

### Quem (plano, tabela 6) = `src/lib/permissions/roles.ts`
`can.seeChampionships` (dono, admin, professor), `can.manageAcademyChampionships` (dono, admin), `can.manageCompetitionEntries` (dono, admin, professor). O professor só mexe nas inscrições e resultados dos alunos com **matrícula vigente** (`starts_on <= hoje` e aberta) numa **turma ativa** em que ele é o professor padrão, pela ficha ATIVA ligada ao vínculo ativo dele (`private.competition_can_manage`, a regra da 08a); fora disso, `forbidden`. Ele **lê** todas as inscrições da academia; a coluna `can_manage` das listas diz quais pode mexer. O catálogo é da plataforma (`platform_admins`), fora da matriz.

### Funções
| Função | Quem | Regras |
|---|---|---|
| `list_championships(p_academy_id, p_from date default null, p_state text default null, p_organizer text default null, p_include_past boolean default false)` → `(id, academy_id, name, organizer, organizer_state, city, state, starts_on, ends_on, registration_deadline, official_url, status, checked_at, notes, created_at, updated_at, archived_at, is_academy_event, athletes_count, stale)` | `seeChampionships` | Catálogo + eventos da academia, sem arquivados. Sem `p_include_past`, só os que terminam hoje ou depois; com ele, também os passados. Próximos primeiro (do mais perto), depois os passados (do mais recente). `p_from`: termina a partir da data. `athletes_count`: alunos da academia no evento que não desistiram. `stale`: `checked_at` há mais de 30 dias. `archived_at` vem sempre nulo aqui |
| `get_championship(p_academy_id, p_championship_id)` → as mesmas colunas | `seeChampionships` | Também o **arquivado** (a ficha do aluno e o quadro apontam para ele). Evento de outra academia ou inexistente: `not_found` |
| `save_academy_championship(p_academy_id, p_championship_id, p_payload jsonb)` → `uuid` | `manageAcademyChampionships` | Cria (id nulo) ou edita evento **da academia**; `checked_at` = agora. Catálogo: `championship_not_editable`; de outra academia, inexistente ou arquivado: `not_found` |
| `archive_academy_championship(p_academy_id, p_championship_id)` | `manageAcademyChampionships` | Só evento da academia (catálogo: `championship_not_editable`). **Sempre arquiva, nunca apaga**: inscrições e resultados ficam na ficha, no quadro e no portal. Arquivar de novo não muda nada |
| `platform_save_championship(p_championship_id, p_payload jsonb)` → `uuid` | só `platform_admins` (`forbidden`) | Catálogo; id de evento de academia, inexistente ou arquivado: `championship_not_found`. Auditado com o ator da plataforma (`academy_id` nulo no `audit_logs`) |
| `platform_archive_championship(p_championship_id)` | só `platform_admins` | Idem |
| `save_competition_entry(p_academy_id, p_entry_id, p_payload jsonb)` → `uuid` | `manageCompetitionEntries` + filtro do professor | JSON: `championship_id`, `student_id` (só na criação; na edição, se vierem, iguais), `belt`, `age_division`, `weight_division`, `is_open_class` (booleano), `status` (padrão `interested`). Aluno da academia (`not_found`), não arquivado; evento visível e não arquivado (`championship_not_found`), não cancelado; repetida: `competition_entry_duplicate`; "desistiu" com resultado: `competition_entry_has_result`; o resto: `competition_entry_invalid` |
| `delete_competition_entry(p_academy_id, p_entry_id)` | idem | Só sem resultado (`competition_entry_has_result`) |
| `record_competition_result(p_academy_id, p_entry_id, p_placement, p_notes default null)` | idem | Grava ou troca. Só a partir do dia de início no fuso da academia (`competition_result_too_early`); desistente, evento cancelado, colocação fora da lista ou nota com controle: `competition_result_invalid`; evento arquivado: `championship_not_found` |
| `clear_competition_result(p_academy_id, p_entry_id)` | idem | Apaga o resultado (sem resultado, nada muda) |
| `list_competition_entries(p_academy_id, p_championship_id)` → `(entry_id, championship_id, student_id, student_name, belt, age_division, weight_division, is_open_class, status, placement, result_notes, recorded_at, can_manage, created_at, updated_at)` | `seeChampionships` | As inscrições da academia no evento (também arquivado). Evento de outra academia: `not_found` |
| `student_competitions(p_academy_id, p_student_id)` → `(entry_id, championship_id, championship_name, organizer, city, state, starts_on, ends_on, official_url, championship_status, is_academy_event, belt, age_division, weight_division, is_open_class, status, placement, result_notes, recorded_at, can_manage)` | `seeChampionships` | Histórico do aluno, do mais recente. Aluno de outra academia: `not_found` |
| `medal_board(p_academy_id, p_year int)` → `(championship_id, name, starts_on, gold, silver, bronze, participated)` | `seeChampionships` | Por evento que **começou** no ano, só os com resultado (arquivados inclusive). `participated` conta só "Participou". O total sai da soma. Ano fora de 2000–2100: `championship_invalid` |
| `portal_competitions(p_slug text, p_student_id uuid)` → `(championship_id, name, organizer, starts_on, ends_on, city, state, official_url, belt, age_division, weight_division, is_open_class, placement)` | aluno adulto ou responsável legal **conferido** (`private.portal_resolve`) | Só eventos com resultado, ou com inscrição **confirmada** em evento não cancelado nem arquivado. Sem notas, situação interna nem outros alunos. O parâmetro é `p_slug` (como no contrato), não `p_academy_slug` como nas outras `portal_*` |
| `academy_results_rows(p_academy_id, p_month, p_metric)` (recriada, `20261229000200`) | dono, admin | **+ `student_id`** no fim: o aluno da marcação, da fatura, do aviso ou da graduação; o próprio na retenção e nas novas matrículas; o aluno em que o interessado se converteu (nulo se não converteu) |

Auxiliares privadas (sem execute para a API, menos `is_team_member`, usada na policy): `is_safe_official_url`, `is_team_member`, `competition_can_manage`, `championship_from_payload` (o JSON do evento: chave fora da lista ou valor não texto → `championship_invalid`; as listas e tamanhos ficam nos CHECKs, e a violação vira `championship_invalid`), `championship_save`, `championship_rows(academia, hoje, agora)` (o núcleo da lista, com o relógio nos parâmetros) e `competition_entry_row` (a inscrição dentro da academia da URL, antes de travar).

### Histórico (06b)
`championships` (tipo `settings`, "Campeonato"), `competition_entries` e `competition_results` (tipo `students`) no mapa, coluna a coluna; observações e autores nunca mostram o valor. Rótulos novos: `championship_organizer`, `championship_status`, `competition_age_division`, `competition_entry_status`, `competition_placement` (o `db-mirror` confere que são os valores dos CHECKs).

### Chaves de erro novas
`championship_not_found`, `championship_invalid`, `championship_not_editable`, `championship_invalid_url`, `competition_entry_invalid`, `competition_entry_duplicate`, `competition_entry_has_result`, `competition_result_too_early`, `competition_result_invalid` (e as existentes `forbidden`, `not_found`, `not_authenticated`, `immutable_record`), traduzidas em `src/lib/errors.ts`.

### Testes
pgTAP `36_championships.sql` (135 asserções: estrutura e grants; relógio fixo em 15/06/2026 nas bordas de "passado" e dos 30 dias da conferência; catálogo × academia na lista e na leitura direta; papéis positivos e negativos; plataforma auditada com o ator; link oficial; JSON do evento; inscrição única, peso medido recusado, o filtro do professor (outra turma, matrícula futura, encerrada, turma arquivada, professor sem turma); resultados (antes do início, no dia do início, desistente, colocação, um por inscrição, FK composta); quadro de medalhas e ficha; arquivar com resultado; isolamento por UUID conhecido; portal adulto, responsável conferido, não conferido, outra academia e equipe) e `35_results.sql` (+7: o aluno de cada linha da lista de prova). Sabotagens S348 a S408 (grupo `08b`, arquivos 01, 29, 35 e 36). Mutações M01 a M21 (`scripts/db-mirror-mutations.mjs`; K13 passa a mutar `20261229000200`).

### Correções das revisões (`20261229000300_championships_review_fixes.sql`)
Revisões em `docs/sprints/sprint-08/REVIEWS_08B.md` (seções 1 e 2). Não destrutiva: nenhuma coluna nem linha apagada; as funções mudadas são recriadas inteiras. O que vale agora (substitui o que a tabela e as funções acima dizem sobre o mesmo ponto):

| Item | Mudança |
|---|---|
| SEG-B2 caracteres | `private.championship_text_unsafe(texto, várias_linhas)` recusa os de controle (só a quebra de linha passa, e só nas notas), U+2028/2029, **toda a categoria Unicode Cf** (U+00AD, U+200B–200F, U+2060–2064, U+FEFF, direção invisível, marcas de idioma U+E0001/E0020–E007F...) e os **dígitos de largura total** (U+FF10–FF19). Vale no nome, na cidade e nas notas do evento, na categoria de peso e na nota do resultado. É a MESMA lista, na mesma ordem, de `CHAMPIONSHIP_UNSAFE_CHAR_RANGES` (`src/lib/championships/domain.ts` = `UNSAFE_CHAR_RANGES` da 08a + `FORMAT_CHAR_RANGES` + largura total); o `db-mirror` compara e um teste unitário confere que cobre todo `\p{Cf}` do Node (Unicode 17) |
| SEG-B2 peso medido | `private.has_measured_weight(texto)`: normaliza com **NFKC** (largura total vira ASCII, ㎏ vira kg) e recusa dígito seguido de `kg`, `quilo`, `kilo`, `lb`, `libra` ou `pound` (cobre "lbs", "libras", "pounds"). O CHECK `competition_entries_weight_division` passa a usar as duas funções (`not has_measured_weight` e `not championship_text_unsafe`). Peso sem unidade ("-76", "76,5") continua aceito (BD-B4, para o fundador confirmar) |
| BD-M1 inscrição única | A restrição `competition_entries_unique` sai; entram dois índices únicos: `competition_entries_unique_division` `(championship_id, student_id, age_division, lower(espaços colapsados da categoria))` sem absoluto e `competition_entries_unique_open_class` `(championship_id, student_id, age_division)` no absoluto (a categoria de peso não conta). `save_competition_entry` grava a categoria com os espaços colapsados. Antes de criar os índices, a migration para (sem apagar nada) se houver duplicata pela regra nova |
| BD-B7 | Índice `competition_results_academy_entry_idx (academy_id, entry_id)`. `private.championship_rows` não conta mais atletas: `private.championship_athletes(academia, evento)` (alunos distintos que não desistiram) é chamada por `list_championships` e `get_championship` só nas linhas que passaram no filtro |
| SEG-B3 | `private.is_team_member()` só para vínculo ativo de **dono, admin ou professor**: o financeiro não lê mais o catálogo por SELECT direto |
| SEG-M1 | Evento **arquivado**: `official_url` nulo em `get_championship` (pelo núcleo), `student_competitions` e `portal_competitions` |
| SEG-B1 | `private.competition_entry_row` confere `not_found` também depois do `for update` |
| SEG-B5 | `delete_competition_entry` recusa evento arquivado (`championship_not_found`), como `record_` e `clear_competition_result` |
| BD-M2, SEG-B6, BD-M2b | `private.championship_save` (academia e plataforma): com resultado lançado no evento (de qualquer academia, no catálogo), recusa **cancelar** e recusa **mudar `starts_on` para depois de hoje** no fuso da academia de cada resultado: chave nova **`championship_has_results`** ("apague os resultados antes"). O nome continua editável e auditado. `record_competition_result` e `save_competition_entry` travam o evento (`for share`); as RPCs de evento travam a linha (`for update`): as duas coisas não se cruzam. `medal_board` e `portal_competitions` ignoram evento cancelado (por garantia, para dados de antes da correção) |
| BD-B1 | Inscrição **nova** só para aluno `experimental`, `active` ou `on_leave` (`competition_entry_invalid`); a edição de inscrição antiga continua |
| BD-B2 | Na edição, passar a **"desistiu"** é sempre aceito, mesmo com aluno arquivado ou evento cancelado (o resto continua recusado: `competition_entry_invalid`). A exclusão não olha o aluno. Evento arquivado continua só leitura (`championship_not_found`) |
| BD-B3 | Resultado só para inscrição `registered` ou `confirmed` (`competition_result_invalid`) |
| BD-M3 | `private.audit_subject`: `competition_entries` e `competition_results` → nome do aluno (dentro da academia); `championships` → nome do evento da academia (o do catálogo é gravado sem academia e fica sem assunto) |
| SEG-B4 | Nova `list_competition_candidates(p_academy_id, p_championship_id)` → `(student_id, full_name, registration_number int, belt belt_color, degree smallint, is_minor boolean)`, `manageCompetitionEntries`: os alunos da academia não arquivados, experimentais, ativos ou afastados e, para o professor, só os das turmas dele (`private.competition_can_manage`, a regra de `save_competition_entry`), por nome. Faixa e grau: a graduação atual (`student_ranks`) ou a declarada. Evento de outra academia: `not_found`; arquivado ou cancelado: lista vazia. DAL: `listCompetitionCandidates(academyId, championshipId)` em `src/lib/data/championships.ts` (Zod, paginada de 1000 em 1000); `src/lib/data/championship-candidates.ts` foi apagado |

Mantidos (decisão do coordenador): BD-B4 (peso sem unidade), BD-B5 (`registration_deadline` só informativo), BD-B6 (faixa e divisão declaradas). Auxiliares privadas novas, sem execute para a API: `championship_text_unsafe`, `has_measured_weight`, `championship_athletes`.

Testes: `38_championships_review.sql` (94 asserções, uma ou mais por item, inclusive as lacunas BD-T1 a BD-T6: o ano do quadro na virada 31/12 × 1º/1, evento cancelado no `record_`, cancelado no portal, aluno em duas categorias contado uma vez, arquivado no `clear_` e o `audit_subject`); `36_championships.sql` C8 passa a esperar 0 (o financeiro não lê o catálogo). Sabotagens S409 a S458 (e S369, S371, S372, S383, S396, S399 e S404 atualizadas), grupo `08b` com o arquivo 38. Mutações M22 a M38 (e M01, M04, M05, M09 e M13 na migration nova).

### Seed (08b)
Catálogo (pela Super Admin) só com eventos **fictícios** em `campeonatos.beltflow.test`: um realizado há 20 dias, dois próximos (um sem conferência há 45 dias), um estadual do RJ e um cancelado. Evento da Academia Demo: festival interno daqui a 15 dias. Resultados no realizado: Bia (`demo.aluno@`) ouro e bronze no absoluto, Davi (14 anos, `demo.responsavel@` conferido) prata, Leo (responsável não conferido) participou; Lia (turma Kids) confirmada no próximo, inscrita pelo professor; Bia inscrita (não confirmada) no próximo; Davi interessado no festival. Nenhum peso medido.

## Sprint 09a — assinaturas da BeltFlow com cobrança manual (migrations `20261230000100_platform_billing.sql` e `20261230000200_academy_write_guard.sql`)
Contrato: `docs/sprints/sprint-09/CONTRACT_09A.md` (seção 1); plano `docs/sprints/SPRINT_09_PLAN.md` (B1 a B11). **Não confundir:** a Sprint 05 é a academia cobrando o aluno; aqui é a **BeltFlow cobrando a academia** (prefixo `platform_`). Nenhuma tabela da Sprint 05 muda. Nenhum gateway, chave ou host de pagamento.

### Tabelas novas (RLS ligada, **nenhum grant** nem policy: leitura e escrita só pelas funções)
| Tabela | Colunas e regras |
|---|---|
| `platform_plans` | `code` (`start`, `pro`, `elite`), `name` (2 a 40), `version`, `price_cents` > 0, `student_limit` > 0, `features text[]` (lista fechada, só exibição: `students`, `attendance`, `graduation`, `finance`, `certificates`, `portal`, `site`, `crm`, `guardians`, `results`, `actions`, `championships`, `priority_support` = `PLAN_FEATURES`), `is_current`. Único (`code`, `version`); um `is_current` por código (índice parcial). A versão nunca muda (gatilho) nem sai. Catálogo inicial na migration: Belt Start 7990/50, Belt Pro 14990/200, Belt Elite 29990/500 (D-S9-1) |
| `platform_subscriptions` | PK `academy_id`. `plan_id`, `stored_status` (`pilot`, `trial`, `active`, `suspended`, `cancelled`), `pilot_until`, `trial_ends_on` (obrigatório em `trial`), `started_on`, `due_day` 1–28, `price_cents` (cópia do plano), `discount_cents` **ou** `discount_percent` 1–100 com `discount_until` obrigatório, `grace_days` 0–30 (padrão 5), `suspended_reason` (`non_payment`, `academy_request`, `other`; só com `suspended`), `notes` (até 300), `updated_by/at`. Nunca apagada |
| `platform_invoices` | `academy_id`, `period` (1º dia do mês, CHECK), `amount_cents` ≥ 0, `due_on`, `status` (`open`, `partial`, `paid`, `cancelled`), `cancel_reason` (só com `cancelled`). Único (`academy_id`, `period`). Academia, competência, valor e vencimento nunca mudam; cancelada não muda mais; nunca apagada (gatilhos) |
| `platform_payments` | `academy_id` + `invoice_id` (FK composta: a fatura é da mesma academia), `amount_cents` > 0, `paid_on`, `method` (`pix`, `transfer`, `boleto`, `other`), `reference` (até 80), `voided_at` + `void_reason` (juntos). Só muda para ser cancelado, uma vez; nunca apagado |
| `platform_subscription_events` | `kind` (`status_change`, `plan_change`, `trial_extended`, `discount_set`, `terms_changed`, `invoice_generated`, `invoice_cancelled`, `payment_recorded`, `payment_voided`), `from_value`, `to_value`, `reason`, `actor_id`. **Imutável**: sem UPDATE, DELETE nem TRUNCATE (nem para a plataforma nem para o superusuário) |
| `platform_settings` | Linha única (`id boolean` = true): `payment_instructions` (até 1000, **nula**: o fundador escreve, D-S9-15), `support_contact` (até 200), `default_trial_days` (14; 1–90), `default_grace_days` (5; 0–30) |

### Situação efetiva (uma regra só)
`private.platform_effective_status(gravada, carência, menor vencimento em aberto, hoje)` e `private.platform_subscription_status(academia, p_today default null)` (hoje em `America/Sao_Paulo`, `private.platform_today()`): `past_due` quando a gravada é `trial` ou `active` e há fatura `open`/`partial` com `due_on + grace_days < hoje`; senão a gravada. "Atrasada" é calculada, nunca gravada: pagar volta para "em dia" na hora. A lista e os números da plataforma usam a mesma função (o pgTAP confere linha a linha).
`academies.status` acompanha a gravada (`suspended` com `suspended` ou `cancelled`; `active` nos outros): a **única** função que muda a situação é `private.platform_set_status`, que atualiza as duas e grava o evento na mesma transação.

### Guarda de escrita (D-S9-5: suspensa = somente leitura)
- `private.require_writable_academy(academia) → boolean`: `academy_suspended` quando `academies.status = 'suspended'`.
- `private.require_role` chama o guarda **depois** de conferir o papel (quem não é da academia continua vendo `forbidden`). `private.require_approver` passa pela `require_role`.
- **Porta de leitura nova:** `private.require_read_role(academia, papéis)` = a checagem de papel sem o guarda. As 22 funções que só leem e usavam `require_role` foram recriadas com ela (corpos em vigor, troca única): `academy_attendance_rate`, `academy_results`, `academy_results_rows`, `alert_counts`, `alert_history`, `attendance_tab_clock`, `audit_actors`, `audit_feed`, `certificate_candidates`, `finance_summary`, `get_alert`, `get_championship`, `graduation_eligibility`, `list_alerts`, `list_championships`, `list_competition_candidates`, `list_competition_entries`, `medal_board`, `student_attendance_summary`, `student_belts`, `student_competitions`, `student_status_reasons`. O `db-mirror` trata as duas portas no espelho de papéis (`can.*`).
- Guarda explícito nas portas sem `require_role`: `create_invitation`, `change_member_role`, `remove_member`, `revoke_invitation` (`actor_role`) e `accept_invitation` (decisão: a suspensa não ganha gente nova; o guarda vem depois de conferir convite e e-mail).
- Policies de escrita direta: `academies_update` e Storage (`student_photos_insert/delete`, `academy_assets_insert/delete`) com `case when <papel> then private.require_writable_academy(...) else false end` (o CASE garante a ordem). `require_writable_academy` tem execute para `authenticated` (as policies rodam como quem chama).
- `refresh_academy_alerts` passa a recusar a suspensa (o app já engole a falha e lê o que existe); a rodada noturna já só pegava academias ativas.
- **Teste de catálogo (B5)**: `40_academy_write_guard.sql` percorre `pg_proc` (public e private, com o fecho transitivo "chama quem grava") e falha se uma função pública que grava não passar pelo guarda, se uma exceção não existir mais, se uma função que grava usar a porta de leitura ou se uma policy de escrita por papel não chamar o guarda. O `db-mirror` tem o mesmo espelho estático. Exceções: as funções da plataforma (`create_academy`, `platform_save_academy_site`, `platform_save_championship`, `platform_archive_championship`, `set_degree_certificates` e as 14 de escrita da cobrança), `accept_portal_invitation` e `submit_public_lead` (já recusam a suspensa), `refresh_alerts_nightly` (só ativas), `anonymize_stale_leads` e `purge_old_alerts` (prazos de guarda, chave de serviço).

### Funções (`SECURITY DEFINER`, `search_path = ''`; execute só para `authenticated`)
| Função | Quem | Faz |
|---|---|---|
| `save_platform_plan(p_code, p_payload jsonb) → uuid` | plataforma | Versão nova (`name`, `price_cents`, `student_limit`, `features`; números JSON inteiros); a anterior deixa de ser atual. Trava por código |
| `set_academy_plan(academia, plano, motivo)` | plataforma | Troca o plano (qualquer versão) e copia o preço; não vale para a encerrada |
| `extend_trial(academia, dias, motivo)` | plataforma | Só `trial` gravado; 1 a 30 dias somados a `trial_ends_on` |
| `end_academy_pilot(academia, p_to, motivo)` | plataforma | `pilot` → `trial` (hoje + dias padrão) ou `active` |
| `set_subscription_discount(academia, centavos, percentual, até, motivo)` | plataforma | Um dos dois ou nenhum; com desconto, `p_until` ≥ hoje |
| `set_subscription_terms(academia, dia, carência, nota)` | plataforma | Dia 1–28, carência 0–30, nota até 300 |
| `generate_platform_invoices(competência, academia default null) → int` | plataforma | Competência = mês da data. Gera para `active` (inclui atrasada) e `trial` que termina antes do último dia do mês; nunca `pilot`, `suspended`, `cancelled` nem teste que cobre o mês. Valor = preço − desconto vigente na competência (`discount_until` ≥ 1º dia), nunca negativo; **zero nasce paga**. Vencimento no `due_day`; a primeira depois do teste (sem fatura anterior) vence em `greatest(trial_ends_on + 1, 1º dia)`. `on conflict do nothing`; devolve quantas criou |
| `cancel_platform_invoice(fatura, motivo)` | plataforma | Só sem pagamento válido |
| `record_platform_payment(fatura, centavos, data, forma, referência) → uuid` | plataforma | Parcial → `partial`, soma ≥ valor → `paid`; recusa cancelada, saldo, data futura, forma fora da lista. Teste já terminado com a fatura paga passa a `active` (evento "Fatura paga depois do fim do teste") |
| `void_platform_payment(pagamento, motivo)` | plataforma | Marca `voided_at` e recalcula a fatura |
| `suspend_academy(academia, código, nota)` | plataforma | De `pilot`/`trial`/`active`; `other` exige nota; evento com `código: nota` |
| `reactivate_academy(academia, motivo)` | plataforma | De `suspended`: volta a `pilot` se estava no piloto ao suspender; `trial` se o teste ainda não terminou; senão `active` |
| `cancel_academy_subscription(academia, motivo)` | plataforma | Para `cancelled` (somente leitura), de qualquer situação menos a própria |
| `save_platform_settings(p_payload jsonb)` | plataforma | Instruções, contato e dias padrão (número JSON inteiro) |
| `list_platform_plans()`, `get_platform_settings()` | plataforma | Catálogo (atuais primeiro) e configuração |
| `platform_academies_overview(p_status, p_plan_code)` | plataforma | `academy_id, name, slug, plan_code, plan_name, effective_status, trial_ends_on, pilot_until, next_due_on, open_cents bigint, active_students, student_limit`. **Só a contagem** de alunos ativos (B8) |
| `platform_billing_summary(p_today)` | plataforma | `mrr_cents` (active e past_due, desconto vigente hoje), `received_this_month_cents`, `open_cents`, `pilot_count` … `cancelled_count`, `trials_ending_7d` |
| `platform_academy_subscription(academia)` | plataforma | Assinatura com situação efetiva, plano, desconto, `current_price_cents` e uso do limite |
| `platform_academy_invoices(academia)` | plataforma | Faturas com `paid_cents` e `payments jsonb` (inclusive os cancelados) |
| `platform_academy_events(academia)` | plataforma | Eventos com `actor_name` (nome da pessoa da equipe) |
| `my_platform_subscription(academia)` | **só o dono** (porta de leitura) | Plano, preço, `current_price_cents`, limite, `features`, `effective_status`, `trial_ends_on`, `trial_days_left`, `pilot_until`, `due_day`, `active_students`, desconto vigente, `payment_instructions`, `support_contact` |
| `my_platform_invoices(academia)` | só o dono | Faturas com `paid_cents` e só os pagamentos válidos (valor, data, forma, referência); sem o motivo interno do cancelamento |
| `academy_billing_banner(academia) → (kind, days_left)` | todo membro ativo | `suspended`/`cancelled` para todos; `past_due`, `trial_ending` (até 7 dias) e `over_limit` (não no piloto) só para o dono |
`create_academy` recriada (mesma assinatura): a academia nasce em `trial` com os dias padrão e o Start atual. Backfill: as academias que já existiam ganham `pilot`, sem fatura.

### Histórico (06b)
`platform_plans`, `platform_subscriptions`, `platform_invoices`, `platform_payments` e `platform_settings` no mapa (tipo `settings`), coluna a coluna; observação, motivos, referência, instruções e contato nunca mostram o valor. O dono vê o ator da plataforma como "Equipe BeltFlow". Assunto: o nome do plano; na fatura e no pagamento, a competência. Rótulos: `platform_plan_code`, `platform_subscription_status`, `platform_invoice_status`, `platform_payment_method` (= `src/lib/billing/domain.ts`; o `audit-map.test.ts` compara).

### Chaves de erro novas
`academy_suspended`, `platform_plan_invalid`, `platform_subscription_invalid`, `platform_status_transition_invalid`, `platform_reason_required`, `platform_trial_extension_invalid`, `platform_discount_invalid`, `platform_invoice_invalid`, `platform_invoice_has_payments`, `platform_payment_invalid`, `platform_payment_exceeds_balance`, `platform_settings_invalid` (e `forbidden`, `not_found`, `not_authenticated`, `immutable_record`).

### Testes
pgTAP `39_platform_billing.sql` (172 asserções: estrutura e grants, situação com relógio fixo, faturas, pagamentos, transições, catálogo versionado, papéis, isolamento, lista sem dado de aluno, números, eventos imutáveis e "Equipe BeltFlow") e `40_academy_write_guard.sql` (57: catálogo B5 e um ou mais por módulo com a academia suspensa e encerrada, leitura liberada, reativação). Sabotagens S459 a S501 (grupo `09a`). Mutações M39 a M55, e 19 antigas (S04, S26, S37, G04, G10, C12, C15, F03, F06, A01, A02, K06, K12, K13, M01, M34 a M37) reapontadas para a migration do guarda (a definição em vigor mudou); a sabotagem S22 passou a mirar `require_read_role`. Desempenho B11: `node supabase/tests/perf/platform_overview.mjs`.

### Seed (09a)
Demo em `pilot` (Pro), Vizinha em dia (Start, 20% até daqui a 6 meses, três faturas pagas), "Teste no Prazo" (termina em 5 dias, `teste.dono@`), "Teste Vencido" (primeira fatura dentro da carência), "Atrasada" (paga em parte, um pagamento cancelado, uma fatura cancelada e uma paga, `atrasada.dono@`), "Suspensa" (falta de pagamento, `suspensa.dono@` e `suspensa.professor@`) e "Encerrada". Tudo fictício; instruções de pagamento vazias.

### Correções das revisões (migration `20261230000300_billing_review_fixes.sql`, 20/12/2026)
Decisões do coordenador em `docs/sprints/sprint-09/REVIEWS_09A.md` (última seção). O que está acima continua valendo, com estas mudanças:
- **Início da cobrança (SEG-M1):** `platform_subscriptions.billing_starts_on` (nulo no piloto; `trial_ends_on + 1` no teste; o início do contrato ou o dia em que virou `active`). Um gatilho `before insert` preenche quando a criação direta (seed, testes) não diz. A geração só cria competências a partir do mês dela, e `generate_platform_invoices` e `preview_platform_invoices` aceitam só do **mês anterior ao atual até o seguinte** (`private.platform_check_period`, senão `platform_invoice_invalid`).
- **Uma regra só para gerar (`private.platform_invoice_candidates(competência, academia, hoje)`):** `active` ou teste que termina antes do fim do mês; a partir de `billing_starts_on`; sem fatura **não cancelada** na competência; valor com o desconto vigente; vencimento no `due_day`, no mês do fim do teste no dia seguinte ao fim e, **se já passou, hoje + 7 dias** (UX-A1: nunca nasce vencida). A geração e a prévia usam a mesma função.
- **`preview_platform_invoices(p_period date, p_academy_id uuid default null) → (academy_id, name, slug, amount_cents, due_on)`** (UX-M4): só leitura, só a plataforma, execute para `authenticated`.
- **Fatura cancelada não trava a competência (BD-M4):** a restrição única virou o índice parcial `platform_invoices_academy_period_idx (academy_id, period) where status <> 'cancelled'`; a geração usa `on conflict (academy_id, period) where status <> 'cancelled' do nothing`.
- **Situação efetiva (BD-M2):** `private.platform_effective_status(gravada, fim do teste, carência, menor vencimento em aberto, hoje)`: teste cujo prazo acabou conta como `active` (entra no MRR e nas contagens) e depois `past_due` se houver fatura vencida além da carência. "Faltam N dias" (`trial_days_left`, faixa `trial_ending`) só com o teste no prazo; `extend_trial` só no prazo.
- **Estender o teste (BD-M3):** adia para o dia seguinte ao novo fim as faturas `open` (sem pagamento) que venciam no dia seguinte ao fim antigo, e move `billing_starts_on`. O gatilho da fatura só deixa o vencimento mudar dentro dessa função (marca da transação `beltflow.platform_due_move`); a trava segue a ordem fatura → assinatura.
- **Vencimento padrão (BD-B5):** `create_academy` e `end_academy_pilot('trial')` gravam `due_day` = dia seguinte ao fim do teste (até 28).
- **Plano (BD-B6):** `set_academy_plan` aceita só a versão atual (`is_current`), senão `platform_plan_invalid`.
- **Limites (BD-B1/B2):** desconto percentual calculado em `numeric`; `record_platform_payment` recusa valor acima de 100.000.000 (`platform_payment_invalid`) e soma em `bigint`.
- **Motivo:** `private.platform_reason` exige de 3 a 300 caracteres (aparado).
- **Suspensão (UX-M1):** o evento grava o rótulo (`Falta de pagamento`, `Pedido da academia`, `Outro`, com `: nota`), nunca o código; `suspended_reason` continua o código na tabela.
- **Reativação (SEG-B3):** sem evento de suspensão (suspensa antes da 09a) volta para `pilot`; a migration grava o evento `pilot → suspended` ("Suspensa antes da cobrança") para as que existirem.
- **Conta apagada (BD-M1):** os gatilhos de imutável de `platform_plans`, `platform_invoices`, `platform_payments`, `platform_subscription_events` (`private.platform_events_guard`), `lead_events` e `student_status_events` (`private.student_status_events_guard`, que também deixou de aceitar qualquer UPDATE feito de dentro de outro gatilho) aceitam **só** a coluna de autor indo para nulo (o `on delete set null` do perfil). Nada mais muda; DELETE só em cascata onde já era assim.
- **Histórico (BD-B3, BD-B4, UX-M1):** `private.audit_ignored_update` faz `audit_row` e `audit_row_masked` pularem o UPDATE que não mostra nada (só `updated_at`; autor indo para nulo; nas tabelas `platform_*`, `updated_by` ou nenhuma mudança; em `academies`, a troca de `status`, que só a cobrança faz e a linha da assinatura já conta: fim da linha dupla da suspensão). `platform_refresh_invoice` só grava quando a situação muda. `platform_subscriptions.suspended_reason` passou a aparecer com o rótulo (formato `enum`, domínio `platform_suspended_reason`, os rótulos de `SUSPENSION_REASON_LABELS`); `billing_starts_on` entrou no mapa ("Início da cobrança").
- **Dono (BD-B4, UX-M3, UX-A3):** `my_platform_invoices` mostra também os pagamentos cancelados, com `voided_at` (sem o motivo); `paid_cents` conta só os válidos. `my_platform_subscription` ganhou `suspended_reason` (código) e `open_cents bigint` (em aberto das faturas `open`/`partial`). `academy_billing_banner` devolve `(kind, days_left, support_contact)` (contato da configuração em toda linha, nulo se vazio). As duas foram recriadas (`drop` + `create`) e o execute voltou para `authenticated`.
- **Ordem (UX-M3, UX-B5):** `platform_academy_invoices` e `my_platform_invoices`: `open`/`partial` primeiro por `due_on` crescente, depois as outras por `period` decrescente. `platform_subscription_events` ganhou `seq bigint generated always as identity` e `created_at` default `clock_timestamp()`; `platform_academy_events` ordena por `created_at desc, seq desc`. `platform_academies_overview.next_due_on` é o vencimento mais antigo em aberto (pode estar no passado).
- **LGPD na suspensa (BD-B7):** porta nova `private.require_privacy_role(academia, papéis)` (papel sem o guarda), usada só por `delete_lead`, `revoke_portal_access`, `revoke_portal_invitation`, `set_contact_opt_out` e `unlink_guardian` (corpos em vigor, troca única); exceções nomeadas no teste B5 e no `db-mirror`. `discard_spam_leads` continua com o guarda (não é pedido de titular).
- **TRUNCATE (SEG-B6):** trava `before truncate` também em `platform_subscriptions`, `platform_plans` e `platform_settings`, e `revoke truncate` do `service_role` nas seis tabelas.
- **Relógio de teste:** `private.platform_today()` lê `beltflow.test_today` **só** quando a sessão foi aberta como `postgres` ou `supabase_admin` (pgTAP e scripts locais); a API conecta como `authenticator` e nunca usa. Os pgTAP 39 e 41 rodam com o relógio fixo.
- **Teste de catálogo B5 endurecido (SEG-B4, BD-T1):** corpo sem comentários; exceções por assinatura completa (`regprocedure`); o guarda tem de vir antes da primeira gravação (direta, `EXECUTE` ou chamada a função que grava); gravação em `private`, `MERGE` e `EXECUTE` dinâmico contam (`audit_feed` é exceção nomeada: `EXECUTE` só de leitura); toda policy não `SELECT` de `public` e `storage` chama o guarda, salvo as só da plataforma e `profiles_update_self`.
- **Testes:** pgTAP `41_billing_review.sql` (142 asserções, uma seção por achado e as lacunas BD-T2 a BD-T10); `39` passou a rodar com relógio fixo e `40` tem 60. Sabotagens S502 a S540 no grupo `09a` (e S469 a S490 reapontadas para as funções novas). Mutações M56 a M61. Concorrência (BD-T6): `node supabase/tests/perf/billing_concurrency.mjs` (duas conexões; tudo desfeito). Desempenho (BD-T11): o `platform_overview.mjs` mede também a geração do mês seguinte (desfeita), a prévia e a faixa do dono.
- **Seed:** "Academia Acima do Limite" (Start, 52 alunos ativos, `limite.dono@beltflow.test`) para a faixa `over_limit`; os testes do seed com `due_day` no dia seguinte ao fim do teste.
- **Nenhuma chave de erro nova.**

## Sprint 10a — pronto para o piloto (migrations `20261231000100_pilot_readiness.sql` e `20261231000200_pilot_review_fixes.sql`)
Contrato: `docs/sprints/sprint-10/CONTRACT_10A.md` (seção 1); plano `docs/sprints/SPRINT_10_PLAN.md` (seções 3 a 8; D-S10-2, D-S10-3, D-S10-5 e D-S10-6). Não destrutiva: tabelas e funções novas; `create_invitation`, `create_portal_invitation` e `private.audit_action_text` recriadas com a mesma assinatura e o corpo em vigor, mais o acréscimo.

### Limite de tentativas (genérico, no banco)
- `private.action_rate_limits (bucket, key uuid, window_start, count)`, PK nas três primeiras; RLS ligada e **nenhum grant** (nem `service_role`). Baldes (CHECK): `student_import`, `student_import_preview`, `data_export`, `support_message`, `invitation`.
- `private.consume_rate_limit(balde, chave, máximo, janela)`: janela fixa (`private.rate_limit_window(janela)`, o início da janela que contém `now()`); `insert … on conflict do update set count = count + 1`; passou do máximo → `rate_limited` (o raise desfaz o incremento: a tentativa recusada não conta). Argumentos inválidos → `invalid_rate_limit`.
- **Limpeza:** a cada consumo, as janelas velhas do **mesmo balde e da mesma chave** são apagadas (pela chave primária, barato). Cada chave guarda no máximo a janela corrente; a tabela fica do tamanho de (academias + pessoas) x baldes, sem rotina diária.
- Limites: `student_import` 20/h por academia (só a gravação); `student_import_preview` 60/h por academia; `data_export` 3/h por academia; `support_message` 10/h **por pessoa**; `invitation` 30/h por academia, somando os convites da equipe (`create_invitation`) e do portal (`create_portal_invitation`). O consumo vem sempre **depois** do papel e do guarda (quem não pode vê `forbidden`, a suspensa vê `academy_suspended`, e nenhum dos dois gasta tentativa).

### Tabelas novas
| Tabela | Colunas e regras | Acesso (authenticated) |
|---|---|---|
| `student_imports` | `academy_id`, `created_by`, `created_at`, `created_count` (linhas `create`), `inactive_minor_count` (linhas `create_inactive_minor`, também criadas), `skipped_count` (`duplicate`), `error_count` (`error`), `notice_version` (formato do CHECK dos alunos). Total criado = `created_count + inactive_minor_count` | SELECT dono e admin (RLS); escrita só por `import_students`. **Imutável** (gatilho; só o autor vai para nulo quando a conta é apagada); sem DELETE |
| `data_exports` | `academy_id`, `exported_by`, `exported_at`. O arquivo não é guardado | SELECT só o dono; escrita só por `export_academy_data`. Imutável como a de cima |
| `onboarding_dismissals` | PK (`academy_id`, `user_id`), `dismissed_at` | SELECT da própria linha (e só sendo membro ativo); escrita só por `dismiss_onboarding` |
| `support_messages` | `academy_id`, `author_id`, `kind` (`suggestion`, `problem`, `question`), `body` (1 a 2.000, aparado), `page_path` (nulo ou até 200, começa com `/`, sem `?`, `#` nem espaço), `status` (`new`, `seen`, `resolved`), `created_at`, `status_changed_at`, `status_changed_by` | **Nenhum grant** nem policy: leitura só por `my_support_messages` e `platform_support_messages` |
Nenhuma tabela nova tem INSERT, UPDATE, DELETE nem TRUNCATE para `authenticated` e `anon` (o pgTAP confere com `has_table_privilege`); `truncate` também revogado do `service_role`.

### Porta nova: `private.require_unguarded_role(academia, papéis)`
A mesma checagem de `require_read_role`, com outro nome, para as **três gravações que valem na academia suspensa**: `export_academy_data` (o dado é da academia, D-S10-3), `dismiss_onboarding` (preferência pessoal) e `send_support_message` (pedir ajuda). O teste de catálogo prende a lista exata de quem a usa.

### Funções (`SECURITY DEFINER`, `search_path = ''`; execute só para `authenticated`)
| Função | Quem | Faz |
|---|---|---|
| `import_students(academia, p_rows jsonb, p_notice_version, p_commit) → (row_number, outcome, error_key, student_id)` | dono, admin (`require_role`: a suspensa recusa, **inclusive a prévia**) | Até 1.000 objetos (`import_too_many_rows`; vazio, nulo ou não lista → `import_empty`); versão da ciência obrigatória e no formato do CHECK (`data_notice_required`). Por linha, na ordem: nome 2 a 120 (espaços extras colapsados; `import_name_invalid`), nascimento ISO válido ≥ 1900 (`import_birth_date_invalid`) e não futuro (`birth_date_in_future`, no fuso da academia), e-mail no formato do CHECK (`import_email_invalid`), telefone com 10 a 13 dígitos depois de tirar a formatação (`import_phone_invalid`), matrícula ISO ≥ nascimento (`import_enrolled_on_invalid`), situação `active`/`experimental` (padrão `active`; `import_status_invalid`), faixa do enum (`import_belt_invalid`), grau 0 a 10 e só com faixa (`import_degree_invalid`); menor com dados do responsável pela metade (sem nome ou sem contato), contato inválido ou parentesco fora do enum → `import_guardian_invalid`. Adulto: colunas do responsável ignoradas. Duplicado (`duplicate`): mesmo nome sem maiúsculas, acentos nem espaços extras (`private.import_name_key`) e mesma data de nascimento **na academia (inclusive arquivado) ou antes no próprio arquivo**: pulado, nunca sobrescrito. Menor sem responsável → `create_inactive_minor` (entra `inactive`, D-S10-2). `p_commit` falso ou nulo: **não grava nada** (só a tentativa do balde da prévia). Verdadeiro: tudo numa transação; matrícula pelo contador da academia (travado), evento "Importação de planilha", ciência por aluno (`data_notice_confirmed_by` = quem importou), responsável criado e vinculado como legal (o mesmo nome+e-mail+telefone de irmãos no arquivo vira um responsável só) e uma linha em `student_imports` |
| `export_academy_data(academia) → jsonb` | **só o dono**, também na suspensa | Consome `data_export` e grava `data_exports`. Devolve `meta` (`academy_name`, `academy_slug`, `timezone`, `exported_at`, `format_version` 1) e um array por assunto, colunas em inglês: `students` (com `current_belt`/`current_degree`), `guardians`, `student_guardians`, `classes` (com `schedules`: array de `weekday`, `starts_at` "HH:MM", `duration_minutes`, `active`), `attendance` (com `class_name`, `student_name`, `session_status`), `graduations` (`kind`, `track`, `belt`, `degree`, datas, `approver_name`, `notes`, `voided_at`), `invoices`, `payments` (Sprint 05, com `reference` e `reversal_reason`), `certificates` (número, aluno, `issued_on` no fuso da academia, `kind`, faixa, grau, `revoked_at`; sem PDF nem snapshot), `leads` (sem IP/HMAC, que nem ficam na tabela). Datas ISO, valores em centavos. **Nunca:** `photo_path` ou outro caminho de Storage, tokens, `profile_id`, colunas `*_by`, `search_name`, snapshots, `public_rate_limits`, auth, nada de outra academia (cada junção filtra a academia) |
| `academy_onboarding(academia) → (step, done, dismissed)` | dono, admin (leitura, `require_read_role`) | Seis passos na ordem, só pelo dado real: `academy_profile` (**telefone, cidade e UF** preenchidos em `academy_settings`: os campos das Configurações da academia; o nome já nasce com ela), `class_schedule` (turma não arquivada com horário ativo), `first_student` (aluno não arquivado), `team_member` (dois vínculos ativos ou mais), `graduation_rules` (**`belt_systems.reviewed_at` preenchido**: `save_belt_system` grava ao salvar os critérios; o modelo inicial nasce sem), `first_attendance` (uma marcação de chamada gravada). `dismissed` é o mesmo em todas as linhas e é da pessoa |
| `dismiss_onboarding(academia)` | dono, admin, também na suspensa | Grava a dispensa da própria pessoa (`on conflict do nothing`) |
| `send_support_message(academia, kind, body, page_path) → uuid` | todo membro ativo, também na suspensa | Valida (`support_message_invalid`), consome `support_message` (por pessoa) e grava |
| `my_support_messages(academia) → (id, kind, body, page_path, status, created_at)` | todo membro ativo (leitura) | Só as do próprio autor naquela academia, mais novas primeiro |
| `platform_support_messages(p_status default null)` | plataforma | `id, academy_id, academy_name, academy_slug, author_name, kind, body, page_path, status, created_at, status_changed_at`; filtro fora da lista → `support_message_invalid` |
| `set_support_message_status(id, status)` | plataforma | Grava `status_changed_at/by`; `not_found` se não existir |
Auxiliares em `private` (sem execute para a API): `rate_limit_window`, `consume_rate_limit`, `require_unguarded_role`, `import_date` (data ISO sem exceção por linha), `import_name_key`, `import_email_ok`, `student_imports_guard`, `data_exports_guard`.

### Guarda de escrita (09a) e teste de catálogo
`import_students` passa pela `require_role` (com o guarda). Exceções novas em `40_academy_write_guard.sql`, cada uma com o motivo: `export_academy_data`, `dismiss_onboarding`, `send_support_message` (as três pela porta sem o guarda) e `set_support_message_status` (plataforma). A13 prende quem usa `require_unguarded_role`; A14 confere que ela não chama o guarda; A15 confere que importar e convidar passam pelo guarda antes do contador (que grava).

### Histórico (06b)
`student_imports` (tipo `students`) e `data_exports` (tipo `settings`) no mapa, coluna a coluna (autor e ids nunca mostram o valor). Frases: "importou N alunos de uma planilha" (N = criados, contando os menores inativos) e "exportou os dados da academia". Os alunos, responsáveis e vínculos criados pela importação continuam auditados um a um, como hoje.

### Chaves de erro novas
Levantadas: `rate_limited`, `invalid_rate_limit` (só interna), `import_empty`, `import_too_many_rows`, `support_message_invalid`. Devolvidas em `error_key` (não levantadas): `import_name_invalid`, `import_birth_date_invalid`, `import_email_invalid`, `import_phone_invalid` (**nova, fora da lista do contrato**: o telefone não tinha chave), `import_status_invalid`, `import_belt_invalid`, `import_degree_invalid`, `import_guardian_invalid`, `import_enrolled_on_invalid` e a já existente `birth_date_in_future`.

### Testes
pgTAP `42_student_import.sql` (72: cada resultado e cada erro, prévia sem gravar, gravação, reimportação, papéis, isolamento, entrada inválida, suspensa, RLS, imutável, limites), `43_data_export.sql` (55: um array por assunto, conferência linha a linha contra outra academia com dado em todo assunto, o que nunca vem, registro, só o dono, suspensa exporta, RLS, imutável, limite), `44_pilot_support.sql` (91: cada passo pelo dado real, dispensa por pessoa e na suspensa, mensagens com papéis, validação, leitura só do autor, plataforma, suspensa, limite por pessoa, limite genérico, privilégios das tabelas novas, convites com o limite) e `40_academy_write_guard.sql` (63). Sabotagens S541 a S593 (grupo `10a`). Mutações M62 a M72. Desempenho (medianas no local, 21/12/2026): `node supabase/tests/perf/student_import.mjs` (1.000 linhas com 300 alunos já cadastrados: gravação ~0,4 s, prévia ~0,1 s, 500 linhas ~0,2 s; metas 5 s e 10 s) e `node supabase/tests/perf/data_export.mjs` (500 alunos e 50.000 presenças, JSON de 22 MB: ~1,1 s; meta 5 s).

### Seed (10a)
"Academia Começo" (`academia-comeco`, em teste, plano Start) com a dona `nova.dono@beltflow.test` e **nenhum** passo feito; a Academia Demo com os seis (o seed marca os critérios de graduação revisados pelo dono); duas mensagens de exemplo na Demo (uma nova, do admin; uma resolvida, do professor).

### Correções das revisões (migration `20261231000200_pilot_review_fixes.sql`, 21/12/2026)
Decisões do coordenador em `docs/sprints/sprint-10/REVIEWS_10A.md` (tabela FIX-BANCO). Não destrutiva: `import_students`, `send_support_message` e `private.import_name_key` recriadas com a mesma assinatura; `platform_support_messages` recriada (drop + create) porque ganha uma coluna de saída no fim, com o mesmo argumento e o mesmo grant; o CHECK `support_messages_page_path` trocado pelo mais estrito; índice novo `guardians_academy_email_idx (academy_id, email) where email is not null`.
- **BD-M1 (texto normalizado antes de aparar):** `private.squish_text(texto)` (imutável, sem execute para a API) tira os invisíveis de largura zero (U+200B a U+200D, U+2060, U+FEFF), troca todo espaço Unicode e caractere de controle (`\s`, U+0001 a U+001F, U+007F a U+009F, NBSP, U+1680, U+2000 a U+200A, U+2028, U+2029, U+202F, U+205F, U+3000) por um espaço, junta e só então apara. Todo campo da planilha passa por ela; a chave de duplicado (`import_name_key`) e a leitura de quem já existe também. Prévia e gravação dão o mesmo resultado; nenhum CHECK cru chega ao app.
- **SEG-B1/BD-B1 (gravações simultâneas):** na gravação, `pg_advisory_xact_lock(hashtext('beltflow.import_students'), hashtext(academia))` e o contador da matrícula (`for update`) vêm **antes** de ler quem já existe: a segunda gravação da mesma academia espera a primeira e enxerga os alunos dela (vira `duplicate`). A prévia não trava. O pgTAP prende a ordem no corpo da função (T2).
- **BD-B3 (tetos):** `p_rows` acima de 2 MB (`octet_length(p_rows::text)`) → `import_too_large` (levantada, antes do consumo). Cada campo bruto acima do teto vira o erro do campo **antes** de qualquer normalização: nome 200, nascimento 40, e-mail 254, telefone 40, matrícula 40, situação 40, faixa 40, grau 40; do responsável (só de menor): nome 200, e-mail 254, telefone 40, parentesco 40 (`import_guardian_invalid`). Depois de normalizado, o nome segue de 2 a 120.
- **BD-B4 (tipos):** linha que não é objeto → `error` com `import_row_invalid` (nova); campo que não é texto nem nulo → o erro do campo (o grau aceita também número); telefone com qualquer caractere fora de dígitos, espaço, `( ) + . / -` → `import_phone_invalid` (nada é apagado em silêncio). A versão da ciência segue o cadastro manual: não vazia, até 40, no formato do CHECK de `students` (`data_notice_required`).
- **SEG-B2/BD-B5 (responsável legal):** só `mother`, `father` e `legal_guardian` (o padrão quando o parentesco vem vazio) contam como responsável legal. `grandparent` e `other` são vinculados com `is_legal_guardian = false`, e o menor entra `inactive` (`create_inactive_minor`, com `error_key = import_guardian_not_legal` para a tela explicar), como na D-S2-4. Isso também tira esse contato das Ações do menor (que escolhem pelo `is_legal_guardian`).
- **BD-B6 (responsável já cadastrado):** com e-mail, o e-mail é a identidade: o responsável da **mesma academia** com o mesmo e-mail (sem maiúsculas) é reaproveitado, nunca alterado, e a linha leva `error_key = import_guardian_existing` (outcome continua `create`). Sem e-mail, cria um novo (irmãos no mesmo arquivo, com mesmo nome normalizado e telefone, continuam dividindo um só). Responsável de outra academia nunca é usado.
- **UX-M1:** `duplicate` agora traz `error_key = import_duplicate_existing` (já cadastrado na academia, inclusive arquivado) ou `import_duplicate_in_file` (repetido no próprio arquivo).
- **BD-B7 (mensagem):** `page_path` precisa casar `^/([^/\\?#[:space:]][^\\?#[:space:]]*)?$` (só `/` ou `/` seguido de algo que não seja `/` nem `\`: nada de caminho protocol-relative), na função e no CHECK; o corpo é aparado de espaço, tab e quebras nas pontas e precisa de algum caractere visível (`squish_text(corpo) <> ''`).
- **UX-M7 (decisão tomada sem o fundador, a confirmar):** `platform_support_messages(p_status default null)` devolve agora `id, academy_id, academy_name, academy_slug, author_name, kind, body, page_path, status, created_at, status_changed_at, author_email` (**`author_email` no fim**: o e-mail de acesso, de `auth.users`, lido só por esta função da plataforma; nenhuma função das academias lê `auth.users`).
- **BD-B2 (exportação grande), aceito para o piloto:** o banco não muda; o tempo esgotado (57014, `statement_timeout` de 8 s do `authenticated`) vira `export_too_large` no app. O cancelamento desfaz o consumo do limite e o registro em `data_exports`. Fronteira medida por `supabase/tests/perf/data_export.mjs` (21/12/2026, local, duas rodadas estáveis): 150 mil presenças ~2,6 s (58 MB), 250 mil ~4,1 s (93 MB), 300 mil ~4,9 a 5,6 s (111 MB), 400 mil **tempo esgotado** (o banco só para de fato em ~8,1 a 9,5 s: o cancelamento é visto entre passos da montagem do JSON). A fronteira fica entre 300 e 400 mil presenças, como a revisão estimou. O banco poderia sinalizar antes (uma contagem barata das presenças da academia no começo da função, levantando `export_too_large` sem gastar os 8 s), mas a decisão foi não mudar o banco agora. Caminho se uma academia chegar perto: exportar por assunto (uma chamada por arquivo, presenças por ano).
- **SEG-B4, aceito:** janela fixa (o dobro no virar da hora) e tentativa que falha no fim não conta (o erro desfaz o consumo). O pgTAP prende esse comportamento (T9).
- **Histórico:** o rótulo de `student_imports.skipped_count` passa a "Pulados (já cadastrados ou repetidos)".

Chaves novas para o app: levantada `import_too_large`; em `error_key`: `import_row_invalid`, `import_duplicate_in_file`, `import_duplicate_existing`, `import_guardian_not_legal`, `import_guardian_existing`; do app (tempo esgotado da exportação): `export_too_large`.

Testes: pgTAP `45_pilot_review_fixes.sql` (65: T1 prévia = gravação com tab, NBSP, U+001C, U+0085 e largura zero nas pontas do aluno e do responsável; T2 ordem trava → contador → leitura no corpo; T3 tipos; T4 parentesco; T5 responsável reaproveitado pelo e-mail e isolamento; T6 fronteira dos 18 anos; T7 vínculo removido ou suspenso nas quatro funções; T8 recusa de papel não consome; T9 gravação que falha no fim não conta; T10 tetos do corpo e dos campos brutos; T11 caminho e corpo da mensagem; M7 e-mail só para a plataforma; catálogo) e `42_student_import.sql` atualizado (as chaves do duplicado e `import_row_invalid`). Sabotagens S594 a S614 (grupo `10a`, que agora roda também o arquivo 45). Mutações M74 a M79 (M62, M65 e M68 passam a mutar a versão em vigor, nesta migration). Resultados em 21/12/2026: `npm run test:db` 46 arquivos e 3.221 testes verdes; sabotagens completas 614, 0 problema, schema intacto; mutações 279, 0 escaparam; `db lint` só com o erro aceito `extensions.apply_pg_net_grants`. Desempenho depois das correções (medianas no local): importação de 1.000 linhas ~0,44 s (prévia ~0,19 s; 500 linhas ~0,22 s); exportação de 50.000 presenças ~0,88 s.

## Planejamento original (proposta para as próximas sprints)
Já implementadas na Sprint 02, com os nomes e colunas acima: `academy_settings`, `students`, `guardians`, `student_guardians` e `instructors`. Na Sprint 03: `classes`, `class_schedules`, `class_enrollments` (no plano, `enrollments`), `class_sessions` e `attendance`. O `branch_id` das turmas ficou de fora, porque múltiplas unidades estão fora do MVP.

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
