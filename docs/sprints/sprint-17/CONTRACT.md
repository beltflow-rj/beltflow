# Contrato da Sprint 17 (da matrícula ao pagamento)

> Contrato de 25/12/2026. Plano: `docs/sprints/SPRINT_17_PLAN.md`, aprovado no mesmo dia com as cinco recomendações. Conferido no código da `feature/sprint-16-integration` (`f56cfe0`); a construção parte da Sprint 16. **Sem migration e sem dependência nova.** Dois donos ao mesmo tempo (D-S17-1): **A**, a 17a e a ficha; **B**, a lista de experimentais e, depois, a 17b.

## O que o banco não deixa
- **São gravações em sequência,** e não uma só: o que entrou fica, e a ficha diz o que falta.
- **Aluno não tem número de envio,** como o pagamento tem: dois aparelhos no mesmo segundo criam duas fichas, como hoje.
- **"Novas matrículas"** conta a criança no dia em que ficou Ativa, e não na data de matrícula. Em Virou aluno, conta certo.

## Regras comuns
As dos contratos das Sprints 15 e 16. E mais:
- O que vem da tela é validado, e conferido na academia do endereço, **antes da primeira gravação**. De outra academia: `Registro não encontrado.` Campo que o papel não vê, mandado à força: `Você não tem permissão para esta ação.`
- O foco que uma resposta leva vai sempre por `focusReply` (`form-parts.tsx`).
- Arquivo fora das duas listas: fale com quem coordena. O que as telas ou os testes do outro usam de um arquivo seu não muda, e prop nova é opcional: `finance-payment-retry.test.ts`, de B, confere o texto do formulário de plano, de A.

## A. Aluno novo num formulário só, e a ficha
**Arquivos,** em `src/`: `components/students/*`, `components/leads/choice-pills.tsx` e `types.ts`, `components/finance/student/*` (`plan-fields.tsx` é novo), `features/students/*` (`enroll-new-student.ts` é novo), `features/leads/actions.ts`, `lib/students/*`, `lib/validations/students.ts`, `lib/data/students.ts`, `classes.ts` e `leads.ts`; as páginas de Novo aluno, da ficha e de Virou aluno. Testes: `students-*`, `student-*`, `leads-*`, `finance-student-view` e `finance-void-ui`; no navegador, `new-student` (novo), `students`, `records`, `leads`, `phone-feedback` e `responsive`.

**1. O formulário.** O título da página é `Novo aluno`, como o botão que leva a ela. Cada bloco abre sozinho quando serve: Responsável, Turma e Plano, nesta ordem, entre a faixa e a ciência.
- **Situação** (D-S17-2), depois das datas, no lugar de `Status inicial` e sem nada marcado: `O aluno já se matriculou?`, com `Já se matriculou` (`Entra como Ativo.`) e `Veio experimentar` (`Entra como Experimental, sem mensalidade.`). Sem escolher: `Escolha se o aluno já se matriculou ou veio experimentar.`
- **Responsável,** só para menor: `Responsável novo`, já escolhido, ou `Já cadastrado`, se houver, com a lista da ficha (`listGuardians` para em 500: passa a ler todos). Parentesco e marca de responsável legal vêm vazios, como na ficha. Em `Veio experimentar`: `Opcional agora. Em branco, cadastre quando ele se matricular.` Com algum campo preenchido, valem as exigências da ficha.
- **Turma:** uma caixa por turma ativa, com o aviso de idade que já existe. `Marque uma ou mais.` Sem nenhuma: `A academia ainda não tem turma. Depois de criar, matricule na ficha.`
- **A partir de,** uma data para todas as turmas marcadas, só para dono e administrador. São o campo, os limites e as mensagens da ficha (`EnrollStartField`, `enrollmentStartRange`), com a data de matrícula digitada (em branco, hoje), e começa em hoje. É aqui ou nunca: depois de matriculado, o banco recusa data anterior. Professor lê `Vale a partir de hoje.`
- **Plano,** só em `Já se matriculou`: os campos da ficha, num componente só (`PlanFields`), sem as observações, e parados durante o envio (`FormFields`, com o que `useAttemptAction` devolve), com o Cancelar junto, se houver. Começa em `Sem plano agora`, e o resto abre com o plano escolhido. `Opcional agora. A mensalidade sai em Financeiro, em Gerar mensalidades.` Sem nenhum: `A academia ainda não tem plano. Depois de cadastrar, ligue na ficha.`
- **Criança matriculada** sem responsável legal: `Criança só entra como matriculada com o responsável legal. Preencha e marque a caixa, ou escolha “Veio experimentar”.`
- Bloco fechado não manda nada, e reabre com o que foi digitado. Saem das duas telas as frases que mandam pôr turma e responsável depois: só a foto continua na ficha. "Editar dados" não muda.

**2. O que cada papel vê**
- **Dono:** tudo. **Administrador:** sem Plano. **Professor:** sem Responsável nem Plano. **Financeiro:** a página não existe.
- A ação recusa plano em `Veio experimentar` (`Quem veio experimentar não entra com plano.`) e, do professor, criança em `Já se matriculou`.
- Professor, com menor: `Menor de 18 anos. Quem cadastra o responsável é o dono ou um administrador.` Se marcar `Já se matriculou`: `Criança só fica Ativa com o responsável legal, e quem cadastra é o dono ou um administrador. Escolha “Veio experimentar”: a ficha diz quem completa.`

**3. A ordem das gravações,** numa função só para as duas telas (`enrollNewStudent`)
1. **O aluno** (`create_student`): adulto matriculado nasce Ativo; os outros, Experimental, porque o banco não aceita criança Ativa sem responsável legal. Falhou: nada foi gravado, e o formulário volta como estava.
2. **O responsável** (`create_and_link_guardian` ou `link_guardian`). Falhou: pula a 3 e segue.
3. **Ativo,** só criança matriculada (`change_student_status`, motivo `Cadastro`). Falhou: continua Experimental, e segue.
4. **As turmas,** uma por vez, com a data escolhida (`enroll_student`). Falhou uma: segue para a próxima.
5. **O plano** (`subscribe_student`), por último: quem fica sem plano aparece em Gerar mensalidades; sem turma, em lista nenhuma.

Turma ou plano arquivado com a tela aberta não barra o cadastro: só aquela parte falha. Gravado o aluno, a resposta é sempre a ficha, nunca a tela de erro.

**4. Avisar antes, e tentar de novo sem criar outro**
- **Aviso de repetido** (R9, `repeatedRecordWarning`), antes da primeira gravação: nada entra sem `Já conferi, pode cadastrar`. O mesmo nascimento com o mesmo responsável (o escolhido na lista, ou o mesmo e-mail ou telefone) avisa com qualquer nome, porque pode ser o nome corrigido: `Já existe Theo Alves, com o mesmo nascimento e a mesma pessoa como responsável. Se forem gêmeos, confirme.` Só na própria academia, nas duas telas. Vale também para `Responsável novo` com um e-mail que a academia já tem, como em Virou aluno. O caso provável é o pai digitado com o e-mail da mãe: o banco ligaria a criança à ficha dela, o nome dele sumiria, e o único responsável legal de menor ativo não sai depois.
- **Reenvio** (`findOwnRecentStudent`), conferido antes do aviso: a mesma pessoa da equipe criou, há menos de 30 minutos, uma ficha não arquivada com os mesmos nome, nascimento, e-mail, telefone, data de matrícula e faixa, e não a confirmou em `Já conferi`. A ação não cria outra: grava só o que está **vazio** nela (responsável, Ativo, as turmas pedidas, plano) e a abre. Aí, só passa pelo aviso o responsável que ainda vai ser gravado: `O aluno já está cadastrado. Falta o responsável: confira abaixo.` Os dados do aluno ficam parados até sair da tela, para um nome corrigido ali não criar outro. Responsável ou plano (também o desconto, o vencimento e o início) diferente do gravado não entra, e o cartão da ficha diz (parte 5).
- **Um envio por vez:** do toque à resposta, os campos e o botão ficam parados. Sem resposta (`unanswered`), só o botão volta, e manda o **mesmo** envio, guardado só na memória da tela. Com os campos soltos, um nome corrigido criaria outro aluno, e um desconto trocado se perderia sem aviso. `Não recebemos a resposta do servidor. Confira a conexão e toque em Cadastrar aluno de novo: se ele já entrou, abrimos a ficha, sem criar outra. O que precisar mudar, mude na ficha.` Se dois envios se cruzarem, o banco recusa a parte repetida (`already_linked`, `status_unchanged`, `already_enrolled`, `subscription_overlap`).
- **Falha ao gravar o aluno sem uma chave nossa** (tempo esgotado, rede) também é ficar sem resposta: ele pode ter entrado. Com a chave, nada foi gravado, e os campos se soltam.
- **Sem JavaScript,** o formulário não envia, como hoje. O toque dado antes de ele chegar sai depois, talvez sem os blocos: a ação decide pela idade, pela situação e pelo papel. Com recusa ou sem resposta, o que foi digitado volta para a tela.
- **Sair com algo digitado** pergunta antes, pela aba e pelos links do app: `O cadastro ainda não terminou. Sair e perder o que foi digitado?` (`useLeaveQuestion`, o mesmo das fotos em lote). Intocado, depois de cadastrado ou na academia suspensa, não. O Voltar do navegador dentro do app não passa por aqui.

**5. O que a ficha mostra**
- **Aluno cadastrado,** no alto, só no dia do cadastro, com o foco quando a página abre. O endereço leva, e guarda, só valores fechados do que foi pedido: `?cadastro=matricula` (ou `experimental`), `&turmas=2`, `&responsavel=1`, `&plano=1`. No reenvio, `mantido` no lugar de `1` diz que a ficha já tinha outro, e que ele ficou. O resto vem do banco, e a lista encolhe enquanto a pessoa resolve.
  - **Entrou:** `Status: Ativo`, `Responsável: Ana Lima, mãe, responsável legal`, `Turma: Infantil, desde 16/02/2027` e `Plano: Mensal, R$ 135,00, vence no dia 10` (com bolsa, `não sai mensalidade`).
  - **Pedido que não entrou,** nas duas situações: `O responsável não entrou: cadastre em Responsáveis.` (para quem se matriculou, mais `Sem ele, o aluno continua Experimental.`), `1 turma marcada não entrou. Ela pode ter sido arquivada ou retirada.` e `O plano escolhido não entrou: ligue em Mensalidades.` No reenvio que pediu outro: `O responsável da ficha não mudou: confira em Responsáveis.` e, só para quem vê plano, `O plano da ficha não mudou: confira em Mensalidades.` Estas duas ficam até a pessoa sair do endereço do cadastro, mesmo depois de ela mudar a ficha. Com alguma linha aqui, o cartão sai no tom de aviso, e não no verde.
  - **O que entrou e alguém tirou** (turma removida, plano anulado) não vai em "Não entrou": o que ainda faltar vai em "Falta".
  - **Falta,** só para quem se matriculou, ou já está Ativo, e sem repetir o de cima: `Responsável legal. Sem ele, o aluno continua Experimental.` (menor sem ele) ou `Status: mude para Ativo.` (já com ele), `Turma. Sem ela, ele não aparece na chamada.` e `Plano. Sem ele, a mensalidade não sai.` Nada: `Não falta nada.`
  - Dono, com plano que cobra: `A mensalidade de fevereiro de 2027 sai em Gerar mensalidades.`, o primeiro mês que ainda sai (`nextDueMonth`).
  - `Cadastrar outro aluno`, um botão discreto, para a mãe com dois filhos.
- **Experimental,** no alto da ficha não arquivada, criança ou adulto, também depois de vincular o responsável. Não aparece junto com o cartão de quem se matriculou. O aviso de Responsáveis continua como é.
  - O fato: `Está como Experimental.` Para quem vê dinheiro, se ainda sai mensalidade (`nextDueMonth`), `Está como Experimental, mas tem plano: a mensalidade sai.`; com bolsa, `Está como Experimental, com bolsa: não sai mensalidade.` (desconto que zera: `com desconto total`).
  - Os passos, numa lista com o título `Já se matriculou? Falta:`: só os que faltam, pela tabela. Quem só avisa alguém lê a frase depois de `Já se matriculou?`. Quem está sem plano é a mesma regra de "Ativos sem plano".
- **Ativo, mas falta** (`activeSummary`), no alto da ficha não arquivada do Ativo sem turma ou sem plano, em qualquer dia, até alguém resolver. Nunca junto do cartão do cadastro. `Está como Ativo, mas falta:` e só o que falta, com as frases de "Falta". Bolsa conta como plano; turma arquivada não conta como turma, porque não tem chamada.
  - **Dono:** as duas linhas, com o link. **Administrador:** a do plano, sem link, termina em `É com o dono ou o financeiro.` **Financeiro:** a da turma, sem link, termina em `Avise o dono, um administrador ou o professor.` **Professor:** só a da turma. Só sem plano, ele não vê o cartão, e nada diz que há mais alguma coisa.
- **Nos três cartões,** cada linha tem o link do lugar de resolver. O que não carregou nunca vira "falta": `Não deu para conferir o plano agora. Recarregue a página.` (ou `as turmas`). No lugar do plano, administrador e professor leem `Mensalidade: é com o dono ou o financeiro.`: o administrador, quando falta; o professor, sempre, para a tela não revelar se há plano. Academia suspensa: só os fatos (`WritableOnly`).

| Papel | Passos do cartão Experimental |
|---|---|
| Dono | `Vincule o responsável legal`, `Mude o status para Ativo`, `Matricule em uma turma`, `Ligue um plano` |
| Administrador | os três primeiros |
| Professor | `Mude o status para Ativo`, `Matricule em uma turma`; com menor sem responsável legal, só `Avise o dono ou um administrador, que vincula o responsável legal.` e, sem turma, `A turma você escolhe em Turmas.` |
| Financeiro | `Avise o dono ou um administrador, que muda o status.` Sem plano: `O plano você liga em Mensalidades.` |

**6. Virou aluno**
- Ganha a mesma pergunta, Turma e Plano, com os mesmos papéis. Aluno, responsável, Ativo e o fim do interessado continuam numa gravação só (`convert_lead_to_student`); turmas e plano vêm depois.
- **Interessado de criança:** o banco exige o responsável, também em `Veio experimentar`. O bloco vem preenchido e com a marca, como hoje, sem `Já cadastrado`.
- **Interessado adulto com nascimento de menor:** abre o bloco de Novo aluno, converte como Experimental e segue as partes 2 a 5.
- **Turma pedida no site:** o bloco Turma mostra `Pediu: Infantil`, sem marcar. Arquivada, não mostra.
- **Uma vez só:** o banco recusa a segunda. O reenvio continua no aluno ligado ao interessado, pela regra de A4; com outros dados, `Este interessado já virou aluno.`

**7. Tirar da turma** (na ficha e na página da turma). A confirmação diz, de quem leva falta (Ativo ou Experimental): `Ana sai da turma depois de hoje e ainda aparece na chamada de hoje. Se a chamada fechar assim, conta falta: antes de fechar, marque Justificada.`

**8. Os toques.** Um por campo, botão, caixa ou link; dois por lista de escolha; rolar e digitar não contam. O mesmo ajudante conta os dois caminhos: criança, mãe com telefone e e-mail, uma turma e plano com 10%. Pela leitura do código, **26 hoje e 18 depois**. O primeiro commit mede o de hoje e guarda o número no teste, que falha se o novo não for menor.

**Provas**
- **Na ação:** cada recusa por papel e cada id de outra academia, sem gravar nada. Cada parte falhando, uma por vez, nas duas situações. Responsável com o e-mail de outra família, e pai com o da mãe. Reenvio igual, com telefone mudado, depois de 30 minutos, de outra pessoa e já confirmado (`students-records.test.ts` espera hoje o aviso no igual: muda com a regra).
- **No navegador, no computador e no celular:** a criança num envio só, conferida no banco, na chamada e em Gerar mensalidades, com desconto e com bolsa. Turma com data anterior, e turma arquivada com a tela aberta. Toque duplo, e resposta perdida seguida de tentar trocar nome e desconto: um aluno só. Mãe do irmão: uma ficha só. Administrador, professor e Virou aluno.
- **Na ficha:** cada linha por papel. Experimental com plano, com bolsa, com desconto que zera e com plano encerrado. No HTML do professor, nem dinheiro nem se há plano.

## B. Experimentais sem plano, e vários pagamentos de uma vez
**Arquivos,** em `src/`: as páginas do Financeiro (`finance/payments` é nova), `app/app/[academySlug]/layout.tsx` (só a regra de página não encontrada), `components/finance/invoices/*`, `payments/*` (nova) e `use-request-id.ts`, `features/finance/*` (`batch-payments.ts` é novo), `lib/finance/*` (`batch-draft.ts` também), `components/app/sign-out-form.tsx` (só o que o "Sair" apaga), `lib/validations/finance.ts` e `lib/data/finance.ts`. Testes: os `finance-*` que não são de A; no navegador, `invoice-review`, `finance`, `finance-mobile` e `batch-payments` (novo).

**1. Experimentais sem plano,** em Gerar mensalidades. É o primeiro commit de B e entra com a 17a, mesmo se a 17b sair.
- **Quem entra** (D-S17-3): todo Experimental não arquivado, sem plano pela regra de "Ativos sem plano". Sai quem ganha plano, vira Ativo ou deixa a academia.
- **De onde vem:** `listActiveWithoutPlan` vira `listWithoutPlan`, uma leitura para os dois grupos, só de `students` e `student_subscriptions`. Presença e observação o financeiro não lê: a lista viria errada.
- **Dias:** da data de matrícula até hoje, no dia da academia: `entrou hoje`, `entrou há 1 dia`, `entrou há 14 dias`. Quem entrou há mais tempo vem primeiro.
- **Texto:** `Experimentais sem plano (3)`, `Quem veio experimentar não paga mensalidade.` Dono: `Se algum já se matriculou, abra a ficha, mude o status para Ativo e ligue um plano.` Financeiro: `Se algum já se matriculou, avise o dono ou um administrador, que muda o status. O plano você liga na ficha.` O link abre a ficha no alto, no aviso.
- Fica abaixo de "Ativos sem plano", também depois de gerar e na forma curta do cartão, e não muda a conta do mês. Falha na leitura: `Não foi possível conferir agora quem está sem plano. Recarregue a página em instantes.`

**2. Registrar vários pagamentos:** botão no Financeiro, só para dono e financeiro; para os outros, página não encontrada antes do streaming. No alto: `Marque quem pagou neste dia. O valor é o que falta de cada mensalidade; quem pagou outro valor, registre um por um.` Academia suspensa: sem o botão, e a página traz a lista sem caixinhas, com o aviso de sempre (`ReadOnlyNotice`).
- **A lista** (`listPendingInvoices`): em aberto e parciais, de todos os meses, sem corte (`fetchAllRows`), também de quem se afastou, saiu ou foi arquivado. Por nome e, no mesmo aluno, da mais antiga para a mais nova. Cada linha: nome, matrícula, todos os responsáveis, o legal primeiro (`Responsáveis: Ana Lima e Beto Lima`), mês, vencimento e o que falta. Embaixo (ao lado, no computador), fora do alvo da caixinha: `Pagou outro valor`, que abre as mensalidades da ficha em outra aba. Vazia: `Nenhuma mensalidade a receber.`
- **A busca** roda no navegador, na lista que já veio: nada vai ao endereço nem ao servidor. Acha pelo aluno, por qualquer responsável (todas as palavras, sem acento) e pela matrícula, e não desmarca ninguém: `3 marcadas, 1 fora da busca`.
- **As caixinhas:** a linha inteira é o alvo, sem "Marcar todos" (D-S17-4). Em 50, as outras param: `50 marcadas, o máximo por vez. Registre estas e continue.` A ação também recusa mais de 50 e mensalidade repetida.
- **Dia e forma,** antes da lista: `Data do pagamento` começa vazia, até hoje, `Vale para todas as marcadas.` A forma vem em Pix, como no pagamento de um. Faltou: `Escolha a data do pagamento.` ou `Marque pelo menos uma mensalidade.` Registradas todas, a data volta a ficar vazia; se alguém continua marcado, ela fica.
- **O mesmo Pix duas vezes:** com a data escolhida, a linha e a folha avisam quando o aluno já tem pagamento não estornado naquele dia, em qualquer mensalidade: `Já tem R$ 180,00 por Pix em 10/12/2026.` Só avisa: ele pode ter pagado dois meses. A lista traz os pagamentos dos últimos 120 dias, numa leitura à parte (`paymentsBetween`), ao mesmo tempo que ela; por dentro dela, com 200 alunos e um ano de histórico, custava 2 segundos. O envio leva os que a tela mostrou (`shown`), e a ação lê os do dia de novo antes de gravar: se há um que a tela não mostrou (de um colega, ou de uma data mais velha), aquela mensalidade fica de fora e marcada, e o envio seguinte, já com o aviso à vista, entra. Os deste mesmo envio não contam.
- **Sair e voltar** (`batch-draft.ts`): a aba (`sessionStorage`) guarda ids, a hora da última mudança de cada mensalidade no banco, data, forma e o número do envio sem resposta; nada de nome nem valor. Por conta e academia, por 12 horas da última mudança; some ao registrar e no "Sair", e o de outra conta sai quando a tela abre. De volta: `Suas marcas de antes continuam aqui.` A que foi paga, cancelada ou mudou no banco sai das marcas; sem nenhuma, a data sai junto.
- **A frase final:** `Conferir` abre uma folha (`FinanceSheet`). `Registrar 3 pagamentos por Pix, recebidos na quarta-feira, 10/03/2027, no total de R$ 450,00?` (ou `em dinheiro`, `no cartão`, `por transferência`, `por outra forma`). Um só: `Registrar 1 pagamento por Pix, recebido no sábado, 13/03/2027, de R$ 150,00?` Embaixo, todas as marcadas: `Theo Martins, março de 2027, R$ 150,00`, com a matrícula quando dois alunos da academia têm o mesmo nome, devendo ou não, arquivados também, e os responsáveis na linha de baixo, porque o extrato traz o nome dos pais. Data de há mais de 60 dias, com destaque: `Esta data é de há mais de dois meses. Confira o ano.` `Confira com o extrato. Para corrigir depois, é preciso estornar um por um.` O botão `Registrar 3 pagamentos` só liga depois de 0,6 segundo, como em Conferir faixas.
- **A gravação** (`recordPaymentBatchAction`) recebe o dia, a forma, o número do envio e, de cada uma, o id e o valor que a tela mostrou. Lê todas de uma vez: a que mudou de valor, foi paga ou cancelada fica de fora, menos a que já entrou com este número. As outras vão por `record_payment`, na ordem da lista, cinco de cada vez, porque ele só tranca a linha daquela mensalidade: as leituras vão juntas, e são umas 14 rodadas em vez de 54. Passou de 8 segundos, nenhum grupo novo sai.
- **O número do envio,** um só para todas (o banco separa por mensalidade), nasce quando a folha abre e só troca quando o servidor diz o que houve com cada uma. Sem resposta, continua o mesmo, também fechando e abrindo: a que já entrou volta do banco como registrada, sem repetir.
- **O resultado,** no alto e com o foco: `3 pagamentos registrados, no total de R$ 450,00.`, a soma do que o banco gravou, e os nomes, com os responsáveis. `Ficaram de fora (1):`, com o nome, os responsáveis, o link da ficha, que abre em outra aba para não perder as marcas, e o motivo:
  - `já estava paga` (`invoice_paid`) ou `foi cancelada` (`invoice_cancelled`);
  - `o que falta mudou para R$ 50,00: confira e marque de novo` (`payment_exceeds_balance`);
  - `a data é mais de um ano antes do mês dela` (`invalid_payment_date`);
  - `um envio anterior gravou outros dados: confira na ficha` (`payment_request_mismatch`);
  - `já tem R$ 180,00 por Pix em 10/12/2026: continua marcada, confira com o extrato` (`same_day`);
  - `não deu tempo de registrar: continua marcada`, a que nem saiu, pelos 8 segundos;
  - `não deu para confirmar: continua marcada`, só a que foi ao banco, não teve resposta clara e, relida com o número do envio, não apareceu gravada. A que aparece conta como registrada; a em dúvida continua na lista, também se a lista nova já não a traz.
- **Recusa geral** (academia suspensa, papel mudado ou sessão vencida) interrompe o envio e aparece uma vez só, no alto, sem lista e com as marcas na tela, como nas fotos em lote (`uploadBatchPhotoAction` e `STOPS_THE_BATCH`). O que já tinha entrado vai no resultado. As duas primeiras usam a frase de `errors.ts`; a sessão não leva ao login: `Sua sessão terminou. Entre de novo em outra aba e volte aqui: as marcações continuam nesta tela.` A sessão de uma conta sem vínculo com a academia recebe a mesma frase, exista a academia ou não.
- **Sem resposta:** `Não recebemos a resposta do servidor. Toque de novo em Registrar 3 pagamentos: o que já entrou não entra em dobro.` Marcas, data e forma ficam paradas até o servidor dizer o que houve com o envio, também depois de uma recusa geral, e só o mesmo envio sai de novo: desmarcar quem já entrou esconderia o pagamento. Buscar continua livre. Com a folha fechada: `Não recebemos a resposta do servidor. Até ele responder, as marcas, a data e a forma ficam paradas. Toque em Conferir e repita o mesmo envio: o que já entrou não entra em dobro.` Na barra: `Envio sem resposta: toque em Conferir para repetir o mesmo.`
- **Sem resposta, e a página recarregou:** o envio é guardado na aba antes de sair, e volta travado, com o mesmo número. `resumePaymentBatchAction` só lê: traz o envio inteiro, também quem já entrou e saiu da lista, com o valor gravado, e repetir diz o que entrou. A que mudou sem ter entrado vai com o valor cheio, e a ação a deixa de fora. Se a leitura falha, a tela continua travada, e `Conferir` tenta de novo.
- **Na lista do mês,** a mensalidade paga diz `Paga em 10/12/2026`, o dia do último pagamento não estornado.
- **Fechar a folha** (`Voltar`, `Fechar` ou Esc) devolve o foco ao `Conferir`, também no Safari.
- **No celular, com 200:** a lista inteira, sem páginas. A busca fica presa no alto, e mudá-la com a lista rolada leva ao começo da lista, sem tirar o foco dela; a contagem, o total e `Conferir`, embaixo. Sobram dois terços da tela, e o foco nunca se esconde atrás delas. Marcar uma linha redesenha só ela.

**Provas**
- **Na ação:** administrador e professor; mensalidade de outra academia no meio, 51 e repetida: nada é gravado. Paga, parcial e cancelada entre a tela e o envio ficam de fora, e as outras entram, também quando uma das cinco falha. O mesmo envio duas vezes: um pagamento só. O corte dos 8 segundos, com relógio falso, e a sessão vencida. O pagamento do mesmo dia que a tela não mostrou, à vista, estornado, de outro dia e de outra academia.
- **No navegador:** dois meses do mesmo aluno, na ordem; criança com pai e mãe, achada pelos dois, sem nenhum pedido ao servidor; quem a busca escondeu, na frase final, com um e com vários, no sábado e no domingo; o total igual à soma no banco; resposta perdida depois de gravar, também recarregando a página; o Pix de um colega com a lista aberta; sair, recarregar e voltar, e o "Sair". Cinquenta em menos de 10 segundos, do toque à resposta, com o tempo no relatório. Duzentas em 320 px. Na ficha, quem registrou e o Estornar de um.
- **Experimentais:** os dois papéis; quem some; mais de 10 nomes; a virada da meia-noite no fuso da academia.

**Nas duas partes**
- Com duas academias, e cada regra quebrada de propósito derruba um teste. As recusas do banco já têm pgTAP (08, 14, 21, 24, 33, 40, 46, 54, 56 e 59).
- Academia suspensa, antes e com a tela já aberta, em Novo aluno, Virou aluno, na ficha e nos vários pagamentos: nada é gravado, e nenhuma frase cita botão que não está lá.
- As telas novas nas três versões visuais (Claro, Escuro e Azul).

## Fica com quem coordena
- **Escolhas deste contrato, a confirmar pelo fundador** (P1 a P6, em `docs/DECISIONS.md`): reenvio reconhecido por 30 minutos e, sem resposta, campos parados; parte que falha não segura as outras; `A partir de` já no cadastro; "há N dias" conta da data de matrícula; em Virou aluno, a marca de responsável legal continua vindo marcada; em vários de uma vez, não há campo de referência.
- **Antes de começar:** os dois specs novos no projeto "mobile" do `playwright.config.ts`.
- **Os dois testes que cruzam as partes:** `form-focus.test.ts`, que com `focusReply` e prop opcional não precisa mudar, e `tap-targets.spec.ts`, que ganha `finance/payments` só depois de juntar (sem a página, ele falha).
- **No fim:** a lista `OWN` de `scripts/e2e-groups.mjs`; os guias do mestre ("Matricular aluno novo") e do financeiro, com os PDFs e a imagem do cartão; "como os alunos pagam" na folha da conversa com o mestre; `PILOT_TRAINING.md`, `TEST_SCRIPT.md`, `ASSISTED_SETUP.md`, `DECISIONS.md`, `CHANGELOG.md` e `PROJECT_MEMORY.md`.
