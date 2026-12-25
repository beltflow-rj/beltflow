# Contrato da Sprint 15 (da primeira chamada à primeira cobrança)

> Plano: `docs/sprints/SPRINT_15_PLAN.md`, aprovado pelo fundador em 24/12/2026 ("Aprovo com todas"). **Sem migration:** só telas, leituras pela RLS e as funções que já existem. Três partes, três donos: cada uma só mexe nos seus arquivos.

## Regras comuns
- Nada muda sozinho: nem situação, nem plano, nem mensalidade. O app mostra; a pessoa decide.
- O dia é sempre o da academia (`getAcademySettings(...).timezone`, `todayIn`).
- Leituras sem corte: `fetchAllRows` quando pode passar de uma página. Academia de 300 alunos e um ano de aulas não pode ficar lenta: nada de buscar todas as presenças da história para contar no app.
- Falha numa parte nova não derruba a página (`loadSection`), e a tela diz que não carregou: nunca "nenhum".
- Academia suspensa ou encerrada: lê, sem botões de gravar (`SubmitButton`, `ActionLink` e `WritableOnly` já cuidam) e sem frase que mande usar botão que não está lá.
- Papel decide no servidor. O que o papel não vê não vai no HTML.
- Celular primeiro: 320 px sem rolagem lateral, alvos de 44 px, foco e leitor de tela como no resto do app. Três versões visuais só com os tokens de `globals.css`. Faixa que rola de lado é `relative`.
- Texto em português simples, sem jargão. Nunca o nome do aluno em aviso do navegador, endereço ou registro.

## A. Aulas sem chamada (Frequência e Visão geral)
**Arquivos:** `src/lib/classes/*`, `src/lib/data/attendance.ts`, `src/features/attendance/*`, `src/components/classes/*`, `src/app/app/[academySlug]/attendance/*` e `src/app/app/[academySlug]/page.tsx`.

- **O que é:** horário ativo da grade, de turma não arquivada, num dos 7 dias antes de hoje, em que ninguém abriu a chamada. A regra é a de `mergeDaySlots` (inclusive `createdOn` e a aula extra no mesmo instante): sem aula na data, aparece.
- **A grade vale como estava no fim daquela aula**, e não como está hoje: a aula esquecida continua na lista quando a turma muda de hora. O horário que já saiu se resolve como aula extra, na hora e na duração antigas, porque `open_session` recusa horário inativo. Se a turma muda de hora com a lista aberta, **Abrir chamada** atualiza a tela e pede o segundo toque.
- **Quem mudou de hora teve uma aula só naquele dia** (`classLessons`, em `slots.ts`): ela conta na primeira hora que terminou com ela na grade, e a chamada feita em qualquer uma dessas horas é a dela. "Não houve aula" só fala da hora em que foi dito. O que a grade não diz nunca esconde: a aula aparece com `A turma já tem a chamada das 19:30 deste dia. Se for a mesma aula, toque em Não houve aula.` e o motivo `A aula deste dia foi às 19:30.` já escrito. A chamada feita como **Aula extra** em outra hora daquele dia também avisa. A extra numa hora que saiu da grade antes de começar pode ser o aulão que fez a turma mudar: não prova que é a mesma aula, só avisa, e a aula entra na lista do dia seguinte.
- **A turma cadastrada na noite do treino,** depois de a aula acabar, entra na lista: é o primeiro dia de quase toda academia. Não entra o que foi tirado na mesma noite nem o cadastrado depois da meia-noite.
- **Uma conta só por dia** (`dayLessons`): a lista, os cartões do dia, o destaque da Frequência, o da Visão geral e a Agenda de hoje dizem sempre a mesma coisa. No cartão (`dayScreenSlots`):
  - `É a mesma aula das 19:00, que já tem chamada.` (ou `que foi cancelada`), sem botão e sem contar como outra aula. Vale assim que a hora é corrigida, mesmo com a hora nova ainda por acabar: é logo depois do treino que o mestre corrige;
  - `A turma já tem a chamada das 19:00 deste dia. Se for a mesma aula, não abra outra.`, com o botão: na tela do dia não existe "Não houve aula";
  - `Mudou de hora: era às 17:30.`;
  - `Este horário já saiu da grade. Só abra se houve aula.`, para a esquecida que ninguém mais acharia. Ela abre como extra.
  - Na dúvida, o destaque manda conferir, em vez de abrir, também na aula de agora e na próxima.
  - Antes de a aula acabar, `A turma já tem a chamada das 19:00 deste dia` aparece sempre que a grade mudou hoje; pela aula extra, só se há até 30 minutos entre as duas: a aula dada uma hora antes da grade encosta nela, e o aulão da manhã não avisa na aula da noite.
  - Se a hora nova ainda ia começar quando a turma mudou, `É a mesma aula das 19:00, que já tem chamada.` termina com `Se for outro treino, abra uma aula extra.`, com o link, só para quem ainda pode abrir.
- **Grade que mudou com a tela aberta:** o primeiro toque em **Abrir chamada** atualiza a tela e mostra a resposta com o foco, também na Agenda de hoje e nos dois destaques (`RowResults`).
- **De onde começa:** do dia em que a academia abriu a primeira chamada, isto é, o dia local do `created_at` mais antigo entre as aulas **não canceladas**. Sem nenhuma, a lista é vazia. Pelo dia em que foi aberta, e não pela data da aula: quem registra hoje uma aula da semana passada não traz a semana inteira.
- `listMissedRolls(academyId, today, { role, now?, days? = 7 })` devolve da mais recente para a mais antiga, com `slotAction` decidindo o botão (`open`, ou `expired` para o professor depois de 48 horas). Uma leitura das aulas e uma da grade para os 7 dias, não 7 vezes `listDaySlots`.
- **Frequência**, só na tela de hoje e para quem faz a chamada: seção **Aulas sem chamada** logo depois das aulas de hoje, que é o que o professor procura na hora do treino (o primeiro desenho a punha antes). Texto: `Aulas da grade dos últimos 7 dias em que ninguém abriu a chamada. Elas não contam na frequência nem na graduação. Para fazer agora, copie do controle que vocês usam: quem ficar sem marcação leva falta.` O título traz quantas são. Mais de 6: as demais num `<details>`, que se abre sozinho quando as que estavam à vista já foram resolvidas.
- Cada aula: dia, horário, turma, professor padrão e, conforme o prazo, **Abrir chamada** (o formulário que já existe) e **Não houve aula**.
- **Não houve aula:** dois passos, com o motivo obrigatório (3 a 300, a mesma regra do cancelamento). `skipMissedRollAction(slug, prev, formData)` com `classId`, `scheduleId`, `sessionDate` e `reason`: confere papel, academia, data (de hoje menos 30 a ontem) e motivo; se já existe aula aberta ou fechada para aquele horário e dia, recusa com `Alguém já abriu a chamada desta aula. Recarregue a página para ver.`; senão, `open_session` e `cancel_session`. São duas gravações: se a segunda falhar, a aula fica em "Chamadas em aberto", e a mensagem diz isso e manda cancelar por lá. Já cancelada é sucesso.
- Depois de gravar, a linha sai da lista e o resultado fica na tela com o foco (`RowResults`), dizendo que dá para desfazer em Frequência, naquele dia, com **Reabrir aula**.
- O professor vê a lista e perde os botões depois de 48 horas, com o texto que a tela já usa. O financeiro não vê a seção.
- **Visão geral**, só dono e administrador: no cartão "Agenda de hoje", uma linha com quantas são (`2 aulas de outros dias ficaram sem chamada.`) e o link para a seção (`#aulas-sem-chamada`). O cartão de destaque não muda. Academia só de leitura: a linha não aparece.
- **Destaque da Frequência:** conta as aulas do dia aberto (`1 aula de hoje sem chamada`), e abre a chamada ali mesmo quando há uma acontecendo agora ou só uma que já passou. **Chamada em dia** só com as duas listas lidas e vazias: nos outros dias ele diz que a chamada do dia está fechada, quantas faltam em outros dias, e leva à lista. O financeiro nunca lê "em dia". Fora do prazo do professor: `Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.`
- **Foco:** a resposta de um envio, recusa ou sucesso, nunca tira do campo quem já está escrevendo em outro nem rola a tela dele (`focusReply`, em `form-parts.tsx`, para todos os formulários do app). Ele sai de um efeito, com a mensagem já na tela: pedido antes disso, no Safari se perde. A recusa só leva o foco a um campo se ele tem erro; senão, vai para a mensagem. Nos de dinheiro, os campos param no envio (`FormFields`), para o valor corrigido na espera não voltar ao antigo sem aviso. **Cancelar** e **Voltar** param junto: fechar não desfaz o que já saiu. Com o foco perdido, porque o botão saiu com a linha, a resposta o recebe.
- **Aula extra:** a dica da data diz o prazo do papel: 30 dias para dono e administrador, 48 horas para o professor.
- Os testes que medem a Demo não podem depender de quantos dias o banco tem: confira os specs de Frequência e da Visão geral.

## B. Ainda não vieram (Ações)
**Arquivos:** `src/lib/data/never-came.ts` (novo), `src/components/actions/*`, `src/app/app/[academySlug]/actions/page.tsx`, `src/lib/permissions/roles.ts` e os testes de papéis.

- `can.seeNeverCame`: dono e administrador. Professor e financeiro não recebem nada, nem a contagem.
- **Quem entra:** aluno **ativo**, não arquivado, com matrícula valendo hoje em turma não arquivada, **sem nenhuma presença** em aula não cancelada, e com a primeira **falta** (`absent`, aula não cancelada) há 7 dias ou mais. Falta justificada não conta como falta. Sai na primeira presença.
- `listNeverCame(academyId, today)` devolve nome, turmas de hoje e a data da primeira falta, da mais antiga para a mais nova. A ausência de presença sai do banco (filtro de recurso embutido vazio no PostgREST), sem trazer as presenças de todos.
- **Tela:** pílula **Ainda não vieram** com a contagem (`?show=never`) e a seção depois dos grupos de avisos na vista "Todos", com até 10 e "Ver todos". Não é aviso: não conta em "N avisos", não tem lembrar nem dispensar.
- Texto: `Alunos ativos que já levaram falta e ainda não tiveram nenhuma presença. Quem parou de vez, mude o status na ficha; quem vai voltar fica aqui até o primeiro treino.`
- Cada um: nome com link para a ficha, turmas e `Primeira falta em 16/02/2027, há 9 dias`. Sem telefone e sem mensagem pronta (fora desta sprint).
- Sem avisos e com gente na lista, a tela não pode dizer "Nada pedindo ação agora".

## C. Conferência antes de gerar mensalidades, e os textos sobre afastado
**Arquivos:** `src/lib/finance/*`, `src/lib/data/finance.ts`, `src/components/finance/**`, `src/app/app/[academySlug]/finance/*`, `src/app/app/[academySlug]/students/[studentId]/status-form.tsx` e a página da ficha só no que passar para ele, `src/components/import/student-import-flow.tsx` e `src/lib/import/students.ts` (só os textos), `src/features/finance/actions.ts` (só a geração), `docs/guides/guia-mestre.html` e `docs/guides/guia-financeiro.html` com os PDFs (e a imagem do cartão) e `docs/PILOT_TRAINING.md`.

- `GenerationPreview` ganha `totalCents` (a soma exata do que sai, com desconto e bolsa, pela mesma conta de `private.discount_cents`), `dueDates` (cada vencimento, já com a regra de hoje + 7, e quantas) e `onLeave` (afastados que entram em `toCreate`, por nome). Continua espelho de `generate_invoices`.
- `withoutPlan`: alunos **ativos**, não arquivados, sem nenhuma ligação não anulada que esteja aberta ou termine do mês em diante. Plano que começa depois conta como ter plano. Bolsista tem plano, então não aparece. Experimental, afastado, inativo e cancelado não entram.
- **Tela:** antes de gerar, o total e os vencimentos (até 4 dias diferentes, um por um; mais que isso, "de 05/03 a 28/03"); **Afastados que serão cobrados**, com nome e link para as mensalidades na ficha, e a frase para encerrar o plano se não vão pagar; **Ativos sem plano**, com nome e link, e a frase para ligar um plano, inclusive com bolsa para quem treina de graça. Mais de 10 nomes: os demais num `<details>`.
- **Como parar de cobrar** é uma regra só (`planSteps`, em `src/lib/finance/domain.ts`) para o cartão, a ficha e Mudar status, e o botão citado está na ficha. **Depois de cada passo, a ficha diz só o que resta** do que já tinha dito, e quem segue tudo não volta em "Gerar de novo". O mês a livrar é o primeiro, de hoje em diante, sem mensalidade que valha, também quando ela foi cancelada. O mês do último dia é cobrado inteiro; por isso:
  - plano aberto: **Encerrar plano**, com o último dia até a véspera do mês a livrar;
  - plano que já tem último dia (o cartão não diz que ele está aberto): **Corrigir último dia**, em Planos anteriores, até a mesma véspera;
  - plano que começa no mês a livrar ou depois, sem nenhuma mensalidade que valha: **Anular ligação**, na ficha e no formulário, porque encerrar não tira o primeiro mês;
  - mês passado que ninguém gerou ainda pode sair: a ficha diz isso, em vez de negar a cobrança, e dá mais uma saída, com o mês (com mais de um: `As mensalidades até novembro de 2026 ainda não saíram`);
  - ligação antiga que nunca foi cobrada: **Anular ligação** dela, em Planos anteriores, também quando um mês depois já foi cobrado por outro plano;
  - mês que nenhum botão tira da conta: dito como fato, `Se alguém gerar dezembro de 2026, cancele a mensalidade dele.` Gerada, a ficha manda cancelar, e o cartão mantém o nome em **Falta cancelar a mensalidade** (`toCancel`) até ela ser cancelada ou paga. A dívida de quem ainda treinava continua sendo dívida;
  - na ficha, o mês a livrar é o de hoje ou, se a mensalidade dele já saiu, o seguinte. Quando a de hoje ainda não saiu, ela dá as duas saídas, cada uma com o mês: não pagar nem este, ou pagar só este. A mensalidade que já saiu à frente se cancela antes (com ela, o botão nem aparece), e o mês é um link para ela; a que já foi paga fica, e o plano acaba com ela;
  - numa troca, a conta olha todas as ligações: quem cobra o mês pode ser o plano de antes, inclusive quando o novo é bolsa. Aí são dois passos, na ordem em que os botões aparecem (`planSteps`), e o cartão do Financeiro diz só `siga o aviso da ficha`;
  - anular quem parou de treinar nunca manda ligar de novo: a confirmação diz que ele fica sem plano e, quando voltar, é só ligar um.
- **Ativos sem plano** continua à vista depois de gerar o mês e quando não há nada a gerar, também na forma curta do cartão.
- A confirmação diz quantas e quanto: `Confirma a geração de 104 mensalidades de março de 2027, no total de R$ 15.600,00?` Em "Gerar de novo", o total é o das que saem ali, e a lista diz quem está afastado. O botão de confirmar traz a pergunta para o leitor de tela. Se a conta ou os vencimentos mudaram com a pergunta aberta, nada é gerado, e a tela se atualiza.
- **Mês sem plano nenhum**, como logo depois da importação: a tela diz em que mês os planos começam e leva até ele. Só manda ligar plano quando não há nenhum à frente.
- Só dono e financeiro (quem gera). Se a leitura falhar, vale o texto de hoje: não deu para conferir.
- **Status para Afastado, Inativo ou Cancelado:** ao escolher um deles, o aviso diz como a cobrança está e a saída que vale para o plano daquele aluno, pela regra acima: `O plano não se encerra sozinho e as mensalidades continuam sendo geradas. Se ele não vai pagar, encerre o plano em Mensalidades.` Plano com último dia que ainda cobra também avisa, e diz até quando. A escolha feita antes de o JavaScript chegar (celular lento) avisa do mesmo jeito. Para o professor, que não vê dinheiro: `Se ele tem plano, as mensalidades seguem saindo. Avise o dono ou o financeiro.`
- Na ficha, o afastado com plano aberto ganha o mesmo tipo de aviso que o inativo já tem, para quem vê o financeiro. O plano com último dia que ainda cobra também avisa, para o afastado e para quem saiu, e "Plano atual" diz que ainda sai a última, também para o ativo. Bolsista não lê que paga mensalidade.
- **Textos:** a importação e o guia do mestre dizem que afastado não é cobrado. Só vale para quem já veio assim na planilha, que entra sem plano. Corrigir os dois, o `PILOT_TRAINING.md` e o PDF (`node docs/guides/render.mjs`). O guia do financeiro, que é quem gera, também manda conferir antes, com a imagem do cartão de agora.

## Provas
- Unitários de cada regra, com os negativos (papel, academia suspensa, falha da leitura, fuso), provando que falham sem a regra.
- Um spec do Playwright por parte, com academia própria (`tests/e2e/missed-rolls.spec.ts`, `never-came.spec.ts`, `invoice-review.spec.ts`), no computador e no celular onde a tela muda; datas passadas pelo `psql` dos ajudantes, só nas linhas da academia criada pelo teste.
- C: o total da tela é igual à soma gravada depois de gerar, com desconto em porcentagem, valor fixo e bolsa.
- Outra academia não aparece: cada leitura filtra por `academy_id`, e um spec prova com duas academias.
