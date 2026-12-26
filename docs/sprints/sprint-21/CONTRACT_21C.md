# Sprint 21c (a parte sem a Stripe): faturas sozinhas, personalização e lembretes

Plano: `docs/sprints/SPRINT_21_PLAN.md` (itens 7, 8 e 12; VP1 a VP8). Migrations `20270101003100` (personalização e geração única), `20270101003200` (rotina) e `20270101003300` (e-mails), que só acrescentam. Nada de Stripe, chave nem botão de pagamento: é a outra parte da 21c.

**Nada muda sozinho.** Sem o agendamento (`supabase/production/08_invoices.sql`), as faturas saem pelo botão, como hoje. Sem a chave do Resend, nenhum e-mail sai.

## 1. As faturas do mês

**A regra:** todo dia, às 5h de São Paulo, sai a fatura de quem **vence em 3 a 7 dias**. Na prática, 7 dias antes; os outros dias são a folga para quando a rotina não rodou. Ela olha o mês de hoje e o de daqui a 7 dias.

| Quem | Vence | A fatura sai |
|---|---|---|
| Vencimento no dia 3 | 03/02 | 27/01 |
| Vencimento no dia 28 | 28/02 | 21/02 |
| Vencimento no dia 3, na virada do ano | 03/01 | 27/12 |
| Teste até 14/01 | 15/01 | 08/01 |
| Teste até 31/01 | 01/02 | 25/01, e janeiro não é cobrado |
| Teste até 28/02/2028 | 29/02 | 22/02 |

- **Por que todo dia, e não no dia 1º:** cada academia tem o próprio vencimento, e o teste acaba em qualquer dia. Gerar tudo no dia 1º daria um dia de aviso a uns e quatro semanas a outros.
- **Uma regra só.** Quem paga e quanto continua em `private.platform_invoice_candidates`; a gravação, em `private.create_platform_invoices`, também a do botão. O que a rotina gera sai de `private.platform_invoice_outlook`, de onde leem também o alerta, a prévia da próxima rodada e a tela do vencimento.
- **Não duplica:** uma trava para todas as gerações, a chave única por academia e mês, e a conta refeita depois da trava.
- **Falhou?** O que a rodada gerou é desfeito, e fica gravado o código do erro. A Plataforma mostra. A próxima tenta de novo.
- **Quem gerou é "Sistema"**, com o motivo "Geração automática". Nenhuma pessoa é citada.
- **A Plataforma mostra** a última rodada, quantas saíram, se falhou, se parou (mais de 26 horas) e se há agendamento. Do `pg_cron`, só sai o sim ou não.
- **Rotina parada ou com falha avisa a equipe por e-mail.** Quem confere é o disparo dos avisos, a cada 5 minutos, com o aviso da 21a, que não repete (até 2 por dia). Desligada de propósito, ela avisa por 3 dias e se cala.

**O que a rotina não gera, e a equipe decide:**

| Caso | Onde aparece |
|---|---|
| O vencimento já passou, ou está a menos de 3 dias | No alerta "N faturas não saíram", com a academia, o mês, o motivo e o caminho para gerar. Vale para o mês anterior, este e o próximo |
| Há fatura cancelada naquele mês | Na prévia da próxima rodada. Quem cancelou já decidiu, e o alerta não insiste |

- **Os 3 dias contam da próxima rodada, e não de agora.** Depois das 5h, a de hoje já passou: quem vence em 3 dias não sai mais, porque amanhã faltarão 2. O alerta, a prévia, a tela do vencimento e a gravação usam o mesmo dia (`private.platform_next_run_day`). O piloto encerrado ou a academia reativada a 3 dias do vencimento aparecem no alerta na hora.
- **O teste que acaba** sai sempre com 7 dias: o de 14 dias tem folga de sobra. O teste criado ou estendido com menos de 3 dias pela frente cai no alerta.
- **Antes de ligar:** `select * from public.platform_next_invoice_run();` mostra o que a próxima rodada faria, com a mesma regra. Toda academia aparece, com o motivo: também a que está em teste, em piloto, suspensa, encerrada ou sem assinatura.
- **Mudar o dia do vencimento:** a folha mostra a próxima fatura do dia escolhido e se algum mês ficaria sem. Nesse caso, vem marcada para gerar já a fatura daquele mês com o dia antigo, que vale pela data de hoje, porque ela sai na hora. Desmarcada, o mês vai para o alerta.

**Encerrar:**

| Quando | As faturas sem pagamento | As pagas em parte |
|---|---|---|
| Com o teste valendo, até o último dia, também se estiver suspensa | São canceladas na mesma transação, com o motivo "Desistiu durante o teste" e a personalização junto | Ficam, e a tela avisa para combinar com o dono |
| Depois do teste | Ficam, e a tela diz quantas e quanto. A equipe pode marcar para cancelar | Ficam |

**Pagou durante o teste e desistiu:** o app não devolve dinheiro. A confirmação diz quanto entrou e manda combinar a devolução com o dono, e o valor fica no registro da assinatura ("Pagou durante o teste e desistiu").

**Voltar ao piloto com o teste valendo** também cancela as sem pagamento. Com pagamento, ou depois do teste, continua recusado.

## 2. Os R$ 100 da personalização

- **Onde mora o valor:** `private.platform_customization_cents()`. Nem a tela nem a ação mandam valor.
- **Quando se lança:** no plano Belt Start, em teste ou pagando. No piloto, na suspensa, na encerrada e nos outros planos o banco recusa, e a tela nem oferece.
- **Onde entra:** na fatura mais antiga em aberto, sem pagamento nenhum e **não vencida**. Sem ela, espera a próxima (VP8), e o dono já lê isso na Assinatura.
- **Fatura já enviada por e-mail:** a folha avisa a equipe, porque o dono viu o valor de antes. O e-mail de 2 dias antes leva o novo; se ele também já saiu, a equipe é quem avisa.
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
| Atrasada | Passou do vencimento **e da carência**: o mesmo dia em que o app passa a dizer "Atrasada". **Um por academia,** com os meses e o total |

- **Cada fatura entra uma vez em cada um, por dono.** A que atrasar depois gera outro e-mail, com tudo o que está atrasado. O registro fica enquanto a academia existir.
- **O Resend recusou por enquanto (429 ou 5xx):** nova tentativa em 5, 15 e 45 minutos, 2h15 e depois de 6 em 6 horas, por até 24 horas, e só enquanto o e-mail ainda cabe.
- **O Resend recusou a chave ou o domínio (401 ou 403):** para na rodada e devolve, sem gastar tentativa nem o limite do dia. Só o log diz: o aviso à equipe usa a mesma chave e o mesmo remetente. As duas regras valem também para os avisos dos alunos.
- **Conferido na hora de mandar:** o banco entrega um e-mail por vez, e refaz a conta a cada um. Quem pagou, cancelou, foi suspensa, saiu ou está em piloto não aparece nela.
- **A mesma rota dos avisos** (`/notices/dispatch`), e não uma nova: o agendamento, o segredo, a chave e o limite do dia já existem, e o limite só é um de verdade se os dois envios o contam juntos. A cobrança vai primeiro, até 5 por rodada; a falha de um não para o outro.
- **A cota:** os 40 por dia passam a ser a soma dos avisos e destes. Com os 20 de erro, sobram os mesmos 40 dos 100 do Resend para cadastro e senha.
- **Não repete:** a trava e a chave única no banco, mais a chave de repetição do Resend. Quem pegou e não respondeu em 10 minutos fica como "sem resposta", e não sai de novo.
- **O que leva:** a academia, o mês, as linhas da fatura, o que falta pagar, o vencimento e o link da Assinatura. Em teste e sem pagamento, também: "O seu teste vai até DD/MM. Se não quiser continuar, avise até lá, e nada é cobrado." É a primeira linha da tabela de encerrar que cumpre isso. Nada de aluno. Sem "parar de receber". A equipe desliga por academia.
- Das 9h às 19h30, no horário de São Paulo.

## 4. Decisões a confirmar pelo fundador

Onde o plano deixava dúvida e mexia em dinheiro, vale o mais seguro para o dono da academia.

| | Decisão | Por quê |
|---|---|---|
| F1 | A fatura sai **7 dias antes** de vencer | Dá uma semana para pagar por Pix combinado, e cobre o fim do teste |
| F2 | Quem está em teste recebe a primeira fatura **ainda durante o teste** | Ela vence no dia seguinte ao fim. Se sair depois, já nasce vencendo. **Custo:** o dono pode estranhar; a pergunta 4 ao advogado trata disso |
| F3 | A rotina **não cobra o mês cujo dia já passou nem o que vence em menos de 3 dias** | Quem sai do piloto no dia 28 não paga o mês por três dias, e quem volta da suspensão não paga o mês parado. Ninguém recebe uma cobrança para amanhã. **Custo:** a equipe precisa olhar o alerta |
| F4 | A rotina **não gera de novo** o mês com fatura cancelada | Cancelar pode ter sido um acordo |
| F5 | Pagou em parte: **o dinheiro cobre primeiro a mensalidade.** Enquanto não passou dela, a linha sai; passou, fica | O app não devolve dinheiro. Tirar a linha de quem já pagou parte dela deixaria a fatura paga a mais |
| F6 | Cancelar a fatura **tira** a personalização, sem levar para a próxima | Uma cobrança cancelada não pode voltar sozinha |
| F7 | O teste estendido **leva** a personalização para a próxima | Estender adia, não perdoa |
| F8 | A personalização **não entra numa fatura já vencida**: vai para a próxima | O dono não vê uma dívida vencida crescer |
| F9 | Um e-mail de fatura nova só nos 3 primeiros dias | Ligar o envio não pode despejar faturas antigas na caixa de ninguém. As atrasadas antigas saem num só |
| F10 | Quem encerra **suspenso, mas ainda dentro do teste**, também não paga | O teste é o mesmo |
| F11 | Mudar o vencimento já vem marcado para gerar o mês que ficaria sem, com o dia antigo | O mês já era devido, na mesma data. Desmarcar deixa de cobrar sozinho, e o alerta lembra |
| F12 | Voltar ao piloto com o teste valendo cancela a fatura sem pagamento | A rotina gera a primeira antes de o teste acabar, e isso não pode impedir o piloto |

## 5. Limites

- **A carência conta para o e-mail de atraso:** entre o vencimento e o fim dela (5 dias), o dono não recebe nada.
- Entre o banco conferir e o Resend receber passam alguns milissegundos. Um pagamento registrado nesse instante ainda pode cruzar com o e-mail.
- Teste estendido depois do aviso de 2 dias: esse aviso não sai outra vez para a mesma fatura.
- Nova tentativa com outro texto (o "vence em 2 dias" que virou "vence amanhã") é recusada pelo Resend por 24 horas e fica como "sem resposta": preferimos faltar a repetir.
- A Plataforma não mostra e-mail por e-mail; a consulta está em `docs/OPERATIONS.md`, seção 5.
- O aviso de rotina parada depende do disparo dos avisos (6b) e das chaves da 21a. Sem eles, só a Plataforma diz. Em 1 de cada 10 vezes ele pode dividir a vaga do dia com outro erro e não sair naquela metade.
- O mês sem fatura aparece no alerta até o fim do mês seguinte, que é até onde o botão gera.
- A tela de encerrar mostra o que estava em aberto quando abriu. Se algo mudou no meio, vale o que o banco encontrou, e a mensagem do fim diz.
- Os avisos no celular recusados com 401 ou 403 continuam como falha: ali a recusa costuma ser daquele aparelho.
- O app novo precisa das migrations: sem elas, a rota registra `invoices: database unavailable` a cada 5 minutos, e os avisos seguem.
- Se a 6b já estiver ligada na nuvem, os e-mails começam quando o app for publicado (`docs/CLOUD_RUNBOOK.md`, 6e).

## 6. Testes

- pgTAP `80_platform_invoices.sql` (275), mais as linhas novas em `40`, `41`, `48`, `49`, `57`, `59`, `64` e `77`. Sabotagens S1700 a S1784 (grupo `21c-faturas`).
- Conexões de verdade: `supabase/tests/concurrency/platform_invoices.mjs`.
- O arquivo de produção: `scripts/verify-production-sql.mjs`.
- O envio de ponta a ponta, com um Resend de mentira: `scripts/rehearsal/invoice-emails.mjs`.
- Unitários `invoice-email.test.ts` e os novos em `billing-pilot-pages`, `billing-actions`, `billing-events` e `notices-routes`.
- Navegador `platform-invoices.spec.ts`, no computador e no celular (360 px).

## 7. O agendamento lido do banco (26/12/2026)
`private.invoice_job_scheduled()` usa `query_to_xml`, porque o `db lint` do CI recusa a tabela `cron.job`, que só existe na nuvem, e um `execute` passaria por gravação no controle do catálogo. Provado no banco local com uma `cron.job` de mentira, dentro de uma transação desfeita: sem agendamento, ligado, parado e sem `pg_cron`.
