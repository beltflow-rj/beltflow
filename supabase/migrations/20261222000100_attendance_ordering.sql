-- =============================================================================
-- BeltFlow — Defesa no banco contra a inversão de marcações da chamada (opção A)
-- Plano: docs/sprints/ATTENDANCE_ORDERING_PLAN.md. Decisão do fundador em 18/12/2026.
-- Cada aba da chamada manda (tab_id, seq) em cada marcação; o banco guarda, por aula e aluno,
-- o último seq aplicado de cada aba e IGNORA uma marcação mais velha da mesma aba que chegue
-- depois (resposta perdida com o servidor processando fora de ordem). Uma marcação de outra
-- conta com o mesmo tab_id é recusada (session_changed). Sem tab_id e seq, o comportamento de
-- antes. Entre abas ou aparelhos diferentes continua valendo a ordem de chegada.
-- record_attendance mantém a assinatura e o retorno (linhas que mudaram).
-- =============================================================================

create table public.attendance_mark_clock (
  academy_id  uuid not null references public.academies (id) on delete restrict,
  session_id  uuid not null,
  student_id  uuid not null,
  tab_id      uuid not null,
  seq         bigint not null,
  applied_by  uuid,
  applied_at  timestamptz not null default now(),
  primary key (session_id, student_id, tab_id),
  constraint attendance_mark_clock_seq_positive check (seq > 0),
  foreign key (academy_id, session_id) references public.class_sessions (academy_id, id) on delete cascade,
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade
);
comment on table public.attendance_mark_clock is
  'Relógio técnico da chamada: o último seq aplicado de cada aba, por aula e aluno. Só record_attendance '
  'escreve e lê; sem acesso pela API. applied_by = a conta que abriu a aba.';
create index attendance_mark_clock_session_tab_idx on public.attendance_mark_clock (session_id, tab_id);

alter table public.attendance_mark_clock enable row level security;
revoke all on public.attendance_mark_clock from public, anon, authenticated;

create or replace function public.record_attendance(p_session_id uuid, p_entries jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
  v_student_ids uuid[];
  v_statuses public.attendance_status[];
  v_drop_ins boolean[];
  v_tab_ids uuid[];
  v_seqs bigint[];
  v_keep boolean[];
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
        e.item - array['student_id', 'status', 'tab_id', 'seq'] = '{}'::jsonb
        -- tab_id e seq vêm juntos ou não vêm (sem eles, o comportamento de antes).
        and (e.item ? 'tab_id') = (e.item ? 'seq')
        and (not (e.item ? 'tab_id') or (
          jsonb_typeof(e.item -> 'tab_id') is not distinct from 'string'
          and coalesce(e.item ->> 'tab_id', '')
                ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and jsonb_typeof(e.item -> 'seq') is not distinct from 'number'
          and coalesce(e.item ->> 'seq', '') ~ '^[1-9][0-9]{0,14}$'))
        and jsonb_typeof(e.item -> 'student_id') is not distinct from 'string'
        and coalesce(e.item ->> 'student_id', '')
              ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (jsonb_typeof(e.item -> 'status') is not distinct from 'null'
             or coalesce(e.item ->> 'status', '') = any (enum_range(null::public.attendance_status)::text[]))
      )
    end
  ) then raise exception 'invalid_attendance'; end if;

  select array_agg((e.item ->> 'student_id')::uuid order by e.ord),
         array_agg((e.item ->> 'status')::public.attendance_status order by e.ord),
         array_agg((e.item ->> 'tab_id')::uuid order by e.ord),
         array_agg((e.item ->> 'seq')::bigint order by e.ord)
    into v_student_ids, v_statuses, v_tab_ids, v_seqs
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

  -- Defesa contra a inversão (docs/sprints/ATTENDANCE_ORDERING_PLAN.md, opção A). A aba manda
  -- (tab_id, seq) em cada marcação; o seq só cresce dentro da aba.
  -- 1. Outra conta na mesma aba: o relógio desta aba nesta aula é de quem a abriu. Recusa tudo.
  if exists (
    select 1 from public.attendance_mark_clock c
    where c.session_id = v_session.id and c.applied_by is distinct from (select auth.uid())
      and c.tab_id = any (v_tab_ids)
  ) then raise exception 'session_changed'; end if;
  -- 2. Marcação mais velha que a última aplicada desta aba para o aluno: ignorada (a mais nova
  --    já está gravada). Não é erro: a tela já mostra a mais nova.
  select array_agg(x.tab_id is null or not exists (
           select 1 from public.attendance_mark_clock c
           where c.session_id = v_session.id and c.student_id = x.student_id
             and c.tab_id = x.tab_id and c.seq >= x.seq
         ) order by x.ord)
    into v_keep
  from unnest(v_student_ids, v_tab_ids, v_seqs) with ordinality x (student_id, tab_id, seq, ord);

  select array_agg(x.student_id order by x.ord), array_agg(x.status order by x.ord),
         array_agg(x.drop_in order by x.ord), array_agg(x.tab_id order by x.ord),
         array_agg(x.seq order by x.ord)
    into v_student_ids, v_statuses, v_drop_ins, v_tab_ids, v_seqs
  from unnest(v_student_ids, v_statuses, v_drop_ins, v_tab_ids, v_seqs, v_keep)
         with ordinality x (student_id, status, drop_in, tab_id, seq, keep, ord)
  where x.keep;
  if v_student_ids is null then return 0; end if;

  insert into public.attendance_mark_clock as c (academy_id, session_id, student_id, tab_id, seq, applied_by)
  select v_session.academy_id, v_session.id, x.student_id, x.tab_id, x.seq, (select auth.uid())
  from unnest(v_student_ids, v_tab_ids, v_seqs) x (student_id, tab_id, seq)
  where x.tab_id is not null
  on conflict (session_id, student_id, tab_id) do update
    set seq = excluded.seq, applied_at = now()
    where c.seq < excluded.seq;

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


-- O retrato da página: o maior seq aplicado desta aba em cada aluno da aula, para a aba recomeçar
-- o contador acima dele depois de recarregar. Dono, admin e professor (quem faz a chamada).
create function public.attendance_tab_clock(p_session_id uuid, p_tab_id uuid)
returns table (student_id uuid, seq bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  select s.academy_id into v_academy from public.class_sessions s where s.id = p_session_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query select c.student_id, c.seq from public.attendance_mark_clock c
    where c.session_id = p_session_id and c.tab_id = p_tab_id and c.applied_by = (select auth.uid());
end;
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.record_attendance(uuid, jsonb),
  public.attendance_tab_clock(uuid, uuid)
to authenticated;
