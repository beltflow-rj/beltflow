-- =============================================================================
-- BeltFlow — Sprint 20b: avisos no celular e e-mail de reserva (docs/sprints/SPRINT_20_PLAN.md; contrato
-- docs/sprints/sprint-20/CONTRACT_20B.md)
--
--   1. push_devices: o endereço de cada aparelho, por pessoa e academia. Ninguém o lê pela API, nem o dono.
--   2. academy_notice_settings e notice_preferences: o que a academia liga e o que cada pessoa quer.
--   3. private.notice_candidates: a regra ÚNICA de quem recebe o quê agora. Não há fila guardada: a cada rodada a conta
--      é refeita, e quem pagou, saiu, perdeu o vínculo ou desligou simplesmente não aparece nela.
--   4. notices: o que já saiu, uma linha por pessoa e por fato. É ela que impede repetir.
--   5. claim_notices, report_notice e stop_notice_emails: só da chave de serviço, para o servidor que envia.
--   6. overdue_students: a lista de quem atrasou, também para o professor com "Registra pagamentos" (exceção à PG4,
--      pedida pelo fundador).
--
-- Não destrutiva: cinco tabelas novas; as exclusões ganham as tabelas no corpo em vigor (private.patch_function).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabelas
-- -----------------------------------------------------------------------------
create table public.push_devices (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  -- A sessão que ligou o aparelho. Sem chave estrangeira (auth.sessions é do Supabase): quem envia confere se ela existe.
  session_id   uuid not null,
  endpoint     text not null,
  p256dh       text not null,
  auth_secret  text not null,
  -- O nome simples que a própria pessoa vê na lista dela. Sem modelo nem número: só um desta lista.
  device       text not null default 'other',
  created_at   timestamptz not null default now(),
  seen_at      timestamptz not null default clock_timestamp(),
  constraint push_devices_academy_endpoint_key unique (academy_id, endpoint),
  -- Só os serviços dos navegadores: sem isto, o servidor chamaria o endereço que alguém escrevesse (SSRF). A mesma lista
  -- em src/lib/push/endpoint.ts, conferida outra vez na hora de enviar.
  constraint push_devices_endpoint check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[A-Za-z0-9._~:/?=&%+-]+$'),
  constraint push_devices_p256dh check (p256dh ~ '^B[A-Za-z0-9_-]{86}$'),
  constraint push_devices_device check (device in ('iphone', 'ipad', 'android', 'computer', 'other')),
  constraint push_devices_auth check (auth_secret ~ '^[A-Za-z0-9_-]{22}$')
);
comment on table public.push_devices is
  'Aparelhos que recebem avisos (Sprint 20b). Dado sensível: RLS sem policy e sem grant. Fora do Histórico, da exportação '
  'e de qualquer resposta da API; só claim_notices entrega o endereço, à chave de serviço.';
create index push_devices_user_idx on public.push_devices (user_id, academy_id);
create index push_devices_endpoint_idx on public.push_devices (endpoint);

create table public.academy_notice_settings (
  academy_id        uuid primary key references public.academies (id) on delete restrict,
  staff_overdue     boolean not null default true,
  invoice_due_soon  boolean not null default true,
  invoice_overdue   boolean not null default false,
  announcement      boolean not null default true,
  no_class          boolean not null default true,
  graduation        boolean not null default true,
  student_message   boolean not null default true,
  updated_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
comment on table public.academy_notice_settings is
  'Quais avisos a academia liga (Sprint 20b). Sem linha, valem os padrões das colunas. Leitura e escrita só por função.';

create table public.notice_preferences (
  academy_id  uuid not null references public.academies (id) on delete restrict,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  muted       text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (academy_id, user_id),
  constraint notice_preferences_muted check (muted <@ array['staff_overdue', 'invoice_due_soon', 'invoice_overdue',
    'announcement', 'no_class', 'graduation', 'student_message', 'email'])
);
comment on table public.notice_preferences is
  'Os avisos que cada pessoa não quer (Sprint 20b); "email" é o e-mail de reserva. Só por função.';
create index notice_preferences_user_idx on public.notice_preferences (user_id);

create table public.notices (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null,
  -- O código do que gerou o aviso. Com a pessoa e o tipo, é a chave que impede repetir.
  ref          text not null,
  student_id   uuid,
  channel      text not null,
  status       text not null,
  attempts     smallint not null default 1,
  delivery_id  uuid not null,
  claimed_at   timestamptz not null,
  next_try_at  timestamptz,
  finished_at  timestamptz,
  constraint notices_once unique (academy_id, user_id, kind, ref),
  constraint notices_kind check (kind in ('staff_overdue', 'invoice_due_soon', 'invoice_overdue', 'announcement', 'no_class',
    'graduation', 'student_message')),
  constraint notices_ref check (char_length(ref) between 1 and 80),
  constraint notices_channel check (channel in ('push', 'email')),
  constraint notices_status check (status in ('sending', 'sent', 'unknown', 'retry', 'failed')),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade
);
comment on table public.notices is
  'O que já saiu (Sprint 20b): uma linha por pessoa e fato, sem texto nem endereço. Sai em 60 dias. Fechada para a API.';
create index notices_delivery_idx on public.notices (delivery_id);
create index notices_claimed_idx on public.notices (claimed_at);
create index notices_student_idx on public.notices (student_id);
create index notices_user_idx on public.notices (user_id);

create table public.notice_turns (
  academy_id  uuid primary key references public.academies (id) on delete restrict,
  turn_at     timestamptz not null,
  checked_at  timestamptz
);
comment on table public.notice_turns is
  'A vez de cada academia no envio (Sprint 20b): a grande não passa na frente das outras. Só o envio lê e grava.';

create index if not exists graduations_recent_idx on public.graduations (academy_id, approved_at);

create trigger academy_notice_settings_updated_at before update on public.academy_notice_settings
  for each row execute function private.set_updated_at();
-- Sem o INSERT: a linha nasce com os padrões e a primeira mudança vem logo depois, com o que mudou.
create trigger academy_notice_settings_audit after update or delete on public.academy_notice_settings
  for each row execute function private.audit_row();

alter table public.push_devices enable row level security;
alter table public.academy_notice_settings enable row level security;
alter table public.notice_preferences enable row level security;
alter table public.notices enable row level security;
alter table public.notice_turns enable row level security;
revoke all on public.push_devices, public.academy_notice_settings, public.notice_preferences, public.notices,
  public.notice_turns from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Quem é quem
-- -----------------------------------------------------------------------------
create function private.notice_kinds()
returns table (kind text, place integer, staff boolean, by_email boolean)
language sql immutable set search_path = ''
as $$
  values ('staff_overdue', 1, true, false), ('invoice_due_soon', 2, false, true), ('invoice_overdue', 3, false, true),
         ('no_class', 4, false, true), ('student_message', 5, false, false), ('graduation', 6, false, false),
         ('announcement', 7, false, false);
$$;

-- Sem linha gravada, o padrão: tudo ligado, menos a cobrança de atraso ao aluno.
create function private.notice_enabled(p_academy_id uuid, p_kind text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (to_jsonb(s) ->> p_kind)::boolean from public.academy_notice_settings s where s.academy_id = p_academy_id),
                  p_kind <> 'invoice_overdue');
$$;

-- Quem dá baixa: dono, financeiro e professor com a marca (a porta de record_payment).
create function private.notice_staff(p_academy_id uuid)
returns table (user_id uuid)
language sql stable security definer set search_path = ''
as $$
  select m.user_id from public.academy_memberships m
  where m.academy_id = p_academy_id and m.status = 'active'
    and (m.role in ('owner', 'financial') or (m.role = 'instructor' and 'payments.record' = any (m.permissions)));
$$;

-- O aparelho vale enquanto existir a sessão que o ligou: sair da conta, trocar a senha ou encerrar a sessão pelo painel
-- desliga, mesmo que o celular não tenha avisado.
create function private.live_devices(p_academy_id uuid)
returns setof public.push_devices
language sql stable security definer set search_path = ''
as $$
  select d.* from public.push_devices d
  where d.academy_id = p_academy_id
    and exists (select 1 from auth.sessions s where s.id = d.session_id and s.user_id = d.user_id
                and (s.not_after is null or s.not_after > now()));
$$;

create function private.drop_dead_devices(p_academy_id uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from public.push_devices d
  where d.academy_id = p_academy_id
    and (d.id not in (select l.id from private.live_devices(p_academy_id) l)
         or (not exists (select 1 from public.academy_memberships m
                         where m.academy_id = p_academy_id and m.user_id = d.user_id and m.status = 'active')
             and d.user_id not in (select r.user_id from private.portal_readers(p_academy_id) r)));
$$;

-- A porta das funções da própria pessoa: o endereço da academia e uma ligação com ela, da equipe ou do portal.
create function private.notice_academy(p_academy_slug text)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_academy uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select a.id into v_academy from public.academies a where a.slug = p_academy_slug;
  if v_academy is null or not (
    exists (select 1 from public.academy_memberships m where m.academy_id = v_academy and m.user_id = v_uid and m.status = 'active')
    or exists (select 1 from private.portal_readers(v_academy) r where r.user_id = v_uid)) then
    raise exception 'not_found';
  end if;
  return v_academy;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Aparelhos e preferências, da própria pessoa
-- -----------------------------------------------------------------------------
create function public.register_push_device(p_academy_slug text, p_endpoint text, p_p256dh text, p_auth text,
  p_device text default 'other')
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  v_academy uuid := private.notice_academy(p_academy_slug);
begin
  perform private.require_writable_academy(v_academy);
  if v_session is null then raise exception 'not_authenticated'; end if;
  perform private.consume_rate_limit('push_device', v_uid, 30, interval '1 hour');
  -- Um registro de cada vez por pessoa: o limite de aparelhos é conferido aqui.
  perform pg_advisory_xact_lock(hashtextextended('push_devices:' || v_uid::text, 0));
  -- O aparelho é de quem o ligou por último: os avisos de quem usava antes param de chegar nele, em qualquer academia.
  delete from public.push_devices d where d.endpoint = p_endpoint and d.user_id <> v_uid;
  begin
    insert into public.push_devices as d (academy_id, user_id, session_id, endpoint, p256dh, auth_secret, device)
    values (v_academy, v_uid, v_session, p_endpoint, p_p256dh, p_auth, coalesce(p_device, 'other'))
    on conflict (academy_id, endpoint) do update
      set user_id = excluded.user_id, session_id = excluded.session_id, p256dh = excluded.p256dh,
          auth_secret = excluded.auth_secret, device = excluded.device, seen_at = clock_timestamp();
  exception when check_violation or not_null_violation then
    raise exception 'push_device_invalid';
  end;
  -- Até 5 por pessoa em cada academia: o sexto toma o lugar do que não aparece há mais tempo.
  delete from public.push_devices d
  where d.id in (select x.id from public.push_devices x where x.academy_id = v_academy and x.user_id = v_uid
                 order by x.endpoint = p_endpoint desc, x.seen_at desc, x.id offset 5);
end;
$$;

-- O aparelho é da conta que está nele agora. Quem entra com outra conta sem tocar em "Sair" não recebe os avisos da
-- anterior: as linhas dela com este endereço saem, em qualquer academia. A nova não é ligada: isso pede o toque dela. A
-- mesma pessoa que entrou de novo leva o aparelho para a sessão de agora, e o "Sair" continua desligando.
create function public.settle_push_device(p_endpoint text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  delete from public.push_devices d where d.endpoint = p_endpoint and d.user_id <> v_uid;
  if v_session is null then return; end if;
  update public.push_devices d set session_id = v_session
  where d.endpoint = p_endpoint and d.user_id = v_uid and d.session_id <> v_session
    and d.id in (select l.id from private.live_devices(d.academy_id) l);
end;
$$;

create function public.push_device_status(p_academy_slug text, p_endpoint text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.notice_academy(p_academy_slug);
begin
  return exists (select 1 from private.live_devices(v_academy) d
                 where d.endpoint = p_endpoint and d.user_id = (select auth.uid()));
end;
$$;

-- Os aparelhos ligados desta pessoa nesta academia, para ela desligar o que perdeu. Nunca o endereço: só o nome simples e
-- desde quando. p_endpoint: o deste aparelho, para dizer qual é ele.
create function public.my_push_devices(p_academy_slug text, p_endpoint text default null)
returns table (id uuid, device text, created_at timestamptz, is_current boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid := private.notice_academy(p_academy_slug);
begin
  return query
    select d.id, d.device, d.created_at, d.endpoint is not distinct from p_endpoint
    from private.live_devices(v_academy) d
    where d.user_id = (select auth.uid())
    order by d.endpoint is not distinct from p_endpoint desc, d.created_at desc, d.id;
end;
$$;

create function public.remove_my_push_device(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  delete from public.push_devices d where d.id = p_id and d.user_id = (select auth.uid());
end;
$$;

-- Desligar sempre funciona: também de academia suspensa e de quem já perdeu o vínculo.
create function public.remove_push_device(p_endpoint text, p_academy_slug text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  delete from public.push_devices d
  where d.endpoint = p_endpoint and d.user_id = (select auth.uid())
    and (p_academy_slug is null or d.academy_id = (select a.id from public.academies a where a.slug = p_academy_slug));
end;
$$;

create function public.my_notice_preferences(p_academy_slug text)
returns table (kind text, academy_on boolean, wanted boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_academy uuid := private.notice_academy(p_academy_slug);
  v_staff boolean := exists (select 1 from private.notice_staff(v_academy) s where s.user_id = v_uid);
  v_reader boolean := exists (select 1 from private.portal_readers(v_academy) r where r.user_id = v_uid);
  v_muted text[] := coalesce((select p.muted from public.notice_preferences p where p.academy_id = v_academy and p.user_id = v_uid), '{}');
begin
  return query
    select k.kind, private.notice_enabled(v_academy, k.kind), not k.kind = any (v_muted)
    from private.notice_kinds() k
    where case when k.staff then v_staff else v_reader end
    union all
    select 'email', true, not 'email' = any (v_muted) where v_reader;
end;
$$;

create function public.set_notice_preference(p_academy_slug text, p_kind text, p_wanted boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid := private.notice_academy(p_academy_slug);
begin
  if p_wanted is null or p_kind is null
     or not (p_kind = 'email' or exists (select 1 from private.notice_kinds() k where k.kind = p_kind)) then
    raise exception 'notice_kind_invalid';
  end if;
  insert into public.notice_preferences as p (academy_id, user_id, muted)
  values (v_academy, (select auth.uid()), case when p_wanted then '{}'::text[] else array[p_kind] end)
  on conflict (academy_id, user_id) do update
    set muted = case when p_wanted then array_remove(p.muted, p_kind)
                     else array_append(array_remove(p.muted, p_kind), p_kind) end, updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. O que a academia liga, e quem ela alcança
-- -----------------------------------------------------------------------------
create function public.notice_settings(p_academy_id uuid)
returns table (kind text, enabled boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  return query select k.kind, private.notice_enabled(p_academy_id, k.kind) from private.notice_kinds() k order by k.place;
end;
$$;

create function public.set_notice_setting(p_academy_id uuid, p_kind text, p_enabled boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_enabled is null or p_kind is null or not exists (select 1 from private.notice_kinds() k where k.kind = p_kind) then
    raise exception 'notice_kind_invalid';
  end if;
  if private.notice_enabled(p_academy_id, p_kind) = p_enabled then return; end if;
  insert into public.academy_notice_settings (academy_id) values (p_academy_id) on conflict (academy_id) do nothing;
  update public.academy_notice_settings s set
    staff_overdue = case when p_kind = 'staff_overdue' then p_enabled else s.staff_overdue end,
    invoice_due_soon = case when p_kind = 'invoice_due_soon' then p_enabled else s.invoice_due_soon end,
    invoice_overdue = case when p_kind = 'invoice_overdue' then p_enabled else s.invoice_overdue end,
    announcement = case when p_kind = 'announcement' then p_enabled else s.announcement end,
    no_class = case when p_kind = 'no_class' then p_enabled else s.no_class end,
    graduation = case when p_kind = 'graduation' then p_enabled else s.graduation end,
    student_message = case when p_kind = 'student_message' then p_enabled else s.student_message end,
    updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
end;
$$;

create function public.notice_reach(p_academy_id uuid)
returns table (student_id uuid, student_name text, reader_name text, relation text, state text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  return query
    with device as materialized (select distinct d.user_id from private.live_devices(p_academy_id) d)
    select s.id, s.full_name, r.reader_name, r.relation,
           case when r.user_id is null then 'no_account'
                when r.user_id in (select d.user_id from device d) then 'app' else 'account' end
    from public.students s
    left join private.portal_readers(p_academy_id) r on r.student_id = s.id
    where s.academy_id = p_academy_id and s.archived_at is null and s.status <> 'cancelled'
    order by s.full_name, s.id, r.reader_name, r.user_id;
end;
$$;

-- Quem vai ler o recado que está sendo escrito (Sprint 20c).
create function public.student_message_readers(p_student_id uuid)
returns table (reader_name text, relation text, has_app boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found or not private.is_academy_member(v_academy) then raise exception 'not_found'; end if;
  perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  -- "Recebe um aviso no celular" só se ele sai mesmo: aparelho ligado, a academia usa este aviso e a pessoa o quer.
  return query
    select r.reader_name, r.relation,
           private.notice_enabled(v_academy, 'student_message')
             and exists (select 1 from private.live_devices(v_academy) d where d.user_id = r.user_id)
             and not exists (select 1 from public.notice_preferences p
                             where p.academy_id = v_academy and p.user_id = r.user_id and 'student_message' = any (p.muted))
    from private.portal_readers(v_academy, p_student_id) r
    order by r.reader_name, r.user_id;
end;
$$;

-- A lista atrás do aviso de atraso. O contato é o das Ações (private.alert_list): o adulto, ele mesmo; o menor, o
-- responsável legal; "não quer mensagens" tira o telefone.
create function public.overdue_students(p_academy_id uuid)
returns table (student_id uuid, student_name text, invoice_id uuid, competence date, balance_cents integer, due_on date,
  contact_target text, contact_name text, contact_phone text, contact_blocked text, has_more boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
  v_shown uuid[];
  v_more boolean;
begin
  perform private.require_payment_mark(p_academy_id,
    private.require_read_role(p_academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]));
  v_today := private.today_in(p_academy_id);
  -- O corte é por aluno, e nunca no meio de um: a mensagem pronta diz tudo o que ele deve. Até 500 mensalidades, dos alunos
  -- com o atraso mais antigo.
  select coalesce(array_agg(w.student_id) filter (where w.fits), '{}'), coalesce(bool_or(not w.fits), false) into v_shown, v_more
  from (
    select i.student_id, sum(count(*)) over (order by min(i.due_on), i.student_id) <= 500
                         or row_number() over (order by min(i.due_on), i.student_id) = 1 as fits
    from public.invoices i
    where i.academy_id = p_academy_id and i.status in ('open', 'partial') and i.due_on < v_today
      and not private.is_erased_student(i.student_id)
    group by i.student_id
  ) w;
  return query
    select s.id, s.full_name, i.id, i.competence, i.amount_cents - i.paid_cents, i.due_on,
           case when m.minor then 'guardian' else 'student' end, c.name, case when c.blocked is null then c.phone end, c.blocked,
           -- Só o sim ou não: quantos são ao todo não sai daqui.
           v_more
    from public.invoices i
    join public.students s on s.id = i.student_id and s.academy_id = i.academy_id
    cross join lateral (select private.is_minor_on(s.birth_date, v_today) as minor) m
    left join lateral (
      select g.id, g.full_name, g.phone, g.contact_opt_out
      from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
      where m.minor and sg.student_id = s.id and sg.is_legal_guardian
      order by (g.phone is not null and not g.contact_opt_out) desc, (g.phone is not null) desc, sg.linked_at, g.id
      limit 1
    ) g on true
    cross join lateral (
      select case when m.minor then g.full_name else s.full_name end as name,
             case when m.minor then g.phone else s.phone end as phone,
             case when m.minor and g.id is null then 'no_legal_guardian'
                  when s.contact_opt_out or coalesce(g.contact_opt_out, false) then 'opt_out'
                  when (case when m.minor then g.phone else s.phone end) is null then 'no_phone' end as blocked
    ) c
    where i.academy_id = p_academy_id and i.status in ('open', 'partial') and i.due_on < v_today
      and s.id = any (v_shown)
    order by i.due_on, s.full_name, i.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Quem recebe o quê, agora
-- -----------------------------------------------------------------------------
-- Uma linha por pessoa e fato. É lida a cada rodada, na hora de enviar: nada aqui foi decidido antes.
create function private.notice_candidates(p_academy_id uuid, p_now timestamptz, p_push boolean, p_email boolean)
returns table (user_id uuid, kind text, ref text, student_id uuid, channel text, on_date date, until_date date)
language sql stable security definer set search_path = ''
as $$
  with t as (
    select private.academy_timezone(p_academy_id) as tz, (p_now at time zone private.academy_timezone(p_academy_id))::date as today
  ), reader as materialized (
    select r.student_id, r.user_id, r.opted_out from private.portal_readers(p_academy_id) r
  ), late as (
    select i.id, i.student_id, i.due_on, t.today - i.due_on as days
    from public.invoices i cross join t
    where i.academy_id = p_academy_id and i.status in ('open', 'partial') and i.amount_cents > i.paid_cents
      and i.due_on between t.today - 7 and t.today + 2
  ), fact as (
    select m.user_id, 'staff_overdue' as kind, l.id::text as ref, l.student_id, l.due_on as on_date, null::date as until_date,
           false as opted_out
    from private.notice_staff(p_academy_id) m cross join late l cross join t
    where l.days >= 1 and not private.is_erased_student(l.student_id)
      -- Um por dia, por pessoa.
      and not exists (select 1 from public.notices n
                      where n.academy_id = p_academy_id and n.user_id = m.user_id and n.kind = 'staff_overdue'
                        and n.status <> 'retry' and (n.claimed_at at time zone t.tz)::date = t.today)
    union all
    select r.user_id, case when l.days < 0 then 'invoice_due_soon' else 'invoice_overdue' end, l.id::text, l.student_id, l.due_on, null, r.opted_out
    from late l join reader r on r.student_id = l.student_id
    where l.days < 0 or l.days >= 3
    union all
    -- O recado publicado de novo leva outra chave. Quem tem dois filhos recebe um só.
    select r.user_id, 'announcement', an.id || ':' || extract(epoch from an.published_at)::bigint, null, null, null, false
    from public.announcements an cross join t join reader r on an.audience = 'all' or exists (
      select 1 from public.announcement_classes ac
      join public.classes c on c.id = ac.class_id and c.academy_id = ac.academy_id and c.archived_at is null
      join public.class_enrollments e on e.class_id = c.id and e.academy_id = p_academy_id and e.student_id = r.student_id
        and e.starts_on <= t.today and (e.ends_on is null or e.ends_on >= t.today)
      where ac.academy_id = p_academy_id and ac.announcement_id = an.id)
    where an.academy_id = p_academy_id and an.withdrawn_at is null and an.expires_on >= t.today
      and an.published_at > p_now - interval '2 days'
    group by r.user_id, an.id, an.published_at
    union all
    -- Só para quem teria aula: um horário da turma dele cai num dia coberto, e a turma está mesmo parada nele.
    select r.user_id, 'no_class', p.id::text, null, p.starts_on, p.ends_on, bool_and(r.opted_out)
    from public.no_class_periods p cross join t cross join reader r
    where p.academy_id = p_academy_id and p.ends_on >= t.today and p.starts_on <= t.today + 3
      and (p.starts_on >= t.today or p.created_at > p_now - interval '1 day')
      and exists (
        select 1 from generate_series(0, least(p.ends_on - greatest(p.starts_on, t.today), 6)) d (i)
        cross join lateral (select greatest(p.starts_on, t.today) + d.i as day) x
        join public.class_enrollments e on e.academy_id = p_academy_id and e.student_id = r.student_id
          and e.starts_on <= x.day and (e.ends_on is null or e.ends_on >= x.day)
        join public.classes c on c.id = e.class_id and c.archived_at is null
        join public.class_schedules h on h.class_id = c.id and h.academy_id = p_academy_id and h.active
          and h.weekday = extract(dow from x.day)::integer
        where (p.audience = 'all' or exists (select 1 from public.no_class_period_classes pc
                                             where pc.academy_id = p_academy_id and pc.period_id = p.id and pc.class_id = c.id))
          and private.class_off_on(p_academy_id, c.id, x.day))
    group by r.user_id, p.id
    union all
    select r.user_id, 'graduation', g.id::text, g.student_id, null, null, false
    from public.graduations g cross join t join reader r on r.student_id = g.student_id
    where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
      and g.approved_at > p_now - interval '3 days' and g.graduated_on >= t.today - 30
    union all
    select r.user_id, 'student_message', m.id::text, m.student_id, null, null, false
    from public.student_messages m join reader r on r.student_id = m.student_id
    -- Só quem estava na lista na hora do envio, e ainda pode ler.
    join public.student_message_recipients w on w.message_id = m.id and w.user_id = r.user_id
    where m.academy_id = p_academy_id and m.withdrawn_at is null and m.created_at > p_now - interval '3 days'
  ), device as materialized (
    select distinct d.user_id from private.live_devices(p_academy_id) d where p_push
  )
  select f.user_id, f.kind, f.ref, f.student_id, case when d.user_id is null then 'email' else 'push' end, f.on_date, f.until_date
  from fact f
  join private.notice_kinds() k on k.kind = f.kind
  left join device d on d.user_id = f.user_id
  left join public.notice_preferences p on p.academy_id = p_academy_id and p.user_id = f.user_id
  where private.notice_enabled(p_academy_id, f.kind)
    and not f.kind = any (coalesce(p.muted, '{}'))
    -- Sem aparelho, o e-mail: só dos três assuntos dele, para e-mail confirmado de quem não pediu para não receber.
    and (d.user_id is not null or (
      p_email and k.by_email and not f.opted_out and not 'email' = any (coalesce(p.muted, '{}'))
      and exists (select 1 from auth.users u where u.id = f.user_id and u.email_confirmed_at is not null and u.email <> '')));
$$;

-- Das 9h às 19h30: o que sai por último ainda tem meia hora para chegar antes das 20h.
create function private.notice_hour(p_now timestamptz, p_tz text)
returns boolean
language sql immutable set search_path = ''
as $$
  select (p_now at time zone p_tz)::time >= '09:00' and (p_now at time zone p_tz)::time < '19:30';
$$;

-- Pega até p_max envios de uma academia. Os avisos iguais da mesma pessoa viram um envio só. Quem chama já tem a trava dela.
create function private.claim_academy_notices(p_academy_id uuid, p_now timestamptz, p_push boolean, p_email_left integer, p_max integer)
returns table (delivery_id uuid, user_id uuid, kind text, channel text, total integer, student_id uuid, on_date date, until_date date,
  dedupe_key text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  -- O servidor que pegou e não contou o que houve: pode ter chegado. Não repete.
  update public.notices n set status = 'unknown', finished_at = p_now
  where n.academy_id = p_academy_id and n.status = 'sending' and n.claimed_at < p_now - interval '10 minutes';
  -- A nova tentativa que deixou de caber (pagou, desligou, passou do prazo).
  update public.notices n set status = 'failed', finished_at = p_now
  where n.academy_id = p_academy_id and n.status = 'retry' and n.claimed_at < p_now - interval '1 day';
  perform private.drop_dead_devices(p_academy_id);

  return query
  with ready as materialized (
    -- No e-mail, a nova tentativa não se junta com aviso novo: o envio é o mesmo de antes, com a mesma chave.
    select c.*, case when c.channel = 'email' then n.delivery_id end as earlier
    from private.notice_candidates(p_academy_id, p_now, p_push, p_email_left > 0) c
    left join public.notices n on n.academy_id = p_academy_id and n.user_id = c.user_id and n.kind = c.kind and n.ref = c.ref
    where n.id is null or (n.status = 'retry' and n.next_try_at <= p_now)
  ), grouped as materialized (
    select r.user_id, r.kind, r.channel, count(*)::integer as total,
           case when count(distinct r.student_id) = 1 and count(*) = count(r.student_id) then min(r.student_id::text)::uuid end as student_id,
           min(r.on_date) as on_date, max(coalesce(r.until_date, r.on_date)) as until_date, k.place, r.earlier,
           md5(concat_ws(' ', p_academy_id, r.user_id, r.kind, string_agg(r.ref, ' ' order by r.ref))) as dedupe_key,
           row_number() over (partition by r.channel order by k.place, r.user_id, r.earlier) as in_channel
    from ready r join private.notice_kinds() k on k.kind = r.kind
    group by r.user_id, r.kind, r.channel, k.place, r.earlier
  ), picked as materialized (
    select g.*, gen_random_uuid() as delivery_id from grouped g
    where g.channel = 'push' or g.in_channel <= p_email_left
    order by g.place, g.user_id limit p_max
  ), saved as (
    insert into public.notices as n (academy_id, user_id, kind, ref, student_id, channel, status, delivery_id, claimed_at)
    select p_academy_id, r.user_id, r.kind, r.ref, r.student_id, r.channel, 'sending', p.delivery_id, p_now
    from ready r join picked p on p.user_id = r.user_id and p.kind = r.kind and p.channel = r.channel
      and p.earlier is not distinct from r.earlier
    on conflict (academy_id, user_id, kind, ref) do update
      set status = 'sending', channel = excluded.channel, delivery_id = excluded.delivery_id, claimed_at = excluded.claimed_at,
          attempts = n.attempts + 1, next_try_at = null
      where n.status = 'retry'
    returning n.delivery_id
  )
  select p.delivery_id, p.user_id, p.kind, p.channel, p.total, p.student_id, p.on_date, p.until_date, p.dedupe_key
  from picked p where p.delivery_id in (select s.delivery_id from saved s)
  order by p.place, p.user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. As portas do servidor que envia (chave de serviço)
-- -----------------------------------------------------------------------------
-- p_since: quando a rodada começou. Cada academia é conferida uma vez por rodada; a que ainda tem o que mandar volta para o
-- fim da fila. done: não sobrou nenhuma. A trava por academia faz duas rodadas ao mesmo tempo nunca pegarem o mesmo aviso.
create function public.claim_notices(p_since timestamptz, p_push boolean, p_email_limit integer default 0, p_limit integer default 20)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy record;
  v_now timestamptz := clock_timestamp();
  v_per_academy constant integer := 10;
  v_left integer := greatest(least(coalesce(p_limit, 20), 50), 1);
  -- Os e-mails saem um de cada vez, com até 6 s cada: 5 por lote cabem no tempo da rota.
  v_email_left integer := 0;
  v_seen integer := 0;
  v_n integer;
  v_rows jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  if p_since is null then raise exception 'invalid_period'; end if;
  if coalesce(p_email_limit, 0) > 0 then
    -- O limite do dia é um só para todas: conta um de cada vez. O dia é o do Resend, em UTC.
    perform pg_advisory_xact_lock(hashtextextended('notices:email', 0));
    select greatest(least(p_email_limit - count(distinct n.delivery_id), 5), 0)::integer into v_email_left
    from public.notices n
    where n.channel = 'email' and n.status <> 'retry' and n.claimed_at >= date_trunc('day', v_now, 'UTC');
  end if;

  for v_academy in
    select a.id, a.name, a.slug, z.tz
    from public.academies a
    cross join lateral (select private.academy_timezone(a.id) as tz) z
    left join public.notice_turns t on t.academy_id = a.id
    where a.status = 'active' and private.notice_hour(v_now, z.tz) and (t.checked_at is null or t.checked_at < p_since)
    order by t.turn_at nulls first, a.id
    limit 25
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('notices:' || v_academy.id::text, 0)) then continue; end if;
    v_seen := v_seen + 1;
    select count(*)::integer, coalesce(jsonb_agg(jsonb_build_object(
             'id', c.delivery_id, 'channel', c.channel, 'kind', c.kind, 'total', c.total, 'student_id', c.student_id,
             'on_date', c.on_date, 'until_date', c.until_date, 'today', (v_now at time zone v_academy.tz)::date,
             'academy_id', v_academy.id, 'academy_name', v_academy.name, 'academy_slug', v_academy.slug, 'user_id', c.user_id,
             'dedupe_key', c.dedupe_key,
             'ttl', extract(epoch from ((v_now at time zone v_academy.tz)::date + time '20:00') at time zone v_academy.tz - v_now)::integer,
             'email', case when c.channel = 'email' then (select u.email from auth.users u where u.id = c.user_id) end,
             'devices', case when c.channel = 'push' then (
               select jsonb_agg(jsonb_build_object('id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth_secret))
               from private.live_devices(v_academy.id) d where d.user_id = c.user_id) else '[]'::jsonb end)), '[]'::jsonb)
      into v_n, v_rows
    from private.claim_academy_notices(v_academy.id, v_now, coalesce(p_push, false), v_email_left, least(v_per_academy, v_left)) c;
    insert into public.notice_turns as t (academy_id, turn_at, checked_at)
    values (v_academy.id, clock_timestamp(), case when v_n < least(v_per_academy, v_left) then clock_timestamp() end)
    on conflict (academy_id) do update set turn_at = excluded.turn_at, checked_at = coalesce(excluded.checked_at, t.checked_at);
    v_out := v_out || v_rows;
    v_left := v_left - v_n;
    v_email_left := v_email_left - (select count(*) from jsonb_array_elements(v_rows) r where r ->> 'channel' = 'email')::integer;
    exit when v_left <= 0;
  end loop;
  return jsonb_build_object('done', v_seen = 0, 'deliveries', v_out);
end;
$$;

-- O que o serviço respondeu. Só vale para o envio que ainda está aberto. p_gone: os aparelhos que não existem mais.
create function public.report_notice(p_delivery_id uuid, p_outcome text, p_gone uuid[] default null, p_retry_after integer default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_outcome is null or p_outcome not in ('sent', 'unknown', 'retry', 'failed', 'unsent') then raise exception 'invalid_outcome'; end if;
  -- Faltou tempo, ou o provedor parou de responder antes da vez dele: nada foi mandado. Volta para a próxima rodada, sem
  -- contar tentativa nem gastar o limite do dia, e com a mesma chave.
  if p_outcome = 'unsent' then
    update public.notices n set status = 'retry', attempts = n.attempts - 1, next_try_at = clock_timestamp()
    where n.delivery_id = p_delivery_id and n.status = 'sending';
    return;
  end if;
  delete from public.push_devices d
  where d.id = any (p_gone)
    and exists (select 1 from public.notices n where n.delivery_id = p_delivery_id and n.user_id = d.user_id and n.academy_id = d.academy_id);
  update public.notices n set
    status = case when p_outcome = 'retry' and n.attempts >= 3 then 'failed' else p_outcome end,
    next_try_at = case when p_outcome = 'retry' and n.attempts < 3
      then clock_timestamp() + make_interval(secs => least(greatest(coalesce(p_retry_after, 0), 300 * power(3, n.attempts - 1)::integer), 21600)) end,
    finished_at = case when p_outcome <> 'retry' or n.attempts >= 3 then clock_timestamp() end
  where n.delivery_id = p_delivery_id and n.status = 'sending';
end;
$$;

-- "Parar de receber", do e-mail: sem login, com o token que o servidor assinou e conferiu.
create function public.stop_notice_emails(p_academy_id uuid, p_user_id uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.notice_preferences as p (academy_id, user_id, muted)
  select a.id, u.id, array['email'] from public.academies a cross join public.profiles u where a.id = p_academy_id and u.id = p_user_id
  on conflict (academy_id, user_id) do update
    set muted = array_append(array_remove(p.muted, 'email'), 'email'), updated_at = now();
$$;

-- Prazo de guarda, pelo pg_cron, de madrugada: o registro sai em 60 dias; aparelho e preferência, quando a ligação acaba.
create function private.purge_notices(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_n integer;
begin
  delete from public.notices n where n.claimed_at < p_now - interval '60 days';
  get diagnostics v_n = row_count;
  for v_academy in select a.id from public.academies a loop
    perform private.drop_dead_devices(v_academy);
    delete from public.notice_preferences p
    where p.academy_id = v_academy
      and not exists (select 1 from public.academy_memberships m where m.academy_id = v_academy and m.user_id = p.user_id and m.status = 'active')
      and not exists (select 1 from public.students s where s.academy_id = v_academy and s.profile_id = p.user_id)
      and not exists (select 1 from public.guardians g where g.academy_id = v_academy and g.profile_id = p.user_id);
  end loop;
  return v_n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Histórico e exclusões
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('academy_notice_settings', 'settings', 'Avisos no celular', 'os avisos no celular');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('academy_notice_settings', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_notice_settings', 'staff_overdue', 'Quem atrasou, para quem dá baixa', true, true, 'bool', null),
  ('academy_notice_settings', 'invoice_due_soon', 'Mensalidade perto de vencer', true, true, 'bool', null),
  ('academy_notice_settings', 'invoice_overdue', 'Mensalidade em atraso, para o aluno', true, true, 'bool', null),
  ('academy_notice_settings', 'announcement', 'Recado novo no Mural', true, true, 'bool', null),
  ('academy_notice_settings', 'no_class', 'Dia sem aula', true, true, 'bool', null),
  ('academy_notice_settings', 'graduation', 'Grau ou faixa nova', true, true, 'bool', null),
  ('academy_notice_settings', 'student_message', 'Recado para o aluno', true, true, 'bool', null),
  ('academy_notice_settings', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('academy_notice_settings', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('academy_notice_settings', 'updated_at', 'Atualizado em', false, false, 'datetime', null);

do $do$
begin
  perform private.patch_function('private.erase_academy(uuid, text)', '''student_messages'', ''portal_invitations''',
    '''notices'', ''push_devices'', ''notice_preferences'', ''notice_turns'', ''academy_notice_settings'',
    ''student_messages'', ''portal_invitations''');
  perform private.patch_function('private.erase_student(uuid, boolean)',
    'delete from public.student_messages m where m.student_id = v_s.id;', $p$delete from public.notices n where n.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Registro de avisos enviados', 'affected', v_n);

    delete from public.student_messages m where m.student_id = v_s.id;$p$);
  -- A conta que não tem mais nada nesta academia: saem os aparelhos, as preferências e o registro dela aqui.
  perform private.patch_function('private.erase_accounts(uuid, uuid[])', 'foreach v_id in array p_profile_ids loop',
    $p$foreach v_id in array p_profile_ids loop
    if not exists (select 1 from public.academy_memberships m where m.academy_id = p_academy_id and m.user_id = v_id)
       and not exists (select 1 from public.students s where s.academy_id = p_academy_id and s.profile_id = v_id)
       and not exists (select 1 from public.guardians g where g.academy_id = p_academy_id and g.profile_id = v_id) then
      delete from public.push_devices d where d.academy_id = p_academy_id and d.user_id = v_id;
      delete from public.notice_preferences p where p.academy_id = p_academy_id and p.user_id = v_id;
      delete from public.notices n where n.academy_id = p_academy_id and n.user_id = v_id;
      delete from public.student_message_recipients c where c.academy_id = p_academy_id and c.user_id = v_id;
    end if;$p$);
end
$do$;

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
revoke all on function private.notice_kinds(), private.notice_enabled(uuid, text), private.notice_staff(uuid),
  private.live_devices(uuid), private.drop_dead_devices(uuid), private.notice_academy(text),
  private.notice_candidates(uuid, timestamptz, boolean, boolean), private.notice_hour(timestamptz, text),
  private.claim_academy_notices(uuid, timestamptz, boolean, integer, integer), private.purge_notices(timestamptz)
from public, anon, authenticated, service_role;

revoke all on function public.register_push_device(text, text, text, text, text), public.my_push_devices(text, text),
  public.remove_my_push_device(uuid), public.push_device_status(text, text),
  public.settle_push_device(text), public.remove_push_device(text, text), public.my_notice_preferences(text), public.set_notice_preference(text, text, boolean),
  public.notice_settings(uuid), public.set_notice_setting(uuid, text, boolean), public.notice_reach(uuid),
  public.student_message_readers(uuid), public.overdue_students(uuid),
  public.claim_notices(timestamptz, boolean, integer, integer), public.report_notice(uuid, text, uuid[], integer),
  public.stop_notice_emails(uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.register_push_device(text, text, text, text, text) to authenticated;
grant execute on function public.my_push_devices(text, text) to authenticated;
grant execute on function public.remove_my_push_device(uuid) to authenticated;
grant execute on function public.push_device_status(text, text) to authenticated;
grant execute on function public.settle_push_device(text) to authenticated;
grant execute on function public.remove_push_device(text, text) to authenticated;
grant execute on function public.my_notice_preferences(text) to authenticated;
grant execute on function public.set_notice_preference(text, text, boolean) to authenticated;
grant execute on function public.notice_settings(uuid) to authenticated;
grant execute on function public.set_notice_setting(uuid, text, boolean) to authenticated;
grant execute on function public.notice_reach(uuid) to authenticated;
grant execute on function public.student_message_readers(uuid) to authenticated;
grant execute on function public.overdue_students(uuid) to authenticated;
grant execute on function public.claim_notices(timestamptz, boolean, integer, integer),
  public.report_notice(uuid, text, uuid[], integer), public.stop_notice_emails(uuid, uuid) to service_role;
