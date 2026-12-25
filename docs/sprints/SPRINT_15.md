# Sprint 15 — Da primeira chamada à primeira cobrança

> Aprovada pelo fundador em 24/12/2026 com as três recomendações ("Aprovo com todas"). Plano em `docs/sprints/SPRINT_15_PLAN.md`, contrato em `docs/sprints/sprint-15/CONTRACT.md`. **Sem migration e sem dependência nova.** As decisões F1 a F6, tomadas na construção, esperam a confirmação dele (`docs/DECISIONS.md`).

## O que entrou
- **Aulas sem chamada**, em Frequência: as da grade dos últimos 7 dias que ninguém abriu, com **Abrir chamada** e **Não houve aula** (com o motivo). A Visão geral do dono e do administrador diz quantas são. O professor vê a lista e perde os botões depois de 48 horas.
- **Ainda não vieram**, em Ações: aluno ativo, com turma, que já levou falta há 7 dias ou mais e nunca teve presença. Só dono e administrador.
- **Conferência antes de gerar mensalidades:** o total, os vencimentos e, com nome e link, **Afastados que serão cobrados** e **Ativos sem plano**. A confirmação diz quantas e quanto.
- **Como parar de cobrar quem trancou:** a ficha, o cartão do Financeiro e o Mudar status dão a mesma instrução, conforme o plano daquele aluno: encerrar, corrigir o último dia ou anular a ligação. O aviso vale para Afastado, Inativo e Cancelado.
- **Textos certos** sobre afastado na importação, no guia do mestre e no roteiro do piloto. O guia do financeiro mostra o cartão novo, e o do professor diz onde achar a chamada esquecida.

## Regras
- Nada muda sozinho: nem situação, nem plano, nem mensalidade.
- A lista de aulas começa no dia da primeira chamada da academia. Antes disso, fica vazia.
- "Não houve aula" é recusado se alguém já abriu a chamada, e **Reabrir aula** desfaz.
- O total da tela é, no centavo, a soma do que o banco grava, com desconto e bolsa. Se a conta mudar com a pergunta aberta, nada é gerado, e a tela se atualiza.
- Professor não vê dinheiro, e financeiro não vê quem faltou. Academia suspensa só lê.

## Como foi feito
Três partes construídas ao mesmo tempo, cada uma revisada por quem não a escreveu e corrigida por um terceiro. As revisões acharam 17 pontos, nenhum grave, todos corrigidos. Os que mais importam:
- **Horário que saiu da grade e voltou** aparecia como aula sem chamada, com a chamada daquele dia fechada. Quem seguisse a tela abriria uma segunda aula e daria falta a quem treinou.
- **A ficha e o Financeiro davam instruções contrárias** para parar de cobrar quem trancou, e uma delas citava um botão que não estava na tela.
- **Academia recém-chegada:** a leitura de "Ainda não vieram" passava dos 8 segundos do banco e falhava, justamente no primeiro mês. Agora abre em meio segundo.

## O uso, por cinco agentes
Com as três partes juntas, cinco agentes usaram o app: o mestre por três semanas de aula, dois professores no celular com sinal fraco, o financeiro com 35 situações de quem parou de treinar, um olhar visual nas três versões e um de velocidade. Um sexto refez cada achado do zero. Foram **26 pontos reais, nenhum grave: 10 médios e 16 leves**. Os 24 que são desta sprint foram corrigidos, e outros dois agentes conferiram as correções. Os que mais importam:
- **Rede lenta:** a resposta de uma aula tirava do campo quem já escrevia o motivo de outra, e o texto caía na aula errada. A correção vale para todos os formulários do app.
- **Quem parou de treinar:** a tela mandava anular a ligação e, na confirmação, ligar de novo. Quem obedecia voltava a ser cobrado.
- **Logo depois da importação**, com a cobrança a partir do mês que vem, o Financeiro dizia que ninguém tinha plano. Agora diz em que mês os planos começam e leva até ele.
- **"Chamada em dia"** aparecia em outro dia mesmo com aula esquecida. Agora só com tudo conferido.
- **A aula esquecida sumia** quando a turma mudava de hora, o que é comum nas primeiras semanas.
- **O botão de abrir a chamada** passou para o destaque, no alto da tela do celular.

Os dois de velocidade não são desta sprint nem atingem o piloto: aparecem numa academia grande que chega **depois** de outras (ver Limites).

**A conferência das correções achou mais 19 pontos, um deles grave,** quase todos em casos que a primeira correção não previa:
- **Parar de cobrar (o grave):** cancelada a mensalidade, a ficha trocava de conselho, e "Gerar de novo" cobrava quem tinha seguido tudo. Agora, depois de cada passo, ela diz só o que resta do que já tinha dito.
- **Turma que mudou de hora:** a mesma aula podia aparecer duas vezes, sumir ou vir na hora errada. Agora conta uma vez por dia. Na dúvida, a lista avisa que a turma já tem uma chamada naquele dia, com o motivo de "Não houve aula" pronto.
- **Rede lenta:** a resposta de um pagamento que deu certo também tirava do campo quem já digitava o seguinte, e "150,00" virava "15".

As duas regras foram reescritas e comparadas com simuladores independentes. Uma última conferência do Financeiro não achou nada grave; os nove pontos que sobraram, dois médios e sete leves, foram corrigidos no PR da Sprint 16. O que muda na tela: quem falta cancelar continua com o nome no cartão (**Falta cancelar a mensalidade**) até ela ser cancelada ou paga, e a ficha mostra também o botão que tira da conta um plano antigo nunca cobrado.

## Verificação
| O quê | Resultado |
|---|---|
| Conta das mensalidades | 3 academias sorteadas de 330 alunos, 4 meses cada: o total da tela bateu com o gravado, no centavo |
| Aulas sem chamada | 24 comparações com uma consulta própria no banco, em 4 fusos; e a virada da meia-noite, com a tela aberta |
| Ainda não vieram | 4.000 alunos sorteados, em 5 datas, contra uma conta independente: nenhuma diferença |
| Regras quebradas de propósito, uma por vez | 203 nas três partes. Seis escaparam na primeira rodada, e os testes foram reforçados até pegar todas |
| Parar de cobrar | mais de 100 mil histórias sorteadas, relendo a ficha depois de cada passo, e as mesmas regras conferidas no banco em 12.800 chamadas |
| Turma que mudou de hora | 120 mil sorteios: a regra anterior deixava a aula sumir em 6.266; a de agora, em 9, todas com a grade trocada três vezes no mesmo dia |
| Papéis e academias | pedidos forjados recusados sem gravar nada; o HTML do professor e do financeiro não traz o que eles não veem |

## Limites
- **Turma ou horário que saiu da grade e voltou** mostra, por até 7 dias, as aulas de quando esteve fora (F5). A grade só guarda a criação e a última mudança de cada horário: quando não dá para saber, a aula aparece com um aviso, em vez de sumir. Por isso, uma aula já feita ainda pode ser pedida, mas sempre com o aviso (o de uma aula extra a mais de 30 minutos dela só aparece depois do fim); e, na tela do próprio dia, a dúvida não tem como ser dispensada: "Não houve aula" fica na lista do dia seguinte.
- **Hora trocada em duas gravações** (tira a errada, salva, e só depois põe a certa): a mesma aula pode aparecer em duas linhas, com o aviso.
- **Mensalidade deste mês que ninguém gerou, com a do mês que vem já paga, no mesmo plano:** a ficha avisa ("Se alguém gerar dezembro de 2026, cancele a mensalidade dele"), mas "Gerar de novo" daquele mês ainda alcança o aluno. Só mudando o banco.
- **Velocidade da segunda academia em diante:** com 300 a 500 alunos novos num banco que já tem outras, Turmas, Financeiro e a lista de registros em Resultados levam de 2 a 9 segundos, até o Postgres refazer a estatística. O conserto é uma migration pequena, que pede o "pode" para a nuvem, antes da segunda academia. O piloto, sozinho no banco, não é atingido: as páginas abriram em até 0,55 segundo, e a primeira vez, em até 1,2.
- **Duas pessoas no mesmo instante:** ver F6.
- A lista olha 7 dias. A aula esquecida há mais tempo continua em Frequência, escolhendo o dia, até 30 dias atrás.
- Não provado em aparelho de verdade, com leitor de tela real nem na nuvem.
