-- =============================================================================
-- BeltFlow — Sprint 08a — correções das revisões (banco e segurança)
-- Fonte: docs/sprints/sprint-08/REVIEWS_08A.md, itens 1 a 25 (frente FIX-BANCO). As decisões
-- marcadas como "do coordenador" estão em docs/DECISIONS.md (seção "Sprint 08a — revisões").
-- Não destrutiva: colunas novas em alert_settings (com padrão nulo), um CHECK ampliado
-- (alert_events.outcome ganha message_sent), uma visão privada, funções
-- recriadas e funções novas. As RPCs de um aviso trocam de assinatura (recebem a academia): as
-- antigas saem (DROP FUNCTION de função, nunca de dado).
--
--  1. Escalada e dispensa (BD-A1): o leve dispensado que vira "possível abandono" volta a aberto
--     (evento reopen); o silenciado que sobe de nível acorda. Turma: a chave ganha o episódio
--     (a data em que abriu: cabe no formato da chave); depois de uma recuperação de verdade, aviso novo. Mensalidade,
--     interessado, certificado e pronto para avaliação: o mesmo fato, a mesma chave (o
--     dispensado continua dispensado; o fechamento desfeito reabre o mesmo aviso).
--  2. Ausência depois de afastamento ou ativação (BD-A2): os dias contam de greatest(última
--     presença, última volta à ativa em student_status_events); a chave leva essa data.
--  3. Turma "recuperada" (BD-A3): só com sessions >= 4 e rate >= limite.
--  5. Notas do interessado apagado ou anonimizado (SEG-M1, BD-M6): delete_lead e
--     anonymize_stale_leads anulam a nota dos eventos dos avisos dele (exceção controlada na
--     guarda de alert_events, como a do actor_id).
--  6. Desempenho (BD-M1, M2): a elegibilidade sai da rodada da página (refresh_graduation_alerts,
--     uma vez por dia, dono ou aprovador; e refresh_alerts_nightly, a rodada da madrugada pelo
--     pg_cron). list_alerts vira uma consulta só com junções (private.alert_list), com p_limit e
--     p_offset, na ordem de urgência e pela data do fato.
--  7. Retenção: o arquivado sai na data do arquivamento. Novas matrículas: a volta de afastamento
--     não conta (decisão do coordenador); a volta de inativo ou cancelado conta.
--  8. Graduação anulada (BD-M4): pronto para avaliação fecha expired/graduation_voided.
--  9. Lista de prova com pesos (num_weight, den_weight) e a data relevante (related_on).
-- 10. Janela de 14 dias (BD-M8): ação com menos de 14 dias fica "em observação" (fora do
--     denominador).
-- 11. Aviso de outra academia (SEG-B1): get_alert, alert_history, act_on_alert, snooze_alert e
--     dismiss_alert recebem p_academy_id (a academia da URL).
-- 12. Matrícula futura (SEG-B2): alert_in_scope exige starts_on <= hoje.
-- 13. p_force no máximo uma vez por minuto (SEG-B3).
-- 14. Caracteres (SEG-B4): private.alert_text_unsafe, a MESMA lista do app (UNSAFE_CHAR_RANGES).
-- 15. Data na chave com to_char(..., 'YYYY-MM-DD') (BD-B1).
-- 16. Falha da atualização (BD-B2): last_refresh_error_at; 1 minuto sem repetir.
-- 17. Evidências (BD-B3, B4): arquivamento = {"type":"archived"}; a situação aponta o evento
--     certo; not_eligible = {"type":"eligibility_check","id":null} (não finge ser registro).
-- 18. TRUNCATE recusado em alert_events (BD-B5).
-- 19. Corridas (BD-B6, B7, B9): a rodada não regrava last_refreshed_at depois de um
--     save_alert_settings concorrente; close_alert trava e relê a ação; alert_row confere a
--     academia antes do FOR UPDATE.
-- 20. Resultados além da guarda (BD-B10): academy_results.data_purged.
-- 22. list_alerts devolve last_action. 23. Resultado "message_sent" (UX-12).
-- 24. Contagem de "prontos" (UX-16): o aviso guarda os passos (details.steps); a passagem para o
--     adulto conta aqui e tem linha própria no cartão da Graduação (explicado na tela).
-- "revoke execute on all functions in schema public from public, anon" tira o public_site do
-- anônimo: o grant volta logo depois (CLAUDE.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Colunas e restrições
-- -----------------------------------------------------------------------------
alter table public.alert_settings
  add column last_refresh_error_at timestamptz,
  add column graduation_refreshed_on date;
comment on column public.alert_settings.last_refresh_error_at is
  'Última falha da rodada dos avisos (revisão da 08a, BD-B2): por 1 minuto a página não repete a rodada.';
comment on column public.alert_settings.graduation_refreshed_on is
  'Dia da última conferência de "pronto para avaliação" (a elegibilidade da Sprint 04): no máximo uma por dia.';

-- O histórico de alterações ignora as colunas operacionais da rodada.
drop trigger alert_settings_audit_update on public.alert_settings;
create trigger alert_settings_audit_update after update on public.alert_settings
  for each row when ((to_jsonb(old) - array['last_refreshed_at', 'last_refresh_error_at', 'graduation_refreshed_on'])
                     is distinct from (to_jsonb(new) - array['last_refreshed_at', 'last_refresh_error_at', 'graduation_refreshed_on']))
  execute function private.audit_row();

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('alert_settings', 'last_refresh_error_at', 'Última falha da atualização dos avisos', false, false, 'datetime', null),
  ('alert_settings', 'graduation_refreshed_on', 'Última conferência de quem está pronto', false, false, 'date', null);

-- "Mensagem enviada" (o "Sim, mandei" depois de abrir o WhatsApp).
alter table public.alert_events drop constraint alert_events_outcome;
alter table public.alert_events add constraint alert_events_outcome
  check (outcome is null or outcome in ('reached', 'no_answer', 'left_message', 'message_sent'));

-- TRUNCATE recusado no histórico do aviso (como em certificates).
create trigger alert_events_no_truncate before truncate on public.alert_events
  for each statement execute function private.forbid_change();

-- -----------------------------------------------------------------------------
-- 2. Auxiliares
-- -----------------------------------------------------------------------------
-- Caracteres recusados nas notas e nos modelos: os de controle (o tab e o \r inclusive; só a
-- quebra de linha passa), U+2028, U+2029 e os de direção invisível. A MESMA lista do app
-- (UNSAFE_CHAR_RANGES em src/lib/actions/messages.ts; tests/unit/db-mirror.test.ts compara).
create function private.alert_text_unsafe(p_text text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_text is not null
     and p_text ~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u2028-\u2029\u202a-\u202e\u2066-\u2069]';
$$;

-- A ordem de urgência (a Visão geral mostra o primeiro). Espelho: ALERT_URGENCY_ORDER.
create function private.alert_urgency_order()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['absence_long', 'invoice_overdue', 'lead_unattended', 'absence_short', 'certificate_pending',
               'graduation_ready', 'class_low_attendance']::text[];
$$;

-- A data do fato (ordem da lista): vencimento, referência da ausência (última presença ou volta à
-- ativa), dia do pedido do interessado, dia da graduação do certificado; nos outros, o dia em que
-- o aviso abriu. Tudo no fuso da academia.
create function private.alert_fact_on(p_kind text, p_details jsonb, p_opened_at timestamptz, p_tz text)
returns date
language sql stable set search_path = ''
as $$
  select case
    when p_kind in ('absence_short', 'absence_long') then coalesce(p_details ->> 'since', p_details ->> 'last_present_on')::date
    when p_kind = 'invoice_overdue' then (p_details ->> 'due_on')::date
    when p_kind = 'lead_unattended' then ((p_details ->> 'created_at')::timestamptz at time zone p_tz)::date
    when p_kind = 'certificate_pending' then (p_details ->> 'graduated_on')::date
    else (p_opened_at at time zone p_tz)::date
  end;
$$;

-- Os campos calculados na hora: a ausência conta da referência do episódio.
create or replace function private.alert_live_details(p_alert public.alerts, p_today date, p_now timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
  select p_alert.details || case
    when p_alert.kind in ('absence_short', 'absence_long') then
      jsonb_build_object('days', p_today - coalesce(p_alert.details ->> 'since', p_alert.details ->> 'last_present_on')::date)
    when p_alert.kind = 'invoice_overdue' then
      jsonb_build_object('days', p_today - (p_alert.details ->> 'due_on')::date)
    when p_alert.kind = 'lead_unattended' then
      jsonb_build_object('hours', floor(extract(epoch from (p_now - (p_alert.details ->> 'created_at')::timestamptz)) / 3600)::integer)
    when p_alert.kind = 'certificate_pending' then
      jsonb_build_object('days', p_today - (p_alert.details ->> 'graduated_on')::date)
    else '{}'::jsonb
  end;
$$;

-- O professor vê a ausência só de aluno com matrícula JÁ começada e aberta numa turma ativa dele.
create or replace function private.alert_in_scope(p_kind text, p_student_id uuid, p_role public.academy_role,
                                                  p_kinds text[], p_instructor_id uuid, p_today date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_kind = any (p_kinds)
     and (p_role <> 'instructor' or p_kind not in ('absence_short', 'absence_long')
          or (p_instructor_id is not null and exists (
                select 1 from public.class_enrollments e
                join public.classes c on c.id = e.class_id
                where e.student_id = p_student_id and e.starts_on <= p_today and (e.ends_on is null or e.ends_on >= p_today)
                  and c.default_instructor_id = p_instructor_id and c.archived_at is null)));
$$;

-- O aviso pelo id, DENTRO da academia da URL. A academia é conferida antes de qualquer trava: quem
-- não é da equipe não trava (nem espera por) linha de outra academia. Inexistente, de outra
-- academia ou de academia da qual quem chama não é da equipe: alert_not_found.
drop function private.alert_row(uuid, boolean);
create function private.alert_row(p_academy_id uuid, p_alert_id uuid, p_lock boolean)
returns public.alerts
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if p_academy_id is null or not private.is_academy_member(p_academy_id) then raise exception 'alert_not_found'; end if;
  if p_lock then
    select * into v_alert from public.alerts a where a.id = p_alert_id and a.academy_id = p_academy_id for update;
  else
    select * into v_alert from public.alerts a where a.id = p_alert_id and a.academy_id = p_academy_id;
  end if;
  if not found then raise exception 'alert_not_found'; end if;
  return v_alert;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. A lista dos avisos numa consulta só (BD-M2): nome do assunto, contato (adulto → ele; menor →
-- o responsável legal; "não quer mensagens" tira tudo), dias e horas calculados na hora, a data do
-- fato e o último contato. Lida só pelas funções SECURITY DEFINER (list_alerts e get_alert), que
-- aplicam o papel e a academia; ninguém da API lê a visão.
-- -----------------------------------------------------------------------------
drop function private.alert_contact(public.alerts);
drop function private.alert_student_contact(uuid);
drop function private.alert_subject_name(public.alerts);

create view private.alert_list as
select a.id, a.academy_id, a.kind, a.subject_type, a.subject_id, a.student_id,
       a.status as stored_status,
       case when a.status = 'snoozed' and a.snoozed_until <= t.today then 'open' else a.status end as status,
       case when a.status = 'snoozed' and a.snoozed_until > t.today then a.snoozed_until end as snoozed_until,
       a.opened_at, a.closed_at, a.close_reason, a.evidence,
       case a.subject_type when 'lead' then l.full_name when 'class' then c.name else s.full_name end as subject_name,
       private.alert_live_details(a, t.today, now()) as details,
       case
         when a.kind in ('absence_short', 'absence_long', 'invoice_overdue') and s.id is not null then
           case
             when not private.is_minor_on(s.birth_date, t.today) then jsonb_build_object(
               'target', 'student', 'name', s.full_name,
               'phone', case when not s.contact_opt_out then s.phone end,
               'whatsapp_allowed', not s.contact_opt_out and s.phone is not null,
               'blocked_reason', case when s.contact_opt_out then 'opt_out' when s.phone is null then 'no_phone' end)
             when g.id is null then jsonb_build_object(
               'target', 'guardian', 'name', null, 'phone', null, 'whatsapp_allowed', false,
               'blocked_reason', 'no_legal_guardian')
             when s.contact_opt_out or g.contact_opt_out then jsonb_build_object(
               'target', 'guardian', 'name', g.full_name, 'phone', null, 'whatsapp_allowed', false,
               'blocked_reason', 'opt_out')
             else jsonb_build_object(
               'target', 'guardian', 'name', g.full_name, 'phone', g.phone, 'whatsapp_allowed', g.phone is not null,
               'blocked_reason', case when g.phone is null then 'no_phone' end)
           end
         when a.kind = 'lead_unattended' and l.id is not null and l.anonymized_at is null then jsonb_build_object(
           'target', null, 'name', l.full_name, 'phone', l.phone, 'whatsapp_allowed', l.phone is not null,
           'blocked_reason', case when l.phone is null then 'no_phone' end)
       end as contact,
       private.alert_fact_on(a.kind, a.details, a.opened_at, t.tz) as fact_on,
       la.last_action
from public.alerts a
left join public.academy_settings st on st.academy_id = a.academy_id
cross join lateral (
  select coalesce(st.timezone, 'America/Sao_Paulo') as tz,
         (now() at time zone coalesce(st.timezone, 'America/Sao_Paulo'))::date as today
) t
left join public.students s on s.id = a.student_id and s.academy_id = a.academy_id
left join public.leads l on a.subject_type = 'lead' and l.id = a.subject_id and l.academy_id = a.academy_id
left join public.classes c on a.subject_type = 'class' and c.id = a.subject_id and c.academy_id = a.academy_id
left join lateral (
  -- Menor: o responsável LEGAL (o que pode receber primeiro; depois o que tem telefone).
  select g2.id, g2.full_name, g2.phone, g2.contact_opt_out
  from public.student_guardians sg
  join public.guardians g2 on g2.id = sg.guardian_id and g2.academy_id = sg.academy_id
  where a.kind in ('absence_short', 'absence_long', 'invoice_overdue') and sg.student_id = s.id and sg.is_legal_guardian
  order by (g2.phone is not null and not g2.contact_opt_out) desc, (g2.phone is not null) desc, sg.linked_at, g2.id
  limit 1
) g on true
left join lateral (
  select jsonb_build_object('at', e.created_at, 'channel', e.channel, 'outcome', e.outcome,
                            'actor_name', private.audit_actor_name(e.academy_id, e.actor_id)) as last_action
  from public.alert_events e
  where e.alert_id = a.id and e.kind = 'action'
  order by e.created_at desc, e.id desc
  limit 1
) la on true;
comment on view private.alert_list is
  'Avisos com nome, contato, dias, data do fato e último contato (revisão da 08a). Só para list_alerts e get_alert.';
revoke all on private.alert_list from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Fechamento e o núcleo da rodada
-- -----------------------------------------------------------------------------
-- Fecha com a evidência. Trava a linha ANTES de olhar as ações (BD-B7): uma ação gravada por
-- act_on_alert (que também trava) enquanto esta esperava entra na conta (done, não resolved).
create or replace function private.close_alert(p_alert_id uuid, p_reason text, p_evidence jsonb, p_expired boolean, p_now timestamptz)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_acted boolean;
begin
  perform 1 from public.alerts a where a.id = p_alert_id and a.status in ('open', 'snoozed') for update;
  if not found then return false; end if;
  -- Comando novo, foto nova: vê a ação de quem terminou enquanto esta esperava a trava.
  v_acted := exists (select 1 from public.alert_events e where e.alert_id = p_alert_id and e.kind = 'action');
  update public.alerts a set
    status = case when p_expired then 'expired' when v_acted then 'done' else 'resolved' end,
    snoozed_until = null, closed_at = p_now, close_reason = p_reason, evidence = p_evidence
  where a.id = p_alert_id and a.status in ('open', 'snoozed')
  returning a.academy_id into v_academy;
  if not found then return false; end if;
  insert into public.alert_events (academy_id, alert_id, kind, reason, evidence, created_at)
  values (v_academy, p_alert_id, 'auto_close', p_reason, p_evidence, p_now);
  return true;
end;
$$;

-- p_graduation: calcula "pronto para avaliação" (a elegibilidade da Sprint 04, o passo caro).
-- p_light: calcula os outros sinais. A página roda só o leve; refresh_graduation_alerts roda só a
-- elegibilidade (uma vez por dia); a rodada da madrugada e os testes, os dois.
drop function private.refresh_alerts_core(uuid, date, timestamptz, boolean);
create function private.refresh_alerts_core(p_academy_id uuid, p_today date, p_now timestamptz, p_graduation boolean,
                                            p_light boolean default true)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.alert_settings;
  v_tz text := private.academy_timezone(p_academy_id);
  v_changes integer := 0;
  v_n integer;
  v_grad boolean;
  v_alert public.alerts;
  v_reason text;
  v_evidence jsonb;
  v_expired boolean;
  v_id uuid;
  v_text text;
  v_student public.students;
  v_invoice public.invoices;
  v_lead public.leads;
  v_graduation public.graduations;
  v_class public.classes;
  v_sessions integer;
  v_rate integer;
  v_from date;
  v_cond private.alert_condition[] := '{}'::private.alert_condition[];
begin
  insert into public.alert_settings (academy_id) values (p_academy_id) on conflict do nothing;
  select * into v_s from public.alert_settings s where s.academy_id = p_academy_id;
  v_from := p_today - v_s.class_low_weeks * 7 + 1;

  -- 1. Silêncio vencido: volta para a lista.
  update public.alerts a set status = 'open', snoozed_until = null
  where a.academy_id = p_academy_id and a.status = 'snoozed' and a.snoozed_until <= p_today;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 2. As condições de hoje (os tipos desligados também: o aviso aberto de um tipo desligado só
  -- fecha quando a condição acaba). can_open = o tipo está ligado.
  if p_light then
    -- Sem treinar e possível abandono: aluno ATIVO, não arquivado, que já treinou. Os dias contam
    -- da referência do episódio: a última presença ou, se depois dela, a última volta à ativa
    -- (afastamento, inativação; BD-A2). A chave leva essa data (to_char, sem depender do DateStyle).
    v_cond := v_cond || array(
      select row(x.kind, 'absence:' || s.id || ':' || to_char(r.ref_on, 'YYYY-MM-DD'), 'student', s.id, s.id,
           jsonb_strip_nulls(jsonb_build_object('last_present_on', lp.last_on,
                                                'since', case when r.ref_on > lp.last_on then r.ref_on end)),
           x.kind = any (v_s.enabled_kinds))::private.alert_condition
    from (
      select a.student_id, max(cs.session_date) as last_on
      from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.academy_id = p_academy_id and cs.academy_id = p_academy_id and a.status = 'present'
        and cs.status <> 'cancelled' and cs.session_date <= p_today
      group by a.student_id
    ) lp
    join public.students s on s.id = lp.student_id
    cross join lateral (
      select greatest(lp.last_on, (
        select max((e.changed_at at time zone v_tz)::date) from public.student_status_events e
        where e.student_id = s.id and e.to_status = 'active' and e.from_status is distinct from 'active'
          and (e.changed_at at time zone v_tz)::date <= p_today)) as ref_on
    ) r
    cross join lateral (
      select case when p_today - r.ref_on >= v_s.absence_long_days and 'absence_long' = any (v_s.enabled_kinds)
                  then 'absence_long' else 'absence_short' end as kind
    ) x
    where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
      and p_today - r.ref_on >= v_s.absence_short_days);

    -- Mensalidade vencida: fatura aberta (ou parcial) vencida há N dias.
    v_cond := v_cond || array(
      select row('invoice_overdue', 'invoice_overdue:' || i.id, 'invoice', i.id, i.student_id,
           jsonb_build_object('competence', i.competence, 'due_on', i.due_on, 'amount_cents', i.amount_cents - i.paid_cents),
           'invoice_overdue' = any (v_s.enabled_kinds))::private.alert_condition
    from public.invoices i
    where i.academy_id = p_academy_id and i.status in ('open', 'partial')
      and i.due_on <= p_today - v_s.invoice_overdue_days);

    -- Interessado sem atendimento: lead "novo" há N horas (fora da quarentena e não anonimizado).
    v_cond := v_cond || array(
      select row('lead_unattended', 'lead_unattended:' || l.id, 'lead', l.id, null,
           jsonb_build_object('source', l.source, 'created_at', l.created_at),
           'lead_unattended' = any (v_s.enabled_kinds))::private.alert_condition
    from public.leads l
    where l.academy_id = p_academy_id and l.stage = 'new' and not l.suspected_spam and l.anonymized_at is null
      and l.created_at <= p_now - make_interval(hours => v_s.lead_unattended_hours));

    -- Certificado pendente: graduação certificável (a regra da 06a), sem certificado ativo, há N
    -- dias. Só as dos últimos 90 dias abrem aviso.
    v_cond := v_cond || array(
      select row('certificate_pending', 'certificate_pending:' || g.id, 'graduation', g.id, g.student_id,
           jsonb_build_object('graduated_on', g.graduated_on, 'belt', l.belt, 'degree', g.degree),
           'certificate_pending' = any (v_s.enabled_kinds))::private.alert_condition
    from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
      and g.graduated_on <= p_today - v_s.certificate_pending_days and g.graduated_on > p_today - 90
      and not exists (select 1 from public.certificates c where c.graduation_id = g.id and c.revoked_at is null)
      and private.graduation_certifiable(g.id));

    -- Turma com baixa frequência: abaixo do limite nas últimas N semanas, com pelo menos 4 aulas não
    -- canceladas. A chave leva o episódio (BD-A1): o aviso em curso (aberto, silenciado ou
    -- dispensado sem recuperação de verdade) continua com a dele; senão, um novo, com a data de hoje.
    v_cond := v_cond || array(
      select row('class_low_attendance',
           coalesce(cur.dedupe_key, 'class_low_attendance:' || c.id || ':' || to_char(p_today, 'YYYY-MM-DD')),
           'class', c.id, null,
           jsonb_build_object('rate', st.rate, 'sessions', st.sessions, 'window_start', v_from, 'window_end', p_today),
           'class_low_attendance' = any (v_s.enabled_kinds))::private.alert_condition
    from public.classes c
    cross join lateral (
      select count(distinct cs.id)::integer as sessions,
             private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                     (count(a.student_id) filter (where a.status = 'absent'))::integer) as rate
      from public.class_sessions cs
      left join public.attendance a on a.session_id = cs.id
      where cs.class_id = c.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today
    ) st
    left join lateral (
      select a.dedupe_key from public.alerts a
      where a.academy_id = p_academy_id and a.kind = 'class_low_attendance' and a.subject_id = c.id
        and (a.status in ('open', 'snoozed') or (a.status = 'dismissed' and not (a.details ? 'episode_ended_on')))
      order by a.opened_at desc, a.id desc
      limit 1
    ) cur on true
    where c.academy_id = p_academy_id and c.archived_at is null and st.sessions >= 4 and st.rate < v_s.class_low_rate);

    -- O episódio da turma dispensada acaba com a recuperação de verdade (ou com a turma arquivada):
    -- a próxima queda abre aviso novo. Não muda a situação (continua dispensado).
    update public.alerts a set details = a.details || jsonb_build_object('episode_ended_on', p_today)
    from public.classes c
    cross join lateral (
      select count(distinct cs.id)::integer as sessions,
             private.attendance_rate((count(x.student_id) filter (where x.status = 'present'))::integer,
                                     (count(x.student_id) filter (where x.status = 'absent'))::integer) as rate
      from public.class_sessions cs
      left join public.attendance x on x.session_id = cs.id
      where cs.class_id = c.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today
    ) st
    where a.academy_id = p_academy_id and a.kind = 'class_low_attendance' and a.status = 'dismissed'
      and not (a.details ? 'episode_ended_on') and c.id = a.subject_id and c.academy_id = p_academy_id
      and (c.archived_at is not null or (st.sessions >= 4 and st.rate >= v_s.class_low_rate));
  end if;

  -- Pronto para avaliação: o cálculo da Sprint 04 (situation 'ready'). Um aviso por aluno e passo
  -- atual (a graduação do student_ranks); details.steps guarda os passos prontos (a passagem para o
  -- adulto inclusive). Só com p_graduation e com o tipo ligado ou com aviso aberto dele. Sem
  -- p_graduation, o aviso aberto só fecha se o passo atual mudou (graduou ou a graduação foi anulada).
  v_grad := p_graduation and ('graduation_ready' = any (v_s.enabled_kinds) or exists (
    select 1 from public.alerts a where a.academy_id = p_academy_id and a.kind = 'graduation_ready'
      and a.status in ('open', 'snoozed')));
  if v_grad then
    v_cond := v_cond || array(
      select row('graduation_ready', 'graduation_ready:' || e.student_id || ':' || r.graduation_id, 'student',
             e.student_id, e.student_id,
             jsonb_build_object('rank_graduation_id', r.graduation_id,
               'steps', jsonb_agg(jsonb_build_object('step_kind', e.step_kind, 'belt', e.target_belt, 'degree', e.target_degree)
                                  order by e.step_kind, e.target_degree)),
             'graduation_ready' = any (v_s.enabled_kinds))::private.alert_condition
      from private.graduation_eligibility_rows(p_academy_id, null, p_today) e
      join public.student_ranks r on r.student_id = e.student_id
      where e.situation = 'ready'
      group by e.student_id, r.graduation_id);
  end if;

  -- 3. Abre o que falta (um por chave; corrida com outra sessão: o índice único decide).
  with opened as (
    insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details, opened_at)
    select p_academy_id, c.kind, c.subject_type, c.subject_id, c.student_id, c.dedupe_key, c.details, p_now
    from unnest(v_cond) c
    where c.can_open
    on conflict (academy_id, dedupe_key) do nothing
    returning id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, o.id, 'opened', p_now from opened o;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 4. Reabre o fechado sozinho cuja condição voltou com a MESMA chave (o mesmo fato: pagamento
  -- estornado, certificado cancelado, graduação anulada). O dispensado não volta por aqui.
  with reopened as (
    update public.alerts a set status = 'open', closed_at = null, close_reason = null, evidence = null,
                               kind = c.kind, details = a.details || c.details
    from unnest(v_cond) c
    where a.academy_id = p_academy_id and a.dedupe_key = c.dedupe_key and c.can_open
      and a.status in ('done', 'resolved', 'expired')
    returning a.id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, r.id, 'reopen', p_now from reopened r;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 5. Atualiza os abertos: o leve vira "possível abandono" no MESMO aviso (o histórico fica) e os
  -- detalhes acompanham. Na escalada (BD-A1), o silenciado acorda e o dispensado volta a aberto
  -- (com o evento reopen): é um fato mais grave que o dispensado.
  with esc as (
    select a2.id, a2.status as old_status,
           (a2.kind = 'absence_short' and c.kind = 'absence_long') as escalated,
           case when a2.kind = 'absence_short' and c.kind = 'absence_long' then 'absence_long' else a2.kind end as new_kind,
           a2.details || c.details
             || case when a2.kind = 'absence_short' and c.kind = 'absence_long'
                     then jsonb_build_object('escalated_on', p_today) else '{}'::jsonb end as new_details
    from public.alerts a2
    join unnest(v_cond) c on c.dedupe_key = a2.dedupe_key
    where a2.academy_id = p_academy_id
      and (a2.status in ('open', 'snoozed')
           or (a2.status = 'dismissed' and a2.kind = 'absence_short' and c.kind = 'absence_long' and c.can_open))
  ), changed as (
    update public.alerts a set
      kind = v.new_kind, details = v.new_details,
      status = case when v.escalated then 'open' else a.status end,
      snoozed_until = case when v.escalated then null else a.snoozed_until end,
      closed_at = case when v.escalated then null else a.closed_at end,
      close_reason = case when v.escalated then null else a.close_reason end
    from esc v
    where a.id = v.id and (a.kind, a.details) is distinct from (v.new_kind, v.new_details)
    returning a.id, v.old_status, v.escalated
  ), events as (
    insert into public.alert_events (academy_id, alert_id, kind, created_at)
    select p_academy_id, ch.id, 'reopen', p_now from changed ch where ch.escalated and ch.old_status = 'dismissed'
    returning 1
  )
  select count(*)::integer into v_n from changed;
  v_changes := v_changes + v_n;

  -- 6. Fecha, com a evidência, o que saiu da condição. Sem motivo (o prazo mudou, a graduação
  -- passou dos 90 dias, a turma com poucas aulas...), o aviso continua aberto.
  for v_alert in
    select a.* from public.alerts a
    left join unnest(v_cond) c on c.dedupe_key = a.dedupe_key
    where a.academy_id = p_academy_id and a.status in ('open', 'snoozed') and c.dedupe_key is null
      and (p_light or a.kind = 'graduation_ready')
      and (a.kind <> 'graduation_ready' or v_grad or not exists (
             select 1 from public.student_ranks r
             where r.student_id = a.student_id and r.graduation_id::text = a.details ->> 'rank_graduation_id'))
    order by a.opened_at, a.id
  loop
    v_reason := null;
    v_evidence := null;
    v_expired := false;

    if v_alert.kind in ('absence_short', 'absence_long') then
      -- Treinou de novo: a primeira presença depois da última do episódio.
      select a.id into v_id
      from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.student_id = v_alert.student_id and a.status = 'present' and cs.status <> 'cancelled'
        and cs.session_date > (v_alert.details ->> 'last_present_on')::date and cs.session_date <= p_today
      order by cs.session_date, cs.starts_at, a.id
      limit 1;
      if found then
        v_reason := 'attendance';
        v_evidence := jsonb_build_object('type', 'attendance', 'id', v_id);
      else
        select * into v_student from public.students s where s.id = v_alert.student_id;
        if v_student.archived_at is not null then
          -- Arquivado (BD-B3): a evidência é o arquivamento, não um evento de situação qualquer.
          v_reason := 'student_status';
          v_evidence := jsonb_build_object('type', 'archived', 'id', v_student.id, 'archived_at', v_student.archived_at);
        elsif v_student.status <> 'active' then
          v_reason := 'student_status';
          -- A mudança que levou à situação atual.
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id and e.to_status = v_student.status
          order by e.changed_at desc, e.id desc limit 1;
          v_evidence := case when v_text is null
            then jsonb_build_object('type', 'student', 'id', v_student.id, 'status', v_student.status)
            else jsonb_build_object('type', 'student_status', 'id', v_text, 'status', v_student.status) end;
        else
          -- Voltou à ativa depois do começo do episódio (afastou ou inativou e voltou): o episódio
          -- acabou; o novo conta da volta (BD-A2).
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id and e.to_status = 'active' and e.from_status is distinct from 'active'
            and (e.changed_at at time zone v_tz)::date
                > coalesce(v_alert.details ->> 'since', v_alert.details ->> 'last_present_on')::date
            and (e.changed_at at time zone v_tz)::date <= p_today
          order by e.changed_at desc, e.id desc limit 1;
          if v_text is not null then
            v_reason := 'student_status';
            v_evidence := jsonb_build_object('type', 'student_status', 'id', v_text, 'status', 'active');
          elsif not exists (
            select 1 from public.attendance a
            join public.class_sessions cs on cs.id = a.session_id
            where a.student_id = v_alert.student_id and a.status = 'present' and cs.status <> 'cancelled'
              and cs.session_date = (v_alert.details ->> 'last_present_on')::date
          ) then
            -- A presença que abriu o episódio foi corrigida (desmarcada ou a aula cancelada).
            v_reason := 'attendance_corrected';
            v_expired := true;
            v_evidence := jsonb_build_object('type', 'student', 'id', v_alert.student_id);
          end if;
        end if;
      end if;

    elsif v_alert.kind = 'invoice_overdue' then
      select * into v_invoice from public.invoices i where i.id = v_alert.subject_id;
      if v_invoice.status = 'paid' then
        v_reason := 'payment';
        select p.id into v_id from public.payments p
        where p.invoice_id = v_invoice.id and p.reversed_at is null
        order by p.paid_on desc, p.recorded_at desc, p.id desc limit 1;
        v_evidence := jsonb_build_object('type', 'payment', 'id', v_id);
      elsif v_invoice.status = 'cancelled' then
        v_reason := 'invoice_cancelled';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'invoice', 'id', v_invoice.id);
      end if;

    elsif v_alert.kind = 'lead_unattended' then
      select * into v_lead from public.leads l where l.id = v_alert.subject_id;
      if not found or v_lead.anonymized_at is not null or v_lead.suspected_spam then
        v_reason := 'lead_removed';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'lead', 'id', v_alert.subject_id);
      elsif v_lead.stage <> 'new' then
        v_reason := 'lead_stage';
        -- A mudança de etapa que tirou o lead de "novo" (ou, sem ela, o evento mais recente).
        select e.id into v_id from public.lead_events e
        where e.lead_id = v_lead.id
        order by (e.from_stage = 'new') desc nulls last, e.created_at desc, e.id desc limit 1;
        v_evidence := case when v_id is null then jsonb_build_object('type', 'lead', 'id', v_lead.id, 'stage', v_lead.stage)
                           else jsonb_build_object('type', 'lead_event', 'id', v_id, 'stage', v_lead.stage) end;
      end if;

    elsif v_alert.kind = 'graduation_ready' then
      -- A graduação do passo do aviso foi anulada (BD-M4): o passo deixou de existir, não "graduou".
      select * into v_graduation from public.graduations g
      where g.id::text = v_alert.details ->> 'rank_graduation_id';
      select r.graduation_id into v_id from public.student_ranks r where r.student_id = v_alert.student_id;
      if v_graduation.voided_at is not null then
        v_reason := 'graduation_voided';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id, 'voided', true);
      elsif v_id is not null and v_id::text is distinct from (v_alert.details ->> 'rank_graduation_id') then
        v_reason := 'graduated';
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_id);
      else
        -- A conferência do dia (não há registro: o id é nulo, BD-B4).
        v_reason := 'not_eligible';
        v_evidence := jsonb_build_object('type', 'eligibility_check', 'id', null, 'on', p_today);
      end if;

    elsif v_alert.kind = 'certificate_pending' then
      select c.id into v_id from public.certificates c
      where c.graduation_id = v_alert.subject_id and c.revoked_at is null
      order by c.issued_at desc limit 1;
      if v_id is not null then
        v_reason := 'certificate_issued';
        v_evidence := jsonb_build_object('type', 'certificate', 'id', v_id);
      else
        select * into v_graduation from public.graduations g where g.id = v_alert.subject_id;
        if v_graduation.voided_at is not null then
          v_reason := 'graduation_voided';
          v_expired := true;
          v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id);
        elsif not private.graduation_certifiable(v_graduation.id) then
          v_reason := 'not_certifiable';
          v_expired := true;
          v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id);
        end if;
      end if;

    else -- class_low_attendance
      select * into v_class from public.classes c where c.id = v_alert.subject_id;
      if v_class.archived_at is not null then
        v_reason := 'class_archived';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'class', 'id', v_class.id);
      else
        select count(distinct cs.id)::integer,
               private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                       (count(a.student_id) filter (where a.status = 'absent'))::integer)
          into v_sessions, v_rate
        from public.class_sessions cs
        left join public.attendance a on a.session_id = cs.id
        where cs.class_id = v_class.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today;
        -- Recuperada de verdade (BD-A3): aulas suficientes E frequência no limite. Com poucas aulas
        -- ou sem chamada, o aviso continua aberto.
        if v_sessions >= 4 and v_rate >= v_s.class_low_rate then
          v_reason := 'class_recovered';
          v_evidence := jsonb_build_object('type', 'class_rate', 'id', v_class.id, 'rate', v_rate, 'sessions', v_sessions,
                                           'window_start', v_from, 'window_end', p_today);
        end if;
      end if;
    end if;

    if v_reason is not null and private.close_alert(v_alert.id, v_reason, v_evidence, v_expired, p_now) then
      v_changes := v_changes + 1;
    end if;
  end loop;

  return v_changes;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. As rodadas
-- -----------------------------------------------------------------------------
-- A rodada da página (leve: sem a elegibilidade). Qualquer membro ativo. Sai (0) sem rodar se:
-- a última tem menos de 10 minutos (sem p_force); a última tem menos de 1 minuto (com p_force, só
-- o dono; SEG-B3); a última FALHOU há menos de 1 minuto (BD-B2). Trava consultiva por academia: a
-- segunda sessão espera, vê que a primeira terminou e sai. Uma falha no núcleo é registrada
-- (last_refresh_error_at) e devolve 0. Não regrava last_refreshed_at se as configurações mudaram
-- enquanto rodava (BD-B6: o save zera a trava e o prazo novo vale na próxima abertura).
create or replace function public.refresh_academy_alerts(p_academy_id uuid, p_force boolean default false)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_force boolean := coalesce(p_force, false);
  v_set public.alert_settings;
  v_changes integer;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if v_force and v_role <> 'owner' then raise exception 'forbidden'; end if;

  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  if (not v_force and v_set.last_refreshed_at > now() - interval '10 minutes')
     or (v_force and v_set.last_refreshed_at > now() - interval '1 minute')
     or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('alerts:' || p_academy_id::text, 0));
  -- Outra sessão pode ter terminado enquanto esta esperava: esta vê a primeira e sai.
  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  if (not v_force and v_set.last_refreshed_at > now() - interval '10 minutes')
     or (v_force and v_set.last_refreshed_at > now() - interval '1 minute')
     or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;

  begin
    v_changes := private.refresh_alerts_core(p_academy_id, private.today_in(p_academy_id), now(), false);
  exception when others then
    update public.alert_settings s set last_refresh_error_at = clock_timestamp() where s.academy_id = p_academy_id;
    return 0;
  end;
  update public.alert_settings s set last_refreshed_at = now(), last_refresh_error_at = null
  where s.academy_id = p_academy_id and s.updated_at is not distinct from v_set.updated_at;
  return v_changes;
end;
$$;

-- "Pronto para avaliação" pela página Ações: o dono ou um professor aprovador (quem vê o tipo,
-- private.alert_kinds_for), no máximo uma vez por dia (graduation_refreshed_on); para os outros
-- papéis, 0. Em produção a rodada da madrugada já fez a do dia e esta sai sem rodar.
create function public.refresh_graduation_alerts(p_academy_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_viewer record;
  v_set public.alert_settings;
  v_today date;
  v_changes integer;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  if not coalesce('graduation_ready' = any (v_viewer.kinds), false) then return 0; end if;
  v_today := private.today_in(p_academy_id);

  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  if v_set.graduation_refreshed_on >= v_today or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('alerts:' || p_academy_id::text, 0));
  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  if v_set.graduation_refreshed_on >= v_today or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;

  begin
    v_changes := private.refresh_alerts_core(p_academy_id, v_today, now(), true, false);
  exception when others then
    update public.alert_settings s set last_refresh_error_at = clock_timestamp() where s.academy_id = p_academy_id;
    return 0;
  end;
  update public.alert_settings s set graduation_refreshed_on = v_today
  where s.academy_id = p_academy_id and s.updated_at is not distinct from v_set.updated_at;
  return v_changes;
end;
$$;

-- A rodada da madrugada (pg_cron em produção, D-S8-1): todas as academias ativas, completa (com a
-- elegibilidade). Uma academia que falha não derruba as outras (fica em last_refresh_error_at).
-- Só a chave de serviço e o postgres. Devolve quantas academias rodaram.
create function public.refresh_alerts_nightly()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_today date;
  v_done integer := 0;
begin
  for v_academy in select a.id from public.academies a where a.status = 'active' order by a.id loop
    v_today := private.today_in(v_academy);
    perform pg_advisory_lock(hashtextextended('alerts:' || v_academy::text, 0));
    begin
      perform private.refresh_alerts_core(v_academy, v_today, now(), true);
      update public.alert_settings s
      set last_refreshed_at = now(), graduation_refreshed_on = v_today, last_refresh_error_at = null
      where s.academy_id = v_academy;
      v_done := v_done + 1;
    exception when others then
      update public.alert_settings s set last_refresh_error_at = clock_timestamp() where s.academy_id = v_academy;
    end;
    perform pg_advisory_unlock(hashtextextended('alerts:' || v_academy::text, 0));
  end loop;
  return v_done;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Leitura
-- -----------------------------------------------------------------------------
-- Avisos abertos (e, se pedido, os silenciados) que o papel vê, na ordem de urgência e, no tipo, a
-- data do fato mais antiga primeiro. p_limit (1 a 500; nulo = todos) e p_offset para páginas; a
-- Visão geral pede 1. p_subject_id: o assunto ou o aluno do aviso.
drop function public.list_alerts(uuid, text, uuid, boolean);
create function public.list_alerts(p_academy_id uuid, p_kind text default null, p_subject_id uuid default null,
                                   p_include_snoozed boolean default false, p_limit integer default null,
                                   p_offset integer default 0)
returns table (
  id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text,
  opened_at timestamptz, snoozed_until date, details jsonb, contact jsonb, fact_on date, last_action jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_viewer record;
  v_today date;
  v_tz text;
  v_order text[] := private.alert_urgency_order();
  v_limit integer := case when p_limit is null then null else least(greatest(p_limit, 1), 500) end;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  v_tz := private.academy_timezone(p_academy_id);
  v_today := private.today_in(p_academy_id);
  return query
  select v.id, v.kind, v.status, v.subject_type, v.subject_id, v.student_id, v.subject_name, v.opened_at,
         v.snoozed_until, v.details, v.contact, v.fact_on, v.last_action
  from (
    select a.id,
           row_number() over (order by array_position(v_order, a.kind),
                                       private.alert_fact_on(a.kind, a.details, a.opened_at, v_tz), a.opened_at, a.id) as rn
    from public.alerts a
    where a.academy_id = p_academy_id
      and (a.status = 'open' or (a.status = 'snoozed' and (coalesce(p_include_snoozed, false) or a.snoozed_until <= v_today)))
      and (p_kind is null or a.kind = p_kind)
      and (p_subject_id is null or a.subject_id = p_subject_id or a.student_id = p_subject_id)
      and private.alert_in_scope(a.kind, a.student_id, v_viewer.role, v_viewer.kinds, v_viewer.instructor_id, v_today)
    order by rn
    limit v_limit offset v_offset
  ) p
  join private.alert_list v on v.id = p.id
  order by p.rn;
end;
$$;

-- Um aviso, aberto ou fechado (cabeçalho do histórico), da academia da URL.
drop function public.get_alert(uuid);
create function public.get_alert(p_academy_id uuid, p_alert_id uuid)
returns table (
  id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text,
  opened_at timestamptz, snoozed_until date, details jsonb, contact jsonb, closed_at timestamptz,
  close_reason text, evidence jsonb, fact_on date, last_action jsonb
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_alert public.alerts;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, false);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  return query select v.id, v.kind, v.status, v.subject_type, v.subject_id, v.student_id, v.subject_name, v.opened_at,
    v.snoozed_until, v.details, case when v.stored_status in ('open', 'snoozed') then v.contact end,
    v.closed_at, v.close_reason, v.evidence, v.fact_on, v.last_action
  from private.alert_list v where v.id = v_alert.id;
end;
$$;

-- Histórico do aviso da academia da URL. Quem não vê o aviso recebe alert_not_found.
drop function public.alert_history(uuid);
create function public.alert_history(p_academy_id uuid, p_alert_id uuid)
returns table (
  id uuid, kind text, channel text, outcome text, reason text, note text, snoozed_until date, actor_name text,
  created_at timestamptz, evidence jsonb
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_alert public.alerts;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, false);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  return query
  select e.id, e.kind, e.channel, e.outcome, e.reason, e.note, e.snoozed_until,
         case when e.actor_id is not null then private.audit_actor_name(e.academy_id, e.actor_id) end,
         e.created_at, e.evidence
  from public.alert_events e
  where e.alert_id = v_alert.id
  order by e.created_at, (e.kind <> 'opened'), e.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Escrita num aviso (com a academia da URL)
-- -----------------------------------------------------------------------------
drop function public.act_on_alert(uuid, text, text, text);
create function public.act_on_alert(p_academy_id uuid, p_alert_id uuid, p_channel text, p_outcome text,
                                    p_note text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_note text := nullif(btrim(p_note), '');
  v_id uuid;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, true);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;
  if p_channel is null or p_channel not in ('whatsapp', 'phone', 'in_person', 'other')
     or p_outcome is null or p_outcome not in ('reached', 'no_answer', 'left_message', 'message_sent')
     or char_length(v_note) > 300 or private.alert_text_unsafe(v_note) then
    raise exception 'alert_invalid_action';
  end if;

  if v_alert.status = 'snoozed' then
    update public.alerts a set status = 'open', snoozed_until = null where a.id = v_alert.id;
  end if;
  insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, note, actor_id)
  values (v_alert.academy_id, v_alert.id, 'action', p_channel, p_outcome, v_note, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

drop function public.snooze_alert(uuid, date);
create function public.snooze_alert(p_academy_id uuid, p_alert_id uuid, p_until date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_today date;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, true);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;
  v_today := private.today_in(v_alert.academy_id);
  if p_until is null or not isfinite(p_until) or p_until <= v_today or p_until > v_today + 30 then
    raise exception 'alert_invalid_snooze';
  end if;
  update public.alerts a set status = 'snoozed', snoozed_until = p_until where a.id = v_alert.id;
  insert into public.alert_events (academy_id, alert_id, kind, snoozed_until, actor_id)
  values (v_alert.academy_id, v_alert.id, 'snooze', p_until, (select auth.uid()));
end;
$$;

drop function public.dismiss_alert(uuid, text, text);
create function public.dismiss_alert(p_academy_id uuid, p_alert_id uuid, p_reason text, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_note text := nullif(btrim(p_note), '');
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, true);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;
  if p_reason is null or p_reason not in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
     or (p_reason = 'other' and v_note is null)
     or char_length(v_note) > 300 or private.alert_text_unsafe(v_note) then
    raise exception 'alert_invalid_reason';
  end if;
  update public.alerts a set status = 'dismissed', snoozed_until = null, closed_at = now(), close_reason = p_reason
  where a.id = v_alert.id;
  insert into public.alert_events (academy_id, alert_id, kind, reason, note, actor_id)
  values (v_alert.academy_id, v_alert.id, 'dismiss', p_reason, v_note, (select auth.uid()));
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Configuração e modelos (mesmas regras; a configuração nova também refaz a conferência de
-- "pronto para avaliação"; o modelo usa a lista de caracteres única)
-- -----------------------------------------------------------------------------
create or replace function public.save_alert_settings(p_academy_id uuid, p_settings jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cur public.alert_settings;
  v_key text;
  v_int integer;
  v_kinds text[];
  v_pilot date;
  v_ints jsonb := jsonb_build_object(
    'absence_short_days', jsonb_build_array(1, 90), 'absence_long_days', jsonb_build_array(1, 90),
    'invoice_overdue_days', jsonb_build_array(1, 90), 'certificate_pending_days', jsonb_build_array(1, 90),
    'lead_unattended_hours', jsonb_build_array(1, 168), 'class_low_rate', jsonb_build_array(10, 90),
    'class_low_weeks', jsonb_build_array(2, 12));
  v_new jsonb := '{}'::jsonb;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then raise exception 'alert_settings_invalid'; end if;
  insert into public.alert_settings (academy_id) values (p_academy_id) on conflict do nothing;
  select * into v_cur from public.alert_settings s where s.academy_id = p_academy_id for update;

  for v_key in select jsonb_object_keys(p_settings) loop
    if v_ints ? v_key then
      if jsonb_typeof(p_settings -> v_key) <> 'number' or (p_settings ->> v_key) !~ '^[0-9]{1,3}$' then
        raise exception 'alert_settings_invalid';
      end if;
      v_int := (p_settings ->> v_key)::integer;
      if v_int not between (v_ints -> v_key ->> 0)::integer and (v_ints -> v_key ->> 1)::integer then
        raise exception 'alert_settings_invalid';
      end if;
      v_new := v_new || jsonb_build_object(v_key, v_int);
    elsif v_key = 'enabled_kinds' then
      if jsonb_typeof(p_settings -> v_key) <> 'array'
         or exists (select 1 from jsonb_array_elements(p_settings -> v_key) x where jsonb_typeof(x) <> 'string') then
        raise exception 'alert_settings_invalid';
      end if;
      select coalesce(array_agg(x order by x), '{}'::text[]) into v_kinds
      from jsonb_array_elements_text(p_settings -> v_key) x;
      if not v_kinds <@ array['absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended', 'graduation_ready',
                              'certificate_pending', 'class_low_attendance']::text[]
         or cardinality(v_kinds) <> (select count(distinct x) from unnest(v_kinds) x) then
        raise exception 'alert_settings_invalid';
      end if;
    elsif v_key = 'pilot_started_on' then
      if jsonb_typeof(p_settings -> v_key) = 'null' then
        v_pilot := null;
      elsif jsonb_typeof(p_settings -> v_key) <> 'string' or (p_settings ->> v_key) !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'alert_settings_invalid';
      else
        begin
          v_pilot := (p_settings ->> v_key)::date;
        exception when others then
          raise exception 'alert_settings_invalid';
        end;
        if v_pilot > private.today_in(p_academy_id) or v_pilot < date '2020-01-01' then
          raise exception 'alert_settings_invalid';
        end if;
      end if;
    else
      raise exception 'alert_settings_invalid';
    end if;
  end loop;

  if coalesce((v_new ->> 'absence_short_days')::integer, v_cur.absence_short_days)
     >= coalesce((v_new ->> 'absence_long_days')::integer, v_cur.absence_long_days) then
    raise exception 'alert_settings_invalid';
  end if;

  update public.alert_settings s set
    absence_short_days = coalesce((v_new ->> 'absence_short_days')::integer, s.absence_short_days),
    absence_long_days = coalesce((v_new ->> 'absence_long_days')::integer, s.absence_long_days),
    invoice_overdue_days = coalesce((v_new ->> 'invoice_overdue_days')::integer, s.invoice_overdue_days),
    lead_unattended_hours = coalesce((v_new ->> 'lead_unattended_hours')::integer, s.lead_unattended_hours),
    certificate_pending_days = coalesce((v_new ->> 'certificate_pending_days')::integer, s.certificate_pending_days),
    class_low_rate = coalesce((v_new ->> 'class_low_rate')::integer, s.class_low_rate),
    class_low_weeks = coalesce((v_new ->> 'class_low_weeks')::integer, s.class_low_weeks),
    enabled_kinds = case when p_settings ? 'enabled_kinds' then v_kinds else s.enabled_kinds end,
    pilot_started_on = case when p_settings ? 'pilot_started_on' then v_pilot else s.pilot_started_on end,
    -- Prazo novo vale já na próxima abertura da página (e a conferência de "pronto" também).
    last_refreshed_at = null, graduation_refreshed_on = null,
    updated_by = (select auth.uid()), updated_at = now()
  where s.academy_id = p_academy_id;
end;
$$;

create or replace function public.save_message_template(p_academy_id uuid, p_kind text, p_body text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_body text := nullif(btrim(p_body), '');
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  if p_kind is null or p_kind not in ('absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended') then
    raise exception 'message_template_invalid';
  end if;
  if v_body is null then
    delete from public.message_templates t where t.academy_id = p_academy_id and t.kind = p_kind;
    return;
  end if;
  if char_length(v_body) > 500 or private.alert_text_unsafe(v_body) then
    raise exception 'message_template_invalid';
  end if;
  insert into public.message_templates (academy_id, kind, body, version, updated_by)
  values (p_academy_id, p_kind, v_body, 1, (select auth.uid()))
  on conflict (academy_id, kind) do update
    set body = excluded.body, version = public.message_templates.version + 1,
        updated_by = excluded.updated_by, updated_at = now()
    where public.message_templates.body is distinct from excluded.body;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Notas dos avisos do interessado apagado ou anonimizado (SEG-M1, BD-M6)
-- -----------------------------------------------------------------------------
-- Exceção controlada na guarda (como a do actor_id): só trocar a nota por nada (ou, na dispensa
-- "outro", que exige nota, pelo texto fixo abaixo), e só de dentro de private.purge_lead_alert_notes
-- (que liga a marca beltflow.alert_note_purge na transação).
create or replace function private.alert_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    if new.actor_id is null and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then return new; end if;
  end if;
  if tg_op = 'UPDATE' and current_setting('beltflow.alert_note_purge', true) = 'on'
     and (new.note is null or new.note = 'Nota apagada com os dados do interessado.')
     and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;

create function private.purge_lead_alert_notes(p_lead_ids uuid[])
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if coalesce(cardinality(p_lead_ids), 0) = 0 then return; end if;
  perform set_config('beltflow.alert_note_purge', 'on', true);
  update public.alert_events e
  set note = case when e.kind = 'dismiss' and e.reason = 'other' then 'Nota apagada com os dados do interessado.' end
  from public.alerts a
  where a.id = e.alert_id and a.academy_id = e.academy_id and a.subject_type = 'lead'
    and a.subject_id = any (p_lead_ids) and e.note is not null
    and e.note is distinct from 'Nota apagada com os dados do interessado.';
  perform set_config('beltflow.alert_note_purge', 'off', true);
end;
$$;

-- "Excluir dados deste interessado": o dono apaga o lead e o histórico dele na hora.
create or replace function public.delete_lead(p_lead_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
begin
  perform private.require_role(v_lead.academy_id, array['owner']::public.academy_role[]);
  perform private.purge_lead_alert_notes(array[v_lead.id]);
  delete from public.leads where id = v_lead.id;
end;
$$;

-- Prazo de guarda (D-S7-10), como antes; e as notas dos avisos dos leads anonimizados ou apagados
-- também saem.
create or replace function public.anonymize_stale_leads(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_spam uuid[];
begin
  with gone as (
    delete from public.leads l where l.suspected_spam and l.created_at < p_now - interval '7 days'
    returning l.id
  )
  select coalesce(array_agg(gone.id), '{}') into v_spam from gone;
  perform private.purge_lead_alert_notes(v_spam);

  select coalesce(array_agg(l.id), '{}') into v_ids
  from public.leads l
  where l.anonymized_at is null and l.stage <> 'converted' and not l.suspected_spam
    and (greatest(l.last_activity_at,
                  coalesce((select max(e.created_at) from public.lead_events e where e.lead_id = l.id), l.last_activity_at))
         at time zone private.academy_timezone(l.academy_id))::date
        <= (p_now at time zone private.academy_timezone(l.academy_id))::date - 180;

  update public.lead_events e set note = null, outcome = null
  where e.lead_id = any (v_ids) and (e.note is not null or e.outcome is not null);
  perform private.purge_lead_alert_notes(v_ids);

  update public.leads set
    full_name = null, phone = null, email = null, participant_first_name = null, message = null,
    anonymized_at = p_now
  where id = any (v_ids);
  return cardinality(v_ids);
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Resultados (itens 7, 9, 10 e 20)
-- -----------------------------------------------------------------------------
-- A lista de cada indicador com os pesos, a data relevante e a observação. Retenção: o arquivado
-- sai na data do arquivamento. Novas matrículas: a volta de afastamento não conta. Reengajamento e
-- recebido após lembrete: a ação com menos de 14 dias fica "em observação" (pesos zero, fora do
-- denominador e do numerador) até a janela fechar.
drop function public.academy_results(uuid, date);
drop function public.academy_results_rows(uuid, date, text);
drop function private.results_rows(uuid, date, date, timestamptz);
create function private.results_rows(p_academy_id uuid, p_month date, p_today date, p_now timestamptz)
returns table (
  metric text, row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean,
  num_weight numeric, den_weight numeric, related_on date, observing boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.academy_timezone(p_academy_id);
  v_end date := least((p_month + interval '1 month' - interval '1 day')::date, p_today);
  v_start_at timestamptz := (p_month::timestamp at time zone private.academy_timezone(p_academy_id));
  v_end_at timestamptz := least(((v_end + 1)::timestamp at time zone private.academy_timezone(p_academy_id)), p_now);
begin
  -- Frequência (Sprint 03): presenças e faltas nas aulas não canceladas do mês.
  return query
  select 'attendance_rate'::text, 'attendance'::text, a.id, s.full_name || ' — ' || c.name, cs.session_date,
         a.status = 'present', (a.status = 'present')::integer::numeric, 1::numeric, null::date, false
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  join public.classes c on c.id = cs.class_id
  join public.students s on s.id = a.student_id
  where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status <> 'cancelled'
    and cs.session_date between p_month and v_end and a.status in ('present', 'absent');

  -- Inadimplência (Sprint 05): faturas da competência, não canceladas, já vencidas; numerador = o
  -- saldo das abertas e parciais, denominador = o valor de todas (centavos). Data: o vencimento.
  return query
  select 'delinquency_rate'::text, 'invoice'::text, i.id, s.full_name, i.due_on,
         i.status in ('open', 'partial'),
         case when i.status in ('open', 'partial') then (i.amount_cents - i.paid_cents)::numeric else 0::numeric end,
         i.amount_cents::numeric, i.due_on, false
  from public.invoices i
  join public.students s on s.id = i.student_id
  where i.academy_id = p_academy_id and i.competence = p_month and i.status <> 'cancelled' and i.due_on < p_today;

  -- Conversão (D-S7-15): interessados criados no mês (fora da quarentena); numerador = os que viraram
  -- aluno e esse aluno passou a ativo (até hoje).
  return query
  select 'lead_conversion'::text, 'lead'::text, l.id, coalesce(l.full_name, s.full_name, 'Interessado anonimizado'),
         (l.created_at at time zone v_tz)::date, x.converted, x.converted::integer::numeric, 1::numeric, null::date, false
  from public.leads l
  left join public.students s on s.id = l.converted_student_id
  cross join lateral (
    select l.converted_student_id is not null and exists (
      select 1 from public.student_status_events e
      where e.student_id = l.converted_student_id and e.to_status = 'active'
        and (e.changed_at at time zone v_tz)::date <= p_today) as converted
  ) x
  where l.academy_id = p_academy_id and not l.suspected_spam
    and (l.created_at at time zone v_tz)::date between p_month and v_end;

  -- Retenção: ativos (e não arquivados) no início do mês; numerador = os que ainda estão ativos e
  -- não arquivados no fim (ou agora). O arquivado sai na data do arquivamento.
  return query
  select 'retention'::text, 'student'::text, s.id, s.full_name, p_month,
         y.active_end, y.active_end::integer::numeric, 1::numeric, null::date, false
  from public.students s
  cross join lateral (
    select private.student_status_at(s, v_start_at) = 'active'
             and (s.archived_at is null or s.archived_at >= v_start_at) as active_start,
           coalesce(private.student_status_at(s, v_end_at) = 'active', false)
             and (s.archived_at is null or s.archived_at >= v_end_at) as active_end
  ) y
  where s.academy_id = p_academy_id and y.active_start;

  -- Reengajamento: avisos de ausência com a primeira ação no mês; numerador = o aluno treinou de
  -- novo em até 14 dias depois da ação. Com menos de 14 dias, em observação. Observação, não causa.
  return query
  select 'reengagement'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.returned and not o.observing, (z.returned and not o.observing)::integer::numeric,
         (not o.observing)::integer::numeric, null::date, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select exists (
      select 1 from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.student_id = al.student_id and a.status = 'present' and cs.status <> 'cancelled'
        and cs.session_date > (al.details ->> 'last_present_on')::date
        and cs.session_date between f.acted_on and least(f.acted_on + 14, p_today)) as returned
  ) z
  where al.academy_id = p_academy_id and al.kind in ('absence_short', 'absence_long')
    and f.acted_on between p_month and v_end;

  -- Recebido após lembrete: faturas com a primeira ação (lembrete) no mês; numerador = o que foi
  -- pago dessa fatura em até 14 dias depois (centavos, estornos fora; o pago antes do lembrete
  -- não conta). Data: o último pagamento na janela. Com menos de 14 dias, em observação.
  return query
  select 'paid_after_reminder'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.paid > 0 and not o.observing, case when o.observing then 0::numeric else z.paid end,
         (not o.observing)::integer::numeric, z.paid_on, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select coalesce(sum(p.amount_cents), 0)::numeric as paid, max(p.paid_on) as paid_on from public.payments p
    where p.invoice_id = al.subject_id and p.academy_id = p_academy_id and p.reversed_at is null
      and p.paid_on between f.acted_on and least(f.acted_on + 14, p_today)
  ) z
  where al.academy_id = p_academy_id and al.kind = 'invoice_overdue' and f.acted_on between p_month and v_end;

  -- Avaliações realizadas: graduações aprovadas no mês (anuladas e ponto de partida fora);
  -- numerador = dentro dos critérios oficiais e da academia.
  return query
  select 'graduations'::text, 'graduation'::text, g.id, s.full_name, g.graduated_on,
         g.within_official and g.within_academy, (g.within_official and g.within_academy)::integer::numeric, 1::numeric,
         null::date, false
  from public.graduations g
  join public.students s on s.id = g.student_id
  where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
    and g.graduated_on between p_month and v_end;

  -- Novas matrículas: alunos que passaram a ativo no mês (contagem, sem denominador). A volta de
  -- afastamento não é matrícula nova (decisão do coordenador); a de inativo ou cancelado conta
  -- (rematrícula).
  return query
  select 'new_enrollments'::text, 'student'::text, s.id, s.full_name, n.became_on, true, 1::numeric, null::numeric,
         null::date, false
  from (
    select e.student_id, min((e.changed_at at time zone v_tz)::date) as became_on
    from public.student_status_events e
    where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct from 'active'
      and e.from_status is distinct from 'on_leave'
      and (e.changed_at at time zone v_tz)::date between p_month and v_end
    group by e.student_id
  ) n
  join public.students s on s.id = n.student_id;
end;
$$;

-- data_purged: o mês começa antes da guarda dos avisos (13 meses): reengajamento e recebido após
-- lembrete podem ter perdido registros (a tela diz "Dados de avisos apagados após 13 meses").
create function public.academy_results(p_academy_id uuid, p_month date)
returns table (
  metric text, numerator numeric, denominator numeric, value numeric, window_start date, window_end date,
  data_purged boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.results_check_month(p_academy_id, p_month);
  v_today := private.today_in(p_academy_id);
  return query
  with m(metric, position, has_denominator, is_rate, from_alerts) as (
    values ('attendance_rate', 1, true, true, false), ('delinquency_rate', 2, true, true, false),
           ('lead_conversion', 3, true, true, false), ('retention', 4, true, true, false),
           ('reengagement', 5, true, true, true), ('paid_after_reminder', 6, true, false, true),
           ('graduations', 7, true, true, false), ('new_enrollments', 8, false, false, false)
  ), r as (
    select x.metric, sum(x.num_weight) as num, sum(x.den_weight) as den
    from private.results_rows(p_academy_id, p_month, v_today, now()) x
    group by x.metric
  )
  select m.metric, coalesce(r.num, 0),
         case when m.has_denominator then coalesce(r.den, 0) end,
         case when m.is_rate and coalesce(r.den, 0) > 0 then round(coalesce(r.num, 0) * 100.0 / r.den, 1) end,
         p_month, least((p_month + interval '1 month' - interval '1 day')::date, v_today),
         m.from_alerts and p_month < (v_today - interval '13 months')::date
  from m left join r on r.metric = m.metric
  order by m.position;
end;
$$;

-- A lista de prova: os registros do denominador (ou da contagem), marcando os do numerador, com os
-- pesos e a data relevante; e os "em observação" (fora do denominador por enquanto).
create function public.academy_results_rows(p_academy_id uuid, p_month date, p_metric text)
returns table (
  row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean, num_weight numeric,
  den_weight numeric, related_on date, observing boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.results_check_month(p_academy_id, p_month);
  if p_metric is null or p_metric not in ('attendance_rate', 'delinquency_rate', 'lead_conversion', 'retention',
                                          'reengagement', 'paid_after_reminder', 'graduations', 'new_enrollments') then
    raise exception 'results_invalid_metric';
  end if;
  return query
  select x.row_type, x.row_id, x.label, x.occurred_on, x.in_numerator, x.num_weight, x.den_weight, x.related_on,
         x.observing
  from private.results_rows(p_academy_id, p_month, private.today_in(p_academy_id), now()) x
  where x.metric = p_metric
  order by x.occurred_on, x.label, x.row_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 11. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function public.refresh_alerts_nightly() from authenticated;
grant execute on function public.refresh_alerts_nightly() to service_role;

revoke execute on function
  private.alert_text_unsafe(text),
  private.alert_urgency_order(),
  private.alert_fact_on(text, jsonb, timestamptz, text),
  private.alert_live_details(public.alerts, date, timestamptz),
  private.alert_in_scope(text, uuid, public.academy_role, text[], uuid, date),
  private.alert_row(uuid, uuid, boolean),
  private.close_alert(uuid, text, jsonb, boolean, timestamptz),
  private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean),
  private.alert_events_guard(),
  private.purge_lead_alert_notes(uuid[]),
  private.results_rows(uuid, date, date, timestamptz)
from authenticated;

grant execute on function
  public.refresh_academy_alerts(uuid, boolean),
  public.refresh_graduation_alerts(uuid),
  public.list_alerts(uuid, text, uuid, boolean, integer, integer),
  public.get_alert(uuid, uuid),
  public.alert_history(uuid, uuid),
  public.act_on_alert(uuid, uuid, text, text, text),
  public.snooze_alert(uuid, uuid, date),
  public.dismiss_alert(uuid, uuid, text, text),
  public.save_alert_settings(uuid, jsonb),
  public.save_message_template(uuid, text, text),
  public.academy_results(uuid, date),
  public.academy_results_rows(uuid, date, text)
to authenticated;
