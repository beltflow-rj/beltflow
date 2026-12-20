-- Sprint 07b — correções de UX: "Virou aluno" de criança com o responsável
-- (migration 20261227000500_crm_conversion_guardian).
-- A. Grants e assinatura: só a nova (15 argumentos), do authenticated, SECURITY DEFINER.
-- B. Criança convertida: o aluno, o responsável com o contato do lead e o vínculo de responsável
--    legal nascem na mesma transação; só então o contato do lead é limpo.
-- C. Criança "ativa": nasce Experimental, é vinculada e ativada (histórico de status).
-- D. Recusas (sem responsável, nome, e-mail, telefone, sem contato, vínculo não legal com ativo):
--    nada é criado e o lead continua com o contato.
-- E. Adulto: nada muda (os parâmetros do responsável são ignorados).
-- F. Papéis e G. outra academia.
-- Cada academia, usuário e lead nasce aqui; nada depende do seed.
begin;
select plan(43);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('31111111-1111-4111-8111-111111111111', 'conv.dono.a@beltflow.test');
select tests.create_user('34444444-4444-4444-8444-444444444444', 'conv.admin.a@beltflow.test');
select tests.create_user('35555555-5555-4555-8555-555555555555', 'conv.professor.a@beltflow.test');
select tests.create_user('36666666-6666-4666-8666-666666666666', 'conv.financeiro.a@beltflow.test');
select tests.create_user('32222222-2222-4222-8222-222222222222', 'conv.dono.b@beltflow.test');
insert into public.academies (id, name, slug, status) values
  ('3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Conversão A', 'conv-a', 'active'),
  ('3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Conversão B', 'conv-b', 'active');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('3a000000-0000-4000-8000-000000000001', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '31111111-1111-4111-8111-111111111111', 'owner'),
  ('3a000000-0000-4000-8000-000000000004', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '34444444-4444-4444-8444-444444444444', 'admin'),
  ('3a000000-0000-4000-8000-000000000005', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '35555555-5555-4555-8555-555555555555', 'instructor'),
  ('3a000000-0000-4000-8000-000000000006', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '36666666-6666-4666-8666-666666666666', 'financial'),
  ('3b000000-0000-4000-8000-000000000001', '3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '32222222-2222-4222-8222-222222222222', 'owner');

-- Leads de A (recepção): três crianças, um adulto. B tem uma criança.
insert into public.leads (id, academy_id, full_name, phone, email, source, stage, for_minor, participant_first_name, participant_age) values
  ('3c000000-0000-4000-8000-000000000001', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mae Conversao', '20971000001', 'mae.conv@beltflow.test',
   'walk_in', 'contacted', true, 'Theo', 8),
  ('3c000000-0000-4000-8000-000000000002', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Pai Conversao', '20971000002', null,
   'walk_in', 'contacted', true, 'Lia', 10),
  ('3c000000-0000-4000-8000-000000000003', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Avo Conversao', null, 'avo.conv@beltflow.test',
   'walk_in', 'new', true, 'Rui', 7),
  ('3c000000-0000-4000-8000-000000000004', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulto Conversao', '20971000004', 'adulto.conv@beltflow.test',
   'walk_in', 'contacted', false, null, 30),
  ('3c000000-0000-4000-8000-00000000000b', '3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Mae de B', '20971000009', null,
   'walk_in', 'contacted', true, 'Bia', 9);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- Contagens de A (o B vê nada; os testes leem como superusuário).
create function pg_temp.counts() returns text language sql stable security definer as $$
  select (select count(*) from public.students where academy_id = '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') || '/'
      || (select count(*) from public.guardians where academy_id = '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') || '/'
      || (select count(*) from public.student_guardians where academy_id = '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$;
create function pg_temp.lead_intact(p_id uuid) returns boolean language sql stable security definer as $$
  select stage <> 'converted' and converted_student_id is null and full_name is not null
         and coalesce(phone, email) is not null and participant_first_name is not null
  from public.leads where id = p_id $$;
-- Nascimento de uma criança de 8 anos e de um adulto.
create function pg_temp.kid() returns date language sql stable as $$ select (current_date - interval '8 years')::date $$;

-- A. Grants e assinatura ----------------------------------------------------------------------
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'convert_lead_to_student'), 1,
  'A1: só a assinatura nova de convert_lead_to_student existe');
select ok(has_function_privilege('authenticated', 'public.convert_lead_to_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text, text, text, text, public.guardian_relationship, boolean)', 'execute')
          and not has_function_privilege('anon', 'public.convert_lead_to_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text, text, text, text, public.guardian_relationship, boolean)', 'execute'),
  'A2: a nova assinatura é do authenticated e não do anon');
select ok((select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'convert_lead_to_student'),
  'A3: SECURITY DEFINER com search_path vazio');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A4 (positivo): o anon continua executando public_site depois do revoke em massa');

-- D. Recusas (antes das conversões, para as contagens partirem de zero) --------------------------
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1') $$,
  'P0001', 'lead_conversion_guardian_required', 'D1: criança sem responsável não converte');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', null, true) $$,
  'P0001', 'lead_conversion_guardian_required', 'D2: sem o parentesco não converte');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'M', null, '20971000001', 'mother', true) $$,
  'P0001', 'lead_conversion_invalid_guardian_name', 'D3: nome curto do responsável');
select throws_ok(format($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', %L, null, '20971000001', 'mother', true) $$, 'Mae ' || chr(8238) || 'Conversao'),
  'P0001', 'lead_conversion_invalid_guardian_name', 'D4: nome do responsável com caractere de direção');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', 'nao-e-email', null, 'mother', true) $$,
  'P0001', 'lead_conversion_invalid_guardian_email', 'D5: e-mail do responsável inválido');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '1234', 'mother', true) $$,
  'P0001', 'lead_conversion_invalid_guardian_phone', 'D6: telefone do responsável inválido');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', ' ', '', 'mother', true) $$,
  'P0001', 'lead_conversion_guardian_contact_required', 'D7: responsável sem telefone nem e-mail');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'active', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', 'mother', false) $$,
  'P0001', 'minor_requires_guardian', 'D8: ativo com vínculo que não é de responsável legal é recusado');
reset role;
select is(pg_temp.counts(), '0/0/0', 'D9: nenhuma recusa deixou aluno, responsável ou vínculo (tudo desfeito)');
select ok(pg_temp.lead_intact('3c000000-0000-4000-8000-000000000001'), 'D10: o lead recusado continua com o contato');

-- F. Papéis ---------------------------------------------------------------------------------
select tests.authenticate_as('35555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', 'mother', true) $$,
  'P0001', 'forbidden', 'F1: o professor não converte');
select tests.authenticate_as('36666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', 'mother', true) $$,
  'P0001', 'forbidden', 'F2: o financeiro não converte');
-- O adulto não passa pelo vínculo (que só dono e admin fazem): a recusa é da própria conversão.
select tests.authenticate_as('35555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000004', 'Adulto Conversao', '1990-05-01',
  null, null, 'experimental', null, null, null, 'v1') $$,
  'P0001', 'forbidden', 'F3: o professor não converte nem o adulto');
select tests.authenticate_as('36666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000004', 'Adulto Conversao', '1990-05-01',
  null, null, 'experimental', null, null, null, 'v1') $$,
  'P0001', 'forbidden', 'F4: o financeiro não converte nem o adulto');

-- G. Outra academia -------------------------------------------------------------------------
select tests.authenticate_as('32222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', 'mother', true) $$,
  'P0001', 'not_found', 'G1: o dono de B não converte lead de A (UUID conhecido)');
select is_empty($$ select 1 from public.guardians where academy_id = '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  'G2: o dono de B não lê os responsáveis de A');
reset role;
select is(pg_temp.counts(), '0/0/0', 'G3: papéis recusados e outra academia não criaram nada em A');
select ok(pg_temp.lead_intact('3c000000-0000-4000-8000-000000000001'), 'G4: o lead de A continua com o contato');

-- B. Criança Experimental, convertida pelo dono, responsável legal implícito ----------------------
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
insert into ids select 'theo', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', ' Mae Conversao ', 'Mae.Conv@BeltFlow.test', '20971000001', 'mother', null);
reset role;
select ok((select status = 'experimental' and full_name = 'Theo Conversao' from public.students where id = pg_temp.id('theo')),
  'B1: o aluno nasce Experimental');
select results_eq($$ select g.full_name, g.phone, g.email, sg.relationship::text, sg.is_legal_guardian, g.academy_id
                     from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
                     where sg.student_id = pg_temp.id('theo') $$,
  $$ values ('Mae Conversao'::text, '20971000001'::text, 'mae.conv@beltflow.test'::text, 'mother'::text, true,
             '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) $$,
  'B2: o responsável tem o contato do lead, o parentesco e é responsável legal (padrão)');
select ok(private.has_legal_guardian(pg_temp.id('theo')), 'B3: a criança tem responsável legal');
select ok((select stage = 'converted' and converted_student_id = pg_temp.id('theo') and full_name is null and phone is null
                  and email is null and participant_first_name is null
           from public.leads where id = '3c000000-0000-4000-8000-000000000001'),
  'B4: só depois o contato do lead é limpo');
select is((select count(*)::int from public.lead_events
           where lead_id = '3c000000-0000-4000-8000-000000000001' and to_stage = 'converted'), 1,
  'B5: a conversão fica no histórico do lead');
select is(pg_temp.counts(), '1/1/1', 'B6: um aluno, um responsável, um vínculo');

-- C. Criança "ativa" pelo admin, telefone só ------------------------------------------------------
select tests.authenticate_as('34444444-4444-4444-8444-444444444444');
insert into ids select 'lia', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000002', 'Lia Conversao', pg_temp.kid(),
  null, null, 'active', null, null, null, 'v1', 'Pai Conversao', null, '20971000002', 'father', true);
reset role;
select ok((select status = 'active' from public.students where id = pg_temp.id('lia')), 'C1: o admin converte a criança já ativa');
select results_eq($$ select from_status::text, to_status::text from public.student_status_events
                     where student_id = pg_temp.id('lia') order by changed_at, from_status nulls first $$,
  $$ values (null::text, 'experimental'::text), ('experimental'::text, 'active'::text) $$,
  'C2: nasce Experimental e é ativada depois do vínculo (as regras de sempre)');
select ok((select g.phone = '20971000002' and g.email is null and sg.relationship = 'father' and sg.is_legal_guardian
           from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
           where sg.student_id = pg_temp.id('lia')), 'C3: o responsável com o telefone do lead');
select ok((select stage = 'converted' and phone is null and full_name is null from public.leads
           where id = '3c000000-0000-4000-8000-000000000002'), 'C4: o lead fica sem contato');

-- C'. Criança com e-mail só, responsável editado na tela (avó, "outro") ---------------------------
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
insert into ids select 'rui', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000003', 'Rui Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Avo Conversao Editada', 'avo.conv@beltflow.test', '20971000033', 'grandparent', true);
reset role;
select ok((select g.full_name = 'Avo Conversao Editada' and g.phone = '20971000033' and g.email = 'avo.conv@beltflow.test'
                  and sg.relationship = 'grandparent'
           from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
           where sg.student_id = pg_temp.id('rui')), 'C5: os dados editados na tela valem');
select is(pg_temp.counts(), '3/3/3', 'C6: três crianças, três responsáveis, três vínculos');

-- E. Adulto: nada muda ----------------------------------------------------------------------
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
insert into ids select 'adulto', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000004', 'Adulto Conversao', '1990-05-01',
  'adulto.conv@beltflow.test', '20971000004', 'active', null, null, null, 'v1', 'Nao Usado', null, '20971000044', 'other', true);
reset role;
select ok((select status = 'active' and email = 'adulto.conv@beltflow.test' and phone = '20971000004'
           from public.students where id = pg_temp.id('adulto')), 'E1: o adulto nasce com o próprio contato');
select is_empty($$ select 1 from public.student_guardians where student_id = pg_temp.id('adulto') $$,
  'E2: adulto sem responsável (os parâmetros do responsável são ignorados)');
select is(pg_temp.counts(), '4/3/3', 'E3: nenhum responsável a mais');
select ok((select stage = 'converted' and full_name is null and phone is null and email is null
           from public.leads where id = '3c000000-0000-4000-8000-000000000004'), 'E4: o lead adulto fica sem contato, como antes');
-- A chamada de 10 argumentos (sem o responsável) continua valendo para o adulto.
insert into public.leads (id, academy_id, full_name, phone, source, stage, for_minor, participant_age) values
  ('3c000000-0000-4000-8000-000000000005', '3aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulto Dez', '20971000005', 'walk_in', 'new', false, 40);
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000005', 'Adulto Dez', '1985-01-01',
  null, '20971000005', 'active', null, null, null, 'v1') $$, 'E5: a chamada sem o responsável continua valendo para o adulto');

-- Depois de convertida, a criança não converte de novo.
select throws_ok($$ select public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Theo Conversao', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae Conversao', null, '20971000001', 'mother', true) $$,
  'P0001', 'lead_already_converted', 'E6: converte uma vez só');

-- G'. B converte a própria criança: o responsável nasce em B --------------------------------------
select tests.authenticate_as('32222222-2222-4222-8222-222222222222');
insert into ids select 'bia', public.convert_lead_to_student('3c000000-0000-4000-8000-00000000000b', 'Bia de B', pg_temp.kid(),
  null, null, 'experimental', null, null, null, 'v1', 'Mae de B', null, '20971000009', 'mother', true);
reset role;
select ok((select g.academy_id = '3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and sg.academy_id = '3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
           from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
           where sg.student_id = pg_temp.id('bia')), 'G5: o responsável e o vínculo de B ficam em B');
select is(pg_temp.counts(), '5/3/3', 'G6: a conversão em B não mexe em A');
select tests.authenticate_as('31111111-1111-4111-8111-111111111111');
select is_empty($$ select 1 from public.guardians where academy_id = '3bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'G7: o dono de A não lê o responsável de B');
reset role;

select * from finish();
rollback;
