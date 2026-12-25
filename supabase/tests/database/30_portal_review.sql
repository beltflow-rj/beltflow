-- Sprint 07a: correções das revisões de segurança e de banco (migration 20261226000300). Cada
-- correção com o ataque exato que ela fecha:
--   R1  ninguém confere o próprio vínculo, nem antes de ligar a conta (e-mail do cadastro); o
--       aceite apaga as conferências feitas pela própria conta; a visibilidade ignora a
--       conferência feita pela própria conta ligada;
--   R1b a variante "revogar o próprio acesso, conferir e convidar de novo";
--   R2  quem criou o convite não o aceita (o dono troca o e-mail do aluno adulto pelo próprio);
--   R3  trocar o e-mail do cadastro (aluno ou responsável) desliga a conta; conferir de novo não
--       devolve o acesso à conta antiga;
--   R4  revogar o acesso do responsável apaga a conferência (o convite novo exige conferir de novo);
--   R5  verify_guardian_link e revoke_portal_invitation: 'not_found' para quem é de outra academia;
--   R6  frequência só do período recente (o período do app passa);
--   R7  certificado (lista, PDF e logo) de graduação anulada some do portal;
--   R8  o professor que é pai (ou o próprio aluno) sem conta ligada não decide: cannot_graduate_self;
--   R9  create_portal_invitation devolve expires_at (30 dias);
--   R10 índice da policy do logo.
-- Cada academia, usuário, aluno e responsável nasce aqui; nada depende do seed.
begin;
select plan(56);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'p30.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p30.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'p30.aprovador.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'p30.profpai.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p30.dono.b@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000001', 'p30.aluno@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000002', 'p30.resp@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Revisão A', 'p30-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Revisão B', 'p30-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{graduation.approve}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');
insert into public.instructors (academy_id, full_name, belt, degree, membership_id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aprovadora Revisão', 'black', 1, 'a1000000-0000-4000-8000-000000000003'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Professor Pai', 'black', 2, 'a1000000-0000-4000-8000-000000000005');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table t_tokens (name text primary key, token text) on commit drop;
grant all on t_tokens to authenticated, anon;
create function pg_temp.tok(p text) returns text language sql stable as $$ select token from t_tokens where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
create function pg_temp.today() returns date language sql stable as $$ select val::date from vals where name = 'today' $$;
create function pg_temp.level(p_track public.belt_track, p_belt public.belt_color) returns uuid language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = p_track and l.belt = p_belt $$;
insert into ids values
  ('a_white', pg_temp.level('adults', 'white')), ('a_blue', pg_temp.level('adults', 'blue')),
  ('k_grey_white', pg_temp.level('kids', 'grey_white')), ('k_grey', pg_temp.level('kids', 'grey'));
-- Quantos alunos a conta da sessão vê no portal (a linha pendente não conta).
create function pg_temp.seen() returns int language sql as $$
  select count(*)::int from public.portal_contexts() where student_id is not null $$;

insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version) values
  ('c3000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Um', pg_temp.today() - interval '9 years',
   null, 'active', 1, 'v1'),
  ('c3000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulta Revisão', pg_temp.today() - interval '30 years',
   'p30.aluno@beltflow.test', 'active', 2, 'v1'),
  ('c3000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Outro Adulto', pg_temp.today() - interval '40 years',
   'p30.outro@beltflow.test', 'active', 3, 'v1'),
  ('c3000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Professor Aluno', pg_temp.today() - interval '35 years',
   'p30.profpai.a@beltflow.test', 'active', 4, 'v1'),
  ('c3000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Filho do Professor', pg_temp.today() - interval '8 years',
   null, 'active', 5, 'v1');

-- Responsáveis de A, nenhum com conta ligada.
insert into public.guardians (id, academy_id, full_name, email) values
  ('e3000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Dono como Responsável', 'p30.dono.a@beltflow.test'),
  ('e3000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Admin como Responsável', 'p30.admin.a@beltflow.test'),
  ('e3000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Responsável Legítimo', 'p30.resp@beltflow.test'),
  ('e3000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Professor como Pai', 'p30.profpai.a@beltflow.test');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'father', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000002', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003', 'other', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c3000000-0000-4000-8000-000000000005', 'e3000000-0000-4000-8000-000000000004', 'father', true);

-- R1. Conferir antes de ligar a conta ----------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001') $$,
  'P0001', 'cannot_verify_own_link', 'R1.1: o dono não confere o vínculo do cadastro com o e-mail dele, nem antes de ligar a conta');
reset role;
-- Conferência pela própria conta feita antes da correção (dado legado): o aceite apaga.
update public.student_guardians set verified_by = '11111111-1111-4111-8111-111111111111', verified_at = now()
where student_id = 'c3000000-0000-4000-8000-000000000001' and guardian_id = 'e3000000-0000-4000-8000-000000000001';
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
insert into t_tokens select 'g_dono', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000001');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.accept_portal_invitation(pg_temp.tok('g_dono'), 'termos-v1'), 'p30-a', 'R1.2: o dono aceita o convite que o admin criou');
reset role;
select ok((select verified_at is null and verified_by is null from public.student_guardians
           where student_id = 'c3000000-0000-4000-8000-000000000001' and guardian_id = 'e3000000-0000-4000-8000-000000000001'),
  'R1.3: o aceite apaga a conferência feita pela própria conta');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.seen(), 0, 'R1.4: conferido antes de ligar e depois aceito: o dono não vê o filho');
reset role;
-- Mesmo que a conferência pela própria conta volte a existir, ela não vale.
update public.student_guardians set verified_by = '11111111-1111-4111-8111-111111111111', verified_at = now()
where student_id = 'c3000000-0000-4000-8000-000000000001' and guardian_id = 'e3000000-0000-4000-8000-000000000001';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.seen(), 0, 'R1.5: a conferência feita pela própria conta ligada não dá visibilidade');
select throws_ok($$ select * from public.portal_overview('p30-a', 'c3000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'R1.6: e o início do filho dá not_found');
reset role;
update public.student_guardians set verified_by = null, verified_at = null
where student_id = 'c3000000-0000-4000-8000-000000000001' and guardian_id = 'e3000000-0000-4000-8000-000000000001';
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001') $$,
  'R1.7: outra pessoa da academia (o admin) confere o vínculo do dono');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.seen(), 1, 'R1.8: conferido por outra pessoa, o dono vê o filho (o caminho legítimo continua)');
reset role;

-- R1b. Revogar o próprio acesso, conferir e convidar de novo -----------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'g_admin', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000002');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is(public.accept_portal_invitation(pg_temp.tok('g_admin'), 'termos-v1'), 'p30-a', 'R1b.1: o admin aceita o convite do dono (vínculo não conferido)');
select lives_ok($$ select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000002') $$,
  'R1b.2: o admin revoga o próprio acesso (a conta sai do cadastro)');
select throws_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000002') $$,
  'P0001', 'cannot_verify_own_link', 'R1b.3: sem a conta ligada, o admin continua sem conferir o próprio vínculo (e-mail do cadastro)');
insert into t_tokens select 'g_admin2', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('g_admin2'), 'termos-v1') $$, 'P0001', 'portal_invitation_own',
  'R1b.4: e não aceita o convite que ele mesmo criou');
select is(pg_temp.seen(), 0, 'R1b.5: o admin não vê a criança');
reset role;

-- R2. Quem criou o convite não o aceita ---------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_student('c3000000-0000-4000-8000-000000000003', 'Outro Adulto', (pg_temp.today() - interval '40 years')::date,
  'p30.dono.a@beltflow.test', null, null, null, null);
insert into t_tokens select 's_outro', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c3000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('s_outro'), 'termos-v1') $$, 'P0001', 'portal_invitation_own',
  'R2.1: o dono troca o e-mail do aluno adulto pelo dele, convida e não consegue aceitar');
reset role;
select is((select profile_id from public.students where id = 'c3000000-0000-4000-8000-000000000003'), null,
  'R2.2: a ficha do aluno continua sem conta');

-- R3, R6, R7. O aluno adulto com conta: frequência, certificado anulado e troca de e-mail -------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 's_adulta', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c3000000-0000-4000-8000-000000000002');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is(public.accept_portal_invitation(pg_temp.tok('s_adulta'), 'termos-v1'), 'p30-a', 'R3.1: a aluna adulta aceita');
select is(pg_temp.seen(), 1, 'R3.2: e vê a si mesma');

-- R6. Período da frequência.
select throws_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  pg_temp.today() - 400, pg_temp.today() - 330) $$, 'P0001', 'invalid_period', 'R6.1: período antigo (um ano atrás) recusado');
select throws_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  pg_temp.today() - 92, pg_temp.today() - 2) $$, 'P0001', 'invalid_period', 'R6.2: começo antes de hoje-91 recusado');
select throws_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  pg_temp.today() - 10, pg_temp.today() + 2) $$, 'P0001', 'invalid_period', 'R6.3: fim depois de amanhã recusado');
select lives_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  (now() at time zone 'America/Noronha')::date - 90, (now() at time zone 'America/Noronha')::date) $$,
  'R6.4: o período do app (hoje em Noronha e 90 dias antes) passa');
select lives_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  pg_temp.today() - 91, pg_temp.today() - 1) $$, 'R6.5: a borda de 91 dias antes passa (fuso a leste)');
select lives_ok($$ select * from public.portal_attendance('p30-a', 'c3000000-0000-4000-8000-000000000002',
  pg_temp.today() - 89, pg_temp.today() + 1) $$, 'R6.6: a borda de amanhã passa (fuso de Noronha à noite)');
reset role;

-- R7. Certificado de graduação anulada (com logo no modelo).
insert into vals values ('logo', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f.png');
insert into public.certificate_settings (academy_id, version, logo_path)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 2, (select val from vals where name = 'logo'));
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select public.confirm_starting_belt('c3000000-0000-4000-8000-000000000002', pg_temp.id('a_white'), 0::smallint,
  pg_temp.today() - 800, null, null, null, 'Faixa conferida no tatame, teste da revisão');
insert into ids select 'g_adulta', public.approve_graduation('c3000000-0000-4000-8000-000000000002', pg_temp.id('a_blue'), 0::smallint,
  pg_temp.today() - 1, null, null, 'Graduação de teste da revisão fora dos critérios');
insert into ids select 'c_adulta', public.issue_certificate(pg_temp.id('g_adulta'), gen_random_uuid(), 1);
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.portal_certificates('p30-a', 'c3000000-0000-4000-8000-000000000002')), 1,
  'R7.1: antes da anulação o certificado aparece');
select ok(private.portal_can_read_certificate_logo((select val from vals where name = 'logo')),
  'R7.2: e o logo do certificado é legível pela aluna');
reset role;
-- Graduação anulada com o certificado ainda ativo (escrita direta; o void_graduation cancela os
-- dois juntos, então o portal precisa do filtro da graduação como segunda barreira). Sem conta na
-- sessão, como a manutenção.
select set_config('request.jwt.claims', '', true);
update public.graduations set voided_by = '33333333-3333-4333-8333-333333333333', voided_at = now(),
  void_reason = 'Anulada direto no teste da revisão', voider_name = 'Aprovadora Revisão'
where id = pg_temp.id('g_adulta');
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is_empty($$ select * from public.portal_certificates('p30-a', 'c3000000-0000-4000-8000-000000000002') $$,
  'R7.3: certificado de graduação anulada some da lista');
select throws_ok($$ select * from public.portal_certificate_snapshot('p30-a', pg_temp.id('c_adulta')) $$, 'P0001', 'not_found',
  'R7.4: e o PDF dele dá not_found');
select ok(not private.portal_can_read_certificate_logo((select val from vals where name = 'logo')),
  'R7.5: e o logo dele deixa de ser legível pelo portal');
reset role;

-- R3. Trocar o e-mail do aluno desliga a conta.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_student('c3000000-0000-4000-8000-000000000002', 'Adulta Revisão', (pg_temp.today() - interval '30 years')::date,
  'p30.aluno.novo@beltflow.test', null, null, null, null);
reset role;
select is((select profile_id from public.students where id = 'c3000000-0000-4000-8000-000000000002'), null,
  'R3.3: trocar o e-mail do aluno desliga a conta');
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is_empty($$ select * from public.portal_contexts() $$, 'R3.4: e a conta antiga perde o acesso na hora');
reset role;

-- R3. Trocar o e-mail do responsável desliga a conta; conferir de novo não devolve o acesso.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'g_resp', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000003');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select public.accept_portal_invitation(pg_temp.tok('g_resp'), 'termos-v1');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is(pg_temp.seen(), 1, 'R3.5: o responsável conferido vê a criança');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_guardian('e3000000-0000-4000-8000-000000000003', 'Responsável Legítimo', 'p30.resp.novo@beltflow.test', null);
reset role;
select ok((select profile_id is null from public.guardians where id = 'e3000000-0000-4000-8000-000000000003')
          and (select verified_at is null from public.student_guardians where guardian_id = 'e3000000-0000-4000-8000-000000000003'),
  'R3.6: trocar o e-mail do responsável desliga a conta e apaga a conferência');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003') $$,
  'R3.7: a academia confere o vínculo de novo (o cadastro agora é de outra pessoa)');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is(pg_temp.seen(), 0, 'R3.8: conferir de novo não devolve o acesso à conta do e-mail antigo');
reset role;

-- R4. Revogar o acesso apaga a conferência ------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_guardian('e3000000-0000-4000-8000-000000000003', 'Responsável Legítimo', 'p30.resp@beltflow.test', null);
insert into t_tokens select 'g_resp2', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000003');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select public.accept_portal_invitation(pg_temp.tok('g_resp2'), 'termos-v1');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is(pg_temp.seen(), 1, 'R4.1: de volta, convidado e conferido, o responsável vê a criança');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000003');
reset role;
select is((select count(*)::int from public.student_guardians where guardian_id = 'e3000000-0000-4000-8000-000000000003'
           and verified_at is not null), 0, 'R4.2: revogar o acesso apaga a conferência dos vínculos do responsável');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'g_resp3', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000003');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select public.accept_portal_invitation(pg_temp.tok('g_resp3'), 'termos-v1');
select is(pg_temp.seen(), 0, 'R4.3: um convite novo depois da revogação exige conferir de novo');
reset role;

-- R5. not_found para quem é de outra academia ---------------------------------------------------
insert into ids select 'inv_pend', i.id from public.portal_invitations i
where i.guardian_id = 'e3000000-0000-4000-8000-000000000002' and i.accepted_at is null and i.revoked_at is null;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.revoke_portal_invitation(pg_temp.id('inv_pend')) $$, 'P0001', 'not_found',
  'R5.1: o dono de B, com o UUID do convite pendente de A, recebe not_found');
select throws_ok($$ select public.revoke_portal_invitation(gen_random_uuid()) $$, 'P0001', 'not_found',
  'R5.2: a mesma resposta de um UUID que não existe');
select throws_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003') $$,
  'P0001', 'not_found', 'R5.3: o dono de B, conferindo um vínculo de A, recebe not_found');
select throws_ok($$ select public.verify_guardian_link(gen_random_uuid(), 'e3000000-0000-4000-8000-000000000003') $$,
  'P0001', 'not_found', 'R5.4: a mesma resposta de um aluno que não existe');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.verify_guardian_link('c3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003') $$,
  'P0001', 'forbidden', 'R5.5: o professor da própria academia continua recebendo forbidden');
select throws_ok($$ select public.revoke_portal_invitation(pg_temp.id('inv_pend')) $$, 'P0001', 'forbidden',
  'R5.6: idem para revogar o convite');
reset role;

-- R8. O professor que é pai (ou o próprio aluno) sem conta ligada -------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.confirm_starting_belt('c3000000-0000-4000-8000-000000000004', pg_temp.id('a_white'), 0::smallint,
  pg_temp.today() - 400, null, null, null, 'Faixa conferida no tatame, teste da revisão') $$, 'P0001', 'cannot_graduate_self',
  'R8.1: o professor não confirma a própria faixa pelo cadastro de aluno com o e-mail dele (sem conta ligada)');
select throws_ok($$ select public.confirm_starting_belt('c3000000-0000-4000-8000-000000000005', pg_temp.id('k_grey_white'), 0::smallint,
  pg_temp.today() - 400, null, null, null, 'Faixa conferida no tatame, teste da revisão') $$, 'P0001', 'cannot_graduate_self',
  'R8.2: o professor pai, sem conta ligada ao portal, não confirma a faixa do filho');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select public.confirm_starting_belt('c3000000-0000-4000-8000-000000000005', pg_temp.id('k_grey_white'), 0::smallint,
  pg_temp.today() - 400, null, null, null, 'Faixa conferida no tatame, teste da revisão');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.approve_graduation('c3000000-0000-4000-8000-000000000005', pg_temp.id('k_grey'), 0::smallint,
  pg_temp.today() - 3, null, null, 'Graduação de teste da revisão fora dos critérios') $$, 'P0001', 'cannot_graduate_self',
  'R8.3: o professor pai não aprova a graduação do filho');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'g_filho', public.approve_graduation('c3000000-0000-4000-8000-000000000005', pg_temp.id('k_grey'), 0::smallint,
  pg_temp.today() - 3, null, null, 'Graduação de teste da revisão fora dos critérios');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_filho'), gen_random_uuid(), 1) $$, 'P0001', 'cannot_graduate_self',
  'R8.4: o professor pai não emite o certificado do filho');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 3, 1), 0,
  'R8.5: o lote do dia pula o filho do professor');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ select public.issue_certificate(pg_temp.id('g_filho'), gen_random_uuid(), 1) $$,
  'R8.6: outra aprovadora emite o certificado normalmente');
reset role;

-- R9. Convite com a validade na resposta --------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into vals select 'expires', expires_at::text from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e3000000-0000-4000-8000-000000000004');
reset role;
select ok((select val::timestamptz between now() + interval '30 days' - interval '1 minute' and now() + interval '30 days'
           from vals where name = 'expires'), 'R9.1: create_portal_invitation devolve expires_at = agora + 30 dias');
select is((select val::timestamptz from vals where name = 'expires'),
          (select expires_at from public.portal_invitations where guardian_id = 'e3000000-0000-4000-8000-000000000004'),
  'R9.2: a validade devolvida é a gravada');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[4:]) x from pg_proc where proname = 'create_portal_invitation') y),
  'expires_at,invitation_id,token', 'R9.3: o convite devolve exatamente invitation_id, token e expires_at');
select ok(has_function_privilege('authenticated', 'public.create_portal_invitation(uuid, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.create_portal_invitation(uuid, text, uuid)', 'execute'),
  'R9.4: a função recriada mantém o grant (authenticated sim, anon não)');

-- R3 (exceção). O UPDATE que muda o e-mail e a conta juntos (só o seed e a manutenção) mantém a
-- conta nova; trocar só o e-mail continua desligando (R3.3 e R3.6).
select set_config('request.jwt.claims', '', true);
update public.students set email = 'p30.aluno@beltflow.test', profile_id = '70000000-0000-4000-8000-000000000001'
where id = 'c3000000-0000-4000-8000-000000000002';
select is((select profile_id from public.students where id = 'c3000000-0000-4000-8000-000000000002'),
  '70000000-0000-4000-8000-000000000001'::uuid, 'R3.9: e-mail e conta do aluno trocados juntos: a conta nova fica');
update public.guardians set email = 'p30.aluno@beltflow.test', profile_id = '70000000-0000-4000-8000-000000000001'
where id = 'e3000000-0000-4000-8000-000000000004';
select is((select profile_id from public.guardians where id = 'e3000000-0000-4000-8000-000000000004'),
  '70000000-0000-4000-8000-000000000001'::uuid, 'R3.10: idem no responsável');

-- R10. Índice da policy do logo -----------------------------------------------------------------
select ok((select indexdef ~ '\(snapshot ->> ''logo_path''::text\)' and indexdef ~ 'WHERE \(revoked_at IS NULL\)'
           from pg_indexes where indexname = 'certificates_logo_path_idx'),
  'R10.1: índice parcial por snapshot->>''logo_path'' nos certificados ativos');

select * from finish();
rollback;
