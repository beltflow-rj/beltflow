-- Sprint 07b — correções da revisão do site e do CRM (migration 20261227000400_crm_site_review_fixes).
-- A. Grants da nova assinatura de submit_public_lead e das funções auxiliares.
-- B. Enchente (701 hashes de IP diferentes): 200 na lista, 500 na quarentena; o 701º (legítimo)
--    fica na quarentena e sai o mais antigo; o audit_logs não cresce com a quarentena.
-- C. Deduplicação: ignora a quarentena; em enchente vai para a quarentena; filho diferente ou
--    "para mim" com o mesmo contato é lead novo; o evento guarda os campos não pessoais; no máximo
--    3 eventos por lead em 24 h.
-- D. Consentimento: só versões conhecidas.
-- E. Caracteres de controle e de direção (lead, nota, recepção, site).
-- F. Limite do prefixo largo (60 por dia).
-- G. Conversão: nome e e-mail com chaves próprias.
-- H. Funil: lost → contacted limpa a aula; reagendar igual não grava evento.
-- I. Limpeza de 7 dias só da academia do pedido.
-- Cada academia, usuário, turma e lead nasce aqui; nada depende do seed.
begin;
select plan(68);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('e1111111-1111-4111-8111-111111111111', 'rev.dono.e@beltflow.test');
select tests.create_user('f1111111-1111-4111-8111-111111111111', 'rev.dono.f@beltflow.test');
select tests.create_user('f9999999-9999-4999-8999-999999999999', 'rev.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('f9999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug, status) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Academia Revisão E', 'rev-e', 'active'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Academia Revisão F', 'rev-f', 'active'),
  ('99999999-0000-4000-8000-00000000000a', 'Academia Revisão G', 'rev-g', 'active');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('e1000000-0000-4000-8000-000000000001', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'e1111111-1111-4111-8111-111111111111', 'owner'),
  ('f1000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'f1111111-1111-4111-8111-111111111111', 'owner');
insert into public.classes (id, academy_id, name, audience, min_age, max_age, show_on_site) values
  ('cf000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Kids F', 'kids', 4, 12, true),
  ('cf000000-0000-4000-8000-000000000002', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Adulto F', 'adults', 16, null, true);
insert into public.academy_sites (academy_id, headline, privacy_text_version, published, published_at) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Chamada de E', '2026-12-site-provisorio', true, now()),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Chamada de F', '2026-12-site-provisorio', true, now()),
  ('99999999-0000-4000-8000-00000000000a', 'Chamada de G', '2026-12-site-provisorio', true, now());

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- HMAC de mentira (64 hex), calculado aqui: a função nunca vê o IP.
create function pg_temp.h(p text) returns text language sql immutable as $$
  select encode(extensions.digest('rev-' || p, 'sha256'), 'hex') $$;
create function pg_temp.p(p_name text, p_phone text) returns jsonb language sql immutable as $$
  select jsonb_build_object('full_name', p_name, 'phone', p_phone, 'for_minor', false, 'participant_age', 30,
                            'consent_text_version', '2026-12-site-provisorio') $$;
create function pg_temp.child(p_phone text, p_first text, p_age int) returns jsonb language sql immutable as $$
  select jsonb_build_object('full_name', 'Responsavel Revisao', 'phone', p_phone, 'for_minor', true,
                            'participant_first_name', p_first, 'participant_age', p_age,
                            'consent_text_version', '2026-12-site-provisorio') $$;
create temporary table days (n int primary key, d date) on commit drop;
grant all on days to authenticated, anon, service_role;
insert into days select n, private.today_in('ffffffff-ffff-4fff-8fff-ffffffffffff') + n from generate_series(0, 5) n;
create function pg_temp.d(p int) returns date language sql stable as $$ select d from days where n = p $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;

-- A. Grants --------------------------------------------------------------------------------
select ok(has_function_privilege('service_role', 'public.submit_public_lead(text, jsonb, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.submit_public_lead(text, jsonb, text, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.submit_public_lead(text, jsonb, text, text)', 'execute'),
  'A1: a nova assinatura de submit_public_lead só pela chave de serviço');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'submit_public_lead'), 1,
  'A2: a assinatura antiga (3 argumentos) não existe mais');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A3 (positivo): o anon continua executando public_site depois do revoke em massa');
select ok(not has_function_privilege('authenticated', 'private.has_unsafe_text(text, boolean)', 'execute')
          and not has_function_privilege('anon', 'private.has_unsafe_text(text, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.site_consent_versions()', 'execute'),
  'A4: as funções auxiliares novas não são executáveis pela API');

-- B. Enchente na academia E: 700 pedidos de 700 IPs (hashes) diferentes ----------------------
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-e', pg_temp.p('Enchente ' || n, '209' || lpad(n::text, 8, '0')),
                                                     pg_temp.h('flood-' || n))
                   from generate_series(1, 700) n $$, 'B1: 700 pedidos de IPs diferentes respondem sem erro');
reset role;
select is((select count(*)::int from public.leads where academy_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and not suspected_spam), 200,
  'B2: os 200 primeiros vão para a lista');
select is((select count(*)::int from public.leads where academy_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and suspected_spam), 500,
  'B3: os 500 seguintes vão para a quarentena (cheia)');
-- O pedido em quarentena mais antigo (recuado 1 hora sem disparar os gatilhos).
insert into ids select 'oldest', id from public.leads
where academy_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and suspected_spam order by id limit 1;
set local session_replication_role = replica;
update public.leads set created_at = now() - interval '1 hour' where id = pg_temp.id('oldest');
set local session_replication_role = origin;
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-e', pg_temp.p('Legitimo Enchente', '20990000701'), pg_temp.h('flood-701')) $$,
  'B4: o 701º pedido (legítimo) responde sem erro');
reset role;
select ok((select suspected_spam from public.leads where phone = '20990000701'),
  'B5: o pedido legítimo no meio da enchente é guardado na quarentena (não some)');
select ok(not exists (select 1 from public.leads where id = pg_temp.id('oldest')),
  'B6: com a quarentena cheia, sai o pedido em quarentena mais antigo');
select is((select count(*)::int from public.leads where academy_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and suspected_spam), 500,
  'B7: a quarentena continua com 500');
select is((select count(*)::int from public.audit_logs where entity = 'leads' and academy_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), 200,
  'B8: o audit_logs só tem os 200 leads da lista (a enchente não o faz crescer)');
select is((select count(*)::int from public.audit_logs where entity = 'leads'
           and (new_data ->> 'suspected_spam' = 'true' or old_data ->> 'suspected_spam' = 'true')), 0,
  'B9: nenhum INSERT ou DELETE de lead em quarentena no audit_logs');

-- C. Deduplicação ----------------------------------------------------------------------------
-- C1-C2: em enchente, o mesmo telefone de um lead da lista vai para a quarentena (não vira evento).
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-e', pg_temp.p('Enchente 1', '20900000001'), pg_temp.h('flood-dup')) $$,
  'C1: repetição durante a enchente responde igual');
reset role;
select ok((select count(*) = 2 and bool_or(suspected_spam) and bool_or(not suspected_spam)
           from public.leads where phone = '20900000001')
          and not exists (select 1 from public.lead_events e join public.leads l on l.id = e.lead_id
                          where l.phone = '20900000001' and e.kind = 'site_request'),
  'C2: em enchente o repetido vai pelo caminho da quarentena, sem evento no lead da lista');
select ok((select bool_and(new_data ->> 'suspected_spam' is distinct from 'true') from public.audit_logs where entity = 'leads'),
  'C3: o repetido na quarentena também ficou fora do audit_logs');

-- Academia F, fora da enchente.
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.child('20980000001', 'Theo', 8), pg_temp.h('f-1')) $$,
  'C4: pedido para o filho Theo');
reset role;
insert into ids select 'theo', id from public.leads where phone = '20980000001';
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.child('20980000001', 'theo', 9)
  || '{"class_id": "cf000000-0000-4000-8000-000000000001", "preferred_period": "morning", "message": "segundo pedido"}',
  pg_temp.h('f-2')) $$, 'C5: mesmo contato e mesmo filho (sem diferenciar maiúsculas)');
reset role;
select is((select count(*)::int from public.leads where phone = '20980000001'), 1, 'C6: mesmo filho deduplica');
select results_eq($$ select kind, note, for_minor, participant_age::int, class_id, preferred_period, actor_id
                     from public.lead_events where lead_id = pg_temp.id('theo') $$,
  $$ values ('site_request'::text, 'segundo pedido'::text, true, 9, 'cf000000-0000-4000-8000-000000000001'::uuid, 'morning'::text, null::uuid) $$,
  'C7: o evento guarda a mensagem e os campos não pessoais do pedido novo');
select ok((select participant_age = 8 and class_id is null and preferred_period is null from public.leads where id = pg_temp.id('theo')),
  'C8: o lead não muda');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.child('20980000001', 'Ana', 6), pg_temp.h('f-3')) $$,
  'C9: mesmo contato, outro filho');
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Responsavel Revisao', '20980000001') || '{"participant_age": 40}',
  pg_temp.h('f-4')) $$, 'C10: mesmo contato, "para mim"');
reset role;
select is((select count(*)::int from public.leads where phone = '20980000001'), 3,
  'C11: filho diferente e "para mim" viram leads novos');
select ok((select bool_or(participant_first_name = 'Ana') and bool_or(not for_minor) from public.leads where phone = '20980000001'),
  'C12: os leads novos são o da Ana e o do adulto');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.child('20980000001', 'THEO', 9), pg_temp.h('f-5' || n))
                   from generate_series(1, 4) n $$, 'C13: mais 4 repetições respondem igual');
reset role;
select is((select count(*)::int from public.lead_events where lead_id = pg_temp.id('theo') and kind = 'site_request'), 3,
  'C14: no máximo 3 eventos "novo pedido pelo site" por lead em 24 h');
select is((select count(*)::int from public.leads where phone = '20980000001'), 3, 'C15: acima do teto, nada é gravado');
-- C16-C17: a quarentena não deduplica.
insert into public.leads (id, academy_id, full_name, phone, source, for_minor, participant_age, consent_text_version, consent_at, suspected_spam)
values ('1f000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Em Quarentena', '20980000009', 'site',
        false, 30, '2026-12-site-provisorio', now(), true);
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Em Quarentena', '20980000009'), pg_temp.h('f-6')) $$,
  'C16: mesmo contato de um pedido em quarentena');
reset role;
select ok((select count(*) = 2 and bool_or(not suspected_spam) from public.leads where phone = '20980000009')
          and not exists (select 1 from public.lead_events where lead_id = '1f000000-0000-4000-8000-000000000001'),
  'C17: a deduplicação ignora a quarentena (lead novo na lista)');

-- D. Consentimento -------------------------------------------------------------------------------
select is(private.site_consent_versions(), array['2026-12-site-provisorio', '2026-12-site-provisorio-2']::text[], 'D1: lista das versões conhecidas');
select pg_temp.as_service();
select throws_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Versao Velha', '20980000010')
  || '{"consent_text_version": "v-site"}', pg_temp.h('f-7')) $$,
  'P0001', 'lead_consent_required', 'D2: versão desconhecida do consentimento é recusada');
select throws_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Versao Velha', '20980000010')
  || '{"consent_text_version": "2026-12-site-provisorio-9"}', pg_temp.h('f-7')) $$,
  'P0001', 'lead_consent_required', 'D3: versão parecida, mas fora da lista, é recusada');

-- E. Caracteres de controle e de direção -----------------------------------------------------
select throws_ok(format($$ select public.submit_public_lead('rev-f', pg_temp.p(%L, '20980000011'), pg_temp.h('f-8')) $$,
  'Nome ' || chr(8238) || 'invertido'), 'P0001', 'lead_invalid_name', 'E1: nome com U+202E (direção) é recusado');
select throws_ok(format($$ select public.submit_public_lead('rev-f', pg_temp.child('20980000011', %L, 8), pg_temp.h('f-8')) $$,
  'Lu' || chr(1) || 'a'), 'P0001', 'lead_invalid_participant_name', 'E2: primeiro nome com caractere de controle é recusado');
select throws_ok(format($$ select public.submit_public_lead('rev-f', pg_temp.p('Mensagem Ruim', '20980000011')
  || jsonb_build_object('message', %L), pg_temp.h('f-8')) $$, 'oi ' || chr(27) || '[31m'),
  'P0001', 'lead_invalid_payload', 'E3: mensagem com ESC é recusada');
select throws_ok(format($$ select public.submit_public_lead('rev-f', pg_temp.p('Mensagem Ruim', '20980000011')
  || jsonb_build_object('message', %L), pg_temp.h('f-8')) $$, 'oi ' || chr(8294) || 'x'),
  'P0001', 'lead_invalid_payload', 'E4: mensagem com U+2066 (isolamento de direção) é recusada');
select throws_ok(format($$ select public.submit_public_lead('rev-f', pg_temp.p('Email Ruim', null)
  || jsonb_build_object('email', %L), pg_temp.h('f-8')) $$, 'a' || chr(8237) || 'b@beltflow.test'),
  'P0001', 'lead_invalid_email', 'E5: e-mail com U+202D é recusado');
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Mensagem Boa', '20980000012')
  || jsonb_build_object('message', E'linha 1\r\nlinha 2\tfim'), pg_temp.h('f-8')) $$,
  'E6: mensagem com quebra de linha e tab passa');
reset role;
select tests.authenticate_as('f1111111-1111-4111-8111-111111111111');
select throws_ok(format($$ select public.create_lead('ffffffff-ffff-4fff-8fff-ffffffffffff', 'walk_in', %L, '20980000013',
  null, false, null, 30, null, null, null) $$, 'Recep' || chr(7) || 'cao'),
  'P0001', 'lead_invalid_name', 'E7: a recepção também não grava nome com caractere de controle');
select throws_ok(format($$ select public.add_lead_event(%L, 'note', null, null, %L) $$, pg_temp.id('theo'), 'nota ' || chr(8235) || 'x'),
  'P0001', 'lead_invalid_payload', 'E8: nota com U+202B é recusada');
select lives_ok(format($$ select public.add_lead_event(%L, 'note', null, null, %L) $$, pg_temp.id('theo'), E'nota\nem duas linhas'),
  'E9: nota com quebra de linha passa');
reset role;
select tests.authenticate_as('f9999999-9999-4999-8999-999999999999');
select throws_ok(format($$ select public.platform_save_academy_site('rev-f', %L, null, null, null, null, null, null, '2026-12-site-provisorio') $$,
  'Chamada ' || chr(8238)), 'P0001', 'site_invalid_headline', 'E10: chamada do site com U+202E é recusada');
select throws_ok(format($$ select public.platform_save_academy_site('rev-f', 'Chamada', %L, null, null, null, null, null, '2026-12-site-provisorio') $$,
  'Sobre ' || chr(7)), 'P0001', 'site_invalid_about', 'E11: "sobre" com caractere de controle é recusado');
select throws_ok(format($$ select public.platform_save_academy_site('rev-f', 'Chamada', null, %L, null, null, null, null, '2026-12-site-provisorio') $$,
  E'Rua A,\n10'), 'P0001', 'site_invalid_address', 'E12: endereço (uma linha) com quebra de linha é recusado');
select lives_ok($$ select public.platform_save_academy_site('rev-f', 'Chamada', E'Parágrafo 1\n\nParágrafo 2', 'Rua A, 10',
  null, null, null, null, '2026-12-site-provisorio') $$, 'E13: "sobre" com parágrafos passa');
reset role;

-- F. Prefixo largo (60 por dia) ----------------------------------------------------------------
insert into public.public_rate_limits (bucket, key_hash, window_start, count)
values ('lead_ip_wide', pg_temp.h('wide-1'), date_trunc('minute', now()) - interval '2 hours', 59),
       ('lead_ip_wide', pg_temp.h('wide-2'), date_trunc('minute', now()) - interval '25 minutes', 60),
       ('lead_ip_wide', pg_temp.h('wide-3'), date_trunc('minute', now()) - interval '24 hours 5 minutes', 60);
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Um', '20981000001'), pg_temp.h('w-a'), pg_temp.h('wide-1')) $$,
  'F1: o 60º pedido do mesmo prefixo largo no dia passa');
select throws_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Dois', '20981000002'), pg_temp.h('w-b'), pg_temp.h('wide-1')) $$,
  'P0001', 'rate_limited', 'F2: o 61º é recusado, mesmo de outro /64 (outro hash do IP)');
select throws_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Tres', '20981000003'), pg_temp.h('w-c'), pg_temp.h('wide-2')) $$,
  'P0001', 'rate_limited', 'F3: 60 nas últimas 24 h bloqueiam o prefixo');
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Quatro', '20981000004'), pg_temp.h('w-d'), pg_temp.h('wide-3')) $$,
  'F4: pedidos do prefixo de mais de 24 h atrás não contam');
select throws_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Cinco', '20981000005'), pg_temp.h('w-e'), '2001:db8:1::/48') $$,
  'P0001', 'lead_invalid_ip_hash', 'F5: o prefixo em claro é recusado (só o HMAC de 64 hex)');
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Largo Seis', '20981000006'), pg_temp.h('w-f')) $$,
  'F6: sem o prefixo largo (IPv4), a chamada de 3 argumentos continua valendo');
reset role;
select is((select sum(count)::int from public.public_rate_limits where bucket = 'lead_ip_wide' and key_hash = pg_temp.h('wide-1')), 60,
  'F7: a recusa não conta; o contador do prefixo é do hash recebido');

-- G. Conversão ------------------------------------------------------------------------------------
select tests.authenticate_as('f1111111-1111-4111-8111-111111111111');
select throws_ok(format($$ select public.convert_lead_to_student(%L, 'X', '2018-01-01', null, null, 'experimental', null, null, null, 'v1') $$,
  pg_temp.id('theo')), 'P0001', 'lead_conversion_invalid_name', 'G1: nome curto na conversão tem chave própria');
select throws_ok(format($$ select public.convert_lead_to_student(%L, %L, '2018-01-01', null, null, 'experimental', null, null, null, 'v1') $$,
  pg_temp.id('theo'), 'Theo ' || chr(8238) || 'Silva'), 'P0001', 'lead_conversion_invalid_name',
  'G2: nome com caractere de direção na conversão é recusado');
select throws_ok(format($$ select public.convert_lead_to_student(%L, 'Theo Silva', '2018-01-01', 'nao-e-email', null, 'experimental', null, null, null, 'v1') $$,
  pg_temp.id('theo')), 'P0001', 'lead_conversion_invalid_email', 'G3: e-mail inválido na conversão tem chave própria');

-- H. Funil --------------------------------------------------------------------------------------------
select lives_ok(format($$ select public.update_lead_stage(%L, 'trial_scheduled', %L::date, 'cf000000-0000-4000-8000-000000000001', null) $$,
  pg_temp.id('theo'), pg_temp.d(2)), 'H1: agenda a aula experimental');
select lives_ok(format($$ select public.update_lead_stage(%L, 'trial_scheduled', %L::date, 'cf000000-0000-4000-8000-000000000001', null) $$,
  pg_temp.id('theo'), pg_temp.d(2)), 'H2: reagendar para a mesma data e turma responde sem erro');
select is((select count(*)::int from public.lead_events where lead_id = pg_temp.id('theo') and kind = 'trial_scheduled'), 1,
  'H3: reagendar igual não grava evento repetido');
select lives_ok(format($$ select public.update_lead_stage(%L, 'trial_scheduled', %L::date, 'cf000000-0000-4000-8000-000000000001', null) $$,
  pg_temp.id('theo'), pg_temp.d(3)), 'H4: reagendar para outra data');
select is((select count(*)::int from public.lead_events where lead_id = pg_temp.id('theo') and kind = 'trial_scheduled'), 2,
  'H5: outra data grava o evento');
select lives_ok(format($$ select public.update_lead_stage(%L, 'lost', null, null, 'schedule') $$, pg_temp.id('theo')), 'H6: perdido');
select lives_ok(format($$ select public.update_lead_stage(%L, 'contacted', null, null, null) $$, pg_temp.id('theo')),
  'H7: perdido reaberto como contatado');
select ok((select stage = 'contacted' and trial_on is null and trial_class_id is null and lost_reason is null
           from public.leads where id = pg_temp.id('theo')),
  'H8: lost → contacted limpa a data e a turma da aula experimental');
reset role;

-- I. Limpeza de 7 dias só da academia do pedido -------------------------------------------------
insert into public.leads (id, academy_id, full_name, email, source, for_minor, participant_age, consent_text_version, consent_at,
                          suspected_spam, created_at)
values ('19000000-0000-4000-8000-000000000001', '99999999-0000-4000-8000-00000000000a', 'Spam Velho G', 'velho.g@beltflow.test',
        'site', false, 30, '2026-12-site-provisorio', now() - interval '8 days', true, now() - interval '8 days'),
       ('1f000000-0000-4000-8000-000000000002', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Spam Velho F', 'velho.f@beltflow.test',
        'site', false, 30, '2026-12-site-provisorio', now() - interval '8 days', true, now() - interval '8 days');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('rev-f', pg_temp.p('Limpeza F', '20982000001'), pg_temp.h('i-1')) $$,
  'I1: pedido em F');
reset role;
select ok(not exists (select 1 from public.leads where id = '1f000000-0000-4000-8000-000000000002')
          and exists (select 1 from public.leads where id = '19000000-0000-4000-8000-000000000001'),
  'I2: a limpeza de 7 dias apaga só a quarentena da academia do pedido');
select lives_ok($$ select public.anonymize_stale_leads() $$, 'I3: a limpeza global roda pelo anonymize_stale_leads');
select ok(not exists (select 1 from public.leads where id = '19000000-0000-4000-8000-000000000001'),
  'I4: a limpeza global (agendamento) apaga a quarentena velha das outras academias');

select * from finish();
rollback;
