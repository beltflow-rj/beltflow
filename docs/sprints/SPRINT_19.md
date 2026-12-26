# Sprint 19 — O dinheiro do dia e os dias sem aula

> Plano: `docs/sprints/SPRINT_19_PLAN.md`, aprovado pelo fundador em 25/12/2026 ("Aprovo com todas"; T1 a T6). Contrato do banco da 19b: `docs/sprints/sprint-19/CONTRACT.md`. Três partes, nesta página: **19a**, o dinheiro do dia, **19b**, os dias da academia, e **19c**, o professor que registra pagamentos.

## 19a — O dinheiro do dia
> 26/12/2026. Sem migration. Escolhas T7 a T16 em `docs/DECISIONS.md`, **a confirmar**.

### O que entrou
- **Caixa** (Financeiro → Caixa): quanto entrou hoje, nesta semana, neste mês ou entre duas datas, até 366 dias. Vale o dia em que o dinheiro entrou, e não o mês da mensalidade. Mostra o total, o de cada forma, quantos pagamentos, e quem pagou, com o mês, a forma, o dia e quem registrou.
- **Baixar em planilha e imprimir.** A planilha abre no Excel daqui, e a coluna Valor soma o total da tela. O papel sai sem menu, botões nem mascote.
- **Vence em breve:** nas mensalidades, quem vence de hoje a 7 dias, de qualquer mês, com Abrir WhatsApp e a mensagem pronta.
- **Recibo:** em cada pagamento, na ficha e no Caixa. Copiar ou abrir no WhatsApp. Diz que não é nota fiscal.
- **Primeira mensalidade:** em Novo aluno, Virou aluno e Ligar a um plano, "Este mês", "Mês que vem" (já marcado) ou outra data. Cada uma diz o mês, o valor e o vencimento.
- **Guias** do financeiro e do mestre, com o mesmo número de páginas.

### Regras
- **Estorno:** não soma. Sai do total do dia do pagamento, mesmo feito depois. Aparece à parte, com quem estornou e quando, e a tela diz qual total mudou.
- **Quem vê:** dono, administrador e financeiro. O professor recebe "página não encontrada", e a planilha, uma recusa.
- **Para quem vai a mensagem:** o adulto recebe a dele. Do menor, vai para o responsável legal que tem telefone. Sem telefone, ou com "Não quer mensagens", a linha diz por quê. Nenhum texto cita outro aluno.
- **Nada sai sozinho.** O toque só abre o WhatsApp, e o app não anota contato.
- **O recibo** diz o que falta da mensalidade no momento em que é tirado. Estornado não tem recibo.
- **O telefone e o texto do recibo** só vão ao navegador quando a pessoa pede.
- **Refazer uma ligação anulada e trocar de plano** continuam com a data de lá. Ao refazer, a tela diz embaixo da data o primeiro mês cobrado, o valor e o vencimento.
- **O dinheiro é da academia:** o aluno paga a ela, e a equipe dá baixa. A BeltFlow não recebe.

### A conta, feita à mão
| Dia | Entrou | Estornado | Total |
|---|---|---|---|
| 30/12 | Ana 180,00 Pix; Bruno 100,00 dinheiro (parcial); Caio 180,00 dinheiro | Caio 1.800,00, no mesmo dia | **460,00** (dinheiro 280,00, Pix 180,00) |
| 31/12 | Dora 120,00 cartão | Dora, em 02/01 | **0,00** |
| 02/01 | Bruno 80,00 Pix, o que faltava | | **80,00** |
| 30/12 a 02/01 | | | **540,00** |

É o cenário de `tests/unit/finance-cash.test.ts`. A coluna Valor da planilha dá os mesmos 540,00. No navegador (`tests/e2e/cash.spec.ts`), com banco de verdade: hoje 460,00, ontem 50,00, os dois 510,00.

### Provas
- **Unitários completos:** 7.589 passaram e 4 foram pulados, como antes. Tipos, eslint, prettier do que mudou e build limpos.
- **No navegador, no Supabase local:** o novo `cash.spec.ts` (5 testes) no computador e no celular em 320 px. Também passaram as specs das telas tocadas: financeiro, busca, vários pagamentos, conferência, primeira semana, aluno novo, interessados, cadastro feito pela BeltFlow, larguras e áreas de toque.
- **Mais de 1.000 pagamentos:** 1.250 num dia só, com total de R$ 9.068,75, os 200 mais recentes na tela e as 1.250 linhas na planilha, com a mesma soma. Nos unitários, 2.345, em três páginas de leitura.
- **Cinco sabotagens,** uma por vez: somar o estornado, usar o dia de Londres, mandar para quem não é responsável legal, deixar o professor tirar recibo e oferecer "Este mês" com o plano de antes ainda valendo. Os testes acusaram as cinco.
- **Capturas olhadas** em 320, 390 e 1280 px, no Claro e no Escuro, e a folha impressa em PDF A4. Delas saíram três ajustes: o valor ao lado do nome no celular, as duas datas numa linha em 320 px e as letras cortadas no canto do papel.
- **Dois testes antigos mudaram de valor esperado** por causa da T3: a cobrança do aluno novo e a data sugerida ao ligar um plano eram de hoje, e agora são do mês que vem.
- **Rodadas repetidas:** a máquina estava cheia, e o servidor de teste caiu duas vezes no meio. O que falhou nessa hora passou depois, com o servidor de pé.

- **Depois de juntar a `feature/pilot-week-joined`** (26/12/2026): 7.608 unitários, build, e no computador e no celular `cash`, `finance`, `finance-mobile`, `finance-search`, `new-student`, `invoice-review`, `pilot-week`, `pilot-week-finance` e `own-account`, sem falha.

### Depois da revisão independente (26/12/2026)
- **Data de início em branco:** "Outra data" sem a data cobrava este mês sem avisar. Agora Ligar a um plano, Novo aluno, Virou aluno e trocar de plano recusam com "Informe a data de início.", também no toque dado antes de a página terminar de carregar. A importação tem a própria regra e não mudou.
- **Caixa de um ano:** os totais são somados no servidor, só com as colunas que contam, continuando do último pagamento lido. A tela traz os 200 mais recentes de cada lista e diz quantos são ao todo. A planilha continua completa.
- **"Mês que vem" com o plano de antes já acabado:** a frase diz "Dezembro não é cobrado."
- **Planilha com período recusado:** a tela volta com as datas digitadas e o motivo certo.

| Caixa de 366 dias, no banco local | Antes, 6.000 pagamentos | Antes, 12.000 | Agora, 12.000 |
|---|---|---|---|
| O total aparece em | 12,6 s | a aba caía | 1,0 a 1,1 s |
| Tamanho da página | 29,6 MB | não medido | 0,79 MB |
| Planilha | 4,1 s | não medido | 2,8 s, 12.000 linhas, mesma soma |
| Abrir um recibo | 3,2 s | não medido | 0,2 s |

As medidas de antes são da revisão.

### Limites
- **O Caixa mostra até 200 linhas por lista,** também no papel. Com mais de 200 estornos no mesmo período, a página passa de 1 MB.
- **O texto de Vence em breve não se edita** em Prazos e mensagens: um modelo a mais pede mudar o banco.
- **Um dia já fechado pode mudar,** se alguém estornar ou registrar depois com a data dele. A linha diz quando foi registrado. Não há "fechar o dia" que trave.
- **Dinheiro devolvido** não aparece como saída no dia do estorno. A tela lembra de contar.
- **Quem baixou a planilha** não fica anotado.
- **Vence em breve** só mostra mensalidade já gerada, e a tela diz isso.
- **Não provado:** impressora de papel, Excel de verdade, iPhone, WhatsApp de verdade e leitor de tela.

## 19b — Os dias da academia (telas, 26/12/2026)
O banco entrou antes, com as migrations `20270101002200` a `20270101002500`. Esta parte é só tela: **sem migration e sem dependência nova**. As escolhas Z1 a Z20 esperam a confirmação do fundador (`docs/DECISIONS.md`).

### O que existe
| # | O quê | Onde |
|---|---|---|
| 1 | **Dias sem aula:** de um dia a outro, a academia toda ou algumas turmas, motivo só da equipe, lista e desfazer. Antes de gravar, diz quantas aulas saem e quantas já têm chamada. Depois, oferece o recado do Mural já escrito | `/classes/no-class-days`, a partir de Turmas, Frequência e Aulas sem chamada |
| 2 | O dia sai da Agenda, do destaque, da Frequência, de Aulas sem chamada e do aviso de sumiço que fala delas. Abrir uma chamada nesse dia avisa antes e pede confirmação | Visão geral, Frequência e aula extra |
| 3 | **Ausência combinada:** "Volta em tal dia", trocar e tirar | Ficha; no aviso, **Mais → Avisou quando volta**. Aparece na turma, na chamada e na semana |
| 4 | **Sua semana:** aulas dadas, presença, quem faltou a todas, quanto entrou e o pendente, com a semana anterior. O professor vê só as aulas dele, sem dinheiro | Cartão na Visão geral e `/week` |
| 5 | **Ainda não vieram** usa a conta do banco e ganhou Abrir WhatsApp | Ações |
| 6 | **Experimental hoje**, com nome e idade. Interessados pede a turma e diz por quê | Chamada e Interessados |
| 7 | **Portal:** a parada, o próximo treino de verdade e o telefone da academia | Início, Horários e Mensalidades |
| 8 | **Convite:** com a conta errada, a tela diz e oferece sair, no lugar do botão de aceitar | Convite da equipe e do portal |
| 9 | Fechamentos novos no histórico, e a mensagem de sumiço sem os dias que não tiveram aula | Ações |
| 10 | Guias do mestre, do professor e do portal, com o mesmo número de páginas, e `docs/PILOT_TRAINING.md` | `docs/guides/` |

### Toques medidos
Um recesso de 14 aulas, de Frequência até "Registrado", com o motivo: **5 toques** no contador dos testes, que conta cada campo como um. No celular, o calendário do aparelho pede mais dois por data: são **9**, ou **8** sem o motivo. No ensaio, 13 aulas custaram 31 toques e 13 motivos escritos.

### Segurança
- A academia vem sempre de `requireAcademy`. O registro e o aluno do `bind` são conferidos na ação e de novo no banco.
- O financeiro não recebe a ausência combinada nem a semana. O professor não recebe dinheiro. O portal não recebe o motivo. A chamada não recebe o contato do interessado. Os quatro foram conferidos no HTML que o servidor manda.
- "Não quer mensagens" e menor sem responsável legal: sem link, e o telefone não sai da leitura.

### Provas da 19b
Tudo no Supabase do ensaio, com academias criadas pelos próprios testes e dados fictícios. A Tatame Azul não foi mudada.

- **Unitários:** 7.624 passaram e 4 são pulados. Novos: `days-domain`, `days-actions` e `week`. Os de `never-came` deixaram de conferir a consulta antiga, porque a conta agora é do banco (pgTAP), e passaram a conferir o pedido, o contato e a mensagem.
- **Navegador, no build de produção:** `tests/e2e/days-off.spec.ts`, com 7 cenários, no computador e no celular. Com ele, os das telas tocadas: aulas sem chamada, ainda não vieram, dia a dia, Mural, convites do portal, portal, Interessados, Ações, turmas, chamada no celular, alunos, graduação, primeira semana, cadastros, telas estreitas e áreas de toque.
- **O que os testes antigos pegaram, e foi corrigido:** o link de Dias sem aula empurrava o botão da chamada para fora da primeira tela e entrava antes dele no teclado. Os dois links desceram para depois das listas.
- **O que as capturas pegaram:** em 320 px, o selo da ausência cortava a data. Agora o texto quebra a linha, com teste.
- **Capturas olhadas** em 390 e 320 px, no Claro e no Escuro.

### Depois da revisão independente (26/12/2026)
Corrigido nas próprias migrations, que ainda não saíram daqui. No banco, cada item tem teste que foi visto falhar antes da correção, e sabotagem. Nas telas, o teste entrou junto com a correção.
- **Ausência combinada de quem voltou antes:** o treino depois do dia em que ela foi combinada acaba com ela. Se ele sumir de novo, o aviso volta a nascer. A ficha diz "Voltou em tal dia", e a turma e a chamada tiram o selo. Nada é apagado: corrigida a presença, ela volta a valer.
- **Ficha arquivada sem uso:** só sai de Novas matrículas e das saídas se foi arquivada em até 7 dias depois do cadastro (Z6). Arquivar uma ficha antiga não muda mais um mês que já passou. **Ainda muda** o mês de quem foi cadastrado no fim dele e arquivado em até 7 dias.
- **Desfazer dias sem aula** diz quais continuam parados por outro registro.
- **Portal com recessos seguidos:** acha o próximo treino depois do último, até 18 semanas à frente.
- **Tirar uma ausência já vencida** fecha o aviso contado da volta. Antes ficavam dois do mesmo aluno.
- **Registrado o recesso,** o foco vai para a resposta, no alto.
- **Experimental em dia sem aula:** a tela avisa, sem impedir e sem o motivo.
- **Dinheiro da semana:** vem da mesma leitura do Caixa.

**Provas, com a 19a já junta:**
- **Banco:** 75 arquivos pgTAP, 5.201 asserções, sem falha, também com o relógio em 31/12 às 23:30, 01/01 às 00:30 e 28/02 às 23:30. As 1.338 sabotagens se aplicam. Rodadas inteiras: 19b-dias, 19b-leituras e revisao-matricula, todas pegas.
- **Migration 2600 (19c):** aplicada por cima destas numa cópia, sem mudar nada. Os testes dela e os destas passam.
- **App:** 7.703 unitários passaram e 4 são pulados; 306 mutações do espelho do banco pegas; tipos, build, SQL de produção, compatibilidade e segredos limpos.
- **Navegador, no computador e no celular:** 357 passaram e 2 falharam na rodada grande, com a máquina cheia: um tempo de busca acima de 5 s e um elemento redesenhado na hora do clique. Os dois passaram na repetição, junto com `days-off` inteiro.
- **Ensaio:** as funções corrigidas foram reaplicadas. Dezembro da Tatame Azul continua com 5 matrículas novas.

### Não provado
- iPhone (motor do Safari), leitor de tela e o WhatsApp abrindo de verdade.
- Academia com mais de 90 alunos em Sua semana.
- As duas mensagens novas ainda não passaram pelo advogado.
- Em Horários, no portal, a parada vem de uma segunda leitura do Início. Se ela falhar, a grade aparece sem o aviso.

## 19c — O professor que registra pagamentos
> 26/12/2026. Pedida pelo fundador: "dono, financeiro e também os professores que o dono liberar". Banco: `docs/sprints/sprint-19/CONTRACT_19C.md` (migration `20270101002600`). As telas não mudam o banco. Escolhas PG4 a PG19 em `docs/DECISIONS.md`, **a confirmar**.

### O que entrou
- **Equipe → Quem registra pagamentos:** só o dono vê e liga, professor por professor. Antes de ligar, a tela diz o que ele passa a ver e o que não vê. Na lista da equipe, quem está liberado tem o selo "Registra pagamentos".
- **Receber:** no menu, num atalho da Visão geral e na ficha do aluno, só para o professor liberado. Ele busca pelo aluno, pelo responsável ou pela matrícula, vê o mês, quanto falta e o vencimento, escolhe a forma e registra. O valor já vem, e dá para receber só uma parte. A data é hoje ou ontem.
- **Recibo** logo depois, para copiar ou abrir no WhatsApp, e **Registrar outro.**
- **Recebi hoje:** o que ele mesmo registrou, com o total de cada forma, até 7 dias atrás. O estornado fica à parte.
- **Caixa → Quem registrou:** o total de cada pessoa, com as formas, quando foi mais de uma.
- **Guias** do professor e do mestre, treinamento e roteiro de testes.

### Regras
- **Sem a marca, nada:** as telas dão "página não encontrada", o menu não mostra o item, e nenhum valor vai ao navegador.
- **Com a marca, só o que ele busca:** nada de plano, desconto, total da academia, Caixa ou lista de quem deve.
- **A conferência é na mesma tela:** a frase em cima do botão repete nome, mês, valor, forma e dia, e o botão diz quanto entra.
- **Internet caiu no meio:** a busca e os campos param, e só o mesmo envio sai de novo. Não entra em dobro.
- **O dono desligou com a tela aberta:** os valores somem e a tela avisa. Se havia um envio sem resposta, manda conferir com o dono.
- **Errou?** Ele não estorna: pede ao dono ou ao financeiro.

### Toques
Da Visão geral ao pagamento registrado: **6** (Receber, campo, Buscar, Receber no mês, forma, Registrar). Pela ficha, já aberta: **4**.

### Provas
- **Unitários completos:** 7.696 passaram e 4 foram pulados, como antes. Tipos, eslint, prettier do que mudou e build limpos.
- **Oito sabotagens,** uma por vez, todas acusadas: abrir a tela sem a marca, registrar sem a marca, soltar a tela sem resposta, trocar o número do envio, escolher a conversa entre dois alunos de mesmo nome, recibo de outra academia, somar por nome em vez de por conta e deixar outro papel ligar a marca.
- **No navegador, com o banco de verdade:** `receive-payments.spec.ts` (6 testes) no computador e no celular em 320 px. Um deles lê todo o HTML e o payload que chegam ao professor, com e sem a marca.
- **Specs das telas tocadas:** no computador, `own-account`, `cash`, `finance`, `finance-search`, `batch-payments`, `home-day`, `graduation`, `photo-and-signature` e `new-student`; no celular, `own-account`, `cash`, `finance-mobile`, `finance-search`, `responsive`, `tap-targets`, `home-day`, `pilot-week` e `pilot-week-finance`.
- **Rodadas repetidas:** com duas rodadas ao mesmo tempo e a máquina cheia, 12 testes caíram: oito quando o servidor de teste morreu no meio, um pela conta da Academia Demo, que as duas rodadas mudavam, e três por demora da máquina. Com uma rodada por vez, os 12 passaram. Não se achou por que o servidor morreu.
- **Capturas olhadas** em 390 e 320 px, no Claro e no Escuro. Delas saiu um ajuste: em 320 px o botão encostava na borda do formulário.
- **O teste "professor não vê dinheiro"** continua, para o professor sem a marca, e ganhou o par do liberado.

### Depois da revisão de segurança (26/12/2026)
Corrigido na própria migration `2600`, que ainda não saiu daqui. Escolhas PG20 a PG27, **a confirmar**.

| # | O que estava errado | Como ficou |
|---|---|---|
| 1 | O limite de buscas não valia pela API: a requisição que falha depois da resposta não contava, e o erro mostrava o dado. Trocar as colunas por um jsonb só não bastou, porque a API aceita filtro e conversão nele também | A busca são dois pedidos: o primeiro conta e dá uma senha, sem dado nenhum. O segundo só responde com ela. Quem chega a 120 aparece no Histórico |
| 2 | O professor trocava o e-mail da própria ficha e dava baixa na própria mensalidade, aprovava a própria faixa ou emitia o próprio certificado | Ele não troca o e-mail de ficha dele nem de filho dele. **Achado a mais:** dava para fazer o mesmo trocando o e-mail da conta pela API. Também fechado |
| 3 | Com o nome trocado, o professor parecia o dono no Caixa | A troca fica no Histórico. O Financeiro mostra o papel e, com nomes iguais, o e-mail |
| 4 | Quem saiu da equipe virava "conta removida" | O nome fica, com "saiu da equipe" |
| 5 | O saldo depois de registrar era a conta da tela | Vem do banco |
| 6 | "Hoje" gravava com a data de ontem na tela aberta de um dia para o outro | A tela se atualiza na volta, e o servidor recusa o envio com o dia que já passou |
| 7 | O Caixa de hoje não dizia o que foi registrado com outra data | Uma linha com o valor e o link de cada dia |
| 8 | A marca desligada com o envio na fila ainda gravava | É conferida de novo depois da fila |

- **Total por pessoa, no Caixa:** soma o período inteiro no servidor, e não as 200 linhas mostradas.
- **Os outros limites do projeto** (convites, exportação, importação, Fale com a BeltFlow) têm a mesma fraqueza, provada pela API. Não foram mudados: o que a função faria também se desfaz, e ninguém vê por aí o que já não podia ver. Está em `docs/SECURITY.md`.

**Provas, com a 19b junta:**
- **Banco:** 76 arquivos pgTAP, 5.387 asserções, sem falha, também com o relógio em 31/12 às 23:30, 01/01 às 00:30 e 28/02 às 23:30. As 1.404 sabotagens se aplicam. Rodadas inteiras, todas pegas: `19c-receber` (66), 05, revisao-dinheiro, 06b e 04.
- **Pela API,** `tests/e2e/receive-rules.spec.ts`: 16 jeitos de fazer a busca falhar ou se desfazer, a fila com a marca tirada no meio e a troca do e-mail da ficha e da conta. A fila e a troca do e-mail da conta foram vistas falhar sem a correção.
- **App:** 7.780 unitários passaram e 4 são pulados; 311 mutações do espelho do banco pegas; tipos, eslint, build, SQL de produção, compatibilidade e segredos limpos.
- **Navegador, no computador e no celular:** receber, Caixa, financeiro, própria conta, dias da academia, graduação, convites do portal e as outras telas tocadas. Um teste dos convites do portal caiu com a máquina cheia e passou nas duas repetições.
- **SQL de exclusão de aluno:** parava com o nome da conta no Histórico. Corrigido, e a conferência passou.

### Limites
- **O recibo do professor não diz quanto falta** da mensalidade. A tela diz a ele.
- **Quem chega a 120 buscas** aparece no Histórico; quem para em 119, não.
- **"ana" não acha "Mariana":** a busca vale pelo começo do nome ou do sobrenome.
- **Recarregar a página com um envio sem resposta** perde a trava. "Recebi hoje" mostra se entrou.
- **Dinheiro recebido e não registrado** o app não vê. A família confere no portal.
- **Não provado:** iPhone e Safari, WhatsApp de verdade, leitor de tela, impressora, e um professor de verdade no tatame.

## O segundo ensaio (26/12/2026)
> A mesma academia fictícia do primeiro, com a 19a, a 19b e a 19c juntas, no dia 01/01/2027. Mestre, professores, financeiro e famílias.

### O que ele conferiu
- **Dias sem aula:** um recesso de 14 aulas em **5 toques**. No primeiro ensaio, 13 aulas deram 31 toques.
- **Caixa:** o dia, dezembro e o estorno bateram com a conta à mão e com o banco. Por pessoa também: R$ 400,00 de um professor e R$ 240,00 do financeiro.
- **Recibo e Receber:** o professor liberado registrou em 6 toques, deu o recibo e só viu o que devia.
- **Portal:** o próximo treino depois do recesso, certo nas 9 fichas.

### O que ele achou, e como ficou
| # | O que estava errado | Como ficou |
|---|---|---|
| 1 | Em Ainda não vieram, o aluno de 2022 era convidado para "o primeiro treino" | Mais de 30 dias de matrícula, ou vindo da planilha: "Sentimos a sua falta nos treinos". O convite é só para o novo. Para o responsável, igual |
| 2 | Registrar pagamento em A receber, Vence em breve ou Vencidas fazia a linha sumir sem resposta | "Pagamento registrado", com nome, mês e valor, no lugar da linha, com o foco |
| 3 | Depois de abrir o WhatsApp, nada mudava na lista | "Aberto hoje às 10:32", por 24 horas, só naquele aparelho. Não diz "enviada", porque o app não sabe. Guarda só códigos e a hora, e "Sair" apaga |
| 4 | Em Receber, "100.5" dava "Informe um valor maior que zero" | A frase dos outros campos de dinheiro, com o exemplo. O valor nunca virou 1005 |
| 5 | Não dava para saber como tirar só alguns dias de um recesso | Desfazer explica, e as datas, as turmas e o motivo voltam ao formulário |
| 6 | Quem teve uma aula só pesava igual a quem faltou a três | "Faltou à única aula da semana" ou "Faltou às 3 aulas da semana". Os de uma aula vêm depois |
| 7 | Sua semana não explicava a queda com aula cancelada uma a uma | "3 aulas foram canceladas.", junto dos dias sem aula |
| 8 | Filha paga e irmã em aberto: o total vinha sem telefone | O telefone da academia vem com o total, sem repetir |
| 9 | O estorno muda um mês já entregue ao contador | O guia do financeiro manda baixar a planilha de novo |

### Regras
- **Texto de quem já é aluno:** não diz "desta semana", como o de Sua semana. Ele pode estar na lista há semanas, ou num recesso.
- **Sem saber quem é novo** (a leitura falhou), vai o texto que serve para os dois.
- **Com uma falta justificada no meio,** Sua semana diz só "Faltou a 2 aulas", sem dizer que eram todas.

### Provas
- **Cada conserto de código** tem teste que falha sem ele. O do guia foi conferido no PDF: 2 páginas, mesma letra.
- **App:** 7.808 unitários passaram e 4 são pulados. Tipos, eslint e build sem erro.
- **Navegador, no computador e no celular,** com o banco do ensaio: 212 passaram, 16 pulados por não serem daquele tamanho de tela, nenhuma falha. São as telas tocadas e as vizinhas: Ações, Financeiro, Caixa, Receber, Vários pagamentos, dias sem aula, Sua semana e portal.
- **Capturas olhadas,** em 320 px: Ainda não vieram, Vence em breve depois de pagar, Dias sem aula depois de desfazer (no Escuro), Sua semana e o Início do portal.
- **O banco não mudou:** sem migration, e os pgTAP não foram rodados de novo.
### Limites
- **A hora é daquele aparelho:** quem abriu a conversa no computador não vê no celular, nem outra pessoa da equipe.
- **Sua semana** não marca a hora em que a conversa foi aberta.
- **Depois de desfazer,** cada pedaço que continua sem aula é um registro.
- **O texto novo** de Ainda não vieram ainda não passou pelo advogado.
- **Ficou para o fundador decidir:** ausência combinada continua contando falta, se o professor não marcar Justificada.
- **Não provado:** iPhone, leitor de tela e o WhatsApp abrindo de verdade.
