# Por que a segunda academia ficaria lenta (25/12/2026)

> Achado por um agente que mediu o app como ele fica quando uma academia nova entra num banco que **já tem outras**. **O piloto não é atingido:** sozinho no banco, as páginas abriram em até 0,55 segundo (a primeira vez, até 1,2).

**Causa:** o Postgres escolhe como ler cada tabela pela estatística dela, e só refaz essa estatística depois que **10% da tabela muda**. A academia que chega depois de outras é menos do que isso. Por semanas, o banco acha que ela tem uma linha só e, para cada aluno, percorre a academia inteira.

**Conserto:** a migration `20270101002000_autovacuum_analyze.sql` troca a porcentagem por um número de linhas, nas seis tabelas que crescem com os alunos: 100 em `students`, `class_enrollments`, `student_subscriptions`, `invoices` e `class_sessions`, e 1.000 em `attendance`. A estatística se refaz em cerca de um minuto. Nenhum dado, permissão ou função muda.

## O que foi medido
Numa cópia isolada do banco, com dados fictícios, a mesma academia nova com e sem a migration. Leituras do app de verdade, cada uma numa conexão nova, 75 segundos depois de a academia chegar:

| Leitura | 300 alunos, sem | 300, com | 500 alunos, sem | 500, com |
|---|---|---|---|---|
| Registros da frequência, em Resultados | 4,0 s | 0,3 s | **15,8 s** (o banco corta em 8 s numa consulta só) | 0,5 s |
| Buscar uma mensalidade pelo nome | 0,1 s | 0,1 s | 3,9 s | 0,1 s |
| Turmas | 0,1 s | 0,1 s | 2,9 s | 0,1 s |
| Mensalidades do mês | 0,1 s | 0,1 s | 2,2 s | 0,1 s |
| Conferência antes de gerar | 0,1 s | 0,1 s | 1,9 s | 0,1 s |
| Aulas de hoje, em Frequência | 0,1 s | 0,1 s | 1,5 s | 0,1 s |

A de 300 alunos entrou num banco com 15 academias e 2.060 alunos: ali ela já passa de 10% da tabela de alunos, e o Postgres se corrige sozinho em quase tudo, menos na frequência, que é a maior tabela. A de 500 entrou num banco com 34 academias e 5.400 alunos, e sem a migration nada se corrige.

- As linhas devolvidas são as mesmas nos dois casos.
- Logo depois da planilha, no primeiro minuto, as telas ainda demoram: a estatística só muda na próxima volta do autovacuum, que é a cada minuto.
- **Custo:** refazer a estatística lê uma amostra de tamanho fixo, e não a tabela inteira. O custo na nuvem não foi medido.

## O primeiro minuto, no Financeiro (27/12/2026)

O piloto **também era atingido**, só no primeiro minuto depois de importar a planilha: no GitHub, com 500 alunos recém-criados num banco quase só com a Academia Demo, o Financeiro passou dos 8 segundos e virou tela de erro (PR #90).

- **Onde ia o tempo:** 98% em contar o total, e não em ler. O `!inner` fazia o Postgres cruzar mensalidades, alunos e planos outra vez só para contar, cada um com todos.
- **Conserto, sem migration:** as listas longas do Financeiro e do Caixa pedem o aluno e o plano sem `!inner`. Toda mensalidade tem os dois, então as linhas são as mesmas, e o total continua. "Alunos sem plano" passou a separar no app.
- **Medido no mesmo estado ruim, 500 alunos:** as quatro consultas foram de 1,0 a 1,2 segundo para 0,02 a 0,04.
- O teste em `tests/unit/finance-dal.test.ts` acusa um `!inner` sem filtro no Financeiro.

**As outras telas, medidas em 28/12/2026:** 30 telas do dono, com 500 alunos e 10 turmas recém-criados e a estatística parada de propósito. Só uma consulta ainda era ruim, a dos matriculados de cada turma, e com o mesmo conserto (quem conta se separa no app) nenhuma passa de 0,2 segundo no banco:

| Tela | Antes | Depois |
|---|---|---|
| Visão geral | 2,6 s | 0,3 s |
| Frequência | 2,0 s | 0,2 s |

Medido neste computador, que é mais rápido que a máquina do GitHub. Não foi medido com um ano de presenças, em que Resultados pesa mais: essa academia já tem a estatística em dia.

## O que não fazer
- `plan_cache_mode = force_generic_plan` no banco inteiro: conserta a academia nova e deixa a antiga de 250 alunos dez vezes mais lenta em "Ainda não vieram".
- Tirar a contagem exata, em vez do cruzamento dentro dela, também resolve a maior parte, mas, sem o total, `fetchAllRows` para na primeira página incompleta: num projeto com `max_rows` menor que 1.000, a lista sairia cortada sem aviso (`src/lib/paging.ts`).

## Para medir de novo
Os roteiros não entraram no repositório, porque montam o banco com nomes de tabelas de hoje. O caminho: um banco criado a partir do molde (`node scripts/db-clones.mjs template`), 15 a 34 academias com um ano de aulas, `vacuum analyze`, a academia nova sem analyze, e as leituras de `src/lib/data` por um PostgREST temporário com o limite de 8 segundos.
