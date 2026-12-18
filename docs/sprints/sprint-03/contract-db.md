> **Contrato técnico do banco da Sprint 03.** Foi a especificação que os agentes seguiram para escrever a migration, as RPCs, o seed e os testes. O que mudou depois, na revisão adversarial, está em `docs/DECISIONS.md` e em `docs/DATABASE.md`, que descrevem o estado final.

# Sprint 03 — Technical contract (classes, schedules, sessions, attendance)

Source of truth for every builder. Approved product plan: `docs/sprints/SPRINT_03_PLAN.md` (decisions D-S3-1..10 approved "as proposed"; see `docs/DECISIONS.md`). Follow the conventions of `supabase/migrations/20261219000100_students.sql` and `20261219000300_security_hardening.sql` exactly (style, RLS, grants, SECURITY DEFINER + `set search_path = ''`, `private.require_role`, `raise exception '<key>'`). Code identifiers in English; user-facing text in Brazilian Portuguese. Synthetic data only.

If something in this contract is impossible or clearly wrong, do the closest safe thing and REPORT it explicitly in your final answer (never silently diverge).

## 1. Migration file
`supabase/migrations/20261220000100_classes_attendance.sql` (one file). Header comment in Portuguese like the Sprint 02 file. Sections: types, tables, helpers, triggers (updated_at + audit), RLS + grants, RPCs, final revoke/grant block.

## 2. Types
```sql
create type public.class_audience    as enum ('kids', 'adults', 'all');
create type public.session_status    as enum ('open', 'closed', 'cancelled');
create type public.attendance_status as enum ('present', 'absent', 'excused');
```

## 3. Tables (all with `unique (academy_id, id)` where they have `id`, composite FKs to stay inside one academy; NAMED check constraints — the db-mirror test requires explicit names, never anonymous CHECKs)

### public.classes
- id uuid pk default gen_random_uuid()
- academy_id uuid not null references public.academies(id) on delete restrict
- name text not null — `constraint classes_name_length check (char_length(btrim(name)) between 2 and 80)`
- audience public.class_audience not null default 'all'
- min_age smallint null — `constraint classes_min_age_range check (min_age between 0 and 99)`
- max_age smallint null — `constraint classes_max_age_range check (max_age between 0 and 99)`
- `constraint classes_age_order check (min_age is null or max_age is null or min_age <= max_age)`
- default_instructor_id uuid null — FK `(academy_id, default_instructor_id) references public.instructors (academy_id, id) on delete set null (default_instructor_id)`
- capacity smallint null — `constraint classes_capacity_range check (capacity between 1 and 500)` (informative only, D-S3-8)
- archived_at timestamptz null (archived = inactive; there is NO separate `active` column — implementation decision, simpler than the plan's active+archived)
- created_by uuid references public.profiles(id) on delete set null
- created_at / updated_at timestamptz not null default now()
- unique (academy_id, id)
- unique index `classes_name_unique` on (academy_id, lower(btrim(name))) where archived_at is null
- index on (academy_id) where archived_at is null

### public.class_schedules (weekly grid, local academy time)
- id uuid pk default gen_random_uuid()
- academy_id uuid not null references public.academies(id) on delete restrict
- class_id uuid not null — FK `(academy_id, class_id) references public.classes (academy_id, id) on delete cascade`
- weekday smallint not null — `constraint class_schedules_weekday_range check (weekday between 0 and 6)` (0 = Sunday, same as Postgres `extract(dow ...)` and JS `getUTCDay()`)
- starts_at time not null (local time, no time zone) — `constraint class_schedules_whole_minute check (extract(second from starts_at) = 0)`
- duration_minutes smallint not null — `constraint class_schedules_duration_range check (duration_minutes between 15 and 300)`
- active boolean not null default true (slots are deactivated, never deleted, so sessions keep their provenance)
- created_at / updated_at
- unique (academy_id, id); `unique (class_id, weekday, starts_at)`
- index (academy_id, weekday) where active

### public.class_enrollments (student in class; history kept)
- id uuid pk default gen_random_uuid()
- academy_id uuid not null references public.academies(id) on delete restrict
- class_id uuid not null — FK `(academy_id, class_id) references public.classes (academy_id, id) on delete restrict`
- student_id uuid not null — FK `(academy_id, student_id) references public.students (academy_id, id) on delete restrict`
- starts_on date not null
- ends_on date null (inclusive last day enrolled) — `constraint class_enrollments_date_order check (ends_on is null or ends_on >= starts_on)`
- enrolled_by uuid references public.profiles(id) on delete set null
- ended_by uuid references public.profiles(id) on delete set null
- created_at timestamptz not null default now()
- unique (academy_id, id)
- unique index `class_enrollments_open_unique` on (class_id, student_id) where ends_on is null  (one open enrollment per student and class)
- index (student_id) where ends_on is null

Enrollment covers a date D when `starts_on <= D and (ends_on is null or ends_on >= D)`. Always use EXISTS (never a join) when asking "was enrolled on D", because re-enrolling on the same day can create overlapping rows.

### public.class_sessions (a class that happened; created on demand, D-S3-5)
- id uuid pk default gen_random_uuid()
- academy_id uuid not null references public.academies(id) on delete restrict
- class_id uuid not null — FK `(academy_id, class_id) references public.classes (academy_id, id) on delete restrict`
- schedule_id uuid null (null = extra class) — FK `(academy_id, schedule_id) references public.class_schedules (academy_id, id) on delete set null (schedule_id)`
- session_date date not null (local date in the academy time zone at creation)
- starts_at timestamptz not null
- duration_minutes smallint not null — `constraint class_sessions_duration_range check (duration_minutes between 15 and 300)`
- instructor_id uuid null — FK `(academy_id, instructor_id) references public.instructors (academy_id, id) on delete set null (instructor_id)`
- status public.session_status not null default 'open'
- opened_by uuid references public.profiles(id) on delete set null; opened_at timestamptz not null default now()
- closed_by uuid references profiles on delete set null; closed_at timestamptz null
- cancelled_by uuid references profiles on delete set null; cancelled_at timestamptz null
- cancel_reason text null — `constraint class_sessions_cancel_reason_length check (cancel_reason is null or char_length(btrim(cancel_reason)) between 3 and 300)`
- `constraint class_sessions_cancel_consistency check ((status = 'cancelled') = (cancel_reason is not null))`
- created_at / updated_at
- unique (academy_id, id); `unique (class_id, starts_at)` — no duplicate session
- index (academy_id, session_date); index (class_id, starts_at desc)

### public.attendance (one record per student and session — enforced by the PK)
- id uuid not null default gen_random_uuid() — `unique (id)` (used by audit_row as entity_id)
- academy_id uuid not null references public.academies(id) on delete restrict
- session_id uuid not null — FK `(academy_id, session_id) references public.class_sessions (academy_id, id) on delete cascade`
- student_id uuid not null — FK `(academy_id, student_id) references public.students (academy_id, id) on delete restrict`
- status public.attendance_status not null
- drop_in boolean not null default false (computed by the RPC: true when the student had no enrollment in that class covering session_date; never sent by the client)
- recorded_by uuid references public.profiles(id) on delete set null
- recorded_at timestamptz not null default now()
- `primary key (session_id, student_id)`
- index (student_id); index (academy_id)

## 4. Helpers (private schema, SECURITY DEFINER, search_path = '')
- `private.session_window_open(p_starts_at timestamptz, p_duration_minutes smallint) returns boolean` = `now() <= p_starts_at + make_interval(mins => p_duration_minutes) + interval '48 hours'` (D-S3-4: 48 h after the END of the class).
- Reuse existing: `private.require_role`, `private.today_in(academy_id)`, `private.academy_timezone(academy_id)`, `private.is_academy_member`, `private.has_academy_role`.

## 5. Triggers
- `private.set_updated_at` on classes, class_schedules, class_sessions.
- `private.audit_row` (after insert or update or delete, for each row) on all 5 tables.

## 6. RLS and grants
- Enable RLS on the 5 tables. `revoke all ... from anon, authenticated`; `grant select ... to authenticated`. No direct INSERT/UPDATE/DELETE for anyone: writes only through RPCs.
- Policies (select, to authenticated):
  - classes_select, class_schedules_select, class_enrollments_select, class_sessions_select: `private.is_academy_member(academy_id)` (every role, financial included: "ver turmas, grade e sessões").
  - attendance_select: `private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[])` — financial does NOT read attendance details (D-S3-10).
- End of file: `revoke execute on all functions in schema public from public, anon; revoke execute on all functions in schema private from public, anon;` then `grant execute on function <each new public RPC with full signature> to authenticated;`. Do not grant the new private helpers to authenticated (they are only called inside SECURITY DEFINER functions). Re-grant any private helper that existing policies need ONLY if the blanket revoke removed a grant that existed before (check the previous migrations: e.g. `private.normalize_search(text)` and `private.photo_*` helpers were granted to authenticated — re-grant whatever was granted before so nothing regresses).

## 7. RPCs (public, `language plpgsql`, `security definer`, `set search_path = ''`)
Role arrays MUST be written literally as `private.require_role(<academy expr>, array['owner', 'admin', ...]::public.academy_role[])` (the db-mirror test parses this). "staff" = owner, admin, instructor. Load the target row first; `not found` → `raise exception 'not_found'` BEFORE the role check only when the academy is unknown (same pattern as Sprint 02).

| RPC | Returns | Roles | Rules |
|---|---|---|---|
| `save_class(p_academy_id uuid, p_class_id uuid, p_name text, p_audience public.class_audience, p_min_age smallint, p_max_age smallint, p_default_instructor_id uuid, p_capacity smallint, p_schedules jsonb)` | uuid | owner, admin | Insert when p_class_id is null, else update (`where id = p_class_id and academy_id = p_academy_id`, not found → `not_found`; archived → `class_archived`). Default instructor must exist in the academy and be active, else `not_found`. Name: btrim; explicit check against `classes_name_unique` → `class_name_taken`. p_schedules must be a JSON array (≤ 28 items) of `{"weekday": 0-6, "starts_at": "HH:MM", "duration_minutes": 15-300}`; anything else, or a duplicated (weekday, starts_at) → `invalid_schedule`. Replace the active grid: upsert each slot on (class_id, weekday, starts_at) setting duration and `active = true`; set `active = false` on this class's other active slots. One transaction. |
| `set_class_archived(p_class_id uuid, p_archived boolean)` | void | owner, admin | archived_at = now() / null. Unarchiving into a taken name → `class_name_taken`. |
| `enroll_student(p_class_id uuid, p_student_id uuid)` | uuid | owner, admin, instructor (D-S3-2) | class archived → `class_archived`; student must be in the same academy (else `not_found`), not archived and with status experimental, active or on_leave, else `student_not_eligible`; open enrollment exists → `already_enrolled`. starts_on = `private.today_in(academy)`. Age range is NOT enforced (D-S3-6: warning only, in the UI). |
| `unenroll_student(p_class_id uuid, p_student_id uuid)` | void | owner, admin, instructor | No open enrollment → `not_enrolled`. Sets ends_on = today (academy time zone), ended_by = auth.uid(). |
| `open_session(p_class_id uuid, p_schedule_id uuid, p_session_date date, p_start_time time, p_duration_minutes smallint)` | uuid | owner, admin, instructor | class archived → `class_archived`; p_session_date null → `invalid_session`; p_session_date > today (academy tz) → `session_in_future`. With p_schedule_id: schedule must belong to the class (else `not_found`), be active (else `schedule_inactive`) and match the weekday of p_session_date (`extract(dow ...)`, else `schedule_weekday_mismatch`); time and duration come from the schedule (ignore p_start_time/p_duration_minutes). Without schedule (extra class): p_start_time and p_duration_minutes required (else `invalid_session`). starts_at = `(p_session_date + v_time) at time zone private.academy_timezone(academy)`. Instructor only while `private.session_window_open(starts_at, duration)`, else `correction_window_expired`. IDEMPOTENT: `insert ... on conflict (class_id, starts_at) do nothing returning id`; if nothing returned, return the existing session id whatever its status. instructor_id = the class default instructor. opened_by = auth.uid(). |
| `record_attendance(p_session_id uuid, p_entries jsonb)` | integer (rows changed) | owner, admin, instructor | Lock the session `for update`. cancelled → `session_cancelled`; session_date > today → `session_in_future`; instructor outside the window → `correction_window_expired` (applies to open and closed sessions); owner/admin have no window. p_entries: JSON array, 1..300 items of `{"student_id": uuid, "status": "present"|"absent"|"excused"|null}`; malformed, unknown status or duplicated student → `invalid_attendance`. Each student must belong to the academy (`not_found`), not archived and status experimental/active/on_leave (`student_not_eligible`). drop_in = NOT EXISTS enrollment of that student in the session's class covering session_date. A drop-in may only be `present` (or null) → else `invalid_attendance`. status null = delete the record. Otherwise upsert `on conflict (session_id, student_id) do update set status, drop_in, recorded_by, recorded_at = now() where attendance.status is distinct from excluded.status or attendance.drop_in is distinct from excluded.drop_in`. Return the number of inserted/updated/deleted rows. Works on closed sessions too (corrections). |
| `close_session(p_session_id uuid)` | integer (absences created) | owner, admin, instructor | Lock `for update`. cancelled → `session_cancelled`; already closed → return 0 (idempotent); instructor outside window → `correction_window_expired`. Insert `absent` (drop_in false, recorded_by auth.uid()) for every student enrolled in the class on session_date (EXISTS covering enrollment), status experimental or active, not archived, without an attendance row (`on conflict do nothing`). on_leave students are NOT marked absent. Then status = closed, closed_at = now(), closed_by = auth.uid(). |
| `cancel_session(p_session_id uuid, p_reason text)` | void | owner, admin, instructor | Lock. already cancelled → return (idempotent); closed → `session_closed`; instructor outside window → `correction_window_expired`; any attendance row exists → `session_has_attendance`; btrim(p_reason) length 3..300 else `reason_required`. Sets status cancelled, cancel_reason, cancelled_at, cancelled_by. |
| `set_session_instructor(p_session_id uuid, p_instructor_id uuid)` | void | owner, admin, instructor | cancelled → `session_cancelled`; instructor outside window → `correction_window_expired`; p_instructor_id null clears; otherwise must be an ACTIVE instructor of the same academy, else `not_found`. |
| `student_attendance_summary(p_student_id uuid, p_from date, p_to date)` | `table (present integer, absent integer, excused integer)` | owner, admin, instructor, financial (everyone sees the rate, D-S3-10) | Student not found → `not_found`. p_from/p_to null, p_from > p_to or range > 366 days → `invalid_period`. Counts attendance rows of that student in sessions with status <> 'cancelled' and session_date between p_from and p_to. `stable`. |

Frequency (OUTCOMES, D-S3-3), computed in TypeScript from the counts: `rate = present / (present + absent)`; excused leaves the denominator; cancelled sessions never count; null when present + absent = 0. Absences become explicit rows when the session is closed, so "expected eligible sessions" = the closed roll (+ explicit marks in sessions not closed yet). Drop-in presences count as presences.

## 8. Error keys (every `raise exception` key needs a pt-BR message in `src/lib/errors.ts`)
New keys: `class_archived`, `class_name_taken`, `invalid_schedule`, `student_not_eligible`, `already_enrolled`, `not_enrolled`, `invalid_session`, `session_in_future`, `schedule_inactive`, `schedule_weekday_mismatch`, `correction_window_expired`, `session_cancelled`, `session_closed`, `session_has_attendance`, `reason_required`, `invalid_attendance`, `invalid_period`. Existing: `not_found`, `forbidden`, `not_authenticated`.

Suggested messages (pt-BR, short, no raw error):
- class_archived: "Esta turma está arquivada."
- class_name_taken: "Já existe uma turma com esse nome."
- invalid_schedule: "Revise a grade: dia, horário (HH:MM) e duração de 15 a 300 minutos, sem horários repetidos."
- student_not_eligible: "Este aluno não pode entrar na turma nem na chamada (arquivado, inativo ou cancelado)."
- already_enrolled: "O aluno já está matriculado nesta turma."
- not_enrolled: "O aluno não está matriculado nesta turma."
- invalid_session: "Informe a data, o horário e a duração da aula."
- session_in_future: "Ainda não é possível fazer a chamada de uma aula futura."
- schedule_inactive: "Este horário não está mais na grade da turma."
- schedule_weekday_mismatch: "Este horário não acontece nesse dia da semana."
- correction_window_expired: "O prazo de 48 horas para o professor mexer nesta chamada terminou. Peça ao dono ou ao admin."
- session_cancelled: "Esta aula foi cancelada."
- session_closed: "Esta chamada já foi fechada."
- session_has_attendance: "A chamada já tem marcações. Desfaça as marcações antes de cancelar a aula."
- reason_required: "Informe o motivo do cancelamento (de 3 a 300 caracteres)."
- invalid_attendance: "Não foi possível registrar: revise as marcações."
- invalid_period: "Período inválido."

## 9. Seed (`supabase/seed.sql`, synthetic, Academia Demo only, dates relative to `current_date` so the demo is always fresh)
- 3 classes: "Adulto — Fundamentos" (adults, 16+, Mon/Wed/Fri 19:00, 90 min, capacity 30), "Kids — 6 a 11 anos" (kids, 6–11, Tue/Thu 17:30, 60 min), "Treino livre" (all, every day 07:00, 60 min — guarantees a class today on any weekday).
- Enroll existing seed students coherently by age (adults in Adulto, kids in Kids, a few in Treino livre). Keep seed e-mails/phones rules (phones use DDD 20; never reuse pgTAP e-mails).
- A few past CLOSED sessions (last ~10 days of the grid, excluding today) with deterministic attendance (present/absent/excused mix, one drop-in) so the student page shows a frequency; one past CANCELLED session with reason. Insert directly as superuser (seed bypasses RPCs), keeping every constraint valid (session_date/starts_at consistent with America/Sao_Paulo, drop_in correct).

## 10. TypeScript contract (mirrors; DB is the source of truth)
- `src/lib/permissions/roles.ts` — add to `can`:
  - `manageClasses` = owner, admin (save_class, set_class_archived)
  - `manageEnrollments` = owner, admin, instructor (enroll_student, unenroll_student)
  - `takeAttendance` = owner, admin, instructor (open_session, record_attendance, close_session, cancel_session, set_session_instructor)
  - `seeAttendanceDetails` = owner, admin, instructor (RLS attendance_select)
  - `seeAttendanceRate` = all four roles (student_attendance_summary)
  - plus `canEditSession(role, session: { startsAt: string | Date; durationMinutes: number; status: SessionStatus }, now = new Date()): boolean` — false for cancelled sessions and for roles without takeAttendance; owner/admin true; instructor only while now <= startsAt + duration + 48 h.
- `src/lib/classes/domain.ts` — `CLASS_AUDIENCES`, `SESSION_STATUSES`, `ATTENDANCE_STATUSES` (as const arrays, same order as the SQL enums), pt-BR label maps (`AUDIENCE_LABELS`, `SESSION_STATUS_LABELS`, `ATTENDANCE_STATUS_LABELS`), `WEEKDAY_LABELS` (0 = "Domingo" … 6 = "Sábado") and short labels ("Dom", "Seg", …), `CORRECTION_WINDOW_HOURS = 48`, `weekdayOf(isoDate)`, `addDaysIso(isoDate, n)`, `lastNDaysRange(todayIso, n)` (inclusive, e.g. 30 days = today-29..today), `formatTimeHHMM("19:00:00") → "19:00"`, `endTimeHHMM(start, durationMinutes)`, `formatInTimeZone(dateOrIso, tz, opts)` helpers for session times, `attendanceRate({present, absent, excused}) → number | null` (integer percent, Math.round, null when present+absent = 0), `ageOn(birthDate, isoDate)` reuse from students domain if it exists, `isOutsideAgeRange(birthDate, todayIso, minAge, maxAge) → boolean` (warning only), `sessionWindowEndsAt(startsAt, durationMinutes)`. Reuse `todayIn(tz)` from `src/lib/students/domain.ts` (do not duplicate it).
- `src/lib/validations/classes.ts` — Zod 4 schemas mirroring the CHECKs and RPC rules: class form (name 2..80 after trim; audience; minAge/maxAge optional 0..99 with min <= max; defaultInstructorId optional uuid; capacity optional 1..500; schedules 0..28 items of { weekday 0..6, startsAt "HH:MM" (00:00–23:59), durationMinutes 15..300 } without duplicated weekday+time), enroll/unenroll ({ classId uuid, studentId uuid }), open session ({ classId, scheduleId optional, sessionDate ISO date via the same calendar-date check used in validations/students.ts, startTime optional "HH:MM", durationMinutes optional 15..300; extra class requires time and duration }), attendance entries (1..300, unique studentId, status present|absent|excused|null), cancel ({ sessionId, reason 3..300 after trim }), set instructor ({ sessionId, instructorId uuid or empty → null }). Portuguese messages, consistent with validations/students.ts.
- `src/lib/errors.ts` — the 17 new keys with the messages of section 8.
