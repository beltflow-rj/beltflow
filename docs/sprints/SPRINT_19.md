# Sprint 19 — O dinheiro do dia e os dias sem aula

> Plano em `docs/sprints/SPRINT_19_PLAN.md`, aprovado pelo fundador em 25/12/2026 ("Aprovo com todas"). Dividida em duas partes: a 19a, abaixo, e a 19b (dias da academia), com relatório próprio nesta mesma página quando terminar.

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
