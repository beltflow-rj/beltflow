-- Sprint 09a: guarda de escrita da academia suspensa (migration 20261230000200_academy_write_guard.sql;
-- contrato docs/sprints/sprint-09/CONTRACT_09A.md, seção 1; plano SPRINT_09_PLAN.md, 4.3, B4 e B5).
-- A. Teste de catálogo (B5): toda função SECURITY DEFINER do schema public que grava em tabela
--    (direto ou chamando outra que grava) passa pelo guarda (direto, por private.require_role ou por
--    private.require_approver), salvo a lista de exceções explícita, cada uma com o motivo. Nenhuma
--    função que grava usa a porta de leitura (private.require_read_role).
-- B. Academia suspensa (B4): uma amostra de cada módulo (aluno, chamada, graduação, mensalidade,
--    certificado, lead, aviso, campeonato, configurações, equipe, Storage) é recusada com
--    academy_suspended; a leitura continua; quem não é da academia continua vendo forbidden.
-- C. Reativar devolve a escrita. D. Encerrada também é somente leitura; a plataforma grava.
begin;
select plan(57);

-- =========================================================================================
-- A. Teste de catálogo (B5)
-- =========================================================================================
create temporary table guard_exceptions (name text primary key, reason text not null) on commit drop;
insert into guard_exceptions values
  ('create_academy', 'plataforma: cria a academia (is_platform_admin)'),
  ('platform_save_academy_site', 'plataforma: edita o site de qualquer academia, inclusive a suspensa'),
  ('platform_save_championship', 'plataforma: catálogo da BeltFlow, sem academia'),
  ('platform_archive_championship', 'plataforma: catálogo da BeltFlow, sem academia'),
  ('set_degree_certificates', 'plataforma: marca "certificado nos graus" da academia'),
  ('save_platform_plan', 'plataforma: catálogo de planos (09a)'),
  ('set_academy_plan', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('extend_trial', 'plataforma: grava na assinatura (09a)'),
  ('end_academy_pilot', 'plataforma: grava na assinatura (09a)'),
  ('set_subscription_discount', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('set_subscription_terms', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('generate_platform_invoices', 'plataforma: faturas (09a; nunca gera para a suspensa)'),
  ('cancel_platform_invoice', 'plataforma: faturas da suspensa (09a)'),
  ('record_platform_payment', 'plataforma: registra o pagamento da suspensa (09a)'),
  ('void_platform_payment', 'plataforma: cancela pagamento da suspensa (09a)'),
  ('suspend_academy', 'plataforma: suspende (09a)'),
  ('reactivate_academy', 'plataforma: reativa a suspensa (09a)'),
  ('cancel_academy_subscription', 'plataforma: encerra o contrato (09a)'),
  ('save_platform_settings', 'plataforma: configuração única da cobrança, sem academia (09a)'),
  ('accept_portal_invitation', 'portal: já recusa a academia suspensa (07a)'),
  ('submit_public_lead', 'site público: já recusa a academia suspensa (07b)'),
  ('refresh_alerts_nightly', 'rodada noturna: só pega academias ativas (08a)'),
  ('anonymize_stale_leads', 'prazo de guarda da LGPD (chave de serviço): vale também para a suspensa'),
  ('purge_old_alerts', 'prazo de guarda dos avisos (chave de serviço): vale também para a suspensa');

-- Funções que gravam (public e private), com o fecho transitivo: grava direto, ou chama outra que grava.
create temporary table writers on commit drop as
with recursive fns as (
  select p.oid, n.nspname as s, p.proname as name, p.prosrc as src, p.prosecdef as sd
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
), w (oid) as (
  select f.oid from fns f
  where f.src ~* '(insert\s+into|update|delete\s+from)\s+(only\s+)?(public|storage)\.[a-z_]+'
  union
  select f.oid from fns f join fns g on f.src ~ (g.s || '\.' || g.name || '\s*\(') and f.oid <> g.oid
  join w on w.oid = g.oid
)
select f.s, f.name, f.sd, f.src from fns f where f.oid in (select oid from w);

select cmp_ok((select count(*)::int from writers where s = 'public'), '>', 80,
  'A1: o catálogo achou as funções públicas que gravam (o teste leu alguma coisa)');
select is((select count(*)::int from writers where s = 'public' and not sd), 0,
  'A2: toda função pública que grava é SECURITY DEFINER');
select is((select array_agg(w.name order by w.name) from writers w
           where w.s = 'public'
             and w.src !~ 'private\.(require_role|require_approver|require_writable_academy)\s*\('
             and w.name not in (select name from guard_exceptions)),
  null::name[], 'A3 (B5): toda função pública que grava passa pelo guarda, salvo as exceções explícitas');
select is((select array_agg(e.name order by e.name) from guard_exceptions e
           where e.name not in (select w.name from writers w where w.s = 'public')),
  null::text[], 'A4: toda exceção existe e grava (lista sem sobra)');
select is((select array_agg(w.s || '.' || w.name order by 1) from writers w where w.src ~ 'private\.require_read_role\s*\('),
  null::text[], 'A5: nenhuma função que grava usa a porta de leitura');
select ok((select p.prosrc ~ 'raise exception ''forbidden''.*private\.require_writable_academy\(p_academy_id\)'
           from pg_proc p where p.oid = 'private.require_role(uuid, public.academy_role[])'::regprocedure),
  'A6: private.require_role confere o papel e DEPOIS chama o guarda');
select ok((select p.prosrc ~ 'private\.require_role\(' from pg_proc p where p.oid = 'private.require_approver(uuid)'::regprocedure),
  'A7: private.require_approver passa pela require_role');
select ok((select p.prosrc !~ 'require_writable_academy' from pg_proc p
           where p.oid = 'private.require_read_role(uuid, public.academy_role[])'::regprocedure),
  'A8: a porta de leitura não tem o guarda');
select is((select array_agg(policyname::text order by policyname) from pg_policies
           where cmd <> 'SELECT' and coalesce(qual, '') || coalesce(with_check, '') ~ 'has_academy_role'
             and coalesce(qual, '') || coalesce(with_check, '') !~ 'require_writable_academy'),
  null::text[], 'A9: toda policy de escrita direta por papel da academia chama o guarda');

-- =========================================================================================
-- Cenário (superusuário) -------------------------------------------------------------------
-- =========================================================================================
select tests.create_user('11111111-1111-4111-8111-111111111111', 'wg.dono.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'wg.professor.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'wg.dono.b@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'wg.convidado@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'wg.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('m_prof', 'a1000000-0000-4000-8000-000000000005'), ('class', 'c1000000-0000-4000-8000-000000000001'),
  ('student', '5a000000-0000-4000-8000-000000000001'), ('session', '5e000000-0000-4000-8000-000000000001');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Guarda A', 'wg-a'), (pg_temp.id('B'), 'Guarda B', 'wg-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  (gen_random_uuid(), pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('m_prof'), pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (gen_random_uuid(), pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'));
insert into public.classes (id, academy_id, name) values (pg_temp.id('class'), pg_temp.id('A'), 'Turma Guarda');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values (pg_temp.id('student'), pg_temp.id('A'), 'Aluna Guarda', '1990-01-01', 'active', 1, 'v1');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values (pg_temp.id('session'), pg_temp.id('A'), pg_temp.id('class'), current_date, now() - interval '1 hour', 60);
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
values (pg_temp.id('A'), pg_temp.id('class'), pg_temp.id('student'), current_date - 30);
-- Um convite pendente para a A (aceito depois da suspensão).
insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
values (pg_temp.id('A'), 'wg.convidado@beltflow.test', 'instructor', private.hash_token('token-guarda-wg'),
        '11111111-1111-4111-8111-111111111111');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('A'), 'non_payment', null) $$, 'B0: a plataforma suspende a A');
reset role;

-- =========================================================================================
-- B. Academia suspensa: cada módulo recusado com academy_suspended (B4)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.create_student(pg_temp.id('A'), 'Aluno Novo', '1995-01-01', null, null, 'active', current_date, null, null, 'v1') $$,
  'academy_suspended', 'B1: aluno: cadastrar');
select throws_ok($$ select public.add_student_note(pg_temp.id('student'), 'Observação') $$,
  'academy_suspended', 'B2: aluno: observação');
select throws_ok($$ select public.record_attendance(pg_temp.id('session'), jsonb_build_array(jsonb_build_object('student_id', pg_temp.id('student'), 'status', 'present', 'seq', 1))) $$,
  'academy_suspended', 'B3: chamada: marcar presença');
select throws_ok($$ select public.save_class(pg_temp.id('A'), null, 'Turma Nova', 'adults', null, null, null, null, '[]'::jsonb) $$,
  'academy_suspended', 'B4: turmas: criar turma');
select throws_ok($$ select public.set_graduation_approver(pg_temp.id('m_prof'), true) $$,
  'academy_suspended', 'B5: graduação: marca de aprovador');
select throws_ok($$ select public.save_membership_plan(pg_temp.id('A'), null, 'Mensal', 15000, null) $$,
  'academy_suspended', 'B6: mensalidade: plano');
select throws_ok($$ select public.save_certificate_settings(pg_temp.id('A'), 'classic', '#1D4ED8', 'Certificado', 'Texto', null, '[]'::jsonb, null) $$,
  'academy_suspended', 'B7: certificado: modelo');
select throws_ok($$ select public.create_lead(pg_temp.id('A'), 'walk_in', 'Interessado', '21999990000', null, false, null, null, null, null, null) $$,
  'academy_suspended', 'B8: lead: cadastrar interessado');
select throws_ok($$ select public.save_alert_settings(pg_temp.id('A'), '{}'::jsonb) $$,
  'academy_suspended', 'B9: aviso: configurações das ações');
select throws_ok($$ select public.refresh_academy_alerts(pg_temp.id('A')) $$,
  'academy_suspended', 'B10: aviso: a rodada dos avisos não roda (o app engole e lê o que existe)');
select throws_ok($$ select public.save_academy_championship(pg_temp.id('A'), null, '{}'::jsonb) $$,
  'academy_suspended', 'B11: campeonato: evento da academia');
select throws_ok($$ select public.update_academy_settings(pg_temp.id('A'), 'Guarda A', 'America/Sao_Paulo', null, null, null) $$,
  'academy_suspended', 'B12: configurações da academia');
select throws_ok($$ update public.academies set name = 'Outro nome' where id = pg_temp.id('A') $$,
  'academy_suspended', 'B13: configurações: o nome pela escrita direta (policy)');
select throws_ok($$ select public.create_invitation(pg_temp.id('A'), 'novo@beltflow.test', 'instructor') $$,
  'academy_suspended', 'B14: equipe: convidar');
select throws_ok($$ select public.revoke_invitation((select i.id from public.academy_invitations i where i.academy_id = pg_temp.id('A') limit 1)) $$,
  'academy_suspended', 'B15: equipe: revogar convite');
select throws_ok($$ select public.remove_member(pg_temp.id('m_prof')) $$, 'academy_suspended', 'B16: equipe: remover');
select throws_ok($$ select public.change_member_role(pg_temp.id('m_prof'), 'financial') $$, 'academy_suspended', 'B17: equipe: mudar papel');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('academy-assets', '%s/certificate-logo-%s.png') $$,
                        pg_temp.id('A'), gen_random_uuid()),
  'academy_suspended', 'B18: Storage: enviar o logo do certificado');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('student-photos', '%s/%s/%s.jpg') $$,
                        pg_temp.id('A'), pg_temp.id('student'), gen_random_uuid()),
  'academy_suspended', 'B19: Storage: enviar foto do aluno');
-- Leitura continua.
select is((select count(*)::int from public.students where academy_id = pg_temp.id('A')), 1, 'B20: lê os alunos (SELECT direto)');
select lives_ok($$ select * from public.finance_summary(pg_temp.id('A'), date_trunc('month', current_date)::date) $$, 'B21: lê o resumo financeiro');
select lives_ok($$ select * from public.list_championships(pg_temp.id('A')) $$, 'B22: lê os campeonatos');
select lives_ok($$ select * from public.student_belts(pg_temp.id('A')) $$, 'B23: lê as faixas');
select lives_ok($$ select * from public.audit_feed(pg_temp.id('A')) $$, 'B24: lê o histórico');
select lives_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'B25: lê as próprias faturas');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('A')) $$, $$ values ('suspended'::text) $$,
  'B26: e vê a faixa de suspensa');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.open_session(pg_temp.id('class'), null, current_date, '19:00', 60::smallint) $$,
  'academy_suspended', 'B27: chamada: o professor não abre aula');
select lives_ok($$ select * from public.alert_counts(pg_temp.id('A')) $$, 'B28: o professor lê os avisos');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('A')) $$, $$ values ('suspended'::text) $$,
  'B29: o professor também vê a faixa');
-- Quem não é da academia continua vendo forbidden (não descobre a suspensão).
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.save_membership_plan(pg_temp.id('A'), null, 'Mensal', 15000, null) $$,
  'forbidden', 'B30: o dono da B recebe forbidden, não academy_suspended');
select lives_ok($$ select public.save_membership_plan(pg_temp.id('B'), null, 'Mensal B', 15000, null) $$,
  'B31: a B, em dia, grava normalmente');
-- Convite de equipe pendente: aceitar recusa a pessoa nova.
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok($$ select public.accept_invitation('token-guarda-wg') $$, 'academy_suspended', 'B32: equipe: aceitar convite');
select throws_ok($$ select public.accept_invitation('token-que-nao-existe') $$, 'invitation_invalid',
  'B33: token qualquer continua invitation_invalid (não revela a suspensão)');
reset role;
select is((select count(*)::int from public.academy_memberships where academy_id = pg_temp.id('A')), 2,
  'B34: nada foi gravado na A (vínculos iguais)');
select is((select name from public.academies where id = pg_temp.id('A')), 'Guarda A', 'B35: nem o nome');

-- =========================================================================================
-- C. Reativar devolve a escrita
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('A'), 'Pagou') $$, 'C1: a plataforma reativa');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_membership_plan(pg_temp.id('A'), null, 'Mensal', 15000, null) $$, 'C2: mensalidade volta');
select lives_ok($$ select public.add_student_note(pg_temp.id('student'), 'Observação depois da reativação') $$, 'C3: observação volta');
select lives_ok($$ update public.academies set name = 'Guarda A Reativada' where id = pg_temp.id('A') $$, 'C4: o nome volta');
select is((select count(*)::int from public.academy_billing_banner(pg_temp.id('A'))), 0, 'C5: sem faixa');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select lives_ok($$ select public.accept_invitation('token-guarda-wg') $$, 'C6: o convite pendente agora é aceito');
reset role;

-- =========================================================================================
-- D. Encerrada também é somente leitura; a plataforma continua gravando
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.cancel_academy_subscription(pg_temp.id('A'), 'Encerrou') $$, 'D1: a plataforma encerra');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.save_membership_plan(pg_temp.id('A'), null, 'Outro', 15000, null) $$,
  'academy_suspended', 'D2: encerrada: escrita recusada');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('A')) $$, $$ values ('cancelled'::text) $$,
  'D3: faixa de encerrada');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.set_subscription_terms(pg_temp.id('B'), 10, 5, 'Nota da plataforma') $$,
  'D4: a plataforma grava (a B)');
select lives_ok($$ select public.generate_platform_invoices('2026-02-01'::date, pg_temp.id('A')) $$, 'D5: gerar para a encerrada não falha');
reset role;
select is((select count(*)::int from public.platform_invoices where academy_id = pg_temp.id('A')), 0, 'D6: e não gera fatura para ela');

select * from finish();
rollback;
