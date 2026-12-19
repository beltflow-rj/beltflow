-- =============================================================================
-- BeltFlow — Sprint 03 — Turmas, grade semanal, aulas e frequência
-- Tabelas: classes, class_schedules, class_enrollments, class_sessions, attendance.
-- Princípios mantidos das sprints anteriores: RLS deny-by-default, grants
-- explícitos, escrita somente via RPC SECURITY DEFINER (search_path vazio),
-- tenant resolvido no servidor e chaves compostas impedindo vínculo entre
-- academias. Decisões aprovadas (docs/DECISIONS.md):
--   D-S3-2  o professor matricula e desmatricula, como o dono e o admin;
--   D-S3-3  a falta justificada sai do denominador (o cálculo fica no TypeScript);
--   D-S3-4  o professor mexe na chamada até 48 h depois do FIM da aula;
--   D-S3-5  a aula nasce na hora, ao abrir a chamada (abertura idempotente);
--   D-S3-6  a faixa etária da turma só gera aviso: o banco não bloqueia;
--   D-S3-8  a capacidade da turma é só informativa;
--   D-S3-9  um professor responsável por aula, que pode ser trocado;
--   D-S3-10 o financeiro vê só o percentual, nunca o detalhe das presenças.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.class_audience    as enum ('kids', 'adults', 'all');
create type public.session_status    as enum ('open', 'closed', 'cancelled');
create type public.attendance_status as enum ('present', 'absent', 'excused');

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- Todo CHECK tem nome explícito (o teste unitário db-mirror lê os nomes).
-- Chaves compostas (academy_id, ...) mantêm cada vínculo dentro de UMA academia,
-- mesmo por SQL direto.
-- -----------------------------------------------------------------------------
create table public.classes (
  id                     uuid primary key default gen_random_uuid(),
  academy_id             uuid not null references public.academies (id) on delete restrict,
  name                   text not null,
  audience               public.class_audience not null default 'all',
  min_age                smallint,
  max_age                smallint,
  default_instructor_id  uuid,
  capacity               smallint,
  archived_at            timestamptz,
  created_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (academy_id, id),
  constraint classes_name_length check (char_length(btrim(name)) between 2 and 80),
  constraint classes_min_age_range check (min_age between 0 and 99),
  constraint classes_max_age_range check (max_age between 0 and 99),
  constraint classes_age_order check (min_age is null or max_age is null or min_age <= max_age),
  constraint classes_capacity_range check (capacity between 1 and 500),
  foreign key (academy_id, default_instructor_id)
    references public.instructors (academy_id, id) on delete set null (default_instructor_id)
);
comment on table public.classes is
  'Turma. Arquivada (archived_at) = inativa. Faixa etária só gera aviso (D-S3-6); capacidade só informativa (D-S3-8).';
-- Nome único entre as turmas não arquivadas da academia, sem diferenciar maiúsculas.
create unique index classes_name_unique on public.classes (academy_id, lower(btrim(name))) where archived_at is null;
create index classes_academy_active_idx on public.classes (academy_id) where archived_at is null;

create table public.class_schedules (
  id                uuid primary key default gen_random_uuid(),
  academy_id        uuid not null references public.academies (id) on delete restrict,
  class_id          uuid not null,
  weekday           smallint not null,
  starts_at         time not null,
  duration_minutes  smallint not null,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (academy_id, id),
  unique (class_id, weekday, starts_at),
  constraint class_schedules_weekday_range check (weekday between 0 and 6),
  constraint class_schedules_whole_minute check (extract(second from starts_at) = 0),
  -- O tipo time aceita 24:00:00, que é a meia-noite do dia SEGUINTE: a aula cairia em outra data.
  constraint class_schedules_starts_before_midnight check (starts_at < time '24:00'),
  constraint class_schedules_duration_range check (duration_minutes between 15 and 300),
  foreign key (academy_id, class_id) references public.classes (academy_id, id) on delete cascade
);
comment on table public.class_schedules is
  'Grade semanal na hora LOCAL da academia. weekday 0 = domingo (extract(dow) e getUTCDay()). '
  'Horário que sai da grade é desativado, nunca apagado: as aulas guardam de onde vieram.';
create index class_schedules_academy_weekday_idx on public.class_schedules (academy_id, weekday) where active;

create table public.class_enrollments (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  class_id     uuid not null,
  student_id   uuid not null,
  starts_on    date not null,
  ends_on      date,
  enrolled_by  uuid references public.profiles (id) on delete set null,
  ended_by     uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (academy_id, id),
  constraint class_enrollments_date_order check (ends_on is null or ends_on >= starts_on),
  foreign key (academy_id, class_id) references public.classes (academy_id, id) on delete restrict,
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict
);
comment on table public.class_enrollments is
  'Aluno na turma, com histórico: desmatricular só preenche ends_on (último dia, inclusive). '
  'A matrícula cobre o dia D quando starts_on <= D e (ends_on is null ou ends_on >= D). '
  'Rematricular no mesmo dia pode sobrepor linhas: pergunte sempre com EXISTS, nunca com join.';
-- Uma matrícula aberta por aluno e turma.
create unique index class_enrollments_open_unique on public.class_enrollments (class_id, student_id) where ends_on is null;
create index class_enrollments_student_idx on public.class_enrollments (student_id) where ends_on is null;
-- Matrículas abertas OU encerradas de uma turma: lista da chamada, avulso e faltas do fechamento.
create index class_enrollments_class_student_idx on public.class_enrollments (class_id, student_id);

create table public.class_sessions (
  id                uuid primary key default gen_random_uuid(),
  academy_id        uuid not null references public.academies (id) on delete restrict,
  class_id          uuid not null,
  schedule_id       uuid,
  session_date      date not null,
  starts_at         timestamptz not null,
  duration_minutes  smallint not null,
  instructor_id     uuid,
  status            public.session_status not null default 'open',
  opened_by         uuid references public.profiles (id) on delete set null,
  opened_at         timestamptz not null default now(),
  closed_by         uuid references public.profiles (id) on delete set null,
  closed_at         timestamptz,
  cancelled_by      uuid references public.profiles (id) on delete set null,
  cancelled_at      timestamptz,
  cancel_reason     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (academy_id, id),
  unique (class_id, starts_at),
  constraint class_sessions_duration_range check (duration_minutes between 15 and 300),
  constraint class_sessions_cancel_reason_length
    check (cancel_reason is null or char_length(btrim(cancel_reason)) between 3 and 300),
  constraint class_sessions_cancel_consistency check ((status = 'cancelled') = (cancel_reason is not null)),
  foreign key (academy_id, class_id) references public.classes (academy_id, id) on delete restrict,
  foreign key (academy_id, schedule_id)
    references public.class_schedules (academy_id, id) on delete set null (schedule_id),
  foreign key (academy_id, instructor_id)
    references public.instructors (academy_id, id) on delete set null (instructor_id)
);
comment on table public.class_sessions is
  'Aula que aconteceu, criada sob demanda ao abrir a chamada (D-S3-5). Uma por turma e início, e uma '
  'por horário da grade e data. schedule_id nulo = aula extra. session_date é a data local no fuso da '
  'academia; starts_at, o instante absoluto.';
create index class_sessions_academy_date_idx on public.class_sessions (academy_id, session_date);
create index class_sessions_class_starts_idx on public.class_sessions (class_id, starts_at desc);
-- Uma aula por horário da grade e data LOCAL. O instante de início depende do fuso da academia:
-- sem isto, trocar o fuso criaria uma segunda aula para um horário já aberto (open_session).
create unique index class_sessions_schedule_date_unique on public.class_sessions (schedule_id, session_date)
  where schedule_id is not null;

create table public.attendance (
  id           uuid not null default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  session_id   uuid not null,
  student_id   uuid not null,
  status       public.attendance_status not null,
  drop_in      boolean not null default false,
  recorded_by  uuid references public.profiles (id) on delete set null,
  recorded_at  timestamptz not null default now(),
  primary key (session_id, student_id),
  unique (id),
  -- Avulso só pode estar presente (a RPC já garante; aqui vale também para SQL direto).
  constraint attendance_drop_in_present check (not drop_in or status = 'present'),
  foreign key (academy_id, session_id) references public.class_sessions (academy_id, id) on delete cascade,
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict
);
comment on table public.attendance is
  'Presença: um registro por aluno e aula (chave primária). drop_in (avulso) = sem matrícula na turma '
  'cobrindo a data da aula; calculado pela RPC, nunca enviado pelo cliente. id identifica a linha na auditoria.';
create index attendance_student_idx on public.attendance (student_id);
create index attendance_academy_idx on public.attendance (academy_id);

-- -----------------------------------------------------------------------------
-- 3. Funções auxiliares
-- -----------------------------------------------------------------------------
-- Janela do professor (D-S3-4): até 48 horas depois do FIM da aula. Dono e admin
-- não têm janela. Espelhada em canEditSession (src/lib/permissions/roles.ts).
create function private.session_window_open(p_starts_at timestamptz, p_duration_minutes smallint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select now() <= p_starts_at + make_interval(mins => p_duration_minutes) + interval '48 hours';
$$;

-- -----------------------------------------------------------------------------
-- 4. Triggers de manutenção e auditoria
-- -----------------------------------------------------------------------------
create trigger classes_updated_at before update on public.classes
  for each row execute function private.set_updated_at();
create trigger class_schedules_updated_at before update on public.class_schedules
  for each row execute function private.set_updated_at();
create trigger class_sessions_updated_at before update on public.class_sessions
  for each row execute function private.set_updated_at();

-- Toda escrita fica no audit_logs, inclusive a correção de uma presença depois de
-- a chamada fechar: quem mudou, quando, o antes e o depois.
create trigger classes_audit after insert or update or delete on public.classes
  for each row execute function private.audit_row();
create trigger class_schedules_audit after insert or update or delete on public.class_schedules
  for each row execute function private.audit_row();
create trigger class_enrollments_audit after insert or update or delete on public.class_enrollments
  for each row execute function private.audit_row();
create trigger class_sessions_audit after insert or update or delete on public.class_sessions
  for each row execute function private.audit_row();
create trigger attendance_audit after insert or update or delete on public.attendance
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 5. RLS e grants
-- Leitura direta pela equipe da academia. Escrita SÓ pelas RPCs abaixo: ninguém
-- tem INSERT, UPDATE ou DELETE direto nestas tabelas.
-- -----------------------------------------------------------------------------
alter table public.classes           enable row level security;
alter table public.class_schedules   enable row level security;
alter table public.class_enrollments enable row level security;
alter table public.class_sessions    enable row level security;
alter table public.attendance        enable row level security;

revoke all on public.classes, public.class_schedules, public.class_enrollments, public.class_sessions,
  public.attendance from anon, authenticated;
grant select on public.classes, public.class_schedules, public.class_enrollments, public.class_sessions,
  public.attendance to authenticated;

-- Turmas, grade, matrículas e aulas: toda a equipe vê, inclusive o financeiro.
create policy classes_select on public.classes for select to authenticated
  using (private.is_academy_member(academy_id));
create policy class_schedules_select on public.class_schedules for select to authenticated
  using (private.is_academy_member(academy_id));
create policy class_enrollments_select on public.class_enrollments for select to authenticated
  using (private.is_academy_member(academy_id));
create policy class_sessions_select on public.class_sessions for select to authenticated
  using (private.is_academy_member(academy_id));
-- Detalhe das presenças: o financeiro NÃO lê (D-S3-10). Ele vê só o percentual de
-- frequência, pela RPC student_attendance_summary.
create policy attendance_select on public.attendance for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- 6. RPCs
-- -----------------------------------------------------------------------------
-- Cria (p_class_id nulo) ou edita a turma e substitui a grade ativa, numa transação só.
-- p_schedules: lista JSON (até 28 horários) de
--   {"weekday": 0-6, "starts_at": "HH:MM", "duration_minutes": 15-300}.
-- Qualquer outra forma (inclusive chave a mais), ou dia e hora repetidos: invalid_schedule.
create function public.save_class(
  p_academy_id uuid, p_class_id uuid, p_name text, p_audience public.class_audience,
  p_min_age smallint, p_max_age smallint, p_default_instructor_id uuid, p_capacity smallint,
  p_schedules jsonb
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := p_class_id;
  v_name text := btrim(p_name);
  v_class public.classes;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);

  if v_id is not null then
    select * into v_class from public.classes c where c.id = v_id and c.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    if v_class.archived_at is not null then raise exception 'class_archived'; end if;
  end if;

  -- Professor padrão: ativo e da mesma academia.
  if p_default_instructor_id is not null and not exists (
    select 1 from public.instructors i
    where i.id = p_default_instructor_id and i.academy_id = p_academy_id and i.active
  ) then raise exception 'not_found'; end if;

  -- Mesmo critério do índice classes_name_unique.
  if exists (
    select 1 from public.classes c
    where c.academy_id = p_academy_id and c.archived_at is null
      and lower(btrim(c.name)) = lower(v_name)
      and c.id is distinct from v_id
  ) then raise exception 'class_name_taken'; end if;

  -- Grade. Cada expressão abaixo dá true ou false (nunca null), e o CASE só converte
  -- para inteiro o que já passou no padrão.
  if p_schedules is null or jsonb_typeof(p_schedules) is distinct from 'array' then
    raise exception 'invalid_schedule';
  end if;
  if jsonb_array_length(p_schedules) > 28 then raise exception 'invalid_schedule'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_schedules) e (item)
    where case
      when jsonb_typeof(e.item) is distinct from 'object' then true
      else not (
        e.item - array['weekday', 'starts_at', 'duration_minutes'] = '{}'::jsonb
        and jsonb_typeof(e.item -> 'weekday') is not distinct from 'number'
        and coalesce(e.item ->> 'weekday', '') ~ '^[0-6]$'
        and jsonb_typeof(e.item -> 'starts_at') is not distinct from 'string'
        and coalesce(e.item ->> 'starts_at', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and jsonb_typeof(e.item -> 'duration_minutes') is not distinct from 'number'
        and case
              when coalesce(e.item ->> 'duration_minutes', '') ~ '^[0-9]{1,3}$'
                then (e.item ->> 'duration_minutes')::integer between 15 and 300
              else false
            end
      )
    end
  ) then raise exception 'invalid_schedule'; end if;
  if (select count(*) from jsonb_array_elements(p_schedules))
     <> (select count(distinct (e.item ->> 'weekday', e.item ->> 'starts_at'))
         from jsonb_array_elements(p_schedules) e (item)) then
    raise exception 'invalid_schedule';
  end if;

  begin
    if v_id is null then
      insert into public.classes (
        academy_id, name, audience, min_age, max_age, default_instructor_id, capacity, created_by
      ) values (
        p_academy_id, v_name, coalesce(p_audience, 'all'), p_min_age, p_max_age, p_default_instructor_id,
        p_capacity, (select auth.uid())
      ) returning id into v_id;
    else
      update public.classes
        set name = v_name, audience = coalesce(p_audience, 'all'), min_age = p_min_age, max_age = p_max_age,
            default_instructor_id = p_default_instructor_id, capacity = p_capacity
        where id = v_id;
    end if;
  exception when unique_violation then
    -- Dois gestores gravando o mesmo nome ao mesmo tempo: o segundo cai no índice único.
    raise exception 'class_name_taken';
  end;

  -- Cada horário enviado fica ativo, com a duração nova (só grava o que mudou)...
  insert into public.class_schedules as s (academy_id, class_id, weekday, starts_at, duration_minutes)
  select p_academy_id, v_id, (e.item ->> 'weekday')::smallint, (e.item ->> 'starts_at')::time,
         (e.item ->> 'duration_minutes')::smallint
  from jsonb_array_elements(p_schedules) e (item)
  on conflict (class_id, weekday, starts_at) do update
    set duration_minutes = excluded.duration_minutes, active = true
    where s.duration_minutes is distinct from excluded.duration_minutes or not s.active;

  -- ...e os demais horários ativos da turma saem da grade: desativados, nunca apagados.
  update public.class_schedules s set active = false
  where s.class_id = v_id and s.active
    and not exists (
      select 1 from jsonb_array_elements(p_schedules) e (item)
      where (e.item ->> 'weekday')::smallint = s.weekday and (e.item ->> 'starts_at')::time = s.starts_at
    );

  return v_id;
end;
$$;

create function public.set_class_archived(p_class_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
begin
  select * into v_class from public.classes c where c.id = p_class_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_class.academy_id, array['owner', 'admin']::public.academy_role[]);

  if coalesce(p_archived, false) then
    -- Arquivar de novo mantém a data do primeiro arquivamento.
    update public.classes set archived_at = coalesce(archived_at, now()) where id = v_class.id;
  else
    -- Ao sair do arquivo, a turma volta a disputar o nome com as turmas ativas.
    if v_class.archived_at is not null and exists (
      select 1 from public.classes c
      where c.academy_id = v_class.academy_id and c.archived_at is null and c.id <> v_class.id
        and lower(btrim(c.name)) = lower(btrim(v_class.name))
    ) then raise exception 'class_name_taken'; end if;
    begin
      update public.classes set archived_at = null where id = v_class.id;
    exception when unique_violation then
      raise exception 'class_name_taken';
    end;
  end if;
end;
$$;

-- Matricula o aluno na turma a partir de hoje (fuso da academia). A faixa etária
-- NÃO bloqueia (D-S3-6): o aviso fica na tela.
create function public.enroll_student(p_class_id uuid, p_student_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
  v_student public.students;
  v_id uuid;
begin
  select * into v_class from public.classes c where c.id = p_class_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_class.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_class.archived_at is not null then raise exception 'class_archived'; end if;

  -- Aluno de outra academia é tratado como inexistente (não revela nada).
  select * into v_student from public.students s where s.id = p_student_id and s.academy_id = v_class.academy_id;
  if not found then raise exception 'not_found'; end if;
  if v_student.archived_at is not null or v_student.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'student_not_eligible';
  end if;

  -- O índice único class_enrollments_open_unique decide, inclusive com duas gravações simultâneas.
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
  values (v_class.academy_id, v_class.id, v_student.id, private.today_in(v_class.academy_id), (select auth.uid()))
  on conflict (class_id, student_id) where ends_on is null do nothing
  returning id into v_id;
  if v_id is null then raise exception 'already_enrolled'; end if;
  return v_id;
end;
$$;

-- Encerra a matrícula aberta: hoje (fuso da academia) é o último dia matriculado.
create function public.unenroll_student(p_class_id uuid, p_student_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
begin
  select * into v_class from public.classes c where c.id = p_class_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_class.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);

  -- greatest(): se o fuso da academia mudar para trás, o fim nunca fica antes do início.
  update public.class_enrollments e
    set ends_on = greatest(e.starts_on, private.today_in(v_class.academy_id)), ended_by = (select auth.uid())
    where e.class_id = v_class.id and e.student_id = p_student_id and e.ends_on is null;
  if not found then raise exception 'not_enrolled'; end if;
end;
$$;

-- Abre a chamada (D-S3-5). Com p_schedule_id, a hora e a duração vêm da grade e
-- p_start_time e p_duration_minutes são ignorados; sem ele, é uma aula extra.
-- Idempotente: tocar de novo, ou em dois celulares ao mesmo tempo, devolve a
-- mesma aula, qualquer que seja o status dela. O horário da grade vale pela data
-- LOCAL (schedule_id, session_date): se o fuso da academia mudar, o mesmo horário na
-- mesma data continua sendo a mesma aula. A aula extra vale pelo instante de início.
create function public.open_session(
  p_class_id uuid, p_schedule_id uuid, p_session_date date, p_start_time time, p_duration_minutes smallint
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
  v_schedule public.class_schedules;
  v_role public.academy_role;
  v_start_time time;
  v_duration smallint;
  v_starts_at timestamptz;
  v_id uuid;
begin
  select * into v_class from public.classes c where c.id = p_class_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_class.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_class.archived_at is not null then raise exception 'class_archived'; end if;
  -- Data finita e de 2000 em diante: o tipo date aceita '-infinity' e anos absurdos (até antes
  -- de Cristo), aulas que nenhuma tela de período mostraria. Espelho: MIN_SESSION_DATE (Zod).
  if p_session_date is null or not isfinite(p_session_date) or p_session_date < date '2000-01-01' then
    raise exception 'invalid_session';
  end if;
  if p_session_date > private.today_in(v_class.academy_id) then raise exception 'session_in_future'; end if;

  if p_schedule_id is not null then
    select * into v_schedule from public.class_schedules s where s.id = p_schedule_id and s.class_id = v_class.id;
    if not found then raise exception 'not_found'; end if;
    if not v_schedule.active then raise exception 'schedule_inactive'; end if;
    -- is distinct from: uma comparação com nulo nunca deixa passar um dia da semana errado.
    if extract(dow from p_session_date) is distinct from v_schedule.weekday then
      raise exception 'schedule_weekday_mismatch';
    end if;
    v_start_time := v_schedule.starts_at;
    v_duration := v_schedule.duration_minutes;
  else
    -- Aula extra: hora em minuto cheio antes de 24:00 (o time aceita 24:00, a meia-noite do dia
    -- seguinte, que cairia em outra data) e duração de 15 a 300 minutos, como na grade.
    if p_start_time is null or p_duration_minutes is null
       or p_start_time >= time '24:00'
       or extract(second from p_start_time) <> 0
       or p_duration_minutes not between 15 and 300 then
      raise exception 'invalid_session';
    end if;
    v_start_time := p_start_time;
    v_duration := p_duration_minutes;
  end if;

  -- Hora local da academia → instante absoluto.
  v_starts_at := (p_session_date + v_start_time) at time zone private.academy_timezone(v_class.academy_id);

  if v_role = 'instructor' and not private.session_window_open(v_starts_at, v_duration) then
    raise exception 'correction_window_expired';
  end if;

  insert into public.class_sessions (
    academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes, instructor_id, opened_by
  ) values (
    v_class.academy_id, v_class.id, p_schedule_id, p_session_date, v_starts_at, v_duration,
    -- O professor padrão da turma, se continuar ativo (D-S3-9: troca por set_session_instructor).
    (select i.id from public.instructors i where i.id = v_class.default_instructor_id and i.active),
    (select auth.uid())
  )
  -- Sem alvo: as duas unicidades (turma e início; horário da grade e data) caem aqui.
  on conflict do nothing
  returning id into v_id;

  -- Já existia: o mesmo horário da grade na mesma data ou, se não, a mesma turma no mesmo início.
  if v_id is null and p_schedule_id is not null then
    select s.id into v_id from public.class_sessions s
    where s.schedule_id = p_schedule_id and s.session_date = p_session_date;
  end if;
  if v_id is null then
    select s.id into v_id from public.class_sessions s where s.class_id = v_class.id and s.starts_at = v_starts_at;
  end if;
  return v_id;
end;
$$;

-- Registra ou corrige marcações de um aluno ou da turma inteira. Vale também com a
-- chamada fechada (correção) e para corrigir a marcação de quem saiu depois da aula.
-- p_entries: lista JSON (1 a 300) de
--   {"student_id": uuid, "status": "present" | "absent" | "excused" | null};
-- status null apaga a marcação. Devolve quantas linhas mudaram de fato.
create function public.record_attendance(p_session_id uuid, p_entries jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
  v_student_ids uuid[];
  v_statuses public.attendance_status[];
  v_drop_ins boolean[];
  v_deleted integer;
  v_upserted integer;
begin
  -- Lock da aula: gravações da mesma chamada (dois celulares) entram em fila.
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;
  if v_session.session_date > private.today_in(v_session.academy_id) then raise exception 'session_in_future'; end if;
  -- Professor: só dentro da janela de 48 h, com a chamada aberta ou fechada. Dono e admin: sem janela.
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;

  -- Forma das marcações. Cada expressão abaixo dá true ou false (nunca null).
  if p_entries is null or jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'invalid_attendance';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 300 then raise exception 'invalid_attendance'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_entries) e (item)
    where case
      when jsonb_typeof(e.item) is distinct from 'object' then true
      else not (
        e.item - array['student_id', 'status'] = '{}'::jsonb
        and jsonb_typeof(e.item -> 'student_id') is not distinct from 'string'
        and coalesce(e.item ->> 'student_id', '')
              ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (jsonb_typeof(e.item -> 'status') is not distinct from 'null'
             or coalesce(e.item ->> 'status', '') = any (enum_range(null::public.attendance_status)::text[]))
      )
    end
  ) then raise exception 'invalid_attendance'; end if;

  select array_agg((e.item ->> 'student_id')::uuid order by e.ord),
         array_agg((e.item ->> 'status')::public.attendance_status order by e.ord)
    into v_student_ids, v_statuses
  from jsonb_array_elements(p_entries) with ordinality e (item, ord);

  if (select count(distinct x.student_id) from unnest(v_student_ids) x (student_id))
     <> cardinality(v_student_ids) then
    raise exception 'invalid_attendance';
  end if;

  -- Aluno da academia (senão, não encontrado).
  if exists (
    select 1 from unnest(v_student_ids) x (student_id)
    where not exists (
      select 1 from public.students s where s.id = x.student_id and s.academy_id = v_session.academy_id
    )
  ) then raise exception 'not_found'; end if;
  -- Marcação NOVA só para aluno não arquivado e experimental, ativo ou trancado. Corrigir ou
  -- apagar uma marcação que já existe vale para qualquer aluno: quem saiu depois da aula pode
  -- ter uma falta errada (do fechamento, por exemplo) contando na frequência. A aula está
  -- travada (for update), então as marcações dela não mudam no meio desta conferência.
  if exists (
    select 1 from unnest(v_student_ids, v_statuses) x (student_id, status)
    join public.students s on s.id = x.student_id
    where x.status is not null
      and not exists (
        select 1 from public.attendance a where a.session_id = v_session.id and a.student_id = x.student_id
      )
      and (s.archived_at is not null or s.status not in ('experimental', 'active', 'on_leave'))
  ) then raise exception 'student_not_eligible'; end if;

  -- Avulso: sem matrícula na turma cobrindo a data da aula. Calculado aqui, nunca vem do cliente.
  select array_agg(not exists (
           select 1 from public.class_enrollments ce
           where ce.class_id = v_session.class_id and ce.student_id = x.student_id
             and ce.starts_on <= v_session.session_date
             and (ce.ends_on is null or ce.ends_on >= v_session.session_date)
         ) order by x.ord)
    into v_drop_ins
  from unnest(v_student_ids) with ordinality x (student_id, ord);

  -- O avulso só pode ser marcado presente (ou desmarcado).
  if exists (
    select 1 from unnest(v_statuses, v_drop_ins) x (status, drop_in)
    where x.drop_in and x.status is not null and x.status <> 'present'
  ) then raise exception 'invalid_attendance'; end if;

  delete from public.attendance a
  using unnest(v_student_ids, v_statuses) x (student_id, status)
  where a.session_id = v_session.id and a.student_id = x.student_id and x.status is null;
  get diagnostics v_deleted = row_count;

  -- Um registro por aluno e aula (chave primária): marcar de novo atualiza o mesmo
  -- registro. Só grava (e só audita) o que mudou.
  insert into public.attendance as a (academy_id, session_id, student_id, status, drop_in, recorded_by)
  select v_session.academy_id, v_session.id, x.student_id, x.status, x.drop_in, (select auth.uid())
  from unnest(v_student_ids, v_statuses, v_drop_ins) x (student_id, status, drop_in)
  where x.status is not null
  on conflict (session_id, student_id) do update
    set status = excluded.status, drop_in = excluded.drop_in,
        recorded_by = excluded.recorded_by, recorded_at = now()
    where a.status is distinct from excluded.status or a.drop_in is distinct from excluded.drop_in;
  get diagnostics v_upserted = row_count;

  return v_deleted + v_upserted;
end;
$$;

-- Fecha a chamada: quem estava matriculado na data da aula, experimental ou ativo,
-- não arquivado e sem marcação leva falta. Aluno trancado (on_leave) não leva.
-- Devolve quantas faltas foram criadas; chamada já fechada devolve 0.
create function public.close_session(p_session_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
  v_absences integer;
begin
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;
  if v_session.status = 'closed' then return 0; end if;
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;

  insert into public.attendance (academy_id, session_id, student_id, status, drop_in, recorded_by)
  select v_session.academy_id, v_session.id, s.id, 'absent', false, (select auth.uid())
  from public.students s
  where s.academy_id = v_session.academy_id
    and s.archived_at is null
    and s.status in ('experimental', 'active')
    and exists (
      select 1 from public.class_enrollments ce
      where ce.class_id = v_session.class_id and ce.student_id = s.id
        and ce.starts_on <= v_session.session_date
        and (ce.ends_on is null or ce.ends_on >= v_session.session_date)
    )
  on conflict (session_id, student_id) do nothing;
  get diagnostics v_absences = row_count;

  update public.class_sessions
    set status = 'closed', closed_at = now(), closed_by = (select auth.uid())
    where id = v_session.id;
  return v_absences;
end;
$$;

-- Cancela uma aula sem marcações (chuva, feriado), com motivo.
create function public.cancel_session(p_session_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
begin
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'cancelled' then return; end if;
  if v_session.status = 'closed' then raise exception 'session_closed'; end if;
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;
  if exists (select 1 from public.attendance a where a.session_id = v_session.id) then
    raise exception 'session_has_attendance';
  end if;
  if char_length(coalesce(btrim(p_reason), '')) not between 3 and 300 then raise exception 'reason_required'; end if;

  update public.class_sessions
    set status = 'cancelled', cancel_reason = btrim(p_reason), cancelled_at = now(), cancelled_by = (select auth.uid())
    where id = v_session.id;
end;
$$;

-- Troca o professor responsável pela aula (D-S3-9). Nulo tira o professor.
create function public.set_session_instructor(p_session_id uuid, p_instructor_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
begin
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;
  if p_instructor_id is not null and not exists (
    select 1 from public.instructors i
    where i.id = p_instructor_id and i.academy_id = v_session.academy_id and i.active
  ) then raise exception 'not_found'; end if;

  update public.class_sessions set instructor_id = p_instructor_id where id = v_session.id;
end;
$$;

-- Percentual de frequência (D-S3-3): presenças ÷ (presenças + faltas), arredondado para o inteiro
-- mais próximo (meio para cima, como o Math.round do TypeScript); nulo sem aula que conte. A falta
-- justificada já ficou de fora das duas parcelas.
create function private.attendance_rate(p_present integer, p_absent integer)
returns integer
language sql immutable set search_path = ''
as $$
  select case when p_present + p_absent = 0 then null
              else round(p_present * 100.0 / (p_present + p_absent))::integer end;
$$;

-- Frequência do aluno no período (p_to - p_from de no máximo 366 dias): o percentual (rate) e as
-- contagens. A frequência segue a D-S3-3: presenças ÷ (presenças + faltas); a falta justificada
-- sai do denominador e aula cancelada nunca conta.
-- O financeiro recebe SÓ o percentual (D-S3-10): as contagens vêm nulas para ele, e ele só pede
-- os últimos 30 dias até hoje (lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS) no TypeScript). Com o
-- período à escolha (um dia só, ou janelas que deslizam), o número remontaria a chamada dia a
-- dia, o detalhe que a RLS de attendance esconde dele. Dono, admin e professor escolhem o
-- período e veem as contagens.
create function public.student_attendance_summary(p_student_id uuid, p_from date, p_to date)
returns table (present integer, absent integer, excused integer, rate integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_role public.academy_role;
  v_present integer;
  v_absent integer;
  v_excused integer;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_academy, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  -- Datas finitas antes da subtração: 'infinity' - data dá erro bruto, não invalid_period.
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) then
    raise exception 'invalid_period';
  end if;
  if p_from > p_to or p_to - p_from > 366 then raise exception 'invalid_period'; end if;
  if v_role = 'financial' and (p_to <> private.today_in(v_academy) or p_to - p_from <> 29) then
    raise exception 'forbidden';
  end if;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer,
         (count(*) filter (where a.status = 'excused'))::integer
    into v_present, v_absent, v_excused
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where a.student_id = p_student_id
    and cs.status <> 'cancelled'
    and cs.session_date between p_from and p_to;

  if v_role = 'financial' then
    return query select null::integer, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_present, v_absent, v_excused, private.attendance_rate(v_present, v_absent);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Grants
-- Funções novas nascem executáveis por PUBLIC (padrão do Postgres): anon e public
-- perdem o acesso aqui. Os grants explícitos ao authenticated das migrations
-- anteriores continuam valendo (este revoke não os toca). private.session_window_open
-- só roda dentro das RPCs SECURITY DEFINER acima: não é do authenticated.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.save_class(uuid, uuid, text, public.class_audience, smallint, smallint, uuid, smallint, jsonb),
  public.set_class_archived(uuid, boolean),
  public.enroll_student(uuid, uuid),
  public.unenroll_student(uuid, uuid),
  public.open_session(uuid, uuid, date, time, smallint),
  public.record_attendance(uuid, jsonb),
  public.close_session(uuid),
  public.cancel_session(uuid, text),
  public.set_session_instructor(uuid, uuid),
  public.student_attendance_summary(uuid, date, date)
to authenticated;
