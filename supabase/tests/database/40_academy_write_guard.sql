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
select plan(63);

-- =========================================================================================
-- A. Teste de catálogo (B5), endurecido na rodada de correções (SEG-B4 / BD-T1): o corpo é lido
--    SEM comentários; as exceções são por assinatura completa (uma sobrecarga com o mesmo nome não
--    herda a exceção); o guarda tem de vir ANTES da primeira gravação (ou da primeira chamada a uma
--    função que grava); gravação no schema private, MERGE e EXECUTE dinâmico contam como gravação.
-- =========================================================================================
create temporary table guard_exceptions (fn regprocedure primary key, reason text not null) on commit drop;
insert into guard_exceptions values
  ('public.create_academy(text, text, text)', 'plataforma: cria a academia (is_platform_admin)'),
  ('public.platform_save_academy_site(text, text, text, text, text, text, text, text, text)',
   'plataforma: edita o site de qualquer academia, inclusive a suspensa'),
  ('public.platform_save_academy_app_look(text, text, text, text, uuid)',
   'plataforma: prepara a aparência do aplicativo de qualquer academia, inclusive a suspensa (20a)'),
  ('public.platform_submit_academy_app_look(text)', 'plataforma: manda a aparência do aplicativo ao dono (20a)'),
  ('public.platform_withdraw_academy_app_look(text)', 'plataforma: volta ao ícone da BeltFlow (20a)'),
  ('public.platform_save_championship(uuid, jsonb)', 'plataforma: catálogo da BeltFlow, sem academia'),
  ('public.platform_archive_championship(uuid)', 'plataforma: catálogo da BeltFlow, sem academia'),
  ('public.set_degree_certificates(uuid, boolean)', 'plataforma: marca "certificado nos graus" da academia'),
  ('public.save_platform_plan(text, jsonb)', 'plataforma: catálogo de planos (09a)'),
  ('public.set_academy_plan(uuid, uuid, text)', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('public.extend_trial(uuid, integer, text)', 'plataforma: grava na assinatura (09a)'),
  ('public.start_academy_pilot(uuid, date, text)', 'plataforma: põe em piloto (revisão antes do piloto; recusa a suspensa)'),
  ('public.end_academy_pilot(uuid, text, text)', 'plataforma: grava na assinatura (09a)'),
  ('public.set_subscription_discount(uuid, integer, integer, date, text)', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('public.set_subscription_terms(uuid, integer, integer, text, boolean)', 'plataforma: grava na assinatura da suspensa (09a)'),
  ('public.generate_platform_invoices(date, uuid)', 'plataforma: faturas (09a; nunca gera para a suspensa)'),
  ('public.cancel_platform_invoice(uuid, text)', 'plataforma: faturas da suspensa (09a)'),
  ('public.record_platform_payment(uuid, integer, date, text, text, uuid)', 'plataforma: registra o pagamento da suspensa (09a)'),
  ('public.void_platform_payment(uuid, text)', 'plataforma: cancela pagamento da suspensa (09a)'),
  ('public.suspend_academy(uuid, text, text)', 'plataforma: suspende (09a)'),
  ('public.reactivate_academy(uuid, text)', 'plataforma: reativa a suspensa (09a)'),
  ('public.cancel_academy_subscription(uuid, text, boolean)', 'plataforma: encerra o contrato (09a)'),
  ('public.save_platform_settings(jsonb)', 'plataforma: configuração única da cobrança, sem academia (09a)'),
  ('public.add_platform_customization(uuid)', 'plataforma: recusa a suspensa por conta própria (21c)'),
  ('public.remove_platform_customization(uuid, text)', 'plataforma: tira a personalização da fatura, também da suspensa (21c)'),
  ('public.set_platform_invoice_emails(uuid, boolean)', 'plataforma: liga e desliga os e-mails de cobrança (21c)'),
  ('public.claim_platform_invoice_email(integer)', 'envio: só pega academias ativas (chave de serviço)'),
  ('public.report_platform_invoice_email(uuid, text, integer)', 'envio: o resultado do que já saiu (chave de serviço)'),
  ('public.publish_platform_contract(integer, text, text, text)', 'plataforma: versão do contrato, sem academia (21b)'),
  ('public.accept_portal_invitation(text, text)', 'portal: já recusa a academia suspensa (07a)'),
  ('public.submit_public_lead(text, jsonb, text, text)', 'site público: já recusa a academia suspensa (07b)'),
  ('public.refresh_alerts_nightly()', 'rodada noturna: só pega academias ativas (08a)'),
  ('public.anonymize_stale_leads(timestamp with time zone)', 'prazo de guarda da LGPD (chave de serviço): vale também para a suspensa'),
  ('public.purge_old_alerts()', 'prazo de guarda dos avisos (chave de serviço): vale também para a suspensa'),
  ('public.audit_feed(uuid, date, date, uuid, text, text)', 'EXECUTE dinâmico só de leitura (SELECT do histórico)'),
  -- BD-B7: pedidos de titular (LGPD) continuam na suspensa, pela porta private.require_privacy_role.
  ('public.delete_lead(uuid)', 'LGPD: o interessado pede para apagar os dados'),
  ('public.revoke_portal_access(uuid, text, uuid)', 'LGPD: o titular pede para tirar o acesso ao portal'),
  ('public.revoke_portal_invitation(uuid)', 'LGPD: o titular pede para cancelar o convite do portal'),
  ('public.set_contact_opt_out(text, uuid, boolean)', 'LGPD: o titular pede para não receber mensagens'),
  ('public.unlink_guardian(uuid, uuid)', 'LGPD: o responsável pede para desfazer o vínculo'),
  -- Sprint 10a: as três gravações pela porta private.require_unguarded_role (papel sem o guarda) e a
  -- situação da mensagem, que é da plataforma.
  ('public.export_academy_data(uuid)', 'D-S10-3: o dono exporta os dados também na suspensa (o dado é da academia)'),
  ('public.dismiss_onboarding(uuid)', 'preferência pessoal (esconder os primeiros passos), não é dado da academia'),
  ('public.send_support_message(uuid, text, text, text)', 'pedir ajuda à BeltFlow vale justamente na suspensa'),
  ('public.set_support_message_status(uuid, text)', 'plataforma: marca a mensagem como vista ou resolvida'),
  -- Sprint 20b: desligar avisos é da pessoa e vale sempre; o envio (chave de serviço) só pega academia ativa.
  ('public.remove_push_device(text, text)', 'a pessoa desliga o próprio aparelho'),
  ('public.remove_my_push_device(uuid)', 'a pessoa desliga um aparelho dela, de longe'),
  ('public.settle_push_device(text)', 'desliga o aparelho de quem usava este celular antes'),
  ('public.set_notice_preference(text, text, boolean)', 'a pessoa escolhe os próprios avisos'),
  ('public.stop_notice_emails(uuid, uuid)', 'parar de receber e-mail, sem login (chave de serviço)'),
  ('public.claim_notices(timestamp with time zone, boolean, integer, integer)', 'envio: só pega academias ativas (chave de serviço)'),
  ('public.report_notice(uuid, text, uuid[], integer)', 'envio: o resultado do que já saiu (chave de serviço)');

-- Corpos sem comentários; grava = INSERT/UPDATE/DELETE/MERGE em public, storage ou private, ou
-- EXECUTE dinâmico; fecho transitivo (chama outra função que grava).
create temporary table writers on commit drop as
with recursive fns as (
  select p.oid, n.nspname as s, p.proname as name, p.prosecdef as sd,
         regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g') as src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
), w (oid) as (
  select f.oid from fns f
  where f.src ~* '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public|storage|private)\.[a-z_]+'
     or f.src ~* '\mexecute\M'
  union
  select f.oid from fns f join fns g on f.src ~ (g.s || '\.' || g.name || '\s*\(') and f.oid <> g.oid
  join w on w.oid = g.oid
)
select f.oid, f.s, f.name, f.sd, f.src from fns f where f.oid in (select oid from w);

-- Posição do guarda e da primeira gravação (direta, EXECUTE ou chamada a outra função que grava).
create temporary table writer_order on commit drop as
select w.oid, w.s, w.name,
       nullif(regexp_instr(w.src, 'private\.(require_role|require_approver|require_writable_academy)\s*\('), 0) as guard_at,
       least(nullif(regexp_instr(w.src, '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public|storage|private)\.[a-z_]+', 1, 1, 0, 'i'), 0),
             nullif(regexp_instr(w.src, '\mexecute\M', 1, 1, 0, 'i'), 0),
             (select min(nullif(regexp_instr(w.src, g.s || '\.' || g.name || '\s*\('), 0)) from writers g where g.oid <> w.oid))
         as write_at
from writers w;

select cmp_ok((select count(*)::int from writers where s = 'public'), '>', 80,
  'A1: o catálogo achou as funções públicas que gravam (o teste leu alguma coisa)');
select is((select count(*)::int from writers where s = 'public' and not sd), 0,
  'A2: toda função pública que grava é SECURITY DEFINER');
select is((select array_agg(w.oid::regprocedure::text order by w.oid::regprocedure::text) from writers w
           where w.s = 'public'
             and w.src !~ 'private\.(require_role|require_approver|require_writable_academy)\s*\('
             and w.oid not in (select fn::oid from guard_exceptions)),
  null::text[], 'A3 (B5): toda função pública que grava passa pelo guarda (sem contar comentário), salvo as exceções por assinatura');
select is((select array_agg(e.fn::text order by e.fn::text) from guard_exceptions e
           where e.fn::oid not in (select w.oid from writers w where w.s = 'public')),
  null::text[], 'A4: toda exceção existe (assinatura completa) e grava (lista sem sobra)');
select is((select array_agg(w.s || '.' || w.name order by w.s, w.name) from writers w
           where w.src ~ 'private\.require_read_role\s*\('
             and w.oid <> 'public.audit_feed(uuid, date, date, uuid, text, text)'::regprocedure),
  null::text[], 'A5: nenhuma função que grava usa a porta de leitura (audit_feed só entra pelo EXECUTE de leitura)');
select ok((select p.prosrc ~ 'raise exception ''forbidden''.*private\.require_writable_academy\(p_academy_id\)'
           from pg_proc p where p.oid = 'private.require_role(uuid, public.academy_role[])'::regprocedure),
  'A6: private.require_role confere o papel e DEPOIS chama o guarda');
select ok((select p.prosrc ~ 'private\.require_role\(' from pg_proc p where p.oid = 'private.require_approver(uuid)'::regprocedure),
  'A7: private.require_approver passa pela require_role');
select ok((select p.prosrc !~ 'require_writable_academy' from pg_proc p
           where p.oid = 'private.require_read_role(uuid, public.academy_role[])'::regprocedure),
  'A8: a porta de leitura não tem o guarda');
select is((select array_agg(schemaname || '.' || tablename || '.' || policyname order by tablename, policyname) from pg_policies
           where schemaname in ('public', 'storage') and cmd <> 'SELECT'
             and coalesce(qual, '') || coalesce(with_check, '') !~ 'require_writable_academy'
             and coalesce(qual, '') || coalesce(with_check, '') !~ 'is_platform_admin'
             and (schemaname, tablename, policyname) not in (
               ('public', 'profiles', 'profiles_update_self'),
               -- P7 (LGPD): o arquivo de uma foto que ninguém usa mais sai também na suspensa (63_photo_removal...).
               ('storage', 'objects', 'student_photos_delete'))),
  null::text[], 'A9: toda policy de escrita em public e storage chama o guarda (salvo as só da plataforma, a da própria conta e a de apagar foto sem uso)');
select is((select array_agg(o.oid::regprocedure::text order by o.oid::regprocedure::text) from writer_order o
           where o.s = 'public' and o.guard_at is not null and o.write_at is not null and o.write_at < o.guard_at
             and o.oid not in (select fn::oid from guard_exceptions)),
  null::text[], 'A10 (SEG-B4): o guarda vem antes da primeira gravação em toda função pública que grava');
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g') ~ 'private\.require_privacy_role\s*\('),
  array['delete_lead', 'revoke_portal_access', 'revoke_portal_invitation', 'set_contact_opt_out', 'set_student_photo',
        'unlink_guardian'],
  'A11 (BD-B7): só os seis pedidos de titular usam a porta sem o guarda (set_student_photo, só para tirar a foto)');
select ok((select p.prosrc !~ 'require_writable_academy' and p.prosrc ~ 'raise exception ''forbidden'''
           from pg_proc p where p.oid = 'private.require_privacy_role(uuid, public.academy_role[])'::regprocedure)
          and exists (select 1 from writers w where w.oid = 'public.audit_feed(uuid, date, date, uuid, text, text)'::regprocedure),
  'A12: a porta de titular confere o papel sem o guarda; EXECUTE dinâmico conta como gravação (audit_feed é exceção nomeada)');

select is((select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g') ~ 'private\.require_unguarded_role\s*\('),
  array['dismiss_onboarding(uuid)', 'export_academy_data(uuid)', 'send_support_message(uuid,text,text,text)'],
  'A13 (10a): só exportar, dispensar os primeiros passos e mandar mensagem usam a porta sem o guarda (e estão nas exceções)');
select ok((select p.prosrc !~ 'require_writable_academy' and p.prosrc ~ 'raise exception ''forbidden'''
           from pg_proc p where p.oid = 'private.require_unguarded_role(uuid, public.academy_role[])'::regprocedure),
  'A14 (10a): a porta sem o guarda confere o papel (forbidden) e não chama o guarda');
select is((select array_agg(o.oid::regprocedure::text order by o.oid::regprocedure::text) from writer_order o
           where o.name in ('import_students', 'create_invitation', 'create_portal_invitation')
             and (o.guard_at is null or o.write_at < o.guard_at)),
  null::text[], 'A15 (10a): importar e convidar passam pelo guarda antes do limite de tentativas (que grava)');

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
select lives_ok($$ select public.generate_platform_invoices((now() at time zone 'America/Sao_Paulo')::date, pg_temp.id('A')) $$,
  'D5: gerar para a encerrada não falha');
reset role;
select is((select count(*)::int from public.platform_invoices where academy_id = pg_temp.id('A')), 0, 'D6: e não gera fatura para ela');

select * from finish();
rollback;
