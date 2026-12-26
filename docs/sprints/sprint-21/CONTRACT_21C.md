# Sprint 21c (a parte sem a Stripe): faturas sozinhas, personalização e lembretes

Plano: `docs/sprints/SPRINT_21_PLAN.md` (itens 7, 8 e 12; VP1 a VP8). Migrations `20270101003100` (personalização e geração única), `20270101003200` (rotina) e `20270101003300` (e-mails), que só acrescentam. Nada de Stripe, chave nem botão de pagamento: é a outra parte da 21c.

**Nada muda sozinho.** Sem o agendamento (`supabase/production/08_invoices.sql`), as faturas saem pelo botão, como hoje. Sem a chave do Resend, nenhum e-mail sai.

## 1. As faturas do mês

**A regra:** todo dia, às 5h de São Paulo, sai a fatura de quem **vence nos próximos 7 dias**. A rotina olha o mês de hoje e o de daqui a 7 dias.

| Quem | Vence | A fatura sai |
|---|---|---|
| Vencimento no dia 3 | 03/02 | 27/01 |
| Vencimento no dia 28 | 28/02 | 21/02 |
| Vencimento no dia 3, na virada do ano | 03/01 | 27/12 |
| Teste até 14/01 | 15/01 | 08/01 |
| Teste até 31/01 | 01/02 | 25/01, e janeiro não é cobrado |
| Teste até 28/02/2028 | 29/02 | 22/02 |

- **Por que todo dia, e não no dia 1º:** cada academia tem o próprio vencimento, e o teste acaba em qualquer dia. Gerar tudo no dia 1º daria um dia de aviso a uns e quatro semanas a outros.
- **Uma regra só.** Quem paga e quanto continua em `private.platform_invoice_candidates`; a gravação, em `private.create_platform_invoices`. O botão da equipe chama a mesma.
- **Não duplica:** uma trava para todas as gerações, a chave única por academia e mês, e a conta refeita depois da trava.
- **Falhou?** O que a rodada gerou é desfeito, e fica gravado o código do erro. A Plataforma mostra. A próxima tenta de novo.
- **Quem gerou é "Sistema"**, com o motivo "Geração automática". Nenhuma pessoa é citada.
- **A Plataforma mostra** a última rodada, quantas saíram, se falhou, se parou (mais de 26 horas) e quantas academias ficaram sem a fatura do mês.

**O que a rotina não cobra, e a equipe decide pelo botão:**
- o mês em que há fatura cancelada;
- o mês cujo dia de vencimento já passou.

## 2. Os R$ 100 da personalização

- **Onde mora o valor:** `private.platform_customization_cents()`. Nem a tela nem a ação mandam valor.
- **Quando se lança:** no plano Belt Start, em teste ou pagando. No piloto, na suspensa, na encerrada e nos outros planos o banco recusa, e a tela nem oferece.
- **Onde entra:** na fatura mais antiga em aberto e sem pagamento nenhum. Sem ela, espera a próxima (VP8), e o dono já lê isso na Assinatura.
- **Uma vez só por academia:** índice único no banco. A retirada libera; a paga, não.
- **O total** é a mensalidade mais a linha: saldo, pago, parcial, em aberto, atraso, prévia, registro e e-mail. A receita mensal (MRR) não a inclui. "Recebido no mês" inclui, porque é dinheiro que entrou.
- **O desconto** vale só para a mensalidade.
- **Subiu de plano antes de pagar:** a linha sai (VP7). **Depois de paga:** fica.

| O que aconteceu | A linha |
|---|---|
| A equipe cancelou a fatura | Sai junto. Para cobrar, a equipe lança de novo |
| O teste foi estendido, e a fatura do mês foi cancelada por isso | Passa para a próxima |
| Entrou no piloto, ou encerrou, com a linha esperando | Sai |
| Suspensa | Continua na fatura que já existe |

## 3. Os e-mails ao dono

| E-mail | Quando |
|---|---|
| Fatura nova | Nos 3 dias depois de ela sair, se ainda faltam mais de 2 para vencer |
| Vence em 2 dias | Faltando 2 dias, 1 ou no próprio dia, com o texto certo para cada um |
| Atrasada | Passou do vencimento **e da carência**: o mesmo dia em que o app passa a dizer "Atrasada" |

- **Cada um uma vez por fatura e por dono.** O registro fica enquanto a academia existir.
- **Conferido na hora de mandar:** o banco entrega um e-mail por vez, e refaz a conta a cada um. Quem pagou, cancelou, foi suspensa, saiu ou está em piloto não aparece nela.
- **A mesma rota dos avisos** (`/notices/dispatch`), e não uma nova: o agendamento, o segredo, a chave e o limite do dia já existem, e o limite só é um de verdade se os dois envios o contam juntos. A cobrança vai primeiro, até 5 por rodada; a falha de um não para o outro.
- **A cota:** os 40 por dia passam a ser a soma dos avisos e destes. Com os 20 de erro, sobram os mesmos 40 dos 100 do Resend para cadastro e senha.
- **Não repete:** a trava e a chave única no banco, mais a chave de repetição do Resend. Quem pegou e não respondeu em 10 minutos fica como "sem resposta", e não sai de novo.
- **O que leva:** a academia, o mês, o que falta pagar, o vencimento e o link da Assinatura. Nada de aluno. Sem "parar de receber". A equipe desliga por academia.
- Das 9h às 19h30, no horário de São Paulo.

## 4. Decisões a confirmar pelo fundador

Onde o plano deixava dúvida e mexia em dinheiro, vale o mais seguro para o dono da academia.

| | Decisão | Por quê |
|---|---|---|
| F1 | A fatura sai **7 dias antes** de vencer | Dá uma semana para pagar por Pix combinado, e cobre o fim do teste |
| F2 | Quem está em teste recebe a primeira fatura **ainda durante o teste** | Ela vence no dia seguinte ao fim. Se sair depois, já nasce vencendo. **Custo:** o dono pode estranhar; a pergunta 4 ao advogado trata disso |
| F3 | A rotina **não cobra o mês cujo dia já passou** | Quem sai do piloto no dia 28 não paga o mês por três dias, e quem volta da suspensão não paga o mês parado. **Custo:** a equipe precisa olhar o número na Plataforma |
| F4 | A rotina **não gera de novo** o mês com fatura cancelada | Cancelar pode ter sido um acordo |
| F5 | Pagou em parte: **o dinheiro cobre primeiro a mensalidade.** Enquanto não passou dela, a linha sai; passou, fica | O app não devolve dinheiro. Tirar a linha de quem já pagou parte dela deixaria a fatura paga a mais |
| F6 | Cancelar a fatura **tira** a personalização, sem levar para a próxima | Uma cobrança cancelada não pode voltar sozinha |
| F7 | O teste estendido **leva** a personalização para a próxima | Estender adia, não perdoa |
| F8 | A personalização pode entrar numa fatura **já vencida**, se ela for a primeira sem pagamento | É o que o plano diz. A equipe vê a fatura antes de lançar |
| F9 | Um e-mail de fatura nova só nos 3 primeiros dias | Ligar o envio não pode despejar faturas antigas na caixa de ninguém. A atrasada antiga sai, uma vez |

## 5. Limites

- **A carência conta para o e-mail de atraso:** entre o vencimento e o fim dela (5 dias), o dono não recebe nada.
- Se a personalização entra depois do e-mail de fatura nova, não sai outro: o valor certo vai no de 2 dias antes.
- Entre o banco conferir e o Resend receber passam alguns milissegundos. Um pagamento registrado nesse instante ainda pode cruzar com o e-mail.
- Teste estendido depois do aviso de 2 dias: esse aviso não sai outra vez para a mesma fatura.
- Nova tentativa com outro texto (o "vence em 2 dias" que virou "vence amanhã") é recusada pelo Resend por 24 horas e fica como "sem resposta": preferimos faltar a repetir.
- A Plataforma não mostra e-mail por e-mail; a consulta está em `docs/OPERATIONS.md`, seção 5.
- A rotina parada só aparece para quem abre a Plataforma: não há e-mail à equipe.
- O app novo precisa das migrations: sem elas, a rota registra `invoices: database unavailable` a cada 5 minutos, e os avisos seguem.
- Se a 6b já estiver ligada na nuvem, os e-mails começam quando o app for publicado (`docs/CLOUD_RUNBOOK.md`, 6e).

## 6. Testes

- pgTAP `80_platform_invoices.sql` (206), mais as linhas novas em `40`, `41`, `48`, `49`, `57`, `59` e `64`. Sabotagens S1700 a S1754 (grupo `21c-faturas`).
- Conexões de verdade: `supabase/tests/concurrency/platform_invoices.mjs`.
- O arquivo de produção: `scripts/verify-production-sql.mjs`.
- O envio de ponta a ponta, com um Resend de mentira: `scripts/rehearsal/invoice-emails.mjs`.
- Unitários `invoice-email.test.ts` e os novos em `billing-pilot-pages`, `billing-actions`, `billing-events` e `notices-routes`.
- Navegador `platform-invoices.spec.ts`, no computador e no celular (360 px).
