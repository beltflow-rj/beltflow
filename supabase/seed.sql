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
