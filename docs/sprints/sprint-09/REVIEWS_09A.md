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
