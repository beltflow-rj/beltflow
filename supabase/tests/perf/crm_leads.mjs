/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da lista do CRM (Sprint 07b, critério S10 do plano): 10 mil leads numa academia
// sintética criada aqui (etapas na proporção de um funil de verdade, 20 mil eventos no histórico,
// 500 na quarentena), e o tempo das consultas que a tela "Interessados" faz pelo DAL
// (src/lib/data/leads.ts), como o dono e com a RLS ligada, medido no próprio banco
// (clock_timestamp antes e depois; 7 rodadas, vale a mediana). Cada cenário soma as consultas de
// uma abertura de tela (a página com o total exato, os contadores das 5 etapas e as aulas
// experimentais de hoje). Meta: menos de 300 ms em cada cenário. Tudo numa transação desfeita no
// fim (rollback): nada fica gravado. Só no Supabase local da BeltFlow (contêiner
// supabase_db_beltflow), nunca num projeto remoto.
// Uso: node supabase/tests/perf/crm_leads.mjs   (saída 1 se passar da meta)
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGET_MS = 300;
const LEADS = 10_000;
const ACADEMY = "f7000000-0000-4000-8000-0000000000ac";
const OWNER = "f7000000-0000-4000-8000-0000000000aa";

const sql = String.raw`
\set ON_ERROR_STOP on
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated', 'perf.crm.dono@beltflow.test', '', now(), '{}',
        '{"full_name": "Dono Desempenho CRM"}', now(), now());
insert into public.academies (id, name, slug) values ('${ACADEMY}', 'Academia Desempenho CRM', 'academia-desempenho-crm');
insert into public.academy_memberships (academy_id, user_id, role) values ('${ACADEMY}', '${OWNER}', 'owner');
insert into public.classes (id, academy_id, name) values ('f7000000-0000-4000-8000-0000000000c1', '${ACADEMY}', 'Turma Desempenho');

-- ${LEADS} leads nos últimos 2 anos: 15% novos, 20% contatados, 5% com aula (1 em 10 hoje),
-- 25% convertidos (sem contato), 30% perdidos e 5% anonimizados. Origem: metade do site.
-- Os convertidos apontam para um aluno sintético só (o FK exige um aluno da academia).
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values ('f7000000-0000-4000-8000-0000000000a1', '${ACADEMY}', 'Aluno Desempenho', '1990-01-01', 'active', 1, 'v1');
insert into public.leads (academy_id, full_name, phone, email, for_minor, participant_first_name, participant_age, source, stage,
                          trial_on, trial_class_id, lost_reason, consent_text_version, consent_at, converted_student_id,
                          anonymized_at, created_at, last_activity_at)
select '${ACADEMY}',
       case when s.stage in ('converted') or s.anon then null else 'Interessado Desempenho ' || g end,
       case when s.stage in ('converted') or s.anon then null else '2096' || lpad(g::text, 7, '0') end,
       case when s.stage in ('converted') or s.anon or g % 3 <> 0 then null else 'perf.lead.' || g || '@beltflow.test' end,
       g % 4 = 0,
       case when g % 4 = 0 and s.stage <> 'converted' and not s.anon then 'Crianca' end,
       case when g % 4 = 0 then 4 + g % 13 else 18 + g % 50 end,
       case when g % 2 = 0 then 'site' else (array['walk_in', 'instagram', 'referral', 'phone', 'other'])[1 + g % 5] end,
       s.stage,
       case when s.stage = 'trial_scheduled' then (now() at time zone 'America/Sao_Paulo')::date + (g % 10) end,
       case when s.stage = 'trial_scheduled' then 'f7000000-0000-4000-8000-0000000000c1'::uuid end,
       case when s.stage = 'lost' then (array['price', 'schedule', 'distance', 'no_response', 'other'])[1 + g % 5] end,
       case when g % 2 = 0 then '2026-12-site-provisorio' end,
       case when g % 2 = 0 then now() - (g || ' hours')::interval end,
       case when s.stage = 'converted' then 'f7000000-0000-4000-8000-0000000000a1'::uuid end,
       case when s.anon then now() end,
       now() - (g::double precision / ${LEADS}) * interval '730 days',
       now() - (g::double precision / ${LEADS}) * interval '700 days'
from generate_series(1, ${LEADS}) g
cross join lateral (select
  case when g % 100 < 15 then 'new' when g % 100 < 35 then 'contacted' when g % 100 < 40 then 'trial_scheduled'
       when g % 100 < 65 then 'converted' else 'lost' end as stage,
  g % 100 >= 95 as anon) s;
-- Quarentena: 500 pedidos de hoje.
insert into public.leads (academy_id, full_name, email, for_minor, participant_age, source, stage, consent_text_version, consent_at, suspected_spam)
select '${ACADEMY}', 'Suspeito ' || g, 'perf.spam.' || g || '@beltflow.test', false, 30, 'site', 'new', '2026-12-site-provisorio', now(), true
from generate_series(1, 500) g;
-- Histórico: 2 eventos por lead em média.
insert into public.lead_events (academy_id, lead_id, kind, channel, outcome, note, actor_id, created_at)
select l.academy_id, l.id, 'contact_attempt', 'whatsapp', 'Resultado sintético', 'Nota sintética de desempenho', '${OWNER}', l.created_at + interval '1 hour'
from public.leads l cross join generate_series(1, 2)
where l.academy_id = '${ACADEMY}' and not l.suspected_spam;
analyze public.leads;
analyze public.lead_events;
select 'LINHAS ' || count(*) from public.leads where academy_id = '${ACADEMY}';

select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true) \g /dev/null
set local role authenticated;
do $$
declare
  v_t0 timestamptz;
  v_ms numeric[];
  v_n int;
  v_x int;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_case record;
  v_stage text;
  v_lead uuid;
begin
  -- O lead do detalhe: um com histórico (a tela abre pelo id da URL).
  select l.id into v_lead from public.leads l
  where l.academy_id = '${ACADEMY}' and not l.suspected_spam order by l.created_at limit 1;
  for v_case in
    select * from (values
      (1, 'abrir a lista (página 1, total, etapas, hoje)'),
      (2, 'filtro "Novo" (página 1 e total)'),
      (3, 'página funda (offset 3000)'),
      (4, 'quarentena (500)'),
      (5, 'Visão geral (novos, mais antigo, quarentena)'),
      (6, 'detalhe do lead e linha do tempo')) c (n, label)
  loop
    v_ms := '{}';
    for r in 1..7 loop
      v_t0 := clock_timestamp();
      case v_case.n
        when 1 then
          select count(*) into v_n from (
            select id, full_name, phone, email, for_minor, participant_first_name, participant_age, stage, source, trial_on,
                   trial_class_id, created_at
            from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false
            order by created_at desc, id desc limit 30) p;
          select count(*) into v_x from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false;
          foreach v_stage in array array['new', 'contacted', 'trial_scheduled', 'converted', 'lost'] loop
            select count(*) into v_x from public.leads
            where academy_id = '${ACADEMY}' and suspected_spam = false and stage = v_stage;
          end loop;
          select count(*) into v_x from (
            select id from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false
              and stage = 'trial_scheduled' and trial_on = v_today
            order by created_at, id limit 100) t;
        when 2 then
          select count(*) into v_n from (
            select id, full_name, stage, created_at from public.leads
            where academy_id = '${ACADEMY}' and suspected_spam = false and stage = 'new'
            order by created_at desc, id desc limit 30) p;
          select count(*) into v_x from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false and stage = 'new';
        when 3 then
          select count(*) into v_n from (
            select id, full_name, stage, created_at from public.leads
            where academy_id = '${ACADEMY}' and suspected_spam = false
            order by created_at desc, id desc offset 3000 limit 30) p;
        when 4 then
          select count(*) into v_n from (
            select id, full_name, created_at from public.leads
            where academy_id = '${ACADEMY}' and suspected_spam = true
            order by created_at desc, id desc limit 500) p;
        when 5 then
          select count(*) into v_n from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false and stage = 'new';
          select count(*) into v_x from (
            select created_at from public.leads where academy_id = '${ACADEMY}' and suspected_spam = false and stage = 'new'
            order by created_at, id limit 1) o;
          select count(*) into v_x from public.leads where academy_id = '${ACADEMY}' and suspected_spam = true;
        else
          select count(*) into v_n from public.leads where academy_id = '${ACADEMY}' and id = v_lead;
          select count(*) into v_x from (
            select e.id from public.lead_events e
            where e.academy_id = '${ACADEMY}' and e.lead_id = v_lead
            order by e.created_at desc, e.id desc limit 100) t;
      end case;
      v_ms := v_ms || round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
    end loop;
    raise notice 'CENARIO|%|%|%|%', v_case.label, v_n,
      (select percentile_disc(0.5) within group (order by x) from unnest(v_ms) x),
      (select max(x) from unnest(v_ms) x);
  end loop;
end $$;
rollback;
`;

const run = spawnSync(
  "docker",
  ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-X", "-q", "-t", "-A"],
  { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (run.error) throw run.error;
const out = `${run.stdout}\n${run.stderr}`;
if (/ERROR:/.test(out)) {
  console.error(out);
  process.exit(1);
}
console.log(out.split(/\r?\n/).find((line) => line.startsWith("LINHAS")) ?? "");
let worst = 0;
for (const line of out.split(/\r?\n/)) {
  const found = /CENARIO\|(.*)\|(\d+)\|([\d.]+)\|([\d.]+)/.exec(line);
  if (!found) continue;
  const [, label, rows, median, max] = found;
  worst = Math.max(worst, Number(median));
  console.log(
    `${label.padEnd(48)} ${rows.padStart(3)} linhas  mediana ${median.padStart(6)} ms  pior ${max.padStart(6)} ms`,
  );
}
console.log(`\nMeta: menos de ${TARGET_MS} ms (mediana). Pior mediana: ${worst} ms.`);
if (worst === 0 || worst >= TARGET_MS) process.exitCode = 1;
