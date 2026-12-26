# Sprint 19 — O dinheiro do dia e os dias sem aula

> Plano em `docs/sprints/SPRINT_19_PLAN.md`, aprovado pelo fundador em 25/12/2026 ("Aprovo com todas"). Partes: a 19a e a 19c, abaixo, e a 19b (dias da academia), que entra nesta mesma página quando terminar.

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
- **Mais de 1.000 pagamentos:** 1.250 num dia só, com total de R$ 9.068,75 e as 1.250 linhas na lista. Nos unitários, 2.345, em três páginas de leitura.
- **Cinco sabotagens,** uma por vez: somar o estornado, usar o dia de Londres, mandar para quem não é responsável legal, deixar o professor tirar recibo e oferecer "Este mês" com o plano de antes ainda valendo. Os testes acusaram as cinco.
- **Capturas olhadas** em 320, 390 e 1280 px, no Claro e no Escuro, e a folha impressa em PDF A4. Delas saíram três ajustes: o valor ao lado do nome no celular, as duas datas numa linha em 320 px e as letras cortadas no canto do papel.
- **Dois testes antigos mudaram de valor esperado** por causa da T3: a cobrança do aluno novo e a data sugerida ao ligar um plano eram de hoje, e agora são do mês que vem.
- **Rodadas repetidas:** a máquina estava cheia, e o servidor de teste caiu duas vezes no meio. O que falhou nessa hora passou depois, com o servidor de pé.

- **Depois de juntar a `feature/pilot-week-joined`** (26/12/2026): 7.608 unitários, build, e no computador e no celular `cash`, `finance`, `finance-mobile`, `finance-search`, `new-student`, `invoice-review`, `pilot-week`, `pilot-week-finance` e `own-account`, sem falha.

### Limites
- **O texto de Vence em breve não se edita** em Prazos e mensagens: um modelo a mais pede mudar o banco.
- **Um dia já fechado pode mudar,** se alguém estornar ou registrar depois com a data dele. A linha diz quando foi registrado. Não há "fechar o dia" que trave.
- **Dinheiro devolvido** não aparece como saída no dia do estorno. A tela lembra de contar.
- **Quem baixou a planilha** não fica anotado.
- **Vence em breve** só mostra mensalidade já gerada, e a tela diz isso.
- **Não provado:** impressora de papel, Excel de verdade, iPhone, WhatsApp de verdade e leitor de tela.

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

### Limites
- **O recibo do professor não diz quanto falta** da mensalidade. A tela diz a ele.
- **"ana" não acha "Mariana":** a busca vale pelo começo do nome ou do sobrenome.
- **Recarregar a página com um envio sem resposta** perde a trava. "Recebi hoje" mostra se entrou.
- **Dinheiro recebido e não registrado** o app não vê. A família confere no portal.
- **Não provado:** iPhone e Safari, WhatsApp de verdade, leitor de tela, impressora, e um professor de verdade no tatame.
