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
