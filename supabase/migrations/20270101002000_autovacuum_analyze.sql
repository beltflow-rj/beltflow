-- =============================================================================
-- BeltFlow — A estatística conhece a academia nova em um minuto (25/12/2026)
--
-- O Postgres escolhe como ler cada tabela pela estatística dela, e o autovacuum só a refaz depois que 10%
-- da tabela muda. Num banco que já tem outras academias, a que acaba de chegar é menos do que isso: por
-- semanas, o Postgres acha que ela tem uma linha só, e percorre a academia inteira para cada aluno. Com
-- 300 a 500 alunos novos, Turmas, Financeiro e os registros de Resultados levavam de 2 a 9 segundos
-- (docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md).
--
-- Aqui o limite deixa de ser uma porcentagem e passa a ser um número de linhas. A planilha importada, ou
-- alguns dias de chamada, já refazem a estatística na próxima volta do autovacuum, que é a cada minuto. O
-- custo não cresce com a tabela: o analyze lê uma amostra de tamanho fixo.
--
-- Não destrutiva: nenhum dado, permissão ou função muda. Para voltar atrás, `alter table ... reset (...)`.
-- =============================================================================

alter table public.students
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
alter table public.class_enrollments
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
alter table public.student_subscriptions
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
alter table public.invoices
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
alter table public.class_sessions
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
-- A maior de todas, e a que mais recebe linhas: uma por aluno em cada aula.
alter table public.attendance
  set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 1000);
