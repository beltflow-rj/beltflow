-- A estatística conhece a academia nova em um minuto (migration 20270101002000_autovacuum_analyze.sql).
-- Sem estes limites, a academia que chega depois de outras fica semanas com as telas principais lentas. Quem
-- recriar uma destas tabelas, ou criar outra que cresça com os alunos, confere esta lista.
begin;
select plan(2);

select is(
  (select string_agg(format('%s %s', c.relname, array_to_string(c.reloptions, ' ')), E'\n' order by c.relname::text collate "C")
   from pg_class c
   where c.relnamespace = 'public'::regnamespace and array_to_string(c.reloptions, ' ') like '%autovacuum%'),
  concat_ws(E'\n',
    'attendance autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=1000',
    'class_enrollments autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=100',
    'class_sessions autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=100',
    'invoices autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=100',
    'student_subscriptions autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=100',
    'students autovacuum_analyze_scale_factor=0 autovacuum_analyze_threshold=100'),
  'as seis tabelas que crescem com os alunos refazem a estatística por número de linhas, e só elas'
);

select is(current_setting('autovacuum'), 'on', 'o autovacuum está ligado: sem ele, os limites não valem nada');

select * from finish();
rollback;
