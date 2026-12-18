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
