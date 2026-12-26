# Sprint 19c — contrato: professor que dá baixa em pagamentos

> Migration `20270101002600_payment_recorders.sql`. Não apaga nada, e a versão antiga do app continua funcionando.
> Todas as funções são só para quem entrou. Além das chaves abaixo, todas podem devolver `not_authenticated` e `forbidden`.

## A marca
`payments.record`, em `academy_memberships.permissions`, ao lado de `graduation.approve`. Uma não mexe na outra. No app: `PAYMENTS_RECORD` e `canRecordPayments(role, permissions)` (`src/lib/permissions/roles.ts`). **Nunca decida só pelo papel.**

| Função | Quem | O que faz | Erros |
|---|---|---|---|
| `set_payment_recorder(p_membership_id, p_allowed)` | dono (`can.grantPaymentRecording`) | Liga ou desliga. Repetir não é erro | `not_found`, `recorder_must_be_instructor`, `academy_suspended` |

Mudar de papel ou sair da equipe desliga, e a marca não volta sozinha. No Histórico: "deu a marca Registra pagamentos" e "tirou a marca Registra pagamentos".

## As funções de quem recebe
Dono, financeiro e professor com a marca. O administrador não, como já era.

| Função | Devolve | Erros |
|---|---|---|
| `start_invoice_search(p_academy_id, p_search = null, p_student_id = null)` | a senha da busca (uuid), e mais nada. É aqui que a busca conta no limite | `rate_limited`, `academy_suspended` |
| `find_open_invoices(p_ticket, p_academy_id, p_search = null, p_student_id = null)`, com a mesma busca da senha | uma lista em jsonb, com um objeto por mensalidade: `student_id`, `student_name`, `registration_number`, `guardian_name` (só quando foi por ele que a busca achou), `invoice_id`, `competence`, `balance_cents` (o que falta), `due_on`, `status` (`open` ou `partial`), `overdue` | `invoice_search_expired` (sem senha, de outra busca, de outra pessoa ou de mais de 2 minutos), `invoice_search_short`, `invoice_search_broad`, `not_found` (aluno), `academy_suspended` |
| `record_payment(...)`, a de sempre | o id do pagamento | as de sempre e, só para o professor, `payment_date_window` e `payment_own_student` |
| `my_received_payments(p_academy_id, p_on)` | só o que a própria pessoa registrou: `payment_id`, `student_name`, `competence`, `amount_cents`, `method`, `recorded_at`, `reversed`, `received_total_cents`, `reversed_total_cents` | `invalid_period` (de hoje a 7 dias atrás) |
| `my_payment_balance(p_payment_id)` | quanto falta agora da mensalidade do pagamento que ele registrou há até uma hora | `not_found` (também o de outra pessoa) |
| `my_payment_receipt(p_payment_id)` | `academy_name`, `student_name`, `competence`, `amount_cents`, `paid_on`, `method` | `not_found` (também o de outra pessoa), `payment_reversed` |

## Para o Financeiro e para a própria ficha
- **`payment_people(p_academy_id)`:** dono, administrador e financeiro. A equipe de agora e a de antes: `user_id`, `full_name`, `role`, `removed` e `email`, que só vem quando outra pessoa da equipe tem o mesmo nome. É por ela que o Caixa, a planilha, a ficha e o recibo dizem quem registrou.
- **`own_record_email`:** o professor não troca o e-mail de uma ficha que hoje é dele ou de filho dele, por caminho nenhum. É por esse e-mail que o banco sabe que ele não pode dar baixa, aprovar a faixa nem emitir o certificado. O e-mail da conta também não muda enquanto uma ficha só for reconhecida por ele. O dono e o administrador trocam o da ficha.
- **Histórico:** a troca do próprio nome (de, para) e quem chegou a 120 buscas na hora, sem o que foi procurado.

## Regras para a tela
- **A busca são duas requisições, sempre.** Pela API, dá para fazer uma requisição falhar depois de a função responder (conversão no select, filtro com erro), e o que ela contou some. Contar antes, em outra requisição, é o que faz o limite valer. **Nunca junte as duas,** e toda função nova que conta uso para proteger dado segue este modelo.
- **Buscar só ao apertar o botão ou Enter,** nunca a cada letra: o professor tem 120 buscas por hora, e toda busca conta, ache ou não. Depois de registrar, atualize a linha na tela, sem buscar de novo.
- **A busca** usa a matrícula exata ou o **começo** das palavras do nome do aluno ou do responsável, com 3 letras ou mais, sem acento. "ana" não acha "Mariana".
- **Mais de 10 alunos com o nome,** devendo ou não: nada volta, só `invoice_search_broad`. A mensagem já pede o sobrenome.
- **Busca vazia de resultado:** "Nenhuma mensalidade em aberto para esse nome". Ela não diz se o aluno existe ou se está em dia.
- Vêm até 12 mensalidades por aluno, das mais antigas.
- **Data:** para o professor, ofereça só "Hoje" e "Ontem". O dia é o da academia. A tela manda o dia que ela chama de hoje, e a ação recusa se ele já virou. Só o envio repetido, que ficou sem resposta, vale com a data de antes.
- **Quanto falta, depois de registrar,** vem de `my_payment_balance`, e não da conta da tela.
- Mande sempre o `p_request_id`: o reenvio devolve o mesmo pagamento, mas só se foi ele que registrou.
- **Recebi hoje** é pela data do pagamento, como no Caixa: o registrado hoje com data de ontem está no dia de ontem. Sem linhas, os totais são zero. O estornado fica à parte, fora do total.
- **Errou?** O professor não estorna: "Peça ao dono ou ao financeiro para estornar".
- **Marca desligada no meio:** a chamada seguinte devolve `forbidden`, também a que estava na fila da mensalidade. Mostre "O dono tirou esta permissão" e volte ao início.
- **Academia suspensa:** não busca nem registra; ainda vê o que recebeu e dá o recibo.
- **HTML e API:** sem a marca, a página de receber é 404, e nenhum valor vai para o navegador. O pagamento em lote continua só com `can.manageFinance`.
- **Ações do servidor:** `recordPaymentAction` usa `can.manageFinance` e lê a mensalidade pela RLS, que o professor não tem. A tela dele precisa de uma ação própria, com `canRecordPayments` e só as funções daqui.
- **Caixa do dono:** quem recebeu sai de `payments.recorded_by`, com o nome e o papel de `payment_people`.

## O que não muda
Nenhuma regra de leitura direta das tabelas. Com ou sem a marca, o professor não lê `payments`, `invoices`, `membership_plans` nem `student_subscriptions`, não estorna, não cancela, não gera, não vê o resumo nem recebe o aviso de mensalidade vencida. A exportação, a exclusão da academia e do aluno e a consulta do titular não mudam. A única tabela nova, `private.invoice_search_tickets`, guarda a conta e um resumo sem nome, por minutos.
