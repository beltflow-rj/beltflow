# Sprint 15 — Da primeira chamada à primeira cobrança (plano)

> 24/12/2026. **Aprovado pelo fundador em 24/12/2026, com as três recomendações ("Aprovo com todas").** Contrato: `docs/sprints/sprint-15/CONTRACT.md`. Um tema só: o que passa em branco nas duas primeiras semanas do piloto. São três lacunas pequenas, conferidas no código, e o conserto não muda o banco nem a nuvem. Três agentes em paralelo, um por tela.

## Para quê
Em 15/02 sai a primeira chamada; na virada para março, a primeira cobrança. No meio, três coisas passam em branco (nomes inventados):

- **Na quarta, ninguém abriu a chamada do Infantil.** A aula não conta na frequência nem na graduação, nada avisa no dia seguinte, e depois de 48 horas o professor não abre mais.
- **A Bia veio na planilha como ativa e nunca apareceu.** "Sem treinar" só olha quem já treinou no BeltFlow: nenhuma lista mostra a Bia.
- **O João trancou depois da importação e é cobrado inteiro. A Ana é nova e não é cobrada**, porque ninguém ligou o plano dela. A tela que gera as mensalidades não fala de nenhum dos dois.

O BeltFlow já tem esses dados. Falta mostrar na hora certa.

*Onde conferi: `src/lib/data/attendance.ts` (linha 405), `supabase/migrations/20270101001800_rehearsal_fixes.sql` (149), `supabase/migrations/20270101000700_invoice_due_dates.sql` (110) e `src/lib/finance/domain.ts` (212). Procurei nas telas e no banco algo que já cobrisse os três casos e não achei.*

## O que entra
1. **Aulas sem chamada**, em Frequência: as da grade dos últimos 7 dias que ninguém abriu, com **Abrir chamada** e **Não houve aula**. A Visão geral do dono e do administrador diz quantas são.
2. **Ainda não vieram**, em Ações: aluno ativo, com turma, sem nenhuma presença e com a primeira falta há 7 dias ou mais.
3. **Conferência antes de gerar mensalidades:** o total, os vencimentos e, com nome e link, **Afastados que serão cobrados** e **Ativos sem plano**. Já serve em 12/02, para ver se a planilha ligou o plano de todos.
4. **Textos certos:** ao mudar um aluno para Afastado, a tela lembra que o plano continua. O guia do mestre e a importação dizem que afastado não é cobrado, e isso só vale para quem já veio assim na planilha.

## Decisões para o fundador
| # | Pergunta | Recomendação | Alternativa |
|---|---|---|---|
| D-S15-1 | Esta primeiro? | **Sim.** Protege dois números que o piloto vai comparar: frequência e inadimplência | O convite do portal por turma, maior, que só faz falta em 22/02 |
| D-S15-2 | Quem tranca e ainda tem plano | **O app avisa, e a pessoa encerra o plano.** Plano não se encerra sozinho (Sprint 05), e o mestre pode cobrar uma parte | Parar de cobrar todo afastado, como quem já vem trancado na planilha. Muda o banco |
| D-S15-3 | "Ainda não vieram": lista ou aviso? | **Lista**, só para dono e administrador. Como aviso, seriam dezenas no mesmo dia | Um aviso por aluno. Muda a regra da Sprint 08 |

## Critérios de aceitação
- A aula de ontem sem chamada aparece hoje em Frequência e na Visão geral, e some quando alguém abre a chamada ou diz que não houve aula.
- No primeiro dia a lista está vazia: a conta começa na primeira chamada da academia.
- "Não houve aula" pede o motivo, é recusado se alguém já marcou presença, e **Reabrir aula** desfaz.
- Passadas 48 horas, os botões somem para o professor. Dono e administrador continuam com eles.
- Só aluno ativo entra em "Ainda não vieram", e sai na primeira presença.
- O total bate, no centavo, com a soma das mensalidades que saem, com desconto e bolsa.
- "Ativos sem plano" continua à vista depois de gerar o mês, e não mostra bolsista.
- Nada muda sozinho: nem situação, nem plano, nem mensalidade.
- Professor não vê dinheiro, e financeiro não vê quem faltou. Outra academia não vê nada, e a academia suspensa só lê.
- Testado no computador e no celular, nas três versões visuais.

## Riscos
- **Lista cheia no primeiro dia:** as turmas entram em 06/02, e a semana do Carnaval apareceria toda como aula sem chamada. Por isso a conta só começa na primeira chamada.
- **Chamada feita de memória:** quem treinou e ninguém lembrou leva falta. A tela pede para copiar do controle antigo, que segue em paralelo.
- **Quem treina de graça** aparece como sem plano até ganhar um com bolsa, que já existe.

## Fora
Desfazer a geração do mês inteiro, mensagem pronta para quem não veio e cancelar o dia todo de uma vez (até 15/03 não há feriado nacional).

## A fila das próximas
1. **Convite do portal por turma**, antes de 22/02: quem falta convidar e quem falta conferir, numa tela só.
2. **Chamada reenviada sozinha** quando o sinal volta, antes de 15/02: hoje é preciso tocar em "Tentar todas".
3. **Cópia da nuvem num banco à parte**, antes de 19/02: pelo roteiro, os dados de verdade caem no banco em que os agentes testam.
4. **E-mail repetido na planilha**, antes de 06/02: dois responsáveis diferentes viram um só, sem aviso.
5. **Dias de treino de cada aluno:** numa turma de segunda a sexta, quem só vem terça e quinta leva falta nos outros dias. Espera uma decisão do fundador.
