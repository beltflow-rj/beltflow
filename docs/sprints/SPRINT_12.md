# Sprint 12 — Os números de antes

> 24/12/2026. Plano aprovado pelo fundador com todas as recomendações: `docs/sprints/SPRINT_12_PLAN.md`. Migration `20270101001700_reported_baselines.sql`.

## O que entrou
Em **Resultados → Informar os números de antes**, o dono ou o administrador copia a folha da conversa com o mestre: frequência, inadimplência (em % ou "12 de 80"), alunos ativos, quantos saíram, matrículas e horas de administração por semana. Tudo é opcional.

- Cada número aparece no cartão do indicador como **"Antes, informado pela academia"**, com o período e de onde saiu, numa caixa separada. O medido pelo BeltFlow, quando existe, continua onde estava.
- **Não informado continua "sem dados".** Zero informado é zero.
- **Horas de administração** têm cartão próprio, com o antes e o "Com o BeltFlow", as duas digitadas. A data da segunda é a do dia em que ela mudou.
- **Duas pessoas com a folha aberta:** quem abriu antes não grava por cima; a tela pede para recarregar.
- Entra na exportação (`numeros-de-antes.csv`), na exclusão da academia e no Histórico, onde o texto livre aparece só como alterado.
- **A folha impressa do mestre** ganhou "Mensalidades que venceram no mês: quantas": sem o total, a inadimplência por quantidade não fecha.

## Verificação
- Banco: 4.711 asserções em 67 arquivos, sem falha; 60 só desta tabela. 21 sabotagens novas, todas pegas. 287 mutações, 0 escapam.
- 5.125 unitários, lint, tipos e build. Jornada completa no computador e no celular simulado: erro, salvar, comparar, conflito, academia suspensa e apagar; outra academia não lê.
- **Revisão separada, só de leitura:** nenhum achado alto; 6 médios e 4 baixos, todos corrigidos. Entre eles: salvar por cima da folha de outra pessoa, e a folha que continuava preenchida depois de apagar.

## Limites
- Um período e uma origem para a folha inteira, não um para cada número.
- A inadimplência em quantidade não é a mesma conta do BeltFlow, que usa o valor em reais. O cartão diz isso.
- "Alunos ativos" sozinho fica só na folha; nos Resultados ele aparece junto com quantos saíram.
- Não provado na nuvem nem em aparelhos de verdade. Capturas em `docs/sprints/sprint-12/captures/`, com a Academia Demo.
