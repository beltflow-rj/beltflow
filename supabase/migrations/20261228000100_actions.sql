-- =============================================================================
-- BeltFlow — Sprint 08a — Ações da academia (avisos com ação)
-- Especificação: docs/sprints/SPRINT_08_PLAN.md (seções 3, 5 "08a", 6, 7 e 9, A1 a A10) e o
-- contrato docs/sprints/sprint-08/CONTRACT_08A.md (seção 1: nomes e assinaturas). Decisões do
-- fundador (20/12/2026, todas com a recomendação): D-S8-1 (os avisos nascem ao abrir a página, no
-- máximo a cada 10 minutos, com trava consultiva), D-S8-2 (prazos padrão), D-S8-3 (quem vê qual
-- aviso: tabela 6), D-S8-4 (nada sai sozinho: o app só abre o WhatsApp do aparelho), D-S8-5
-- (fecha sozinho com evidência), D-S8-12 (contador no menu), D-S8-13 (13 meses de guarda).
--
-- Não destrutiva: quatro tabelas novas (alert_settings, alerts, alert_events, message_templates),
-- duas colunas novas (students.contact_opt_out e guardians.contact_opt_out, padrão false) e
-- funções novas. public.graduation_eligibility passa a ser um invólucro (mesmo papel, mesmas
-- recusas) de private.graduation_eligibility_rows, o MESMO cálculo sem a conferência do papel,
-- para a atualização dos avisos rodar com qualquer papel (e, em produção, pelo pg_cron).
--
-- Regras:
--   1. Nenhum aviso decide nada (CLAUDE.md): "Pronto para avaliação" é só um convite à revisão do
--      mestre; nenhuma mensagem sai do app (o botão abre o aplicativo do aparelho).
--   2. Um aviso por chave (academy_id, dedupe_key): índice único e "on conflict do nothing". A chave
--      leva o episódio: ausência = aluno + data da última presença (o leve vira "possível abandono"
--      no MESMO aviso, guardando o histórico); mensalidade = fatura; interessado = lead; pronto para
--      avaliação = aluno + passo atual (graduation_id do student_ranks); certificado = graduação;
--      turma = turma. Episódio novo (o aluno volta e some de novo), aviso novo.
--   3. Fechamento automático SÓ com evidência gravada (alerts.evidence e o evento auto_close):
--      presença, pagamento, cancelamento da fatura, mudança de etapa do lead, certificado emitido,
--      graduação, mudança de situação do aluno. Com ação registrada, fica "done"; sem ação,
--      "resolved"; o assunto que deixou de existir (fatura cancelada, graduação anulada, lead
--      apagado ou anonimizado, turma arquivada, presença corrigida), "expired".
--   4. Datas no fuso da academia (private.today_in); "dias sem treino" contam dias de calendário
--      desde a última presença. As regras reaproveitam as funções existentes: frequência
--      (private.attendance_rate), elegibilidade (o cálculo da Sprint 04), certificável
--      (private.graduation_certifiable), menor (private.is_minor).
--   5. Quem vê qual aviso (tabela 6 do plano): private.alert_kinds_for(papel, aprova graduação),
--      espelhada em src/lib/permissions/roles.ts (alertKindsFor) e conferida pelo db-mirror. O
--      professor vê ausência só dos alunos matriculados nas turmas em que ele é o professor padrão
--      (classes.default_instructor_id = a ficha ligada ao vínculo dele). alerts e alert_events não
--      têm SELECT direto: a leitura é só pelas funções, que aplicam esse filtro.
--   6. Contato: aluno adulto → o telefone dele; menor → o do responsável legal. "Não quer
--      mensagens" (contact_opt_out, do aluno ou do responsável) tira o WhatsApp e o telefone; sem
--      responsável legal, ou sem telefone, o motivo vai junto (blocked_reason).
--   7. Escrita só por RPC SECURITY DEFINER (search_path vazio). Configurações e modelos de mensagem:
--      só o dono; "não quer mensagens": dono e admin; agir, silenciar e dispensar: quem vê o aviso.
--   8. "revoke execute on all functions in schema public from public, anon" tira o public_site do
--      anônimo: o grant volta logo depois (CLAUDE.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Colunas novas: "não quer mensagens" (controlado pela equipe; auditado pelo mapa da 06b)
-- -----------------------------------------------------------------------------
alter table public.students add column contact_opt_out boolean not null default false;
alter table public.guardians add column contact_opt_out boolean not null default false;
comment on column public.students.contact_opt_out is
  'Não quer mensagens (Sprint 08a): os avisos não oferecem WhatsApp nem telefone; sugerem contato pessoalmente. Só dono e admin mudam (set_contact_opt_out).';
comment on column public.guardians.contact_opt_out is
  'Não quer mensagens (Sprint 08a): os avisos do filho menor não oferecem WhatsApp nem telefone. Só dono e admin mudam (set_contact_opt_out).';

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------
create table public.alert_settings (
  academy_id                uuid primary key references public.academies (id) on delete cascade,
  absence_short_days        integer not null default 7,
  absence_long_days         integer not null default 15,
  invoice_overdue_days      integer not null default 3,
  lead_unattended_hours     integer not null default 24,
  certificate_pending_days  integer not null default 7,
  -- Percentual (frequência da turma abaixo dele abre o aviso).
  class_low_rate            integer not null default 50,
  class_low_weeks           integer not null default 4,
  enabled_kinds             text[] not null
    default '{absence_short,absence_long,invoice_overdue,lead_unattended,graduation_ready,certificate_pending,class_low_attendance}'::text[],
  -- Mês de início do piloto (linha de base dos Resultados), informado pelo dono.
  pilot_started_on          date,
  -- Última atualização dos avisos (trava de 10 minutos). Fora do histórico de alterações.
  last_refreshed_at         timestamptz,
  updated_by                uuid references public.profiles (id) on delete set null,
  updated_at                timestamptz not null default now(),
  constraint alert_settings_absence_short_days check (absence_short_days between 1 and 90),
  constraint alert_settings_absence_long_days check (absence_long_days between 1 and 90),
  constraint alert_settings_absence_order check (absence_short_days < absence_long_days),
  constraint alert_settings_invoice_overdue_days check (invoice_overdue_days between 1 and 90),
  constraint alert_settings_lead_unattended_hours check (lead_unattended_hours between 1 and 168),
  constraint alert_settings_certificate_pending_days check (certificate_pending_days between 1 and 90),
  constraint alert_settings_class_low_rate check (class_low_rate between 10 and 90),
  constraint alert_settings_class_low_weeks check (class_low_weeks between 2 and 12),
  constraint alert_settings_enabled_kinds check (enabled_kinds <@ array['absence_short', 'absence_long', 'invoice_overdue',
    'lead_unattended', 'graduation_ready', 'certificate_pending', 'class_low_attendance']::text[]
    and array_position(enabled_kinds, null) is null)
);
comment on table public.alert_settings is
  'Prazos e sinais ligados dos avisos (Sprint 08a, D-S8-2). Uma linha por academia (gatilho na criação). SELECT para a '
  'equipe; escrita só por save_alert_settings (dono) e pela atualização (last_refreshed_at).';

create table public.alerts (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null references public.academies (id) on delete restrict,
  kind           text not null,
  subject_type   text not null,
  subject_id     uuid not null,
  -- O aluno do aviso (filtro do professor e ficha do aluno); nulo em interessado e turma.
  student_id     uuid,
  dedupe_key     text not null,
  status         text not null default 'open',
  opened_at      timestamptz not null default now(),
  snoozed_until  date,
  closed_at      timestamptz,
  close_reason   text,
  -- {"type": ..., "id": ...}: a prova do fechamento automático.
  evidence       jsonb,
  -- Sem dado pessoal: datas, dias, valor em centavos, percentuais, ids.
  details        jsonb not null default '{}'::jsonb,
  unique (academy_id, id),
  constraint alerts_dedupe_unique unique (academy_id, dedupe_key),
  constraint alerts_kind check (kind in ('absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended',
    'graduation_ready', 'certificate_pending', 'class_low_attendance')),
  constraint alerts_subject_type check (subject_type in ('student', 'invoice', 'lead', 'graduation', 'class')),
  constraint alerts_kind_subject check (case
    when kind in ('absence_short', 'absence_long', 'graduation_ready') then subject_type = 'student' and student_id = subject_id
    when kind = 'invoice_overdue' then subject_type = 'invoice' and student_id is not null
    when kind = 'lead_unattended' then subject_type = 'lead' and student_id is null
    when kind = 'certificate_pending' then subject_type = 'graduation' and student_id is not null
    else subject_type = 'class' and student_id is null
  end),
  constraint alerts_dedupe_key check (dedupe_key ~ '^[a-z_]+:[0-9a-f-]{36}(:[0-9a-f-]{10,36})?$'),
  constraint alerts_status check (status in ('open', 'snoozed', 'done', 'dismissed', 'resolved', 'expired')),
  constraint alerts_open_shape check (
    (status in ('open', 'snoozed')) = (closed_at is null) and (closed_at is null) = (close_reason is null)),
  constraint alerts_snooze check ((status = 'snoozed') = (snoozed_until is not null)),
  constraint alerts_close_reason check (close_reason is null or case
    when status = 'dismissed' then close_reason in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
    else close_reason in ('attendance', 'student_status', 'attendance_corrected', 'payment', 'invoice_cancelled',
      'lead_stage', 'lead_removed', 'graduated', 'not_eligible', 'certificate_issued', 'graduation_voided',
      'not_certifiable', 'class_recovered', 'class_archived')
  end),
  -- Fechamento automático só com evidência gravada (regra 4 do plano).
  constraint alerts_evidence check (
    (status in ('done', 'resolved', 'expired')) = (evidence is not null)
    and (evidence is null or (jsonb_typeof(evidence) = 'object' and evidence ? 'type' and evidence ? 'id'))),
  constraint alerts_details check (jsonb_typeof(details) = 'object'),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict
);
comment on table public.alerts is
  'Aviso com ação (Sprint 08a). Um por (academia, dedupe_key). Sem SELECT direto: leitura só por list_alerts, '
  'alert_counts, get_alert e alert_history (filtro por papel). Escrita só pelas RPCs. Fora do histórico de alterações: '
  'ele já é o registro (alert_events).';
create index alerts_academy_open_idx on public.alerts (academy_id, kind, opened_at) where status in ('open', 'snoozed');
create index alerts_academy_student_idx on public.alerts (academy_id, student_id) where student_id is not null;
create index alerts_academy_subject_idx on public.alerts (academy_id, subject_id);
create index alerts_closed_idx on public.alerts (closed_at) where closed_at is not null;

create table public.alert_events (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null,
  alert_id       uuid not null,
  kind           text not null,
  channel        text,
  outcome        text,
  reason         text,
  note           text,
  snoozed_until  date,
  -- Só no auto_close: a mesma evidência gravada no aviso.
  evidence       jsonb,
  -- Nulo = o sistema (abertura, reabertura, fechamento automático).
  actor_id       uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint alert_events_kind check (kind in ('opened', 'action', 'snooze', 'dismiss', 'auto_close', 'reopen')),
  constraint alert_events_channel check (channel is null or channel in ('whatsapp', 'phone', 'in_person', 'other')),
  constraint alert_events_outcome check (outcome is null or outcome in ('reached', 'no_answer', 'left_message')),
  constraint alert_events_reason check (reason is null or reason in ('handled_elsewhere', 'student_notified',
    'not_applicable', 'other', 'attendance', 'student_status', 'attendance_corrected', 'payment', 'invoice_cancelled',
    'lead_stage', 'lead_removed', 'graduated', 'not_eligible', 'certificate_issued', 'graduation_voided',
    'not_certifiable', 'class_recovered', 'class_archived')),
  constraint alert_events_note check (note is null or char_length(note) between 1 and 300),
  constraint alert_events_shape check (case kind
    when 'action' then channel is not null and outcome is not null and reason is null and snoozed_until is null
      and evidence is null
    when 'snooze' then snoozed_until is not null and channel is null and outcome is null and reason is null
      and note is null and evidence is null
    when 'dismiss' then reason in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
      and (reason <> 'other' or note is not null) and channel is null and outcome is null and snoozed_until is null
      and evidence is null
    when 'auto_close' then reason is not null and reason not in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
      and evidence is not null and actor_id is null and channel is null and outcome is null and note is null
      and snoozed_until is null
    else channel is null and outcome is null and reason is null and note is null and snoozed_until is null
      and evidence is null and actor_id is null
  end),
  foreign key (academy_id, alert_id) references public.alerts (academy_id, id) on delete cascade
);
comment on table public.alert_events is
  'Histórico do aviso (Sprint 08a): sinal, ação, responsável, data, situação, resultado e evidência (OUTCOMES). '
  'Imutável; sai junto com o aviso (purge_old_alerts, 13 meses). Sem SELECT direto (alert_history).';
create index alert_events_alert_idx on public.alert_events (alert_id, created_at);
create index alert_events_action_idx on public.alert_events (academy_id, created_at) where kind = 'action';

create table public.message_templates (
  academy_id  uuid not null references public.academies (id) on delete cascade,
  kind        text not null,
  body        text not null,
  version     integer not null default 1,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (academy_id, kind),
  constraint message_templates_kind check (kind in ('absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended')),
  constraint message_templates_body check (char_length(btrim(body)) between 1 and 500),
  constraint message_templates_version check (version >= 1)
);
comment on table public.message_templates is
  'Modelo de mensagem editado pelo dono (Sprint 08a, D-S8-14). Sem linha = o texto padrão do app. SELECT para a equipe; '
  'escrita só por save_message_template.';

-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------
-- Histórico do aviso imutável. Pode: o DELETE em cascata do aviso (a ação da FK roda num trigger,
-- profundidade > 1) e o "on delete set null" do autor (só actor_id vira nulo, também em cascata).
create function private.alert_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    if new.actor_id is null and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then return new; end if;
  end if;
  raise exception 'immutable_record';
end;
$$;
create trigger alert_events_guard before update or delete on public.alert_events
  for each row execute function private.alert_events_guard();

-- Configuração nasce junto com a academia (e o backfill abaixo cobre as que já existem).
create function private.init_alert_settings()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.alert_settings (academy_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger academies_init_alert_settings after insert on public.academies
  for each row execute function private.init_alert_settings();

-- Histórico de alterações (06b). A atualização dos avisos grava last_refreshed_at a cada 10
-- minutos: só a mudança de OUTRA coluna vai para o audit_logs (o UPDATE tem o seu gatilho, com
-- a condição; INSERT e DELETE, o de sempre).
create trigger alert_settings_audit after insert or delete on public.alert_settings
  for each row execute function private.audit_row();
create trigger alert_settings_audit_update after update on public.alert_settings
  for each row when ((to_jsonb(old) - 'last_refreshed_at') is distinct from (to_jsonb(new) - 'last_refreshed_at'))
  execute function private.audit_row();
create trigger message_templates_audit after insert or update or delete on public.message_templates
  for each row execute function private.audit_row();

insert into public.alert_settings (academy_id) select a.id from public.academies a on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 4. RLS e grants das tabelas
-- -----------------------------------------------------------------------------
alter table public.alert_settings enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_events enable row level security;
alter table public.message_templates enable row level security;
revoke all on public.alert_settings, public.alerts, public.alert_events, public.message_templates
  from public, anon, authenticated;

grant select on public.alert_settings, public.message_templates to authenticated;
create policy alert_settings_select on public.alert_settings for select to authenticated
  using (private.is_academy_member(academy_id));
create policy message_templates_select on public.message_templates for select to authenticated
  using (private.is_academy_member(academy_id));
-- alerts e alert_events: RLS ligada, nenhum grant e nenhuma policy (leitura só pelas funções).

-- -----------------------------------------------------------------------------
-- 5. Elegibilidade sem a conferência do papel (o MESMO cálculo da Sprint 04, migration
-- 20261221000200): a atualização dos avisos roda com qualquer papel e, em produção, sem sessão.
-- public.graduation_eligibility continua com o papel e as recusas, e devolve exatamente isto.
-- -----------------------------------------------------------------------------
create function private.graduation_eligibility_rows(p_academy_id uuid, p_student_id uuid, p_on date)
returns table (
  student_id uuid, full_name text, status public.student_status, birth_date date,
  declared_belt public.belt_color, declared_degree smallint,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  step_kind text, target_level_id uuid, target_belt public.belt_color, target_degree smallint,
  situation text, within_official boolean, within_academy boolean, criteria jsonb, reductions jsonb, warnings jsonb,
  year_age integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_on date;
  v_s public.students;
  v_rank public.student_ranks;
  v_step record;
  v_row record;
  v_first date;
  v_counts jsonb;
  v_ctx jsonb;
begin
  v_on := coalesce(p_on, private.today_in(p_academy_id));
  -- Uma vez por chamada (A12): a primeira chamada da academia e, por aluno com faixa, as presenças
  -- desde a entrada na faixa e desde o último grau, até a data do cálculo.
  v_first := private.first_attendance_date(p_academy_id);
  select coalesce(jsonb_object_agg(c.student_id::text, jsonb_build_array(c.since_belt, c.since_degree)), '{}'::jsonb)
    into v_counts
  from (
    select r.student_id,
           count(cs.id) filter (where cs.session_date >= r.belt_since) as since_belt,
           count(cs.id) filter (where cs.session_date >= r.last_graduated_on) as since_degree
    from public.student_ranks r
    join public.attendance a on a.student_id = r.student_id and a.status = 'present'
    join public.class_sessions cs on cs.id = a.session_id and cs.status <> 'cancelled' and cs.session_date <= v_on
    where r.academy_id = p_academy_id and (p_student_id is null or r.student_id = p_student_id)
    group by r.student_id
  ) c;

  for v_row in
    select s as st, r as rk from public.students s
    left join public.student_ranks r on r.student_id = s.id
    where s.academy_id = p_academy_id
      and (case when p_student_id is null then s.archived_at is null and s.status in ('experimental', 'active', 'on_leave')
                else s.id = p_student_id end)
    order by s.full_name, s.id
  loop
    v_s := v_row.st;
    v_rank := v_row.rk;
    if not private.student_graduable(v_s) then
      return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
        v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
        null::text, null::uuid, null::public.belt_color, null::smallint, 'not_graduable'::text,
        null::boolean, null::boolean, null::jsonb, null::jsonb, '[]'::jsonb,
        private.graduation_age(v_s.birth_date, v_on);
    elsif v_rank.student_id is null then
      return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
        null::public.belt_track, null::public.belt_color, null::smallint, null::date, null::date,
        null::text, null::uuid, null::public.belt_color, null::smallint, 'to_confirm'::text,
        null::boolean, null::boolean, null::jsonb, null::jsonb,
        case when v_s.status = 'on_leave' then '["on_leave"]'::jsonb else '[]'::jsonb end,
        private.graduation_age(v_s.birth_date, v_on);
    else
      v_ctx := jsonb_build_object('classes_since_belt', coalesce((v_counts -> v_s.id::text ->> 0)::integer, 0),
                                  'classes_since_degree', coalesce((v_counts -> v_s.id::text ->> 1)::integer, 0));
      if v_first is not null then v_ctx := v_ctx || jsonb_build_object('first_attendance', v_first); end if;
      for v_step in select * from private.student_steps(v_s, v_rank, v_on, v_ctx) loop
        return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
          v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
          v_step.step_kind, v_step.target_level_id, v_step.target_belt, v_step.target_degree,
          v_step.result ->> 'situation', (v_step.result ->> 'within_official')::boolean,
          (v_step.result ->> 'within_academy')::boolean, v_step.result -> 'criteria', v_step.result -> 'reductions',
          coalesce(v_step.result -> 'warnings', '[]'::jsonb), (v_step.result ->> 'year_age')::integer;
      end loop;
    end if;
  end loop;
end;
$$;

create or replace function public.graduation_eligibility(p_academy_id uuid, p_student_id uuid, p_on date)
returns table (
  student_id uuid, full_name text, status public.student_status, birth_date date,
  declared_belt public.belt_color, declared_degree smallint,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  step_kind text, target_level_id uuid, target_belt public.belt_color, target_degree smallint,
  situation text, within_official boolean, within_academy boolean, criteria jsonb, reductions jsonb, warnings jsonb,
  year_age integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;
  if p_on is not null and not isfinite(p_on) then raise exception 'invalid_period'; end if;
  return query select * from private.graduation_eligibility_rows(p_academy_id, p_student_id, p_on);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Quem vê qual aviso (tabela 6 do plano, D-S8-3). Espelho: alertKindsFor em
-- src/lib/permissions/roles.ts (tests/unit/db-mirror.test.ts compara as listas).
-- -----------------------------------------------------------------------------
create function private.alert_kinds_for(p_role public.academy_role, p_is_approver boolean)
returns text[]
language sql immutable set search_path = ''
as $$
  select case
    when p_role = 'owner' then array['absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended', 'graduation_ready', 'certificate_pending', 'class_low_attendance']::text[]
    when p_role = 'admin' then array['absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended', 'certificate_pending', 'class_low_attendance']::text[]
    when p_role = 'instructor' and p_is_approver then array['absence_short', 'absence_long', 'graduation_ready', 'certificate_pending']::text[]
    when p_role = 'instructor' then array['absence_short', 'absence_long', 'certificate_pending']::text[]
    when p_role = 'financial' then array['invoice_overdue']::text[]
    else '{}'::text[]
  end;
$$;

-- Quem chama, na academia: o papel, os tipos que vê e a ficha de professor ATIVA ligada ao vínculo
-- (filtro do professor). "Aprova graduação" = professor com a marca graduation.approve.
create function private.alert_viewer(p_academy_id uuid)
returns table (role public.academy_role, kinds text[], instructor_id uuid)
language sql stable security definer set search_path = ''
as $$
  select m.role,
         private.alert_kinds_for(m.role, m.role = 'instructor' and 'graduation.approve' = any (m.permissions)),
         (select i.id from public.instructors i where i.membership_id = m.id and i.academy_id = m.academy_id and i.active)
  from public.academy_memberships m
  where m.academy_id = p_academy_id and m.user_id = (select auth.uid()) and m.status = 'active';
$$;

-- O aviso está no escopo de quem chama? O tipo está na lista do papel e, para o professor, o aviso
-- de ausência só de aluno com matrícula aberta numa turma ativa em que ele é o professor padrão.
create function private.alert_in_scope(p_kind text, p_student_id uuid, p_role public.academy_role,
                                       p_kinds text[], p_instructor_id uuid, p_today date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_kind = any (p_kinds)
     and (p_role <> 'instructor' or p_kind not in ('absence_short', 'absence_long')
          or (p_instructor_id is not null and exists (
                select 1 from public.class_enrollments e
                join public.classes c on c.id = e.class_id
                where e.student_id = p_student_id and (e.ends_on is null or e.ends_on >= p_today)
                  and c.default_instructor_id = p_instructor_id and c.archived_at is null)));
$$;

-- O aviso pelo id, para as funções de um aviso. Inexistente ou de academia da qual quem chama não
-- é da equipe: alert_not_found (o UUID de outra academia não se revela). O papel e o escopo são
-- conferidos na RPC (require_role e alert_visible).
create function private.alert_row(p_alert_id uuid, p_lock boolean)
returns public.alerts
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if p_lock then
    select * into v_alert from public.alerts a where a.id = p_alert_id for update;
  else
    select * into v_alert from public.alerts a where a.id = p_alert_id;
  end if;
  if not found or not private.is_academy_member(v_alert.academy_id) then raise exception 'alert_not_found'; end if;
  return v_alert;
end;
$$;

create function private.alert_visible(p_alert public.alerts)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_viewer record;
begin
  select * into v_viewer from private.alert_viewer(p_alert.academy_id);
  if not found then return false; end if;
  return private.alert_in_scope(p_alert.kind, p_alert.student_id, v_viewer.role, v_viewer.kinds,
                                v_viewer.instructor_id, private.today_in(p_alert.academy_id));
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Contato do aviso (regra 6): adulto → ele; menor → o responsável legal. Sem dado nenhum
-- quando "não quer mensagens".
-- -----------------------------------------------------------------------------
create function private.alert_student_contact(p_student_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_g public.guardians;
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then return null; end if;
  if not private.is_minor(v_s.birth_date, v_s.academy_id) then
    return jsonb_build_object(
      'target', 'student', 'name', v_s.full_name,
      'phone', case when not v_s.contact_opt_out then v_s.phone end,
      'whatsapp_allowed', not v_s.contact_opt_out and v_s.phone is not null,
      'blocked_reason', case when v_s.contact_opt_out then 'opt_out' when v_s.phone is null then 'no_phone' end);
  end if;

  -- Menor: o responsável LEGAL (o que pode receber primeiro; depois o que tem telefone).
  select g.* into v_g
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
  where sg.student_id = p_student_id and sg.is_legal_guardian
  order by (g.phone is not null and not g.contact_opt_out) desc, (g.phone is not null) desc, sg.linked_at, g.id
  limit 1;
  if not found then
    return jsonb_build_object('target', 'guardian', 'name', null, 'phone', null, 'whatsapp_allowed', false,
                              'blocked_reason', 'no_legal_guardian');
  end if;
  if v_s.contact_opt_out or v_g.contact_opt_out then
    return jsonb_build_object('target', 'guardian', 'name', v_g.full_name, 'phone', null, 'whatsapp_allowed', false,
                              'blocked_reason', 'opt_out');
  end if;
  return jsonb_build_object(
    'target', 'guardian', 'name', v_g.full_name, 'phone', v_g.phone,
    'whatsapp_allowed', v_g.phone is not null,
    'blocked_reason', case when v_g.phone is null then 'no_phone' end);
end;
$$;

create function private.alert_contact(p_alert public.alerts)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_lead public.leads;
begin
  if p_alert.kind in ('absence_short', 'absence_long', 'invoice_overdue') then
    return private.alert_student_contact(p_alert.student_id);
  elsif p_alert.kind = 'lead_unattended' then
    select * into v_lead from public.leads l where l.id = p_alert.subject_id and l.academy_id = p_alert.academy_id;
    if not found or v_lead.anonymized_at is not null then return null; end if;
    return jsonb_build_object('target', null, 'name', v_lead.full_name, 'phone', v_lead.phone,
                              'whatsapp_allowed', v_lead.phone is not null,
                              'blocked_reason', case when v_lead.phone is null then 'no_phone' end);
  end if;
  return null;
end;
$$;

-- Nome do assunto (aluno, interessado ou turma) e os campos calculados na hora (dias e horas).
create function private.alert_subject_name(p_alert public.alerts)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_alert.subject_type = 'lead' then
      (select l.full_name from public.leads l where l.id = p_alert.subject_id and l.academy_id = p_alert.academy_id)
    when p_alert.subject_type = 'class' then
      (select c.name from public.classes c where c.id = p_alert.subject_id and c.academy_id = p_alert.academy_id)
    else
      (select s.full_name from public.students s where s.id = p_alert.student_id and s.academy_id = p_alert.academy_id)
  end;
$$;

create function private.alert_live_details(p_alert public.alerts, p_today date, p_now timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
  select p_alert.details || case
    when p_alert.kind in ('absence_short', 'absence_long') then
      jsonb_build_object('days', p_today - (p_alert.details ->> 'last_present_on')::date)
    when p_alert.kind = 'invoice_overdue' then
      jsonb_build_object('days', p_today - (p_alert.details ->> 'due_on')::date)
    when p_alert.kind = 'lead_unattended' then
      jsonb_build_object('hours', floor(extract(epoch from (p_now - (p_alert.details ->> 'created_at')::timestamptz)) / 3600)::integer)
    when p_alert.kind = 'certificate_pending' then
      jsonb_build_object('days', p_today - (p_alert.details ->> 'graduated_on')::date)
    else '{}'::jsonb
  end;
$$;

-- -----------------------------------------------------------------------------
-- 8. A atualização (D-S8-1). O núcleo recebe "hoje" e "agora" (relógio fixo nos testes); a
-- função pública confere o papel, a trava de 10 minutos e a trava consultiva por academia.
-- -----------------------------------------------------------------------------
-- Fecha um aviso aberto ou silenciado com a evidência. Com ação registrada: done; sem: resolved;
-- assunto que deixou de existir: expired. Devolve se fechou (pode ter sido dispensado no meio).
create function private.close_alert(p_alert_id uuid, p_reason text, p_evidence jsonb, p_expired boolean, p_now timestamptz)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  update public.alerts a set
    status = case when p_expired then 'expired'
                  when exists (select 1 from public.alert_events e where e.alert_id = a.id and e.kind = 'action') then 'done'
                  else 'resolved' end,
    snoozed_until = null, closed_at = p_now, close_reason = p_reason, evidence = p_evidence
  where a.id = p_alert_id and a.status in ('open', 'snoozed')
  returning a.academy_id into v_academy;
  if not found then return false; end if;
  insert into public.alert_events (academy_id, alert_id, kind, reason, evidence, created_at)
  values (v_academy, p_alert_id, 'auto_close', p_reason, p_evidence, p_now);
  return true;
end;
$$;

create function private.refresh_alerts_core(p_academy_id uuid, p_today date, p_now timestamptz, p_graduation boolean)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.alert_settings;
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
begin
  insert into public.alert_settings (academy_id) values (p_academy_id) on conflict do nothing;
  select * into v_s from public.alert_settings s where s.academy_id = p_academy_id;
  v_from := p_today - v_s.class_low_weeks * 7 + 1;

  -- 1. Silêncio vencido: volta para a lista.
  update public.alerts a set status = 'open', snoozed_until = null
  where a.academy_id = p_academy_id and a.status = 'snoozed' and a.snoozed_until <= p_today;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 2. As condições de hoje, de todos os tipos (os desligados também: o aviso aberto de um tipo
  -- desligado só fecha quando a condição acaba). can_open = o tipo está ligado.
  if to_regclass('pg_temp.alert_conditions') is null then
    create temporary table alert_conditions (
      kind text not null, dedupe_key text primary key, subject_type text not null, subject_id uuid not null,
      student_id uuid, details jsonb not null, can_open boolean not null
    ) on commit drop;
  else
    truncate pg_temp.alert_conditions;
  end if;

  -- Sem treinar e possível abandono: aluno ATIVO, não arquivado, que já treinou (afastado,
  -- inativo, cancelado, arquivado e experimental não geram). Dias de calendário desde a última
  -- presença em aula não cancelada, no fuso da academia.
  insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
  select x.kind, 'absence:' || s.id || ':' || lp.last_on, 'student', s.id, s.id,
         jsonb_build_object('last_present_on', lp.last_on), x.kind = any (v_s.enabled_kinds)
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
    select case when p_today - lp.last_on >= v_s.absence_long_days and 'absence_long' = any (v_s.enabled_kinds)
                then 'absence_long' else 'absence_short' end as kind
  ) x
  where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
    and p_today - lp.last_on >= v_s.absence_short_days;

  -- Mensalidade vencida: fatura aberta (ou parcial) vencida há N dias.
  insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
  select 'invoice_overdue', 'invoice_overdue:' || i.id, 'invoice', i.id, i.student_id,
         jsonb_build_object('competence', i.competence, 'due_on', i.due_on, 'amount_cents', i.amount_cents - i.paid_cents),
         'invoice_overdue' = any (v_s.enabled_kinds)
  from public.invoices i
  where i.academy_id = p_academy_id and i.status in ('open', 'partial')
    and i.due_on <= p_today - v_s.invoice_overdue_days;

  -- Interessado sem atendimento: lead "novo" há N horas (fora da quarentena e não anonimizado).
  insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
  select 'lead_unattended', 'lead_unattended:' || l.id, 'lead', l.id, null,
         jsonb_build_object('source', l.source, 'created_at', l.created_at),
         'lead_unattended' = any (v_s.enabled_kinds)
  from public.leads l
  where l.academy_id = p_academy_id and l.stage = 'new' and not l.suspected_spam and l.anonymized_at is null
    and l.created_at <= p_now - make_interval(hours => v_s.lead_unattended_hours);

  -- Pronto para avaliação: o cálculo da Sprint 04 (situation 'ready'). Um aviso por aluno e passo
  -- atual (a graduação do student_ranks). É o passo caro (o cálculo da Sprint 04 aluno por aluno):
  -- roda na primeira atualização do dia (p_graduation; em produção, a rodada da madrugada), quando o
  -- dono força ou quando as configurações mudam, e só com o tipo ligado ou com aviso aberto dele.
  -- Nas outras, o aviso aberto só fecha se o aluno graduou (o passo atual mudou).
  v_grad := p_graduation and ('graduation_ready' = any (v_s.enabled_kinds) or exists (
    select 1 from public.alerts a where a.academy_id = p_academy_id and a.kind = 'graduation_ready'
      and a.status in ('open', 'snoozed')));
  if v_grad then
    insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
    select 'graduation_ready', 'graduation_ready:' || e.student_id || ':' || r.graduation_id, 'student',
           e.student_id, e.student_id,
           jsonb_build_object('rank_graduation_id', r.graduation_id,
             'steps', jsonb_agg(jsonb_build_object('step_kind', e.step_kind, 'belt', e.target_belt, 'degree', e.target_degree)
                                order by e.step_kind, e.target_degree)),
           'graduation_ready' = any (v_s.enabled_kinds)
    from private.graduation_eligibility_rows(p_academy_id, null, p_today) e
    join public.student_ranks r on r.student_id = e.student_id
    where e.situation = 'ready'
    group by e.student_id, r.graduation_id;
  end if;

  -- Certificado pendente: graduação certificável (a regra da 06a), sem certificado ativo, há N dias.
  -- Só as dos últimos 90 dias abrem aviso (as antigas, de antes do app, não viram uma enxurrada).
  insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
  select 'certificate_pending', 'certificate_pending:' || g.id, 'graduation', g.id, g.student_id,
         jsonb_build_object('graduated_on', g.graduated_on, 'belt', l.belt, 'degree', g.degree),
         'certificate_pending' = any (v_s.enabled_kinds)
  from public.graduations g
  join public.belt_levels l on l.id = g.level_id
  where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
    and g.graduated_on <= p_today - v_s.certificate_pending_days and g.graduated_on > p_today - 90
    and not exists (select 1 from public.certificates c where c.graduation_id = g.id and c.revoked_at is null)
    and private.graduation_certifiable(g.id);

  -- Turma com baixa frequência: frequência (a regra da Sprint 03) abaixo do limite nas últimas N
  -- semanas, com pelo menos 4 aulas não canceladas.
  insert into pg_temp.alert_conditions (kind, dedupe_key, subject_type, subject_id, student_id, details, can_open)
  select 'class_low_attendance', 'class_low_attendance:' || c.id, 'class', c.id, null,
         jsonb_build_object('rate', st.rate, 'sessions', st.sessions, 'window_start', v_from, 'window_end', p_today),
         'class_low_attendance' = any (v_s.enabled_kinds)
  from public.classes c
  cross join lateral (
    select count(distinct cs.id)::integer as sessions,
           private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                   (count(a.student_id) filter (where a.status = 'absent'))::integer) as rate
    from public.class_sessions cs
    left join public.attendance a on a.session_id = cs.id
    where cs.class_id = c.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today
  ) st
  where c.academy_id = p_academy_id and c.archived_at is null and st.sessions >= 4 and st.rate < v_s.class_low_rate;

  -- 3. Abre o que falta (um por chave; corrida com outra sessão: o índice único decide).
  with opened as (
    insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details, opened_at)
    select p_academy_id, c.kind, c.subject_type, c.subject_id, c.student_id, c.dedupe_key, c.details, p_now
    from pg_temp.alert_conditions c
    where c.can_open
    on conflict (academy_id, dedupe_key) do nothing
    returning id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, o.id, 'opened', p_now from opened o;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 4. Reabre o fechado sozinho cuja condição voltou (fatura com o pagamento estornado, certificado
  -- cancelado...). O dispensado NÃO volta: só um episódio novo.
  with reopened as (
    update public.alerts a set status = 'open', closed_at = null, close_reason = null, evidence = null,
                               kind = c.kind, details = a.details || c.details
    from pg_temp.alert_conditions c
    where a.academy_id = p_academy_id and a.dedupe_key = c.dedupe_key and c.can_open
      and a.status in ('done', 'resolved', 'expired')
    returning a.id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, r.id, 'reopen', p_now from reopened r;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 5. Atualiza os abertos: o leve vira "possível abandono" no MESMO aviso (o histórico fica) e os
  -- detalhes acompanham (saldo da fatura, frequência da turma).
  update public.alerts a set kind = v.new_kind, details = v.new_details
  from (
    select a2.id,
           case when a2.kind = 'absence_short' and c.kind = 'absence_long' then 'absence_long' else a2.kind end as new_kind,
           a2.details || c.details
             || case when a2.kind = 'absence_short' and c.kind = 'absence_long'
                     then jsonb_build_object('escalated_on', p_today) else '{}'::jsonb end as new_details
    from public.alerts a2
    join pg_temp.alert_conditions c on c.dedupe_key = a2.dedupe_key
    where a2.academy_id = p_academy_id and a2.status in ('open', 'snoozed')
  ) v
  where a.id = v.id and (a.kind, a.details) is distinct from (v.new_kind, v.new_details);
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 6. Fecha, com a evidência, o que saiu da condição. Sem motivo (o prazo mudou, a graduação
  -- passou dos 90 dias...), o aviso continua aberto.
  for v_alert in
    select a.* from public.alerts a
    where a.academy_id = p_academy_id and a.status in ('open', 'snoozed')
      and not exists (select 1 from pg_temp.alert_conditions c where c.dedupe_key = a.dedupe_key)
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
        if v_student.status <> 'active' or v_student.archived_at is not null then
          v_reason := 'student_status';
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id order by e.changed_at desc, e.id desc limit 1;
          v_evidence := jsonb_build_object('type', 'student_status', 'id', coalesce(v_text, v_student.id::text),
                                           'status', v_student.status, 'archived', v_student.archived_at is not null);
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
      select r.graduation_id into v_id from public.student_ranks r where r.student_id = v_alert.student_id;
      if v_id is not null and v_id::text is distinct from (v_alert.details ->> 'rank_graduation_id') then
        v_reason := 'graduated';
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_id);
      else
        v_reason := 'not_eligible';
        v_evidence := jsonb_build_object('type', 'eligibility', 'id', v_alert.student_id, 'on', p_today);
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
        v_reason := 'class_recovered';
        v_evidence := jsonb_build_object('type', 'class_rate', 'id', v_class.id, 'rate', v_rate, 'sessions', v_sessions,
                                         'window_start', v_from, 'window_end', p_today);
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
-- 9. RPCs
-- -----------------------------------------------------------------------------
-- Abre e fecha avisos (idempotente). Qualquer membro ativo; sem p_force, sai (0) se a última
-- atualização tem menos de 10 minutos; p_force só o dono. Trava consultiva por academia: duas abas
-- ou duas rotinas ao mesmo tempo esperam uma pela outra (e a segunda vê a primeira e sai).
create function public.refresh_academy_alerts(p_academy_id uuid, p_force boolean default false)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_last timestamptz;
  v_changes integer;
  v_today date;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if coalesce(p_force, false) and v_role <> 'owner' then raise exception 'forbidden'; end if;

  select s.last_refreshed_at into v_last from public.alert_settings s where s.academy_id = p_academy_id;
  if not coalesce(p_force, false) and v_last is not null and v_last > now() - interval '10 minutes' then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('alerts:' || p_academy_id::text, 0));
  -- Outra sessão pode ter terminado enquanto esta esperava.
  select s.last_refreshed_at into v_last from public.alert_settings s where s.academy_id = p_academy_id;
  if not coalesce(p_force, false) and v_last is not null and v_last > now() - interval '10 minutes' then
    return 0;
  end if;

  v_today := private.today_in(p_academy_id);
  -- A elegibilidade (o passo caro) roda na primeira atualização do dia, quando o dono força ou
  -- depois de mudar as configurações (save_alert_settings zera last_refreshed_at).
  v_changes := private.refresh_alerts_core(p_academy_id, v_today, now(),
    coalesce(p_force, false) or v_last is null
    or (v_last at time zone private.academy_timezone(p_academy_id))::date < v_today);
  update public.alert_settings s set last_refreshed_at = now() where s.academy_id = p_academy_id;
  return v_changes;
end;
$$;

-- Avisos abertos (e, se pedido, os silenciados) que o papel vê, o mais antigo primeiro.
-- p_subject_id: o assunto ou o aluno do aviso (ficha do aluno traz também as mensalidades dele).
create function public.list_alerts(p_academy_id uuid, p_kind text default null, p_subject_id uuid default null,
                                   p_include_snoozed boolean default false)
returns table (
  id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text,
  opened_at timestamptz, snoozed_until date, details jsonb, contact jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_viewer record;
  v_today date;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  v_today := private.today_in(p_academy_id);
  return query
  select a.id, a.kind,
         case when a.status = 'snoozed' and a.snoozed_until <= v_today then 'open' else a.status end,
         a.subject_type, a.subject_id, a.student_id, private.alert_subject_name(a), a.opened_at,
         case when a.status = 'snoozed' and a.snoozed_until > v_today then a.snoozed_until end,
         private.alert_live_details(a, v_today, now()), private.alert_contact(a)
  from public.alerts a
  where a.academy_id = p_academy_id
    and (a.status = 'open' or (a.status = 'snoozed' and (coalesce(p_include_snoozed, false) or a.snoozed_until <= v_today)))
    and (p_kind is null or a.kind = p_kind)
    and (p_subject_id is null or a.subject_id = p_subject_id or a.student_id = p_subject_id)
    and private.alert_in_scope(a.kind, a.student_id, v_viewer.role, v_viewer.kinds, v_viewer.instructor_id, v_today)
  order by a.opened_at, a.id;
end;
$$;

-- Contador do menu: abertos por tipo que o papel vê (todos os tipos dele, com zero).
create function public.alert_counts(p_academy_id uuid)
returns table (kind text, open_count integer)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_viewer record;
  v_today date;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  v_today := private.today_in(p_academy_id);
  return query
  select k.kind, (
    select count(*)::integer from public.alerts a
    where a.academy_id = p_academy_id and a.kind = k.kind
      and (a.status = 'open' or (a.status = 'snoozed' and a.snoozed_until <= v_today))
      and private.alert_in_scope(a.kind, a.student_id, v_viewer.role, v_viewer.kinds, v_viewer.instructor_id, v_today))
  from unnest(v_viewer.kinds) with ordinality as k(kind, position)
  order by k.position;
end;
$$;

-- Um aviso, aberto ou fechado (cabeçalho do histórico): situação, fechamento e evidência.
create function public.get_alert(p_alert_id uuid)
returns table (
  id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text,
  opened_at timestamptz, snoozed_until date, details jsonb, contact jsonb, closed_at timestamptz,
  close_reason text, evidence jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_alert public.alerts;
  v_today date;
begin
  v_alert := private.alert_row(p_alert_id, false);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  v_today := private.today_in(v_alert.academy_id);
  return query select v_alert.id, v_alert.kind,
    case when v_alert.status = 'snoozed' and v_alert.snoozed_until <= v_today then 'open' else v_alert.status end,
    v_alert.subject_type, v_alert.subject_id, v_alert.student_id, private.alert_subject_name(v_alert), v_alert.opened_at,
    case when v_alert.status = 'snoozed' and v_alert.snoozed_until > v_today then v_alert.snoozed_until end,
    private.alert_live_details(v_alert, v_today, now()),
    case when v_alert.status in ('open', 'snoozed') then private.alert_contact(v_alert) end,
    v_alert.closed_at, v_alert.close_reason, v_alert.evidence;
end;
$$;

-- Histórico do aviso: abertura, cada ação, silêncio, dispensa, reabertura e fechamento (com a
-- evidência). Quem não vê o aviso recebe alert_not_found.
create function public.alert_history(p_alert_id uuid)
returns table (
  id uuid, kind text, channel text, outcome text, reason text, note text, snoozed_until date, actor_name text,
  created_at timestamptz, evidence jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_alert public.alerts;
begin
  v_alert := private.alert_row(p_alert_id, false);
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

-- Registra a ação (canal e resultado da lista, nota curta). O silenciado volta a aberto; o aviso
-- só fica "done" quando a condição acabar (no fechamento automático).
create function public.act_on_alert(p_alert_id uuid, p_channel text, p_outcome text, p_note text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_note text := nullif(btrim(p_note), '');
  v_id uuid;
begin
  v_alert := private.alert_row(p_alert_id, true);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;
  if p_channel is null or p_channel not in ('whatsapp', 'phone', 'in_person', 'other')
     or p_outcome is null or p_outcome not in ('reached', 'no_answer', 'left_message')
     or char_length(v_note) > 300 or private.has_unsafe_text(v_note, true) then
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

-- Silencia até uma data: amanhã até 30 dias a partir de hoje (fuso da academia).
create function public.snooze_alert(p_alert_id uuid, p_until date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_today date;
begin
  v_alert := private.alert_row(p_alert_id, true);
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

-- Dispensa com motivo da lista fechada; "other" exige nota. Some até o próximo episódio.
create function public.dismiss_alert(p_alert_id uuid, p_reason text, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alert public.alerts;
  v_note text := nullif(btrim(p_note), '');
begin
  v_alert := private.alert_row(p_alert_id, true);
  perform private.require_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;
  if p_reason is null or p_reason not in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
     or (p_reason = 'other' and v_note is null)
     or char_length(v_note) > 300 or private.has_unsafe_text(v_note, true) then
    raise exception 'alert_invalid_reason';
  end if;
  update public.alerts a set status = 'dismissed', snoozed_until = null, closed_at = now(), close_reason = p_reason
  where a.id = v_alert.id;
  insert into public.alert_events (academy_id, alert_id, kind, reason, note, actor_id)
  values (v_alert.academy_id, v_alert.id, 'dismiss', p_reason, v_note, (select auth.uid()));
end;
$$;

-- Prazos, sinais ligados e início do piloto (só o dono). Chaves fora da lista, tipos errados e
-- valores fora da faixa: alert_settings_invalid. Chave ausente mantém o valor atual.
create function public.save_alert_settings(p_academy_id uuid, p_settings jsonb)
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
    -- Prazo novo vale já na próxima abertura da página.
    last_refreshed_at = null,
    updated_by = (select auth.uid()), updated_at = now()
  where s.academy_id = p_academy_id;
end;
$$;

-- Modelo de mensagem (só o dono): até 500 caracteres, sem caractere de controle além da quebra de
-- linha; cada gravação sobe a versão; corpo vazio volta ao texto padrão do app (apaga a linha).
create function public.save_message_template(p_academy_id uuid, p_kind text, p_body text)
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
  if char_length(v_body) > 500 or private.has_unsafe_text(v_body, true) then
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

-- "Não quer mensagens" do aluno ou do responsável (dono e admin). Auditado pelo audit_row das
-- tabelas. Repetir o valor não grava nada.
create function public.set_contact_opt_out(p_subject_type text, p_subject_id uuid, p_value boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if p_subject_type is null or p_subject_type not in ('student', 'guardian') or p_value is null then
    raise exception 'invalid_kind';
  end if;
  if p_subject_type = 'student' then
    select s.academy_id into v_academy from public.students s where s.id = p_subject_id;
  else
    select g.academy_id into v_academy from public.guardians g where g.id = p_subject_id;
  end if;
  if v_academy is null or not private.is_academy_member(v_academy) then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin']::public.academy_role[]);
  if p_subject_type = 'student' then
    update public.students s set contact_opt_out = p_value
    where s.id = p_subject_id and s.contact_opt_out is distinct from p_value;
  else
    update public.guardians g set contact_opt_out = p_value
    where g.id = p_subject_id and g.contact_opt_out is distinct from p_value;
  end if;
end;
$$;

-- Guarda (D-S8-13): avisos fechados há mais de 13 meses saem, com o histórico (cascata). Só a
-- chave de serviço (e o pg_cron, em produção).
create function public.purge_old_alerts()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.alerts a
  where a.status not in ('open', 'snoozed') and a.closed_at < now() - interval '13 months';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Histórico de alterações (06b): as tabelas e colunas novas no mapa. alerts e alert_events
-- ficam fora (são o próprio registro; sem gatilho de auditoria).
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('alert_settings', 'settings', 'Configurações de ações', 'as configurações de ações'),
  ('message_templates', 'settings', 'Modelo de mensagem', 'um modelo de mensagem');

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('students', 'contact_opt_out', 'Não quer mensagens', true, true, 'bool', null),
  ('guardians', 'contact_opt_out', 'Não quer mensagens', true, true, 'bool', null),
  -- alert_settings
  ('alert_settings', 'academy_id', 'Academia', false, false, 'text', null),
  ('alert_settings', 'absence_short_days', 'Dias sem treinar (aviso leve)', true, true, 'number', null),
  ('alert_settings', 'absence_long_days', 'Dias sem treinar (possível abandono)', true, true, 'number', null),
  ('alert_settings', 'invoice_overdue_days', 'Dias de mensalidade vencida', true, true, 'number', null),
  ('alert_settings', 'lead_unattended_hours', 'Horas de interessado sem atendimento', true, true, 'number', null),
  ('alert_settings', 'certificate_pending_days', 'Dias de certificado pendente', true, true, 'number', null),
  ('alert_settings', 'class_low_rate', 'Frequência mínima da turma (%)', true, true, 'number', null),
  ('alert_settings', 'class_low_weeks', 'Semanas da frequência da turma', true, true, 'number', null),
  ('alert_settings', 'enabled_kinds', 'Sinais ligados', false, true, 'text', null),
  ('alert_settings', 'pilot_started_on', 'Início do piloto', true, true, 'date', null),
  ('alert_settings', 'last_refreshed_at', 'Última atualização dos avisos', false, false, 'datetime', null),
  ('alert_settings', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('alert_settings', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- message_templates
  ('message_templates', 'academy_id', 'Academia', false, false, 'text', null),
  ('message_templates', 'kind', 'Tipo de aviso', true, true, 'enum', 'message_template_kind'),
  ('message_templates', 'body', 'Texto', true, true, 'text', null),
  ('message_templates', 'version', 'Versão', true, true, 'number', null),
  ('message_templates', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('message_templates', 'updated_at', 'Atualizado em', false, false, 'datetime', null);

insert into private.audit_value_labels (domain, value, label) values
  ('message_template_kind', 'absence_short', 'Sem treinar'),
  ('message_template_kind', 'absence_long', 'Possível abandono'),
  ('message_template_kind', 'invoice_overdue', 'Mensalidade vencida'),
  ('message_template_kind', 'lead_unattended', 'Interessado sem atendimento');

-- -----------------------------------------------------------------------------
-- 11. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- purge_old_alerts só pela chave de serviço; as funções privadas, por ninguém da API.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function public.purge_old_alerts() from authenticated;
grant execute on function public.purge_old_alerts() to service_role;

revoke execute on function
  private.graduation_eligibility_rows(uuid, uuid, date),
  private.alert_kinds_for(public.academy_role, boolean),
  private.alert_viewer(uuid),
  private.alert_in_scope(text, uuid, public.academy_role, text[], uuid, date),
  private.alert_row(uuid, boolean),
  private.alert_visible(public.alerts),
  private.alert_student_contact(uuid),
  private.alert_contact(public.alerts),
  private.alert_subject_name(public.alerts),
  private.alert_live_details(public.alerts, date, timestamptz),
  private.close_alert(uuid, text, jsonb, boolean, timestamptz),
  private.refresh_alerts_core(uuid, date, timestamptz, boolean),
  private.alert_events_guard(),
  private.init_alert_settings()
from authenticated;

grant execute on function
  public.graduation_eligibility(uuid, uuid, date),
  public.refresh_academy_alerts(uuid, boolean),
  public.list_alerts(uuid, text, uuid, boolean),
  public.alert_counts(uuid),
  public.get_alert(uuid),
  public.alert_history(uuid),
  public.act_on_alert(uuid, text, text, text),
  public.snooze_alert(uuid, date),
  public.dismiss_alert(uuid, text, text),
  public.save_alert_settings(uuid, jsonb),
  public.save_message_template(uuid, text, text),
  public.set_contact_opt_out(text, uuid, boolean)
to authenticated;
