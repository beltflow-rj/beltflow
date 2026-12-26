-- =============================================================================
-- BeltFlow — Sprint 19b, parte 1: dias sem aula e ausência combinada
-- (plano docs/sprints/SPRINT_19_PLAN.md, itens 5 e 6; contrato docs/sprints/sprint-19/CONTRACT.md)
--
--   1. no_class_periods e no_class_period_classes: de uma data a outra, a academia toda ou algumas turmas não têm
--      aula. Dono e administrador registram e desfazem; a equipe inteira lê. A aula que já existe continua valendo.
--   2. student_planned_absences: até quando o aluno avisou que fica fora. Um registro por aluno e nenhum campo de
--      texto, para ninguém escrever saúde. Dono, administrador e professor; o financeiro nem lê.
--   3. As duas no Histórico, na exportação, na exclusão da academia, na exclusão do aluno e no desfazer importação.
--
-- Os avisos, o portal e as leituras vêm nas duas migrations seguintes.
--
-- Não destrutiva: três tabelas e funções novas; as cinco funções recriadas partem dos corpos em vigor
-- (20270101001900, 20270101001500 e 20270101000910), com as tabelas novas.
-- =============================================================================

create table public.no_class_periods (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies (id) on delete restrict,
  -- Os dois dias contam, no fuso da academia.
  starts_on   date not null,
  ends_on     date not null,
  audience    text not null,
  reason      text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint no_class_periods_academy_id_id_key unique (academy_id, id),
  constraint no_class_periods_dates check (ends_on >= starts_on and ends_on - starts_on < 60),
  constraint no_class_periods_audience check (audience in ('all', 'classes')),
  constraint no_class_periods_reason check (reason = btrim(reason) and char_length(reason) between 3 and 80
    and not private.has_unsafe_text(reason, false))
);
comment on table public.no_class_periods is
  'Dias sem aula (Sprint 19b). SELECT da equipe ativa; escrita só por add_no_class_days e remove_no_class_days. '
  'O motivo é da equipe: o portal nunca o recebe.';
create index no_class_periods_dates_idx on public.no_class_periods (academy_id, ends_on);

create table public.no_class_period_classes (
  academy_id  uuid not null references public.academies (id) on delete restrict,
  period_id   uuid not null,
  class_id    uuid not null,
  primary key (academy_id, period_id, class_id),
  foreign key (academy_id, period_id) references public.no_class_periods (academy_id, id) on delete cascade,
  foreign key (academy_id, class_id) references public.classes (academy_id, id) on delete restrict
);
comment on table public.no_class_period_classes is
  'As turmas de cada registro com audience = classes (Sprint 19b). SELECT da equipe ativa; escrita só por add_no_class_days.';
create index no_class_period_classes_class_idx on public.no_class_period_classes (academy_id, class_id);

create table public.student_planned_absences (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies (id) on delete restrict,
  student_id  uuid not null,
  -- O último dia fora, no fuso da academia. Vale enquanto não passou.
  away_until  date not null,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  -- Quando foi combinada, ou trocada: o treino depois desse dia acaba com ela.
  updated_at  timestamptz not null default now(),
  constraint student_planned_absences_student_key unique (academy_id, student_id),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade
);
comment on table public.student_planned_absences is
  'Ausência combinada, uma por aluno (Sprint 19b). SELECT de dono, admin e professor; escrita só por '
  'set_planned_absence e clear_planned_absence. Sem campo de texto, de propósito: ninguém escreve saúde aqui.';
create index student_planned_absences_student_idx on public.student_planned_absences (student_id);

-- Só com a data: a conta apagada de quem registrou (created_by nulo) não é uma combinação nova.
create trigger student_planned_absences_updated_at before update of away_until on public.student_planned_absences
  for each row execute function private.set_updated_at();
create trigger no_class_periods_audit after insert or update or delete on public.no_class_periods
  for each row execute function private.audit_row();
create trigger no_class_period_classes_audit after insert or update or delete on public.no_class_period_classes
  for each row execute function private.audit_row();
create trigger student_planned_absences_audit after insert or update or delete on public.student_planned_absences
  for each row execute function private.audit_row();

alter table public.no_class_periods enable row level security;
alter table public.no_class_period_classes enable row level security;
alter table public.student_planned_absences enable row level security;
revoke all on public.no_class_periods, public.no_class_period_classes, public.student_planned_absences
  from public, anon, authenticated, service_role;
grant select on public.no_class_periods, public.no_class_period_classes, public.student_planned_absences to authenticated;
create policy no_class_periods_select on public.no_class_periods for select to authenticated
  using (private.is_academy_member(academy_id));
create policy no_class_period_classes_select on public.no_class_period_classes for select to authenticated
  using (private.is_academy_member(academy_id));
create policy student_planned_absences_select on public.student_planned_absences for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

-- Quem mexe nestes dias muda os avisos: a próxima página confere de novo, sem esperar os 10 minutos. Se uma rodada
-- está no meio, ela vê que a linha mudou e não se marca como conferida (refresh_academy_alerts).
create function private.days_mark_alerts()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.alert_settings s set last_refreshed_at = null
  where s.academy_id = case when tg_op = 'DELETE' then old.academy_id else new.academy_id end;
  return null;
end;
$$;
revoke all on function private.days_mark_alerts() from public, anon, authenticated, service_role;
create trigger no_class_periods_mark_alerts after insert or update or delete on public.no_class_periods
  for each row execute function private.days_mark_alerts();
create trigger student_planned_absences_mark_alerts after insert or update or delete on public.student_planned_absences
  for each row execute function private.days_mark_alerts();

-- -----------------------------------------------------------------------------
-- Escrita: dias sem aula
-- -----------------------------------------------------------------------------
-- p_class_ids nulo ou vazio: a academia toda. O mesmo registro de novo (dois toques, página velha) devolve o que já
-- existe. Nada muda nas aulas: a chamada aberta ou fechada nesses dias continua valendo.
create function public.add_no_class_days(
  p_academy_id uuid, p_starts_on date, p_ends_on date, p_class_ids uuid[] default null, p_reason text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today date;
  v_id uuid;
  v_reason text := nullif(btrim(p_reason), '');
  v_class_ids uuid[] := coalesce(p_class_ids, '{}'::uuid[]);
  v_audience text := case when cardinality(v_class_ids) = 0 then 'all' else 'classes' end;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  v_today := private.today_in(p_academy_id);
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on
     or p_starts_on < v_today - 60 or p_ends_on > v_today + 365 or p_ends_on - p_starts_on >= 60 then
    raise exception 'no_class_dates';
  end if;
  -- Cada turma pedida, uma vez só, tem de ser desta academia e estar em uso. Repetida, nula ou de fora: a conta não fecha.
  if (select count(*) from public.classes c
      where c.academy_id = p_academy_id and c.id = any (v_class_ids) and c.archived_at is null)
     <> cardinality(v_class_ids) then
    raise exception 'no_class_class_invalid';
  end if;

  -- Uma gravação de cada vez por academia: o repetido e o limite são conferidos aqui.
  perform pg_advisory_xact_lock(hashtextextended('no_class_days:' || p_academy_id::text, 0));
  select p.id into v_id from public.no_class_periods p
  where p.academy_id = p_academy_id and p.starts_on = p_starts_on and p.ends_on = p_ends_on
    and p.audience = v_audience and p.reason is not distinct from v_reason
    and (select count(*) from public.no_class_period_classes pc
         where pc.academy_id = p_academy_id and pc.period_id = p.id) = cardinality(v_class_ids)
    and not exists (select 1 from public.no_class_period_classes pc
                    where pc.academy_id = p_academy_id and pc.period_id = p.id and pc.class_id <> all (v_class_ids))
  limit 1;
  if found then return v_id; end if;
  if (select count(*) from public.no_class_periods p
      where p.academy_id = p_academy_id and p.ends_on >= v_today) >= 100 then
    raise exception 'no_class_limit';
  end if;

  begin
    insert into public.no_class_periods (academy_id, starts_on, ends_on, audience, reason, created_by)
    values (p_academy_id, p_starts_on, p_ends_on, v_audience, v_reason, (select auth.uid()))
    returning id into v_id;
  exception when check_violation then
    raise exception 'no_class_reason';
  end;
  insert into public.no_class_period_classes (academy_id, period_id, class_id)
  select p_academy_id, v_id, x.class_id from unnest(v_class_ids) x (class_id);
  return v_id;
end;
$$;

-- Desfazer: os dias voltam a contar como de aula. O Histórico guarda o registro.
create function public.remove_no_class_days(p_academy_id uuid, p_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  -- As turmas antes do registro: no Histórico, a frase delas ainda acha as datas.
  delete from public.no_class_period_classes pc where pc.academy_id = p_academy_id and pc.period_id = p_id;
  delete from public.no_class_periods p where p.id = p_id and p.academy_id = p_academy_id;
  if not found then raise exception 'no_class_not_found'; end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Escrita: ausência combinada
-- -----------------------------------------------------------------------------
-- O primeiro treino depois do dia em que a ausência foi combinada, até p_until: o aluno voltou, e ela acabou. Nada é
-- apagado: corrigida a presença, a ausência volta a valer.
create function private.planned_absence_back(p_absence public.student_planned_absences, p_until date)
returns date
language sql stable security definer set search_path = ''
as $$
  select min(cs.session_date) from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where a.student_id = p_absence.student_id and a.academy_id = p_absence.academy_id and a.status = 'present'
    and cs.status <> 'cancelled' and cs.session_date <= p_until
    and cs.session_date > (p_absence.updated_at at time zone private.academy_timezone(p_absence.academy_id))::date;
$$;
revoke all on function private.planned_absence_back(public.student_planned_absences, date) from public, anon, authenticated, service_role;

-- Com uma já registrada, troca a data. A mesma data de novo só grava se ele já tinha voltado: é outra combinação. Não
-- muda situação, turma, falta nem cobrança. O aviso de sumiço aberto fecha
-- aqui mesmo: quem avisou não aparece mais como sumido na página seguinte.
create function public.set_planned_absence(p_student_id uuid, p_away_until date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_today date;
  v_id uuid;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_s.archived_at is not null or v_s.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'planned_absence_student';
  end if;
  v_today := private.today_in(v_s.academy_id);
  if p_away_until is null or p_away_until < v_today or p_away_until > v_today + 180 then
    raise exception 'planned_absence_date';
  end if;

  -- Os avisos dele antes de tudo, na ordem da conferência (o aviso e, no fim, as configurações): sem isso, as duas ao
  -- mesmo tempo travariam uma à outra.
  perform 1 from public.alerts a
  where a.academy_id = v_s.academy_id and a.student_id = v_s.id and a.kind in ('absence_short', 'absence_long')
  order by a.id for update;
  insert into public.student_planned_absences as pa (academy_id, student_id, away_until, created_by)
  values (v_s.academy_id, v_s.id, p_away_until, (select auth.uid()))
  on conflict (academy_id, student_id) do update
    set away_until = excluded.away_until, created_by = excluded.created_by
    where pa.away_until <> excluded.away_until or private.planned_absence_back(pa, v_today) is not null
  returning pa.id into v_id;
  if v_id is null then return; end if;

  perform private.close_alert(a.id, 'planned_absence',
            jsonb_build_object('type', 'planned_absence', 'id', v_id, 'away_until', p_away_until), true, now())
  from public.alerts a
  where a.academy_id = v_s.academy_id and a.student_id = v_s.id and a.kind in ('absence_short', 'absence_long')
    and a.status in ('open', 'snoozed');
end;
$$;

-- Tirar: o prazo volta a contar da última presença, e o aviso contado da volta fecha: senão, ficariam dois do mesmo
-- aluno. Repetir não é erro.
create function public.clear_planned_absence(p_student_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_pa public.student_planned_absences;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  -- Os avisos dele antes, na ordem da conferência, como em set_planned_absence.
  perform 1 from public.alerts a
  where a.academy_id = v_s.academy_id and a.student_id = v_s.id and a.kind in ('absence_short', 'absence_long')
  order by a.id for update;
  delete from public.student_planned_absences pa where pa.academy_id = v_s.academy_id and pa.student_id = v_s.id
  returning * into v_pa;
  if not found then return; end if;
  perform private.close_alert(a.id, 'planned_absence',
            jsonb_build_object('type', 'planned_absence', 'id', v_pa.id, 'away_until', v_pa.away_until), true, now())
  from public.alerts a
  where a.academy_id = v_s.academy_id and a.student_id = v_s.id and a.kind in ('absence_short', 'absence_long')
    and a.status in ('open', 'snoozed') and a.details ->> 'since' = v_pa.away_until::text;
end;
$$;

revoke all on function public.add_no_class_days(uuid, date, date, uuid[], text) from public, anon, authenticated, service_role;
grant execute on function public.add_no_class_days(uuid, date, date, uuid[], text) to authenticated;
revoke all on function public.remove_no_class_days(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.remove_no_class_days(uuid, uuid) to authenticated;
revoke all on function public.set_planned_absence(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.set_planned_absence(uuid, date) to authenticated;
revoke all on function public.clear_planned_absence(uuid) from public, anon, authenticated, service_role;
grant execute on function public.clear_planned_absence(uuid) to authenticated;

-- Os motivos novos de fechamento sozinho: a ausência combinada e os dias sem aula (os avisos vêm na 20270101002300).
alter table public.alerts drop constraint alerts_close_reason;
alter table public.alerts add constraint alerts_close_reason check (close_reason is null or case
  when status = 'dismissed' then close_reason in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')
  else close_reason in ('attendance', 'student_status', 'attendance_corrected', 'payment', 'invoice_cancelled',
    'lead_stage', 'lead_removed', 'graduated', 'not_eligible', 'certificate_issued', 'graduation_voided',
    'not_certifiable', 'class_recovered', 'class_archived', 'planned_absence', 'no_class_days') end);
alter table public.alert_events drop constraint alert_events_reason;
alter table public.alert_events add constraint alert_events_reason check (reason is null or reason in (
  'handled_elsewhere', 'student_notified', 'not_applicable', 'other', 'attendance', 'student_status',
  'attendance_corrected', 'payment', 'invoice_cancelled', 'lead_stage', 'lead_removed', 'graduated', 'not_eligible',
  'certificate_issued', 'graduation_voided', 'not_certifiable', 'class_recovered', 'class_archived',
  'planned_absence', 'no_class_days'));

-- -----------------------------------------------------------------------------
-- Histórico de alterações
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('no_class_periods', 'settings', 'Dias sem aula', 'os dias sem aula'),
  ('no_class_period_classes', 'settings', 'Turma sem aula', 'uma turma nos dias sem aula'),
  ('student_planned_absences', 'students', 'Ausência combinada', 'uma ausência combinada');

insert into private.audit_value_labels (domain, value, label) values
  ('no_class_audience', 'all', 'Toda a academia'),
  ('no_class_audience', 'classes', 'Turmas escolhidas');

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('no_class_periods', 'id', 'Identificador', false, false, 'text', null),
  ('no_class_periods', 'academy_id', 'Academia', false, false, 'text', null),
  ('no_class_periods', 'starts_on', 'Primeiro dia', true, true, 'date', null),
  ('no_class_periods', 'ends_on', 'Último dia', true, true, 'date', null),
  ('no_class_periods', 'audience', 'Para quem', true, true, 'enum', 'no_class_audience'),
  ('no_class_periods', 'reason', 'Motivo', false, true, 'text', null),
  ('no_class_periods', 'created_by', 'Registrado por', false, false, 'text', null),
  ('no_class_periods', 'created_at', 'Registrado em', false, false, 'datetime', null),
  ('no_class_period_classes', 'academy_id', 'Academia', false, false, 'text', null),
  ('no_class_period_classes', 'period_id', 'Dias sem aula', false, false, 'text', null),
  ('no_class_period_classes', 'class_id', 'Turma', false, false, 'text', null),
  ('student_planned_absences', 'id', 'Identificador', false, false, 'text', null),
  ('student_planned_absences', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_planned_absences', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_planned_absences', 'away_until', 'Fora até', true, true, 'date', null),
  ('student_planned_absences', 'created_by', 'Registrado por', false, false, 'text', null),
  ('student_planned_absences', 'created_at', 'Registrado em', false, false, 'datetime', null),
  ('student_planned_absences', 'updated_at', 'Atualizado em', false, false, 'datetime', null);

-- "Sobre quem" e a frase de cada mudança: os corpos em vigor, com as três tabelas novas.
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null then return null; end if;
  -- Sprint 09a: o catálogo da BeltFlow não tem academia (o Super Admin lê pelo p_academy_id nulo).
  if p_entity = 'platform_plans' then return p_data ->> 'name'; end if;
  if p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_declared_belt_dates', 'student_planned_absences', 'student_subscriptions', 'invoices',
                      'graduations', 'competition_entries') then
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'portal_invitations' then
      if (p_data ->> 'guardian_id') is not null then
        return (select g.full_name from public.guardians g
                where g.id = (p_data ->> 'guardian_id')::uuid and g.academy_id = p_academy_id);
      end if;
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'payments' then
      select i.student_id into v_student from public.invoices i
      where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id;
    when p_entity = 'certificates' then
      select g.student_id into v_student from public.graduations g
      where g.id = (p_data ->> 'graduation_id')::uuid and g.academy_id = p_academy_id;
    when p_entity = 'competition_results' then
      select e.student_id into v_student from public.competition_entries e
      where e.id = (p_data ->> 'entry_id')::uuid and e.academy_id = p_academy_id;
    when p_entity = 'championships' then
      return (select c.name from public.championships c
              where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'guardians' then
      return (select g.full_name from public.guardians g
              where g.id = (p_data ->> 'id')::uuid and g.academy_id = p_academy_id);
    when p_entity = 'classes' then
      return (select c.name from public.classes c where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity in ('class_schedules', 'class_sessions') then
      return (select c.name from public.classes c
              where c.id = (p_data ->> 'class_id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'announcements' then
      -- O título de agora. Se na época era outro, "hoje" avisa: a linha antiga não diz que alguém publicou o que ainda
      -- não existia, nem mostra de novo o que a academia corrigiu.
      return (select case when an.title = coalesce(p_data ->> 'title', an.title) then an.title
                          else 'hoje "' || an.title || '"' end
              from public.announcements an
              where an.id = (p_data ->> 'id')::uuid and an.academy_id = p_academy_id);
    when p_entity = 'announcement_classes' then
      return (select c.name || ', em "' || an.title || '"' from public.classes c
              join public.announcements an on an.academy_id = c.academy_id
              where c.id = (p_data ->> 'class_id')::uuid and an.id = (p_data ->> 'announcement_id')::uuid
                and c.academy_id = p_academy_id);
    -- Sprint 19b: as datas vêm da própria linha, porque o registro desfeito não existe mais.
    when p_entity = 'no_class_periods' then
      return private.audit_format(p_data -> 'starts_on', 'date', null, 'UTC')
        || case when p_data ->> 'ends_on' <> p_data ->> 'starts_on'
             then ' a ' || private.audit_format(p_data -> 'ends_on', 'date', null, 'UTC') else '' end;
    when p_entity = 'no_class_period_classes' then
      return (select c.name from public.classes c
              where c.id = (p_data ->> 'class_id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'membership_plans' then
      return (select pl.name from public.membership_plans pl
              where pl.id = (p_data ->> 'id')::uuid and pl.academy_id = p_academy_id);
    when p_entity = 'instructors' then
      return (select i.full_name from public.instructors i
              where i.id = (p_data ->> 'id')::uuid and i.academy_id = p_academy_id);
    when p_entity = 'academy_memberships' then
      return (select nullif(btrim(p.full_name), '') from public.academy_memberships m
              join public.profiles p on p.id = m.user_id
              where m.id = (p_data ->> 'id')::uuid and m.academy_id = p_academy_id);
    when p_entity = 'belt_levels' then
      return private.audit_format(p_data -> 'belt', 'enum', 'belt_color', 'UTC');
    -- Sprint 09a: a assinatura pelo plano; a fatura e o pagamento pela competência.
    when p_entity = 'platform_subscriptions' then
      return (select pl.name from public.platform_plans pl where pl.id = (p_data ->> 'plan_id')::uuid);
    when p_entity = 'platform_invoices' then
      return 'competência ' || private.audit_format(p_data -> 'period', 'month', null, 'UTC');
    when p_entity = 'platform_payments' then
      return (select 'competência ' || to_char(i.period, 'MM/YYYY') from public.platform_invoices i
              where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id);
    else
      return null;
  end case;

  select s.full_name into v_text from public.students s
  where s.id = v_student and s.academy_id = p_academy_id;
  if v_text is not null and p_entity = 'graduations' then
    v_text := v_text || coalesce(', faixa ' || lower((
      select private.audit_format(to_jsonb(l.belt), 'enum', 'belt_color', 'UTC')
      from public.belt_levels l where l.id = (p_data ->> 'level_id')::uuid and l.academy_id = p_academy_id)), '');
  end if;
  return v_text;
exception when invalid_text_representation then
  return null;
end;
$$;

create or replace function private.audit_action_text(p_entity text, p_action text, p_old jsonb, p_new jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_noun text := (select e.noun from private.audit_entities e where e.entity = p_entity);
  v_became text;  -- coluna que passou de nula a preenchida (cancelou, arquivou...)
  v_status_from text := p_old ->> 'status';
  v_status_to text := p_new ->> 'status';
  v_created integer;
  v_completed integer;
begin
  if v_noun is null then
    return case p_action when 'insert' then 'criou um registro' when 'delete' then 'apagou um registro'
                         else 'alterou um registro' end;
  end if;

  if p_action = 'update' then
    select string_agg(c, ',') into v_became
    from unnest(array['revoked_at', 'reversed_at', 'voided_at', 'archived_at', 'cancelled_at',
                      'accepted_at', 'closed_at', 'ends_on', 'verified_at', 'profile_id']) as c
    where (p_old ->> c) is null and (p_new ->> c) is not null;
  end if;

  case p_entity
    when 'payments' then
      if p_action = 'insert' then return 'registrou um pagamento'; end if;
      if v_became like '%reversed_at%' then return 'estornou um pagamento'; end if;
    when 'certificates' then
      if p_action = 'insert' then return 'emitiu um certificado'; end if;
      if v_became like '%revoked_at%' then return 'cancelou um certificado'; end if;
    when 'graduations' then
      if p_action = 'insert' then
        return case p_new ->> 'kind' when 'starting_point' then 'confirmou a faixa de partida de um aluno'
                                     when 'track_change' then 'aprovou a passagem de um aluno para o adulto'
                                     else 'aprovou uma graduação' end;
      end if;
      if v_became like '%voided_at%' then return 'anulou uma graduação'; end if;
    when 'invoices' then
      if p_action = 'insert' then return 'gerou uma mensalidade'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma mensalidade'; end if;
      if (p_old -> 'paid_cents') is distinct from (p_new -> 'paid_cents') then return 'atualizou o valor pago de uma mensalidade'; end if;
    when 'student_subscriptions' then
      if p_action = 'insert' then return 'criou uma assinatura'; end if;
      if v_became like '%voided_at%' then return 'anulou a ligação de um aluno com um plano'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma assinatura'; end if;
      if p_action = 'update' and (p_old ->> 'ends_on') is distinct from (p_new ->> 'ends_on') then
        return 'corrigiu o último dia do plano de um aluno';
      end if;
    when 'membership_plans' then
      if p_action = 'insert' then return 'criou um plano'; end if;
      if v_became like '%archived_at%' then return 'arquivou um plano'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou um plano'; end if;
    when 'attendance' then
      if p_action = 'insert' then
        return case p_new ->> 'status' when 'present' then 'marcou uma presença'
                                       when 'excused' then 'marcou uma falta justificada'
                                       else 'marcou uma falta' end;
      end if;
      if p_action = 'update' then return 'corrigiu uma marcação da chamada'; end if;
      return 'desfez uma marcação da chamada';
    when 'class_sessions' then
      if p_action = 'insert' then return 'abriu uma aula'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma aula'; end if;
      if v_status_to = 'closed' and v_status_from is distinct from 'closed' then return 'fechou a chamada de uma aula'; end if;
      if v_status_to = 'open' and v_status_from = 'cancelled' then return 'reabriu uma aula cancelada'; end if;
    when 'students' then
      if p_action = 'insert' then return 'cadastrou um aluno'; end if;
      -- A linha sem conteúdo que private.erase_student deixa no lugar das que apagou.
      if p_action = 'delete' and p_old is null and p_new is null then return 'apagou os dados de um aluno a pedido'; end if;
      if v_became like '%archived_at%' then return 'arquivou um aluno'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'desarquivou um aluno'; end if;
      if v_status_from is distinct from v_status_to then return 'mudou a situação de um aluno'; end if;
      if v_became like '%profile_id%' then return 'ligou uma conta do portal a um aluno'; end if;
      if (p_old ->> 'profile_id') is not null and (p_new ->> 'profile_id') is null then return 'revogou o acesso de um aluno ao portal'; end if;
    when 'guardians' then
      if p_action = 'insert' then return 'cadastrou um responsável'; end if;
      if v_became like '%profile_id%' then return 'ligou uma conta do portal a um responsável'; end if;
      if (p_old ->> 'profile_id') is not null and (p_new ->> 'profile_id') is null then return 'revogou o acesso de um responsável ao portal'; end if;
    when 'student_guardians' then
      if p_action = 'insert' then return 'vinculou um responsável a um aluno'; end if;
      if p_action = 'delete' then return 'desvinculou um responsável de um aluno'; end if;
      if v_became like '%verified_at%' then return 'confirmou o vínculo de um responsável'; end if;
      if p_action = 'update' and ((p_old ->> 'relationship') is distinct from (p_new ->> 'relationship')
          or (p_old ->> 'is_legal_guardian') is distinct from (p_new ->> 'is_legal_guardian')) then
        return 'corrigiu o parentesco de um responsável';
      end if;
    when 'portal_invitations' then
      if p_action = 'insert' then return 'convidou para o portal'; end if;
      if v_became like '%accepted_at%' then return 'aceitou um convite do portal'; end if;
      if v_became like '%revoked_at%' then return 'revogou um convite do portal'; end if;
    when 'academy_memberships' then
      if p_action = 'insert' then return 'adicionou uma pessoa à equipe'; end if;
      if v_status_to = 'removed' and v_status_from is distinct from 'removed' then return 'removeu uma pessoa da equipe'; end if;
      if v_status_to = 'suspended' and v_status_from is distinct from 'suspended' then return 'suspendeu uma pessoa da equipe'; end if;
      if v_status_to = 'active' and v_status_from in ('suspended', 'removed') then return 'reativou uma pessoa da equipe'; end if;
      if not coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'deu a marca Aprova graduações';
      end if;
      if coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and not coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'tirou a marca Aprova graduações';
      end if;
      if (p_old ->> 'role') is distinct from (p_new ->> 'role') then return 'mudou o papel de uma pessoa da equipe'; end if;
    when 'academy_invitations' then
      if p_action = 'insert' then return 'convidou uma pessoa para a equipe'; end if;
      if v_became like '%accepted_at%' then return 'aceitou um convite'; end if;
      if v_became like '%revoked_at%' then return 'revogou um convite'; end if;
    when 'instructors' then
      if p_action = 'insert' then return 'cadastrou uma ficha de professor'; end if;
    when 'classes' then
      if p_action = 'insert' then return 'criou uma turma'; end if;
      if v_became like '%archived_at%' then return 'arquivou uma turma'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou uma turma'; end if;
    when 'class_schedules' then
      if p_action = 'insert' then return 'incluiu um horário na grade'; end if;
      if p_action = 'delete' then return 'tirou um horário da grade'; end if;
    when 'class_enrollments' then
      if p_action = 'insert' then return 'matriculou um aluno numa turma'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma matrícula na turma'; end if;
    when 'certificate_settings' then
      if p_action = 'insert' then return 'salvou uma versão nova do modelo do certificado'; end if;
    when 'academies' then
      if p_action = 'insert' then return 'criou a academia'; end if;
    -- Sprint 10a: importação de planilha e exportação dos dados.
    when 'student_imports' then
      -- Desfazer (20270101001500): a contagem acumula, e a frase diz quantos saíram desta vez.
      if p_action = 'update' and p_new ->> 'undone_count' is distinct from p_old ->> 'undone_count' then
        v_created := (p_new ->> 'undone_count')::integer - (p_old ->> 'undone_count')::integer;
        return 'desfez uma importação de planilha e apagou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end;
      end if;
      if p_action = 'insert' then
        v_created := (p_new ->> 'created_count')::integer + (p_new ->> 'inactive_minor_count')::integer;
        -- Cadastros completados por uma planilha reenviada: a contagem nasce na Sprint 10d.
        v_completed := coalesce((p_new ->> 'completed_count')::integer, 0);
        return case
          when v_completed = 0 then 'importou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end || ' de uma planilha'
          else case when v_created > 0 then 'importou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end || ' e ' else '' end
               || 'completou ' || v_completed || case when v_completed = 1 then ' cadastro' else ' cadastros' end || ' com uma planilha'
        end;
      end if;
    -- Sprint 14: o Mural.
    when 'announcements' then
      if p_action = 'insert' then return 'publicou um recado no mural'; end if;
      if p_action = 'update' and (p_old ->> 'withdrawn_at') is null and (p_new ->> 'withdrawn_at') is not null then
        return 'tirou um recado do mural';
      end if;
      if p_action = 'update' and (p_old ->> 'published_at') is distinct from (p_new ->> 'published_at') then
        return 'publicou de novo um recado do mural';
      end if;
    when 'announcement_classes' then
      if p_action = 'insert' then return 'incluiu uma turma em um recado'; end if;
      if p_action = 'delete' then return 'tirou uma turma de um recado'; end if;
    -- Sprint 19b: dias sem aula e ausência combinada.
    when 'no_class_periods' then
      if p_action = 'insert' then return 'registrou dias sem aula'; end if;
      if p_action = 'delete' then return 'desfez os dias sem aula'; end if;
    when 'no_class_period_classes' then
      if p_action = 'insert' then return 'pôs uma turma nos dias sem aula'; end if;
      if p_action = 'delete' then return 'tirou uma turma dos dias sem aula'; end if;
    when 'student_planned_absences' then
      if p_action = 'insert' then return 'registrou a ausência combinada de um aluno'; end if;
      if p_action = 'delete' then return 'tirou a ausência combinada de um aluno'; end if;
      return 'mudou a data da ausência combinada de um aluno';
    when 'data_exports' then
      if p_action = 'insert' then return 'exportou os dados da academia'; end if;
    when 'belt_systems' then
      if p_action = 'insert' then return 'criou os critérios de graduação'; end if;
      return 'revisou os critérios de graduação';
    when 'student_ranks' then
      if p_action <> 'delete' then return 'atualizou a faixa atual de um aluno'; end if;
    else
      null;
  end case;

  return case p_action when 'insert' then 'criou ' || v_noun when 'delete' then 'apagou ' || v_noun
                       else 'alterou ' || v_noun end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Exportação, exclusões e desfazer importação (as mesmas funções, com as tabelas novas)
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
      from public.reported_baselines rb where rb.academy_id = p_academy_id),
    -- Sprint 14: os recados do Mural, inclusive os vencidos e os tirados.
    'announcements', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'title', an.title, 'body', an.body, 'audience', an.audience,
        'class_names', (select coalesce(jsonb_agg(c.name order by c.name, c.id), '[]'::jsonb)
                        from public.announcement_classes ac
                        join public.classes c on c.id = ac.class_id and c.academy_id = p_academy_id
                        where ac.announcement_id = an.id and ac.academy_id = p_academy_id),
        'expires_on', an.expires_on, 'published_at', an.published_at, 'edited_at', an.edited_at,
        'withdrawn_at', an.withdrawn_at, 'id', an.id)
        order by an.published_at, an.id), '[]'::jsonb)
      from public.announcements an where an.academy_id = p_academy_id),
    -- Sprint 19b: os dias sem aula, com o motivo, e a ausência que cada aluno combinou.
    'no_class_periods', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'starts_on', np.starts_on, 'ends_on', np.ends_on, 'audience', np.audience,
        'class_names', (select coalesce(jsonb_agg(c.name order by c.name, c.id), '[]'::jsonb)
                        from public.no_class_period_classes pc
                        join public.classes c on c.id = pc.class_id and c.academy_id = p_academy_id
                        where pc.period_id = np.id and pc.academy_id = p_academy_id),
        'reason', np.reason, 'created_at', np.created_at, 'id', np.id)
        order by np.starts_on, np.created_at, np.id), '[]'::jsonb)
      from public.no_class_periods np where np.academy_id = p_academy_id),
    'student_planned_absences', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'student_name', s.full_name, 'away_until', pa.away_until, 'created_at', pa.created_at, 'student_id', pa.student_id)
        order by pa.away_until, s.full_name, pa.id), '[]'::jsonb)
      from public.student_planned_absences pa
      join public.students s on s.id = pa.student_id and s.academy_id = p_academy_id
      where pa.academy_id = p_academy_id)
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
    'lead_events', 'leads', 'class_schedules', 'announcement_classes', 'announcements',
    'no_class_period_classes', 'no_class_periods', 'student_planned_absences', 'classes', 'student_notes', 'student_declared_belt_dates',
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

create or replace function private.erase_student(p_student_id uuid, p_commit boolean default false)
returns table (item text, affected integer, note text)
language plpgsql volatile set search_path = ''
as $$
declare
  v_s public.students;
  v_academy text;
  v_accounts uuid[];
  v_guardians uuid[];
  v_unlinked uuid[];
  v_guardian record;
  v_who text;
  v_entries text[];
  v_leads uuid[];
  v_photos text;
  v_report jsonb := jsonb_build_array();
  v_n integer;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then
    raise exception using message = 'Nenhum aluno com este id. Copie o id do fim do endereço da ficha dele.';
  end if;
  -- Quem está gravando agora um pagamento, um certificado, um resultado ou a nota de um aviso dele termina antes;
  -- senão, o texto entraria logo depois da limpeza. Sempre em ordem de id. A trava do aluno já segura linha nova.
  perform 1 from public.graduations g where g.student_id = v_s.id order by g.id for update;
  perform 1 from public.invoices i where i.student_id = v_s.id order by i.id for update;
  perform 1 from public.competition_entries e where e.student_id = v_s.id order by e.id for update;
  perform 1 from public.alerts x where x.student_id = v_s.id order by x.id for update;
  perform 1 from public.leads l where l.converted_student_id = v_s.id order by l.id for update;
  select a.name into v_academy from public.academies a where a.id = v_s.academy_id;

  begin
    v_accounts := array(
      select v_s.profile_id where v_s.profile_id is not null
      union
      select i.accepted_by from public.portal_invitations i where i.student_id = v_s.id and i.accepted_by is not null);
    v_guardians := array(select sg.guardian_id from public.student_guardians sg where sg.student_id = v_s.id);
    -- O responsável já desvinculado, que ficou cadastrado sem nenhum aluno: só o Histórico ainda o liga a este
    -- aluno, e a limpeza apaga essa ligação.
    v_unlinked := array(
      select g.id from public.guardians g
      where g.academy_id = v_s.academy_id
        and not exists (select 1 from public.student_guardians sg where sg.guardian_id = g.id)
        and g.id::text in (
          select coalesce(l.new_data, l.old_data) ->> 'guardian_id' from public.audit_logs l
          where l.academy_id = v_s.academy_id and l.entity = 'student_guardians'
            and coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text));
    v_leads := array(select l.id from public.leads l where l.converted_student_id = v_s.id);
    -- O resultado no Histórico só aponta para a inscrição, que pode já ter sido apagada: os ids vêm da tabela e
    -- das linhas dela no próprio Histórico, antes da limpeza.
    v_entries := array(
      select e.id::text from public.competition_entries e where e.student_id = v_s.id
      union
      select l.entity_id from public.audit_logs l
      where l.academy_id = v_s.academy_id and l.entity = 'competition_entries'
        and coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text);

    -- O que some por inteiro.
    delete from public.portal_invitations i where i.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Convites do portal', 'affected', v_n);

    delete from public.student_notes n where n.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Observações', 'affected', v_n);

    -- A tabela é da Sprint 10d: pode não existir neste banco.
    if to_regclass('public.student_declared_belt_dates') is not null then
      execute format('delete from %s d where d.student_id = $1', to_regclass('public.student_declared_belt_dates')::text)
        using v_s.id;
      get diagnostics v_n = row_count;
      v_report := v_report || jsonb_build_object('item', 'Datas de faixa da planilha', 'affected', v_n);
    end if;

    delete from public.student_planned_absences pa where pa.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Ausência combinada', 'affected', v_n);

    delete from public.student_guardians sg where sg.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Vínculos com responsáveis', 'affected', v_n);

    -- A ficha. O número de matrícula e a data de matrícula ficam: os Resultados contam por eles.
    update public.students s set
      full_name = 'Aluno removido a pedido', birth_date = '1900-01-01', email = null, phone = null,
      profile_id = null, photo_path = null, declared_belt = null, declared_degree = null,
      status = 'cancelled', archived_at = coalesce(s.archived_at, now()), contact_opt_out = true
    where s.id = v_s.id
      and (s.full_name <> 'Aluno removido a pedido' or s.birth_date <> '1900-01-01' or s.status <> 'cancelled'
           or s.archived_at is null or not s.contact_opt_out
           or coalesce(s.email, s.phone, s.profile_id::text, s.photo_path, s.declared_belt::text) is not null);
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Ficha do aluno', 'affected', v_n);
    if v_s.status <> 'cancelled' then
      insert into public.student_status_events (academy_id, student_id, from_status, to_status)
      values (v_s.academy_id, v_s.id, v_s.status, 'cancelled');
    end if;

    -- O responsável que só existia por causa deste aluno vai junto; os outros ficam, e a função diz por quê. O
    -- nome só aparece na prévia: o resultado de quem gravou fica guardado.
    for v_guardian in
      select g.id, g.full_name, g.profile_id,
             exists (select 1 from public.student_guardians o where o.guardian_id = g.id) as has_student
      from public.guardians g where g.id = any (v_guardians)
      order by g.created_at, g.id
    loop
      v_who := case when p_commit then v_guardian.id::text else v_guardian.full_name || ', ' || v_guardian.id end;
      if v_guardian.has_student then
        v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
          'note', 'Fica, porque tem outro aluno vinculado: ' || v_who || '.');
      elsif private.account_uses(v_guardian.profile_id) > 1 then
        v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
          'note', 'Fica, porque outro cadastro usa a mesma conta: ' || v_who
            || '. Se ele também pediu para sair, rode private.erase_guardian com esse id.');
      else
        select v_report || jsonb_agg(jsonb_build_object('item', r.item, 'affected', r.affected,
                 'note', case when r.item = 'Responsável' then 'Apagado: ' || v_who || '.' else r.note end))
          into v_report
        from private.erase_guardian(v_guardian.id, true) r;
      end if;
    end loop;

    for v_guardian in
      select g.id, g.full_name from public.guardians g where g.id = any (v_unlinked) order by g.created_at, g.id
    loop
      v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
        'note', 'Continua cadastrado, sem nenhum aluno; o vínculo com este aluno já tinha sido desfeito: '
          || case when p_commit then v_guardian.id::text else v_guardian.full_name || ', ' || v_guardian.id end
          || '. Se o pedido também for dele, rode private.erase_guardian com esse id.');
    end loop;

    -- Os textos dos registros imutáveis: só com a marca ligada.
    perform set_config('beltflow.privacy_erasure', 'on', true);

    -- Os dois motivos que o próprio sistema grava ficam: não têm dado da pessoa, e "Novas matrículas" lê o da
    -- planilha para não contar o aluno antigo como novo (private.results_rows).
    update public.student_status_events e set reason = null
    where e.student_id = v_s.id and e.reason not in ('Cadastro', 'Importação de planilha');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Motivos de mudança de situação', 'affected', v_n);

    -- Fora da regra, a justificativa é obrigatória; na anulação, o motivo.
    update public.graduations g set justification = t.justification, notes = null, void_reason = t.void_reason
    from (
      select x.id, case when not (x.within_official and x.within_academy) then 'Removido a pedido' end as justification,
             case when x.voided_at is not null then 'Removido a pedido' end as void_reason
      from public.graduations x where x.student_id = v_s.id
    ) t
    where g.id = t.id and (g.justification, g.notes, g.void_reason) is distinct from (t.justification, null, t.void_reason);
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos das graduações', 'affected', v_n);

    update public.certificates c set
      snapshot = jsonb_set(c.snapshot, '{student_name}', '"Aluno removido a pedido"'),
      revoked_at = coalesce(c.revoked_at, now()), revocation_reason = 'Removido a pedido'
    where c.graduation_id in (select g.id from public.graduations g where g.student_id = v_s.id)
      and (c.revoked_at is null or c.revocation_reason <> 'Removido a pedido'
           or c.snapshot ->> 'student_name' <> 'Aluno removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Certificados', 'affected', v_n,
      'note', 'Sem o nome e cancelados. O PDF que alguém já baixou continua com essa pessoa.');

    update public.payments p set
      reference = null, reversal_reason = case when p.reversed_at is not null then 'Removido a pedido' end
    where p.invoice_id in (select i.id from public.invoices i where i.student_id = v_s.id)
      and (p.reference is not null or p.reversal_reason <> 'Removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos dos pagamentos', 'affected', v_n);

    -- A dispensa com "outro motivo" exige a nota.
    update public.alert_events e set
      note = case when e.kind = 'dismiss' and e.reason = 'other' then 'Removido a pedido' end
    where e.alert_id in (select a.id from public.alerts a where a.student_id = v_s.id) and e.note <> 'Removido a pedido';
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Notas dos avisos', 'affected', v_n);

    perform set_config('beltflow.privacy_erasure', 'off', true);

    -- Os outros textos.
    -- No aviso ficam as datas, os valores e as faixas que os Resultados e a lista leem.
    update public.alerts a set details = t.details
    from (
      select x.id, coalesce((
        select jsonb_object_agg(d.key, d.value) from jsonb_each(x.details) d
        where d.key in ('last_present_on', 'since', 'escalated_on', 'episode_ended_on', 'competence', 'due_on',
                        'amount_cents', 'graduated_on', 'belt', 'degree', 'rank_graduation_id', 'steps')), '{}') as details
      from public.alerts x where x.student_id = v_s.id
    ) t
    where a.id = t.id and a.details <> t.details;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Detalhes dos avisos', 'affected', v_n);

    update public.student_subscriptions b set
      notes = null, void_reason = case when b.voided_at is not null then 'Removido a pedido' end
    where b.student_id = v_s.id and (b.notes is not null or b.void_reason <> 'Removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos dos planos do aluno', 'affected', v_n);

    update public.invoices i set cancel_reason = 'Removido a pedido'
    where i.student_id = v_s.id and i.cancel_reason <> 'Removido a pedido';
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Motivos de mensalidade cancelada', 'affected', v_n);

    update public.competition_results r set notes = null
    where r.entry_id in (select e.id from public.competition_entries e where e.student_id = v_s.id) and r.notes is not null;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Notas de campeonato', 'affected', v_n);

    update public.competition_entries e set weight_division = t.label
    from (
      select x.id, 'Removido a pedido' || case when row_number() over w > 1 then ' ' || row_number() over w else '' end as label
      from public.competition_entries x where x.student_id = v_s.id
      window w as (partition by x.championship_id, x.age_division order by x.created_at, x.id)
    ) t
    where e.id = t.id and e.weight_division <> t.label;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Categorias de peso', 'affected', v_n);

    update public.lead_events e set note = null, outcome = null
    where e.lead_id = any (v_leads) and (e.note is not null or e.outcome is not null);
    get diagnostics v_n = row_count;
    perform private.purge_lead_alert_notes(v_leads);
    v_report := v_report || jsonb_build_object('item', 'Notas do interessado que virou este aluno', 'affected', v_n);

    -- O que o SQL não alcança.
    select string_agg(o.name, ', ' order by o.name) into v_photos from storage.objects o
    where o.bucket_id = 'student-photos' and o.name like v_s.academy_id || '/' || v_s.id || '/%';
    if v_photos is not null then
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: foto', 'affected', 0,
        'note', 'Em Storage, student-photos, apague ' || v_photos || '.');
    end if;
    v_report := v_report || private.erase_accounts(v_s.academy_id, v_accounts);

    -- O Histórico por último: os gatilhos acabaram de copiar para lá o que saiu.
    v_n := private.erase_audit_rows(array(
      select l.id from public.audit_logs l
      where l.academy_id = v_s.academy_id
        and ((l.entity = 'students' and l.entity_id = v_s.id::text)
             or coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text
             or (l.entity = 'payments' and coalesce(l.new_data, l.old_data) ->> 'invoice_id' in (
                   select i.id::text from public.invoices i where i.student_id = v_s.id))
             or (l.entity = 'certificates' and coalesce(l.new_data, l.old_data) ->> 'graduation_id' in (
                   select g.id::text from public.graduations g where g.student_id = v_s.id))
             or (l.entity = 'competition_results' and coalesce(l.new_data, l.old_data) ->> 'entry_id' = any (v_entries))
             or (l.entity = 'leads' and l.entity_id = any (v_leads::text[]))
             or (l.entity = 'lead_events' and coalesce(l.new_data, l.old_data) ->> 'lead_id' = any (v_leads::text[])))));
    v_report := v_report || jsonb_build_object('item', 'Histórico de alterações', 'affected', v_n);

    -- Uma linha nova, sem conteúdo. Rodar de novo, sem nada para mudar, não grava outra.
    if exists (select 1 from jsonb_array_elements(v_report) r where (r.value ->> 'affected')::integer > 0) then
      insert into public.audit_logs (academy_id, action, entity, entity_id)
      values (v_s.academy_id, 'delete', 'students', v_s.id::text);
    end if;

    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_commit is not true then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  v_report := jsonb_build_array(case when p_commit
    then jsonb_build_object('item', 'Gravado', 'affected', 0, 'note', 'Matrícula ' || v_s.registration_number || ', '
           || v_academy || '. Guarde este resultado até terminar o que falta no painel.')
    else jsonb_build_object('item', 'Prévia: nada foi gravado', 'affected', 0, 'note', v_s.full_name || ', matrícula '
           || v_s.registration_number || ', ' || v_academy || '. Confira se é a pessoa certa.') end) || v_report;
  -- O que falta fazer no painel, do aluno e do responsável, por último.
  return query
  select r.value ->> 'item', (r.value ->> 'affected')::integer, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.value ->> 'item' like 'Falta no painel%', r.position;
end;
$$;

create or replace function public.undo_student_import(p_academy_id uuid, p_import_id uuid, p_commit boolean default false,
                                           p_confirmed uuid[] default null)
returns table(student_id uuid, full_name text, registration_number integer, outcome text, reason text)
language plpgsql security definer set search_path = '' set enable_seqscan = off
as $$
#variable_conflict use_column
declare
  v_commit boolean := coalesce(p_commit, false);
  v_import public.student_imports;
  v_ids uuid[];
  v_free uuid[];
  v_gone uuid[];
  v_guardians uuid[];
  v_free_guardians uuid[];
  v_relinked uuid[];
  v_rows jsonb;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_commit then
    perform pg_advisory_xact_lock(hashtext('beltflow.import_students'), hashtext(p_academy_id::text));
    perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
  end if;
  select * into v_import from public.student_imports i where i.id = p_import_id and i.academy_id = p_academy_id;
  if not found then raise exception 'not_found'; end if;
  if v_import.created_at <= now() - interval '7 days' then raise exception 'import_undo_expired'; end if;

  select coalesce(array_agg(s.id order by s.id), '{}') into v_ids
  from public.students s
  where s.academy_id = p_academy_id
    and exists (select 1 from public.student_status_events e
                where e.student_id = s.id and e.from_status is null and e.reason = 'Importação de planilha'
                  and e.changed_at = v_import.created_at);
  -- Os responsáveis destes alunos que nasceram de uma planilha, desta ou de outra: sem mais nenhum aluno, saem
  -- junto. O cadastrado à mão nunca sai.
  select coalesce(array_agg(g.id order by g.id), '{}') into v_guardians
  from public.guardians g
  where g.academy_id = p_academy_id
    and exists (select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = g.created_at)
    and exists (select 1 from public.student_guardians k where k.guardian_id = g.id and k.student_id = any (v_ids));
  v_free := v_ids;
  v_free_guardians := v_guardians;
  if v_commit then
    select coalesce(array_agg(l.id), '{}') into v_free
    from (select s.id from public.students s where s.id = any (v_ids) order by s.id for update skip locked) l;
    select coalesce(array_agg(l.id), '{}') into v_free_guardians
    from (select g.id from public.guardians g where g.id = any (v_guardians) order by g.id for update skip locked) l;
    -- Um contato que está sendo registrado agora termina antes, e a consulta de baixo o enxerga.
    perform 1 from public.alerts a where a.academy_id = p_academy_id and a.student_id = any (v_free) order by a.id for update;
  end if;
  -- Parentesco corrigido, vínculo conferido ou desfeito: só o Histórico conta, porque a ficha não muda.
  select coalesce(array_agg(distinct (l.old_data ->> 'student_id')::uuid), '{}') into v_relinked
  from public.audit_logs l
  where l.academy_id = p_academy_id and l.created_at >= v_import.created_at
    and l.entity = 'student_guardians' and l.action in ('update', 'delete');

  -- Uma consulta nova depois da trava: enxerga o que terminou de ser gravado enquanto ela era pedida.
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.full_name, 'number', x.registration_number,
                                               'reason', x.why)), '[]')
  into v_rows
  from (
    select s.id, s.full_name, s.registration_number, case
      when not s.id = any (v_free)
        or exists (select 1 from public.student_guardians k
                   where k.student_id = s.id and k.guardian_id = any (v_guardians) and not k.guardian_id = any (v_free_guardians))
        then 'busy'
      when s.archived_at is not null then 'archived'
      when exists (select 1 from public.attendance a where a.student_id = s.id) then 'attendance'
      when exists (select 1 from public.invoices v where v.student_id = s.id) then 'finance'
      when exists (select 1 from public.graduations g where g.student_id = s.id)
        or exists (select 1 from public.student_ranks r where r.student_id = s.id) then 'graduation'
      when s.photo_path is not null then 'photo'
      when s.profile_id is not null
        or exists (select 1 from public.portal_invitations p where p.student_id = s.id)
        -- Apagar o vínculo revogaria o convite do responsável, mesmo o de quem tem outro filho aqui.
        or exists (select 1 from public.student_guardians k join public.portal_invitations p on p.guardian_id = k.guardian_id
                   where k.student_id = s.id and (k.guardian_id = any (v_guardians) or (p.accepted_at is null and p.revoked_at is null)))
        then 'portal'
      when exists (select 1 from public.competition_entries c where c.student_id = s.id) then 'championship'
      when exists (select 1 from public.student_notes n where n.student_id = s.id) then 'note'
      when exists (select 1 from public.leads l where l.converted_student_id = s.id) then 'lead'
      when exists (select 1 from public.alerts a join public.alert_events e on e.alert_id = a.id
                   where a.academy_id = p_academy_id and a.student_id = s.id and e.actor_id is not null) then 'contact'
      when s.updated_at <> s.created_at
        or exists (select 1 from public.student_status_events e
                   where e.student_id = s.id and e.changed_at <> v_import.created_at)
        or exists (select 1 from public.student_guardians g
                   where g.student_id = s.id and g.linked_at <> v_import.created_at)
        or s.id = any (v_relinked)
        or exists (select 1 from public.student_planned_absences pa where pa.student_id = s.id)
        or exists (select 1 from public.student_guardians k join public.guardians g on g.id = k.guardian_id
                   where k.student_id = s.id and g.id = any (v_guardians) and g.updated_at <> g.created_at)
        -- Turma ou plano ligado, encerrado ou anulado por alguém, e não por uma planilha.
        or exists (select 1 from public.class_enrollments e
                   where e.student_id = s.id and (e.ends_on is not null or not exists (
                     select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = e.created_at)))
        or exists (select 1 from public.student_subscriptions u
                   where u.student_id = s.id and (u.ends_on is not null or u.voided_at is not null or not exists (
                     select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = u.created_at)))
        then 'edited'
      end as why
    from public.students s where s.id = any (v_ids)
  ) x;

  if v_commit then
    select coalesce(array_agg((r.value ->> 'id')::uuid), '{}') into v_gone
    from jsonb_array_elements(v_rows) as r(value) where r.value ->> 'reason' is null;
    if not v_gone <@ coalesce(p_confirmed, '{}') then raise exception 'import_undo_changed'; end if;
    if cardinality(v_gone) > 0 then
      -- O que o sistema fez sozinho com estes alunos (avisos) e o que a planilha trouxe (turma e plano).
      delete from public.alerts a where a.academy_id = p_academy_id and a.student_id = any (v_gone);
      delete from public.class_enrollments e where e.academy_id = p_academy_id and e.student_id = any (v_gone);
      delete from public.student_subscriptions u where u.academy_id = p_academy_id and u.student_id = any (v_gone);
      -- Vínculo, evento de nascimento e datas da faixa saem com a ficha.
      delete from public.students s where s.academy_id = p_academy_id and s.id = any (v_gone);
      -- O responsável criado junto, se não sobrou nenhum aluno dele.
      delete from public.guardians g
      where g.id = any (v_guardians) and not exists (select 1 from public.student_guardians k where k.guardian_id = g.id);

      perform set_config('beltflow.undo_import', p_import_id::text, true);
      update public.student_imports i
      set undone_at = now(), undone_by = (select auth.uid()), undone_count = i.undone_count + cardinality(v_gone)
      where i.id = p_import_id;
      perform set_config('beltflow.undo_import', '', true);
    end if;
  end if;

  return query
    select (r.value ->> 'id')::uuid, r.value ->> 'name', (r.value ->> 'number')::integer,
           case when r.value ->> 'reason' is null then 'remove' else 'keep' end, r.value ->> 'reason'
    from jsonb_array_elements(v_rows) as r(value)
    order by r.value ->> 'reason' is null, r.value ->> 'name', (r.value ->> 'number')::integer;
end;
$$;
