# As telas depois de um ano de aulas (28/12/2026)

> Medido neste computador, numa pilha separada e com dados fictícios: 300 alunos, 10 turmas todos os dias, 3.650 aulas, 109.500 presenças e uns 3.000 pagamentos, com a estatística do banco em dia. A nuvem não foi medida.

**Achado:** a **Visão geral** e **Sua semana** levavam **2 segundos, sempre**. As outras 18 telas do dono, até 0,8.

**Causa:** para contar as presenças da semana, uma consulta só filtrava pela data da aula. O banco cruzava as 109 mil presenças da academia com as aulas para ficar com umas 2 mil.

**Conserto, sem migration** (`src/lib/data/week.ts`): primeiro as aulas do período, que são dezenas, e depois só as presenças delas, pela chave que já existe.

| Tela | Antes | Depois |
|---|---|---|
| Visão geral | 2,0 s | 0,3 s |
| Sua semana | 1,9 s | 0,3 s |

**Regra para as próximas leituras:** presença se lê pela aula ou pelo aluno, nunca pela academia inteira com a data no fim.

**Não medido:** o portal do aluno, as telas do professor e dois ou mais anos.
