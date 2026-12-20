-- =============================================================================
-- BeltFlow — Sprint 08b — Campeonatos
-- Especificação: docs/sprints/SPRINT_08_PLAN.md (seções 4, 5 "08b", 6, 7 e 9, C1 a C5) e o
-- contrato docs/sprints/sprint-08/CONTRACT_08B.md (seção 1: nomes e assinaturas). Decisões do
-- fundador (20/12/2026, todas com a recomendação): D-S8-9 (catálogo da BeltFlow para todas as
-- academias e eventos locais de cada academia), D-S8-10 (resultados no portal; nada de peso
-- medido, só o NOME da divisão), D-S8-11 (inscrição e pagamento nunca pelo app: só o link oficial).
--
-- Não destrutiva: três tabelas novas (championships, competition_entries, competition_results) e
-- funções novas. Nenhuma tabela existente muda.
--
-- Regras:
--   1. Catálogo × academia: championships.academy_id nulo = catálogo da BeltFlow, escrito só por
--      platform_admins (platform_save_championship, platform_archive_championship) e lido pela
--      equipe de qualquer academia e pela plataforma (a conta do portal não lê tabela nenhuma por
--      SELECT direto, invariante da 07a: ela vê pelo portal_competitions). Com academy_id = evento local, escrito por dono e admin e lido pela
--      equipe da academia (menos o financeiro). academy_id nunca muda (gatilho).
--   2. Link oficial: private.is_safe_official_url (a MESMA regra no CHECK e nas RPCs): https://,
--      host com domínio (sem usuário@), até 300 caracteres, sem espaço, controle, direção invisível,
--      aspas, < > nem barra invertida. O banco nunca busca nada no endereço.
--   3. Nada de peso medido (C3): weight_division é só o nome da divisão ("Leve", "Médio"); dígitos
--      seguidos de kg, quilo, kilo ou lb são recusados no CHECK. Nenhuma coluna guarda peso.
--   4. Inscrição única por (evento, aluno, divisão de idade, divisão de peso, absoluto). O aluno é
--      da academia (FK composta); o evento é do catálogo ou da mesma academia (gatilho). Um
--      resultado por inscrição (único), da mesma academia (FK composta); só a partir do dia de
--      início do evento (fuso da academia) e nunca para quem desistiu (withdrew).
--   5. Quem: ver = dono, admin e professor (can.seeChampionships; o financeiro não vê);
--      evento da academia = dono e admin (can.manageAcademyChampionships); atletas e resultados =
--      dono, admin e professor, o professor SÓ dos alunos com matrícula vigente (já começada e
--      aberta) numa turma ativa em que ele é o professor padrão (classes.default_instructor_id = a
--      ficha ATIVA ligada ao vínculo dele), a mesma regra da 08a (can.manageCompetitionEntries).
--      O professor LÊ todas as inscrições da academia (plano, tabela 6: "Ver campeonatos e
--      resultados"); a coluna can_manage diz quais ele pode mexer.
--   6. competition_entries e competition_results: RLS ligada, NENHUM grant (leitura só pelas
--      funções). championships: SELECT só das colunas públicas (sem created_by) pela RLS.
--   7. Portal (D-S8-10): portal_competitions pelo slug, com private.portal_resolve (aluno adulto
--      ou responsável legal CONFERIDO): só eventos com resultado ou inscrição confirmada, sem notas
--      nem outros alunos.
--   8. Histórico (06b): as três tabelas no mapa (o catálogo grava academy_id nulo e o ator da
--      plataforma). Arquivar nunca apaga: o resultado continua na ficha, no quadro e no portal.
--   9. Escrita só por RPC SECURITY DEFINER (search_path vazio). "revoke execute on all functions in
--      schema public from public, anon" tira o public_site do anônimo: o grant volta logo depois.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. O link oficial (a mesma regra no CHECK e nas RPCs)
-- -----------------------------------------------------------------------------
create function private.is_safe_official_url(p_url text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_url is not null
     and char_length(p_url) between 12 and 300
     and p_url ~ '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,63}(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]"<>\\\u00A0\u2028\u2029\u202A-\u202E\u2066-\u2069]*)?$';
$$;

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------
create table public.championships (
  id                     uuid primary key default gen_random_uuid(),
  -- Nulo = catálogo da BeltFlow (D-S8-9).
  academy_id             uuid references public.academies (id) on delete restrict,
  name                   text not null,
  organizer              text not null,
  organizer_state        text,
  city                   text not null,
  state                  text not null,
  starts_on              date not null,
  ends_on                date not null,
  registration_deadline  date,
  official_url           text not null,
  status                 text not null default 'announced',
  -- A última conferência por gente (a lista destaca o evento sem conferência há mais de 30 dias).
  checked_at             timestamptz not null default now(),
  notes                  text,
  created_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  archived_at            timestamptz,
  constraint championships_name check (char_length(btrim(name)) between 3 and 120 and name = btrim(name)),
  constraint championships_organizer check (organizer in ('ibjjf', 'cbjj', 'cbjje', 'ajp', 'state_federation', 'other')),
  constraint championships_organizer_shape check ((organizer = 'state_federation') = (organizer_state is not null)),
  constraint championships_organizer_state check (organizer_state is null or organizer_state in ('AC','AL','AP','AM','BA','CE',
    'DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  constraint championships_city check (char_length(btrim(city)) between 2 and 80 and city = btrim(city)),
  constraint championships_state check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
    'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  constraint championships_dates check (ends_on >= starts_on and starts_on >= date '2000-01-01' and ends_on <= date '2100-12-31'),
  constraint championships_registration_deadline check (registration_deadline is null or registration_deadline <= ends_on),
  constraint championships_official_url check (private.is_safe_official_url(official_url)),
  constraint championships_status check (status in ('announced', 'registration_open', 'registration_closed', 'finished', 'cancelled')),
  constraint championships_notes check (notes is null or (char_length(notes) between 1 and 300 and notes = btrim(notes)))
);
comment on table public.championships is
  'Campeonatos (Sprint 08b). academy_id nulo = catálogo da BeltFlow (só platform_admins escrevem; a equipe de qualquer '
  'academia e a plataforma leem); com academy_id = evento local da academia (dono e admin escrevem; a equipe menos o financeiro lê). Só o link '
  'oficial (https), nunca integração. Escrita só pelas RPCs.';
create index championships_catalog_idx on public.championships (starts_on) where academy_id is null and archived_at is null;
create index championships_academy_idx on public.championships (academy_id, starts_on) where academy_id is not null;

create table public.competition_entries (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies (id) on delete restrict,
  championship_id  uuid not null references public.championships (id) on delete restrict,
  student_id       uuid not null,
  belt             public.belt_color not null,
  age_division     text not null,
  -- Só o NOME da divisão de peso, como o regulamento traz. Nunca o peso medido (D-S8-10).
  weight_division  text not null,
  is_open_class    boolean not null default false,
  status           text not null default 'interested',
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (academy_id, id),
  constraint competition_entries_unique unique (championship_id, student_id, age_division, weight_division, is_open_class),
  constraint competition_entries_age_division check (age_division in ('kids', 'infant', 'juvenile', 'adult', 'master_1',
    'master_2', 'master_3', 'master_4', 'master_5', 'master_6', 'master_7')),
  constraint competition_entries_weight_division check (char_length(btrim(weight_division)) between 1 and 40
    and weight_division = btrim(weight_division)
    and weight_division !~* '[0-9][[:space:].,]*(kg|quilo|kilo|lb)'),
  constraint competition_entries_status check (status in ('interested', 'registered', 'confirmed', 'withdrew')),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict
);
comment on table public.competition_entries is
  'Atleta da academia num campeonato (Sprint 08b): faixa, divisão de idade, NOME da divisão de peso (nunca o peso '
  'medido), absoluto e situação. Sem SELECT direto (o professor só mexe nos alunos das turmas dele): leitura e escrita '
  'só pelas RPCs.';
create index competition_entries_championship_idx on public.competition_entries (academy_id, championship_id);
create index competition_entries_student_idx on public.competition_entries (academy_id, student_id);

create table public.competition_results (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null,
  entry_id     uuid not null,
  placement    text not null,
  recorded_by  uuid references public.profiles (id) on delete set null,
  recorded_at  timestamptz not null default now(),
  notes        text,
  constraint competition_results_entry_unique unique (entry_id),
  constraint competition_results_placement check (placement in ('gold', 'silver', 'bronze', 'participated', 'disqualified', 'no_show')),
  constraint competition_results_notes check (notes is null or (char_length(notes) between 1 and 300 and notes = btrim(notes))),
  foreign key (academy_id, entry_id) references public.competition_entries (academy_id, id) on delete restrict
);
comment on table public.competition_results is
  'Resultado de uma inscrição (Sprint 08b): um por inscrição, da mesma academia, só a partir do início do evento e nunca '
  'para quem desistiu. Sem SELECT direto: leitura e escrita só pelas RPCs.';

-- -----------------------------------------------------------------------------
-- 3. Gatilhos: updated_at, as guardas e o histórico de alterações (06b)
-- -----------------------------------------------------------------------------
create trigger championships_updated_at before update on public.championships
  for each row execute function private.set_updated_at();
create trigger competition_entries_updated_at before update on public.competition_entries
  for each row execute function private.set_updated_at();

-- O evento não muda de dono: o da academia não vira catálogo, nem o contrário.
create function private.championships_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.academy_id is distinct from old.academy_id then raise exception 'immutable_record'; end if;
  return new;
end;
$$;
create trigger championships_guard before update on public.championships
  for each row execute function private.championships_guard();

-- A inscrição não troca de academia, evento nem aluno; o evento é do catálogo ou da mesma academia.
create function private.competition_entries_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.academy_id is distinct from old.academy_id
                           or new.championship_id is distinct from old.championship_id
                           or new.student_id is distinct from old.student_id) then
    raise exception 'immutable_record';
  end if;
  if not exists (select 1 from public.championships c
                 where c.id = new.championship_id and (c.academy_id is null or c.academy_id = new.academy_id)) then
    raise exception 'championship_not_found';
  end if;
  return new;
end;
$$;
create trigger competition_entries_guard before insert or update on public.competition_entries
  for each row execute function private.competition_entries_guard();

create trigger championships_audit after insert or update or delete on public.championships
  for each row execute function private.audit_row();
create trigger competition_entries_audit after insert or update or delete on public.competition_entries
  for each row execute function private.audit_row();
create trigger competition_results_audit after insert or update or delete on public.competition_results
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 4. RLS e grants das tabelas
-- -----------------------------------------------------------------------------
alter table public.championships enable row level security;
alter table public.competition_entries enable row level security;
alter table public.competition_results enable row level security;
revoke all on public.championships, public.competition_entries, public.competition_results
  from public, anon, authenticated;

-- Quem chama tem vínculo ativo em alguma academia (é da equipe de alguma academia)? A conta do
-- portal (aluno ou responsável) não tem: ela lê ZERO linhas por SELECT direto (invariante P5 da
-- 07a, 29_portal.sql F1 e F4) e vê os campeonatos só por portal_competitions.
create function private.is_team_member()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.academy_memberships m
                 where m.user_id = (select auth.uid()) and m.status = 'active');
$$;

-- Só as colunas públicas (sem created_by). Catálogo: a equipe de qualquer academia e a plataforma;
-- evento da academia: a equipe dela que vê campeonatos (dono, admin e professor; o financeiro não).
grant select (id, academy_id, name, organizer, organizer_state, city, state, starts_on, ends_on, registration_deadline,
              official_url, status, checked_at, notes, created_at, updated_at, archived_at)
  on public.championships to authenticated;
create policy championships_select on public.championships for select to authenticated
  using ((academy_id is null and (private.is_team_member() or private.is_platform_admin()))
         or private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
-- competition_entries e competition_results: RLS ligada, nenhum grant e nenhuma policy.

-- -----------------------------------------------------------------------------
-- 5. Auxiliares
-- -----------------------------------------------------------------------------
-- Quem chama pode mexer nas inscrições deste aluno? Dono e admin: qualquer aluno da academia.
-- Professor: só o aluno com matrícula vigente (já começada e aberta) numa turma ativa em que ele é
-- o professor padrão, pela ficha ATIVA ligada ao vínculo ativo dele (a regra da 08a).
create function private.competition_can_manage(p_academy_id uuid, p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case private.actor_role(p_academy_id)
    when 'owner' then true
    when 'admin' then true
    when 'instructor' then exists (
      select 1
      from public.class_enrollments e
      join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id
      join public.instructors i on i.id = c.default_instructor_id and i.academy_id = c.academy_id
      join public.academy_memberships m on m.id = i.membership_id and m.academy_id = i.academy_id
      where e.academy_id = p_academy_id and e.student_id = p_student_id
        and e.starts_on <= private.today_in(p_academy_id)
        and (e.ends_on is null or e.ends_on >= private.today_in(p_academy_id))
        and c.archived_at is null and i.active
        and m.user_id = (select auth.uid()) and m.status = 'active')
    else false
  end;
$$;

-- O evento a partir do JSON do formulário (o mesmo para a academia e para a plataforma). Chave fora
-- da lista ou valor que não é texto: championship_invalid. Link fora da regra: championship_invalid_url.
-- As listas (organizador, UF, situação) e os tamanhos são conferidos pelos CHECKs na gravação.
create function private.championship_from_payload(p_payload jsonb)
returns public.championships
language plpgsql stable set search_path = ''
as $$
declare
  r public.championships;
  v_deadline text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_each(p_payload) e
                where e.key <> all ('{name,organizer,organizer_state,city,state,starts_on,ends_on,registration_deadline,official_url,status,notes}'::text[])
                   or jsonb_typeof(e.value) not in ('string', 'null')) then
    raise exception 'championship_invalid';
  end if;

  r.official_url := nullif(btrim(p_payload ->> 'official_url'), '');
  if not coalesce(private.is_safe_official_url(r.official_url), false) then
    raise exception 'championship_invalid_url';
  end if;

  r.name := nullif(btrim(p_payload ->> 'name'), '');
  r.organizer := nullif(btrim(p_payload ->> 'organizer'), '');
  r.organizer_state := nullif(upper(btrim(p_payload ->> 'organizer_state')), '');
  r.city := nullif(btrim(p_payload ->> 'city'), '');
  r.state := nullif(upper(btrim(p_payload ->> 'state')), '');
  r.status := coalesce(nullif(btrim(p_payload ->> 'status'), ''), 'announced');
  r.notes := nullif(btrim(p_payload ->> 'notes'), '');
  if r.name is null or r.organizer is null or r.city is null or r.state is null
     or private.has_unsafe_text(r.name, false) or private.has_unsafe_text(r.city, false)
     or private.has_unsafe_text(r.notes, true) then
    raise exception 'championship_invalid';
  end if;

  v_deadline := nullif(btrim(p_payload ->> 'registration_deadline'), '');
  if coalesce(p_payload ->> 'starts_on', '') !~ '^\d{4}-\d{2}-\d{2}$'
     or coalesce(p_payload ->> 'ends_on', '') !~ '^\d{4}-\d{2}-\d{2}$'
     or (v_deadline is not null and v_deadline !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'championship_invalid';
  end if;
  begin
    r.starts_on := (p_payload ->> 'starts_on')::date;
    r.ends_on := (p_payload ->> 'ends_on')::date;
    r.registration_deadline := v_deadline::date;
  exception when others then
    raise exception 'championship_invalid';
  end;
  return r;
end;
$$;

-- Grava o evento (insere com p_championship_id nulo; senão atualiza). Quem chama já conferiu quem
-- pode e travou a linha certa. p_academy_id nulo = catálogo. checked_at = agora (a conferência).
create function private.championship_save(p_academy_id uuid, p_championship_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.championships := private.championship_from_payload(p_payload);
  v_id uuid := p_championship_id;
begin
  begin
    if v_id is null then
      insert into public.championships (academy_id, name, organizer, organizer_state, city, state, starts_on, ends_on,
                                        registration_deadline, official_url, status, checked_at, notes, created_by)
      values (p_academy_id, r.name, r.organizer, r.organizer_state, r.city, r.state, r.starts_on, r.ends_on,
              r.registration_deadline, r.official_url, r.status, now(), r.notes, (select auth.uid()))
      returning id into v_id;
    else
      update public.championships c set
        name = r.name, organizer = r.organizer, organizer_state = r.organizer_state, city = r.city, state = r.state,
        starts_on = r.starts_on, ends_on = r.ends_on, registration_deadline = r.registration_deadline,
        official_url = r.official_url, status = r.status, checked_at = now(), notes = r.notes
      where c.id = v_id;
    end if;
  exception when check_violation or not_null_violation then
    raise exception 'championship_invalid';
  end;
  return v_id;
end;
$$;

-- Os eventos que a academia vê (catálogo + os dela, arquivados inclusive), com o que a lista mostra.
-- Relógio nos parâmetros (o pgTAP fixa o dia): is_past = terminou antes de hoje; stale = sem
-- conferência há mais de 30 dias.
create function private.championship_rows(p_academy_id uuid, p_today date, p_now timestamptz)
returns table (
  id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date,
  ends_on date, registration_deadline date, official_url text, status text, checked_at timestamptz, notes text,
  created_at timestamptz, updated_at timestamptz, archived_at timestamptz, is_academy_event boolean,
  athletes_count integer, stale boolean, is_past boolean
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.academy_id, c.name, c.organizer, c.organizer_state, c.city, c.state, c.starts_on, c.ends_on,
         c.registration_deadline, c.official_url, c.status, c.checked_at, c.notes, c.created_at, c.updated_at,
         c.archived_at, c.academy_id is not null,
         (select count(distinct e.student_id)::integer from public.competition_entries e
          where e.championship_id = c.id and e.academy_id = p_academy_id and e.status <> 'withdrew'),
         c.checked_at < p_now - interval '30 days',
         c.ends_on < p_today
  from public.championships c
  where c.academy_id is null or c.academy_id = p_academy_id;
$$;

-- A inscrição pelo id, DENTRO da academia da URL (de outra academia ou inexistente: not_found).
create function private.competition_entry_row(p_academy_id uuid, p_entry_id uuid, p_lock boolean)
returns public.competition_entries
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_entry public.competition_entries;
begin
  select * into v_entry from public.competition_entries e where e.id = p_entry_id and e.academy_id = p_academy_id;
  if not found then raise exception 'not_found'; end if;
  if p_lock then
    select * into v_entry from public.competition_entries e where e.id = p_entry_id and e.academy_id = p_academy_id for update;
  end if;
  return v_entry;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Leitura (dono, admin e professor: can.seeChampionships)
-- -----------------------------------------------------------------------------
-- Catálogo + eventos da academia, sem arquivados. Sem p_include_past, só os que ainda não
-- terminaram; com ele, também os passados. Próximos primeiro (do mais perto), depois os passados
-- (do mais recente). p_from: só os que terminam a partir da data (o filtro do mês).
create function public.list_championships(p_academy_id uuid, p_from date default null, p_state text default null,
                                          p_organizer text default null, p_include_past boolean default false)
returns table (
  id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date,
  ends_on date, registration_deadline date, official_url text, status text, checked_at timestamptz, notes text,
  created_at timestamptz, updated_at timestamptz, archived_at timestamptz, is_academy_event boolean,
  athletes_count integer, stale boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
  select x.id, x.academy_id, x.name, x.organizer, x.organizer_state, x.city, x.state, x.starts_on, x.ends_on,
         x.registration_deadline, x.official_url, x.status, x.checked_at, x.notes, x.created_at, x.updated_at,
         x.archived_at, x.is_academy_event, x.athletes_count, x.stale
  from private.championship_rows(p_academy_id, private.today_in(p_academy_id), now()) x
  where x.archived_at is null
    and (coalesce(p_include_past, false) or not x.is_past)
    and (p_from is null or x.ends_on >= p_from)
    and (p_state is null or x.state = p_state)
    and (p_organizer is null or x.organizer = p_organizer)
  order by x.is_past, case when not x.is_past then x.starts_on end, case when x.is_past then x.starts_on end desc,
           x.name, x.id;
end;
$$;

-- Um evento (também o arquivado: a ficha do aluno e o quadro de medalhas apontam para ele). De
-- outra academia ou inexistente: not_found.
create function public.get_championship(p_academy_id uuid, p_championship_id uuid)
returns table (
  id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date,
  ends_on date, registration_deadline date, official_url text, status text, checked_at timestamptz, notes text,
  created_at timestamptz, updated_at timestamptz, archived_at timestamptz, is_academy_event boolean,
  athletes_count integer, stale boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
  select x.id, x.academy_id, x.name, x.organizer, x.organizer_state, x.city, x.state, x.starts_on, x.ends_on,
         x.registration_deadline, x.official_url, x.status, x.checked_at, x.notes, x.created_at, x.updated_at,
         x.archived_at, x.is_academy_event, x.athletes_count, x.stale
  from private.championship_rows(p_academy_id, private.today_in(p_academy_id), now()) x
  where x.id = p_championship_id;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- As inscrições da academia no evento, com o resultado e o nome do aluno. can_manage: quem chama
-- pode mexer nesta inscrição (o professor, só nos alunos das turmas dele).
create function public.list_competition_entries(p_academy_id uuid, p_championship_id uuid)
returns table (
  entry_id uuid, championship_id uuid, student_id uuid, student_name text, belt public.belt_color, age_division text,
  weight_division text, is_open_class boolean, status text, placement text, result_notes text,
  recorded_at timestamptz, can_manage boolean, created_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if not exists (select 1 from public.championships c
                 where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id)) then
    raise exception 'not_found';
  end if;
  return query
  select e.id, e.championship_id, e.student_id, s.full_name, e.belt, e.age_division, e.weight_division, e.is_open_class,
         e.status, r.placement, r.notes, r.recorded_at, private.competition_can_manage(p_academy_id, e.student_id),
         e.created_at, e.updated_at
  from public.competition_entries e
  join public.students s on s.id = e.student_id and s.academy_id = e.academy_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = p_academy_id and e.championship_id = p_championship_id
  order by s.full_name, e.age_division, e.weight_division, e.is_open_class, e.id;
end;
$$;

-- O histórico de campeonatos do aluno (a ficha), do mais recente. Aluno de outra academia: not_found.
create function public.student_competitions(p_academy_id uuid, p_student_id uuid)
returns table (
  entry_id uuid, championship_id uuid, championship_name text, organizer text, city text, state text, starts_on date,
  ends_on date, official_url text, championship_status text, is_academy_event boolean, belt public.belt_color,
  age_division text, weight_division text, is_open_class boolean, status text, placement text, result_notes text,
  recorded_at timestamptz, can_manage boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if not exists (select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id) then
    raise exception 'not_found';
  end if;
  return query
  select e.id, c.id, c.name, c.organizer, c.city, c.state, c.starts_on, c.ends_on, c.official_url, c.status,
         c.academy_id is not null, e.belt, e.age_division, e.weight_division, e.is_open_class, e.status, r.placement,
         r.notes, r.recorded_at, private.competition_can_manage(p_academy_id, e.student_id)
  from public.competition_entries e
  join public.championships c on c.id = e.championship_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = p_academy_id and e.student_id = p_student_id
  order by c.starts_on desc, c.name, e.id;
end;
$$;

-- Quadro de medalhas da academia: por evento que começou no ano, só os que têm resultado. O total do
-- ano sai da soma das linhas. "participated" conta só "Participou" (desclassificado e não
-- compareceu ficam fora das colunas).
create function public.medal_board(p_academy_id uuid, p_year integer)
returns table (championship_id uuid, name text, starts_on date, gold integer, silver integer, bronze integer,
               participated integer)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_year is null or p_year not between 2000 and 2100 then raise exception 'championship_invalid'; end if;
  return query
  select c.id, c.name, c.starts_on,
         (count(*) filter (where r.placement = 'gold'))::integer,
         (count(*) filter (where r.placement = 'silver'))::integer,
         (count(*) filter (where r.placement = 'bronze'))::integer,
         (count(*) filter (where r.placement = 'participated'))::integer
  from public.competition_results r
  join public.competition_entries e on e.id = r.entry_id and e.academy_id = r.academy_id
  join public.championships c on c.id = e.championship_id
  where r.academy_id = p_academy_id
    and c.starts_on >= make_date(p_year, 1, 1) and c.starts_on < make_date(p_year + 1, 1, 1)
  group by c.id, c.name, c.starts_on
  order by c.starts_on, c.name, c.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Eventos da academia (dono e admin: can.manageAcademyChampionships)
-- -----------------------------------------------------------------------------
-- Cria (id nulo) ou edita um evento DA academia. O do catálogo: championship_not_editable; de outra
-- academia, inexistente ou arquivado: not_found. A academia é conferida antes de travar a linha.
create function public.save_academy_championship(p_academy_id uuid, p_championship_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_owner uuid;
  v_archived timestamptz;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_championship_id is not null then
    select c.academy_id, c.archived_at into v_owner, v_archived from public.championships c
    where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id);
    if not found then raise exception 'not_found'; end if;
    if v_owner is null then raise exception 'championship_not_editable'; end if;
    perform 1 from public.championships c where c.id = p_championship_id and c.academy_id = p_academy_id for update;
    select c.archived_at into v_archived from public.championships c where c.id = p_championship_id;
    if v_archived is not null then raise exception 'not_found'; end if;
  end if;
  return private.championship_save(p_academy_id, p_championship_id, p_payload);
end;
$$;

-- Arquiva um evento DA academia (nunca apaga: as inscrições e os resultados ficam no histórico do
-- aluno, no quadro de medalhas e no portal). Arquivar de novo não muda nada.
create function public.archive_academy_championship(p_academy_id uuid, p_championship_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_owner uuid;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  select c.academy_id into v_owner from public.championships c
  where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id);
  if not found then raise exception 'not_found'; end if;
  if v_owner is null then raise exception 'championship_not_editable'; end if;
  update public.championships c set archived_at = now()
  where c.id = p_championship_id and c.academy_id = p_academy_id and c.archived_at is null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Catálogo da BeltFlow (só platform_admins; fora da matriz da academia). O histórico grava o
-- ator da plataforma (audit_row, academy_id nulo).
-- -----------------------------------------------------------------------------
create function public.platform_save_championship(p_championship_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_archived timestamptz;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  if p_championship_id is not null then
    select c.archived_at into v_archived from public.championships c
    where c.id = p_championship_id and c.academy_id is null for update;
    if not found or v_archived is not null then raise exception 'championship_not_found'; end if;
  end if;
  return private.championship_save(null, p_championship_id, p_payload);
end;
$$;

create function public.platform_archive_championship(p_championship_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.championships c where c.id = p_championship_id and c.academy_id is null) then
    raise exception 'championship_not_found';
  end if;
  update public.championships c set archived_at = now()
  where c.id = p_championship_id and c.academy_id is null and c.archived_at is null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Atletas e resultados (dono, admin e professor: can.manageCompetitionEntries; o professor só
-- dos alunos das turmas dele, private.competition_can_manage)
-- -----------------------------------------------------------------------------
-- Cria (id nulo) ou edita a inscrição. JSON: championship_id e student_id (só na criação; na edição,
-- se vierem, têm de ser os mesmos), belt, age_division, weight_division, is_open_class (booleano) e
-- status. Aluno: da academia (senão not_found), não arquivado. Evento: visível para a academia e não
-- arquivado (senão championship_not_found), não cancelado. Repetida: competition_entry_duplicate.
-- "Desistiu" numa inscrição com resultado: competition_entry_has_result.
create function public.save_competition_entry(p_academy_id uuid, p_entry_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_entry public.competition_entries;
  v_championship public.championships;
  v_student public.students;
  v_championship_id uuid;
  v_student_id uuid;
  v_belt public.belt_color;
  v_age text;
  v_weight text;
  v_open boolean;
  v_status text;
  v_id uuid := p_entry_id;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_each(p_payload) e
                where e.key <> all ('{championship_id,student_id,belt,age_division,weight_division,is_open_class,status}'::text[])
                   or (e.key = 'is_open_class' and jsonb_typeof(e.value) not in ('boolean', 'null'))
                   or (e.key <> 'is_open_class' and jsonb_typeof(e.value) not in ('string', 'null'))) then
    raise exception 'competition_entry_invalid';
  end if;
  begin
    v_championship_id := nullif(btrim(p_payload ->> 'championship_id'), '')::uuid;
    v_student_id := nullif(btrim(p_payload ->> 'student_id'), '')::uuid;
    v_belt := nullif(btrim(p_payload ->> 'belt'), '')::public.belt_color;
  exception when others then
    raise exception 'competition_entry_invalid';
  end;
  v_age := nullif(btrim(p_payload ->> 'age_division'), '');
  v_weight := nullif(btrim(p_payload ->> 'weight_division'), '');
  v_open := coalesce((p_payload ->> 'is_open_class')::boolean, false);
  v_status := coalesce(nullif(btrim(p_payload ->> 'status'), ''), 'interested');
  if v_belt is null or v_age is null or v_weight is null or private.has_unsafe_text(v_weight, false) then
    raise exception 'competition_entry_invalid';
  end if;

  if p_entry_id is not null then
    v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);
    if (v_championship_id is not null and v_championship_id <> v_entry.championship_id)
       or (v_student_id is not null and v_student_id <> v_entry.student_id) then
      raise exception 'competition_entry_invalid';
    end if;
    v_championship_id := v_entry.championship_id;
    v_student_id := v_entry.student_id;
  end if;
  if v_championship_id is null or v_student_id is null then raise exception 'competition_entry_invalid'; end if;

  select * into v_student from public.students s where s.id = v_student_id and s.academy_id = p_academy_id;
  if not found then raise exception 'not_found'; end if;
  if not private.competition_can_manage(p_academy_id, v_student_id) then raise exception 'forbidden'; end if;
  if v_student.archived_at is not null then raise exception 'competition_entry_invalid'; end if;

  select * into v_championship from public.championships c
  where c.id = v_championship_id and (c.academy_id is null or c.academy_id = p_academy_id);
  if not found or v_championship.archived_at is not null then raise exception 'championship_not_found'; end if;
  if v_championship.status = 'cancelled' then raise exception 'competition_entry_invalid'; end if;

  begin
    if p_entry_id is null then
      insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division,
                                              is_open_class, status, created_by)
      values (p_academy_id, v_championship_id, v_student_id, v_belt, v_age, v_weight, v_open, v_status, (select auth.uid()))
      returning id into v_id;
    else
      perform private.competition_entry_row(p_academy_id, p_entry_id, true);
      if v_status = 'withdrew' and exists (select 1 from public.competition_results r where r.entry_id = p_entry_id) then
        raise exception 'competition_entry_has_result';
      end if;
      update public.competition_entries e set
        belt = v_belt, age_division = v_age, weight_division = v_weight, is_open_class = v_open, status = v_status
      where e.id = p_entry_id and e.academy_id = p_academy_id;
    end if;
  exception
    when unique_violation then raise exception 'competition_entry_duplicate';
    when check_violation or not_null_violation then raise exception 'competition_entry_invalid';
  end;
  return v_id;
end;
$$;

-- Apaga a inscrição, só sem resultado (competition_entry_has_result).
create function public.delete_competition_entry(p_academy_id uuid, p_entry_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_entry public.competition_entries;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);
  if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;
  perform private.competition_entry_row(p_academy_id, p_entry_id, true);
  if exists (select 1 from public.competition_results r where r.entry_id = p_entry_id) then
    raise exception 'competition_entry_has_result';
  end if;
  delete from public.competition_entries e where e.id = p_entry_id and e.academy_id = p_academy_id;
end;
$$;

-- Grava (ou troca) o resultado da inscrição. Só a partir do dia de início do evento, no fuso da
-- academia (competition_result_too_early); nunca para quem desistiu, em evento cancelado, com
-- colocação fora da lista ou nota inválida (competition_result_invalid). Evento arquivado:
-- championship_not_found.
create function public.record_competition_result(p_academy_id uuid, p_entry_id uuid, p_placement text,
                                                 p_notes text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_entry public.competition_entries;
  v_championship public.championships;
  v_notes text := nullif(btrim(p_notes), '');
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);
  if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;
  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, true);
  select * into v_championship from public.championships c where c.id = v_entry.championship_id;
  if v_championship.archived_at is not null then raise exception 'championship_not_found'; end if;
  if v_notes is not null and private.has_unsafe_text(v_notes, true) then raise exception 'competition_result_invalid'; end if;
  if v_entry.status = 'withdrew' or v_championship.status = 'cancelled' then raise exception 'competition_result_invalid'; end if;
  if v_championship.starts_on > private.today_in(p_academy_id) then raise exception 'competition_result_too_early'; end if;
  begin
    insert into public.competition_results as r (academy_id, entry_id, placement, recorded_by, recorded_at, notes)
    values (p_academy_id, p_entry_id, p_placement, (select auth.uid()), now(), v_notes)
    on conflict (entry_id) do update set
      placement = excluded.placement, recorded_by = excluded.recorded_by, recorded_at = excluded.recorded_at,
      notes = excluded.notes
    where r.placement is distinct from excluded.placement or r.notes is distinct from excluded.notes;
  exception when check_violation or not_null_violation then
    raise exception 'competition_result_invalid';
  end;
end;
$$;

-- Apaga o resultado da inscrição (sem resultado, não muda nada). Evento arquivado: championship_not_found.
create function public.clear_competition_result(p_academy_id uuid, p_entry_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_entry public.competition_entries;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);
  if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;
  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, true);
  if exists (select 1 from public.championships c where c.id = v_entry.championship_id and c.archived_at is not null) then
    raise exception 'championship_not_found';
  end if;
  delete from public.competition_results r where r.entry_id = p_entry_id and r.academy_id = p_academy_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Portal (D-S8-10): aluno adulto ou responsável legal conferido, pelo slug
-- -----------------------------------------------------------------------------
-- Só os eventos com resultado, ou com inscrição confirmada em evento não cancelado nem arquivado.
-- Nada de notas, situação interna nem outros alunos.
create function public.portal_competitions(p_slug text, p_student_id uuid)
returns table (
  championship_id uuid, name text, organizer text, starts_on date, ends_on date, city text, state text,
  official_url text, belt public.belt_color, age_division text, weight_division text, is_open_class boolean,
  placement text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid := private.portal_resolve(p_slug, p_student_id);
begin
  return query
  select c.id, c.name, c.organizer, c.starts_on, c.ends_on, c.city, c.state, c.official_url, e.belt, e.age_division,
         e.weight_division, e.is_open_class, r.placement
  from public.competition_entries e
  join public.championships c on c.id = e.championship_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = v_academy and e.student_id = p_student_id
    and (r.id is not null
         or (e.status = 'confirmed' and c.status <> 'cancelled' and c.archived_at is null))
  order by c.starts_on desc, c.name, e.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 11. Histórico de alterações (06b): as três tabelas no mapa. O evento da academia em
-- "Configurações e turmas"; inscrições e resultados em "Alunos e responsáveis".
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('championships', 'settings', 'Campeonato', 'um campeonato'),
  ('competition_entries', 'students', 'Inscrição em campeonato', 'uma inscrição em campeonato'),
  ('competition_results', 'students', 'Resultado em campeonato', 'um resultado em campeonato');

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- championships
  ('championships', 'id', 'Identificador', false, false, 'text', null),
  ('championships', 'academy_id', 'Academia', false, false, 'text', null),
  ('championships', 'name', 'Nome', true, true, 'text', null),
  ('championships', 'organizer', 'Organizador', true, true, 'enum', 'championship_organizer'),
  ('championships', 'organizer_state', 'UF da federação', true, true, 'text', null),
  ('championships', 'city', 'Cidade', true, true, 'text', null),
  ('championships', 'state', 'UF', true, true, 'text', null),
  ('championships', 'starts_on', 'Início', true, true, 'date', null),
  ('championships', 'ends_on', 'Fim', true, true, 'date', null),
  ('championships', 'registration_deadline', 'Prazo de inscrição', true, true, 'date', null),
  ('championships', 'official_url', 'Link oficial', true, true, 'text', null),
  ('championships', 'status', 'Situação', true, true, 'enum', 'championship_status'),
  ('championships', 'checked_at', 'Conferido em', true, true, 'datetime', null),
  ('championships', 'notes', 'Observações', false, true, 'text', null),
  ('championships', 'created_by', 'Criado por', false, false, 'text', null),
  ('championships', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('championships', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  ('championships', 'archived_at', 'Arquivado em', true, true, 'datetime', null),
  -- competition_entries
  ('competition_entries', 'id', 'Identificador', false, false, 'text', null),
  ('competition_entries', 'academy_id', 'Academia', false, false, 'text', null),
  ('competition_entries', 'championship_id', 'Campeonato', false, true, 'text', null),
  ('competition_entries', 'student_id', 'Aluno', false, false, 'text', null),
  ('competition_entries', 'belt', 'Faixa', true, true, 'enum', 'belt_color'),
  ('competition_entries', 'age_division', 'Divisão de idade', true, true, 'enum', 'competition_age_division'),
  ('competition_entries', 'weight_division', 'Divisão de peso', true, true, 'text', null),
  ('competition_entries', 'is_open_class', 'Absoluto', true, true, 'bool', null),
  ('competition_entries', 'status', 'Situação', true, true, 'enum', 'competition_entry_status'),
  ('competition_entries', 'created_by', 'Criada por', false, false, 'text', null),
  ('competition_entries', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('competition_entries', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- competition_results
  ('competition_results', 'id', 'Identificador', false, false, 'text', null),
  ('competition_results', 'academy_id', 'Academia', false, false, 'text', null),
  ('competition_results', 'entry_id', 'Inscrição', false, false, 'text', null),
  ('competition_results', 'placement', 'Resultado', true, true, 'enum', 'competition_placement'),
  ('competition_results', 'recorded_by', 'Registrado por', false, false, 'text', null),
  ('competition_results', 'recorded_at', 'Registrado em', false, false, 'datetime', null),
  ('competition_results', 'notes', 'Observações', false, true, 'text', null);

insert into private.audit_value_labels (domain, value, label) values
  ('championship_organizer', 'ibjjf', 'IBJJF'),
  ('championship_organizer', 'cbjj', 'CBJJ'),
  ('championship_organizer', 'cbjje', 'CBJJE'),
  ('championship_organizer', 'ajp', 'AJP Tour'),
  ('championship_organizer', 'state_federation', 'Federação estadual'),
  ('championship_organizer', 'other', 'Outro'),
  ('championship_status', 'announced', 'Anunciado'),
  ('championship_status', 'registration_open', 'Inscrições abertas'),
  ('championship_status', 'registration_closed', 'Inscrições encerradas'),
  ('championship_status', 'finished', 'Realizado'),
  ('championship_status', 'cancelled', 'Cancelado'),
  ('competition_age_division', 'kids', 'Kids'),
  ('competition_age_division', 'infant', 'Infantil'),
  ('competition_age_division', 'juvenile', 'Juvenil'),
  ('competition_age_division', 'adult', 'Adulto'),
  ('competition_age_division', 'master_1', 'Master 1'),
  ('competition_age_division', 'master_2', 'Master 2'),
  ('competition_age_division', 'master_3', 'Master 3'),
  ('competition_age_division', 'master_4', 'Master 4'),
  ('competition_age_division', 'master_5', 'Master 5'),
  ('competition_age_division', 'master_6', 'Master 6'),
  ('competition_age_division', 'master_7', 'Master 7'),
  ('competition_entry_status', 'interested', 'Interessado'),
  ('competition_entry_status', 'registered', 'Inscrito'),
  ('competition_entry_status', 'confirmed', 'Confirmado'),
  ('competition_entry_status', 'withdrew', 'Desistiu'),
  ('competition_placement', 'gold', 'Ouro'),
  ('competition_placement', 'silver', 'Prata'),
  ('competition_placement', 'bronze', 'Bronze'),
  ('competition_placement', 'participated', 'Participou'),
  ('competition_placement', 'disqualified', 'Desclassificado'),
  ('competition_placement', 'no_show', 'Não compareceu');

-- -----------------------------------------------------------------------------
-- 12. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- As funções privadas, por ninguém da API.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  private.is_safe_official_url(text),
  private.championships_guard(),
  private.competition_entries_guard(),
  private.competition_can_manage(uuid, uuid),
  private.championship_from_payload(jsonb),
  private.championship_save(uuid, uuid, jsonb),
  private.championship_rows(uuid, date, timestamptz),
  private.competition_entry_row(uuid, uuid, boolean)
from authenticated;

-- Usada pela policy de championships: o authenticated precisa executar.
grant execute on function private.is_team_member() to authenticated;

grant execute on function
  public.list_championships(uuid, date, text, text, boolean),
  public.get_championship(uuid, uuid),
  public.list_competition_entries(uuid, uuid),
  public.student_competitions(uuid, uuid),
  public.medal_board(uuid, integer),
  public.save_academy_championship(uuid, uuid, jsonb),
  public.archive_academy_championship(uuid, uuid),
  public.platform_save_championship(uuid, jsonb),
  public.platform_archive_championship(uuid),
  public.save_competition_entry(uuid, uuid, jsonb),
  public.delete_competition_entry(uuid, uuid),
  public.record_competition_result(uuid, uuid, text, text),
  public.clear_competition_result(uuid, uuid),
  public.portal_competitions(text, uuid)
to authenticated;
