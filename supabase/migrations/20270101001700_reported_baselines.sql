-- =============================================================================
-- BeltFlow — Sprint 12: os números de antes (docs/sprints/SPRINT_12_PLAN.md, D-S12-1 a D-S12-3)
--
-- Numa academia nova, a coluna "Antes do BeltFlow" dos Resultados fica vazia: o banco não tem nada de antes. O dono
-- ou o administrador copia aqui os números que a academia já tinha (a folha da conversa com o mestre).
--
-- Uma linha por academia. É o que a academia INFORMOU: nunca entra em academy_results nem muda um número medido; a
-- tela mostra os dois separados. Tudo é opcional, mas pelo menos um número. As regras moram nos CHECKs da tabela, e
-- a função só troca o erro deles pela chave do app.
--
-- Não destrutiva: uma tabela e duas funções novas; a exportação e a exclusão da academia recriadas com ela, e o
-- número do Histórico recriado para mostrar a casa decimal com vírgula.
-- =============================================================================

create table public.reported_baselines (
  academy_id          uuid primary key references public.academies (id) on delete cascade,
  -- De quando são os números e de onde saíram, nas palavras de quem informou.
  period              text,
  source              text,
  attendance_rate     numeric(4,1),
  -- Inadimplência: a porcentagem OU quantas venceram sem pagamento, de quantas venceram.
  delinquency_rate    numeric(4,1),
  overdue_count       integer,
  due_count           integer,
  new_enrollments     integer,
  -- Retenção aproximada: quem saiu no mês, dos ativos.
  active_students     integer,
  left_students       integer,
  -- Horas de administração por semana, antes e depois. O app não mede tempo: as duas são digitadas.
  admin_hours         numeric(4,1),
  admin_hours_now     numeric(4,1),
  admin_hours_now_on  date,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint reported_baselines_period check (period = btrim(period) and char_length(period) between 1 and 60 and period !~ '[[:cntrl:]]'),
  constraint reported_baselines_source check (source = btrim(source) and char_length(source) between 1 and 120 and source !~ '[[:cntrl:]]'),
  constraint reported_baselines_attendance check (attendance_rate between 0 and 100),
  constraint reported_baselines_delinquency check (delinquency_rate between 0 and 100),
  constraint reported_baselines_counts check (due_count between 1 and 100000 and overdue_count between 0 and due_count),
  constraint reported_baselines_counts_pair check ((overdue_count is null) = (due_count is null)),
  constraint reported_baselines_one_way check (delinquency_rate is null or due_count is null),
  constraint reported_baselines_enrollments check (new_enrollments between 0 and 100000),
  constraint reported_baselines_active check (active_students between 1 and 100000),
  constraint reported_baselines_left check (left_students between 0 and active_students),
  constraint reported_baselines_left_needs_active check (left_students is null or active_students is not null),
  constraint reported_baselines_hours check (admin_hours between 0 and 168),
  constraint reported_baselines_hours_now check (admin_hours_now between 0 and 168),
  constraint reported_baselines_hours_now_on check ((admin_hours_now is null) = (admin_hours_now_on is null)),
  constraint reported_baselines_something check (num_nonnulls(attendance_rate, delinquency_rate, due_count, new_enrollments,
    active_students, admin_hours, admin_hours_now) > 0)
);
comment on table public.reported_baselines is
  'Os números de antes do BeltFlow informados pela academia (Sprint 12). Uma linha por academia; nunca se mistura com o '
  'que o app mediu. SELECT de dono e admin; escrita só por save_reported_baseline e clear_reported_baseline.';

create trigger reported_baselines_audit after insert or update or delete on public.reported_baselines
  for each row execute function private.audit_row();

alter table public.reported_baselines enable row level security;
revoke all on public.reported_baselines from public, anon, authenticated, service_role;
grant select on public.reported_baselines to authenticated;
create policy reported_baselines_select on public.reported_baselines for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- Escrita
-- -----------------------------------------------------------------------------
-- p_seen_at: o updated_at da folha que a pessoa abriu (nulo: estava vazia). Se outra pessoa gravou ou apagou nesse
-- meio-tempo, nada muda: a folha é gravada inteira, e a de quem chega depois apagaria a da outra sem avisar.
create function public.save_reported_baseline(
  p_academy_id uuid, p_period text default null, p_source text default null, p_attendance_rate numeric default null,
  p_delinquency_rate numeric default null, p_overdue_count integer default null, p_due_count integer default null,
  p_new_enrollments integer default null, p_active_students integer default null, p_left_students integer default null,
  p_admin_hours numeric default null, p_admin_hours_now numeric default null,
  p_seen_at timestamptz default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_updated_at timestamptz;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if num_nonnulls(p_attendance_rate, p_delinquency_rate, p_overdue_count, p_due_count, p_new_enrollments,
                  p_active_students, p_left_students, p_admin_hours, p_admin_hours_now) = 0 then
    raise exception 'baseline_empty';
  end if;
  -- Uma gravação de cada vez por academia: sem linha ainda, não há o que travar com FOR UPDATE.
  perform pg_advisory_xact_lock(hashtextextended('reported_baseline:' || p_academy_id::text, 0));
  select rb.updated_at into v_updated_at from public.reported_baselines rb where rb.academy_id = p_academy_id for update;
  if v_updated_at is distinct from p_seen_at then raise exception 'baseline_changed'; end if;
  begin
    insert into public.reported_baselines as rb (academy_id, period, source, attendance_rate, delinquency_rate,
      overdue_count, due_count, new_enrollments, active_students, left_students, admin_hours, admin_hours_now,
      admin_hours_now_on, updated_by)
    values (p_academy_id, nullif(btrim(p_period), ''), nullif(btrim(p_source), ''), p_attendance_rate, p_delinquency_rate,
      p_overdue_count, p_due_count, p_new_enrollments, p_active_students, p_left_students, p_admin_hours, p_admin_hours_now,
      case when p_admin_hours_now is not null then private.today_in(p_academy_id) end, (select auth.uid()))
    on conflict (academy_id) do update set
      period = excluded.period, source = excluded.source, attendance_rate = excluded.attendance_rate,
      delinquency_rate = excluded.delinquency_rate, overdue_count = excluded.overdue_count, due_count = excluded.due_count,
      new_enrollments = excluded.new_enrollments, active_students = excluded.active_students,
      left_students = excluded.left_students, admin_hours = excluded.admin_hours, admin_hours_now = excluded.admin_hours_now,
      -- A data é a da medida: corrigir outro campo não a faz parecer nova.
      admin_hours_now_on = case when excluded.admin_hours_now = rb.admin_hours_now then rb.admin_hours_now_on
                                else excluded.admin_hours_now_on end,
      updated_by = excluded.updated_by, updated_at = now();
  exception when check_violation or numeric_value_out_of_range then
    raise exception 'baseline_invalid';
  end;
end;
$$;

create function public.clear_reported_baseline(p_academy_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  delete from public.reported_baselines rb where rb.academy_id = p_academy_id;
end;
$$;

revoke all on function public.save_reported_baseline(uuid, text, text, numeric, numeric, integer, integer, integer, integer, integer, numeric, numeric, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.save_reported_baseline(uuid, text, text, numeric, numeric, integer, integer, integer, integer, integer, numeric, numeric, timestamptz)
  to authenticated;
revoke all on function public.clear_reported_baseline(uuid) from public, anon, authenticated, service_role;
grant execute on function public.clear_reported_baseline(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Histórico de alterações
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('reported_baselines', 'settings', 'Números de antes', 'os números de antes do BeltFlow');

create or replace function private.audit_format(p_value jsonb, p_format text, p_domain text, p_tz text)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_text text;
  v_cents numeric;
  v_money text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  v_text := p_value #>> '{}';
  case p_format
    when 'money' then
      v_cents := v_text::numeric;
      v_money := to_char(abs(v_cents) / 100.0, 'FM999,999,999,990.00');
      return case when v_cents < 0 then '-' else '' end
             || 'R$ ' || translate(v_money, ',.', '.,');
    -- Sprint 12: os primeiros números com casa decimal no Histórico (62,5).
    when 'number' then return translate(v_text, '.', ',');
    when 'date' then return to_char(v_text::date, 'DD/MM/YYYY');
    when 'month' then return to_char(v_text::date, 'MM/YYYY');
    when 'datetime' then return to_char(v_text::timestamptz at time zone p_tz, 'DD/MM/YYYY HH24:MI');
    when 'time' then return left(v_text, 5);
    when 'weekday' then
      return (array['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira',
                    'sexta-feira', 'sábado'])[v_text::int + 1];
    when 'bool' then return case when v_text::boolean then 'Sim' else 'Não' end;
    when 'enum' then
      return coalesce((select l.label from private.audit_value_labels l
                       where l.domain = p_domain and l.value = v_text), 'valor não reconhecido');
    when 'permissions' then
      return coalesce((select string_agg(case x when 'graduation.approve' then 'Aprova graduações' else 'valor não reconhecido' end, ', ' order by x)
                       from jsonb_array_elements_text(case when jsonb_typeof(p_value) = 'array' then p_value else '[]'::jsonb end) as t (x)),
                      'nenhuma');
    else
      return case when char_length(v_text) > 80 then left(v_text, 79) || '…' else v_text end;
  end case;
exception when others then
  -- Valor que não cabe no formato (mudança de tipo no futuro): melhor não mostrar do que errar.
  return null;
end;
$$;

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('reported_baselines', 'academy_id', 'Academia', false, false, 'text', null),
  ('reported_baselines', 'period', 'De quando são', false, true, 'text', null),
  ('reported_baselines', 'source', 'De onde saíram', false, true, 'text', null),
  ('reported_baselines', 'attendance_rate', 'Frequência (%)', true, true, 'number', null),
  ('reported_baselines', 'delinquency_rate', 'Inadimplência (%)', true, true, 'number', null),
  ('reported_baselines', 'overdue_count', 'Mensalidades vencidas sem pagamento', true, true, 'number', null),
  ('reported_baselines', 'due_count', 'Mensalidades que venceram', true, true, 'number', null),
  ('reported_baselines', 'new_enrollments', 'Matrículas novas por mês', true, true, 'number', null),
  ('reported_baselines', 'active_students', 'Alunos ativos', true, true, 'number', null),
  ('reported_baselines', 'left_students', 'Alunos que saíram por mês', true, true, 'number', null),
  ('reported_baselines', 'admin_hours', 'Horas de administração antes', true, true, 'number', null),
  ('reported_baselines', 'admin_hours_now', 'Horas de administração com o BeltFlow', true, true, 'number', null),
  ('reported_baselines', 'admin_hours_now_on', 'Horas com o BeltFlow informadas em', true, true, 'date', null),
  ('reported_baselines', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('reported_baselines', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('reported_baselines', 'updated_at', 'Atualizado em', false, false, 'datetime', null);

-- -----------------------------------------------------------------------------
-- Exportação e exclusão da academia (as mesmas funções, com a tabela nova)
-- -----------------------------------------------------------------------------
create or replace function public.export_academy_data(p_academy_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_unguarded_role(p_academy_id, array['owner']::public.academy_role[]);
  perform private.consume_rate_limit('data_export', p_academy_id, 3, interval '1 hour');
  insert into public.data_exports (academy_id, exported_by) values (p_academy_id, (select auth.uid()));

  select jsonb_build_object(
    'meta', (
      select jsonb_build_object('academy_name', a.name, 'academy_slug', a.slug, 'timezone', st.timezone,
                                'exported_at', now(), 'format_version', 1)
      from public.academies a left join public.academy_settings st on st.academy_id = a.id
      where a.id = p_academy_id),
    'students', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'registration_number', s.registration_number, 'full_name', s.full_name,
        'birth_date', s.birth_date, 'email', s.email, 'phone', s.phone, 'status', s.status,
        'enrolled_on', s.enrolled_on, 'declared_belt', s.declared_belt, 'declared_degree', s.declared_degree,
        'current_belt', r.belt, 'current_degree', r.degree, 'contact_opt_out', s.contact_opt_out,
        'data_notice_version', s.data_notice_version, 'data_notice_confirmed_at', s.data_notice_confirmed_at,
        'archived_at', s.archived_at, 'created_at', s.created_at)
        order by s.registration_number), '[]'::jsonb)
      from public.students s
      left join lateral (select sr.belt, sr.degree from public.student_ranks sr
                         where sr.student_id = s.id and sr.academy_id = p_academy_id
                         order by sr.last_graduated_on desc nulls last limit 1) r on true
      where s.academy_id = p_academy_id),
    'guardians', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'full_name', g.full_name, 'email', g.email, 'phone', g.phone,
        'contact_opt_out', g.contact_opt_out, 'created_at', g.created_at)
        order by g.full_name, g.id), '[]'::jsonb)
      from public.guardians g where g.academy_id = p_academy_id),
    'student_guardians', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'student_id', sg.student_id, 'guardian_id', sg.guardian_id, 'relationship', sg.relationship,
        'is_legal_guardian', sg.is_legal_guardian, 'linked_at', sg.linked_at, 'verified_at', sg.verified_at)
        order by sg.student_id, sg.guardian_id), '[]'::jsonb)
      from public.student_guardians sg where sg.academy_id = p_academy_id),
    'classes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'audience', c.audience, 'min_age', c.min_age, 'max_age', c.max_age,
        'capacity', c.capacity, 'default_instructor', i.full_name, 'archived_at', c.archived_at,
        'created_at', c.created_at,
        'schedules', (select coalesce(jsonb_agg(jsonb_build_object(
                        'weekday', cs.weekday, 'starts_at', to_char(cs.starts_at, 'HH24:MI'),
                        'duration_minutes', cs.duration_minutes, 'active', cs.active)
                        order by cs.weekday, cs.starts_at), '[]'::jsonb)
                      from public.class_schedules cs where cs.class_id = c.id and cs.academy_id = p_academy_id))
        order by c.name, c.id), '[]'::jsonb)
      from public.classes c
      left join public.instructors i on i.id = c.default_instructor_id and i.academy_id = p_academy_id
      where c.academy_id = p_academy_id),
    'attendance', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'session_id', se.id, 'session_date', se.session_date, 'class_id', se.class_id, 'class_name', c.name,
        'session_status', se.status, 'student_id', a.student_id, 'student_name', s.full_name,
        'status', a.status, 'drop_in', a.drop_in, 'recorded_at', a.recorded_at)
        order by se.session_date, se.starts_at, s.full_name, a.id), '[]'::jsonb)
      from public.attendance a
      join public.class_sessions se on se.id = a.session_id and se.academy_id = p_academy_id
      join public.classes c on c.id = se.class_id and c.academy_id = p_academy_id
      join public.students s on s.id = a.student_id and s.academy_id = p_academy_id
      where a.academy_id = p_academy_id),
    'graduations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', gr.id, 'student_id', gr.student_id, 'student_name', s.full_name, 'kind', gr.kind,
        'track', bs.track, 'belt', l.belt, 'degree', gr.degree, 'graduated_on', gr.graduated_on,
        'belt_since', gr.belt_since, 'approver_name', gr.approver_name, 'notes', gr.notes,
        'voided_at', gr.voided_at)
        order by s.full_name, gr.graduated_on, gr.approved_at), '[]'::jsonb)
      from public.graduations gr
      join public.students s on s.id = gr.student_id and s.academy_id = p_academy_id
      join public.belt_levels l on l.id = gr.level_id and l.academy_id = p_academy_id
      join public.belt_systems bs on bs.id = l.system_id and bs.academy_id = p_academy_id
      where gr.academy_id = p_academy_id),
    'invoices', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', iv.id, 'student_id', iv.student_id, 'student_name', s.full_name, 'plan_name', pl.name,
        'competence', iv.competence, 'due_on', iv.due_on, 'base_amount_cents', iv.base_amount_cents,
        'discount_cents', iv.discount_cents, 'amount_cents', iv.amount_cents, 'paid_cents', iv.paid_cents,
        'status', iv.status, 'cancel_reason', iv.cancel_reason, 'cancelled_at', iv.cancelled_at)
        order by iv.competence, s.full_name, iv.id), '[]'::jsonb)
      from public.invoices iv
      join public.students s on s.id = iv.student_id and s.academy_id = p_academy_id
      left join public.membership_plans pl on pl.id = iv.plan_id and pl.academy_id = p_academy_id
      where iv.academy_id = p_academy_id),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', py.id, 'invoice_id', py.invoice_id, 'student_id', iv.student_id, 'student_name', s.full_name,
        'amount_cents', py.amount_cents, 'paid_on', py.paid_on, 'method', py.method, 'reference', py.reference,
        'reversed_at', py.reversed_at, 'reversal_reason', py.reversal_reason)
        order by py.paid_on, py.recorded_at, py.id), '[]'::jsonb)
      from public.payments py
      join public.invoices iv on iv.id = py.invoice_id and iv.academy_id = p_academy_id
      join public.students s on s.id = iv.student_id and s.academy_id = p_academy_id
      where py.academy_id = p_academy_id),
    'certificates', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'number', ce.number, 'student_id', gr.student_id, 'student_name', s.full_name,
        'issued_on', (ce.issued_at at time zone private.academy_timezone(p_academy_id))::date,
        'kind', gr.kind, 'belt', l.belt, 'degree', gr.degree, 'graduated_on', gr.graduated_on,
        'revoked_at', ce.revoked_at)
        order by ce.issued_at, ce.number), '[]'::jsonb)
      from public.certificates ce
      join public.graduations gr on gr.id = ce.graduation_id and gr.academy_id = p_academy_id
      join public.students s on s.id = gr.student_id and s.academy_id = p_academy_id
      join public.belt_levels l on l.id = gr.level_id and l.academy_id = p_academy_id
      where ce.academy_id = p_academy_id),
    'leads', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', ld.id, 'full_name', ld.full_name, 'phone', ld.phone, 'email', ld.email, 'for_minor', ld.for_minor,
        'participant_first_name', ld.participant_first_name, 'participant_age', ld.participant_age,
        'class_name', c.name, 'preferred_period', ld.preferred_period, 'message', ld.message,
        'source', ld.source, 'stage', ld.stage, 'trial_on', ld.trial_on, 'lost_reason', ld.lost_reason,
        'consent_text_version', ld.consent_text_version, 'consent_at', ld.consent_at,
        'suspected_spam', ld.suspected_spam, 'converted_student_id', ld.converted_student_id,
        'anonymized_at', ld.anonymized_at, 'created_at', ld.created_at)
        order by ld.created_at, ld.id), '[]'::jsonb)
      from public.leads ld
      left join public.classes c on c.id = ld.class_id and c.academy_id = p_academy_id
      where ld.academy_id = p_academy_id),
    -- Sprint 12: os números que a academia informou, de antes do BeltFlow.
    'reported_baselines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period', rb.period, 'source', rb.source, 'attendance_rate', rb.attendance_rate,
        'delinquency_rate', rb.delinquency_rate, 'overdue_count', rb.overdue_count, 'due_count', rb.due_count,
        'new_enrollments', rb.new_enrollments, 'active_students', rb.active_students,
        'left_students', rb.left_students, 'admin_hours', rb.admin_hours, 'admin_hours_now', rb.admin_hours_now,
        'admin_hours_now_on', rb.admin_hours_now_on, 'updated_at', rb.updated_at)), '[]'::jsonb)
      from public.reported_baselines rb where rb.academy_id = p_academy_id)
  ) into v_result;
  return v_result;
end;
$$;

create or replace function private.erase_academy(p_academy_id uuid, p_confirm_slug text default null)
returns table (item text, affected bigint, note text)
language plpgsql set search_path = ''
as $$
declare
  -- Dos filhos para os pais. Tabela nova com academy_id entra aqui ou em v_keep: sem isso a função para (e o
  -- teste 64 também).
  v_tables constant text[] := array[
    'portal_invitations', 'alert_events', 'alerts', 'competition_results', 'competition_entries',
    'championships', 'payments', 'invoices', 'student_subscriptions', 'membership_plans', 'certificates',
    'certificate_counters', 'certificate_settings', 'student_ranks', 'graduations', 'belt_levels',
    'belt_systems', 'attendance_mark_clock', 'attendance', 'class_sessions', 'class_enrollments',
    'lead_events', 'leads', 'class_schedules', 'classes', 'student_notes', 'student_declared_belt_dates',
    'student_status_events', 'student_guardians', 'students', 'guardians', 'instructors',
    'academy_invitations', 'academy_memberships', 'academy_sites', 'alert_settings', 'message_templates',
    'onboarding_dismissals', 'support_messages', 'student_imports', 'data_exports', 'academy_counters',
    'reported_baselines'
  ];
  v_keep constant text[] := array['academy_settings', 'audit_logs', 'platform_subscriptions', 'platform_invoices',
    'platform_payments', 'platform_subscription_events'];
  v_academy public.academies;
  v_status text;
  v_accounts uuid[];
  v_free uuid[];
  v_table text;
  v_unknown text;
  v_folder record;
  v_report jsonb := jsonb_build_array();
  v_total bigint := 0;
  v_n bigint;
begin
  select * into v_academy from public.academies a where a.id = p_academy_id for update;
  if not found then
    raise exception using message = 'Nenhuma academia com este id.';
  end if;
  select s.stored_status into v_status from public.platform_subscriptions s where s.academy_id = p_academy_id for update;
  if v_status is distinct from 'cancelled' then
    raise exception using message = 'O contrato desta academia não está encerrado. Encerre em Plataforma, Assinaturas, antes de apagar.';
  end if;
  if p_confirm_slug is not null and p_confirm_slug <> v_academy.slug then
    raise exception using message = 'O endereço digitado não é o desta academia. Nada foi apagado.';
  end if;
  select string_agg(c.relname, ', ' order by c.relname) into v_unknown
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute t on t.attrelid = c.oid and t.attname = 'academy_id' and not t.attisdropped
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
    and not (n.nspname = 'public' and c.relname = any (v_tables || v_keep));
  if v_unknown is not null then
    raise exception using message = 'Tabela com dados de academia fora da lista desta função: ' || v_unknown || '. Nada foi apagado.';
  end if;

  begin
    v_accounts := array(
      select m.user_id from public.academy_memberships m where m.academy_id = p_academy_id
      union select s.profile_id from public.students s where s.academy_id = p_academy_id and s.profile_id is not null
      union select g.profile_id from public.guardians g where g.academy_id = p_academy_id and g.profile_id is not null
      union select i.accepted_by from public.academy_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      union select i.accepted_by from public.portal_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      -- Quem criou a conta pelo convite desta academia e nunca aceitou: só o e-mail liga os dois.
      union select u.id from auth.users u
      where lower(u.email) in (select lower(i.email) from public.academy_invitations i where i.academy_id = p_academy_id
                               union all select lower(i.email) from public.portal_invitations i where i.academy_id = p_academy_id));

    perform set_config('beltflow.academy_erasure', p_academy_id::text, true);
    for v_table in select t.name from unnest(v_tables) with ordinality t (name, position) order by t.position loop
      execute format('delete from public.%I t where t.academy_id = $1', v_table) using p_academy_id;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
      if v_n > 0 then
        v_report := v_report || jsonb_build_object('item', 'Apagado: ' || v_table, 'affected', v_n);
      end if;
    end loop;
    perform set_config('beltflow.academy_erasure', '', true);

    -- A linha de configurações fica (as telas da Plataforma contam com ela), sem os contatos.
    update public.academy_settings t set phone = null, city = null, state = null
    where t.academy_id = p_academy_id and coalesce(t.phone, t.city, t.state) is not null;
    delete from private.action_rate_limits r where r.key = p_academy_id;

    -- O Histórico por último: os gatilhos acabaram de copiar para lá tudo o que saiu. Fica o da assinatura.
    -- Fica também a linha que diz que a academia foi apagada, se a função já rodou antes.
    delete from public.audit_logs l
    where l.academy_id = p_academy_id and l.entity not like 'platform\_%'
      and not (l.entity = 'academies' and l.action = 'delete');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Apagado: audit_logs', 'affected', v_n,
      'note', 'O histórico de alterações, com as cópias que esta exclusão gerou.');
    if v_total > 0 then
      insert into public.audit_logs (academy_id, action, entity, entity_id)
      values (p_academy_id, 'delete', 'academies', p_academy_id::text);
    end if;

    -- Contas de login: a de quem usa o BeltFlow em outra academia, ou é da equipe BeltFlow, fica.
    v_free := array(select a.id from unnest(v_accounts) a (id) where private.account_uses(a.id) = 0 order by a.id);
    update public.profiles p set full_name = '' where p.id = any (v_free) and p.full_name <> '';
    delete from private.action_rate_limits r where r.key = any (v_free);
    if cardinality(v_accounts) > cardinality(v_free) then
      v_report := v_report || jsonb_build_object('item', 'Contas de login que ficam',
        'affected', cardinality(v_accounts) - cardinality(v_free), 'note', 'Outro cadastro usa a mesma conta, ou há convite aberto em outra academia.');
    end if;
    if cardinality(v_free) > 0 then
      v_report := v_report || jsonb_build_object('item', 'Falta: contas de login', 'affected', cardinality(v_free),
        'note', 'Passo 3 do arquivo, com estes ids: ' || array_to_string(v_free, ','));
    end if;
    for v_folder in
      select o.bucket_id, count(*) as files from storage.objects o
      where o.name like p_academy_id || '/%'
      group by o.bucket_id order by o.bucket_id
    loop
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: arquivos', 'affected', v_folder.files,
        'note', 'Em Storage, ' || v_folder.bucket_id || ', apague a pasta ' || p_academy_id || '.');
    end loop;

    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_confirm_slug is null then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  v_report := jsonb_build_array(jsonb_build_object(
    'item', case when p_confirm_slug is null then 'Prévia: nada foi gravado' else 'Gravado' end, 'affected', v_total,
    'note', v_academy.name || ', endereço ' || v_academy.slug || case when p_confirm_slug is null
      then '. Confira se é a academia certa e se o dono já baixou os dados.'
      else '. Guarde este resultado até terminar o que falta.' end)) || v_report;
  return query
  select r.value ->> 'item', (r.value ->> 'affected')::bigint, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.value ->> 'item' like 'Falta%', r.position;
end;
$$;
