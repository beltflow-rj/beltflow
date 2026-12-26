-- Revisão antes do piloto (22/12/2026), frente "privacidade": exclusão a pedido do titular, notas do
-- interessado que virou aluno e código do IP (migration 20270101000910_privacy.sql).
-- A. Interessado que virou aluno: as notas saem na conversão, e a nota tardia do aviso, na rotina diária.
-- B. Quem executa: nenhum papel da API. C. A prévia não grava nada.
-- D. O menor com um marcador em todos os textos, no nome, no contato e no nascimento: depois da função, o
--    marcador não está em nenhuma linha de nenhuma tabela de public e private (o teste anda pelo catálogo).
-- E. O que fica: aulas, faixas, valores e os Resultados dos meses passados, linha por linha.
-- F. Histórico de alterações. G. Registros imutáveis, com e sem a marca. H. Responsáveis.
-- I. Aluno com conta própria. J. Rodar de novo não muda nada. K. Código do IP.
-- M. O aluno que veio da planilha não vira matrícula nova. N. O aluno removido não pede certificado.
-- O. O que está sendo gravado na hora.
-- L. Coluna de texto nova, ou tabela nova com dado do aluno, precisa ser classificada aqui.
-- Cada academia, usuário e aluno nasce aqui; nada depende do seed. As datas são do mês passado.
begin;
select plan(113);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'priv.dono.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'priv.professor.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'priv.dono.b@beltflow.test');
select tests.create_user('8a000000-0000-4000-8000-000000000001', 'qzmarca.mae@beltflow.test');
select tests.create_user('8a000000-0000-4000-8000-000000000002', 'qzadulto@beltflow.test');
select tests.create_user('8a000000-0000-4000-8000-000000000003', 'qzduplo@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Privacidade A', 'priv-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Privacidade B', 'priv-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
insert into ids values ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('dono', '11111111-1111-4111-8111-111111111111'), ('mae_conta', '8a000000-0000-4000-8000-000000000001');
insert into vals select 'month', (date_trunc('month', private.today_in(pg_temp.id('A'))) - interval '1 month')::date::text;
-- Dia do mês passado (1 = dia 1); negativo ou zero cai no mês anterior a ele.
create function pg_temp.d(p_day integer) returns date language sql stable as $$ select pg_temp.v('month')::date + p_day - 1 $$;
create function pg_temp.at(p_day integer) returns timestamptz language sql stable as $$
  select (pg_temp.d(p_day) + time '12:00') at time zone 'America/Sao_Paulo' $$;
create function pg_temp.level(p_belt public.belt_color) returns uuid language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = pg_temp.id('A') and s.track = 'kids' and l.belt = p_belt $$;

-- O marcador: o que identifica o menor e a mãe dele (nome, e-mail, textos, telefones, nascimento).
create temporary table marks (val text primary key) on commit drop;
insert into marks values ('qzmarca'), ('21911110001'), ('21911110002'), ('2015-03-07');
-- "tabela: marcador" para cada tabela de public e private com alguma linha que contenha um deles, em
-- qualquer coluna.
create function pg_temp.traces(p_marks text[]) returns setof text language plpgsql stable as $$
declare
  v_table record;
  v_mark text;
  v_found boolean;
begin
  for v_table in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'm') order by 1, 2 loop
    foreach v_mark in array p_marks loop
      execute format('select exists (select 1 from %I.%I x where x::text ilike %L)', v_table.nspname, v_table.relname, '%' || v_mark || '%')
        into v_found;
      if v_found then return next v_table.nspname || '.' || v_table.relname || ': ' || v_mark; end if;
    end loop;
  end loop;
end $$;
create function pg_temp.kid_traces() returns setof text language sql stable as $$
  select pg_temp.traces(array(select val from marks)) $$;
-- Resumo de todas as linhas de todas as tabelas (ou só das linhas de uma academia).
create function pg_temp.fingerprint(p_academy uuid default null) returns text language plpgsql stable as $$
declare
  v_table regclass;
  v_one text;
  v_all text := '';
begin
  for v_table in select c.oid::regclass from pg_class c
                 where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p')
                   and (p_academy is null or exists (select 1 from pg_attribute a
                          where a.attrelid = c.oid and a.attname = 'academy_id' and not a.attisdropped))
                 order by 1 loop
    execute format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %s x %s', v_table,
                   case when p_academy is not null then format('where x.academy_id = %L', p_academy) else '' end) into v_one;
    v_all := v_all || v_table || v_one;
  end loop;
  return md5(v_all);
end $$;
-- Os Resultados dos dois meses passados, linha por linha, sem o rótulo (que é o nome).
create function pg_temp.results() returns text language sql stable as $$
  select string_agg(concat_ws('|', m, r.metric, r.row_type, r.row_id, r.occurred_on, r.in_numerator, r.num_weight,
                              r.den_weight, r.related_on, r.observing), E'\n'
                    order by m, r.metric, r.row_id, r.occurred_on)
  from unnest(array[pg_temp.v('month')::date, (pg_temp.v('month')::date - interval '1 month')::date]) m
  cross join lateral private.results_rows(pg_temp.id('A'), m, private.today_in(pg_temp.id('A')), now()) r $$;

-- O interessado que vira o menor. A nota dele, a do aviso e o resultado saem na conversão (parte A).
select tests.authenticate_as(pg_temp.id('dono'));
select public.save_instructor(pg_temp.id('A'), null, 'Mestre A', 'black', 4::smallint, 'a1000000-0000-4000-8000-000000000001', true);
insert into ids select 'lead', public.create_lead(pg_temp.id('A'), 'walk_in', 'Qzmarca Mae', '21911110002', null, true,
  'Qzmarca', 11, null, null, 'qzmarca quer conhecer');
reset role;
insert into ids values ('al_lead', 'a1a00000-0000-4000-8000-000000000001');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, dedupe_key, details)
values (pg_temp.id('al_lead'), pg_temp.id('A'), 'lead_unattended', 'lead', pg_temp.id('lead'), 'lead_unattended:' || pg_temp.id('lead'),
        jsonb_build_object('source', 'walk_in', 'created_at', now()));
select tests.authenticate_as(pg_temp.id('dono'));
select public.act_on_alert(pg_temp.id('A'), pg_temp.id('al_lead'), 'phone', 'reached', 'qzmarca nota do aviso');
select public.add_lead_event(pg_temp.id('lead'), 'contact_attempt', 'phone', 'reached', 'qzmarca nota do interessado');
insert into ids select 'kid', public.convert_lead_to_student(pg_temp.id('lead'), 'Qzmarca Menor', '2015-03-07',
  'qzmarca.menor@beltflow.test', '21911110001', 'active', null, 'grey_white', 1::smallint, 'v1',
  'Qzmarca Mae', 'qzmarca.mae@beltflow.test', '21911110002', 'mother', true);
reset role;

-- A. Interessado que virou aluno ------------------------------------------------------------
select ok((select bool_and(note is null and outcome is null) and count(*) filter (where kind = 'contact_attempt') = 1
           from public.lead_events where lead_id = pg_temp.id('lead')),
  'A1: na conversão saem as notas e os resultados de contato, e a tentativa fica');
select results_eq($$ select channel, outcome, note from public.alert_events where alert_id = pg_temp.id('al_lead') $$,
  $$ values ('phone', 'reached', null::text) $$, 'A2: sai também a nota escrita no aviso do interessado');
select tests.authenticate_as(pg_temp.id('dono'));
select throws_ok($$ select public.add_lead_event(pg_temp.id('lead'), 'note', null, null, 'qzmarca nota tardia') $$, null, null,
  'A3: o interessado que virou aluno não recebe nota nova');
select public.act_on_alert(pg_temp.id('A'), pg_temp.id('al_lead'), 'phone', 'reached', 'qzmarca nota tardia');
reset role;
select is((select count(*)::int from public.alert_events where alert_id = pg_temp.id('al_lead') and note is not null), 1,
  'A4: o aviso ainda aberto aceita nota depois da conversão');
select is(public.anonymize_stale_leads(), 0, 'A5: a rotina diária não conta essa limpeza como anonimização');
select is((select count(*)::int from public.alert_events where alert_id = pg_temp.id('al_lead') and note is not null), 0,
  'A6: a nota tardia sai na rotina diária');

-- O resto do menor ---------------------------------------------------------------------------
-- As notas voltam, como num interessado convertido antes desta migration, para a exclusão ter o que apagar.
insert into public.lead_events (academy_id, lead_id, kind, channel, outcome, note)
values (pg_temp.id('A'), pg_temp.id('lead'), 'contact_attempt', 'phone', 'reached', 'qzmarca nota antiga');
insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, note)
values (pg_temp.id('A'), pg_temp.id('al_lead'), 'action', 'phone', 'reached', 'qzmarca nota antiga');
update public.leads set created_at = pg_temp.at(2) where id = pg_temp.id('lead');

-- Matriculado e ativo desde o mês retrasado (os eventos de hoje, da conversão, continuam).
update public.students set enrolled_on = pg_temp.d(-9), photo_path = pg_temp.id('A') || '/' || pg_temp.id('kid') || '/qzmarca-atual.jpg'
where id = pg_temp.id('kid');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values (pg_temp.id('A'), pg_temp.id('kid'), null, 'active', 'Cadastro', pg_temp.at(-9));
insert into storage.objects (bucket_id, name) values
  ('student-photos', pg_temp.id('A') || '/' || pg_temp.id('kid') || '/qzmarca-atual.jpg'),
  ('student-photos', pg_temp.id('A') || '/' || pg_temp.id('kid') || '/qzmarca-antiga.jpg');

-- Outros alunos: o irmão que fica, e quem não tem nada com o pedido.
select tests.authenticate_as(pg_temp.id('dono'));
insert into ids select 'irmao', public.create_student(pg_temp.id('A'), 'Irmão Que Fica', '1995-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'adulto', public.create_student(pg_temp.id('A'), 'Qzadulto Silva', '1988-11-23', 'qzadulto@beltflow.test', '21911110003',
  'active', null, 'blue', 2::smallint, 'v1');
insert into ids select 'duplo', public.create_student(pg_temp.id('A'), 'Qzduplo Souza', '1985-05-05', 'qzduplo@beltflow.test', null, 'active', null, null, null, 'v1');
insert into ids select 'plano', public.save_membership_plan(pg_temp.id('A'), null, 'Plano Mensal', 20000, null);
insert into ids select 'plano2', public.save_membership_plan(pg_temp.id('A'), null, 'Plano Família', 18000, null);
-- Situação e observação.
select public.change_student_status(pg_temp.id('kid'), 'on_leave', 'qzmarca viajou');
select public.change_student_status(pg_temp.id('kid'), 'active', 'qzmarca voltou');
select public.add_student_note(pg_temp.id('kid'), 'qzmarca tem asma');
-- Graduação: ponto de partida, uma faixa com certificado cancelado e outro valendo, e um grau anulado.
insert into ids select 'g0', public.confirm_starting_belt(pg_temp.id('kid'), pg_temp.level('white'), 0::smallint, pg_temp.d(-400), null, null,
  'qzmarca ponto de partida', null);
insert into ids select 'g1', public.approve_graduation(pg_temp.id('kid'), pg_temp.level('grey_white'), 0::smallint, pg_temp.d(4), null,
  'qzmarca nota da banca', 'qzmarca justificativa da banca');
insert into ids select 'c1', public.issue_certificate(pg_temp.id('g1'), 'cb000000-0000-4000-8000-000000000001', 1);
select public.revoke_certificate(pg_temp.id('c1'), 'qzmarca nome errado');
insert into ids select 'c2', public.issue_certificate(pg_temp.id('g1'), 'cb000000-0000-4000-8000-000000000002', 1);
insert into ids select 'g2', public.approve_graduation(pg_temp.id('kid'), pg_temp.level('grey_white'), 1::smallint, pg_temp.d(20), null,
  null, 'qzmarca justificativa do grau');
select public.void_graduation(pg_temp.id('g2'), 'qzmarca aluno errado');
-- Mensalidades: uma paga (com um pagamento estornado antes), uma cancelada e uma ligação anulada.
insert into ids select 'sub1', public.subscribe_student(pg_temp.id('kid'), pg_temp.id('plano'), pg_temp.d(1), null, null, 5::smallint, 'qzmarca nota do plano');
select public.subscribe_student(pg_temp.id('adulto'), pg_temp.id('plano'), pg_temp.d(1), null, null, null, 'qzadulto nota do plano');
select public.generate_invoices(pg_temp.id('A'), pg_temp.d(1));
insert into ids select 'inv1', id from public.invoices where student_id = pg_temp.id('kid');
select public.record_payment((select id from public.invoices where student_id = pg_temp.id('adulto')), 100, pg_temp.d(6), 'cash', 'qzadulto recibo');
insert into ids select 'p1', public.record_payment(pg_temp.id('inv1'), 5000, pg_temp.d(6), 'cash', 'qzmarca recibo 1');
select public.reverse_payment(pg_temp.id('p1'), 'qzmarca pagou errado');
insert into ids select 'p2', public.record_payment(pg_temp.id('inv1'), 20000, pg_temp.d(11), 'pix', 'qzmarca recibo 2');
select public.generate_invoices(pg_temp.id('A'), (pg_temp.d(1) + interval '1 month')::date);
insert into ids select 'inv2', id from public.invoices where student_id = pg_temp.id('kid') and id <> pg_temp.id('inv1');
select public.cancel_invoice(pg_temp.id('inv2'), 'qzmarca saiu de férias');
insert into ids select 'sub2', public.subscribe_student(pg_temp.id('kid'), pg_temp.id('plano2'), (pg_temp.d(1) + interval '1 month')::date, null, null, null,
  'qzmarca nota do segundo plano');
select public.void_subscription(pg_temp.id('sub2'), 'qzmarca plano errado');
-- O portal da mãe, e uma conta de aluno adulto.
insert into vals select 'tk_mae', token from public.create_portal_invitation(pg_temp.id('A'), 'guardian',
  (select guardian_id from public.student_guardians where student_id = pg_temp.id('kid')));
insert into vals select 'tk_adulto', token from public.create_portal_invitation(pg_temp.id('A'), 'student', pg_temp.id('adulto'));
insert into vals select 'tk_duplo', token from public.create_portal_invitation(pg_temp.id('A'), 'student', pg_temp.id('duplo'));
select tests.authenticate_as(pg_temp.id('mae_conta'));
select public.accept_portal_invitation(pg_temp.v('tk_mae'), 'v-portal');
select tests.authenticate_as('8a000000-0000-4000-8000-000000000002');
select public.accept_portal_invitation(pg_temp.v('tk_adulto'), 'v-portal');
select tests.authenticate_as('8a000000-0000-4000-8000-000000000003');
select public.accept_portal_invitation(pg_temp.v('tk_duplo'), 'v-portal');
reset role;
insert into ids select 'mae', guardian_id from public.student_guardians where student_id = pg_temp.id('kid');
-- Mais dois responsáveis: o tio de dois alunos, e o professor da academia, que usa a conta dele.
insert into ids values ('tio', '6a000000-0000-4000-8000-000000000002'), ('prof_pai', '6a000000-0000-4000-8000-000000000003');
insert into public.guardians (id, academy_id, profile_id, full_name, phone) values
  (pg_temp.id('tio'), pg_temp.id('A'), null, 'Tio de Dois', '21922220001'),
  (pg_temp.id('prof_pai'), pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'Professor Pai', '21922220002');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  (pg_temp.id('A'), pg_temp.id('kid'), pg_temp.id('tio'), 'other', false),
  (pg_temp.id('A'), pg_temp.id('irmao'), pg_temp.id('tio'), 'other', false),
  (pg_temp.id('A'), pg_temp.id('kid'), pg_temp.id('prof_pai'), 'father', true);
-- A avó, desvinculada pela tela antes do pedido: continua cadastrada, e só o Histórico a liga ao menor.
select tests.authenticate_as(pg_temp.id('dono'));
select public.create_and_link_guardian(pg_temp.id('kid'), 'Avó Desvinculada', null, '21922220003', 'other', false);
insert into ids select 'avo', id from public.guardians where full_name = 'Avó Desvinculada';
select public.unlink_guardian(pg_temp.id('kid'), pg_temp.id('avo'));
reset role;
-- Turma, matrícula e chamada do mês passado (uma presença, uma falta e a volta depois do aviso).
insert into public.classes (id, academy_id, name) values ('c1000000-0000-4000-8000-000000000001', pg_temp.id('A'), 'Turma A');
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select pg_temp.id('A'), 'c1000000-0000-4000-8000-000000000001', pg_temp.id(s), pg_temp.d(1) from unnest(array['kid', 'irmao']) s;
with s as (
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
  select pg_temp.id('A'), 'c1000000-0000-4000-8000-000000000001', pg_temp.d(n), pg_temp.at(n), 60, 'closed', now()
  from unnest(array[5, 8, 12]) n
  returning id, academy_id, session_date
)
insert into public.attendance (academy_id, session_id, student_id, status)
select s.academy_id, s.id, pg_temp.id(x), (case when s.session_date = pg_temp.d(8) then 'absent' else 'present' end)::public.attendance_status
from s cross join unnest(array['kid', 'irmao']) x;
-- Avisos: ausência com ação (ele voltou), mensalidade com lembrete (foi paga) e um dispensado com "outro".
insert into ids values ('al_abs', 'a1a00000-0000-4000-8000-000000000002'), ('al_inv', 'a1a00000-0000-4000-8000-000000000003'),
  ('al_cert', 'a1a00000-0000-4000-8000-000000000004');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, status, opened_at, closed_at, close_reason, evidence, details) values
  (pg_temp.id('al_abs'), pg_temp.id('A'), 'absence_short', 'student', pg_temp.id('kid'), pg_temp.id('kid'), 'absence:' || pg_temp.id('kid') || ':2026-01-01',
   'done', pg_temp.at(9), pg_temp.at(12), 'attendance', '{"type": "attendance", "id": null}',
   jsonb_build_object('last_present_on', pg_temp.d(5), 'contato', 'qzmarca')),
  (pg_temp.id('al_inv'), pg_temp.id('A'), 'invoice_overdue', 'invoice', pg_temp.id('inv1'), pg_temp.id('kid'), 'invoice_overdue:' || pg_temp.id('inv1'),
   'done', pg_temp.at(8), pg_temp.at(11), 'payment', '{"type": "payment", "id": null}',
   jsonb_build_object('competence', pg_temp.d(1), 'due_on', pg_temp.d(5), 'amount_cents', 20000)),
  (pg_temp.id('al_cert'), pg_temp.id('A'), 'certificate_pending', 'graduation', pg_temp.id('g1'), pg_temp.id('kid'), 'certificate_pending:' || pg_temp.id('g1'),
   'dismissed', pg_temp.at(10), pg_temp.at(11), 'other', null, jsonb_build_object('graduated_on', pg_temp.d(4), 'belt', 'grey_white', 'degree', 0));
insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, reason, note, actor_id, created_at) values
  (pg_temp.id('A'), pg_temp.id('al_abs'), 'action', 'whatsapp', 'reached', null, 'qzmarca volta amanhã', pg_temp.id('dono'), pg_temp.at(10)),
  (pg_temp.id('A'), pg_temp.id('al_inv'), 'action', 'whatsapp', 'message_sent', null, 'qzmarca avisada', pg_temp.id('dono'), pg_temp.at(9)),
  (pg_temp.id('A'), pg_temp.id('al_cert'), 'dismiss', null, null, 'other', 'qzmarca não quer', pg_temp.id('dono'), pg_temp.at(11));
-- Campeonato do mês passado: duas categorias de peso na mesma divisão, e o absoluto.
insert into ids values ('camp', 'ca000000-0000-4000-8000-000000000001');
insert into public.championships (id, academy_id, name, organizer, city, state, starts_on, ends_on, official_url)
values (pg_temp.id('camp'), pg_temp.id('A'), 'Copa Sintética', 'other', 'Cidade Teste', 'RJ', pg_temp.d(15), pg_temp.d(15), 'https://campeonatos.beltflow.test/copa');
select tests.authenticate_as(pg_temp.id('dono'));
insert into ids select 'e_' || n, public.save_competition_entry(pg_temp.id('A'), null, jsonb_build_object('championship_id', pg_temp.id('camp'),
  'student_id', pg_temp.id('kid'), 'belt', 'grey_white', 'age_division', 'kids', 'weight_division', w, 'is_open_class', o, 'status', 'registered'))
from (values (1, 'qzmarca pluma', false), (2, 'qzmarca leve', false), (3, 'qzmarca absoluto', true), (4, 'qzmarca errada', false)) v (n, w, o);
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_1'), 'gold', 'qzmarca venceu por pontos');
-- Uma inscrição apagada: o resultado dela só existe no Histórico.
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_4'), 'silver', 'qzmarca perdeu a final');
select public.clear_competition_result(pg_temp.id('A'), pg_temp.id('e_4'));
select public.delete_competition_entry(pg_temp.id('A'), pg_temp.id('e_4'));
reset role;
-- Datas de faixa da planilha (tabela da Sprint 10d): se ela ainda não existe, nasce aqui, só com o que a
-- função lê, e some no rollback.
do $$ begin
  if to_regclass('public.student_declared_belt_dates') is null then
    create table public.student_declared_belt_dates (student_id uuid primary key, academy_id uuid not null, belt_since date);
  end if;
end $$;
insert into public.student_declared_belt_dates (student_id, academy_id, belt_since) values (pg_temp.id('kid'), pg_temp.id('A'), pg_temp.d(-300));
-- A ausência que ele combinou (Sprint 19b).
insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.id('A'), pg_temp.id('kid'), pg_temp.d(20));
-- O recado, os avisos que saíram por ele, o aparelho e as preferências da mãe (Sprint 20).
insert into public.student_messages (academy_id, student_id, body, created_by) values (pg_temp.id('A'), pg_temp.id('kid'), 'qzmarca treinou muito bem hoje', pg_temp.id('dono'));
-- E um recado antigo do outro aluno, do tempo em que ela também respondia por ele.
insert into public.student_messages (academy_id, student_id, body, created_by) values (pg_temp.id('A'), pg_temp.id('irmao'), 'Traga a faixa', pg_temp.id('dono'));
insert into public.student_message_recipients (academy_id, message_id, user_id)
select m.academy_id, m.id, pg_temp.id('mae_conta') from public.student_messages m where m.student_id in (pg_temp.id('kid'), pg_temp.id('irmao'));
insert into public.notices (academy_id, user_id, kind, ref, student_id, channel, status, delivery_id, claimed_at) values
  (pg_temp.id('A'), pg_temp.id('mae_conta'), 'student_message', 'recado do cenário', pg_temp.id('kid'), 'push', 'sent', gen_random_uuid(), now()),
  (pg_temp.id('A'), pg_temp.id('mae_conta'), 'announcement', 'mural do cenário', null, 'push', 'sent', gen_random_uuid(), now());
insert into public.push_devices (academy_id, user_id, session_id, endpoint, p256dh, auth_secret) values
  (pg_temp.id('A'), pg_temp.id('mae_conta'), gen_random_uuid(), 'https://web.push.apple.com/mae', 'B' || repeat('a', 86), repeat('a', 22));
insert into public.notice_preferences (academy_id, user_id, muted) values (pg_temp.id('A'), pg_temp.id('mae_conta'), '{graduation}');
-- A outra academia: um aluno com a mesma conta do aluno "duplo" de A.
insert into public.students (id, academy_id, profile_id, full_name, birth_date, status, registration_number, data_notice_version)
values ('5b000000-0000-4000-8000-000000000001', pg_temp.id('B'), '8a000000-0000-4000-8000-000000000003', 'Qzduplo Em B', '1985-05-05', 'active', 1, 'v1');

-- Como estava antes. (O cenário vai até esta linha; scripts/lib/subject-access-check.mjs também o usa.)
insert into vals select 'results', pg_temp.results();
insert into vals select 'fp_b', pg_temp.fingerprint(pg_temp.id('B'));
insert into vals select 'irmao', to_jsonb(s)::text from public.students s where s.id = pg_temp.id('irmao');
insert into vals select 'fp', pg_temp.fingerprint();
create temporary table audit_before on commit drop as select * from public.audit_logs where academy_id = pg_temp.id('A');
create temporary table facts on commit drop as
  select 'attendance' as t, a.id, jsonb_build_array(a.session_id, a.student_id, a.status) as fact from public.attendance a where a.student_id = pg_temp.id('kid')
  union all select 'enrollments', e.id, jsonb_build_array(e.class_id, e.student_id, e.starts_on, e.ends_on) from public.class_enrollments e where e.student_id = pg_temp.id('kid')
  union all select 'graduations', g.id, to_jsonb(g) - array['justification', 'notes', 'void_reason'] from public.graduations g where g.student_id = pg_temp.id('kid')
  union all select 'ranks', r.graduation_id, to_jsonb(r) - 'updated_at' from public.student_ranks r where r.student_id = pg_temp.id('kid')
  union all select 'invoices', i.id, to_jsonb(i) - array['cancel_reason', 'updated_at'] from public.invoices i where i.student_id = pg_temp.id('kid')
  union all select 'payments', p.id, to_jsonb(p) - array['reference', 'reversal_reason'] from public.payments p
            where p.invoice_id in (pg_temp.id('inv1'), pg_temp.id('inv2'))
  union all select 'subscriptions', b.id, to_jsonb(b) - array['notes', 'void_reason', 'updated_at'] from public.student_subscriptions b where b.student_id = pg_temp.id('kid')
  union all select 'entries', e.id, to_jsonb(e) - array['weight_division', 'updated_at'] from public.competition_entries e where e.student_id = pg_temp.id('kid')
  union all select 'results', r.id, to_jsonb(r) - array['notes', 'updated_at'] from public.competition_results r where r.entry_id = pg_temp.id('e_1')
  union all select 'certificates', c.id, to_jsonb(c) - array['snapshot', 'revoked_at', 'revocation_reason'] || (c.snapshot - 'student_name')
            from public.certificates c where c.graduation_id = pg_temp.id('g1');

-- B. Quem executa --------------------------------------------------------------------------
select has_function('private', 'erase_student', array['uuid', 'boolean'], 'B1: private.erase_student existe');
select has_function('private', 'erase_guardian', array['uuid', 'boolean'], 'B2: private.erase_guardian existe');
select is_empty($$ select p.oid::regprocedure::text || ' ' || r.role from pg_proc p cross join unnest(array['anon', 'authenticated', 'service_role']) r (role)
                   where p.pronamespace = 'private'::regnamespace
                     and p.proname in ('erase_student', 'erase_guardian', 'erase_accounts', 'erase_audit_rows', 'account_uses',
                                       'audit_without_personal_data', 'is_erased_text')
                     and has_function_privilege(r.role, p.oid, 'execute') $$,
  'B3: nem anon, nem authenticated, nem a chave de serviço têm execute em nenhuma das funções da exclusão');
select tests.authenticate_as(pg_temp.id('dono'));
select throws_ok($$ select * from private.erase_student(pg_temp.id('kid')) $$, '42501', null, 'B4: o dono da academia não roda nem a prévia');
select throws_ok($$ select * from private.erase_guardian(pg_temp.id('mae'), true) $$, '42501', null, 'B5: o dono da academia não apaga o responsável');
select tests.authenticate_as_anon();
select throws_ok($$ select * from private.erase_student(pg_temp.id('kid'), true) $$, '42501', null, 'B6: o anon não roda');
reset role;
select set_config('role', 'service_role', true);
select throws_ok($$ select * from private.erase_student(pg_temp.id('kid'), true) $$, '42501', null, 'B7: a chave de serviço não roda');
reset role;
select throws_ok($$ select * from private.erase_student(gen_random_uuid(), true) $$, 'P0001',
  'Nenhum aluno com este id. Copie o id do fim do endereço da ficha dele.', 'B8: id errado, a função recusa e diz o que fazer');

-- C. A prévia não grava nada -----------------------------------------------------------------
create temporary table preview on commit drop as
  select row_number() over () as n, r.* from private.erase_student(pg_temp.id('kid')) r;
select is(pg_temp.fingerprint(), pg_temp.v('fp'), 'C1: depois da prévia, nenhuma linha de nenhuma tabela mudou');
select matches((select item || ': ' || note from preview where n = 1),
  '^Prévia: nada foi gravado: Qzmarca Menor, matrícula [0-9]+, Academia Privacidade A\.', 'C2: a prévia diz de quem é a ficha, para conferir a pessoa');
select set_eq($$ select affected, split_part(note, ', ' || g.id, 1) from preview p join public.guardians g on p.note like '%' || g.id || '%'
                 where p.item = 'Responsável' $$,
  $$ values (1, 'Apagado: Qzmarca Mae'), (0, 'Fica, porque tem outro aluno vinculado: Tio de Dois'),
            (0, 'Fica, porque outro cadastro usa a mesma conta: Professor Pai'),
            (0, 'Continua cadastrado, sem nenhum aluno; o vínculo com este aluno já tinha sido desfeito: Avó Desvinculada') $$,
  'C6: e o nome de cada responsável, com o que vai acontecer com ele');
select isnt(coalesce(current_setting('beltflow.privacy_erasure', true), ''), 'on', 'C3: a marca não fica ligada depois da prévia');
select is((select count(*)::int from private.erase_student(pg_temp.id('kid'), null)), (select count(*)::int from preview),
  'C4: com p_commit nulo também é prévia');
select is(pg_temp.fingerprint(), pg_temp.v('fp'), 'C5: e também não grava nada');

-- D. O marcador some de tudo -----------------------------------------------------------------
select set_eq($$ select distinct split_part(split_part(t, ':', 1), '.', 2) from pg_temp.kid_traces() t $$,
  $$ values ('alert_events'), ('alerts'), ('audit_logs'), ('certificates'), ('competition_entries'), ('competition_results'),
            ('graduations'), ('guardians'), ('invoices'), ('lead_events'), ('payments'), ('portal_invitations'), ('profiles'),
            ('student_messages'), ('student_notes'), ('student_status_events'), ('student_subscriptions'), ('students') $$,
  'D1: antes, o marcador está nas 18 tabelas com texto do aluno (a prova não é vazia)');
create temporary table report on commit drop as
  select row_number() over () as n, r.* from private.erase_student(pg_temp.id('kid'), true) r;
select is_empty($$ select * from pg_temp.kid_traces() $$,
  'D2: depois, o marcador não aparece em nenhuma linha de nenhuma tabela de public e private');
select results_eq($$ select item, affected from report where item not in ('Gravado', 'Responsável') and item not like 'Falta%' $$,
  $$ select item, affected from preview where item not like 'Prévia%' and item <> 'Responsável' and item not like 'Falta%' $$,
  'D3: a prévia mostrou os mesmos números do que foi gravado');
select ok((select full_name = 'Aluno removido a pedido' and birth_date = '1900-01-01' and email is null and phone is null
                  and profile_id is null and photo_path is null and declared_belt is null and declared_degree is null
                  and status = 'cancelled' and archived_at is not null and contact_opt_out
                  and enrolled_on = pg_temp.d(-9) and registration_number is not null
           from public.students where id = pg_temp.id('kid')), 'D4: a ficha perde o que identifica e fica cancelada, arquivada e sem contato');
select is((select count(*)::int from public.student_notes where student_id = pg_temp.id('kid'))
          + (select count(*)::int from public.student_guardians where student_id = pg_temp.id('kid'))
          + (select count(*)::int from public.portal_invitations where student_id = pg_temp.id('kid') or guardian_id = pg_temp.id('mae'))
          + (select count(*)::int from public.student_planned_absences where student_id = pg_temp.id('kid'))
          + (select count(*)::int from public.student_messages where student_id = pg_temp.id('kid'))
          + (select count(*)::int from public.notices where student_id = pg_temp.id('kid') or user_id = pg_temp.id('mae_conta'))
          + (select count(*)::int from public.student_message_recipients where user_id = pg_temp.id('mae_conta'))
          + (select count(*)::int from public.push_devices where user_id = pg_temp.id('mae_conta'))
          + (select count(*)::int from public.notice_preferences where user_id = pg_temp.id('mae_conta'))
          + (select count(*)::int from public.student_declared_belt_dates where student_id = pg_temp.id('kid')), 0,
  'D5: observações, recados, avisos, aparelhos, vínculos, convites, ausência combinada e datas da planilha somem por inteiro');
select results_eq($$ select snapshot ->> 'student_name', revocation_reason, revoked_at is not null, revoked_by is not null
                     from public.certificates where graduation_id = pg_temp.id('g1') order by number $$,
  $$ values ('Aluno removido a pedido', 'Removido a pedido', true, true), ('Aluno removido a pedido', 'Removido a pedido', true, false) $$,
  'D6: os certificados perdem o nome; o que valia fica cancelado, sem autor, e o já cancelado mantém quem cancelou');
select results_eq($$ select weight_division from public.competition_entries where student_id = pg_temp.id('kid') order by weight_division $$,
  $$ values ('Removido a pedido'), ('Removido a pedido 2'), ('Removido a pedido 3') $$,
  'D7: a categoria de peso, que é texto livre e não pode repetir, vira um texto numerado');
select results_eq($$ select item, note from report where item like 'Falta%' order by item $$,
  $$ values ('Falta no painel: conta de login', 'O nome saiu. Em Authentication, Users, apague a conta 8a000000-0000-4000-8000-000000000001.'),
            ('Falta no painel: foto', 'Em Storage, student-photos, apague '
               || pg_temp.id('A') || '/' || pg_temp.id('kid') || '/qzmarca-antiga.jpg, '
               || pg_temp.id('A') || '/' || pg_temp.id('kid') || '/qzmarca-atual.jpg.') $$,
  'D8: a função lista a foto atual, a antiga que sobrou no Storage e a conta de login');
select ok((select min(n) from report where item like 'Falta%') > (select max(n) from report where item not like 'Falta%'),
  'D11: o que falta no painel, do aluno e da mãe, vem no fim do resultado');
select is_empty($$ select item, note from report r where item not like 'Falta%' and r::text ilike any (array['%qzmarca%', '%Tio de%', '%Professor Pai%', '%Avó%']) $$,
  'D12: o resultado do que foi gravado não traz o nome de ninguém');
select is_empty($$ select t from pg_temp.traces(array[pg_temp.id('mae_conta')::text]) t where t not like 'public.profiles:%' $$,
  'D9: o id da conta da mãe só existe no perfil, até a conta ser apagada no painel');
select is((select full_name from public.profiles where id = pg_temp.id('mae_conta')), '', 'D10: o nome sai do perfil da conta que ninguém mais usa');

-- E. O que fica ------------------------------------------------------------------------------
select ok((select count(distinct split_part(l, '|', 2)) from regexp_split_to_table(pg_temp.v('results'), E'\n') l) = 8,
  'E1: antes, os 8 indicadores dos meses passados tinham linhas (a prova não é vazia)');
select is(pg_temp.results(), pg_temp.v('results'), 'E2: os Resultados dos meses passados não mudam, linha por linha');
select is_empty($$ select t, id, fact from facts
                   except (
  select 'attendance', a.id, jsonb_build_array(a.session_id, a.student_id, a.status) from public.attendance a
  union all select 'enrollments', e.id, jsonb_build_array(e.class_id, e.student_id, e.starts_on, e.ends_on) from public.class_enrollments e
  union all select 'graduations', g.id, to_jsonb(g) - array['justification', 'notes', 'void_reason'] from public.graduations g
  union all select 'ranks', r.graduation_id, to_jsonb(r) - 'updated_at' from public.student_ranks r
  union all select 'invoices', i.id, to_jsonb(i) - array['cancel_reason', 'updated_at'] from public.invoices i
  union all select 'payments', p.id, to_jsonb(p) - array['reference', 'reversal_reason'] from public.payments p
  union all select 'subscriptions', b.id, to_jsonb(b) - array['notes', 'void_reason', 'updated_at'] from public.student_subscriptions b
  union all select 'entries', e.id, to_jsonb(e) - array['weight_division', 'updated_at'] from public.competition_entries e
  union all select 'results', r.id, to_jsonb(r) - array['notes', 'updated_at'] from public.competition_results r
  union all select 'certificates', c.id, to_jsonb(c) - array['snapshot', 'revoked_at', 'revocation_reason'] || (c.snapshot - 'student_name')
            from public.certificates c) $$,
  'E3: aulas, faixas, planos, mensalidades, pagamentos, campeonatos e certificados ficam, fora os textos');
select is((select count(distinct t)::int from facts), 10, 'E4: e havia de tudo para comparar');
select ok((select status = 'cancelled' and cancel_reason = 'Removido a pedido' from public.invoices where id = pg_temp.id('inv2'))
          and (select reversed_at is not null and reversal_reason = 'Removido a pedido' and reference is null from public.payments where id = pg_temp.id('p1'))
          and (select reversed_at is null and reversal_reason is null and reference is null from public.payments where id = pg_temp.id('p2'))
          and (select voided_at is not null and void_reason = 'Removido a pedido' from public.student_subscriptions where id = pg_temp.id('sub2'))
          and (select voided_at is null and void_reason is null from public.student_subscriptions where id = pg_temp.id('sub1'))
          and (select voided_at is not null and void_reason = 'Removido a pedido' from public.graduations where id = pg_temp.id('g2')),
  'E5: o cancelado, o estornado e o anulado continuam assim, com o motivo trocado; o que valia não ganha motivo');
select results_eq($$ select details from public.alerts where id = pg_temp.id('al_abs') $$,
  $$ select jsonb_build_object('last_present_on', pg_temp.d(5)) $$, 'E6: do aviso sai o que não é data, valor nem faixa');
select results_eq($$ select kind, reason, note from public.alert_events where alert_id = pg_temp.id('al_cert') $$,
  $$ values ('dismiss', 'other', 'Removido a pedido') $$, 'E7: a dispensa com "outro motivo", que exige nota, fica com o texto fixo');
select is((select to_jsonb(s)::text from public.students s where s.id = pg_temp.id('irmao')), pg_temp.v('irmao'), 'E8: o irmão não muda');
select is(pg_temp.fingerprint(pg_temp.id('B')), pg_temp.v('fp_b'), 'E9: nada muda na outra academia');
select results_eq($$ select from_status::text, to_status::text, reason, changed_by from public.student_status_events
                     where student_id = pg_temp.id('kid') order by changed_at desc, (to_status = 'cancelled') desc limit 1 $$,
  $$ values ('active', 'cancelled', null::text, null::uuid) $$, 'E10: a saída entra no histórico de situação, sem motivo');

-- F. Histórico de alterações -----------------------------------------------------------------
select is_empty($$ select id, action, entity, entity_id, created_at from audit_before
                   except select id, action, entity, entity_id, created_at from public.audit_logs $$,
  'F1: nenhuma linha do Histórico some, e o quê e quando continuam');
select is_empty($$ select b.id from audit_before b join public.audit_logs l on l.id = b.id
                   where l.actor_id is distinct from b.actor_id and b.actor_id is distinct from pg_temp.id('mae_conta') $$,
  'F2: quem da equipe fez continua na linha');
select is_empty($$
  select l.id, l.entity, k.key from public.audit_logs l join audit_before b on b.id = l.id
  cross join lateral jsonb_object_keys(coalesce(l.old_data, '{}') || coalesce(l.new_data, '{}')) k (key)
  where coalesce(b.new_data, b.old_data) ->> 'student_id' = pg_temp.id('kid')::text
     or (b.entity = 'students' and b.entity_id = pg_temp.id('kid')::text)
     or (b.entity = 'guardians' and b.entity_id = pg_temp.id('mae')::text)
     or coalesce(b.new_data, b.old_data) ->> 'invoice_id' in (pg_temp.id('inv1')::text, pg_temp.id('inv2')::text)
     or coalesce(b.new_data, b.old_data) ->> 'graduation_id' = pg_temp.id('g1')::text
     or coalesce(b.new_data, b.old_data) ->> 'entry_id' in (pg_temp.id('e_1')::text, pg_temp.id('e_4')::text)
     or coalesce(b.new_data, b.old_data) ->> 'lead_id' = pg_temp.id('lead')::text
     or (b.entity = 'leads' and b.entity_id = pg_temp.id('lead')::text)
  group by l.id, l.entity, k.key
  having not exists (select 1 from private.audit_field_map m where m.entity = l.entity and m.column_name = k.key and m.show_value)
      or (l.entity, k.key) in (('students', 'declared_belt'), ('students', 'declared_degree'), ('competition_entries', 'weight_division')) $$,
  'F3: nas linhas dele só fica o campo que a tela mostra, sem a faixa declarada e sem a categoria de peso');
select ok((select new_data ->> 'amount_cents' = '20000' and new_data ->> 'method' = 'pix' from public.audit_logs
           where entity = 'payments' and entity_id = pg_temp.id('p2')::text and action = 'insert'),
  'F4: o valor e a forma do pagamento continuam na linha');
select results_eq($$ select action, entity, old_data, new_data, actor_id from public.audit_logs
                     where academy_id = pg_temp.id('A') and entity = 'students' and entity_id = pg_temp.id('kid')::text and action = 'delete' $$,
  $$ values ('delete', 'students', null::jsonb, null::jsonb, null::uuid) $$, 'F5: uma linha nova, sem conteúdo, registra a exclusão');
select is_empty($$ select b.id from audit_before b join public.audit_logs l on l.id = b.id
                   where (l.old_data, l.new_data) is distinct from (b.old_data, b.new_data)
                     and (coalesce(b.new_data, b.old_data) ->> 'student_id' in (pg_temp.id('irmao')::text, pg_temp.id('adulto')::text)
                          or b.entity_id in (pg_temp.id('irmao')::text, pg_temp.id('adulto')::text, pg_temp.id('tio')::text)) $$,
  'F6: as linhas dos outros alunos e do responsável que fica não mudam');
select tests.authenticate_as(pg_temp.id('dono'));
select ok((select count(*) > 0 and bool_and(f::text not ilike '%qzmarca%') from public.audit_feed(pg_temp.id('A')) f),
  'F7: o dono continua abrindo o Histórico, sem o marcador');
select is_empty($$ select actor_name from public.audit_actors(pg_temp.id('A')) where actor_name = 'Equipe BeltFlow' $$,
  'F8: o que a mãe fez no portal não vira "Equipe BeltFlow"');
select ok((select count(*) = 1 from public.audit_actors(pg_temp.id('A')) where actor_name = 'Conta removida'),
  'F9: aparece como "Conta removida"');
reset role;

-- G. Registros imutáveis ---------------------------------------------------------------------
select is(current_setting('beltflow.privacy_erasure', true), 'off', 'G1: a marca desliga antes de a função sair');
select throws_ok($$ update public.graduations set notes = null, justification = null where id = pg_temp.id('g0') $$, 'P0001', 'immutable_record',
  'G2: na mesma transação, a graduação continua imutável');
select throws_ok($$ update public.certificates set revocation_reason = 'Outro motivo' where id = pg_temp.id('c1') $$, 'P0001', 'immutable_record',
  'G3: o certificado também');
select throws_ok($$ update public.payments set reference = 'x' where id = pg_temp.id('p2') $$, 'P0001', 'immutable_record', 'G4: o pagamento também');
select throws_ok($$ update public.student_status_events set reason = null where student_id = pg_temp.id('adulto') $$, 'P0001', 'immutable_record',
  'G5: a mudança de situação também');
select throws_ok($$ update public.alert_events set note = null where alert_id = pg_temp.id('al_cert') $$, 'P0001', 'immutable_record',
  'G6: a nota do aviso também');
-- Com a marca ligada, só saem os textos.
select set_config('beltflow.privacy_erasure', 'on', true);
select throws_ok($$ delete from public.graduations where id = pg_temp.id('g2') $$, 'P0001', 'immutable_record', 'G7: com a marca, DELETE de graduação é recusado');
select throws_ok($$ delete from public.certificates where id = pg_temp.id('c1') $$, 'P0001', 'immutable_record', 'G8: com a marca, DELETE de certificado é recusado');
select throws_ok($$ delete from public.payments where id = pg_temp.id('p1') $$, 'P0001', 'immutable_record', 'G9: com a marca, DELETE de pagamento é recusado');
select throws_ok($$ delete from public.student_status_events where student_id = pg_temp.id('kid') $$, 'P0001', 'immutable_record',
  'G10: com a marca, DELETE da mudança de situação é recusado');
select throws_ok($$ delete from public.alert_events where alert_id = pg_temp.id('al_cert') $$, 'P0001', 'immutable_record', 'G11: com a marca, DELETE da nota é recusado');
select throws_ok($$ update public.graduations set graduated_on = graduated_on - 1 where id = pg_temp.id('g1') $$, 'P0001', 'immutable_record',
  'G12: com a marca, a data da graduação não muda');
select throws_ok($$ update public.graduations set justification = 'Outra justificativa' where id = pg_temp.id('g1') $$, 'P0001', 'immutable_record',
  'G13: com a marca, a justificativa não troca por outro texto');
select throws_ok($$ update public.graduations set notes = 'Removido a pedido' where id = pg_temp.id('g1') $$, 'P0001', 'immutable_record',
  'G14: com a marca, o texto fixo não aparece onde não havia texto');
select throws_ok($$ update public.graduations set voided_at = null, void_reason = null, voided_by = null, voider_name = null where id = pg_temp.id('g2') $$,
  'P0001', 'immutable_record', 'G15: com a marca, a anulação não volta atrás');
select throws_ok($$ update public.certificates set revoked_at = null, revocation_reason = null where id = pg_temp.id('c2') $$, 'P0001', 'immutable_record',
  'G16: com a marca, o certificado cancelado não volta a valer');
select throws_ok($$ update public.certificates set snapshot = jsonb_set(snapshot, '{belt_color}', '"black"') where id = pg_temp.id('c2') $$,
  'P0001', 'immutable_record', 'G17: com a marca, a faixa da cópia do dia não muda');
select throws_ok($$ update public.certificates set revoked_by = pg_temp.id('dono') where id = pg_temp.id('c2') $$, 'P0001', 'immutable_record',
  'G18: com a marca, ninguém entra como autor do cancelamento');
select throws_ok($$ update public.payments set amount_cents = 1 where id = pg_temp.id('p2') $$, 'P0001', 'immutable_record',
  'G19: com a marca, o valor pago não muda');
select throws_ok($$ update public.payments set reversed_at = null, reversed_by = null, reversal_reason = null where id = pg_temp.id('p1') $$,
  'P0001', 'immutable_record', 'G20: com a marca, o estorno não volta atrás');
select throws_ok($$ update public.student_status_events set to_status = 'active' where student_id = pg_temp.id('kid') and to_status = 'cancelled' $$,
  'P0001', 'immutable_record', 'G21: com a marca, a situação não muda');
select throws_ok($$ update public.alert_events set note = 'outra nota' where alert_id = pg_temp.id('al_cert') $$, 'P0001', 'immutable_record',
  'G22: com a marca, a nota do aviso não troca por outro texto');
select throws_ok($$ delete from public.students where id = pg_temp.id('kid') $$, '23503', null, 'G23: com a marca, as chaves estrangeiras continuam valendo');
select set_config('beltflow.privacy_erasure', 'off', true);
-- Um erro no meio, com a marca já ligada.
create function pg_temp.boom() returns trigger language plpgsql as $$ begin raise exception 'erro de teste'; end $$;
create trigger privacy_test_boom before update on public.payments for each row execute function pg_temp.boom();
insert into vals select 'fp_erro', pg_temp.fingerprint();
select throws_ok($$ select * from private.erase_student(pg_temp.id('adulto'), true) $$, 'P0001', 'erro de teste', 'G24: um erro no meio sai como erro');
select isnt(current_setting('beltflow.privacy_erasure', true), 'on', 'G25: depois do erro, a marca não fica ligada');
select is(pg_temp.fingerprint(), pg_temp.v('fp_erro'), 'G26: e nada do que a função já tinha feito fica');
drop trigger privacy_test_boom on public.payments;

-- H. Responsáveis ----------------------------------------------------------------------------
select is((select count(*)::int from public.guardians where id = pg_temp.id('mae')), 0, 'H1: a responsável que só tinha este aluno é apagada');
select ok((select full_name = 'Tio de Dois' and phone = '21922220001' from public.guardians where id = pg_temp.id('tio'))
          and exists (select 1 from public.student_guardians where guardian_id = pg_temp.id('tio') and student_id = pg_temp.id('irmao')),
  'H2: o que tem outro aluno fica inteiro');
select ok((select full_name = 'Professor Pai' from public.guardians where id = pg_temp.id('prof_pai'))
          and (select full_name <> '' from public.profiles where id = '55555555-5555-4555-8555-555555555555'),
  'H3: o que usa a conta de outro cadastro fica');
select set_eq($$ select note from report where item = 'Responsável' and affected = 0 $$,
  $$ values ('Fica, porque tem outro aluno vinculado: ' || pg_temp.id('tio') || '.'),
            ('Fica, porque outro cadastro usa a mesma conta: ' || pg_temp.id('prof_pai')
               || '. Se ele também pediu para sair, rode private.erase_guardian com esse id.'),
            ('Continua cadastrado, sem nenhum aluno; o vínculo com este aluno já tinha sido desfeito: ' || pg_temp.id('avo')
               || '. Se o pedido também for dele, rode private.erase_guardian com esse id.') $$,
  'H4: e a função diz por que cada um ficou, inclusive a avó desvinculada antes do pedido');
select ok((select full_name = 'Avó Desvinculada' and phone = '21922220003' from public.guardians where id = pg_temp.id('avo')),
  'H11: a avó desvinculada continua cadastrada, até alguém pedir');
select throws_ok($$ select * from private.erase_guardian(pg_temp.id('tio'), true) $$, 'P0001',
  'Este responsável está vinculado a um aluno. Desfaça o vínculo na ficha do aluno, ou apague o aluno, e rode de novo.',
  'H5: erase_guardian recusa quem está vinculado a um aluno');
select throws_ok($$ select * from private.erase_guardian(pg_temp.id('mae'), true) $$, 'P0001',
  'Nenhum responsável com este id. Ele já saiu, ou o id está errado.', 'H6: e avisa quando não acha');
insert into vals select 'fp_prof', pg_temp.fingerprint();
select matches((select string_agg(coalesce(note, ''), ' ') from private.erase_guardian(pg_temp.id('prof_pai'))), 'Prévia: nada foi gravado\. Professor Pai\.',
  'H7: a prévia do responsável diz de quem é');
select is(pg_temp.fingerprint(), pg_temp.v('fp_prof'), 'H8: e não grava nada');
select ok((select bool_or(note = 'Fica: outro cadastro usa a conta 55555555-5555-4555-8555-555555555555.')
           from private.erase_guardian(pg_temp.id('prof_pai'), true)), 'H9: apagado o cadastro de responsável, a conta do professor fica, e a função diz');
select ok(not exists (select 1 from public.guardians where id = pg_temp.id('prof_pai'))
          and (select full_name = 'priv.professor.a@beltflow.test' from public.profiles where id = '55555555-5555-4555-8555-555555555555')
          and not exists (select 1 from pg_temp.traces(array['Professor Pai', '21922220002'])),
  'H10: o responsável sai de tudo, e o professor continua na equipe com o nome dele');

-- I. Aluno com conta própria -----------------------------------------------------------------
-- O acesso ao portal foi revogado antes do pedido: a conta só aparece no convite aceito.
select tests.authenticate_as(pg_temp.id('dono'));
select public.revoke_portal_access(pg_temp.id('A'), 'student', pg_temp.id('adulto'));
reset role;
select ok((select count(*) = 1 from private.erase_student(pg_temp.id('adulto'), true)
           where item = 'Falta no painel: conta de login' and note like '%8a000000-0000-4000-8000-000000000002.'),
  'I1: a função manda apagar a conta do aluno no painel');
select is_empty($$ select * from pg_temp.traces(array['qzadulto', '21911110003', '1988-11-23']) $$, 'I2: o adulto também some de tudo');
select ok((select count(*) = 1 from private.erase_student(pg_temp.id('duplo'), true)
           where item = 'Conta de login' and note = 'Fica: outro cadastro usa a conta 8a000000-0000-4000-8000-000000000003.'),
  'I3: a conta usada em outra academia fica, e a função diz');
select ok((select full_name = 'qzduplo@beltflow.test' from public.profiles where id = '8a000000-0000-4000-8000-000000000003')
          and (select full_name = 'Qzduplo Em B' and profile_id is not null from public.students where id = '5b000000-0000-4000-8000-000000000001'),
  'I4: o perfil e o cadastro na outra academia não mudam');
select results_eq($$ select * from pg_temp.traces(array['qzduplo']) order by 1 $$,
  $$ values ('public.audit_logs: qzduplo'), ('public.profiles: qzduplo'), ('public.students: qzduplo') $$,
  'I5: fora de A, o nome dele continua só no perfil e no cadastro de B');
select is_empty($$ select id from public.audit_logs where academy_id = pg_temp.id('A') and to_jsonb(audit_logs)::text ilike '%qzduplo%' $$,
  'I6: em A, nem o Histórico guarda o nome dele');

-- J. Rodar de novo ---------------------------------------------------------------------------
insert into vals select 'fp_depois', pg_temp.fingerprint();
select is((select sum(affected)::int from private.erase_student(pg_temp.id('kid'), true)), 0, 'J1: na segunda vez, nada para mudar');
select is(pg_temp.fingerprint(), pg_temp.v('fp_depois'), 'J2: e nada muda, nem no Histórico');

-- K. Código do IP ----------------------------------------------------------------------------
delete from public.public_rate_limits;
insert into public.public_rate_limits (bucket, key_hash, window_start, count)
select 'lead_ip', repeat(to_hex(n), 64), now() - h, 1
from (values (1, interval '3 days'), (2, interval '26 hours'), (3, interval '24 hours'), (4, interval '5 minutes')) v (n, h);
select is(public.anonymize_stale_leads(), 0, 'K1: a rotina diária continua devolvendo quantos foram anonimizados');
select results_eq($$ select key_hash from public.public_rate_limits order by 1 $$, $$ values (repeat('3', 64)), (repeat('4', 64)) $$,
  'K2: o código do IP que não serve mais para nenhum limite sai; o do dia fica');

-- M. O aluno da planilha --------------------------------------------------------------------
-- Sem data de matrícula na planilha, ela é o dia da importação; o motivo fixo é o que diz que ele não é novo.
-- O "novo" entrou pelo cadastro no mesmo dia, para comparar.
insert into ids values ('planilha', '5c000000-0000-4000-8000-000000000001'), ('novo', '5c000000-0000-4000-8000-000000000002');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, enrolled_on, data_notice_version)
values (pg_temp.id('planilha'), pg_temp.id('A'), 'Aluno da Planilha', '1990-02-02', 'active', 9001, pg_temp.d(10), 'v1'),
       (pg_temp.id('novo'), pg_temp.id('A'), 'Aluno Novo', '1990-02-02', 'active', 9002, pg_temp.d(10), 'v1');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at) values
  (pg_temp.id('A'), pg_temp.id('novo'), null, 'active', 'Cadastro', pg_temp.at(10)),
  (pg_temp.id('A'), pg_temp.id('planilha'), null, 'active', 'Importação de planilha', pg_temp.at(10)),
  (pg_temp.id('A'), pg_temp.id('planilha'), 'active', 'on_leave', 'machucou o joelho', pg_temp.at(14)),
  (pg_temp.id('A'), pg_temp.id('planilha'), 'on_leave', 'active', 'Cadastro', pg_temp.at(16));
create function pg_temp.new_enrollments() returns setof uuid language sql stable as $$
  select r.row_id from private.results_rows(pg_temp.id('A'), pg_temp.v('month')::date, private.today_in(pg_temp.id('A')), now()) r
  where r.metric = 'new_enrollments' $$;
-- Graduação dele e do irmão no mesmo dia, para a parte N.
select tests.authenticate_as(pg_temp.id('dono'));
select public.confirm_starting_belt(pg_temp.id(n), (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = pg_temp.id('A') and s.track = 'adults' and l.belt = 'white'), 0::smallint, pg_temp.d(-700), null, null, null, null)
from unnest(array['planilha', 'irmao']) n;
insert into ids select 'g_' || n, public.approve_graduation(pg_temp.id(n), (select l.id from public.belt_levels l
  join public.belt_systems s on s.id = l.system_id
  where l.academy_id = pg_temp.id('A') and s.track = 'adults' and l.belt = 'blue'), 0::smallint, pg_temp.d(10), null, null, 'fora da regra')
from unnest(array['planilha', 'irmao']) n;
select public.issue_certificate(pg_temp.id('g_planilha'), 'cb000000-0000-4000-8000-000000000003', 1);
reset role;
insert into vals select 'results_m', pg_temp.results();
select set_eq($$ select * from pg_temp.new_enrollments() $$, $$ values (pg_temp.id('novo')) $$,
  'M1: antes, o aluno da planilha não conta em Novas matrículas, e o do cadastro conta');
select ok((select sum(affected) > 0 from private.erase_student(pg_temp.id('planilha'), true)), 'M2: os dados dele são apagados');
select set_eq($$ select * from pg_temp.new_enrollments() $$, $$ values (pg_temp.id('novo')) $$, 'M3: depois, continua fora de Novas matrículas');
select is(pg_temp.results(), pg_temp.v('results_m'), 'M4: e os Resultados não mudam, linha por linha');
select results_eq($$ select reason from public.student_status_events where student_id = pg_temp.id('planilha') order by changed_at $$,
  $$ values ('Importação de planilha'), (null::text), ('Cadastro'), (null) $$,
  'M5: ficam os dois motivos que o sistema grava, e sai o que alguém escreveu');

-- N. O aluno removido não pede certificado --------------------------------------------------
select private.refresh_alerts_core(pg_temp.id('A'), private.today_in(pg_temp.id('A')), now(), false, true);
select results_eq($$ select student_id from public.alerts where academy_id = pg_temp.id('A') and kind = 'certificate_pending' and status = 'open' $$,
  $$ values (pg_temp.id('irmao')) $$, 'N1: Ações pede o certificado do irmão, e não o do aluno removido');
select tests.authenticate_as(pg_temp.id('dono'));
select results_eq($$ select student_id from public.certificate_candidates(pg_temp.id('A'), pg_temp.d(1), pg_temp.d(28)) $$,
  $$ values (pg_temp.id('irmao')) $$, 'N2: a tela Certificados mostra só o irmão');
select is_empty($$ select * from public.certificate_candidates(pg_temp.id('A'), pg_temp.d(1), pg_temp.d(28), pg_temp.id('planilha')) $$,
  'N3: a ficha do removido também não oferece certificado');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_planilha'), 'cb000000-0000-4000-8000-000000000004', 1) $$, 'P0001',
  'certificate_not_eligible', 'N4: a emissão avulsa é recusada');
select is(public.issue_certificates_for_date(pg_temp.id('A'), pg_temp.d(10), 1), 1, 'N5: a emissão do dia faz só o do irmão');
reset role;
select is((select sum(affected)::int from private.erase_student(pg_temp.id('planilha'), true)), 0, 'N6: e rodar a exclusão de novo não muda nada');
select ok(not has_function_privilege('authenticated', 'private.is_erased_student(uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute'),
  'N7: as permissões da lista não mudam, e a função nova não é da API');

-- O. O que está sendo gravado na hora -------------------------------------------------------
-- Duas sessões não cabem no pgTAP: aqui só a ordem das travas, antes da primeira limpeza.
select matches(pg_get_functiondef('private.erase_student(uuid, boolean)'::regprocedure),
  'students s [^;]*for update;.*graduations g [^;]*order by g\.id for update;.*invoices i [^;]*order by i\.id for update;'
  || '.*competition_entries e [^;]*order by e\.id for update;.*alerts x [^;]*order by x\.id for update;'
  || '.*leads l [^;]*order by l\.id for update;.*delete from public\.portal_invitations',
  'O1: a exclusão espera quem está gravando num registro do aluno, sempre na mesma ordem');

-- L. Texto novo precisa ser classificado ------------------------------------------------------
-- Uma tabela nova que aponta para o aluno, ou uma coluna de texto nova nas que já existem, derruba estes
-- testes. Antes de pôr o nome aqui: se ela guarda texto livre ou dado da pessoa, private.erase_student (e a
-- guarda, se o registro for imutável) precisa limpar, e o menor da parte D precisa ter o marcador nela.
select is_empty($$
  select distinct c.table_name::text from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
  where c.table_schema in ('public', 'private')
    and c.column_name in ('student_id', 'guardian_id', 'lead_id', 'invoice_id', 'graduation_id', 'entry_id', 'alert_id',
                          'converted_student_id', 'subscription_id', 'profile_id')
    and c.table_name <> all ('{alert_events,alerts,attendance,attendance_mark_clock,certificates,class_enrollments,
      competition_entries,competition_results,graduations,guardians,invoices,lead_events,leads,notices,payments,platform_invoice_emails,platform_invoice_extras,platform_payments,
      portal_invitations,student_declared_belt_dates,student_guardians,student_messages,student_notes,student_planned_absences,student_ranks,student_status_events,
      student_subscriptions,students}'::text[]) $$,
  'L1: nenhuma tabela nova com dado do aluno ficou fora da exclusão');
select is_empty($$
  select c.table_name || '.' || c.column_name from information_schema.columns c
  where c.table_schema = 'public' and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
    and c.table_name = any ('{alert_events,alerts,attendance,attendance_mark_clock,certificates,class_enrollments,
      competition_entries,competition_results,graduations,guardians,invoices,lead_events,leads,notices,payments,portal_invitations,
      profiles,student_declared_belt_dates,student_guardians,student_messages,student_notes,student_planned_absences,student_ranks,student_status_events,
      student_subscriptions,students}'::text[])
    and c.table_name || '.' || c.column_name <> all ('{
      alert_events.note,alerts.details,certificates.snapshot,certificates.revocation_reason,competition_entries.weight_division,
      competition_results.notes,graduations.justification,graduations.notes,graduations.void_reason,guardians.full_name,
      guardians.search_name,guardians.email,guardians.phone,invoices.cancel_reason,lead_events.outcome,lead_events.note,
      leads.full_name,leads.phone,leads.email,leads.participant_first_name,leads.message,payments.reference,
      payments.reversal_reason,portal_invitations.email,portal_invitations.token_hash,profiles.full_name,student_messages.body,student_notes.body,
      notices.kind,notices.ref,notices.channel,notices.status,
      student_status_events.reason,student_subscriptions.notes,student_subscriptions.void_reason,students.full_name,
      students.search_name,students.email,students.phone,students.photo_path,
      alert_events.kind,alert_events.channel,alert_events.outcome,alert_events.reason,alert_events.evidence,alerts.kind,
      alerts.subject_type,alerts.dedupe_key,alerts.status,alerts.close_reason,alerts.evidence,certificates.number,
      competition_entries.age_division,competition_entries.status,competition_results.placement,
      graduations.official_exceptions,graduations.criteria_snapshot,graduations.approver_name,graduations.voider_name,
      lead_events.kind,lead_events.from_stage,lead_events.to_stage,lead_events.channel,lead_events.lost_reason,
      lead_events.preferred_period,leads.preferred_period,leads.source,leads.stage,leads.lost_reason,leads.consent_text_version,
      portal_invitations.kind,portal_invitations.accepted_terms_version,students.data_notice_version}'::text[]) $$,
  'L2: nenhuma coluna de texto nova ficou fora da exclusão');

select * from finish();
rollback;
