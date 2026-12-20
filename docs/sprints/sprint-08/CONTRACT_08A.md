# Contrato da Sprint 08a — Ações e Resultados

Fonte do comportamento: `docs/sprints/SPRINT_08_PLAN.md` (seções 3, 5, 6, 7, 8 e 9; decisões D-S8-1 a D-S8-14, todas aprovadas com a recomendação). Este contrato fixa **nomes, assinaturas e donos de arquivos** para as frentes trabalharem em paralelo. Se algo aqui contradisser o plano, vale o plano; avise o coordenador.

Branch: `feature/sprint-08a-actions`. Cada frente faz `git add` só dos próprios arquivos e commits pequenos, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push. **Só a frente BANCO usa o banco local** (`db:reset`, `test:db`) até o coordenador liberar.

## 1. Banco (frente BANCO)
Migrations novas: `supabase/migrations/20261228000100_actions.sql` (tabelas, funções, RLS, grants, seed de configuração por academia) e `20261228000200_results.sql` (indicadores). Seed sintético em `supabase/seed.sql`.

### Tabelas
| Tabela | Colunas |
|---|---|
| `alert_settings` | `academy_id` PK/FK; `absence_short_days` int default 7; `absence_long_days` int default 15; `invoice_overdue_days` int default 3; `lead_unattended_hours` int default 24; `certificate_pending_days` int default 7; `class_low_rate` int default 50 (percentual); `class_low_weeks` int default 4; `enabled_kinds` text[] (todos por padrão); `pilot_started_on` date null; `last_refreshed_at` timestamptz null; `updated_by`, `updated_at`. Linha criada para toda academia (gatilho na criação + backfill) |
| `alerts` | `id`, `academy_id`, `kind`, `subject_type` (`student`, `invoice`, `lead`, `graduation`, `class`), `subject_id`, `student_id` null (para filtro do professor e ficha do aluno), `dedupe_key`, `status`, `opened_at`, `snoozed_until` date null, `closed_at`, `close_reason`, `evidence` jsonb null (`{"type":..., "id":...}`), `details` jsonb (sem dado pessoal: dias, valor em centavos, datas, percentuais). Único `(academy_id, dedupe_key)` |
| `alert_events` | `id`, `academy_id`, `alert_id`, `kind`, `channel` null, `outcome` null, `reason` null, `note` null (até 300), `snoozed_until` null, `actor_id` null (nulo = sistema), `created_at`. Imutável |
| `message_templates` | `academy_id`, `kind`, `body` (até 500), `version` int, `updated_by`, `updated_at`; PK `(academy_id, kind)`. Sem linha = texto padrão do app |
| `students.contact_opt_out`, `guardians.contact_opt_out` | `boolean not null default false` |

Listas como **texto com CHECK nomeado** (padrão da 07b):
- `alerts.kind`: `absence_short`, `absence_long`, `invoice_overdue`, `lead_unattended`, `graduation_ready`, `certificate_pending`, `class_low_attendance`.
- `alerts.status`: `open`, `snoozed`, `done`, `dismissed`, `resolved`, `expired`.
- `alert_events.kind`: `opened`, `action`, `snooze`, `dismiss`, `auto_close`, `reopen`.
- `channel`: `whatsapp`, `phone`, `in_person`, `other`. `outcome`: `reached`, `no_answer`, `left_message`. `reason` (dispensa): `handled_elsewhere`, `student_notified`, `not_applicable`, `other` (nota obrigatória).
- `message_templates.kind`: `absence_short`, `absence_long`, `invoice_overdue`, `lead_unattended`.

### Funções públicas (`SECURITY DEFINER`, `search_path = ''`, papel conferido no banco)
| Função | Quem | Faz |
|---|---|---|
| `refresh_academy_alerts(p_academy_id uuid, p_force boolean default false) → integer` | qualquer membro ativo | Abre e fecha avisos (idempotente). Sem `p_force`, sai se `last_refreshed_at` < 10 min. Trava consultiva por academia. `p_force` só dono. Devolve quantas mudanças fez |
| `list_alerts(p_academy_id uuid, p_kind text default null, p_subject_id uuid default null, p_include_snoozed boolean default false) → table` | membro | Só os tipos e alunos que o papel vê (seção 3). Colunas: `id, kind, status, subject_type, subject_id, student_id, subject_name, opened_at, snoozed_until, details, contact` (`contact` jsonb: `{"target":"student"|"guardian"|null,"name","phone","whatsapp_allowed",bool,"blocked_reason":null|"opt_out"|"no_phone"|"no_legal_guardian"}`) |
| `alert_counts(p_academy_id uuid) → table(kind text, open_count int)` | membro | Contador do menu, mesmo filtro |
| `alert_history(p_alert_id uuid) → table(id, kind, channel, outcome, reason, note, snoozed_until, actor_name, created_at)` | quem vê o aviso | `not_found` para os outros |
| `act_on_alert(p_alert_id uuid, p_channel text, p_outcome text, p_note text default null) → uuid` | quem vê o aviso | Evento `action`; aviso `snoozed` volta a `open`; marca `done` só quando a condição acabar (no fechamento automático, se houve ação, o status final é `done`; sem ação, `resolved`) |
| `snooze_alert(p_alert_id uuid, p_until date) → void` | quem vê | Até 30 dias a partir de hoje (fuso da academia) |
| `dismiss_alert(p_alert_id uuid, p_reason text, p_note text default null) → void` | quem vê | Motivo da lista; `other` exige nota |
| `save_alert_settings(p_academy_id uuid, p_settings jsonb) → void` | dono | Faixas válidas: dias 1–90, horas 1–168, percentual 10–90, semanas 2–12; `enabled_kinds` da lista; `pilot_started_on` não futuro |
| `save_message_template(p_academy_id uuid, p_kind text, p_body text) → void` | dono | Até 500, sem caractere de controle além de quebra de linha; sobe a versão; corpo vazio volta ao padrão (apaga a linha) |
| `set_contact_opt_out(p_subject_type text, p_subject_id uuid, p_value boolean) → void` | dono, admin | `student` ou `guardian`; auditado |
| `academy_results(p_academy_id uuid, p_month date) → table(metric text, numerator numeric, denominator numeric, value numeric, window_start date, window_end date)` | dono, admin | Métricas da tabela 3.7 do plano: `attendance_rate`, `delinquency_rate`, `lead_conversion`, `retention`, `reengagement`, `paid_after_reminder` (numerador em centavos, denominador = faturas lembradas, `value` nulo), `graduations` (numerador dentro, denominador total), `new_enrollments`. `value` em percentual com 1 casa ou nulo sem denominador |
| `academy_results_rows(p_academy_id uuid, p_month date, p_metric text) → table(row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean)` | dono, admin | A lista de prova: exatamente os registros do denominador, marcando os do numerador |
| `purge_old_alerts() → integer` | só `service_role` | Apaga avisos fechados há mais de 13 meses |

- Leitura direta: `alert_settings` e `message_templates` com SELECT para membros da academia (RLS); `alerts` e `alert_events` **sem SELECT direto** para `authenticated` (só pelas funções, por causa do filtro por papel). Nenhum INSERT/UPDATE/DELETE direto.
- Lembrete do CLAUDE.md: se a migration repetir `revoke execute on all functions in schema public from public, anon`, devolver `grant execute on function public.public_site(text) to anon`.
- Auditoria: `alert_settings`, `message_templates` e as colunas `contact_opt_out` entram no mapa (`private.audit_entities`, `tests/unit/audit-map.test.ts`). `alerts` e `alert_events` ficam fora (já são o registro); registrar isso onde o teste exige.
- Regras dos sinais, deduplicação (`absence:<student>:<última presença>` e afins), fechamento com evidência, menor → responsável legal, `contact_opt_out`: plano, seções 3.1 a 3.4 e 7.
- Visibilidade por papel (plano, tabela 6), espelhada em `private.alert_kinds_for(p_role academy_role, p_is_approver boolean) → text[]` e, para o professor, só alunos matriculados em turmas cujo `classes.default_instructor_id` é o instrutor ligado à membership dele (`instructors.membership_id`).
- Chaves de erro novas (traduzidas pela frente APP em `src/lib/errors.ts`): `alert_not_found`, `alert_closed`, `alert_invalid_action`, `alert_invalid_snooze`, `alert_invalid_reason`, `alert_settings_invalid`, `message_template_invalid`, `results_invalid_month`, `results_invalid_metric`. Use as já existentes para papel e academia (`forbidden`/`not_found` como nas outras funções; confira em `src/lib/errors.ts`).
- Testes: pgTAP `supabase/tests/database/34_actions.sql` e `35_results.sql` (relógio fixo, cenários escritos à mão, positivos e negativos por papel e entre academias), sabotagens novas no grupo `08a` em `scripts/pgtap-sabotage.mjs`, mutações novas em `scripts/db-mirror-mutations.mjs` para a matriz espelhada, desempenho `supabase/tests/perf/actions_refresh.mjs` (meta A9: < 500 ms com 2 mil alunos, 100 mil presenças, 20 mil faturas).
- Ao fim: `npx supabase gen types typescript --local --schema public > src/types/database.ts`, `docs/DATABASE.md` (seção 08a) e o seed com avisos de exemplo na Academia Demo.

## 2. App (frente APP)
| Arquivo | Conteúdo |
|---|---|
| `src/lib/permissions/roles.ts` | `can.seeActions` (todos), `can.configureActions` (dono), `can.seeResults` (dono, admin), `can.setContactOptOut` (dono, admin) e `alertKindsFor(role, isApprover)` igual a `private.alert_kinds_for`; testes espelhados (`tests/unit/db-mirror.test.ts` e o script de mutações combinados com a BANCO) |
| `src/lib/data/actions.ts` | `refreshAlerts(academyId)` (engole a recusa por intervalo), `listAlerts`, `alertCounts`, `alertHistory`, `studentAlerts(studentId)`, `leadAlerts(leadId)`, `getAlertSettings`, `getMessageTemplates` |
| `src/lib/data/results.ts` | `getResults(academyId, month)`, `getResultRows(academyId, month, metric)` |
| `src/lib/actions/messages.ts` | Textos padrão (provisórios) por tipo, preenchimento dos campos (`{nome}`, `{academia}`, `{dias}`, `{valor}`, `{vencimento}`), link `wa.me` e `tel:` com o mesmo normalizador de telefone do CRM; nunca CPF, Pix, faixa ou dado de saúde |
| `src/lib/actions/metrics.ts` | Rótulos, definições, janela e "observação, não causa" de cada indicador (texto da tabela 3.7) |
| `src/features/actions/actions.ts` e `schemas.ts` | Server Actions com Zod: `actOnAlertAction`, `snoozeAlertAction`, `dismissAlertAction`, `saveAlertSettingsAction`, `saveMessageTemplateAction`, `setContactOptOutAction`. O tenant sempre de `requireAcademy(slug)`; nunca `academy_id` do formulário |
| `src/lib/errors.ts` | As chaves novas, em português do Brasil |
| `tests/unit/actions-*.test.ts`, `results-*.test.ts` | Esquemas, mensagens, permissões, DAL com cliente falso |

## 3. Telas (frente TELAS)
| Arquivo | Conteúdo |
|---|---|
| `src/app/app/[academySlug]/actions/**` | Página Ações (lista por tipo, filtros, "Meus", estado vazio com o Beltinho) e `[alertId]` (histórico do aviso) |
| `src/app/app/[academySlug]/results/**` | Resultados (cartões por indicador com definição, janela, denominador, linha de base; "Ver os registros") |
| `src/app/app/[academySlug]/settings/actions/**` | Prazos, sinais ligados, início do piloto e modelos de mensagem com prévia (dono; admin só lê) |
| `src/components/actions/**`, `src/components/results/**` | Cartão do aviso, folha de ação (canal, resultado, nota), "Mandou a mensagem?" depois de abrir o WhatsApp, silenciar, dispensar, painel de avisos para fichas |
| Menu (o componente de navegação do `AppShell`) | Item "Ações" no grupo Academia com contador; "Resultados" para dono e admin |
| `src/app/app/[academySlug]/page.tsx` e `home-highlight.ts` | Destaque da Visão geral com a ação mais urgente (com `tests/unit/home-highlight.test.ts` atualizado) |
| Ficha do aluno e do interessado | Painel de avisos abertos; interruptor "Não quer mensagens" (dono e admin) na ficha do aluno e do responsável |
| `tests/e2e/actions.spec.ts`, `actions-mobile.spec.ts` | Fluxos do plano (A1 a A8 que valem na tela), desktop e 375 px |

Visual v2 (`docs/design/DESIGN_V2.md`) e a skill `beltflow-brand`: no máximo uma ação laranja por tela, pílulas, alvos de 44 px, nada de botão inerte.

## 4. Coordenador
Integração, `npm run check`, `test:db`, sabotagens, mutações, `db lint`, E2E duas vezes no mesmo servidor, revisões (segurança, banco adversarial, UX com capturas em `docs/sprints/sprint-08/captures-08a/`), correções, relatório `docs/sprints/SPRINT_08A.md`, CHANGELOG, ROADMAP, DECISIONS, SECURITY, ARCHITECTURE, DATA_INVENTORY, PROJECT_MEMORY e CLAUDE.md.
