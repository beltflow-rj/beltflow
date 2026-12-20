# Revisões da Sprint 09a

Revisões independentes da Sprint 09a (assinaturas da BeltFlow com cobrança manual), na branch
`feature/sprint-09a-billing`. Cada revisor acrescenta a própria seção; nada daqui é apagado.

## Segurança

Revisor: segurança (revisão **só estática**, em 20/12/2026). Não usei o banco local, não rodei E2E,
pgTAP nem o servidor: outra tarefa estava usando o banco. Li `CLAUDE.md`,
`docs/sprints/SPRINT_09_PLAN.md`, `docs/sprints/sprint-09/CONTRACT_09A.md` e o diff
`git diff develop...HEAD` (migrations `20261230000100_platform_billing.sql` e
`20261230000200_academy_write_guard.sql`, DAL, ações, telas, componentes, layout e os testes
`39_platform_billing.sql` e `40_academy_write_guard.sql`).

Para o guarda de escrita, além de ler, fiz três varreduras estáticas sobre **todas** as migrations
(scripts descartáveis, fora do repositório; o teste de catálogo B5 é a versão oficial no banco):

1. lista de toda função `public` que grava (direto ou por função `private` que grava) e por qual
   porta ela checa o papel;
2. para cada função com o guarda, se alguma gravação aparece **antes** da checagem;
3. comparação dos 22 corpos reescritos na `20261230000200` (troca para `private.require_read_role`)
   com a última versão anterior de cada um, e busca de função de leitura que ainda passe pela
   `private.require_role` (o que bloquearia leitura da suspensa).

### Resumo

| Id | Gravidade | Assunto |
|---|---|---|
| SEG-M1 | Média | `generate_platform_invoices` fatura competências anteriores ao início do contrato (e o período do piloto) |
| SEG-B1 | Baixa | Ações de fatura e pagamento não conferem que o id pertence à academia do slug |
| SEG-B2 | Baixa | O guarda não se serializa com a suspensão (janela de corrida) |
| SEG-B3 | Baixa | Academia que já estava suspensa antes da 09a volta como `active` (cobrável) ao ser reativada |
| SEG-B4 | Baixa | O teste de catálogo B5 é textual: passa com o nome do guarda em qualquer lugar do corpo |
| SEG-B5 | Baixa | Envio de foto e de logo na academia suspensa mostra erro genérico, não o motivo |
| SEG-B6 | Baixa | `service_role` mantém UPDATE e TRUNCATE nas tabelas `platform_*`; três tabelas sem trava de TRUNCATE |

Nenhum achado alto. Não achei caminho para o dono (ou outro papel) da academia suspensa gravar,
nem para uma academia ler a cobrança de outra.

### Achados

#### SEG-M1 (média): faturas de competências anteriores ao contrato

- **Onde:** `supabase/migrations/20261230000100_platform_billing.sql`, linhas 775 a 794
  (`generate_platform_invoices`: o CTE `eligible` filtra só por `stored_status` e `trial_ends_on`; o
  limite de `p_period` é de `2020-01-01` até hoje + 400 dias). No app,
  `src/features/billing/schemas.ts`, linhas 297 a 311 (`FIRST_BILLING_PERIOD = "2026-01-01"` até o
  mês seguinte).
- **Cenário:** a academia X saiu do piloto para `active` em dezembro de 2026 (`started_on` continua
  a data do início do piloto, e o `end_academy_pilot` não grava data de início da cobrança). A equipe
  abre "Gerar faturas do mês" e escolhe, por engano, junho de 2026 (o formulário aceita qualquer mês
  desde janeiro de 2026). O banco cria fatura de junho para **todas** as academias `active`,
  inclusive as que nem existiam em junho e as que estavam no piloto. Como o vencimento já passou da
  carência, elas viram `past_due` na hora: o dono vê "Fatura vencida", o "em aberto" e a lista de
  atrasadas da plataforma incham e a academia pode acabar suspensa por "falta de pagamento" de um
  mês que não deve. O mesmo vale para a chamada direta da RPC com até 400 dias à frente.
- **Correção sugerida:** guardar o início da cobrança na assinatura (por exemplo
  `billing_starts_on`, preenchido em `create_academy` como o dia seguinte ao fim do teste e em
  `end_academy_pilot`/`reactivate_academy` quando sai do piloto) e, no `eligible`, exigir
  `v_period >= date_trunc('month', billing_starts_on)`. No banco, limitar `p_period` ao mesmo
  intervalo do formulário (até o mês seguinte ao de hoje em São Paulo). Teste pgTAP: academia
  `active` com início em novembro não recebe fatura de outubro.

#### SEG-B1 (baixa): fatura ou pagamento de outra academia pela página da academia A

- **Onde:** `src/features/billing/actions.ts`, linhas 400 a 489 (`cancelPlatformInvoiceAction`,
  `recordPlatformPaymentAction`, `voidPlatformPaymentAction`); no banco, `cancel_platform_invoice`
  (linha 816), `record_platform_payment` (841) e `void_platform_payment` (886) recebem só o id.
- **Cenário:** a ação resolve a academia pelo slug, mas manda ao banco só o id da fatura ou do
  pagamento (vindo do `bind`, que o navegador pode alterar). Um membro da equipe BeltFlow com o id
  de uma fatura da academia B, na tela da A, registra o pagamento na B; a tela revalida a A e mostra
  "Pagamento registrado" na academia errada. Só `platform_admins` chegam aqui, então não há
  vazamento entre tenants, mas é um erro de contexto difícil de perceber em dinheiro.
- **Correção sugerida:** passar `p_academy_id` (do slug) às três RPCs e recusar com `not_found`
  quando `invoice.academy_id` (ou `payment.academy_id`) for outro; ou, sem mudar a assinatura,
  conferir no servidor, antes da RPC, que o id está entre as faturas de `platformAcademyInvoices`
  da academia do slug.

#### SEG-B2 (baixa): corrida entre a suspensão e uma gravação em andamento

- **Onde:** `20261230000100_platform_billing.sql`, linhas 392 a 402
  (`private.require_writable_academy` lê `academies.status` sem trava) e 472 a 491
  (`private.platform_set_status`).
- **Cenário:** uma transação de escrita da academia passa pelo guarda (status `active`) e segue
  gravando; nesse meio tempo a plataforma suspende e confirma. A gravação termina depois da
  suspensão. A janela é de milissegundos e a gravação é legítima no instante da checagem: risco
  residual, não falha de isolamento.
- **Correção sugerida:** aceitar e documentar (o mais simples). Se quiserem fechar, o guarda
  precisaria de `select ... for key share` na linha da academia (conflita com o `update` da
  suspensão) e, por isso, deixaria de ser `stable` (o PL/pgSQL recusa `FOR SHARE` em função não
  volátil), inclusive nas policies. Não recomendo pelo custo.

#### SEG-B3 (baixa): suspensa antiga volta como cobrável

- **Onde:** `20261230000100_platform_billing.sql`, linhas 557 a 569 (backfill: a academia que já
  estava suspensa ganha assinatura `suspended` **sem** evento `status_change`) e 950 a 958
  (`reactivate_academy` decide a volta pelo `from_value` do último evento de suspensão).
- **Cenário:** academia suspensa antes da 09a (era piloto, sem contrato). Ao reativar, não há evento,
  `v_before` é nulo e `trial_ends_on` é nulo: a volta é para `active`. Na próxima "Gerar faturas do
  mês" ela é cobrada sem nunca ter contratado. Hoje não há produção (Supabase só local), por isso
  baixa; vira real se a migration rodar num banco com academia suspensa.
- **Correção sugerida:** no backfill, gravar o evento `status_change` de `pilot` para `suspended`
  (motivo "Suspensa antes da cobrança"), ou fazer o `reactivate_academy` voltar para `pilot` quando
  não houver evento de suspensão.

#### SEG-B4 (baixa): o teste de catálogo B5 confere texto, não ordem nem alvo

- **Onde:** `supabase/tests/database/40_academy_write_guard.sql`, linhas 44 a 84 (A3 e A9).
- **Cenário:** A3 passa se o corpo tiver `private.require_role(` em qualquer lugar: num ramo que não
  roda, depois da gravação, ou checando outra academia. A detecção de "grava" também não vê
  `MERGE` nem SQL dinâmico (`execute`), e A9 só olha policies que usam `has_academy_role`. Hoje está
  tudo certo (minha varredura 2 não achou gravação antes do guarda em nenhuma das 72 funções com
  guarda, e não há `MERGE` nem escrita dinâmica), mas uma função nova pode passar errada.
- **Correção sugerida:** em A3, exigir que a primeira chamada do guarda apareça antes da primeira
  gravação no `prosrc` (a mesma heurística que usei); acrescentar `merge\s+into` e `execute` à
  detecção (com exceção nomeada para `audit_feed`, que só lê); em A9, cobrir toda policy não
  `SELECT` em `public` e `storage` que não seja só da plataforma.

#### SEG-B5 (baixa): o envio ao Storage na suspensa não explica a recusa

- **Onde:** `src/features/students/actions.ts`, linha 299 ("Não foi possível enviar a foto.") e
  `src/features/certificates/actions.ts`, linha 238 (`LOGO_MESSAGES.uploadFailed`).
- **Cenário:** na academia suspensa o upload é recusado pela policy (correto, e nenhum erro bruto
  aparece), mas a pessoa vê um erro genérico em vez de "A academia está suspensa...". Não é
  vazamento: é o guarda sem a mensagem combinada no contrato (`academy_suspended`).
- **Correção sugerida:** quando o upload falhar, mapear a mensagem `academy_suspended` do Storage
  para `translateDbError`; ou chamar antes uma leitura barata (a faixa `academy_billing_banner` já
  está no layout) e recusar com a mensagem certa sem ir ao Storage.

#### SEG-B6 (baixa): `service_role` com escrita total nas tabelas da cobrança

- **Onde:** `20261230000100_platform_billing.sql`, linhas 215 a 231 (travas de DELETE e TRUNCATE) e
  309 e 310 (o `revoke` tira só `public`, `anon` e `authenticated`).
- **Cenário:** pelos privilégios padrão do Supabase (não conferi no banco, revisão estática), o `service_role` tem todos os direitos nas
  tabelas novas (a fundação só revogou os padrões de `anon` e `authenticated`). Ele
  ignora a RLS: com a chave secreta (hoje só em `src/lib/public/lead-intake.ts`), dá para inserir
  pagamento ou mudar `platform_invoices.status` para `paid` sem pagamento (o gatilho da fatura deixa
  mudar a situação) e dar `TRUNCATE` em `platform_subscriptions`, `platform_plans` (barrado pela FK)
  e `platform_settings`, que não têm a trava de TRUNCATE que eventos, faturas e pagamentos têm. É o
  mesmo padrão das tabelas das sprints anteriores, por isso baixa.
- **Correção sugerida:** `revoke insert, update, delete, truncate on public.platform_* from
  service_role` (a escrita é só pelas funções `SECURITY DEFINER`, que rodam como dono) e a trava
  `before truncate` também em `platform_subscriptions`, `platform_plans` e `platform_settings`.
  Vale registrar no `docs/SECURITY.md` como pendência geral para as outras tabelas.

### Conferido e correto

**1. Guarda de escrita da academia suspensa**
- `private.require_role` confere o papel e **depois** chama `private.require_writable_academy`
  (`20261230000200`, linhas 39 a 53); `private.require_approver` passa por ela.
- Varredura 1: das funções `public` que gravam, 72 passam pelo guarda e as 24 restantes são
  exatamente a lista de exceções do teste B5 (14 da cobrança, `create_academy`,
  `platform_save_academy_site`, `platform_save_championship`, `platform_archive_championship`,
  `set_degree_certificates`, `accept_portal_invitation`, `submit_public_lead`,
  `refresh_alerts_nightly`, `anonymize_stale_leads`, `purge_old_alerts`). Conferi os motivos:
  todas as da plataforma chamam `private.is_platform_admin()` ou `private.require_platform_admin()`;
  `submit_public_lead` e `public_site` só aceitam `academies.status = 'active'`;
  `accept_portal_invitation` recusa academia não ativa; a rodada noturna só percorre academias
  ativas; as duas de prazo de guarda não têm grant para `authenticated`.
- As portas sem `require_role` (`create_invitation`, `change_member_role`, `remove_member`,
  `revoke_invitation`, `accept_invitation`) ganharam o guarda e, fora a linha nova, os corpos são
  idênticos aos da fundação (diff conferido).
- Varredura 2: em nenhuma função com guarda há gravação antes da checagem.
- Varredura 3: os 22 corpos reescritos são idênticos aos anteriores, salvo a troca da porta; nenhum
  deles grava (nem por função privada, em fecho transitivo); nenhuma função `private` chama
  `require_role`; nenhuma função só de leitura ficou com `require_role` (a suspensa continua lendo).
  `my_platform_*` e `academy_billing_banner` usam a porta de leitura e não gravam.
- Escrita direta: só existem dois grants de UPDATE para `authenticated` (`profiles.full_name`, da
  própria conta, e `academies.name`); a policy `academies_update` chama o guarda dentro de um CASE,
  depois do papel. No app não há `insert`/`update`/`delete` direto em tabela de academia.
- Storage: só três buckets. `student-photos` e `academy-assets` (INSERT e DELETE) têm o guarda,
  depois do papel; não há policy de UPDATE neles (mover recusado; copiar passa pelo INSERT);
  `site-assets` é só da plataforma.
- As chamadas de "rodada" no carregamento das páginas (`refresh_academy_alerts`,
  `refresh_graduation_alerts`) agora são recusadas na suspensa e o app já engole a falha
  (`src/lib/data/actions.ts`, `callRefresh`): a página não quebra.

**2. Isolamento**
- As seis tabelas `platform_*` têm RLS ligada, nenhuma policy e `revoke all` de `public`, `anon` e
  `authenticated`; leitura só pelas funções.
- `my_platform_subscription` e `my_platform_invoices` exigem papel `owner` **naquela** academia
  (`private.actor_role` exige vínculo ativo): dono da B pedindo a A recebe `forbidden`; admin,
  professor e financeiro também. Portal e anônimo não são membros (e o anônimo nem tem `execute`).
  O pgTAP 39 cobre esses casos (G11 a G14, H1 a H3).
- `academy_billing_banner`: papel checado antes de qualquer leitura; `suspended`/`cancelled` para a
  equipe, `trial_ending`, `past_due` e `over_limit` só para o dono.
- O dono não vê o motivo de cancelamento da fatura nem os pagamentos cancelados; no Histórico
  (06b), `notes`, `suspended_reason`, `reference`, `void_reason` e `cancel_reason` estão com
  `show_value = false`, e o ator da plataforma aparece como "Equipe BeltFlow"
  (`private.audit_actor_name`). `audit_logs` continua sem SELECT direto.
- Todas as funções novas têm `search_path = ''` e nomes qualificados. O `revoke execute on all
  functions in schema public from public, anon` é seguido do `grant ... public_site(text) to anon`
  (linha 1482); nenhuma outra função tinha grant para `anon`. `private.require_writable_academy`
  ganhou `execute` para `authenticated` (as policies precisam), mas o schema `private` não é exposto
  pela API (`supabase/config.jsonc`: só `public` e `graphql_public`).

**3. Só a plataforma grava**
- As 14 funções de escrita e as 7 de leitura da plataforma começam com
  `private.require_platform_admin()` (não autenticado: `not_authenticated`; os outros:
  `forbidden`).
- As Server Actions conferem `isPlatformAdmin()` (RPC `is_platform_admin`) e a academia vem do slug
  da URL, resolvida no servidor (`resolvePlatformAcademy`); nenhum formulário manda `academy_id` e
  um campo enviado é ignorado. Os ids de fatura e pagamento passam por `uuidSchema` (ver SEG-B1).
- Todas as páginas da `/platform` chamam `requireUser` e devolvem 404 para quem não é
  `platform_admins`; a página da assinatura da academia confere o dono no layout e na página
  (`can.seeAcademySubscription`) e o banco confere de novo.

**4. Nenhum dado de aluno na plataforma; nenhum gateway**
- `platform_academies_overview`, `platform_academy_subscription` e o resumo só devolvem a
  **contagem** de alunos ativos; nenhuma função da plataforma lê nome, contato ou documento de
  aluno. `academies_select` libera à plataforma só a tabela `academies`.
- Nenhum host de gateway, nenhuma chave e nenhum botão "Pagar" em `src/` (busquei asaas,
  mercadopago, stripe, pagar.me, pagseguro, iugu e "Pagar"; o teste B10 também confere). As
  instruções de pagamento e o contato são texto puro renderizado pelo React (sem HTML, sem link
  montado). O seed não traz chave Pix nem preço real de cliente.

**5. Valores e concorrência**
- Centavos inteiros em toda a cadeia (CHECKs de 1 a 100.000.000, Zod no app, somas em `bigint` nos
  agregados); desconto percentual arredondado para o centavo e nunca negativo.
- `record_platform_payment` trava a fatura (`for update`), recusa fatura cancelada, valor acima do
  saldo, data futura e forma fora da lista; dois pagamentos simultâneos se serializam na trava e o
  segundo vê o primeiro (READ COMMITTED, comando novo depois da espera). `cancel_platform_invoice`
  usa a mesma trava, então pagar e cancelar não se cruzam. `void_platform_payment` trava fatura e
  depois pagamento (a mesma ordem). Não achei ordem de trava invertida (assinatura antes da fatura)
  em nenhuma função.
- `generate_platform_invoices` é idempotente (`on conflict (academy_id, period) do nothing`) e só
  grava evento das faturas criadas; nunca gera para `pilot`, `suspended`, `cancelled` nem teste que
  cobre o mês (ver SEG-M1 sobre o limite inferior).
- `save_platform_plan` usa trava consultiva por código; as transições de situação passam pela
  assinatura travada e por uma única função (`private.platform_set_status`), que muda
  `academies.status` na mesma transação. Não há outro lugar que grave `academies.status`.
- Eventos imutáveis (gatilhos de UPDATE, DELETE e TRUNCATE); faturas, pagamentos, planos e
  assinaturas sem DELETE; pagamento só muda para ser cancelado, uma vez; fatura só muda de situação.

**6. Vazamento de informação**
- O guarda vem sempre depois do papel: quem não é da academia recebe `forbidden`, nunca
  `academy_suspended` (pgTAP B30); token de convite inválido continua `invitation_invalid` (B33).
  Em `change_member_role` e `remove_member`, um membro sem poder sobre o alvo recebe
  `academy_suspended` antes de `forbidden`, mas ele já vê a faixa de suspensa: não revela nada.
- Erros do banco saem traduzidos (`translateDbError`, chaves novas em `src/lib/errors.ts`); os DAL
  lançam mensagens genéricas; a faixa nunca lança.

### Fora do escopo de segurança (para a rodada de correções)
- `src/lib/errors.ts`: `platform_reason_required` diz "de 3 a 300 caracteres"; o banco aceita de 1 a
  300 (o Zod exige o mínimo do app). Alinhar o texto ou o banco.
- `academy_billing_banner` mostra `trial_ending` com 0 dia enquanto o teste vencido ainda não tem
  fatura atrasada (a conta `trial_ends_on - hoje <= 7` inclui negativos). É texto, não acesso.

## Banco (adversarial)

Revisor: banco adversarial, em 20/12/2026. Li `CLAUDE.md`, o plano (B1 a B11), o contrato, a seção
09a do `docs/DATABASE.md`, as duas migrations, os pgTAP `39` e `40` e a seção "Segurança" acima (não
repito aqueles achados; confirmo ou refuto no fim). Usei o banco local (`supabase_db_beltflow`)
**só dentro de transações com `ROLLBACK`**, sem `db reset`; conferi depois de cada rodada que nada
ficou (contagem de faturas e pagamentos igual à do seed). Papéis simulados com
`set local role authenticated` e `request.jwt.claims` (pessoa da plataforma do seed
`a0000000-0000-4000-8000-000000000001`; donos do seed). Concorrência com **duas conexões psql de
verdade**, a primeira em segundo plano com `pg_sleep`. Hoje do banco: 20/12/2026 em São Paulo.
Nos SQL abaixo, `<plataforma>` é o `set local role authenticated` + claims da pessoa da plataforma.

### Resumo

| Id | Gravidade | Assunto |
|---|---|---|
| BD-M1 | Média | A conta de quem é da equipe BeltFlow não pode mais ser apagada (FK `on delete set null` contra os gatilhos de imutável) |
| BD-M2 | Média | Teste pago antes de terminar (ou fatura zerada pelo desconto de 100%) fica `trial` para sempre: fora do MRR e com "faltam 0 dias" eterno |
| BD-M3 | Média | Estender o teste depois de gerar a fatura não move o vencimento: a academia fica "Atrasada" no meio do teste estendido |
| BD-M4 | Média | Fatura cancelada trava a competência: não há como emitir a fatura corrigida do mesmo mês |
| BD-B1 | Baixa | Estouro de `integer` no desconto percentual derruba a geração do mês de todas as academias, o resumo e o detalhe |
| BD-B2 | Baixa | Estouro de `integer` em `record_platform_payment` sai como erro bruto (`integer out of range`) |
| BD-B3 | Baixa | `platform_refresh_invoice` grava UPDATE sem mudança: o dono vê "alterou uma fatura da BeltFlow" vazio no Histórico |
| BD-B4 | Baixa | O Histórico do dono mostra o pagamento cancelado que `my_platform_invoices` esconde |
| BD-B5 | Baixa (decisão) | A primeira fatura é cheia na competência em que o teste termina, e a seguinte vence dias depois |
| BD-B6 | Baixa (decisão) | `set_academy_plan` aceita uma versão antiga (não atual) do catálogo |
| BD-B7 | Baixa (decisão) | Pedidos de titular (LGPD) da equipe ficam bloqueados na suspensa, e a plataforma não tem caminho |

Nenhum achado alto: não achei caminho para a academia suspensa gravar, para uma academia ler a
cobrança de outra, nem para alterar evento, fatura ou pagamento fora das funções.

### Achados

#### BD-M1 (média): conta da equipe BeltFlow não pode ser apagada

- **Onde:** `supabase/migrations/20261230000100_platform_billing.sql`, linhas 57
  (`platform_plans.created_by`), 122 (`platform_invoices.created_by`), 148
  (`platform_payments.recorded_by`) e 175 (`platform_subscription_events.actor_id`), todas
  `references public.profiles (id) on delete set null`; e os gatilhos das linhas 214 a 218
  (`forbid_change` em todo UPDATE do evento), 235 a 251 (pagamento: `recorded_by` não muda), 255 a
  270 (fatura: `created_by` não muda) e 273 a 288 (plano: `created_by` não muda).
- **Reprodução:**
  ```sql
  begin;
  delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';
  -- ERROR: immutable_record
  -- CONTEXT: private.platform_invoices_guard() ... UPDATE ONLY "public"."platform_invoices" SET "created_by" = NULL
  rollback;
  -- Pessoa nova da plataforma que só criou uma versão de plano:
  begin;  -- cria auth.users + platform_admins, <plataforma> dela, save_platform_plan('pro', ...)
  delete from auth.users where id = '<a pessoa nova>';
  -- ERROR: immutable_record  (private.platform_plans_guard: SET "created_by" = NULL)
  rollback;
  ```
- **Efeito:** basta gerar uma fatura, registrar um pagamento, criar uma versão de plano ou gravar
  qualquer evento para a conta da pessoa nunca mais poder ser apagada (o `profiles` cai em cascata a
  partir do `auth.users`). Pessoas da equipe entram e saem; o pedido de exclusão de conta (LGPD) e a
  limpeza de quem saiu falham com erro. O desenho da 06b já prevê "Conta removida" no Histórico, ou
  seja, apagar conta é um caminho esperado.
- **Nota:** o padrão já existia antes da 09a: apagar o `demo.dono@beltflow.test` falha em
  `lead_events_guard` (`SET "actor_id" = NULL`), e `student_status_events` tem o mesmo desenho. A 09a
  acrescenta quatro tabelas ao problema, todas tocadas por toda pessoa da plataforma.
- **Correção sugerida:** nos quatro gatilhos, aceitar a mudança **só** da coluna de autor para
  `NULL` (por exemplo, comparar `to_jsonb(new) - 'created_by'` com `to_jsonb(old) - 'created_by'` e
  exigir `new.created_by is null`), trocando o `forbid_change` do UPDATE do evento por uma função
  própria com a mesma regra para `actor_id`; o `TRUNCATE` e o `DELETE` continuam proibidos. Teste
  pgTAP: apagar o `auth.users` de uma pessoa da plataforma com fatura, pagamento, plano e evento passa,
  e os registros ficam com o autor nulo ("Sistema"/"Conta removida"). Registrar a pendência geral
  (`lead_events`, `student_status_events`) no `docs/SECURITY.md`.

#### BD-M2 (média): teste pago antes do fim, ou zerado pelo desconto, nunca vira "Em dia"

- **Onde:** `20261230000100_platform_billing.sql`, linhas 875 a 880 (a passagem `trial` → `active`
  só acontece dentro de `record_platform_payment`, e só se `trial_ends_on < hoje` **no momento do
  pagamento**), 797 (fatura de valor zero nasce `paid`, sem pagamento, então nunca passa por ali) e
  1293 a 1294 (`academy_billing_banner` mostra `trial_ending` para toda gravada `trial` com
  `trial_ends_on - hoje <= 7`, inclusive negativo).
- **Reprodução 1 (pagou antes de o teste acabar):**
  ```sql
  begin;  -- academia-teste-prazo: trial até 25/12/2026, due_day 11
  <plataforma>
  select public.generate_platform_invoices('2026-12-01', '<academia-teste-prazo>');   -- 1 (vence 26/12)
  select public.record_platform_payment('<fatura de dezembro>', 7990, '2026-12-20', 'pix');
  reset role;
  select stored_status from public.platform_subscriptions where academy_id = '<academia-teste-prazo>';  -- trial
  select private.platform_subscription_status('<academia-teste-prazo>', '2027-06-30');                 -- trial
  <plataforma>
  select mrr_cents, trial_count, active_count from public.platform_billing_summary('2027-01-10');
  -- a academia conta como "trial" e os 7990 ficam fora do MRR
  select public.extend_trial('<academia-teste-prazo>', 5, 'teste');  -- aceito, mesmo já pago
  rollback;
  ```
- **Reprodução 2 (desconto de 100%):** academia sintética `trial` até 30/10/2026 com 100% até
  30/11/2026; gerar outubro e novembro cria duas faturas de 0 já `paid`; hoje a gravada continua
  `trial`, `academy_billing_banner` devolve `('trial_ending', 0)` ao dono e `my_platform_subscription`
  devolve `effective_status = trial`, `trial_days_left = 0`.
- **Efeito:** a academia que pagou em dia aparece para sempre como "Em teste" para a plataforma (lista,
  filtro e contagem), fica fora do MRR/ARR, o dono vê "Em teste: faltam 0 dias" indefinidamente, e a
  plataforma ainda consegue "estender o teste" de quem já pagou. Na reativação, a regra de
  `reactivate_academy` também lê `trial`. O caso que o pgTAP cobre (D18/D19) só passa porque o relógio
  real já está depois de 05/03/2026.
- **Correção sugerida:** a passagem para `active` não deve depender da data do pagamento. Opções:
  (a) em `record_platform_payment`, promover quando a fatura paga for de competência em que o teste
  já terminou (`trial_ends_on < último dia da competência`), sem olhar o relógio; e na geração, fatura
  zerada de academia em `trial` também promove (ou nasce `active`); ou (b) promover ao gerar a
  primeira fatura depois do teste (o contrato começa ali) e deixar a cobrança cuidar do resto (vira
  `past_due` se não pagar). Em qualquer caso, `extend_trial` deve recusar assinatura com fatura paga
  depois do teste, e a faixa não deve mostrar `trial_ending` com teste terminado. Testes pgTAP para os
  dois cenários acima.

#### BD-M3 (média): estender o teste depois de gerar a fatura deixa a academia "Atrasada" dentro do teste

- **Onde:** `20261230000100_platform_billing.sql`, linhas 653 a 672 (`extend_trial` só mexe em
  `trial_ends_on`) e 255 a 270 (o vencimento da fatura não pode mudar).
- **Reprodução:**
  ```sql
  begin;
  <plataforma>
  select public.generate_platform_invoices('2026-12-01', '<academia-teste-prazo>');  -- vence 26/12
  select public.extend_trial('<academia-teste-prazo>', 10, 'Pediu mais tempo');      -- teste até 04/01/2027
  reset role;
  select private.platform_subscription_status('<academia-teste-prazo>', '2027-01-02');  -- past_due
  rollback;
  ```
- **Efeito:** a academia em teste estendido vira "Atrasada" (faixa "Fatura vencida" para o dono,
  filtro de atrasadas da plataforma, risco de suspensão por "falta de pagamento") e a fatura de
  janeiro também é gerada (o teste termina em 04/01, antes do fim do mês): ela é cobrada por dezembro
  e janeiro com o teste valendo até janeiro. Pelo BD-M4, cancelar a de dezembro também não resolve.
- **Correção sugerida:** `extend_trial` recusa (`platform_trial_extension_invalid`) quando já existe
  fatura não cancelada de competência >= mês do fim do teste atual; a tela orienta cancelar a fatura
  antes (o que depende do BD-M4). Alternativa: estender cancela sozinho a primeira fatura em aberto e
  sem pagamento, com evento e motivo.

#### BD-M4 (média): fatura cancelada trava a competência para sempre

- **Onde:** `20261230000100_platform_billing.sql`, linha 131 (`unique (academy_id, period)` vale
  também para a cancelada) e 801 (`on conflict (academy_id, period) do nothing`).
- **Reprodução:**
  ```sql
  begin;
  <plataforma>
  select public.generate_platform_invoices('2026-12-01', '<academia-teste-prazo>');   -- 1
  select public.cancel_platform_invoice('<fatura de dezembro>', 'Valor errado');
  select public.generate_platform_invoices('2026-12-01', '<academia-teste-prazo>');   -- 0
  -- dezembro fica só com a cancelada
  rollback;
  ```
- **Efeito:** o motivo típico de cancelar é "valor errado" (desconto combinado depois da geração,
  plano trocado, teste estendido). Depois de cancelar, a competência não pode ser emitida de novo: ou a
  BeltFlow cobra o valor errado, ou o mês fica de graça. O teste D24 cancela "Valor errado" e para
  ali, sem tentar emitir a correta.
- **Correção sugerida:** trocar a restrição por um índice único parcial
  `(academy_id, period) where status <> 'cancelled'` e usar
  `on conflict (academy_id, period) where status <> 'cancelled' do nothing` na geração (a FK composta
  usa `platform_invoices_academy_id_key`, que não muda). A idempotência continua (duas sessões ainda
  esbarram no índice). Teste: cancelar e gerar de novo cria uma fatura nova com o valor atual.

#### BD-B1 (baixa): estouro de `integer` no desconto percentual derruba o lote

- **Onde:** `20261230000100_platform_billing.sql`, linha 375:
  `round(p_price * p_discount_percent / 100.0)`: `p_price * p_discount_percent` é `integer *
  integer` e estoura antes da divisão. O CHECK aceita preço até 100.000.000 e percentual até 100.
- **Reprodução:**
  ```sql
  select private.platform_discounted_cents(100000000, null, 22, '2030-01-01', '2027-01-01');  -- integer out of range
  select private.platform_discounted_cents(21474837, null, 100, '2030-01-01', '2027-01-01');  -- integer out of range
  begin;  -- plano Elite novo a 100.000.000, academia-vizinha nele com 50% até 30/06/2027
  <plataforma>
  select public.generate_platform_invoices('2027-01-01');     -- ERROR integer out of range (nenhuma academia recebe)
  select * from public.platform_billing_summary();            -- ERROR
  select * from public.platform_academy_subscription('<academia-vizinha>');  -- ERROR
  rollback;
  ```
- **Efeito:** valores irreais (acima de R$ 214.748,37 com 100%), mas aceitos pelo banco; uma única
  assinatura assim derruba "Gerar faturas do mês" de **todas** as academias, o topo da `/platform` e o
  detalhe dela, com erro bruto.
- **Correção sugerida:** `round(p_price::numeric * p_discount_percent / 100)::integer`, ou baixar os
  tetos de preço para algo plausível (por exemplo 10.000.000). Teste pgTAP no limite.

#### BD-B2 (baixa): estouro de `integer` no registro de pagamento

- **Onde:** `20261230000100_platform_billing.sql`, linhas 855 (sem teto para `p_amount_cents`) e
  866 (`v_paid + p_amount_cents` em `integer`).
- **Reprodução:** com um pagamento parcial de 100 já registrado,
  `select public.record_platform_payment('<fatura>', 2147483647, '2026-12-20', 'pix');` →
  `ERROR: integer out of range` (sem o parcial, cai corretamente em `platform_payment_exceeds_balance`).
- **Efeito:** só por chamada direta (o Zod limita no app), mas sai uma mensagem que não está em
  `src/lib/errors.ts`.
- **Correção sugerida:** `p_amount_cents > 100000000` → `platform_payment_invalid`, ou somar em
  `bigint`.

#### BD-B3 (baixa): "alterou uma fatura da BeltFlow" sem mudança no Histórico do dono

- **Onde:** `20261230000100_platform_billing.sql`, linhas 501 a 510: `platform_refresh_invoice`
  faz o UPDATE mesmo quando a situação não muda (segundo pagamento parcial; cancelar um de dois
  pagamentos parciais), e o `audit_row` registra a linha.
- **Reprodução (seed atual, sem gravar nada):** como `atrasada.dono@beltflow.test`,
  `select actor_name, entity, action, title, changes from public.audit_feed('<academia-atrasada>', current_date - 365, current_date) where entity like 'platform_%';`
  devolve duas linhas "Equipe BeltFlow · alterou uma fatura da BeltFlow · competência 11/2026" com
  `changes = []`.
- **Correção sugerida:** no UPDATE, acrescentar
  `and i.status is distinct from (case ... end)` (ou calcular antes e só atualizar quando mudar).

#### BD-B4 (baixa): o Histórico mostra ao dono o pagamento cancelado

- **Onde:** `20261230000100_platform_billing.sql`, linha 1363 (`voided_at` com `show_value = true`)
  e as linhas 1359 a 1366 em geral; compare com 1261 (`my_platform_invoices` só mostra os válidos) e o
  teste H5 ("o pagamento cancelado não aparece para o dono").
- **Reprodução:** a mesma consulta do BD-B3 mostra "criou um pagamento à BeltFlow · R$ 30,00" e
  depois "alterou um pagamento à BeltFlow · Cancelado em 20/12/2026 14:51". O motivo continua
  escondido (correto).
- **Correção sugerida:** decidir uma regra só. Se o dono pode saber do cancelamento (é o dinheiro
  dele), tirar a restrição do H5 e mostrar o pagamento cancelado como "cancelado" na tela; se não,
  tirar `platform_payments` do Histórico do dono (ou deixar o `voided_at` sem valor).

#### BD-B5 (baixa, decisão do fundador): primeira fatura cheia e a seguinte logo depois

- **Onde:** `20261230000100_platform_billing.sql`, linhas 784 a 794.
- **Reprodução:** academia sintética `trial` até 30/10/2026, `due_day` 16. Gerar outubro e novembro:
  outubro 7990 vencendo 31/10 e novembro 7990 vencendo 16/11. O teste cobriu 30 dos 31 dias de
  outubro, e a academia paga dois meses cheios em 16 dias.
- **Correção sugerida:** é regra de negócio: ou a competência em que o teste termina não é cobrada (a
  primeira fatura é a do mês seguinte, vencendo no dia seguinte ao fim do teste se cair nele), ou
  proporcional aos dias, ou `due_day` passa a ser o dia seguinte ao fim do teste. Registrar em
  `docs/DECISIONS.md`.

#### BD-B6 (baixa, decisão): troca para uma versão antiga do plano

- **Onde:** `20261230000100_platform_billing.sql`, linha 637 (`select ... where p.id = p_plan_id`,
  sem `is_current`).
- **Reprodução:** depois de `save_platform_plan('start', ... 8990 ...)`,
  `set_academy_plan('<academia>', '<Start versão 1, não atual>', 'volta')` é aceito e a assinatura
  fica com o preço antigo (7990).
- **Correção sugerida:** aceitar só `is_current` (o natural para "mudar de plano"), ou documentar
  que a plataforma pode recontratar uma versão antiga e mostrar isso no evento.

#### BD-B7 (baixa, decisão): pedidos de titular bloqueados na suspensa

- **Onde:** `20261230000200_academy_write_guard.sql`, linhas 24 a 31 (exceções) e o efeito do guarda
  em `revoke_portal_access`, `revoke_portal_invitation`, `set_contact_opt_out`, `delete_lead`,
  `discard_spam_leads` e `unlink_guardian`.
- **Cenário:** academia suspensa por falta de pagamento recebe de um responsável "tirem meu acesso" ou
  de um interessado "apaguem meus dados / parem de me mandar mensagem". A equipe recebe
  `academy_suspended` e a plataforma não tem função para isso. Só o prazo automático
  (`anonymize_stale_leads`) continua.
- **Correção sugerida:** decidir se essas ações de titular entram na lista de exceções (passando pelo
  papel, sem o guarda) ou se a plataforma ganha um caminho próprio. Hoje não há gravação indevida,
  mas há direito de titular sem caminho enquanto durar a suspensão.

### Lacunas de teste

- **BD-T1 (catálogo B5 passa com função errada):** confirma e amplia o SEG-B4 com casos concretos.
  Numa transação desfeita criei quatro funções `SECURITY DEFINER` e rodei a consulta do A3
  (`40_academy_write_guard.sql`, linhas 44 a 67): **nenhuma foi acusada**: (1) grava em `students` e
  só cita `private.require_role(` num comentário; (2) `public.create_academy(p uuid)`, uma
  **sobrecarga** com o nome de uma exceção, que apaga `student_notes` sem guarda (a lista de exceções
  é só por nome, linha 17); (3) chama `private.require_role(p_other, ...)` de **outra** academia e
  grava na do parâmetro; (4) grava numa tabela do schema `private` (o detector só olha
  `public|storage`). Sugestão: exceções por `regprocedure` (nome + argumentos), guarda antes da
  primeira gravação e sobre o parâmetro da academia (heurística de texto), e `private` na detecção.
- **BD-T2:** nenhum teste do teste pago antes do fim nem da fatura zerada em `trial` (BD-M2); o D19
  depende do relógio real.
- **BD-T3:** nenhum teste de `extend_trial` com fatura já gerada (BD-M3) nem de cancelar e emitir de
  novo a mesma competência (BD-M4).
- **BD-T4:** nenhum teste nos limites de `integer` (BD-B1, BD-B2).
- **BD-T5:** a reativação só é testada a partir de `active` (E27/E28). Conferi à mão que piloto
  suspenso volta `pilot` e teste suspenso no prazo volta `trial` (correto), mas falta o pgTAP.
- **BD-T6:** a concorrência (duas sessões gerando o mesmo mês, dois pagamentos na mesma fatura) não
  tem teste automatizado; um pgTAP não consegue (uma transação só). Sugestão: um script `node` com
  duas conexões, no molde do `supabase/tests/perf/platform_overview.mjs`, tudo desfeito.
- **BD-T7:** A2 do `39` só olha `anon`, `authenticated` e `public`; não pega o `TRUNCATE` do
  `service_role` (ver a confirmação do SEG-B6 abaixo).
- **BD-T8:** asserções frouxas: C1 (`>= 5`) inclui as academias do seed, que recebem fatura de
  março/2026 antes de existirem (é o SEG-M1, e o teste não percebe); I9 só exige
  `trials_ending_7d >= 1` e `mrr_cents > 0`, sem o valor esperado.
- **BD-T9:** nenhum teste de apagar a conta de uma pessoa da plataforma (BD-M1).
- **BD-T10:** nada confere que pagar ou cancelar pagamento não cria linha vazia no Histórico (BD-B3).
- **BD-T11:** o B11 mede só a lista e o resumo. Medi o resto com os mesmos dados do script (1.000
  academias, 24 meses de faturas, 20 mil alunos; transação desfeita): `generate_platform_invoices`
  do mês seguinte para todas (914 faturas, com gatilhos de auditoria e eventos) **84 ms**;
  `academy_billing_banner` do dono **0,6 a 2,3 ms**; `my_platform_invoices` (25 faturas) **1,3 ms**;
  `my_platform_subscription` **1,5 ms**; `audit_feed` do dono **16 ms**; lista **13 a 14 ms**;
  resumo **28 ms**. Vale acrescentar a geração e a faixa (chamada em toda página da academia) ao
  script.

### Confirmação dos achados de segurança

- **SEG-M1: confirmado no banco.** `generate_platform_invoices('2020-01-01')` cria 2 faturas
  (academia-atrasada e academia-vizinha, que começaram em 2026) e ambas viram `past_due` na hora;
  `generate_platform_invoices(hoje + 390)` cria 4 faturas de janeiro/2028. Agravante: gerar fora de
  ordem quebra a regra "a primeira depois do teste vence no dia seguinte ao fim", porque ela olha só
  `period < v_period` (a academia-teste-prazo recebe a de 2028 como "primeira", vencendo em 01/01/2028,
  e as de dezembro e janeiro, geradas depois, vencem no `due_day`).
- **SEG-B1: confirmado** pela assinatura das funções (só o id da fatura ou do pagamento).
- **SEG-B2: aceito** como risco residual (concordo com não travar a linha).
- **SEG-B3: confirmado** pela leitura (sem evento de suspensão, `v_before` nulo leva a `active`).
- **SEG-B4: confirmado e ampliado** no BD-T1.
- **SEG-B6: refutado em parte.** No banco, o `service_role` tem só `REFERENCES, TRIGGER, TRUNCATE`
  nas sete tabelas `platform_*` (`information_schema.role_table_grants`); `INSERT`, `UPDATE`,
  `DELETE` e `SELECT` dão `permission denied` (testei inserir evento forjado e marcar fatura como
  paga: recusados). O que sobra é o `TRUNCATE`: em `platform_subscriptions` e `platform_settings` ele
  passa (testado, desfeito); em eventos, faturas e pagamentos o gatilho recusa. Mantenho a sugestão
  só para o `TRUNCATE` (revogar do `service_role` ou pôr a trava nas outras três tabelas).
- **"`trial_ending` com 0 dia"** (fora do escopo, acima): é pior do que texto passageiro; nos casos
  do BD-M2 fica para sempre.

### Conferido e correto

- **Datas e fuso:** a cobrança usa só `private.platform_today()` (`now() at time zone
  'America/Sao_Paulo'`); nenhum `current_date` nas duas migrations, então o fuso da sessão (UTC no
  Supabase) não muda nada; o Brasil não tem horário de verão. Borda da carência: vencimento 20/03 com
  5 dias é "em dia" em 25/03 e "atrasada" em 26/03 (`due_on + grace_days < hoje`, como o contrato).
  `due_day` vai até 28, então `make_date` nunca falha em fevereiro nem em mês de 30 dias; teste que
  termina no último dia do mês não entra naquele mês e a primeira fatura vence no dia 1 do seguinte;
  `trial_ends_on + 1` nunca sai da competência (exige `trial_ends_on < último dia`). Academia criada
  no dia 29, 30 ou 31 recebe `due_day` 28.
- **Desconto:** "vigente na competência" é `discount_until >= 1º dia do mês` (desconto até 15/01 vale
  janeiro inteiro: 7990 com 50% = 3995), como está documentado no `DATABASE.md`. 100% gera fatura 0 já
  paga (ver BD-M2 para o efeito na situação). Desconto vencido não vale (o B do pgTAP confere).
- **Concorrência (duas conexões reais):** sessão A gerou janeiro/2027 (4 faturas) e segurou a
  transação 4 s; a B, chamando a mesma geração, **esperou** cerca de 3 s no índice único e, quando A
  desfez, criou as 4, sem erro e sem duplicata. Dois pagamentos de 7990 na mesma fatura: o segundo
  esperou a trava `for update` da fatura e só seguiu quando o primeiro terminou. Com o primeiro
  confirmado, o segundo relê o saldo num comando novo (READ COMMITTED) e cai em
  `platform_payment_exceeds_balance`; não confirmei esse ramo porque não posso deixar dado no banco. A
  geração insere em ordem de `academy_id` (mesma ordem de travas em duas gerações simultâneas) e
  nenhuma função trava assinatura antes de fatura: ordem única fatura → assinatura → academia, sem
  impasse possível entre as funções da cobrança.
- **Eventos imutáveis por qualquer papel:** `authenticated` não tem grant (UPDATE recusado com
  `permission denied`, inclusive como pessoa da plataforma); `service_role` não tem UPDATE, DELETE nem
  INSERT, e o TRUNCATE dele cai no gatilho (`immutable_record`); o superusuário cai nos gatilhos
  (J5 a J7). Só o dono da tabela, desligando gatilho, mudaria: risco aceito em todo o projeto.
- **Leitura nunca bloqueada:** varri `pg_proc` com o mesmo fecho transitivo do B5: nenhuma função
  pública que **não** grava chama `require_role`, `require_approver` ou o guarda; nenhuma função
  `private` que grava tem `execute` para `authenticated`; a única função pública com `EXECUTE`
  dinâmico é `audit_feed`, que só lê. Funções que gravam com nome de leitura: só as três rodadas de
  avisos (o app engole a recusa).
- **Escrita direta:** todas as policies não `SELECT` do banco (`academies_update`, as quatro de
  `student-photos`/`academy-assets` e as duas de `site-assets`, da plataforma) e `profiles_update_self`
  (da própria conta): as de academia têm o guarda dentro do CASE, depois do papel.
- **Reativação:** à mão, numa transação desfeita: piloto suspenso volta `pilot`; teste suspenso com o
  prazo valendo volta `trial`; ativa volta `active`; `academies.status` acompanha nos três.
- **Situação efetiva única:** lista, resumo e detalhe usam `private.platform_effective_status` com o
  mesmo "menor vencimento em aberto"; o I3 confere linha a linha.
- **Auditoria 06b:** no seed, o dono da academia-atrasada vê "Equipe BeltFlow" em faturas e
  pagamentos, com a competência como assunto; o `audit_feed` de academia é só do dono (o admin não vê
  a assinatura pelo Histórico); motivos, referência e observação continuam escondidos. A pessoa do
  seed `superadmin@beltflow.test` não é membro de nenhuma academia, então o rótulo vale para todas.
- **Somas e valores:** agregados em `bigint` (`open_cents`, MRR, recebido); centavos inteiros em toda
  a cadeia (fora os dois estouros acima).
- **Desempenho (EXPLAIN com 1.000 academias):** a lista lê `platform_invoices_open_idx` (2.917
  faturas em aberto de 24 mil), um agregado por fatura pelo `platform_payments_invoice_idx` e um
  `seq scan` em `students` (20 mil linhas, 15 mil ativas: correto para a proporção); execução 10,5 ms.
  Folga grande até a meta de 300 ms.

## UX

Revisor independente de UX, 20/12/2026, na `feature/sprint-09a-billing`, contra o app em produção
local (`http://localhost:3000`) com o seed sintético. Capturas a 1440x900 e 375x812 em
`docs/sprints/sprint-09/captures-09a/`, geradas por `capture-ux-09a.mjs` (fases `leitura`,
`papeis`, `suspensa`, `fluxo` e `pagamentos`) e `capture-ux-09a-suspensa-gerar.mjs`. Prefixos: `plataforma-*`
(Super Admin), `<academia>-<papel>-*` (faixa, menu, Configurações e Assinatura), `fluxo-*` e
`pagamentos-*` (o fluxo completo, com o que o dono vê depois).

### Dados sintéticos gravados nesta revisão
O fluxo grava, como pedido. Ficou diferente do seed: **Academia Atrasada** com o Belt Start, 10% de
desconto até 19/04/2027, vencimento dia 12, faturas novas de dezembro (paga, com um pagamento
cancelado) e janeiro de 2027 (em aberto), um pagamento de R$ 79,90 que quitou a de novembro, uma
suspensão e uma reativação; **Academia Vizinha** com a fatura de dezembro (gerada já vencida, ver
UX-A1), hoje "Atrasada"; mais uma fatura de dezembro de outra academia cobrável; **Teste no Prazo** com
7 dias a mais de teste. As instruções de pagamento foram salvas e depois apagadas. Encerrar piloto,
encerrar contrato e nova versão de plano pararam na confirmação ou num erro, sem gravar. Um
`db:reset` volta ao seed.

### Resumo
| Critério | Resultado |
|---|---|
| Uma ação laranja por tela | OK: "Gerar faturas do mês" em Assinaturas e "Salvar configurações" em Cobrança; nenhuma nas outras telas da 09a |
| Alvos de 44 px | OK: nenhum alvo menor nas telas e folhas medidas (`main` e `[role=dialog]`) |
| Rolagem lateral em 375 px | OK: nenhuma em todas as capturas |
| Travessão como pontuação | OK: nenhum no texto das telas medidas |
| Dinheiro e datas | OK: "R$ 1.629,96", "dezembro de 2026", "20/12/2026" |
| Papéis | OK: admin, professor e financeiro recebem 404 em Configurações, Assinatura; faixa certa para cada papel e situação |
| Erro da academia suspensa | Mensagem boa; o caminho até ela não (UX-A2) |
| Botão inerte | "Gerar fatura" na academia suspensa (UX-M7) |

### Achados

#### UX-A1 (alta): "Gerar faturas do mês" cria faturas que já nascem vencidas
- **Tela:** `/platform/academies` (folha "Gerar faturas do mês") e "Gerar fatura" da assinatura.
- **Captura:** `fluxo-09-gerar-faturas-do-mes-feito.png` ("Em dia 0", "Atrasada 2" logo depois de
  gerar), `pagamentos-01-folha-aberta.png` (dezembro gerada hoje, 20/12, com vencimento 12/12 e a
  pílula "Vencida"), `fluxo-12-reativada-dono-inicio.png`.
- **Problema:** o vencimento é o `due_day` da competência. Gerada no dia 20, a fatura de quem vence
  no dia 5 ou 12 já nasce vencida e além da carência: a Academia Vizinha, em dia até ali, virou
  "Atrasada" na hora e o dono passou a ver "Fatura vencida" de uma cobrança que nunca recebeu. A
  folha não avisa. Num mês em que a equipe atrase a geração, toda a base vira inadimplente.
- **Correção:** fatura gerada depois do dia de vencimento vence em hoje + N dias (ex.: a carência ou
  7 dias), ou a folha lista antes quais academias terão fatura já vencida e pede confirmação. Teste
  com relógio fixo para os dois casos.

#### UX-A2 (alta): na academia suspensa, o app convida a gravar e só recusa no fim
- **Tela:** app da academia suspensa (dono e professor): Visão geral, "Cadastrar aluno",
  Configurações, "Nova turma".
- **Captura:** `suspensa-dono-desktop-01-inicio-faixa.png` (o laranja "Novo aluno" continua),
  `suspensa-professor-mobile-11-aluno-novo-recusado.png` (no celular, depois de preencher tudo e
  tocar "Cadastrar aluno", a tela fica no botão e a mensagem aparece no topo do formulário, fora da
  vista), `suspensa-dono-desktop-12-configuracoes-recusada.png` (no computador, a mensagem é clara).
- **Problema:** a faixa diz "somente leitura", mas todas as ações de escrita continuam no lugar, com
  o laranja da ação principal. A pessoa preenche um cadastro inteiro e perde o trabalho. No celular
  parece que o botão não fez nada. A mensagem (`academy_suspended`) está boa.
- **Correção:** com a academia suspensa ou encerrada (o layout já tem a faixa do banco), esconder as
  ações principais de escrita ou trocá-las por um aviso curto ("Academia suspensa: cadastro
  indisponível"), e nas páginas de formulário mostrar o aviso no lugar do envio. Em qualquer caso,
  levar o foco e a rolagem para a mensagem de erro do formulário depois do envio.

#### UX-A3 (alta): o dono da academia suspensa não tem caminho para pagar
- **Tela:** faixa de aviso e Configurações, Assinatura do dono.
- **Captura:** `suspensa-dono-desktop-01-inicio-faixa.png`, `suspensa-dono-desktop-04-assinatura-inteira.png`,
  `atrasada-dono-desktop-04-assinatura-inteira.png`; com texto: `fluxo-17-dono-como-pagar-desktop.png`.
- **Problema:** a faixa "suspensa" não tem "Ver assinatura" (só as do teste, da fatura vencida e do
  limite têm), e manda "Fale com a equipe BeltFlow" sem dizer como. Na assinatura, com a
  configuração vazia (estado atual, D-S9-15), "Como pagar" diz só "Fale com a equipe BeltFlow.", sem
  contato. O dono suspenso, que é quem mais precisa pagar, fica sem saída. O motivo da suspensão
  também não aparece para ele.
- **Correção:** para o dono, a faixa suspensa e a encerrada levam a "Como pagar"; a faixa mostra o
  contato de suporte quando houver. Pôr "Instruções de pagamento" e "Contato de suporte" no checklist
  obrigatório antes do piloto (ou mostrar um contato padrão da BeltFlow quando o campo estiver vazio).
  Mostrar ao dono o motivo da suspensão ("Falta de pagamento").

#### UX-M1 (média): o histórico mostra código cru e entradas duplicadas
- **Tela:** "Histórico da assinatura" da plataforma e "Histórico de alterações" do dono.
- **Captura:** `plataforma-desktop-10-assinatura-suspensa.png` ("Motivo: non_payment: Sem resposta
  aos contatos"), `fluxo-18-dono-historico-desktop.png`.
- **Problema:** `suspend_academy` grava o motivo como `non_payment: nota` e a tela mostra o código. No
  histórico do dono, cada suspensão ou reativação vira duas linhas ("alterou a academia: Situação
  Ativa → Suspensa" e "alterou a assinatura: Suspensa → Em dia"), com vocabulário diferente ("Ativa"
  e "Em dia") e "Motivo da suspensão: alterado", que não diz nada.
- **Correção:** traduzir o código pelo `SUSPENSION_REASON_LABELS` (ou gravar o rótulo). No histórico
  do dono, mostrar uma linha por mudança de situação, com os rótulos de `SUBSCRIPTION_STATUS_LABELS`,
  e o motivo traduzido (o motivo da suspensão não é dado pessoal).

#### UX-M2 (média): datas passadas aparecem como se fossem futuras
- **Tela:** lista de `/platform/academies` e assinatura da Academia Teste Vencido.
- **Captura:** `plataforma-desktop-02-academias-inteira.png` ("Próximo vencimento 30/11/2026" na
  Atrasada e "10/11/2026" na Suspensa; "Em teste" com "Teste até 17/12/2026" na Teste Vencido),
  `plataforma-desktop-10-assinatura-vencido.png`.
- **Problema:** "Próximo vencimento" com data passada e "Em teste" com o teste já acabado confundem
  quem cobra: não dá para saber de relance quem está devendo há quanto tempo.
- **Correção:** "Venceu em 30/11 (há 20 dias)" em vez de "Próximo vencimento" quando passou;
  "Teste terminou em 17/12; 1ª fatura vence 18/12" no lugar de "Teste até". Ordenar a lista com
  atrasadas e suspensas primeiro (ou dar essa opção).

#### UX-M3 (média): a fatura futura fica acima da vencida
- **Tela:** "Faturas e pagamentos" da plataforma e "Faturas" do dono.
- **Captura:** `pagamentos-02-acima-do-saldo.png` (janeiro de 2027, em aberto, com "Registrar
  pagamento" acima de dezembro, vencida), `fluxo-17-dono-como-pagar-desktop.png`.
- **Problema:** a ordem "da mais nova para a mais antiga" põe primeiro a fatura que ainda nem venceu;
  o primeiro "Registrar pagamento" da tela é o da fatura errada. O dono não tem um resumo do que
  deve: precisa ler cartão por cartão.
- **Correção:** faturas vencidas e em aberto no topo (ou destacadas), e uma linha de resumo no alto
  das duas telas: "Em aberto: R$ 71,91, fatura de dezembro, venceu em 12/12".

#### UX-M4 (média): gerar faturas às cegas
- **Tela:** folhas "Gerar faturas do mês" e "Gerar fatura".
- **Captura:** `plataforma-desktop-04-folha-gerar-faturas-do-mes.png`, `fluxo-09-gerar-faturas-do-mes-feito.png`
  ("3 faturas geradas."), `fluxo-08-gerar-fatura-de-novo.png`.
- **Problema:** não há prévia de quais academias e valores serão cobrados, e o resultado não diz
  quais foram. Gerando janeiro pela segunda vez, a resposta fala em "as deste mês", que não é o mês
  escolhido.
- **Correção:** prévia na folha ("Vai gerar 3 faturas: Academia X, R$ 63,92, vence 05/01...") e o
  mesmo no aviso de sucesso; "as faturas de janeiro de 2027 já existiam".

#### UX-M5 (média): "MRR" sem explicação
- **Tela:** `/platform/academies`, primeiro número.
- **Captura:** `plataforma-desktop-02-academias.png`.
- **Problema:** "MRR contratado" é jargão; a frase de apoio explica o que entra na conta, mas não a
  sigla. A equipe BeltFlow do piloto pode não ser de finanças.
- **Correção:** "Receita mensal contratada" como título, com "(MRR)" na frase de apoio.

#### UX-M6 (média): "O que o plano inclui" não bate com o que a academia usa
- **Tela:** Configurações, Assinatura do dono (Start) e `/platform/plans`.
- **Captura:** `prazo-dono-mobile-04-assinatura-inteira.png`, `plataforma-desktop-30-planos-inteira.png`.
- **Problema:** o dono do Start vê seis itens, sem "Responsáveis", "Site", "Interessados",
  "Resultados", "Ações do dia" e "Campeonatos", mas usa todos (D-S9-8: nada é bloqueado). Ele pode
  achar que está usando o que não paga, ou que vai perder. O Elite só difere por "Suporte
  prioritário", que não é um recurso do app. E a linha "Mensalidade R$ 79,90" (o preço da BeltFlow)
  fica logo acima de "Mensalidades (cobrança manual)" (o módulo de cobrar alunos): duas coisas com o
  mesmo nome, o que o contrato pede para não confundir.
- **Correção:** enquanto nada for bloqueado, mostrar o limite de alunos como a diferença do plano e
  "Todos os recursos do BeltFlow" (ou a lista completa para todos); levar a lista por plano ao
  fundador junto da D-S9-1. Trocar "Mensalidade" por "Preço do plano".

#### UX-M7 (média): "Gerar fatura" inerte na academia suspensa
- **Tela:** assinatura da Academia Suspensa na plataforma.
- **Captura:** `plataforma-desktop-21-suspensa-gerar-fatura.png`.
- **Problema:** o botão aparece, mas a geração exclui academias suspensas; a resposta é "Nenhuma
  fatura nova: as deste mês já existiam ou nenhuma academia cobra agora". É um botão que não faz
  nada (regra do `CLAUDE.md`).
- **Correção:** esconder "Gerar fatura" quando a situação não é cobrável (piloto, suspensa, teste no
  prazo), ou explicar na folha por que não gera.

#### UX-B1 (baixa): ações de risco misturadas com as de rotina
- **Tela:** "Plano e situação" da plataforma.
- **Captura:** `plataforma-desktop-10-assinatura-atrasada-inteira.png`, `fluxo-11-suspender-confirmacao.png`.
- **Problema:** "Suspender" e "Encerrar contrato" ficam na mesma fileira de "Desconto"; a confirmação
  usa o mesmo botão azul-marinho dos salvar comuns e não repete o motivo escolhido.
- **Correção:** separar as duas num bloco "Situação da academia" (ou atrás de um "Mais ações"); botão
  de confirmação no tom destrutivo; repetir motivo e observação no passo de confirmação.

#### UX-B2 (baixa): registrar pagamento é um clique só
- **Tela:** folha "Registrar pagamento".
- **Captura:** `fluxo-16-celular-folha-pagamento.png`.
- **Problema:** o valor vem com o saldo inteiro e a data de hoje, e não há confirmação: um envio sem
  querer quita a fatura (aconteceu no script desta revisão). O título da folha não diz a academia.
- **Correção:** manter o preenchimento (é útil), mas mostrar o nome da academia no texto da folha e
  um resumo antes de gravar, ou o desfazer ("Cancelar pagamento") ao lado do aviso de sucesso.

#### UX-B3 (baixa): validação do navegador em "Suspender"
- **Tela:** folha "Suspender".
- **Captura:** `plataforma-desktop-20-folha-suspender-enviada-vazia.png`.
- **Problema:** com o motivo vazio aparece o balão nativo do navegador, enquanto as outras folhas usam
  a mensagem do app (`noValidate`).
- **Correção:** `noValidate` no formulário, com a mensagem do Zod como nas outras folhas.

#### UX-B4 (baixa): no celular, a lista de academias começa longe
- **Tela:** `/platform/academies` em 375 px.
- **Captura:** `plataforma-mobile-02-academias-inteira.png`.
- **Problema:** quatro cartões de número em coluna, seis pílulas e o formulário de filtro vêm antes da
  primeira academia (mais de dois telas de rolagem). As pílulas por situação e o campo "Situação" do
  filtro fazem a mesma coisa.
- **Correção:** números em grade 2x2 e compactos no celular; manter só as pílulas de situação e deixar
  no formulário só o plano.

#### UX-B5 (baixa): detalhes de texto e de tela
- A faixa do dono na própria página Assinatura mostra "Ver assinatura", que leva para a mesma página
  (`prazo-dono-mobile-04-assinatura-inteira.png`): esconder o link ali.
- "PAGAMENTOS" em caixa-alta espaçada dentro do cartão da fatura: a skill `beltflow-brand` pede evitar
  rótulo assim; usar o título em caixa normal.
- A assinatura encerrada ainda mostra "Vencimento" e "Carência" (`plataforma-desktop-10-assinatura-encerrada.png`):
  esconder.
- "0 de 50 alunos ativos" na linha "Alunos ativos" repete a palavra; "0 de 50" basta.
- Eventos com o mesmo horário (os do seed) aparecem em ordem que não conta a história
  (`plataforma-desktop-10-assinatura-atrasada-inteira.png`): desempatar pela ordem de gravação.
- Não foi possível ver a faixa "Acima do limite do plano": nenhuma academia do seed passa do limite.
  Sugestão: uma academia do seed acima do limite, para o E2E e a próxima revisão.

### Conferido e bom
- Folhas com título, descrição, foco preso, Esc e "Fechar"; ocupam a tela toda no celular; erro de
  campo em português e perto do campo ("O valor passa do que falta pagar nesta fatura.",
  `pagamentos-02-acima-do-saldo.png`).
- Mudanças de situação e cancelamentos com motivo e passo de confirmação; aviso de sucesso no topo,
  com foco (`fluxo-05-desconto-feito.png`, `pagamentos-05-cancelar-confirmacao.png`).
- Pagamento cancelado continua riscado, com o motivo; a fatura volta a "Paga em parte" ou "Vencida"
  (`pagamentos-05-cancelar-pagina.png`).
- Faixa de aviso certa por papel: "Em teste: faltam 5 dias" e "Fatura vencida" só para o dono, com o
  link; "Academia suspensa: somente leitura" para dono e professor; nenhuma para a Demo em piloto.
- A recusa da gravação na suspensa usa o texto do contrato, sem erro bruto.
- Sem botão "Pagar" e sem menção a gateway; "Como pagar" explica que o registro é manual.

## Decisões do coordenador para a rodada de correções (20/12/2026)
O fundador autorizou seguir o plano sem consulta; as decisões abaixo vão para `docs/DECISIONS.md` para ele confirmar.
| Achado | Decisão |
|---|---|
| SEG-M1 | A assinatura ganha `billing_starts_on` (fim do teste + 1, ou a data em que vira `active`); só gera faturas de competências a partir dela. O banco aceita só do mês anterior ao atual até o seguinte, igual ao formulário |
| UX-A1 | Fatura gerada depois do dia de vencimento vence em hoje + 7 dias (São Paulo), nunca já vencida |
| BD-M1 | Os gatilhos de imutável permitem só a troca da coluna de autor para nulo quando a pessoa é apagada (vale também para `lead_events` e `student_status_events`) |
| BD-M2 / UX-M2 | Teste cujo prazo acabou vira `active` na situação efetiva (e entra no MRR); "faltam N dias" só enquanto o prazo não acabou; estender teste só com o teste ainda no prazo |
| BD-M3 | Estender o teste move o vencimento das faturas em aberto, sem pagamento, que venciam no dia seguinte ao fim antigo |
| BD-M4 | Fatura cancelada não trava a competência: índice único só nas não canceladas |
| BD-B1 / BD-B2 | Contas em `bigint` e limite explícito; valor fora do limite vira `platform_payment_invalid` |
| BD-B3 / BD-B4 / UX-M1 | Histórico do dono sem linha vazia, sem código cru e sem linha dupla da mesma suspensão; o motivo aparece com o rótulo; o dono vê pagamento cancelado como "cancelado" nos dois lugares |
| BD-B5 | O vencimento padrão passa a ser o dia seguinte ao fim do teste (limitado a 28), para os ciclos ficarem iguais |
| BD-B6 | Só a versão atual do plano pode ser escolhida |
| BD-B7 | Os pedidos de titular (LGPD) continuam funcionando com a academia suspensa: exceção explícita no guarda |
| SEG-B1 | As ações conferem no servidor que a fatura ou o pagamento é da academia da URL |
| SEG-B3 | Academia que já estava suspensa antes da 09a volta para `pilot` ao ser reativada |
| SEG-B4 / BD-T1 | Teste de catálogo sem comentários, exceções por assinatura completa, guarda antes da primeira gravação, gravação no schema `private` e `EXECUTE` dinâmico sinalizados |
| SEG-B5 | Envio de foto ou logo na academia suspensa mostra a mensagem de academia suspensa |
| SEG-B6 | `TRUNCATE` bloqueado nas tabelas da cobrança, como nas outras tabelas protegidas |
| SEG-B2 | Aceito e documentado |
| UX-A2 | Academia suspensa: as ações principais de criar somem, e qualquer formulário que grava mostra na hora, perto do botão, que a academia está suspensa |
| UX-A3 | A faixa de suspensa mostra o contato da BeltFlow e, para o dono, o link da assinatura; o dono vê o motivo da suspensão |
| UX-M3 | Faturas em aberto primeiro (vencimento mais antigo no topo); o dono vê o total em aberto |
| UX-M4 | "Gerar faturas" mostra antes as academias e os valores, e o resultado diz quais foram criadas |
| UX-M5 | "Receita mensal contratada", com a explicação |
| UX-M6 | Na 09a todos os planos incluem todos os recursos do app (D-S9-8); a tela diz isso e mostra o que muda: preço, limite e suporte prioritário no Elite. "Mensalidade" vira "Valor da assinatura" |
| UX-M7 | "Gerar fatura" só aparece quando a academia pode ser cobrada |
| UX-B | Ações de risco (suspender, encerrar contrato) numa área separada; registrar pagamento com confirmação; mensagens do app no lugar dos balões do navegador; lista primeiro no celular; uma academia do seed acima do limite |
| Motivo | Banco e app exigem de 3 a 300 caracteres |
