# Contrato da Sprint 09a — Assinaturas da BeltFlow com cobrança manual

Fonte do comportamento: `docs/sprints/SPRINT_09_PLAN.md`, seções 3 a 5 e 8 a 11 (B1 a B11, G1 a G3). O fundador aprovou o plano com **todas as recomendações** da seção 13 (`docs/DECISIONS.md`, "Sprint 09 — plano aprovado"). Este contrato fixa **nomes, assinaturas e donos de arquivos**. Se algo aqui contradisser o plano, vale o plano; avise o coordenador.

**Não confundir:** a Sprint 05 é a academia cobrando o aluno. A 09a é a **BeltFlow cobrando a academia**. Nenhuma tabela, função ou tela da Sprint 05 muda.

Branch: `feature/sprint-09a-billing`, a partir do `develop`. Cada frente faz `git add` só dos próprios arquivos, em commits pequenos terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push. **Só a frente BANCO usa o banco local** até o coordenador liberar. Nunca editar migration já commitada.

## 1. Banco (frente BANCO)
Migration nova: `supabase/migrations/20261230000100_platform_billing.sql` (e, se precisar separar o guarda de escrita, `20261230000200_academy_write_guard.sql`). Seed sintético em `supabase/seed.sql`: a **Academia Demo fica `pilot`**; crie academias sintéticas (`.test`) em cada situação: `trial` no prazo, `trial` vencido sem pagamento, `active` em dia, `past_due`, `suspended`, `cancelled`, com faturas e pagamentos fictícios (inclusive um parcial e um cancelado). Nenhum preço real de cliente, nenhuma chave Pix.

### Tabelas (prefixo `platform_`)
| Tabela | Colunas |
|---|---|
| `platform_plans` | `id`, `code` (`start`, `pro`, `elite`), `name` (até 40), `version` int, `price_cents` int > 0, `student_limit` int > 0, `features` text[] (lista fechada, só para exibir), `is_current` boolean, `created_by`, `created_at`. Único (`code`, `version`); um só `is_current` por `code` (índice parcial). Seed: Belt Start 7990/50, Belt Pro 14990/200, Belt Elite 29990/500 |
| `platform_subscriptions` | `academy_id` PK (FK academies), `plan_id`, `stored_status` (`pilot`, `trial`, `active`, `suspended`, `cancelled`), `pilot_until` date null, `trial_ends_on` date null, `started_on` date, `due_day` int 1–28, `price_cents` int > 0 (cópia do plano), `discount_cents` int null ≥ 0, `discount_percent` int null 1–100 (no máximo um dos dois), `discount_until` date null, `grace_days` int 0–30 default 5, `suspended_reason` null, `notes` (até 300, sem dado de aluno), `updated_by`, `updated_at` |
| `platform_invoices` | `id`, `academy_id`, `period` date (primeiro dia do mês, CHECK), `amount_cents` int ≥ 0, `due_on` date, `status` (`open`, `partial`, `paid`, `cancelled`), `cancel_reason` null, `created_by`, `created_at`. Único (`academy_id`, `period`) |
| `platform_payments` | `id`, `academy_id`, `invoice_id`, `amount_cents` int > 0, `paid_on` date, `method` (`pix`, `transfer`, `boleto`, `other`), `reference` null (até 80), `voided_at` null, `void_reason` null, `recorded_by`, `recorded_at` |
| `platform_subscription_events` | `id`, `academy_id`, `kind` (`status_change`, `plan_change`, `trial_extended`, `discount_set`, `terms_changed`, `invoice_generated`, `invoice_cancelled`, `payment_recorded`, `payment_voided`), `from_value` null, `to_value` null, `reason` null (até 300), `actor_id`, `created_at`. **Imutável** (sem UPDATE/DELETE, nem para a plataforma) |
| `platform_settings` | Linha única (`id boolean primary key default true check (id)`): `payment_instructions` (até 1000, nulo de início), `support_contact` (até 200, nulo), `default_trial_days` 14, `default_grace_days` 5, `updated_by`, `updated_at` |

Listas como texto com CHECK nomeado. Valores sempre em centavos inteiros. Datas da cobrança no fuso `America/Sao_Paulo`.

### Situação efetiva e guarda de escrita
- `private.platform_subscription_status(p_academy_id uuid, p_today date default null) returns text`: `p_today` nulo = hoje em São Paulo. Devolve `past_due` quando a gravada é `trial` ou `active` e existe fatura `open`/`partial` com `due_on + grace_days < p_today`; `trial` cujo `trial_ends_on` passou continua `trial` até a primeira fatura vencer além da carência (ela vence no dia seguinte ao fim do teste). Senão, a gravada.
- `academies.status` acompanha: `suspended` quando a gravada é `suspended` ou `cancelled`; `active` nos outros casos. **A mesma função** que muda a situação atualiza os dois, na mesma transação.
- `private.require_writable_academy(p_academy_id uuid)`: `raise exception 'academy_suspended'` quando `academies.status = 'suspended'`. Chamado por `private.require_role` (e pelas outras portas de checagem de papel que existirem) e pelas políticas de UPDATE direto. **Descubra todas as portas**: liste as funções `SECURITY DEFINER` que gravam em tabelas com `academy_id` e confira por onde cada uma checa o papel.
- **Teste de catálogo (B5)** no pgTAP: percorre `pg_proc` das funções `SECURITY DEFINER` do schema `public` que fazem INSERT/UPDATE/DELETE em tabela de academia e falha se alguma não chamar o guarda (direta ou via `require_role`). A lista de exceções fica explícita no teste (ex.: funções da plataforma de cobrança, aceitar convite, funções do portal só de leitura, rodada noturna que já filtra academias ativas), cada uma com o motivo.
- Leitura nunca é bloqueada. Baixar certificado já emitido continua.

### Funções públicas (`SECURITY DEFINER`, `search_path = ''`)
Escrita: todas exigem `private.is_platform_admin()` (ou a checagem de `platform_admins` já usada pela `/platform`; use a que existir), gravam `platform_subscription_events` e passam pelo mapa de auditoria da 06b com o ator "Equipe BeltFlow". **Não** chamam o guarda de escrita (a plataforma grava na academia suspensa).
| Função | Faz |
|---|---|
| `list_platform_plans() → table` | Catálogo (versões atuais primeiro) |
| `save_platform_plan(p_code text, p_payload jsonb) → uuid` | Nova versão (`name`, `price_cents`, `student_limit`, `features`); a anterior deixa de ser `is_current`. Nunca muda assinatura nem fatura existente |
| `set_academy_plan(p_academy_id uuid, p_plan_id uuid, p_reason text) → void` | Troca o plano e copia o preço da versão escolhida; só vale para faturas geradas depois |
| `extend_trial(p_academy_id uuid, p_days int, p_reason text) → void` | Só com `trial`; 1 a 30 dias por vez |
| `end_academy_pilot(p_academy_id uuid, p_to text, p_reason text) → void` | De `pilot` para `trial` (com os dias padrão) ou `active` |
| `set_subscription_discount(p_academy_id uuid, p_discount_cents int, p_discount_percent int, p_until date, p_reason text) → void` | Um dos dois ou nenhum (tirar o desconto); `p_until` obrigatório quando há desconto |
| `set_subscription_terms(p_academy_id uuid, p_due_day int, p_grace_days int, p_notes text) → void` | Vencimento e carência |
| `generate_platform_invoices(p_period date, p_academy_id uuid default null) → int` | Gera as faturas do mês para as academias `trial` vencido, `active` e `past_due` (nunca `pilot`, `suspended`, `cancelled`, nem `trial` no prazo); valor = preço − desconto vigente na competência, nunca negativo; vencimento no `due_day` da competência (a primeira depois do teste vence no dia seguinte ao fim do teste). Repetir ou rodar em duas sessões não duplica (`on conflict do nothing`); devolve quantas criou |
| `cancel_platform_invoice(p_invoice_id uuid, p_reason text) → void` | Só sem pagamento válido |
| `record_platform_payment(p_invoice_id uuid, p_amount_cents int, p_paid_on date, p_method text, p_reference text default null) → uuid` | Parcial → `partial`; soma ≥ valor → `paid`. Recusa fatura cancelada e valor que passa do saldo |
| `void_platform_payment(p_payment_id uuid, p_reason text) → void` | Marca `voided_at`, nunca apaga; recalcula a fatura |
| `suspend_academy(p_academy_id uuid, p_reason_code text, p_note text default null) → void` | `p_reason_code` em `non_payment`, `academy_request`, `other` (nota obrigatória com `other`) |
| `reactivate_academy(p_academy_id uuid, p_reason text) → void` | De `suspended` para `active` (ou `trial`, se ainda no prazo) |
| `cancel_academy_subscription(p_academy_id uuid, p_reason text) → void` | Para `cancelled` (somente leitura) |
| `save_platform_settings(p_payload jsonb) → void` | `payment_instructions`, `support_contact`, dias padrão |

Leitura:
| Função | Quem | Devolve |
|---|---|---|
| `platform_academies_overview(p_status text default null, p_plan_code text default null) → table` | plataforma | Por academia: `academy_id`, `name`, `slug`, `plan_code`, `plan_name`, `effective_status`, `trial_ends_on`, `pilot_until`, `next_due_on`, `open_cents`, `active_students` (**só a contagem**), `student_limit`. Nada de nome de aluno (B8) |
| `platform_billing_summary(p_today date default null) → table` | plataforma | `mrr_cents` (assinaturas `active` e `past_due`, com desconto vigente), `received_this_month_cents`, `open_cents`, contagem por situação, `trials_ending_7d` |
| `platform_academy_subscription(p_academy_id uuid) → table` | plataforma | A assinatura com situação efetiva, plano, desconto e uso do limite |
| `platform_academy_invoices(p_academy_id uuid) → table` | plataforma | Faturas com `paid_cents` e os pagamentos em `payments jsonb` |
| `platform_academy_events(p_academy_id uuid) → table` | plataforma | Eventos com o nome do ator |
| `get_platform_settings() → table` | plataforma | A linha de configuração |
| `my_platform_subscription(p_academy_id uuid) → table` | **só o dono** daquela academia | Plano (nome, preço, limite, `features`), `effective_status`, `trial_ends_on`, `trial_days_left`, `pilot_until`, `active_students`, `student_limit`, desconto vigente, `payment_instructions`, `support_contact` |
| `my_platform_invoices(p_academy_id uuid) → table` | só o dono | Faturas com `paid_cents` e pagamentos válidos (sem `reference` interna, se houver dúvida, mostre) |
| `academy_billing_banner(p_academy_id uuid) → table(kind text, days_left int)` | qualquer membro ativo | `suspended`/`cancelled` para todos; `trial_ending` (≤ 7 dias), `past_due` e `over_limit` **só para o dono**; nenhuma linha quando não há aviso |

- `create_academy` (Sprint 01) passa a criar a assinatura junto (`create or replace` numa migration nova, mantendo a assinatura): `trial` com os dias padrão e o plano Start atual. Academias já existentes ganham assinatura `pilot` na migration (backfill), sem fatura.
- **Grants:** RLS ligada em todas as tabelas, nenhum grant direto para `authenticated`/`anon` (leitura só pelas funções). Grant de execute só nas funções acima, para `authenticated`. Se a migration repetir o `revoke execute on all functions in schema public from public, anon`, devolver `grant execute on function public.public_site(text) to anon`.
- **Auditoria (06b):** as tabelas novas no mapa (`private.audit_entities`, `private.audit_subject`, `tests/unit/audit-map.test.ts`), para o dono ver "Equipe BeltFlow mudou o plano" ou "suspendeu a academia" no Histórico.
- **Chaves de erro novas** (a frente APP traduz): `academy_suspended`, `platform_plan_invalid`, `platform_subscription_invalid`, `platform_status_transition_invalid`, `platform_reason_required`, `platform_trial_extension_invalid`, `platform_discount_invalid`, `platform_invoice_invalid`, `platform_invoice_has_payments`, `platform_payment_invalid`, `platform_payment_exceeds_balance`, `platform_settings_invalid`. Use `not_found`/`forbidden` como nas outras funções.
- **Testes:**
  - pgTAP `supabase/tests/database/39_platform_billing.sql` (B1 a B4, B6 a B9, relógio fixo) e `40_academy_write_guard.sql` (B4 por módulo: aluno, chamada, graduação, mensalidade, certificado, lead, aviso, campeonato, configurações; e o teste de catálogo B5).
  - Sabotagens novas no grupo `09a` em `scripts/pgtap-sabotage.mjs`; mutações novas em `scripts/db-mirror-mutations.mjs` (inclusive tirar o guarda do `require_role`).
  - Desempenho B11: script em `supabase/tests/perf/platform_overview.mjs` com 1.000 academias e 24 meses de faturas; meta < 300 ms local.
- **Ao fim:** regenerar `src/types/database.ts`; seção 09a em `docs/DATABASE.md`.

## 2. App (frente APP)
| Arquivo | Conteúdo |
|---|---|
| `src/lib/permissions/roles.ts` | `can.seeAcademySubscription` (só dono), com o teste espelhado em `tests/unit/db-mirror.test.ts` |
| `src/lib/billing/domain.ts` | Listas e rótulos: situações ("Piloto", "Em teste", "Em dia", "Atrasada", "Suspensa", "Encerrada"), faturas ("Em aberto", "Paga em parte", "Paga", "Cancelada"), formas ("Pix", "Transferência", "Boleto", "Outro"), motivos de suspensão ("Falta de pagamento", "Pedido da academia", "Outro"), recursos dos planos **só os que existem hoje** (seção 3 do plano), formatação BRL a partir de centavos e de competência ("março de 2027") |
| `src/lib/data/platform-billing.ts` | `platformAcademiesOverview`, `platformBillingSummary`, `platformAcademySubscription`, `platformAcademyInvoices`, `platformAcademyEvents`, `listPlatformPlans`, `getPlatformSettings` |
| `src/lib/data/subscription.ts` | `mySubscription`, `myInvoices`, `billingBanner` |
| `src/features/billing/actions.ts` e `schemas.ts` | Server Actions com Zod para todas as funções de escrita da plataforma (checagem de `platform_admins` já existente). Nenhuma ação recebe `academy_id` do formulário quando a rota já tem o slug: resolva o id no servidor pelo slug na plataforma |
| `src/lib/errors.ts` | As chaves novas; `academy_suspended` = "A academia está suspensa: dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow." |
| `tests/unit/billing-*.test.ts` | Esquemas (centavos inteiros, motivo obrigatório, dias 1–30, desconto um ou outro), rótulos, permissões, DAL com cliente falso, ações sem `academy_id` do cliente, e o **teste estático B10**: nenhuma chave de gateway, nenhum host de pagamento (asaas, mercadopago, stripe, pagar.me, pagseguro, iugu) e nenhum botão "Pagar" em `src/` |

## 3. Telas (frente TELAS)
| Arquivo | Conteúdo |
|---|---|
| `src/app/platform/academies/page.tsx` (e componentes) | Lista das academias com filtros por situação e plano, números da plataforma no topo (MRR contratado, recebido no mês, em aberto, por situação, testes que terminam em 7 dias; ARR como "anualizado") e a ação laranja "Gerar faturas do mês". Mantenha o que a `/platform` já mostra hoje (criar academia etc.) |
| `src/app/platform/academies/[slug]/subscription/**` | Plano, situação, teste, desconto, faturas, pagamentos e histórico; folhas "Registrar pagamento", "Mudar plano", "Estender teste", "Desconto", "Vencimento e carência", "Encerrar piloto", "Suspender", "Reativar", "Encerrar contrato", "Cancelar fatura", "Cancelar pagamento". Mudança de situação pede motivo e confirmação |
| `src/app/platform/plans/**` | Catálogo, com versão nova a cada mudança |
| `src/app/platform/billing-settings/**` | Instruções de pagamento e contato de suporte |
| `src/app/app/[academySlug]/settings/subscription/**` | Só dono: plano, situação, dias de teste que faltam, "X de 50 alunos ativos" (aviso acima do limite), faturas, "Como pagar" com o texto da plataforma (vazio: "Fale com a equipe BeltFlow"). **Sem botão "Pagar"** |
| `src/components/billing/**` | Faixa de aviso no layout da academia (`academy_billing_banner`): "Academia suspensa: somente leitura" para todos; "Em teste: faltam N dias", "Fatura vencida" e "Acima do limite do plano" só para o dono, com link para a assinatura |
| Menu | "Assinatura" nas configurações, só para o dono; "Planos" e "Cobrança" no menu da plataforma |
| `tests/e2e/billing.spec.ts`, `billing-mobile.spec.ts` | Plataforma gera fatura, registra pagamento parcial e total, suspende e reativa; com a academia suspensa, a equipe vê a faixa e uma gravação é recusada com a mensagem; dono vê a assinatura; admin não vê; desktop e 375 px (o de 375 px só passou a rodar em 22/12/2026, na revisão antes do piloto) |

Visual v2 e a skill `beltflow-brand`: no máximo uma ação laranja por tela, pílulas, alvos de 44 px, nada de botão inerte, sem rolagem lateral em 375 px. Textos em português do Brasil, sem travessão como pontuação.

## 4. Coordenador
- **Verificação:** integração, `npm run check`, `test:db`, sabotagens, mutações, `db lint`, perf B11, E2E duas vezes no mesmo servidor (servidor subido pelo `Start-Process` do PowerShell).
- **Revisões e correções:** segurança (foco no guarda de escrita, no isolamento das faturas e em nada de dado de aluno na plataforma), banco adversarial, UX com capturas em `docs/sprints/sprint-09/captures-09a/`, e a rodada de correções.
- **Fechamento:** relatório `docs/sprints/SPRINT_09A.md` e os documentos (DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, DATA_INVENTORY, DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY, `CLAUDE.md`).
