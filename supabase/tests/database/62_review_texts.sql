-- Revisão geral antes do piloto (22/12/2026): os textos que dependem de mais de uma frente
-- (migration 20270101001200_review_texts.sql).
-- A. Histórico: aula reaberta, exclusão a pedido, parentesco corrigido e planilha que completa cadastros.
-- B. O que já era dito continua igual. C. Versões do aviso de privacidade do site. D. Quem executa.
begin;
select plan(21);

create function pg_temp.said(p_entity text, p_action text, p_old jsonb, p_new jsonb) returns text
language sql stable as $$ select private.audit_action_text(p_entity, p_action, p_old, p_new) $$;

-- A. Frases novas -----------------------------------------------------------------------------
select is(pg_temp.said('class_sessions', 'update', '{"status": "cancelled"}', '{"status": "open"}'),
  'reabriu uma aula cancelada', 'A1: aula cancelada que voltou');
select is(pg_temp.said('students', 'delete', null, null),
  'apagou os dados de um aluno a pedido', 'A2: a linha sem conteúdo da exclusão a pedido');
select is(pg_temp.said('student_guardians', 'update',
    '{"relationship": "mother", "is_legal_guardian": true}', '{"relationship": "other", "is_legal_guardian": true}'),
  'corrigiu o parentesco de um responsável', 'A3: parentesco');
select is(pg_temp.said('student_guardians', 'update',
    '{"relationship": "other", "is_legal_guardian": false}', '{"relationship": "other", "is_legal_guardian": true}'),
  'corrigiu o parentesco de um responsável', 'A4: só a marca de responsável legal');
select is(pg_temp.said('student_imports', 'insert', null,
    '{"created_count": 0, "inactive_minor_count": 0, "completed_count": 4}'),
  'completou 4 cadastros com uma planilha', 'A5: planilha reenviada que só completa');
select is(pg_temp.said('student_imports', 'insert', null,
    '{"created_count": 1, "inactive_minor_count": 0, "completed_count": 1}'),
  'importou 1 aluno e completou 1 cadastro com uma planilha', 'A6: os dois, no singular');
select is(pg_temp.said('student_imports', 'insert', null,
    '{"created_count": 20, "inactive_minor_count": 2, "completed_count": 3}'),
  'importou 22 alunos e completou 3 cadastros com uma planilha', 'A7: os dois, no plural');

-- B. O que não muda ---------------------------------------------------------------------------
select is(pg_temp.said('class_sessions', 'insert', null, '{"status": "open"}'), 'abriu uma aula', 'B1: aula aberta');
select is(pg_temp.said('class_sessions', 'update', '{"status": "open"}', '{"status": "cancelled"}'),
  'cancelou uma aula', 'B2: aula cancelada');
select is(pg_temp.said('class_sessions', 'update', '{"status": "open"}', '{"status": "closed"}'),
  'fechou a chamada de uma aula', 'B3: chamada fechada');
select is(pg_temp.said('class_sessions', 'update', '{"status": "open", "instructor_id": "a"}', '{"status": "open", "instructor_id": "b"}'),
  'alterou uma aula', 'B4: outra mudança numa aula aberta não é reabertura');
select is(pg_temp.said('student_guardians', 'update',
    '{"relationship": "mother", "is_legal_guardian": true, "verified_at": null}',
    '{"relationship": "mother", "is_legal_guardian": true, "verified_at": "2027-01-10T12:00:00Z"}'),
  'confirmou o vínculo de um responsável', 'B5: a conferência do vínculo');
select is(pg_temp.said('student_guardians', 'insert', null, '{"relationship": "mother", "is_legal_guardian": true}'),
  'vinculou um responsável a um aluno', 'B6: o vínculo novo');
select is(pg_temp.said('students', 'delete', '{"full_name": "x"}', null),
  'apagou um aluno', 'B7: apagar com conteúdo não é a exclusão a pedido');
select is(pg_temp.said('student_imports', 'insert', null, '{"created_count": 3, "inactive_minor_count": 2}'),
  'importou 5 alunos de uma planilha', 'B8: importação de antes, sem a contagem de completados');
select is(pg_temp.said('student_imports', 'insert', null, '{"created_count": 1, "inactive_minor_count": 0}'),
  'importou 1 aluno de uma planilha', 'B9: no singular');
select is(pg_temp.said('student_imports', 'insert', null, '{"created_count": 0, "inactive_minor_count": 0}'),
  'importou 0 alunos de uma planilha', 'B10: planilha que não criou nada');

-- C. Aviso de privacidade do site -------------------------------------------------------------
select ok('2026-12-site-provisorio' = any (private.site_consent_versions()),
  'C1: a versão antiga continua valendo para os pedidos que a aceitaram');
select ok('2026-12-site-provisorio-2' = any (private.site_consent_versions()), 'C2: a versão nova é aceita');

-- D. Quem executa -----------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'private.audit_action_text(text, text, jsonb, jsonb)', 'execute')
      and not has_function_privilege('anon', 'private.audit_action_text(text, text, jsonb, jsonb)', 'execute'),
  'D1: a função dos textos não é da API');
select ok(not has_function_privilege('authenticated', 'private.site_consent_versions()', 'execute')
      and not has_function_privilege('anon', 'private.site_consent_versions()', 'execute'),
  'D2: a lista das versões também não');

select * from finish();
rollback;
