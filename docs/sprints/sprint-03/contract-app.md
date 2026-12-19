> **Contrato da camada do app da Sprint 03** (acesso a dados, ações e telas). Foi a especificação que os agentes seguiram. A seção 5 traz os fatos do banco pronto e vale por cima das anteriores.

# Sprint 03 — App contract (data layer, server actions, screens)

Read first: the DB contract (`sprint03-spec.md`, same folder), `docs/sprints/SPRINT_03_PLAN.md` (sections 5–7), `CLAUDE.md`, and the brand skill `.claude/skills/beltflow-brand/SKILL.md` (+ the files it points to) before any visual or copy work. Follow the Sprint 02 patterns exactly — study these files before writing:
- tenant + role: `src/lib/auth/session.ts` (`requireAcademy(slug)`; missing permission → `notFound()`);
- data access: `src/lib/data/students.ts`, `src/lib/data/academies.ts` (DAL only; pages never call Supabase directly);
- server actions + forms: `src/features/students/actions.ts`, `src/lib/forms.ts`, `src/components/students/student-form.tsx` (React Hook Form + `useActionState` + `isPending`, `useWatch`/`getValues`, never `watch()`), `src/components/forms/*`, `src/components/ui/native-select.tsx`;
- pages: `src/app/app/[academySlug]/students/**`, `instructors/page.tsx`, `page.tsx` (home), `layout.tsx` and `src/components/app/*` (nav);
- domain + validation: `src/lib/students/domain.ts`, `src/lib/classes/domain.ts`, `src/lib/validations/classes.ts`, `src/lib/permissions/roles.ts` (`can.*`, `canEditSession`), `src/lib/errors.ts` (`translateDbError`).

Rules that always apply (from CLAUDE.md and Sprint 02 lessons):
- Never trust ids from the client: every action re-validates slug (via `requireAcademy`), uuids and payloads with Zod on the server; `.bind()` arguments are tamperable. Never accept `academy_id` from the form.
- The database is the authority; `can.*` only decides what the UI offers. Errors from the DB are translated with `translateDbError`; never show raw errors.
- React 19 resets forms after `<form action>`: return `values` on error and re-populate; `<select>` needs a `key` derived from the value.
- No inert buttons: every visible control works, or it is not shown.
- Mobile first (375 px, no horizontal overflow), tap targets ≥ 44 px, status always icon + text, light and dark themes, pt-BR copy in the brand voice (short, direct, "Chamada em dez segundos").
- Dates and times always in the academy time zone (`academy_settings.timezone`); "today" = `todayIn(tz)`.

## 1. Data layer — `src/lib/data/classes.ts` (and `attendance.ts` if it gets large)
Typed functions (use generated types from `src/types/database.ts`), throwing on unexpected errors with a pt-BR message, like students.ts:
- `listClasses(academyId, { includeArchived })` → classes with active schedules (sorted weekday, time), default instructor name, open-enrollment count.
- `getClass(academyId, classId)` → class + active schedules + open enrollments (student id, name, status, birth date, archived) + last 10 sessions; attendance counts per session ONLY when the caller may see details (pass `withAttendanceCounts`).
- `listDaySlots(academyId, tz, isoDate, { withCounts })` → for the given local date: every active schedule of a non-archived class whose weekday = weekdayOf(date), merged with the session of that class whose starts_at equals `date + time` in the tz (if it exists), plus extra sessions of that date (schedule_id null); each item: class, schedule (or null), local start/end time, session (id, status, instructor) or null, enrolled count, and (withCounts) marked/present counts. Sorted by start time.
- `listOpenSessionsBefore(academyId, isoDate, days = 7)` → sessions still `open` with session_date in [date − days, date − 1].
- `getSessionRoll(academyId, sessionId)` → session + class + instructor + roll: students enrolled in the class on session_date (covering enrollment) and not archived, split into `main` (experimental, active) and `onLeave` (on_leave); attendance rows (status, drop_in, recorded_at); drop-in students (attendance rows with drop_in) appended; minors flagged via `isMinor(birthDate, sessionDate)`.
- `searchStudentsForDropIn(academyId, query, excludeIds)` → up to 10 eligible students (experimental/active/on_leave, not archived) by accent-insensitive name or registration number (reuse the students search approach).
- `getStudentAttendance(academyId, studentId, { withDetails })` → `student_attendance_summary` for the last 30 days (`lastNDaysRange(today, 30)`) + (withDetails) last 10 attendance rows with session date/time and class name.
- `listStudentEnrollments(academyId, studentId)` → open enrollments with class name, starts_on; and `listEnrollableClasses(academyId, studentId)` for the "Matricular em turma" select.
- Reuse the existing instructors listing for selects (active instructors).

## 2. Server actions — `src/features/classes/actions.ts`, `src/features/attendance/actions.ts`
Each: `requireAcademy(slug)` → `can.*` check (else `notFound()` or a forbidden state) → Zod → RPC → `translateDbError` → `revalidatePath` of the affected pages (EXCEPT the per-tap attendance action, which returns data and must not revalidate, so the roll-call screen keeps its state without reloading).
- `saveClassAction` (create/update; schedules from the RHF form: parse indexed FormData names like `schedules.0.weekday`, or a single hidden JSON field — choose one and validate it with `classFormSchema`); unique-name violations (`class_name_taken` or SQLSTATE 23505) become `fieldErrors.name`. On success redirect to the class page.
- `setClassArchivedAction`, `enrollStudentAction`, `unenrollStudentAction` (`already_enrolled`/23505 → friendly message).
- `openSessionAction` (scheduled slot: classId + scheduleId + date; extra class: classId + date + time + duration) → redirect to `/app/[slug]/attendance/[sessionId]`.
- `recordAttendanceAction(slug, sessionId, entries)` — plain arguments (not FormData), returns `{ ok: true, saved } | { ok: false, error }`.
- `closeSessionAction`, `cancelSessionAction` (reason), `setSessionInstructorAction`.
Unit-test any non-trivial pure helper you add (e.g. FormData → schedules parsing, slot merging) in `tests/unit/`.

## 3. Screens (routes under `src/app/app/[academySlug]/`)
### 3.1 `attendance/page.tsx` — "Chamada" (the heart of the sprint; everyone may view, financial read-only)
- Header with the local date ("Hoje, sexta-feira, 18 de dezembro") and day navigation: "Ontem", "Hoje" and a date input via `?date=YYYY-MM-DD` (calendar-valid, not after today, not before today − 30; invalid → today).
- One card per slot (from `listDaySlots`): time range, class name, instructor, enrolled count, state badge with icon + text: "Não aberta", "Aberta · 8 de 12 marcados", "Fechada · 10 presentes", "Cancelada · motivo". Primary action for `can.takeAttendance`: "Abrir chamada" (form → `openSessionAction`) or "Continuar chamada" / "Ver chamada" (link). For instructors outside the 48 h window show no action, only "Prazo do professor encerrado".
- Section "Chamadas em aberto" (open sessions of previous days) with links, when not empty.
- "Aula extra" (for `can.takeAttendance`): class select, date (default the viewed date, max today), time, duration (default 60) → `openSessionAction`.
- Empty state when no slots: explain and link to "Turmas" (managers) — never an inert button.
### 3.2 `attendance/[sessionId]/page.tsx` — roll call (requires `can.seeAttendanceDetails`; else `notFound()`)
- Header: class, local date and time range, instructor (select to change it when editable → `setSessionInstructorAction`), status badge, counts ("Presentes 9 · Faltas 1 · Justificadas 0 · Sem marcação 2").
- Client roll component: one row per student (initials avatar, name, "Menor" badge when minor, "Experimental" badge if experimental) with three large toggle buttons: Presente / Falta / Justificada (icon + text, aria-pressed). Each tap calls `recordAttendanceAction` immediately with optimistic state; show per-row "Salvo" confirmation, or "Não salvo · Tentar de novo" on failure (revert + retry button). Tapping the active status again does nothing (no accidental clear); a small "Limpar" action exists only for drop-ins ("Remover avulso").
- "Marcar todos presentes" marks every UNMARKED student of the main group as present in one call (label "Marcar restantes como presentes" when some are already marked).
- Collapsed group "Em licença (n)" with the same buttons.
- "Incluir avulso": search field (debounced) → `searchStudentsForDropIn` via a server action or route-safe call → tap adds the student as present (drop-in badge "Avulso").
- "Fechar chamada" with a confirmation step: "Quem ficou sem marcação vai ficar com falta." → `closeSessionAction`; after closing, the screen shows "Chamada fechada" and still allows corrections while `canEditSession`.
- "Cancelar aula" only when there are no marks: reason field (3–300) → `cancelSessionAction`.
- Read-only mode when `!canEditSession(role, session)` or cancelled, with a clear notice (e.g. "O prazo de 48 horas para o professor terminou. O dono ou o admin ainda podem corrigir.").
- Works at 375 px; buttons ≥ 44 px; no full page reload on taps.
### 3.3 `classes/page.tsx` — "Turmas" (everyone views; managers create)
- List: name, audience and age range ("Kids · 6 a 11 anos"), grid summary ("Seg, Qua e Sex · 19:00–20:30"), instructor, "12 alunos" (+ "de 30" when capacity), archived filter ("Ver arquivadas"). "Nova turma" only for `can.manageClasses`.
### 3.4 `classes/new/page.tsx` and `classes/[classId]/edit/page.tsx` (managers only; else `notFound()`)
- Class form with React Hook Form + `useFieldArray` for the weekly grid rows (weekday select, time input type=time, duration number with minutes) — add/remove rows, duplicates flagged inline; name, audience (radio or select), min/max age, default instructor (active instructors), capacity (optional, "só informativo").
### 3.5 `classes/[classId]/page.tsx` — class detail
- Header with data and actions (Editar, Arquivar/Desarquivar for managers with a confirmation step).
- "Alunos matriculados": list (name link to the student, age, status badge); "Remover da turma" for `can.manageEnrollments` (confirmation).
- "Matricular aluno" for `can.manageEnrollments`: search/select among eligible students not enrolled; when the student is outside the age range show the warning (D-S3-6: warning only, enrolling is allowed): "Fora da faixa etária da turma (6 a 11 anos)."
- "Grade" and "Últimas aulas" (date, time, status, counts only for `can.seeAttendanceDetails`; link to the roll for those roles).
### 3.6 Student page (`students/[studentId]/page.tsx`) — two new sections
- "Frequência": "87% nos últimos 30 dias" (`attendanceRate`), or "Sem aulas registradas nos últimos 30 dias". Staff also see the counts (Presenças, Faltas, Justificadas) and "Últimas aulas" (date, class, status, "Avulso"). Financial sees ONLY the percentage (D-S3-10).
- "Turmas": open enrollments (class link, "desde 03/12/2026"); for `can.manageEnrollments`: "Matricular em turma" (select of enrollable classes, age warning) and "Remover" per class.
### 3.7 Home (`page.tsx`) and navigation
- Card "Chamadas de hoje": up to 4 slots of today with time, class and state, each with its action/link; "Ver todas" → attendance page; empty state text.
- Navigation gains "Chamada" (after "Início") and "Turmas" (before "Alunos"), visible to every role, in the existing `NavLink` pattern (mobile: one scrollable row).

## 4. Tests to write in this phase
- Unit tests for new pure helpers (slot merging, FormData parsing, display formatting).
- Playwright (`tests/e2e/classes.spec.ts`, plus 375 px coverage in `responsive.spec.ts` for every new page), re-runnable WITHOUT `db:reset` (use unique class names / extra-session times per run; the seed's "Treino livre" class runs every day at 07:00):
  - instructor on a phone: opens today's "Treino livre", "Marcar todos presentes", switches one to Falta, closes the roll; counts shown;
  - attendance uniqueness under concurrency: sign in with a seed user via `@supabase/supabase-js` (local URL + publishable key from `.env.local`/env, seed password from the README test logins), call `record_attendance` for the same student twice in parallel (`Promise.all`), then assert one row (read back as staff);
  - financial: sees "Chamada" and "Turmas" read-only (no actions), gets 404 on a roll-call URL, sees only the percentage on the student page;
  - owner: creates a class with two grid rows, enrolls a student (age warning visible for an out-of-range student), archives and unarchives;
  - student page shows "Frequência" (seed has past sessions).

## 5. Binding facts from the finished DB layer (commits f2608b9..32c082e) — these OVERRIDE anything above
1. RPC JSON shapes are strict. `save_class.p_schedules` items are EXACTLY `{"weekday": number, "starts_at": "HH:MM", "duration_minutes": number}`; `record_attendance.p_entries` items are EXACTLY `{"student_id": uuid, "status": "present"|"absent"|"excused"|null}`. Any extra key → `invalid_schedule` / `invalid_attendance`. The Zod schemas in `src/lib/validations/classes.ts` output camelCase (`startsAt`, `durationMinutes`, `studentId`): map key for key to snake_case in the action; never send `drop_in` (the DB computes it). Put this mapping in a small pure helper and unit-test it.
2. Nullable RPC args go through `sqlNullable` (`src/lib/forms.ts`).
3. `student_attendance_summary` for the FINANCIAL role accepts only the window `lastNDaysRange(todayIn(tz), ATTENDANCE_RATE_DAYS)` (30 days ending today, inclusive); any other window → `forbidden`. Use that same 30-day window for every role on the student page. If the call returns `forbidden` (midnight race between server and DB "today"), recompute the window once and retry; never show a raw error. `canChooseAttendancePeriod(role)` exists in roles.ts (false for financial) — do not build a period picker this sprint.
4. Session identity: one session per `(schedule_id, session_date)` for scheduled slots (independent of time zone) and per `(class_id, starts_at)` otherwise. In `listDaySlots`, match a schedule to its session by `schedule_id` + `session_date`, NOT by `starts_at`. Show every session whose `session_date` is the viewed date (including sessions of a schedule that is now inactive or of a class archived later — history, no "open" action), plus "Não aberta" slots for ACTIVE schedules of NON-archived classes whose weekday = weekdayOf(date) and that have no session for that date. Extra sessions (`schedule_id` null) appear as slots too. Sort by local start time.
5. `open_session` for an INSTRUCTOR outside the 48 h window raises `correction_window_expired` even when the session already exists. So: never offer "Abrir chamada" to an instructor when `!canEditSession(...)` for that slot; link an existing session straight to its roll page (read-only there).
6. `open_session` accepts session dates from `MIN_SESSION_DATE` ('2000-01-01') to today (academy tz). The attendance page only navigates within [today − 30, today]; the "Aula extra" form date: max today, min today − 30.
7. Editing a class whose default instructor became INACTIVE: `save_class` refuses an inactive instructor with `not_found`. The edit form lists only active instructors; if the stored default instructor is inactive, start the select empty and show a hint ("O professor padrão desta turma está inativo. Escolha outro ou deixe sem professor."). Never pre-fill an inactive id.
8. PostgREST embeds that work: `classes → class_schedules / instructors / class_enrollments`, `class_sessions → classes / instructors / class_schedules`, `attendance → students / class_sessions`, `class_enrollments → students / classes`. `classes?select=students(...)` does NOT work (PGRST200): use `class_enrollments(students(...))`. The financial role reads 0 rows from `attendance` (RLS) — never query `attendance` for financial; use the summary RPC.
9. Unenroll: `ends_on` = today (inclusive), so the student still appears in TODAY's roll and may get an absence when today's roll is closed. The confirmation copy must say so briefly (e.g. "Ele sai da turma depois de hoje. A chamada de hoje ainda o inclui.").
10. `record_attendance`: status null deletes a mark; allowed for any existing mark. A NEW mark needs an eligible student (not archived; experimental, active or on_leave) else `student_not_eligible`. Drop-ins can only be `present` (DB CHECK `attendance_drop_in_present`). The roll UI never clears a main-roll mark by re-tapping; only drop-ins get "Remover avulso" (status null).
11. `close_session` creates absences only for experimental/active, non-archived students enrolled on the session date with no mark; on_leave students are never marked absent. It returns the number of absences created; closing again returns 0.
12. `cancel_session` only when the session has NO marks (`session_has_attendance`), reason 3–300 chars (`reason_required`), not when closed (`session_closed`).
13. All 17 new error keys already have pt-BR messages in `src/lib/errors.ts` (`translateDbError`). Unique violations of the class name come back as `class_name_taken`.
14. Seed (after `npm run db:reset`): Academia Demo (slug from the seed / Sprint 02 E2E helpers) has "Adulto — Fundamentos" (Mon/Wed/Fri 19:00, 90 min, 16+, capacity 30), "Kids — 6 a 11 anos" (Tue/Thu 17:30, 60 min), "Treino livre" (every day 07:00, 60 min — always a slot today); closed sessions in the last 10 days (not today), one cancelled, one drop-in. Users: owner `demo.dono@beltflow.test`, admin `demo.admin@`, instructor `demo.professor@`, financial `demo.financeiro@beltflow.test`, password `BeltFlow2026` (seed only).
15. LOCAL ONLY (founder's rule, 18/12/2026): BeltFlow has no cloud Supabase or Vercel project yet, and resources of other companies of the founder must never be used. Do NOT call any remote service or MCP connector (Supabase, Vercel, or similar) for this work: use only the local Supabase (ports 55321-55329) and the local app. Never change git remotes or GitHub accounts.
