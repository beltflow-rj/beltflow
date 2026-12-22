-- Revisão geral antes do piloto, frente "alunos" (20270101000900): um responsável por e-mail e o parentesco
-- corrigível. A. O mesmo e-mail na academia é o mesmo responsável. B. A conversão do interessado herda a
-- regra. C. Reenvio: o responsável que o aluno já tem com o mesmo nome volta, sem outro cadastro.
-- D. update_guardian_link: corrige o vínculo, e a conferência e o convite caem. E. O último responsável
-- legal. F. Quem pode, outra academia e academia suspensa. G. Travas e permissões. H. O mesmo nome escrito
-- de outro jeito: o banco responde, e o teste unitário cobra da tela a mesma resposta.
begin;
select plan(70);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'p56.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p56.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'p56.professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'p56.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p56.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'p56.ana@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'p56.caio@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Pessoas A', 'academia-pessoas-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Pessoas B', 'academia-pessoas-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- O vínculo: parentesco, responsável legal e conferido.
create function pg_temp.link(p_student text, p_guardian text) returns text language sql stable security definer as $$
  select concat_ws(' ', sg.relationship::text, case when sg.is_legal_guardian then 'legal' else 'não legal' end,
                   case when sg.verified_at is null then 'a conferir' else 'conferido' end)
  from public.student_guardians sg where sg.student_id = pg_temp.id(p_student) and sg.guardian_id = pg_temp.id(p_guardian) $$;
-- Cadastros de responsável / vínculos da academia A.
create function pg_temp.counts() returns text language sql stable security definer as $$
  select (select count(*) from public.guardians where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') || '/'
      || (select count(*) from public.student_guardians where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$;

-- Cenário: Ana é mãe de Pedro, com o vínculo conferido e conta no portal. João é o irmão. --------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, v.birth, null, null, 'experimental', null, null, null, 'v1')
from (values ('pedro', 'Pedro Souza', (current_date - interval '9 years')::date),
             ('joao', 'João Souza', (current_date - interval '7 years')::date),
             ('lia', 'Lia Prado', (current_date - interval '8 years')::date),
             ('adulto', 'Adulto Prado', '1990-01-01'::date)) as v (n, full_name, birth);
insert into ids select 'ana', public.create_and_link_guardian(pg_temp.id('pedro'), 'Ana Souza', 'p56.ana@beltflow.test', '21988887777', 'mother', true);
select public.verify_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'));
reset role;
update public.guardians set profile_id = '66666666-6666-4666-8666-666666666666' where id = pg_temp.id('ana');

-- A. O mesmo e-mail na academia é o mesmo responsável ----------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'ana_joao', public.create_and_link_guardian(pg_temp.id('joao'), 'Ana P. de Souza', ' P56.Ana@BeltFlow.test ', '21900000000', 'mother', true);
select is(pg_temp.id('ana_joao'), pg_temp.id('ana'), 'A1: no segundo filho, o mesmo e-mail devolve a Ana que já existe');
select results_eq(
  $$ select full_name, phone from public.guardians where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and email = 'p56.ana@beltflow.test' $$,
  $$ values ('Ana Souza', '21988887777') $$, 'A2: um cadastro só com esse e-mail, com o nome e o telefone que já tinha');
select is(pg_temp.link('joao', 'ana'), 'mother legal a conferir', 'A3: o vínculo novo nasce sem conferência');
select is(pg_temp.link('pedro', 'ana'), 'mother legal conferido', 'A4: e o do primeiro filho continua conferido');
select throws_ok($$ select public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', pg_temp.id('ana_joao')) $$,
  'portal_invitation_already_linked', 'A5: a Ana já entra no portal: não há convite novo para dar errado');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from public.portal_contexts() c where c.relation = 'guardian'), 1,
  'A6: antes da conferência, o irmão não aparece no portal');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.verify_guardian_link(pg_temp.id('joao'), pg_temp.id('ana_joao'));
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from public.portal_contexts() c where c.relation = 'guardian'), 2,
  'A7: conferido o vínculo, a mesma conta vê os dois filhos');
reset role;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'bia', public.create_and_link_guardian(pg_temp.id('pedro'), 'Bia Lima', 'p56.bia@beltflow.test', '', 'other', false);
insert into ids select 'bia_joao', public.create_and_link_guardian(pg_temp.id('joao'), 'Bia', 'p56.bia@beltflow.test', '21977776666', 'other', false);
select is(pg_temp.id('bia_joao'), pg_temp.id('bia'), 'A8: sem conta no portal, o cadastro também é reaproveitado');
select results_eq($$ select full_name, phone from public.guardians where id = pg_temp.id('bia') $$,
  $$ values ('Bia Lima', '21977776666') $$, 'A9: o telefone que faltava é preenchido, e o nome não muda');

select throws_ok($$ select public.create_and_link_guardian(pg_temp.id('joao'), 'Pai do João', 'p56.ana@beltflow.test', '21966665555', 'father', true) $$,
  'already_linked', 'A10: outro nome com o e-mail de quem já é responsável deste aluno é recusado');
select is(pg_temp.counts(), '2/4', 'A11: e nada é criado nem mudado de lugar');

insert into ids select 'fone_1', public.create_and_link_guardian(pg_temp.id('pedro'), 'Vó Zélia', '', '2133334444', 'grandparent', false);
insert into ids select 'fone_2', public.create_and_link_guardian(pg_temp.id('joao'), 'Vó Zélia', null, '2133334444', 'grandparent', false);
select isnt(pg_temp.id('fone_2'), pg_temp.id('fone_1'), 'A12: sem e-mail, o cadastro é outro: telefone e nome não identificam a pessoa');

-- Fichas repetidas de antes desta correção: vale a que tem conta; sem conta, a mais antiga.
reset role;
insert into public.guardians (id, academy_id, full_name, email, profile_id, created_at) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Caio Antigo', 'p56.caio@beltflow.test', null, now() - interval '3 days'),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Caio com Conta', 'p56.caio@beltflow.test', '77777777-7777-4777-8777-777777777777', now() - interval '2 days'),
  ('c0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Duda Nova', 'p56.duda@beltflow.test', null, now() - interval '1 day'),
  ('c0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Duda Antiga', 'p56.duda@beltflow.test', null, now() - interval '2 days');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.create_and_link_guardian(pg_temp.id('lia'), 'Caio', 'p56.caio@beltflow.test', '', 'father', true),
  'c0000000-0000-4000-8000-000000000002'::uuid, 'A13: entre duas fichas com o mesmo e-mail, a que tem conta no portal');
select is(public.create_and_link_guardian(pg_temp.id('lia'), 'Duda', 'p56.duda@beltflow.test', '', 'other', false),
  'c0000000-0000-4000-8000-000000000004'::uuid, 'A14: sem conta em nenhuma, a mais antiga');

reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'beto', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Beto de B', (current_date - interval '9 years')::date, null, null, 'experimental', null, null, null, 'v1');
insert into ids select 'ana_b', public.create_and_link_guardian(pg_temp.id('beto'), 'Ana Souza', 'p56.ana@beltflow.test', '21911112222', 'mother', true);
select isnt(pg_temp.id('ana_b'), pg_temp.id('ana'), 'A15: outra academia não reaproveita a Ana da academia A');
select results_eq($$ select academy_id, phone from public.guardians where id = pg_temp.id('ana_b') $$,
  $$ values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, '21911112222') $$, 'A16: a dela nasce na própria academia, com os dados digitados');
reset role;

-- B. A conversão do interessado herda a regra ------------------------------------------------------------
insert into public.leads (id, academy_id, full_name, phone, email, source, stage, for_minor, participant_first_name, participant_age) values
  ('d0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana Souza', '21900000001', 'p56.ana@beltflow.test', 'walk_in', 'contacted', true, 'Theo', 7);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'theo', public.convert_lead_to_student('d0000000-0000-4000-8000-000000000001', 'Theo Souza', (current_date - interval '7 years')::date,
  null, null, 'active', null, null, null, 'v1', 'Ana Souza', 'p56.ana@beltflow.test', '21900000001', 'mother', true);
select is(pg_temp.link('theo', 'ana'), 'mother legal a conferir', 'B1: o interessado que vira aluno é ligado à Ana que já existe');
select results_eq($$ select status::text from public.students where id = pg_temp.id('theo') $$, array['active'],
  'B2: e o menor entra ativo, com ela como responsável legal');
select results_eq($$ select count(*)::int from public.guardians where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and email = 'p56.ana@beltflow.test' $$,
  array[1], 'B3: sem outro cadastro com o mesmo e-mail');

-- C. Reenvio depois de uma resposta perdida --------------------------------------------------------------
insert into ids select 'zelia', public.create_and_link_guardian(pg_temp.id('theo'), 'Vó Zélia', '', '2133334444', 'grandparent', false);
create temporary table before_resend on commit drop as select pg_temp.counts() as n;
select is(public.create_and_link_guardian(pg_temp.id('theo'), 'Vó Zélia', '', '2133334444', 'grandparent', false), pg_temp.id('zelia'),
  'C1: o mesmo envio de novo devolve o mesmo responsável');
select is(public.create_and_link_guardian(pg_temp.id('theo'), '  vo   ZELIA ', '', '2199998888', 'other', true), pg_temp.id('zelia'),
  'C2: acento, maiúscula e espaço a mais não mudam o nome');
select is(pg_temp.counts(), (select n from before_resend), 'C3: nenhum cadastro nem vínculo a mais');
select results_eq($$ select g.phone || ' ' || pg_temp.link('theo', 'zelia') from public.guardians g where g.id = pg_temp.id('zelia') $$,
  array['2133334444 grandparent não legal a conferir'], 'C4: e o que já estava gravado não muda');
select isnt(public.create_and_link_guardian(pg_temp.id('theo'), 'Vó Zélia Prado', '', '2133334444', 'grandparent', false), pg_temp.id('zelia'),
  'C5: com outro nome, é outra pessoa');

-- D. update_guardian_link: o vínculo se corrige ------------------------------------------------------------
-- Theo é menor e ativo, e a Ana é a única responsável legal: "Desvincular" é recusado e não havia outro caminho.
select public.verify_guardian_link(pg_temp.id('theo'), pg_temp.id('ana'));
select throws_ok($$ select public.unlink_guardian(pg_temp.id('theo'), pg_temp.id('ana')) $$, 'minor_requires_guardian',
  'D1: o único responsável legal de um menor ativo não se desvincula');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('theo'), pg_temp.id('ana'), 'mother', true) $$,
  'D2: gravar o vínculo como está é aceito');
select is(pg_temp.link('theo', 'ana'), 'mother legal conferido', 'D3: e não derruba a conferência');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('theo'), pg_temp.id('ana'), 'legal_guardian', true) $$,
  'D4: o dono corrige o parentesco do único responsável legal');
select is(pg_temp.link('theo', 'ana'), 'legal_guardian legal a conferir', 'D5: o parentesco muda, a marca legal fica e a conferência cai');
select is(pg_temp.link('pedro', 'ana'), 'mother legal conferido', 'D6: o vínculo com outro aluno não muda');
insert into ids select 'convite', i.invitation_id from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', pg_temp.id('bia')) i;
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('bia'), 'grandparent', false) $$, 'D7: o administrador também corrige');
reset role;
select is(pg_temp.link('pedro', 'bia'), 'grandparent não legal a conferir', 'D8: e o parentesco dele muda');
select isnt((select revoked_at from public.portal_invitations where id = pg_temp.id('convite')), null, 'D9: o convite pendente desse responsável é revogado');
select is((select count(*)::int from public.audit_logs l where l.entity = 'student_guardians' and l.action = 'update'
           and l.actor_id = '44444444-4444-4444-8444-444444444444'), 1, 'D10: a correção entra no histórico de alterações, com quem fez');

-- E. O último responsável legal ----------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('theo'), pg_temp.id('ana'), 'other', false) $$, 'minor_requires_guardian',
  'E1: a marca do último responsável legal de um menor ativo não sai');
select is(pg_temp.link('theo', 'ana'), 'legal_guardian legal a conferir', 'E2: e nem o parentesco muda');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('theo'), pg_temp.id('zelia'), 'grandparent', true) $$, 'E3: a avó passa a ser responsável legal');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('theo'), pg_temp.id('ana'), 'other', false) $$, 'E4: com outro responsável legal, a marca sai');
select is(pg_temp.link('theo', 'ana'), 'other não legal a conferir', 'E5: e o vínculo fica como foi pedido');
-- A foto é gravada direto (a RPC exige o arquivo no Storage; aqui só importa a coluna).
reset role;
update public.students set photo_path = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || id || '/f.jpg' where id = pg_temp.id('lia');
insert into ids values ('caio', 'c0000000-0000-4000-8000-000000000002');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('lia'), pg_temp.id('caio'), 'father', false) $$, 'minor_photo_requires_guardian',
  'E6: nem a de um menor experimental com foto');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('lia'), pg_temp.id('caio'), 'legal_guardian', true) $$, 'E7: o parentesco dele se corrige');
select lives_ok($$ select public.set_student_photo(pg_temp.id('lia'), null) $$, 'E8: sem a foto');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('lia'), pg_temp.id('caio'), 'father', false) $$, 'E9: a marca sai: menor que não está ativo pode ficar sem responsável legal');
insert into ids select 'contato', public.create_and_link_guardian(pg_temp.id('adulto'), 'Contato Prado', '', '21912345678', 'other', true);
select lives_ok($$ select public.change_student_status(pg_temp.id('adulto'), 'active', null) $$, 'E10: o adulto fica ativo');
select lives_ok($$ select public.update_guardian_link(pg_temp.id('adulto'), pg_temp.id('contato'), 'other', false) $$, 'E11: e adulto não precisa de responsável legal');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'), null, true) $$, '23502', null, 'E12: sem parentesco, nada é gravado');

-- F. Quem pode, outra academia e academia suspensa -----------------------------------------------------------
select throws_ok($$ select public.update_guardian_link(pg_temp.id('adulto'), pg_temp.id('ana'), 'other', true) $$, 'not_found',
  'F1: responsável que não é deste aluno');
select throws_ok($$ select public.update_guardian_link('00000000-0000-4000-8000-000000000000', pg_temp.id('ana'), 'other', true) $$, 'not_found',
  'F2: aluno que não existe');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'), 'other', true) $$, 'forbidden', 'F3: professor não corrige o vínculo');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'), 'other', true) $$, 'forbidden', 'F4: financeiro também não');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'), 'other', true) $$, 'forbidden',
  'F5: dono de outra academia não corrige o vínculo daqui, mesmo com os dois identificadores');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('beto'), pg_temp.id('ana'), 'other', true) $$, 'not_found',
  'F6: nem alcança o responsável daqui a partir de um aluno dele');
reset role;
select is(pg_temp.link('pedro', 'ana'), 'mother legal conferido', 'F7: depois de todas as recusas, o vínculo é o mesmo');
select tests.authenticate_as_anon();
-- UUID literal: o anônimo nem lê a tabela temporária; o 42501 tem de vir da RPC.
select throws_ok($$ select public.update_guardian_link('00000000-0000-4000-8000-000000000000', '00000000-0000-4000-8000-000000000000', 'other', true) $$,
  '42501', null, 'F8: anônimo não executa a RPC');
reset role;
update public.academies set status = 'suspended' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.update_guardian_link(pg_temp.id('pedro'), pg_temp.id('ana'), 'other', true) $$, 'academy_suspended',
  'F9: com a academia suspensa, nada é corrigido');
select throws_ok($$ select public.create_and_link_guardian(pg_temp.id('adulto'), 'Ana Souza', 'p56.ana@beltflow.test', '', 'other', false) $$, 'academy_suspended',
  'F10: nem vinculado');
reset role;

-- G. Travas e permissões --------------------------------------------------------------------------------------
create function pg_temp.def(p regprocedure) returns text language sql stable as $$
  select regexp_replace(pg_get_functiondef(p), '--[^\n]*', '', 'g') $$;
select ok(position('for no key update' in f.def) between 1 and position('import_name_key' in f.def),
  'G1: o aluno é travado antes de procurar o responsável repetido: o reenvio espera o primeiro envio')
from (select pg_temp.def('public.create_and_link_guardian(uuid, text, text, text, public.guardian_relationship, boolean)') as def) f;
select ok(position('pg_advisory_xact_lock' in f.def) between 1 and position('g.email = v_email' in f.def),
  'G2: e a trava do e-mail vem antes de procurar a ficha: dois irmãos na mesma hora não criam duas')
from (select pg_temp.def('public.create_and_link_guardian(uuid, text, text, text, public.guardian_relationship, boolean)') as def) f;
select ok(position('for update' in f.def) between 1 and position('update public.student_guardians' in f.def),
  'G3: update_guardian_link trava o aluno antes de mudar o vínculo, como unlink_guardian')
from (select pg_temp.def('public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean)') as def) f;
select ok(has_function_privilege('authenticated', 'public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean)', 'execute')
          and not has_function_privilege('service_role', 'public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean)', 'execute'),
  'G4: update_guardian_link é da pessoa conectada; a chave de serviço não a executa');

-- H. O mesmo nome escrito de outro jeito -----------------------------------------------------------------------
-- A planilha compara os nomes aqui (import_name_key), e o aviso de aluno repetido compara na tela (nameKey):
-- tests/unit/students-domain.test.ts lê estes pares e cobra dela a mesma chave. Um par por linha.
select is(private.import_name_key(v.written), v.key, v.what) from (values
  (E'  JOANA   d''ávila ', 'joana d''avila', 'H1: maiúscula, acento e espaço a mais'),
  (E'Joana D\u2019Ávila', 'joana d''avila', 'H2: o apóstrofo curvo do celular'),
  (E'Rui Sant\u2018Anna D\u2032Oré O\u02bcNeil', 'rui sant''anna d''ore o''neil', 'H3: os outros sinais usados como apóstrofo'),
  (E'Antônio \u201cNino\u201d Prado', 'antonio "nino" prado', 'H4: o apelido entre aspas curvas'),
  (E'Ana\u2011Luíza \u2013 Prado \u2014 Lima \u2212 Sá', 'ana-luiza - prado - lima - sa', 'H5: o hífen que não quebra, os travessões e o sinal de menos'),
  (E'æ œ ß þ ĳ ŉ ø ł ŀ đ ð ħ ı ĸ ŋ ſ ŧ', 'ae oe ss th ij ''n o l l d d h i q n s t', 'H6: as letras que não se separam em letra e acento'),
  (E'Æ Œ ẞ Þ Ĳ Ø Ł Ŀ Đ Ð Ħ Ŋ Ŧ', 'ae oe ss th ij o l l d d h n t', 'H7: e as maiúsculas delas'),
  (E'Joa\u0303o Conceic\u0327a\u0303o', 'joao conceicao', 'H8: o acento gravado solto da letra'),
  (E'\ufeffMaria\u200b So\u200cu\u200dza\u2060', 'maria souza', 'H9: os caracteres invisíveis'),
  (E'João\u00a0\u2009Souza\tLima\u3000\u0085', 'joao souza lima', 'H10: os outros espaços, a tabulação e os de controle')
) as v (written, key, what);

select * from finish();
rollback;
