-- Apagar uma academia inteira (migration 20270101001400_erase_academy.sql; docs/OPERATIONS.md, seção 10).
-- A. Quem executa: nenhum papel da API. B. Recusas: contrato valendo, endereço errado, id que não existe,
--    tabela nova fora da lista. C. A prévia não grava nada. D. Depois de apagar: nenhuma linha da academia em
--    nenhuma tabela (o teste anda pelo catálogo), e nada dela nos textos. E. O que fica: a assinatura com a
--    BeltFlow. F. A outra academia e a conta usada nas duas não mudam. G. Registros imutáveis: a marca só
--    vale para a academia da vez, com o contrato encerrado, e nunca para as faturas da BeltFlow.
-- H. A Plataforma continua funcionando. I. Rodar de novo não muda nada.
-- As duas academias nascem aqui, iguais, com linha em todas as tabelas; nada depende do seed.
begin;
select plan(42);

select tests.create_user('99999999-9999-4999-8999-999999999999', 'fim.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('dono_A', '1a000000-0000-4000-8000-000000000001'), ('dono_B', '1b000000-0000-4000-8000-000000000001'),
  ('aluno_A', '1a000000-0000-4000-8000-000000000002'), ('aluno_B', '1b000000-0000-4000-8000-000000000002'),
  ('dupla', '1c000000-0000-4000-8000-000000000001'), ('nunca', '1c000000-0000-4000-8000-000000000002'),
  ('espera', '1c000000-0000-4000-8000-000000000003');
select tests.create_user(pg_temp.id('dono_A'), 'qzfim.dono@beltflow.test');
select tests.create_user(pg_temp.id('dono_B'), 'outra.dono@beltflow.test');
select tests.create_user(pg_temp.id('aluno_A'), 'qzfim.aluno@beltflow.test');
select tests.create_user(pg_temp.id('aluno_B'), 'outra.aluno@beltflow.test');
-- Professora nas duas academias: a conta dela tem de sobreviver.
select tests.create_user(pg_temp.id('dupla'), 'dupla@beltflow.test');
-- Quem criou a conta pelo convite da A e nunca aceitou; e quem trabalha na A e tem convite aberto na B.
select tests.create_user(pg_temp.id('nunca'), 'qzfim.convite@beltflow.test');
select tests.create_user(pg_temp.id('espera'), 'espera@beltflow.test');
update public.profiles set full_name = 'Qzfim Nunca Aceitou' where id = pg_temp.id('nunca');
update public.profiles set full_name = 'Professor Em Espera' where id = pg_temp.id('espera');
update public.profiles set full_name = 'Qzfim Dono' where id = pg_temp.id('dono_A');
update public.profiles set full_name = 'Qzfim Aluno' where id = pg_temp.id('aluno_A');
update public.profiles set full_name = 'Professora Das Duas' where id = pg_temp.id('dupla');

create function pg_temp.build(p text, p_mark text) returns void language plpgsql as $$
declare
  v_a uuid := pg_temp.id(p);
  v_owner uuid := pg_temp.id('dono_' || p);
  v_student uuid; v_other uuid; v_class uuid; v_session uuid; v_plan uuid; v_invoice uuid; v_grad uuid;
  v_lead uuid; v_camp uuid; v_note uuid; v_entry uuid; v_alert uuid; v_white uuid; v_blue uuid; v_member uuid; v_token text;
  -- O "hoje" da academia, não o do servidor (UTC): das 21h à meia-noite de Brasília eles são dias diferentes.
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into public.academies (id, name, slug) values (v_a, 'Academia ' || p_mark, 'fim-' || lower(p));
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
  values (v_a, (select x.id from public.platform_plans x where x.code = 'start' and x.is_current), 'active', '2026-01-01', 10, 7990);
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (v_a, '2026-05-01', 7990, '2026-05-10');
  insert into public.academy_memberships (academy_id, user_id, role) values (v_a, v_owner, 'owner') returning id into v_member;
  insert into public.academy_memberships (academy_id, user_id, role) values (v_a, pg_temp.id('dupla'), 'instructor');
  update public.academy_settings set phone = '21933330000', city = p_mark, state = 'RJ' where academy_id = v_a;
  select l.id into v_white from public.belt_levels l join public.belt_systems s on s.id = l.system_id
    where l.academy_id = v_a and s.track = 'adults' and l.belt = 'white';
  select l.id into v_blue from public.belt_levels l join public.belt_systems s on s.id = l.system_id
    where l.academy_id = v_a and s.track = 'adults' and l.belt = 'blue';

  perform tests.authenticate_as(v_owner);
  perform public.save_instructor(v_a, null, p_mark || ' Mestre', 'black', 4::smallint, v_member, true);
  perform public.create_invitation(v_a, p_mark || '.convite@beltflow.test', 'instructor');
  v_student := public.create_student(v_a, p_mark || ' Aluno', '1990-01-01', p_mark || '@beltflow.test', '21944440000', 'active', null, 'white', 0::smallint, 'v1');
  v_other := public.create_student(v_a, p_mark || ' Outro', '1991-01-01', null, null, 'active', null, 'white', 1::smallint, 'v1');
  perform public.create_and_link_guardian(v_student, p_mark || ' Mãe', p_mark || '.mae@beltflow.test', null, 'mother', true);
  perform public.add_student_note(v_student, p_mark || ' observação');
  perform public.change_student_status(v_other, 'on_leave', p_mark || ' viajou');
  perform public.confirm_starting_belt(v_student, v_white, 0::smallint, '2019-01-01', null, null, null, null);
  v_grad := public.approve_graduation(v_student, v_blue, 0::smallint, '2024-02-02', null, null, p_mark || ' justificativa');
  perform public.issue_certificate(v_grad, gen_random_uuid(), 1);
  v_plan := public.save_membership_plan(v_a, null, p_mark || ' Mensal', 15000, null);
  perform public.subscribe_student(v_student, v_plan, date_trunc('month', v_today)::date, null, null, null, p_mark || ' nota');
  perform public.generate_invoices(v_a, date_trunc('month', v_today)::date);
  select i.id into v_invoice from public.invoices i where i.academy_id = v_a;
  perform public.record_payment(v_invoice, 5000, v_today, 'cash', p_mark || ' recibo');
  v_lead := public.create_lead(v_a, 'walk_in', p_mark || ' Interessado', '21955550000', null, false, null, null, null, null, p_mark || ' quer conhecer');
  perform public.add_lead_event(v_lead, 'note', null, null, p_mark || ' nota');
  select t.token into v_token from public.create_portal_invitation(v_a, 'student', v_student) t;
  perform public.send_support_message(v_a, 'question', p_mark || ' mensagem', null);
  perform public.dismiss_onboarding(v_a);
  perform set_config('role', 'postgres', true);

  perform tests.authenticate_as(pg_temp.id('aluno_' || p));
  perform set_config('role', 'postgres', true);
  update public.students set profile_id = pg_temp.id('aluno_' || p) where id = v_student;
  insert into public.student_declared_belt_dates (student_id, academy_id, belt_since) values (v_other, v_a, '2020-01-01');
  insert into public.classes (academy_id, name) values (v_a, p_mark || ' Turma') returning id into v_class;
  insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes) values (v_a, v_class, 1, '19:00', 60);
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on) values (v_a, v_class, v_student, v_today - 30);
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
  values (v_a, v_class, v_today, now() - interval '1 hour', 60) returning id into v_session;
  insert into public.attendance (academy_id, session_id, student_id, status) values (v_a, v_session, v_student, 'present');
  insert into public.attendance_mark_clock (academy_id, session_id, student_id, tab_id, seq) values (v_a, v_session, v_student, gen_random_uuid(), 1);
  insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details)
  values (v_a, 'absence_short', 'student', v_student, v_student, 'absence:' || v_student, jsonb_build_object('contato', p_mark)) returning id into v_alert;
  insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, note) values (v_a, v_alert, 'action', 'phone', 'reached', p_mark || ' nota');
  insert into public.message_templates (academy_id, kind, body) values (v_a, 'absence_short', p_mark || ' modelo');
  insert into public.championships (academy_id, name, organizer, city, state, starts_on, ends_on, official_url)
  values (v_a, p_mark || ' Copa', 'other', 'Cidade', 'RJ', v_today, v_today, 'https://campeonatos.beltflow.test/copa') returning id into v_camp;
  insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division, status)
  values (v_a, v_camp, v_student, 'blue', 'adult', p_mark || ' leve', 'registered') returning id into v_entry;
  insert into public.competition_results (academy_id, entry_id, placement, notes) values (v_a, v_entry, 'gold', p_mark || ' venceu');
  insert into public.academy_sites (academy_id, headline, privacy_text_version) values (v_a, p_mark || ' site', 'v1');
  insert into public.platform_contract_acceptances (academy_id, version, sha256, terms, accepted_by, accepted_name, accepted_email)
  select v_a, v.version, v.sha256, private.platform_contract_terms(v_a), v_owner, p_mark || ' Dono', p_mark || '.dono@beltflow.test' from public.platform_contract_versions v where v.version = 1;
  insert into public.platform_invoice_extras (academy_id, invoice_id, description, amount_cents)
  select v_a, i.id, 'Personalização do aplicativo', 10000 from public.platform_invoices i where i.academy_id = v_a;
  insert into public.platform_invoice_emails (academy_id, invoice_id, user_id, kind, delivery_id, status, claimed_at)
  select v_a, i.id, v_owner, 'overdue', gen_random_uuid(), 'sent', now() from public.platform_invoices i where i.academy_id = v_a;
  insert into public.academy_app_looks (academy_id, short_name, app_name, color, icon_set, status, submitted_by)
  values (v_a, left(p_mark, 12), p_mark || ' aplicativo', '#1b3a6b', gen_random_uuid(), 'waiting', v_owner);
  insert into public.student_imports (academy_id, created_count, inactive_minor_count, skipped_count, error_count, notice_version) values (v_a, 1, 0, 0, 0, 'v1');
  insert into public.data_exports (academy_id, exported_by) values (v_a, v_owner);
  insert into public.reported_baselines (academy_id, source, new_enrollments) values (v_a, p_mark || ' caderno', 1);
  insert into public.announcements (academy_id, title, body, audience, expires_on, created_by)
  values (v_a, p_mark || ' recado', p_mark || ' avisa', 'classes', v_today, v_owner) returning id into v_note;
  insert into public.announcement_classes (academy_id, announcement_id, class_id) values (v_a, v_note, v_class);
  insert into public.no_class_periods (academy_id, starts_on, ends_on, audience, reason, created_by)
  values (v_a, v_today, v_today, 'classes', p_mark || ' feriado', v_owner) returning id into v_note;
  insert into public.no_class_period_classes (academy_id, period_id, class_id) values (v_a, v_note, v_class);
  insert into public.student_planned_absences (academy_id, student_id, away_until, created_by) values (v_a, v_student, v_today, v_owner);
  insert into public.student_messages (academy_id, student_id, body, created_by) values (v_a, v_student, p_mark || ' treinou bem', v_owner);
  insert into public.student_message_recipients (academy_id, message_id, user_id) select v_a, m.id, v_owner from public.student_messages m where m.academy_id = v_a;
  insert into public.academy_notice_settings (academy_id, invoice_overdue) values (v_a, true);
  insert into public.notice_preferences (academy_id, user_id, muted) values (v_a, v_owner, '{staff_overdue}');
  insert into public.notice_turns (academy_id, turn_at) values (v_a, now());
  insert into public.notices (academy_id, user_id, kind, ref, student_id, channel, status, delivery_id, claimed_at)
  values (v_a, v_owner, 'staff_overdue', p_mark, v_student, 'push', 'sent', gen_random_uuid(), now());
  insert into public.push_devices (academy_id, user_id, session_id, endpoint, p256dh, auth_secret)
  values (v_a, v_owner, gen_random_uuid(), 'https://web.push.apple.com/' || p_mark, 'B' || repeat('a', 86), repeat('a', 22));
  insert into private.action_rate_limits (bucket, key, window_start, count) values ('invitation', v_a, now(), 1)
    on conflict do nothing;
  insert into storage.objects (bucket_id, name) values
    ('student-photos', v_a || '/' || v_student || '/' || gen_random_uuid() || '.jpg'),
    ('academy-assets', v_a || '/certificate-logo-' || gen_random_uuid() || '.png'),
    ('site-assets', v_a || '/logo-' || gen_random_uuid() || '.png');
end $$;
insert into public.platform_contract_versions (version, title, body) values (1, 'Contrato fictício', repeat('Texto fictício. ', 20) || 'Fim.')
  on conflict (version) do nothing;
select pg_temp.build('A', 'qzfim');
select pg_temp.build('B', 'outra');
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.id('A'), pg_temp.id('espera'), 'instructor');
select tests.authenticate_as(pg_temp.id('dono_B'));
select public.create_invitation(pg_temp.id('B'), 'Espera@beltflow.test', 'instructor');
reset role;

-- Linhas da academia em cada tabela que tem academy_id.
create function pg_temp.rows_of(p_academy uuid) returns table (tab text, n bigint) language plpgsql stable as $$
begin
  for tab in select c.oid::regclass::text from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'academy_id' and not a.attisdropped
             where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p') order by 1 loop
    execute format('select count(*) from %s t where t.academy_id = %L', tab, p_academy) into n;
    return next;
  end loop;
end $$;
create function pg_temp.fingerprint(p_academy uuid default null) returns text language plpgsql stable as $$
declare v_t regclass; v_one text; v_all text := '';
begin
  for v_t in select c.oid::regclass from pg_class c
             where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p')
               and (p_academy is null or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'academy_id' and not a.attisdropped))
             order by 1 loop
    execute format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %s x %s', v_t,
      case when p_academy is not null then format('where x.academy_id = %L', p_academy) else '' end) into v_one;
    v_all := v_all || v_t || v_one;
  end loop;
  return md5(v_all);
end $$;
create function pg_temp.traces(p_mark text) returns setof text language plpgsql stable as $$
declare v_t regclass; v_found boolean;
begin
  for v_t in select c.oid::regclass from pg_class c where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p') order by 1 loop
    execute format('select exists (select 1 from %s x where x::text ilike %L)', v_t, '%' || p_mark || '%') into v_found;
    if v_found then return next v_t::text; end if;
  end loop;
end $$;

-- A. Quem executa -----------------------------------------------------------------------------------
select ok(not has_function_privilege(r, 'private.erase_academy(uuid, text)', 'execute')
          and not has_function_privilege(r, 'private.erasing_academy(uuid)', 'execute'), 'A: ' || r || ' não executa')
from unnest(array['anon', 'authenticated', 'service_role']) r;
select is((select array_agg(tab order by tab) from pg_temp.rows_of(pg_temp.id('A')) where n = 0), array['platform_payments', 'platform_subscription_events'],
  'A4: o cenário tem linha em todas as tabelas (tabela nova: acrescente ao cenário e à função)');

-- B. Recusas ------------------------------------------------------------------------------------------
select throws_like($$ select * from private.erase_academy(pg_temp.id('A')) $$, '%não está encerrado%', 'B1: com o contrato valendo, nem a prévia');
select throws_like($$ select * from private.erase_academy(gen_random_uuid()) $$, 'Nenhuma academia%', 'B2: id que não existe');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.id('A'), 'academy_request', null);
reset role;
select throws_like($$ select * from private.erase_academy(pg_temp.id('A')) $$, '%não está encerrado%', 'B3: suspensa ainda pode voltar: recusa');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.cancel_academy_subscription(pg_temp.id('A'), 'Fim do piloto');
reset role;
select throws_like($$ select * from private.erase_academy(pg_temp.id('A'), 'fim-b') $$, '%Nada foi apagado%', 'B4: o endereço de outra academia não confirma');
select throws_like($$ select * from private.erase_academy(pg_temp.id('A'), '') $$, '%Nada foi apagado%', 'B5: endereço vazio não confirma');
create table public.tabela_nova_qualquer (academy_id uuid);
select throws_like($$ select * from private.erase_academy(pg_temp.id('A'), 'fim-a') $$, '%tabela_nova_qualquer%', 'B6: tabela nova fora da lista: para e diz qual');
drop table public.tabela_nova_qualquer;

-- G. Registros imutáveis: a marca ligada à mão -----------------------------------------------
select set_config('beltflow.academy_erasure', pg_temp.id('B')::text, true);
select throws_ok($$ delete from public.payments where academy_id = pg_temp.id('B') $$, 'P0001', 'immutable_record', 'G1: com o contrato valendo, a marca não abre nada');
-- Com os dois contratos encerrados, só o id separa uma academia da outra.
update public.platform_subscriptions set stored_status = 'cancelled' where academy_id = pg_temp.id('B');
select set_config('beltflow.academy_erasure', pg_temp.id('A')::text, true);
select throws_ok(format('delete from public.%I where academy_id = pg_temp.id(''B'')', t), 'P0001', 'immutable_record', 'G2: a marca da A não apaga da B: ' || t)
from unnest(array['certificates', 'invoices', 'certificate_settings', 'student_imports', 'data_exports', 'lead_events', 'alert_events', 'student_status_events']) t;
select throws_ok($$ delete from public.platform_invoices where academy_id = pg_temp.id('A') $$, 'P0001', 'immutable_record', 'G3: a fatura da BeltFlow não sai nem com a marca');
select throws_ok($$ update public.payments set amount_cents = 1 where academy_id = pg_temp.id('A') $$, 'P0001', 'immutable_record', 'G4: a marca só deixa apagar, nunca alterar');
select set_config('beltflow.academy_erasure', '', true);
select throws_ok($$ delete from public.graduations where academy_id = pg_temp.id('A') $$, 'P0001', 'immutable_record', 'G5: sem a marca, continua imutável');

-- C. Prévia -------------------------------------------------------------------------------------------
create temporary table before on commit drop as select pg_temp.fingerprint() as everything, pg_temp.fingerprint(pg_temp.id('B')) as b;
create temporary table preview on commit drop as select * from private.erase_academy(pg_temp.id('A'));
select is(pg_temp.fingerprint(), (select everything from before), 'C1: a prévia não muda nenhuma linha de nenhuma tabela');
select is((select item from preview limit 1), 'Prévia: nada foi gravado', 'C2: e diz que é prévia');
select is((select count(*)::int from preview where item like 'Falta no painel: arquivos'), 3, 'C3: aponta as três pastas de arquivos');
select is(current_setting('beltflow.academy_erasure', true), '', 'C4: a marca não fica ligada');

-- D. Apagar ---------------------------------------------------------------------------------------------
create temporary table done on commit drop as select * from private.erase_academy(pg_temp.id('A'), 'fim-a');
select is((select jsonb_object_agg(tab, n) from pg_temp.rows_of(pg_temp.id('A')) where n > 0) - 'platform_subscription_events' - 'audit_logs',
  '{"academy_settings": 1, "platform_subscriptions": 1, "platform_invoices": 1, "platform_invoice_extras": 1, "platform_contract_acceptances": 1}'::jsonb, 'D1: só sobram a linha de configurações e a assinatura com a BeltFlow');
select results_eq($$ select x from pg_temp.traces('qzfim') x $$, array['academies'], 'D2: o nome dela só aparece no cadastro da academia');
select is((select row(phone, city, state)::text from public.academy_settings where academy_id = pg_temp.id('A')), '(,,)', 'D3: sem telefone, cidade e UF');
select results_eq($$ select distinct entity from public.audit_logs where academy_id = pg_temp.id('A') and entity not like 'platform\_%' $$,
  array['academies'], 'D4: do histórico fica uma linha sem conteúdo, dizendo que foi apagada');

-- E, F. O que fica --------------------------------------------------------------------------------------
select is((select (name, slug)::text from public.academies where id = pg_temp.id('A')), '("Academia qzfim",fim-a)', 'E1: o nome e o endereço ficam, para as faturas');
select results_eq($$ select version, sha256, accepted_name, accepted_email from public.platform_contract_acceptances where academy_id = pg_temp.id('A') $$,
  $$ select v.version, v.sha256, null::text, null::text from public.platform_contract_versions v where v.version = 1 $$,
  'E2: o aceite do contrato fica, com a versão e o código do texto, sem o nome e o e-mail de quem aceitou');
select is(pg_temp.fingerprint(pg_temp.id('B')), (select b from before), 'F1: nenhuma linha da outra academia mudou');
select is((select full_name from public.profiles where id = pg_temp.id('dupla')), 'Professora Das Duas', 'F2: a conta usada na outra academia fica');
select ok((select note like '%' || pg_temp.id('dono_A') || '%' and note like '%' || pg_temp.id('aluno_A') || '%' and note not like '%' || pg_temp.id('dupla') || '%'
           from done where item = 'Falta: contas de login'), 'F3: o resultado diz as contas a apagar, sem a que fica');
select ok((select note like '%' || pg_temp.id('nunca') || '%' from done where item = 'Falta: contas de login'),
  'F4: entra na lista quem criou a conta pelo convite e nunca aceitou');
select ok((select note not like '%' || pg_temp.id('espera') || '%' from done where item = 'Falta: contas de login')
          and (select full_name from public.profiles where id = pg_temp.id('espera')) = 'Professor Em Espera',
  'F5: quem tem convite aberto em outra academia fica, com o nome');
select is((select note from preview where item = 'Falta: contas de login'), (select note from done where item = 'Falta: contas de login'),
  'F6: a prévia já traz os mesmos ids');

-- H, I ----------------------------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select effective_status || active_students from public.platform_academies_overview() where academy_id = pg_temp.id('A')), 'cancelled0',
  'H1: a Plataforma ainda lista a academia, encerrada e sem alunos');
select throws_ok($$ select public.platform_save_academy_site('fim-a', 'Site de volta', null, null, '21999990000', null, null, null, 'v1') $$,
  'P0001', 'platform_status_transition_invalid', 'H2: o site de quem encerrou o contrato não volta');
reset role;
select ok(exists (select 1 from pg_indexes where indexname = 'attendance_mark_clock_student_idx'), 'H3: o índice que deixa a exclusão caber no tempo do painel');
reset role;
create temporary table again on commit drop as select pg_temp.fingerprint() as f;
select * from private.erase_academy(pg_temp.id('A'), 'fim-a');
select is(pg_temp.fingerprint(), (select f from again), 'I1: rodar de novo não muda nada');

select * from finish();
rollback;
