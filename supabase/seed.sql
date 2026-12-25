-- =============================================================================
-- Seed EXCLUSIVAMENTE SINTÉTICO para desenvolvimento local.
-- Nunca aplicar em produção. Nenhum dado real de pessoas.
-- Senha de todos os usuários de teste: BeltFlow2026  (somente ambiente local)
-- =============================================================================

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000',
  'a0000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated',
  'superadmin@beltflow.test',
  extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Super Admin (teste)"}',
  now(), now(), '', '', '', ''
);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  gen_random_uuid(),
  'a0000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000001',
  '{"sub":"a0000000-0000-4000-8000-000000000001","email":"superadmin@beltflow.test","email_verified":true}',
  'email', now(), now(), now()
);

insert into public.platform_admins (user_id) values ('a0000000-0000-4000-8000-000000000001');

-- =============================================================================
-- Sprint 02 — academia de demonstração (dados 100% fictícios)
-- Logins locais (senha BeltFlow2026): demo.dono@ / demo.admin@ / demo.professor@ / demo.financeiro@ beltflow.test
-- Telefones com DDD 20, que não é atribuído no Brasil: nenhum número do seed é de alguém.
-- =============================================================================
do $$
declare
  v_users jsonb := '[
    ["b0000000-0000-4000-8000-000000000001","demo.dono@beltflow.test","Mestre Demo (teste)","owner"],
    ["b0000000-0000-4000-8000-000000000002","demo.admin@beltflow.test","Admin Demo (teste)","admin"],
    ["b0000000-0000-4000-8000-000000000003","demo.professor@beltflow.test","Professor Demo (teste)","instructor"],
    ["b0000000-0000-4000-8000-000000000004","demo.financeiro@beltflow.test","Financeiro Demo (teste)","financial"]
  ]';
  u jsonb;
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_first text[] := array['Ana','Bruno','Carla','Diego','Eduarda','Felipe','Gabriela','Henrique','Isabela','João',
                          'Karina','Lucas','Marina','Nicolas','Olívia','Pedro','Rafaela','Samuel','Tainá','Vitor'];
  v_last text[] := array['Almeida','Barros','Castro','Duarte','Esteves','Farias','Gomes','Lima','Moraes','Nogueira'];
  v_adult_belts public.belt_color[] := array['white','white','white','blue','blue','purple','brown','black'];
  v_kid_belts public.belt_color[] := array['white','grey_white','grey','yellow_white','yellow','orange'];
  i int;
  v_student uuid;
  v_guardian uuid;
  v_kid boolean;
  v_status public.student_status;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', (u->>0)::uuid, 'authenticated', 'authenticated', u->>1,
      extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u->>2), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), (u->>0)::uuid, u->>0,
      jsonb_build_object('sub', u->>0, 'email', u->>1, 'email_verified', true), 'email', now(), now(), now());
  end loop;

  insert into public.academies (id, name, slug, created_by)
  values (v_academy, 'Academia Demo', 'academia-demo', 'a0000000-0000-4000-8000-000000000001');
  update public.academy_settings set phone = '2030000000', city = 'Rio de Janeiro', state = 'RJ' where academy_id = v_academy;
  for u in select * from jsonb_array_elements(v_users) loop
    insert into public.academy_memberships (academy_id, user_id, role)
    values (v_academy, (u->>0)::uuid, (u->>3)::public.academy_role);
  end loop;

  insert into public.instructors (academy_id, full_name, belt, degree, membership_id)
  select v_academy, 'Mestre Demo (teste)', 'black', 4, m.id from public.academy_memberships m
  where m.academy_id = v_academy and m.role = 'owner';
  insert into public.instructors (academy_id, full_name, belt, degree, membership_id)
  select v_academy, 'Professor Demo (teste)', 'brown', 2, m.id from public.academy_memberships m
  where m.academy_id = v_academy and m.role = 'instructor';
  insert into public.instructors (academy_id, full_name, belt, degree) values (v_academy, 'Professora Convidada (teste)', 'black', 1);

  for i in 1..30 loop
    v_kid := i % 3 = 0;
    v_status := case when i % 10 = 0 then 'on_leave' when i % 7 = 0 then 'experimental' when i % 13 = 0 then 'inactive' else 'active' end;
    insert into public.students (academy_id, full_name, birth_date, phone, status, registration_number, enrolled_on,
      declared_belt, declared_degree, data_notice_version, created_by)
    values (v_academy,
      v_first[1 + (i * 7) % 20] || ' ' || v_last[1 + (i * 3) % 10] || ' (fictício)',
      case when v_kid then (current_date - ((6 + i % 9) * 365 + i))::date else (current_date - ((19 + i % 25) * 365 + i))::date end,
      case when v_kid then null else '2099' || lpad((7000000 + i)::text, 7, '0') end,
      v_status, i, (current_date - (i * 17)),
      case when v_kid then v_kid_belts[1 + i % 6] else v_adult_belts[1 + i % 8] end,
      (i % 5)::smallint, 'demo-v1', 'b0000000-0000-4000-8000-000000000001')
    returning id into v_student;
    insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by, changed_at)
    values (v_academy, v_student, null, v_status, 'Cadastro (seed)', 'b0000000-0000-4000-8000-000000000001', now() - (i || ' days')::interval);
    if v_kid then
      insert into public.guardians (academy_id, full_name, phone, created_by)
      values (v_academy, 'Responsável ' || v_last[1 + (i * 3) % 10] || ' (fictício)', '2098' || lpad((8000000 + i)::text, 7, '0'),
              'b0000000-0000-4000-8000-000000000001')
      returning id into v_guardian;
      insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
      values (v_academy, v_student, v_guardian, (case when i % 2 = 0 then 'mother' else 'father' end)::public.guardian_relationship, true,
              'b0000000-0000-4000-8000-000000000001');
    end if;
  end loop;
  update public.academy_counters set next_registration = 31 where academy_id = v_academy;
end $$;

-- =============================================================================
-- Sprint 03 — turmas, grade, matrículas, aulas e presenças da Academia Demo
-- Datas relativas a "hoje" no fuso da academia (não ao current_date do servidor,
-- que está em UTC): a demonstração está sempre fresca.
--   Turmas: "Adulto — Fundamentos" (seg, qua e sex 19:00, 90 min, 16+), "Kids — 6 a
--   11 anos" (ter e qui 17:30, 60 min) e "Treino livre" (todo dia 07:00, 60 min, o
--   que garante uma aula hoje em qualquer dia da semana).
--   Matrículas pela idade: adultos no Adulto, crianças de 6 a 11 no Kids, os de 12
--   anos e alguns adultos no Treino livre, e uma matrícula encerrada (histórico).
--   Aulas dos últimos 10 dias, sem hoje: fechadas, com presenças determinísticas
--   (presente, falta e justificada), uma presença avulsa e uma aula cancelada.
-- O seed grava direto (sem RPC), respeitando as regras do banco: data local e início
-- coerentes com o fuso, avulso só presente, aluno trancado sem falta, inativo fora.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_teacher uuid := 'b0000000-0000-4000-8000-000000000003';
  v_tz text := private.academy_timezone('d0000000-0000-4000-8000-000000000001');
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_adult uuid;
  v_kids uuid;
  v_open uuid;
  v_session uuid;
  v_starts timestamptz;
  v_ends timestamptz;
  v_by uuid;
  r record;
begin
  insert into public.classes (academy_id, name, audience, min_age, max_age, default_instructor_id, capacity, created_by)
  values (v_academy, 'Adulto — Fundamentos', 'adults', 16, null,
          (select i.id from public.instructors i where i.academy_id = v_academy and i.full_name = 'Mestre Demo (teste)'),
          30, v_owner)
  returning id into v_adult;
  insert into public.classes (academy_id, name, audience, min_age, max_age, default_instructor_id, capacity, created_by)
  values (v_academy, 'Kids — 6 a 11 anos', 'kids', 6, 11,
          (select i.id from public.instructors i where i.academy_id = v_academy and i.full_name = 'Professor Demo (teste)'),
          null, v_owner)
  returning id into v_kids;
  insert into public.classes (academy_id, name, audience, min_age, max_age, default_instructor_id, capacity, created_by)
  values (v_academy, 'Treino livre', 'all', null, null,
          (select i.id from public.instructors i where i.academy_id = v_academy and i.full_name = 'Professora Convidada (teste)'),
          null, v_owner)
  returning id into v_open;

  -- Grade semanal (0 = domingo).
  insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
  select v_academy, v_adult, d, time '19:00', 90 from unnest(array[1, 3, 5]) d;
  insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
  select v_academy, v_kids, d, time '17:30', 60 from unnest(array[2, 4]) d;
  insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
  select v_academy, v_open, d, time '07:00', 60 from generate_series(0, 6) d;

  -- Matrículas pela idade, só de alunos que podem entrar em turma (experimental, ativo
  -- ou trancado, não arquivado). Início = entrada na academia, que cobre as aulas abaixo.
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
  select v_academy,
         case when extract(year from age(v_today, s.birth_date)) >= 16 then v_adult
              when extract(year from age(v_today, s.birth_date)) between 6 and 11 then v_kids
              else v_open end,
         s.id, s.enrolled_on, v_owner
  from public.students s
  where s.academy_id = v_academy and s.archived_at is null and s.status in ('experimental', 'active', 'on_leave');
  -- Alguns adultos também no Treino livre.
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
  select v_academy, v_open, s.id, s.enrolled_on, v_teacher
  from public.students s
  where s.academy_id = v_academy and s.registration_number in (1, 4, 8, 11, 16);
  -- Histórico: uma matrícula encerrada no Treino livre (antes das aulas abaixo).
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on, enrolled_by, ended_by)
  select v_academy, v_open, s.id, s.enrolled_on, v_today - 20, v_teacher, v_owner
  from public.students s
  where s.academy_id = v_academy and s.registration_number = 2;

  -- Aulas dos últimos 10 dias (sem hoje), seguindo a grade.
  for r in
    select sch.id as schedule_id, sch.class_id, sch.starts_at as start_time, sch.duration_minutes,
           c.default_instructor_id, (v_today - k) as session_day, k
    from generate_series(1, 10) k
    join public.class_schedules sch on sch.weekday = extract(dow from v_today - k) and sch.active
    join public.classes c on c.id = sch.class_id
    where c.academy_id = v_academy
    order by session_day, sch.starts_at
  loop
    v_starts := (r.session_day + r.start_time) at time zone v_tz;
    v_ends := v_starts + make_interval(mins => r.duration_minutes);
    v_by := case when r.class_id = v_adult then v_owner else v_teacher end;

    if r.class_id = v_open and r.k = 4 then
      -- Uma aula cancelada, com motivo e sem marcações.
      insert into public.class_sessions (academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes,
        instructor_id, status, opened_by, opened_at, cancelled_by, cancelled_at, cancel_reason, created_at, updated_at)
      values (v_academy, r.class_id, r.schedule_id, r.session_day, v_starts, r.duration_minutes,
        r.default_instructor_id, 'cancelled', v_owner, v_starts - interval '12 hours', v_owner,
        v_starts - interval '12 hours', 'Feriado municipal: tatame fechado (fictício)',
        v_starts - interval '12 hours', v_starts - interval '12 hours');
      continue;
    end if;

    insert into public.class_sessions (academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes,
      instructor_id, status, opened_by, opened_at, closed_by, closed_at, created_at, updated_at)
    values (v_academy, r.class_id, r.schedule_id, r.session_day, v_starts, r.duration_minutes,
      r.default_instructor_id, 'closed', v_by, v_starts, v_by, v_ends, v_starts, v_ends)
    returning id into v_session;

    -- Quem estava matriculado na data: ~70% presente, ~20% falta e ~10% justificada,
    -- sempre o mesmo resultado. Aluno trancado (on_leave) não leva falta, como no
    -- fechamento da chamada (close_session).
    insert into public.attendance (academy_id, session_id, student_id, status, drop_in, recorded_by, recorded_at)
    select v_academy, v_session, s.id,
           (case when (s.registration_number * 7 + r.k * 3) % 10 < 7 then 'present'
                 when (s.registration_number * 7 + r.k * 3) % 10 < 9 then 'absent'
                 else 'excused' end)::public.attendance_status,
           false, v_by, v_starts + interval '10 minutes'
    from public.students s
    where s.academy_id = v_academy and s.archived_at is null and s.status in ('experimental', 'active')
      and exists (
        select 1 from public.class_enrollments ce
        where ce.class_id = r.class_id and ce.student_id = s.id
          and ce.starts_on <= r.session_day and (ce.ends_on is null or ce.ends_on >= r.session_day)
      );

    -- Uma presença avulsa: aluno adulto sem matrícula no Treino livre.
    if r.class_id = v_open and r.k = 2 then
      insert into public.attendance (academy_id, session_id, student_id, status, drop_in, recorded_by, recorded_at)
      select v_academy, v_session, s.id, 'present', true, v_by, v_starts + interval '15 minutes'
      from public.students s
      where s.academy_id = v_academy and s.registration_number = 5
        and not exists (
          select 1 from public.class_enrollments ce
          where ce.class_id = r.class_id and ce.student_id = s.id
            and ce.starts_on <= r.session_day and (ce.ends_on is null or ce.ends_on >= r.session_day)
        );
    end if;
  end loop;
end $$;

-- =============================================================================
-- Sprint 04 — graduação da Academia Demo (dados 100% fictícios)
-- Login novo: demo.aprovador@beltflow.test (senha BeltFlow2026), professor com a marca
-- "Aprova graduações", ligado à "Professora Convidada (teste)" (preta, 1 grau: caso do aviso
-- na promoção à preta). O demo.professor@ continua sem a marca.
-- Tudo passa pelas RPCs, com o JWT do aprovador sintético (como os pgTAP fazem): nenhuma
-- graduação nasce sem aprovador. Casos: a maioria com a faixa confirmada (a declarada, com o grau
-- limitado aos graus da faixa), um em cada quatro ainda "a confirmar", passagem para o adulto aos
-- 16, ex-azul juvenil (redução III b), marrom pronto para a preta, uma graduação anulada.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_approver uuid := 'b0000000-0000-4000-8000-000000000005';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_year int := extract(year from private.today_in('d0000000-0000-4000-8000-000000000001'))::int;
  v_s record;
  v_level public.belt_levels;
  v_track public.belt_track;
  v_degree smallint;
  v_since date;
  v_n int := 0;
  v_student uuid;
  v_grad uuid;

begin
  -- Login e vínculo do aprovador sintético.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_approver, 'authenticated', 'authenticated', 'demo.aprovador@beltflow.test',
    extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'Professora Convidada (teste)'), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_approver, v_approver::text,
    jsonb_build_object('sub', v_approver, 'email', 'demo.aprovador@beltflow.test', 'email_verified', true), 'email', now(), now(), now());
  insert into public.academy_memberships (academy_id, user_id, role, permissions)
  values (v_academy, v_approver, 'instructor', array['graduation.approve']);
  update public.instructors set membership_id = (select m.id from public.academy_memberships m
    where m.academy_id = v_academy and m.user_id = v_approver)
  where academy_id = v_academy and full_name = 'Professora Convidada (teste)';

  -- Casos especiais (alunos novos, todos ativos e adultos de cadastro, salvo a passagem).
  insert into public.students (academy_id, full_name, birth_date, phone, status, registration_number, enrolled_on,
    declared_belt, declared_degree, data_notice_version, created_by)
  values
    (v_academy, 'Teo Passagem (fictício)', make_date(v_year - 16, 3, 10), null, 'active', 31, v_today - 400,
     'orange', 1, 'demo-v1', v_owner),
    (v_academy, 'Bia Ex-azul Juvenil (fictício)', make_date(v_year - 20, 5, 2), '20997000031', 'active', 32, v_today - 900,
     'blue', 0, 'demo-v1', v_owner),
    (v_academy, 'Marco Marrom (fictício)', date '1988-07-14', '20997000032', 'active', 33, v_today - 1500,
     'brown', 4, 'demo-v1', v_owner),
    (v_academy, 'Nina Anulada (fictício)', date '1995-02-20', '20997000033', 'active', 34, v_today - 700,
     'white', 2, 'demo-v1', v_owner);
  -- Teo é menor (16 no ano): ativo só com responsável legal.
  insert into public.guardians (id, academy_id, full_name, phone, created_by)
  values ('e0000000-0000-4000-8000-000000000031', v_academy, 'Responsável Passagem (fictício)', '2098800031', v_owner);
  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
  select v_academy, s.id, 'e0000000-0000-4000-8000-000000000031', 'mother', true, v_owner
  from public.students s where s.academy_id = v_academy and s.registration_number = 31;
  update public.academy_counters set next_registration = 35 where academy_id = v_academy;

  -- A partir daqui, como o aprovador sintético.
  perform set_config('request.jwt.claims', json_build_object('sub', v_approver, 'role', 'authenticated')::text, true);

  -- Ponto de partida dos alunos do cadastro (registro 1 a 30): um em cada quatro fica "a confirmar".
  for v_s in
    select s.* from public.students s
    where s.academy_id = v_academy and s.registration_number <= 30 and s.declared_belt is not null
      and s.archived_at is null and s.status in ('active', 'experimental', 'on_leave')
    order by s.registration_number
  loop
    v_n := v_n + 1;
    continue when v_s.registration_number % 4 = 0;
    v_track := case
      when v_s.declared_belt not in ('white', 'blue', 'purple', 'brown', 'black', 'red_black', 'red_white', 'red') then 'kids'
      when v_s.declared_belt = 'white' and private.graduation_age(v_s.birth_date, v_today) < 16 then 'kids'
      else 'adults' end;
    select l.* into v_level from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = v_track and l.belt = v_s.declared_belt;
    v_degree := least(coalesce(v_s.declared_degree, 0), v_level.max_degrees);
    -- "Na faixa desde": de 3 a 30 meses atrás, determinístico; o último grau, um terço depois.
    v_since := greatest(v_s.birth_date + 1, v_today - (90 + (v_s.registration_number * 37) % 810));
    begin
      perform public.confirm_starting_belt(v_s.id, v_level.id, v_degree, v_since,
        v_since + (v_today - v_since) / 3, null, null, null);
    exception when others then
      if sqlerrm <> 'justification_required' then raise; end if;
      perform public.confirm_starting_belt(v_s.id, v_level.id, v_degree, v_since,
        v_since + (v_today - v_since) / 3, null, null, 'Faixa declarada no cadastro, conferida no tatame (seed).');
    end;
  end loop;

  -- Passagem para o adulto: laranja infantil com 1 grau há 2 meses, 16 no ano.
  select s.id into v_student from public.students s where s.academy_id = v_academy and s.registration_number = 31;
  perform public.confirm_starting_belt(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'kids' and l.belt = 'orange'),
    1::smallint, v_today - 60, v_today - 60, null, null, null);

  -- Ex-azul juvenil: azul aos 17 (ponto de partida), roxa há 14 meses: pronta para a marrom (III b).
  select s.id into v_student from public.students s where s.academy_id = v_academy and s.registration_number = 32;
  perform public.confirm_starting_belt(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'blue'),
    0::smallint, make_date(v_year - 3, 6, 1), make_date(v_year - 3, 6, 1), null, null, null);
  perform public.approve_graduation(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'purple'),
    0::smallint, (v_today - interval '14 months')::date, null, 'Graduação de fim de ano (seed).', null);

  -- Marrom com 4 graus há 2 anos: pronto para a preta (aviso: a aprovadora tem 1 grau na preta).
  select s.id into v_student from public.students s where s.academy_id = v_academy and s.registration_number = 33;
  perform public.confirm_starting_belt(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'brown'),
    4::smallint, v_today - 730, v_today - 200, null, null, null);

  -- Graduação anulada: branca com 2 graus, o 3º grau lançado e anulado com motivo.
  select s.id into v_student from public.students s where s.academy_id = v_academy and s.registration_number = 34;
  perform public.confirm_starting_belt(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'white'),
    2::smallint, v_today - 600, v_today - 120, null, null, null);
  v_grad := public.approve_graduation(v_student,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'white'),
    3::smallint, v_today - 5, null, null, null);
  perform public.void_graduation(v_grad, 'Grau lançado na aluna errada (seed).');

  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 05 — mensalidades da Academia Demo (dados 100% fictícios)
-- Tudo pelas RPCs, com o JWT do dono (como os pgTAP fazem). Datas relativas a "hoje" no fuso
-- da academia. 3 planos; assinaturas para os alunos ativos, experimentais e afastados (um com
-- desconto de 15%, um com desconto fixo, um bolsista, um com vencimento no dia 31); mensalidades
-- dos dois meses anteriores e do mês atual; a maioria das antigas paga, algumas parciais, outras
-- vencidas em aberto; um estorno e um cancelamento.
-- =============================================================================
-- A Academia Demo já usava o BeltFlow: a mensalidade do mês atual dela saiu no dia 1º, com o vencimento
-- combinado. Gerada hoje, a que já teria vencido valeria hoje + 7 (20270101000700), e a demonstração ficaria
-- sem atraso neste mês. Durante a geração, este gatilho põe a data que ela teria (10 é o padrão da academia).
create function pg_temp.due_on_from_day_one() returns trigger language plpgsql as $$
begin
  new.due_on := (select private.due_date(new.competence, coalesce(s.due_day, 10::smallint))
                 from public.student_subscriptions s where s.id = new.subscription_id);
  return new;
end $$;

do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_month date := date_trunc('month', private.today_in('d0000000-0000-4000-8000-000000000001'))::date;
  v_adult uuid;
  v_kids uuid;
  v_twice uuid;
  v_s record;
  v_n int := 0;
  v_inv record;
  v_pay uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  v_adult := public.save_membership_plan(v_academy, null, 'Adulto livre', 18000, 'Todas as turmas de adulto (teste)');
  v_kids := public.save_membership_plan(v_academy, null, 'Kids 2x por semana', 13000, null);
  v_twice := public.save_membership_plan(v_academy, null, 'Adulto 2x por semana', 14000, null);

  for v_s in
    select s.* from public.students s
    where s.academy_id = v_academy and s.archived_at is null and s.status in ('active', 'experimental', 'on_leave')
    order by s.registration_number
  loop
    v_n := v_n + 1;
    continue when v_s.registration_number % 9 = 0;  -- alguns alunos sem plano
    perform public.subscribe_student(
      v_s.id,
      case when private.graduation_age(v_s.birth_date, v_today) < 16 then v_kids
           when v_s.registration_number % 2 = 0 then v_adult else v_twice end,
      (v_month - interval '2 months')::date,
      case v_s.registration_number when 2 then 'percent' when 4 then 'fixed' when 5 then 'scholarship' else 'none' end::public.discount_kind,
      case v_s.registration_number when 2 then 15 when 4 then 3000 end,
      case when v_s.registration_number = 8 then 31::smallint end,
      null);
  end loop;

  perform public.generate_invoices(v_academy, (v_month - interval '2 months')::date);
  perform public.generate_invoices(v_academy, (v_month - interval '1 month')::date);
  create trigger seed_due_on before insert on public.invoices
    for each row execute function pg_temp.due_on_from_day_one();
  perform public.generate_invoices(v_academy, v_month);
  drop trigger seed_due_on on public.invoices;

  -- Pagamentos: meses anteriores quase todos pagos; alguns parciais e alguns vencidos em aberto.
  for v_inv in
    select i.*, s.registration_number from public.invoices i join public.students s on s.id = i.student_id
    where i.academy_id = v_academy order by i.competence, s.registration_number
  loop
    if v_inv.competence < v_month then
      if v_inv.registration_number % 7 = 3 then
        continue;  -- vencida em aberto
      elsif v_inv.registration_number % 7 = 6 then
        perform public.record_payment(v_inv.id, v_inv.amount_cents / 2, v_inv.due_on, 'cash', null);
      else
        perform public.record_payment(v_inv.id, v_inv.amount_cents, least(v_inv.due_on, v_today),
          (array['pix', 'cash', 'card', 'transfer']::public.payment_method[])[1 + v_inv.registration_number % 4], null);
      end if;
    elsif v_inv.registration_number % 3 = 0 and v_inv.due_on <= v_today then
      perform public.record_payment(v_inv.id, v_inv.amount_cents, v_today, 'pix', 'Pix (teste)');
    end if;
  end loop;

  -- Um estorno (pagamento lançado na mensalidade errada) e um cancelamento (aluno trancou).
  select p.id into v_pay from public.payments p join public.invoices i on i.id = p.invoice_id
    where i.academy_id = v_academy and i.competence = (v_month - interval '1 month')::date and p.reversed_at is null
    order by p.recorded_at limit 1;
  if v_pay is not null then
    perform public.reverse_payment(v_pay, 'Pagamento lançado na mensalidade errada (teste).');
  end if;
  select i.* into v_inv from public.invoices i join public.students s on s.id = i.student_id
    where i.academy_id = v_academy and i.competence = v_month and i.status = 'open' and s.status = 'on_leave'
    order by s.registration_number desc limit 1;
  if found then
    perform public.cancel_invoice(v_inv.id, 'Aluno afastado neste mês (teste).');
  end if;

  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 06a — certificados da Academia Demo (dados 100% fictícios)
-- Tudo pelas RPCs, com o JWT de quem pode (como os pgTAP fazem). O dono grava a versão 2 do
-- modelo (modern, com linhagem e uma assinatura extra). A aprovadora sintética promove um aluno
-- infantil (amarela e branca com 3 graus -> amarela) e emite dois certificados: o da Bia (roxa,
-- adulto) e o do Bruno (amarela, infantil). O primeiro certificado da Bia é cancelado com motivo
-- e emitido de novo: 2 ativos e 1 cancelado. O PDF sai na hora; aqui só há linhas no banco.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_approver uuid := 'b0000000-0000-4000-8000-000000000005';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_bia_grad uuid;
  v_kid uuid;
  v_kid_grad uuid;
  v_cert uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform public.save_certificate_settings(v_academy, 'modern', '#1E40AF', 'Certificado de Graduação',
    'Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}.',
    'Linhagem Demo de Jiu-Jitsu (fictícia)',
    '[{"name": "Mestre Demo (teste)", "role": "Mestre responsável"}]'::jsonb, null);

  perform set_config('request.jwt.claims', json_build_object('sub', v_approver, 'role', 'authenticated')::text, true);

  -- Promoção infantil: Bruno (registro 3), amarela e branca com 3 graus -> amarela.
  select s.id into v_kid from public.students s where s.academy_id = v_academy and s.registration_number = 3;
  v_kid_grad := public.approve_graduation(v_kid,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'kids' and l.belt = 'yellow'),
    0::smallint,
    greatest((select r.last_graduated_on from public.student_ranks r where r.student_id = v_kid), v_today - 3),
    null, 'Graduação infantil de fim de ano (seed).', 'Avaliação de faixa no tatame, turma Kids (seed).');

  -- Bia (registro 32): azul -> roxa. Primeiro certificado cancelado (nome com erro) e emitido de novo.
  select g.id into v_bia_grad from public.graduations g join public.students s on s.id = g.student_id
    where s.academy_id = v_academy and s.registration_number = 32 and g.kind = 'promotion' and g.voided_at is null;
  v_cert := public.issue_certificate(v_bia_grad, 'f6a00000-0000-4000-8000-000000000001', 1);
  perform public.revoke_certificate(v_cert, 'Nome da aluna com erro de digitação (seed).');
  perform public.issue_certificate(v_kid_grad, 'f6a00000-0000-4000-8000-000000000002', 1);
  perform public.issue_certificate(v_bia_grad, 'f6a00000-0000-4000-8000-000000000003', 1);

  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 07a — portais do aluno e do responsável (dados 100% fictícios)
-- Logins novos (senha BeltFlow2026, e-mail confirmado, nenhum é da equipe):
--   demo.aluno@beltflow.test        aluno adulto com conta: a Bia (registro 32, roxa, com
--                                   certificados, mensalidades, matrícula e presenças);
--   demo.responsavel@beltflow.test  responsável legal CONFERIDO da Lia (9 anos) e do Davi (14);
--   demo.naoconferido@beltflow.test responsável legal NÃO conferido do Leo (nascido em 29/02):
--                                   não vê nada.
-- Outros casos: o Rui (17 anos e 364 dias) e o Caio (18 anos completos), com o mesmo responsável
-- legal conferido, sem conta (o portal mostra só o Rui a ele; o Caio é adulto); um convite
-- pendente (responsável do Rui) e um vencido (Caio). Idades calculadas a partir de "hoje" no
-- fuso da academia: o seed não envelhece. Datas exatas de 18 anos e 29/02 valem no dia do reset.
-- Tudo direto no banco (como os blocos das Sprints 02 e 03) ou pelas RPCs com o JWT de quem
-- pode (aprovadora e dono), como os pgTAP fazem.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_approver uuid := 'b0000000-0000-4000-8000-000000000005';
  v_tz text := private.academy_timezone('d0000000-0000-4000-8000-000000000001');
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_month date := date_trunc('month', private.today_in('d0000000-0000-4000-8000-000000000001'))::date;
  v_users jsonb := '[
    ["b0000000-0000-4000-8000-000000000006","demo.aluno@beltflow.test","Bia Ex-azul Juvenil (fictício)"],
    ["b0000000-0000-4000-8000-000000000007","demo.responsavel@beltflow.test","Responsável Ramos (fictício)"],
    ["b0000000-0000-4000-8000-000000000008","demo.naoconferido@beltflow.test","Responsável Sem Conferência (fictício)"]
  ]';
  u jsonb;
  v_aluno uuid := 'b0000000-0000-4000-8000-000000000006';
  v_resp uuid := 'b0000000-0000-4000-8000-000000000007';
  v_unverified uuid := 'b0000000-0000-4000-8000-000000000008';
  v_bia uuid;
  v_lia uuid := 'c7a00000-0000-4000-8000-000000000035';
  v_davi uuid := 'c7a00000-0000-4000-8000-000000000036';
  v_rui uuid := 'c7a00000-0000-4000-8000-000000000037';
  v_caio uuid := 'c7a00000-0000-4000-8000-000000000038';
  v_leo uuid := 'c7a00000-0000-4000-8000-000000000039';
  v_g_ramos uuid := 'e7a00000-0000-4000-8000-000000000001';
  v_g_unverified uuid := 'e7a00000-0000-4000-8000-000000000002';
  v_g_limit uuid := 'e7a00000-0000-4000-8000-000000000003';
  v_leap int;
  v_adult_class uuid;
  v_kids_class uuid;
  v_open_class uuid;
  v_kids_plan uuid;
  v_s record;
  v_inv record;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', (u->>0)::uuid, 'authenticated', 'authenticated', u->>1,
      extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u->>2), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), (u->>0)::uuid, u->>0,
      jsonb_build_object('sub', u->>0, 'email', u->>1, 'email_verified', true), 'email', now(), now(), now());
  end loop;

  select c.id into v_adult_class from public.classes c where c.academy_id = v_academy and c.name = 'Adulto — Fundamentos';
  select c.id into v_kids_class from public.classes c where c.academy_id = v_academy and c.name = 'Kids — 6 a 11 anos';
  select c.id into v_open_class from public.classes c where c.academy_id = v_academy and c.name = 'Treino livre';

  -- Aluno adulto com conta: a Bia (registro 32). O e-mail do cadastro é o da conta.
  select s.id into v_bia from public.students s where s.academy_id = v_academy and s.registration_number = 32;
  update public.students set email = 'demo.aluno@beltflow.test', profile_id = v_aluno where id = v_bia;

  -- Último 29/02 de pelo menos 8 anos atrás (Leo, ~8 a 11 anos).
  v_leap := extract(year from v_today)::int - 8;
  while not (v_leap % 4 = 0 and (v_leap % 100 <> 0 or v_leap % 400 = 0)) loop
    v_leap := v_leap - 1;
  end loop;

  insert into public.students (id, academy_id, full_name, birth_date, email, phone, status, registration_number, enrolled_on,
    declared_belt, declared_degree, data_notice_version, created_by)
  values
    (v_lia, v_academy, 'Lia Ramos (fictício)', (v_today - interval '9 years' - interval '40 days')::date, null, null,
     'active', 35, v_today - 400, 'grey_white', 1, 'demo-v1', v_owner),
    (v_davi, v_academy, 'Davi Ramos (fictício)', (v_today - interval '14 years' - interval '100 days')::date, null, null,
     'active', 36, v_today - 500, 'green', 0, 'demo-v1', v_owner),
    (v_rui, v_academy, 'Rui Quase Dezoito (fictício)', (v_today - interval '18 years')::date + 1, null, '20997000037',
     'active', 37, v_today - 300, null, null, 'demo-v1', v_owner),
    (v_caio, v_academy, 'Caio Dezoito (fictício)', (v_today - interval '18 years')::date, 'caio.dezoito@beltflow.test', '20997000038',
     'active', 38, v_today - 300, null, null, 'demo-v1', v_owner),
    (v_leo, v_academy, 'Leo Bissexto (fictício)', make_date(v_leap, 2, 29), null, null,
     'experimental', 39, v_today - 30, null, null, 'demo-v1', v_owner);
  insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by, changed_at)
  select v_academy, s.id, null, s.status, 'Cadastro (seed)', v_owner, now() - interval '30 days'
  from public.students s where s.id in (v_lia, v_davi, v_rui, v_caio, v_leo);
  update public.academy_counters set next_registration = 40 where academy_id = v_academy;

  insert into public.guardians (id, academy_id, profile_id, full_name, email, phone, created_by) values
    (v_g_ramos, v_academy, v_resp, 'Responsável Ramos (fictício)', 'demo.responsavel@beltflow.test', '2098800035', v_owner),
    (v_g_unverified, v_academy, v_unverified, 'Responsável Sem Conferência (fictício)', 'demo.naoconferido@beltflow.test', '2098800039', v_owner),
    (v_g_limit, v_academy, null, 'Responsável Limite (fictício)', 'resp.limite@beltflow.test', '2098800037', v_owner);
  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by, verified_by, verified_at) values
    (v_academy, v_lia, v_g_ramos, 'mother', true, v_owner, v_owner, now() - interval '3 days'),
    (v_academy, v_davi, v_g_ramos, 'mother', true, v_owner, v_owner, now() - interval '3 days'),
    (v_academy, v_leo, v_g_unverified, 'father', true, v_owner, null, null),
    (v_academy, v_rui, v_g_limit, 'legal_guardian', true, v_owner, v_owner, now() - interval '10 days'),
    (v_academy, v_caio, v_g_limit, 'legal_guardian', true, v_owner, v_owner, now() - interval '10 days');

  -- Convites: os três aceitos (as contas acima), um pendente e um vencido. O token de verdade
  -- nunca existiu: só um hash aleatório (ninguém consegue aceitar estes).
  insert into public.portal_invitations (academy_id, kind, student_id, guardian_id, email, token_hash, expires_at,
    created_by, created_at, accepted_at, accepted_by, accepted_terms_version) values
    (v_academy, 'student', v_bia, null, 'demo.aluno@beltflow.test', private.hash_token(gen_random_uuid()::text),
     now() + interval '28 days', v_owner, now() - interval '2 days', now() - interval '1 day', v_aluno, 'seed-v1'),
    (v_academy, 'guardian', null, v_g_ramos, 'demo.responsavel@beltflow.test', private.hash_token(gen_random_uuid()::text),
     now() + interval '28 days', v_owner, now() - interval '2 days', now() - interval '1 day', v_resp, 'seed-v1'),
    (v_academy, 'guardian', null, v_g_unverified, 'demo.naoconferido@beltflow.test', private.hash_token(gen_random_uuid()::text),
     now() + interval '28 days', v_owner, now() - interval '2 days', now() - interval '1 day', v_unverified, 'seed-v1');
  insert into public.portal_invitations (academy_id, kind, student_id, guardian_id, email, token_hash, expires_at, created_by, created_at) values
    (v_academy, 'guardian', null, v_g_limit, 'resp.limite@beltflow.test', private.hash_token(gen_random_uuid()::text),
     now() + interval '29 days', v_owner, now() - interval '1 day'),
    (v_academy, 'student', v_caio, null, 'caio.dezoito@beltflow.test', private.hash_token(gen_random_uuid()::text),
     now() - interval '1 day', v_owner, now() - interval '31 days');

  -- Matrículas e presenças nas aulas fechadas dos últimos dias (Bia no Adulto, Lia no Kids,
  -- Davi no Treino livre), sempre o mesmo resultado: presente, com uma falta de vez em quando.
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by) values
    (v_academy, v_adult_class, v_bia, v_today - 60, v_owner),
    (v_academy, v_kids_class, v_lia, v_today - 60, v_owner),
    (v_academy, v_open_class, v_davi, v_today - 60, v_owner);
  insert into public.attendance (academy_id, session_id, student_id, status, drop_in, recorded_by, recorded_at)
  select v_academy, cs.id, e.student_id,
         (case when (extract(day from cs.session_date)::int + e.n) % 5 = 0 then 'absent' else 'present' end)::public.attendance_status,
         false, cs.closed_by, cs.starts_at + interval '10 minutes'
  from (values (v_bia, v_adult_class, 1), (v_lia, v_kids_class, 2), (v_davi, v_open_class, 3)) as e (student_id, class_id, n)
  join public.class_sessions cs on cs.class_id = e.class_id and cs.academy_id = v_academy
  where cs.status = 'closed' and cs.session_date < v_today;

  -- Faixa de partida das crianças com conta de responsável (pela aprovadora, como o bloco da 04).
  perform set_config('request.jwt.claims', json_build_object('sub', v_approver, 'role', 'authenticated')::text, true);
  for v_s in select * from (values (v_lia, 'kids', 'grey_white', 1, 200), (v_davi, 'kids', 'green', 0, 300))
             as x (sid, track, belt, degree, days) loop
    begin
      perform public.confirm_starting_belt(v_s.sid,
        (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
          where bs.academy_id = v_academy and bs.track = v_s.track::public.belt_track and l.belt = v_s.belt::public.belt_color),
        v_s.degree::smallint, v_today - v_s.days, v_today - v_s.days / 2, null, null, null);
    exception when others then
      if sqlerrm <> 'justification_required' then raise; end if;
      perform public.confirm_starting_belt(v_s.sid,
        (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
          where bs.academy_id = v_academy and bs.track = v_s.track::public.belt_track and l.belt = v_s.belt::public.belt_color),
        v_s.degree::smallint, v_today - v_s.days, v_today - v_s.days / 2, null, null,
        'Faixa declarada no cadastro, conferida no tatame (seed).');
    end;
  end loop;

  -- Mensalidades das crianças (pelo dono): dois meses pagos e o atual em aberto.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  select p.id into v_kids_plan from public.membership_plans p where p.academy_id = v_academy and p.name = 'Kids 2x por semana';
  perform public.subscribe_student(v_lia, v_kids_plan, (v_month - interval '2 months')::date, 'none', null, null, null);
  perform public.subscribe_student(v_davi, v_kids_plan, (v_month - interval '2 months')::date, 'none', null, null, null);
  perform public.generate_invoices(v_academy, (v_month - interval '2 months')::date);
  perform public.generate_invoices(v_academy, (v_month - interval '1 month')::date);
  -- O vencimento que ela teria se tivesse saído no dia 1º (ver o bloco da Sprint 05).
  create trigger seed_due_on before insert on public.invoices
    for each row execute function pg_temp.due_on_from_day_one();
  perform public.generate_invoices(v_academy, v_month);
  drop trigger seed_due_on on public.invoices;
  for v_inv in
    select i.* from public.invoices i
    where i.student_id in (v_lia, v_davi) and i.competence < v_month and i.status = 'open'
    order by i.competence, i.student_id
  loop
    perform public.record_payment(v_inv.id, v_inv.amount_cents, least(v_inv.due_on, v_today), 'pix', null);
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 07b — site da academia e CRM de interessados (dados 100% fictícios)
-- Site PUBLICADO da Academia Demo (/a/academia-demo) com textos fictícios; três turmas no site
-- (Adulto — Fundamentos, Kids — 6 a 11 anos e Treino livre) e uma fora ("Competição", sem grade,
-- para não mexer nas aulas de hoje). Uma segunda academia, a Academia Vizinha
-- (/a/academia-vizinha), com site NÃO publicado (o 404) e sem equipe.
-- Interessados da Academia Demo em todas as etapas: novos (dois do site, um deles para um filho;
-- um da recepção), contatado, aula experimental hoje e outra daqui a 3 dias, perdido (preço),
-- convertido (ligado a um aluno experimental que já existe: o seed não cria aluno), um anonimizado
-- (parado há 200 dias, pela anonymize_stale_leads) e um em quarentena. Telefones com DDD 20 (não
-- atribuído no Brasil) e e-mails @beltflow.test. Pelas RPCs com o JWT do dono, como os pgTAP
-- fazem; os pedidos do site, a quarentena e o convertido direto no banco.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_other uuid := 'd0000000-0000-4000-8000-000000000002';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_kids uuid;
  v_adult uuid;
  v_lead uuid;
  v_student uuid;
begin
  -- Site publicado da Academia Demo.
  insert into public.academy_sites (academy_id, headline, about, address_line, whatsapp, instagram, contact_email,
                                    privacy_text_version, published, published_at, published_by, updated_by)
  values (v_academy, 'Jiu-jitsu para toda a família (fictício)',
          'Texto fictício de demonstração: aulas para adultos e crianças, do primeiro treino à faixa preta, '
          || 'num ambiente acolhedor. Venha fazer uma aula experimental.',
          'Rua Fictícia, 100 — Centro, Rio de Janeiro (fictício)', '552030000000', 'academiademo.ficticio',
          'contato.demo@beltflow.test', '2026-12-site-provisorio', true, now(), v_owner, 'a0000000-0000-4000-8000-000000000001');

  update public.classes set show_on_site = true
  where academy_id = v_academy and name in ('Adulto — Fundamentos', 'Kids — 6 a 11 anos', 'Treino livre');
  insert into public.classes (academy_id, name, audience, min_age, max_age, capacity, created_by, show_on_site)
  values (v_academy, 'Competição', 'adults', 16, null, 12, v_owner, false);

  select c.id into v_kids from public.classes c where c.academy_id = v_academy and c.name = 'Kids — 6 a 11 anos';
  select c.id into v_adult from public.classes c where c.academy_id = v_academy and c.name = 'Adulto — Fundamentos';

  -- Segunda academia, site não publicado.
  insert into public.academies (id, name, slug, created_by)
  values (v_other, 'Academia Vizinha', 'academia-vizinha', 'a0000000-0000-4000-8000-000000000001');
  update public.academy_settings set city = 'Niterói', state = 'RJ' where academy_id = v_other;
  insert into public.academy_sites (academy_id, headline, about, privacy_text_version, published, updated_by)
  values (v_other, 'Site em preparação (fictício)', 'Texto fictício: esta academia ainda não publicou o site.',
          '2026-12-site-provisorio', false, 'a0000000-0000-4000-8000-000000000001');

  -- Pedidos pelo site (a função da chave de serviço; aqui como postgres).
  perform public.submit_public_lead('academia-demo',
    jsonb_build_object('full_name', 'Carla Interessada (fictício)', 'phone', '20961000001', 'email', 'lead.carla@beltflow.test',
                       'for_minor', false, 'participant_age', 29, 'class_id', v_adult, 'preferred_period', 'evening',
                       'message', 'Mensagem fictícia: nunca treinei, posso começar?', 'consent_text_version', '2026-12-site-provisorio'),
    encode(extensions.digest('seed-ip-1', 'sha256'), 'hex'));
  perform public.submit_public_lead('academia-demo',
    jsonb_build_object('full_name', 'Marcos Pai Interessado (fictício)', 'phone', '20961000002',
                       'for_minor', true, 'participant_first_name', 'Theo', 'participant_age', 8, 'class_id', v_kids,
                       'preferred_period', 'afternoon', 'consent_text_version', '2026-12-site-provisorio'),
    encode(extensions.digest('seed-ip-2', 'sha256'), 'hex'));

  -- Pela recepção e o funil (JWT do dono).
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform public.create_lead(v_academy, 'walk_in', 'Renata Recepção (fictício)', '20961000003', null, false, null, 35,
                             null, 'morning', null);
  v_lead := public.create_lead(v_academy, 'instagram', 'Paulo Contatado (fictício)', null, 'lead.paulo@beltflow.test',
                               false, null, 22, v_adult, 'evening', null);
  perform public.add_lead_event(v_lead, 'contact_attempt', 'whatsapp', 'reached', null);
  v_lead := public.create_lead(v_academy, 'referral', 'Sofia Mãe Experimental (fictício)', '20961000005', null, true, 'Lara', 7,
                               v_kids, 'afternoon', null);
  perform public.add_lead_event(v_lead, 'contact_attempt', 'phone', 'reached', 'Nota fictícia: prefere terça.');
  perform public.update_lead_stage(v_lead, 'trial_scheduled', v_today, v_kids, null);
  v_lead := public.create_lead(v_academy, 'phone', 'Igor Agendado (fictício)', '20961000006', null, false, null, 41,
                               v_adult, 'evening', null);
  perform public.update_lead_stage(v_lead, 'trial_scheduled', v_today + 3, v_adult, null);
  v_lead := public.create_lead(v_academy, 'other', 'Lúcia Perdida (fictício)', '20961000007', null, false, null, 50,
                               null, null, null);
  perform public.add_lead_event(v_lead, 'contact_attempt', 'whatsapp', 'reached', null);
  perform public.update_lead_stage(v_lead, 'lost', null, null, 'price');
  perform set_config('request.jwt.claims', '', true);

  -- Convertido: ligado a um aluno experimental que já existe (sem nome nem contato no lead).
  select s.id into v_student from public.students s
  where s.academy_id = v_academy and s.status = 'experimental' and s.archived_at is null
  order by s.registration_number limit 1;
  insert into public.leads (academy_id, source, stage, for_minor, participant_age, converted_student_id, created_by,
                            created_at, last_activity_at)
  values (v_academy, 'walk_in', 'converted', false, 30, v_student, v_owner, now() - interval '20 days', now() - interval '18 days')
  returning id into v_lead;
  insert into public.lead_events (academy_id, lead_id, kind, from_stage, to_stage, actor_id, created_at)
  values (v_academy, v_lead, 'stage_change', 'new', 'converted', v_owner, now() - interval '18 days');

  -- Parado há 200 dias: a anonymize_stale_leads limpa nome, contato e notas.
  insert into public.leads (academy_id, full_name, phone, source, stage, for_minor, participant_age, created_by,
                            created_at, last_activity_at)
  values (v_academy, 'Antigo Interessado (fictício)', '20961000008', 'walk_in', 'contacted', false, 27, v_owner,
          now() - interval '210 days', now() - interval '200 days')
  returning id into v_lead;
  insert into public.lead_events (academy_id, lead_id, kind, channel, outcome, note, actor_id, created_at)
  values (v_academy, v_lead, 'contact_attempt', 'phone', 'no_answer', 'Nota fictícia antiga.', v_owner, now() - interval '200 days');
  perform public.anonymize_stale_leads();

  -- Em quarentena (o teto da academia foi passado).
  insert into public.leads (academy_id, full_name, email, source, stage, for_minor, participant_age, message,
                            consent_text_version, consent_at, suspected_spam)
  values (v_academy, 'Envio Suspeito (fictício)', 'lead.suspeito@beltflow.test', 'site', 'new', false, 40,
          'Mensagem fictícia de um envio em massa.', '2026-12-site-provisorio', now(), true);
end $$;

-- =============================================================================
-- Sprint 08a — ações da academia (dados 100% fictícios)
-- Para a lista "Ações" ter de tudo: na turma "Competição" (sem grade), 6 aulas nas últimas 4
-- semanas com frequência de 40% (turma com baixa frequência) e alunos novos cuja última presença
-- foi há 9 dias (sem treinar), 18 dias (possível abandono), 8 dias (uma criança: a mensagem vai ao
-- responsável legal) e 13 dias; um interessado novo há 30 horas; uma graduação de faixa aprovada há
-- 10 dias sem certificado (certificado pendente) num aluno próprio pela aprovadora sintética. As mensalidades
-- vencidas e os "pronto para avaliação" já vêm dos blocos anteriores.
-- Depois a atualização pelo dono (forçada) e as situações de exemplo: um silenciado (3 dias), um
-- feito (ação registrada e o interessado contatado: fecha com evidência), um dispensado
-- ("já resolvido fora do app"). Telefones com DDD 20 (não atribuído no Brasil).
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_approver uuid := 'b0000000-0000-4000-8000-000000000005';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_class uuid;
  v_adult uuid;
  v_reg integer;
  v_s uuid;
  v_g uuid;
  v_lead uuid;
  v_alert uuid;
  v_names text[] := array['Rafael Sumido (fictício)', 'Lívia Distante (fictício)', 'Tomás Ausente (fictício)', 'Igor Faltoso (fictício)'];
  v_ids uuid[] := '{}';
  d integer;
begin
  select c.id into v_class from public.classes c where c.academy_id = v_academy and c.name = 'Competição';
  select c.id into v_adult from public.classes c where c.academy_id = v_academy and c.name = 'Adulto — Fundamentos';
  select coalesce(max(s.registration_number), 0) into v_reg from public.students s where s.academy_id = v_academy;

  for i in 1..4 loop
    insert into public.students (academy_id, full_name, birth_date, phone, status, registration_number, enrolled_on,
      data_notice_version, created_by)
    values (v_academy, v_names[i],
            case when i = 3 then (v_today - interval '10 years')::date else (v_today - interval '30 years' - (i || ' days')::interval)::date end,
            case when i = 3 then null else '2097100000' || i end, 'active', v_reg + i, v_today - 300, 'demo-v1', v_owner)
    returning id into v_s;
    insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by, changed_at)
    values (v_academy, v_s, null, 'active', 'Cadastro (seed)', v_owner, now() - interval '300 days');
    insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
    values (v_academy, case when i = 3 then v_class else v_adult end, v_s, v_today - 300, v_owner);
    v_ids := v_ids || v_s;
  end loop;
  -- A criança com responsável legal (com telefone).
  insert into public.guardians (academy_id, full_name, phone, created_by)
  values (v_academy, 'Responsável Ausente (fictício)', '20981000099', v_owner) returning id into v_g;
  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
  values (v_academy, v_ids[3], v_g, 'father', true, v_owner);

  -- Aulas da Competição (fechadas) e as marcações: 4 presenças e 6 faltas (40%).
  foreach d in array array[3, 6, 8, 9, 13, 18] loop
    insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, opened_by,
                                       closed_by, closed_at)
    values (v_academy, v_class, v_today - d, ((v_today - d) + time '20:00') at time zone 'America/Sao_Paulo', 90, 'closed',
            v_owner, v_owner, now() - (d || ' days')::interval)
    returning id into v_s;
    insert into public.attendance (academy_id, session_id, student_id, status, recorded_by)
    select v_academy, v_s, x.student, x.status::public.attendance_status, v_owner
    from (values
      (v_ids[1], case d when 9 then 'present' when 3 then 'absent' end),
      (v_ids[2], case d when 18 then 'present' when 3 then 'absent' when 6 then 'absent' end),
      (v_ids[3], case d when 8 then 'present' when 6 then 'absent' end),
      (v_ids[4], case d when 13 then 'present' when 3 then 'absent' when 6 then 'absent' end)
    ) x (student, status)
    where x.status is not null;
  end loop;

  -- Interessado novo há 30 horas.
  insert into public.leads (academy_id, full_name, phone, for_minor, participant_age, source, stage, created_by, created_at,
                            last_activity_at)
  values (v_academy, 'Bruna Sem Retorno (fictício)', '20961000009', false, 26, 'walk_in', 'new', v_owner,
          now() - interval '30 hours', now() - interval '30 hours')
  returning id into v_lead;

  -- Graduação de faixa aprovada há 10 dias, sem certificado (a aprovadora sintética decide; o
  -- aviso só lembra de emitir). Num aluno próprio deste bloco (Otávio), e não no primeiro "pronto"
  -- da lista: a Bia (registro 32, roxa) e o Marco (registro 33, marrom) são a história do portal e
  -- da graduação e não podem mudar de faixa aqui. Sem telefone e sem turma: não entra nos avisos
  -- de ausência nem no aluno que os testes das Ações escolhem.
  insert into public.students (academy_id, full_name, birth_date, phone, status, registration_number, enrolled_on,
    declared_belt, declared_degree, data_notice_version, created_by)
  values (v_academy, 'Otávio Faixa Nova (fictício)', date '1992-04-18', null, 'active', v_reg + 5, v_today - 1000,
          'blue', 0, 'demo-v1', v_owner)
  returning id into v_s;
  insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by, changed_at)
  values (v_academy, v_s, null, 'active', 'Cadastro (seed)', v_owner, now() - interval '1000 days');
  update public.academy_counters set next_registration = v_reg + 6 where academy_id = v_academy;
  perform set_config('request.jwt.claims', json_build_object('sub', v_approver, 'role', 'authenticated')::text, true);
  perform public.confirm_starting_belt(v_s,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'blue'),
    0::smallint, v_today - 900, v_today - 900, null, null, null);
  perform public.approve_graduation(v_s,
    (select l.id from public.belt_levels l join public.belt_systems bs on bs.id = l.system_id
      where bs.academy_id = v_academy and bs.track = 'adults' and l.belt = 'purple'),
    0::smallint, v_today - 10, null, null, 'Justificativa fictícia de demonstração do seed.');

  -- A rodada completa (a da madrugada: com "pronto para avaliação") e as situações de exemplo.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform private.refresh_alerts_core(v_academy, v_today, now(), true);
  -- Silenciado: o possível abandono da Lívia, por 3 dias.
  select a.id into v_alert from public.alerts a where a.academy_id = v_academy and a.student_id = v_ids[2]
    and a.kind = 'absence_long';
  perform public.snooze_alert(v_academy, v_alert, v_today + 3);
  -- Feito: contato registrado no aviso do interessado e no CRM; a atualização fecha com a evidência.
  select a.id into v_alert from public.alerts a where a.academy_id = v_academy and a.subject_id = v_lead;
  perform public.act_on_alert(v_academy, v_alert, 'whatsapp', 'reached', 'Mensagem fictícia: vem na quinta.');
  perform public.add_lead_event(v_lead, 'contact_attempt', 'whatsapp', 'reached', null);
  perform private.refresh_alerts_core(v_academy, v_today, now(), true);
  update public.alert_settings set last_refreshed_at = now(), graduation_refreshed_on = v_today where academy_id = v_academy;
  -- Dispensado: a mensalidade vencida mais antiga, já resolvida fora do app.
  select a.id into v_alert from public.alerts a where a.academy_id = v_academy and a.kind = 'invoice_overdue'
    and a.status = 'open' order by (a.details ->> 'due_on'), a.id limit 1;
  perform public.dismiss_alert(v_academy, v_alert, 'handled_elsewhere', null);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 08b — campeonatos (dados 100% fictícios)
-- Catálogo da BeltFlow (pela Super Admin, platform_save_championship): só eventos FICTÍCIOS, com
-- organizador da lista e link num domínio de teste (beltflow.test), que não existe. Um já realizado
-- (com resultados), dois próximos (um sem conferência há 45 dias: "Conferido em" em destaque), um
-- da federação estadual (RJ) e um cancelado. Evento da academia (pelo dono): um festival interno
-- daqui a 15 dias, com interessados. Atletas e resultados (pelo dono e pelo professor):
--   Bia (adulta, demo.aluno@) ouro e Davi (14 anos, responsável conferido demo.responsavel@) prata
--   no evento realizado; Lia (9 anos, turma Kids do Professor Demo) confirmada no próximo, inscrita
--   pelo professor; Leo (responsável NÃO conferido) participou: o portal dele não mostra nada.
-- Sem peso medido: só o nome da divisão ("Pena", "Leve", "Galo"...). Datas a partir de hoje no fuso
-- da academia: o seed não envelhece.
-- =============================================================================
do $$
declare
  v_academy uuid := 'd0000000-0000-4000-8000-000000000001';
  v_super uuid := 'a0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-000000000001';
  v_instructor uuid := 'b0000000-0000-4000-8000-000000000003';
  v_today date := private.today_in('d0000000-0000-4000-8000-000000000001');
  v_bia uuid;
  v_davi uuid := 'c7a00000-0000-4000-8000-000000000036';
  v_lia uuid := 'c7a00000-0000-4000-8000-000000000035';
  v_leo uuid := 'c7a00000-0000-4000-8000-000000000039';
  v_past uuid;
  v_next uuid;
  v_stale uuid;
  v_state uuid;
  v_cancelled uuid;
  v_local uuid;
  v_entry uuid;
begin
  select s.id into v_bia from public.students s where s.academy_id = v_academy and s.registration_number = 32;

  -- Catálogo (Super Admin).
  perform set_config('request.jwt.claims', json_build_object('sub', v_super, 'role', 'authenticated')::text, true);
  v_past := public.platform_save_championship(null, jsonb_build_object(
    'name', 'Copa Fictícia de Inverno (seed)', 'organizer', 'other', 'city', 'Rio de Janeiro', 'state', 'RJ',
    'starts_on', (v_today - 20)::text, 'ends_on', (v_today - 19)::text,
    'registration_deadline', (v_today - 30)::text,
    'official_url', 'https://campeonatos.beltflow.test/copa-ficticia-de-inverno', 'status', 'finished',
    'notes', 'Evento fictício do seed local.'));
  v_next := public.platform_save_championship(null, jsonb_build_object(
    'name', 'Aberto Fictício Nacional (seed)', 'organizer', 'cbjj', 'city', 'São Paulo', 'state', 'SP',
    'starts_on', (v_today + 30)::text, 'ends_on', (v_today + 31)::text,
    'registration_deadline', (v_today + 20)::text,
    'official_url', 'https://campeonatos.beltflow.test/aberto-ficticio-nacional', 'status', 'registration_open'));
  v_stale := public.platform_save_championship(null, jsonb_build_object(
    'name', 'Pan Fictício das Américas (seed)', 'organizer', 'ibjjf', 'city', 'Curitiba', 'state', 'PR',
    'starts_on', (v_today + 90)::text, 'ends_on', (v_today + 92)::text,
    'official_url', 'https://campeonatos.beltflow.test/pan-ficticio', 'status', 'announced'));
  v_state := public.platform_save_championship(null, jsonb_build_object(
    'name', 'Estadual Fictício do Rio (seed)', 'organizer', 'state_federation', 'organizer_state', 'RJ',
    'city', 'Niterói', 'state', 'RJ', 'starts_on', (v_today + 45)::text, 'ends_on', (v_today + 45)::text,
    'official_url', 'https://campeonatos.beltflow.test/estadual-ficticio-rio', 'status', 'announced'));
  v_cancelled := public.platform_save_championship(null, jsonb_build_object(
    'name', 'Copa Fictícia Cancelada (seed)', 'organizer', 'ajp', 'city', 'Belo Horizonte', 'state', 'MG',
    'starts_on', (v_today + 60)::text, 'ends_on', (v_today + 60)::text,
    'official_url', 'https://campeonatos.beltflow.test/copa-ficticia-cancelada', 'status', 'cancelled'));
  -- Sem conferência há 45 dias (a tela destaca "Conferido em").
  update public.championships set checked_at = now() - interval '45 days' where id = v_stale;

  -- Evento da academia e os atletas (dono).
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v_local := public.save_academy_championship(v_academy, null, jsonb_build_object(
    'name', 'Festival Interno da Academia Demo (seed)', 'organizer', 'other', 'city', 'Rio de Janeiro', 'state', 'RJ',
    'starts_on', (v_today + 15)::text, 'ends_on', (v_today + 15)::text,
    'official_url', 'https://academia-demo.beltflow.test/festival-interno', 'status', 'registration_open',
    'notes', 'Festival fictício: só alunos da casa.'));

  v_entry := public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_past, 'student_id', v_bia, 'belt', 'purple', 'age_division', 'adult',
    'weight_division', 'Pena', 'is_open_class', false, 'status', 'confirmed'));
  perform public.record_competition_result(v_academy, v_entry, 'gold', 'Resultado fictício do seed.');
  v_entry := public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_past, 'student_id', v_bia, 'belt', 'purple', 'age_division', 'adult',
    'weight_division', 'Absoluto', 'is_open_class', true, 'status', 'confirmed'));
  perform public.record_competition_result(v_academy, v_entry, 'bronze', null);
  v_entry := public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_past, 'student_id', v_davi, 'belt', 'green', 'age_division', 'juvenile',
    'weight_division', 'Leve', 'is_open_class', false, 'status', 'confirmed'));
  perform public.record_competition_result(v_academy, v_entry, 'silver', null);
  v_entry := public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_past, 'student_id', v_leo, 'belt', 'white', 'age_division', 'kids',
    'weight_division', 'Galo', 'is_open_class', false, 'status', 'confirmed'));
  perform public.record_competition_result(v_academy, v_entry, 'participated', null);

  perform public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_next, 'student_id', v_bia, 'belt', 'purple', 'age_division', 'adult',
    'weight_division', 'Pena', 'is_open_class', false, 'status', 'registered'));
  perform public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_local, 'student_id', v_davi, 'belt', 'green', 'age_division', 'juvenile',
    'weight_division', 'Leve', 'is_open_class', false, 'status', 'interested'));

  -- O professor inscreve a Lia (turma Kids, dele) no próximo evento.
  perform set_config('request.jwt.claims', json_build_object('sub', v_instructor, 'role', 'authenticated')::text, true);
  perform public.save_competition_entry(v_academy, null, jsonb_build_object(
    'championship_id', v_next, 'student_id', v_lia, 'belt', 'grey_white', 'age_division', 'kids',
    'weight_division', 'Pluma', 'is_open_class', false, 'status', 'confirmed'));

  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 09a — assinaturas da BeltFlow (cobrança da ACADEMIA, não do aluno). 100% fictício: nenhum
-- preço real de cliente, nenhuma chave Pix (as instruções de pagamento ficam vazias, D-S9-15).
-- Uma academia em cada situação, com datas relativas a hoje em São Paulo:
--   Academia Demo            piloto (D-S9-16), sem fatura
--   Academia Vizinha         em dia (Start, 20% de desconto de cliente fundador), três faturas pagas
--   Academia Teste no Prazo  em teste, terminando em 5 dias (faixa "Em teste" para o dono)
--   Academia Teste Vencido   teste terminado há 3 dias, primeira fatura em aberto (ainda na carência):
--                            a situação efetiva já é "Em dia" (o prazo do teste acabou, BD-M2)
--   Academia Atrasada        atrasada: fatura paga em parte, com um pagamento cancelado; uma fatura
--                            cancelada e uma paga
--   Academia Suspensa        suspensa por falta de pagamento (somente leitura), com dono e professor
--   Academia Encerrada       contrato encerrado
--   Academia Acima do Limite em dia no Belt Start (50 alunos) com 52 alunos ativos: faixa "Acima do
--                            limite do plano" para o dono (nenhum aluno é desativado)
-- Logins novos (senha BeltFlow2026): teste.dono@, atrasada.dono@, suspensa.dono@,
-- suspensa.professor@ e limite.dono@beltflow.test. As mudanças de situação e os pagamentos passam pelas funções
-- da plataforma, como a Super Admin (eventos e academies.status ficam coerentes).
-- =============================================================================
do $$
declare
  v_admin uuid := 'a0000000-0000-4000-8000-000000000001';
  v_today date := private.platform_today();
  v_month date := date_trunc('month', private.platform_today())::date;
  v_start public.platform_plans;
  v_pro public.platform_plans;
  v_users jsonb := '[
    ["b0000000-0000-4000-8000-000000000091","teste.dono@beltflow.test","Dono Teste no Prazo (teste)"],
    ["b0000000-0000-4000-8000-000000000092","atrasada.dono@beltflow.test","Dono Atrasada (teste)"],
    ["b0000000-0000-4000-8000-000000000093","suspensa.dono@beltflow.test","Dono Suspensa (teste)"],
    ["b0000000-0000-4000-8000-000000000094","suspensa.professor@beltflow.test","Professor Suspensa (teste)"],
    ["b0000000-0000-4000-8000-000000000095","limite.dono@beltflow.test","Dono Acima do Limite (teste)"]
  ]';
  u jsonb;
  v_demo uuid := 'd0000000-0000-4000-8000-000000000001';
  v_vizinha uuid := 'd0000000-0000-4000-8000-000000000002';
  v_trial uuid := 'd0000000-0000-4000-8000-000000000093';
  v_expired uuid := 'd0000000-0000-4000-8000-000000000094';
  v_late uuid := 'd0000000-0000-4000-8000-000000000095';
  v_suspended uuid := 'd0000000-0000-4000-8000-000000000096';
  v_cancelled uuid := 'd0000000-0000-4000-8000-000000000097';
  v_over uuid := 'd0000000-0000-4000-8000-000000000098';
  v_invoice uuid;
  v_payment uuid;
  i int;
begin
  -- As funções da plataforma conferem auth.uid(): o seed age como a Super Admin.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select * into v_start from public.platform_plans p where p.code = 'start' and p.is_current;
  select * into v_pro from public.platform_plans p where p.code = 'pro' and p.is_current;

  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', (u->>0)::uuid, 'authenticated', 'authenticated', u->>1,
      extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u->>2), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), (u->>0)::uuid, u->>0,
      jsonb_build_object('sub', u->>0, 'email', u->>1, 'email_verified', true), 'email', now(), now(), now());
  end loop;

  insert into public.academies (id, name, slug, created_by) values
    (v_trial, 'Academia Teste no Prazo', 'academia-teste-prazo', v_admin),
    (v_expired, 'Academia Teste Vencido', 'academia-teste-vencido', v_admin),
    (v_late, 'Academia Atrasada', 'academia-atrasada', v_admin),
    (v_suspended, 'Academia Suspensa', 'academia-suspensa', v_admin),
    (v_cancelled, 'Academia Encerrada', 'academia-encerrada', v_admin),
    (v_over, 'Academia Acima do Limite', 'academia-acima-limite', v_admin);
  insert into public.academy_memberships (academy_id, user_id, role) values
    (v_trial, 'b0000000-0000-4000-8000-000000000091', 'owner'),
    (v_late, 'b0000000-0000-4000-8000-000000000092', 'owner'),
    (v_suspended, 'b0000000-0000-4000-8000-000000000093', 'owner'),
    (v_suspended, 'b0000000-0000-4000-8000-000000000094', 'instructor'),
    (v_over, 'b0000000-0000-4000-8000-000000000095', 'owner');

  -- Assinaturas (o seed cria a academia direto no banco, sem create_academy).
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, pilot_until, trial_ends_on, started_on,
                                             due_day, price_cents, discount_cents, discount_percent, discount_until,
                                             grace_days, notes, updated_by) values
    (v_demo, v_pro.id, 'pilot', v_today + 90, null, v_today - 60, 10, v_pro.price_cents, null, null, null, 5,
     'Piloto gratuito (fictício).', v_admin),
    (v_vizinha, v_start.id, 'active', null, null, v_today - 120, 5, v_start.price_cents, null, 20, v_today + 180, 5,
     'Cliente fundador: 20% até o fim do semestre (fictício).', v_admin),
    (v_trial, v_start.id, 'trial', null, v_today + 5, v_today - 9, least(extract(day from v_today + 6)::int, 28),
     v_start.price_cents, null, null, null, 5, null, v_admin),
    (v_expired, v_start.id, 'trial', null, v_today - 3, v_today - 17, least(extract(day from v_today - 2)::int, 28),
     v_start.price_cents, null, null, null, 5, null, v_admin),
    (v_late, v_pro.id, 'active', null, null, v_today - 200, 10, v_pro.price_cents, 2000, null, v_today + 60, 5, null, v_admin),
    (v_suspended, v_start.id, 'active', null, null, v_today - 150, 15, v_start.price_cents, null, null, null, 5, null, v_admin),
    (v_cancelled, v_start.id, 'active', null, null, v_today - 300, 20, v_start.price_cents, null, null, null, 5, null, v_admin),
    (v_over, v_start.id, 'active', null, null, v_today - 60, 8, v_start.price_cents, null, null, null, 5, null, v_admin);
  insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
  select s.academy_id, 'status_change', null, s.stored_status, 'Assinatura sintética do seed', v_admin
  from public.platform_subscriptions s
  where s.academy_id in (v_demo, v_vizinha, v_trial, v_expired, v_late, v_suspended, v_cancelled, v_over);

  -- Vizinha: as três últimas competências pagas por Pix (valor com o desconto de 20%).
  for i in 1..3 loop
    insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
    values (v_vizinha, (v_month - make_interval(months => i))::date,
            private.platform_discounted_cents(v_start.price_cents, null, 20, v_today + 180, (v_month - make_interval(months => i))::date),
            ((v_month - make_interval(months => i))::date + 4), v_admin)
    returning id into v_invoice;
    perform public.record_platform_payment(v_invoice, 6392, least((v_month - make_interval(months => i))::date + 3, v_today),
                                           'pix', 'PIX-FICTICIO-' || i);
  end loop;

  -- Teste vencido: a primeira fatura vence no dia seguinte ao fim do teste (ainda na carência).
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
  values (v_expired, date_trunc('month', v_today - 2)::date, v_start.price_cents, v_today - 2, v_admin);

  -- Atrasada: uma paga, uma cancelada e a do mês passado paga em parte (com um pagamento cancelado),
  -- vencida há 20 dias (além da carência de 5).
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
  values (v_late, (v_month - interval '3 months')::date, 12990, (v_month - interval '3 months')::date + 9, v_admin)
  returning id into v_invoice;
  perform public.record_platform_payment(v_invoice, 12990, (v_month - interval '3 months')::date + 9, 'transfer', null);
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
  values (v_late, (v_month - interval '2 months')::date, 12990, (v_month - interval '2 months')::date + 9, v_admin)
  returning id into v_invoice;
  perform public.cancel_platform_invoice(v_invoice, 'Gerada com o valor errado (fictício).');
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
  values (v_late, date_trunc('month', v_today - 20)::date, 12990, v_today - 20, v_admin)
  returning id into v_invoice;
  perform public.record_platform_payment(v_invoice, 5000, v_today - 15, 'pix', 'PIX-PARCIAL-FICTICIO');
  v_payment := public.record_platform_payment(v_invoice, 3000, v_today - 14, 'boleto', null);
  perform public.void_platform_payment(v_payment, 'Lançado em duplicidade (fictício).');

  -- Suspensa: fatura vencida há 40 dias e a suspensão por falta de pagamento.
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on, created_by)
  values (v_suspended, date_trunc('month', v_today - 40)::date, v_start.price_cents, v_today - 40, v_admin);
  perform public.suspend_academy(v_suspended, 'non_payment', 'Sem resposta aos contatos (fictício).');

  -- Encerrada: contrato encerrado a pedido (somente leitura).
  perform public.cancel_academy_subscription(v_cancelled, 'Academia encerrou as atividades (fictício).');

  -- Acima do limite: 52 alunos ativos no Belt Start (limite 50), todos adultos e fictícios.
  insert into public.students (academy_id, full_name, birth_date, status, registration_number, enrolled_on,
                               data_notice_version, created_by)
  select v_over, 'Aluno Limite ' || lpad(n::text, 2, '0') || ' (fictício)', (v_today - interval '25 years' - (n || ' days')::interval)::date,
         'active', n, v_today - 50, 'demo-v1', 'b0000000-0000-4000-8000-000000000095'
  from generate_series(1, 52) n;
  update public.academy_counters set next_registration = 53 where academy_id = v_over;

  perform set_config('request.jwt.claims', '', true);
end $$;

-- =============================================================================
-- Sprint 10a — pronto para o piloto (dados 100% fictícios)
--   Academia Começo (/app/academia-comeco), em teste, com o dono nova.dono@beltflow.test (senha
--   BeltFlow2026) e NENHUM dos primeiros passos feito: sem telefone, cidade e UF, sem turma, sem
--   aluno, sem outra pessoa na equipe, critérios de graduação sem revisão e sem chamada.
--   Academia Demo com os seis passos feitos: o que faltava eram os critérios de graduação revisados
--   (belt_systems.reviewed_at, que save_belt_system grava); o seed marca a revisão pelo dono.
--   Duas mensagens de exemplo para a BeltFlow na Academia Demo: uma nova (do admin) e uma resolvida
--   (do professor, resolvida pela Super Admin). Sem dado de aluno no texto.
-- =============================================================================
do $$
declare
  v_admin uuid := 'a0000000-0000-4000-8000-000000000001';
  v_owner uuid := 'b0000000-0000-4000-8000-0000000000a1';
  v_demo uuid := 'd0000000-0000-4000-8000-000000000001';
  v_comeco uuid := 'd0000000-0000-4000-8000-0000000000a1';
  v_today date := private.platform_today();
  v_start public.platform_plans;
begin
  select * into v_start from public.platform_plans p where p.code = 'start' and p.is_current;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_owner, 'authenticated', 'authenticated', 'nova.dono@beltflow.test',
    extensions.crypt('BeltFlow2026', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'Dona Começo (teste)'), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_owner, v_owner::text,
    jsonb_build_object('sub', v_owner, 'email', 'nova.dono@beltflow.test', 'email_verified', true), 'email', now(), now(), now());

  insert into public.academies (id, name, slug, created_by) values (v_comeco, 'Academia Começo', 'academia-comeco', v_admin);
  insert into public.academy_memberships (academy_id, user_id, role) values (v_comeco, v_owner, 'owner');
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day,
                                             price_cents, grace_days, updated_by)
  values (v_comeco, v_start.id, 'trial', v_today + 14, v_today, least(extract(day from v_today + 15)::int, 28),
          v_start.price_cents, 5, v_admin);
  insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
  values (v_comeco, 'status_change', null, 'trial', 'Assinatura sintética do seed', v_admin);

  -- Demo: os critérios de graduação revisados pelo dono (o passo "Regras de graduação").
  update public.belt_systems set reviewed_by = 'b0000000-0000-4000-8000-000000000001', reviewed_at = now() - interval '20 days'
  where academy_id = v_demo;

  insert into public.support_messages (academy_id, author_id, kind, body, page_path, status, created_at,
                                       status_changed_at, status_changed_by) values
    (v_demo, 'b0000000-0000-4000-8000-000000000002', 'suggestion',
     'Seria ótimo poder filtrar a lista de alunos pela turma. (mensagem de exemplo)',
     '/app/academia-demo/students', 'new', now() - interval '2 hours', null, null),
    (v_demo, 'b0000000-0000-4000-8000-000000000003', 'question',
     'Como faço para corrigir uma presença marcada errada ontem? (mensagem de exemplo)',
     '/app/academia-demo/classes', 'resolved', now() - interval '3 days', now() - interval '2 days', v_admin);
end $$;
