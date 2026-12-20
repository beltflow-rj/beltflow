-- =============================================================================
-- BeltFlow — Sprint 08b — correções das revisões (docs/sprints/sprint-08/REVIEWS_08B.md, seções 1 e
-- 2: segurança e banco adversarial). Não destrutiva: nenhuma coluna nem linha apagada; a unicidade
-- da inscrição troca a restrição por dois índices únicos (mais estritos), o CHECK do peso fica mais
-- estrito e entra um índice. As funções mudadas são recriadas inteiras.
--
--   SEG-M1  Evento arquivado: as funções de leitura devolvem official_url nulo (championship_rows,
--           student_competitions, portal_competitions).
--   SEG-B1  private.competition_entry_row confere not_found DEPOIS do "for update" (corrida com a
--           exclusão).
--   SEG-B2  Caracteres: private.championship_text_unsafe recusa os de controle, U+2028/2029, TODA a
--           categoria Unicode Cf (formatação: U+200B, U+FEFF, direção invisível...) e os dígitos de
--           largura total. A MESMA lista do app (CHAMPIONSHIP_UNSAFE_CHAR_RANGES em
--           src/lib/championships/domain.ts; tests/unit/db-mirror.test.ts compara). Peso medido:
--           private.has_measured_weight normaliza com NFKC (largura total vira ASCII, ㎏ vira kg)
--           e recusa kg, quilo, kilo, lb, libra e pound (MEASURED_WEIGHT_UNITS no app). O texto
--           livre das notas continua livre (resíduo registrado em docs/SECURITY.md).
--   SEG-B3  private.is_team_member: só dono, admin e professor (o financeiro não lê o catálogo).
--   SEG-B4  list_competition_candidates: os alunos que quem chama pode inscrever, pela mesma regra
--           do banco (competition_can_manage e BD-B1).
--   SEG-B5  delete_competition_entry recusa evento arquivado (championship_not_found).
--   SEG-B6 e BD-M2b  Com resultado lançado, starts_on não vai para depois de hoje (no fuso de cada
--           academia com resultado), na academia e na plataforma: championship_has_results.
--   BD-M1   Inscrição única normalizada: minúsculas e espaços colapsados na categoria de peso; no
--           absoluto, uma por evento, aluno e divisão de idade (a categoria de peso não conta).
--   BD-M2   Com resultado lançado, o evento não é cancelado (championship_has_results: apague os
--           resultados antes); record_competition_result e save_competition_entry travam o evento
--           (for share); quadro de medalhas e portal ignoram evento cancelado.
--   BD-M3   private.audit_subject: inscrição e resultado → nome do aluno; campeonato → nome dele.
--   BD-B1   Inscrição nova só para aluno experimental, ativo ou afastado.
--   BD-B2   Passar a "desistiu" é sempre permitido (aluno arquivado ou evento cancelado); excluir
--           também (delete_competition_entry não olha o aluno).
--   BD-B3   Resultado só para inscrição "inscrito" ou "confirmado".
--   BD-B7   Índice competition_results (academy_id, entry_id); a contagem de atletas sai do núcleo
--           da lista (private.championship_athletes) e é feita só nas linhas que passaram no filtro.
--
-- Decisão desta rodada: a recusa por resultado lançado usa a chave NOVA championship_has_results
-- (a championship_not_editable diz "é do calendário da BeltFlow", o que confundiria a academia).
-- "revoke execute on all functions in schema public from public, anon" tira o public_site do
-- anônimo: o grant volta logo depois (CLAUDE.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Caracteres e peso medido (SEG-B2): as mesmas regras do app
-- -----------------------------------------------------------------------------
-- Recusado em qualquer texto dos campeonatos: controle (só a quebra de linha passa, e só com
-- p_multiline), U+2028/2029, a categoria Unicode Cf inteira e os dígitos de largura total.
-- Lista na MESMA ordem de CHAMPIONSHIP_UNSAFE_CHAR_RANGES (UNSAFE_CHAR_RANGES + Cf + U+FF10-FF19).
create function private.championship_text_unsafe(p_text text, p_multiline boolean)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_text is not null
     and ((not coalesce(p_multiline, false) and strpos(p_text, E'\n') > 0)
          or p_text ~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u2028-\u2029\u202a-\u202e\u2066-\u2069\u00ad-\u00ad\u0600-\u0605\u061c-\u061c\u06dd-\u06dd\u070f-\u070f\u0890-\u0891\u08e2-\u08e2\u180e-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff-\ufeff\ufff9-\ufffb\U000110bd-\U000110bd\U000110cd-\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0001-\U000e0001\U000e0020-\U000e007f\uff10-\uff19]');
$$;

-- Peso medido no nome da divisão: dígito seguido de uma unidade, depois da normalização NFKC
-- (largura total → ASCII, ㎏ → kg). Espelho: MEASURED_WEIGHT_UNITS e hasMeasuredWeight.
create function private.has_measured_weight(p_text text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_text is not null
     and normalize(p_text, NFKC) ~* '[0-9][[:space:].,]*(kg|quilo|kilo|lb|libra|pound)';
$$;

-- -----------------------------------------------------------------------------
-- 2. Tabelas: peso (SEG-B2), inscrição única normalizada (BD-M1) e o índice dos resultados (BD-B7)
-- -----------------------------------------------------------------------------
alter table public.competition_entries drop constraint competition_entries_weight_division;
alter table public.competition_entries add constraint competition_entries_weight_division
  check (char_length(btrim(weight_division)) between 1 and 40
         and weight_division = btrim(weight_division)
         and not private.has_measured_weight(weight_division)
         and not private.championship_text_unsafe(weight_division, false));

-- Duplicatas pela regra nova (só existiriam num banco com dados anteriores a esta migration; o seed
-- roda depois): a migration para com a lista, sem apagar nada. Resolva à mão (desistiu ou exclusão)
-- e rode de novo.
do $$
declare
  v_dups text;
begin
  select string_agg(x.k, '; ') into v_dups from (
    select e.championship_id || '/' || e.student_id || '/' || e.age_division as k
    from public.competition_entries e
    group by e.championship_id, e.student_id, e.age_division,
             case when e.is_open_class then null else lower(regexp_replace(e.weight_division, '[[:space:]]+', ' ', 'g')) end,
             e.is_open_class
    having count(*) > 1
  ) x;
  if v_dups is not null then
    -- Mensagem de operação (não é chave de erro do app): só quem roda a migration a vê.
    raise exception using message = 'competition_entries com duplicatas pela regra normalizada (evento/aluno/divisão): ' || v_dups;
  end if;
end $$;

alter table public.competition_entries drop constraint competition_entries_unique;
create unique index competition_entries_unique_division on public.competition_entries
  (championship_id, student_id, age_division, lower(regexp_replace(weight_division, '[[:space:]]+', ' ', 'g')))
  where not is_open_class;
create unique index competition_entries_unique_open_class on public.competition_entries
  (championship_id, student_id, age_division)
  where is_open_class;

create index competition_results_academy_entry_idx on public.competition_results (academy_id, entry_id);

-- -----------------------------------------------------------------------------
-- 3. Quem é da equipe para o catálogo (SEG-B3): dono, admin e professor (can.seeChampionships)
-- -----------------------------------------------------------------------------
create or replace function private.is_team_member()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.academy_memberships m
                 where m.user_id = (select auth.uid()) and m.status = 'active'
                   and m.role in ('owner', 'admin', 'instructor'));
$$;

-- -----------------------------------------------------------------------------
-- 4. Auxiliares
-- -----------------------------------------------------------------------------
-- O evento a partir do JSON do formulário: a definição de 20261229000100 com a lista de caracteres
-- dos campeonatos (SEG-B2) no nome, na cidade e nas notas.
create or replace function private.championship_from_payload(p_payload jsonb)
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
     or private.championship_text_unsafe(r.name, false) or private.championship_text_unsafe(r.city, false)
     or private.championship_text_unsafe(r.notes, true) then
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

-- Grava o evento: a definição de 20261229000100 com a guarda dos resultados (BD-M2, SEG-B6 e
-- BD-M2b). Com resultado lançado (de qualquer academia, no catálogo), o evento não é cancelado e o
-- início não muda para depois de hoje no fuso da academia de cada resultado. Quem chama já travou a
-- linha (for update); quem lança resultado trava o evento (for share): as duas coisas não se cruzam.
create or replace function private.championship_save(p_academy_id uuid, p_championship_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.championships := private.championship_from_payload(p_payload);
  v_id uuid := p_championship_id;
  v_old_starts date;
begin
  if v_id is not null then
    select c.starts_on into v_old_starts from public.championships c where c.id = v_id;
    if exists (select 1 from public.competition_results res
               join public.competition_entries e on e.id = res.entry_id and e.academy_id = res.academy_id
               where e.championship_id = v_id
                 and (r.status = 'cancelled'
                      or (r.starts_on <> v_old_starts and r.starts_on > private.today_in(res.academy_id)))) then
      raise exception 'championship_has_results';
    end if;
  end if;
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

-- O núcleo da lista: a definição de 20261229000100 sem a contagem de atletas (BD-B7: ela é feita
-- por private.championship_athletes só nas linhas que passaram no filtro) e com o link oficial nulo
-- no evento arquivado (SEG-M1). O tipo de retorno muda: apagada e criada de novo.
drop function private.championship_rows(uuid, date, timestamptz);
create function private.championship_rows(p_academy_id uuid, p_today date, p_now timestamptz)
returns table (
  id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date,
  ends_on date, registration_deadline date, official_url text, status text, checked_at timestamptz, notes text,
  created_at timestamptz, updated_at timestamptz, archived_at timestamptz, is_academy_event boolean,
  stale boolean, is_past boolean
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.academy_id, c.name, c.organizer, c.organizer_state, c.city, c.state, c.starts_on, c.ends_on,
         c.registration_deadline, case when c.archived_at is null then c.official_url end, c.status, c.checked_at,
         c.notes, c.created_at, c.updated_at, c.archived_at, c.academy_id is not null,
         c.checked_at < p_now - interval '30 days',
         c.ends_on < p_today
  from public.championships c
  where c.academy_id is null or c.academy_id = p_academy_id;
$$;

-- Atletas da academia no evento: alunos distintos que não desistiram (BD-B7, BD-T4).
create function private.championship_athletes(p_academy_id uuid, p_championship_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(distinct e.student_id)::integer from public.competition_entries e
  where e.championship_id = p_championship_id and e.academy_id = p_academy_id and e.status <> 'withdrew';
$$;

-- A inscrição pelo id, DENTRO da academia da URL: a definição de 20261229000100 com o not_found
-- também depois da trava (SEG-B1: a linha pode ter sido apagada entre a leitura e o "for update").
create or replace function private.competition_entry_row(p_academy_id uuid, p_entry_id uuid, p_lock boolean)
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
    if not found then raise exception 'not_found'; end if;
  end if;
  return v_entry;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Leitura
-- -----------------------------------------------------------------------------
-- As definições de 20261229000100 com a contagem de atletas depois do filtro (BD-B7).
create or replace function public.list_championships(p_academy_id uuid, p_from date default null, p_state text default null,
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
         x.archived_at, x.is_academy_event, private.championship_athletes(p_academy_id, x.id), x.stale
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

create or replace function public.get_championship(p_academy_id uuid, p_championship_id uuid)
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
         x.archived_at, x.is_academy_event, private.championship_athletes(p_academy_id, x.id), x.stale
  from private.championship_rows(p_academy_id, private.today_in(p_academy_id), now()) x
  where x.id = p_championship_id;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- O histórico do aluno: a definição de 20261229000100 com o link nulo no evento arquivado (SEG-M1).
create or replace function public.student_competitions(p_academy_id uuid, p_student_id uuid)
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
  select e.id, c.id, c.name, c.organizer, c.city, c.state, c.starts_on, c.ends_on,
         case when c.archived_at is null then c.official_url end, c.status,
         c.academy_id is not null, e.belt, e.age_division, e.weight_division, e.is_open_class, e.status, r.placement,
         r.notes, r.recorded_at, private.competition_can_manage(p_academy_id, e.student_id)
  from public.competition_entries e
  join public.championships c on c.id = e.championship_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = p_academy_id and e.student_id = p_student_id
  order by c.starts_on desc, c.name, e.id;
end;
$$;

-- Quadro de medalhas: a definição de 20261229000100 sem evento cancelado (BD-M2, por garantia: o
-- cancelamento com resultado já é recusado).
create or replace function public.medal_board(p_academy_id uuid, p_year integer)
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
    and c.status <> 'cancelled'
    and c.starts_on >= make_date(p_year, 1, 1) and c.starts_on < make_date(p_year + 1, 1, 1)
  group by c.id, c.name, c.starts_on
  order by c.starts_on, c.name, c.id;
end;
$$;

-- Os alunos que quem chama pode inscrever no evento (SEG-B4): da academia, não arquivados,
-- experimentais, ativos ou afastados (BD-B1) e, para o professor, só os das turmas dele
-- (private.competition_can_manage, a regra de save_competition_entry). Faixa e grau: a graduação
-- atual (student_ranks) ou, sem ela, a declarada. is_minor no fuso da academia. Evento de outra
-- academia ou inexistente: not_found; arquivado ou cancelado: lista vazia (não recebe inscrição).
create function public.list_competition_candidates(p_academy_id uuid, p_championship_id uuid)
returns table (student_id uuid, full_name text, registration_number integer, belt public.belt_color, degree smallint,
               is_minor boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_championship public.championships;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  select * into v_championship from public.championships c
  where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id);
  if not found then raise exception 'not_found'; end if;
  if v_championship.archived_at is not null or v_championship.status = 'cancelled' then return; end if;
  return query
  select s.id, s.full_name, s.registration_number, coalesce(k.belt, s.declared_belt),
         case when k.student_id is not null then k.degree else s.declared_degree end,
         coalesce(private.is_minor_on(s.birth_date, private.today_in(p_academy_id)), false)
  from public.students s
  left join public.student_ranks k on k.student_id = s.id and k.academy_id = s.academy_id
  where s.academy_id = p_academy_id and s.archived_at is null
    and s.status::text = any ('{experimental,active,on_leave}'::text[])
    and private.competition_can_manage(p_academy_id, s.id)
  order by s.full_name, s.registration_number, s.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Atletas e resultados
-- -----------------------------------------------------------------------------
-- A definição de 20261229000100 com: a lista de caracteres e o peso medido dos campeonatos
-- (SEG-B2), espaços colapsados na categoria (BD-M1), o evento travado (for share, BD-M2), a
-- inscrição NOVA só para aluno experimental, ativo ou afastado (BD-B1) e "desistiu" sempre
-- permitido na edição, mesmo com aluno arquivado ou evento cancelado (BD-B2).
create or replace function public.save_competition_entry(p_academy_id uuid, p_entry_id uuid, p_payload jsonb)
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
  v_withdrawing boolean;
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
  v_weight := regexp_replace(nullif(btrim(p_payload ->> 'weight_division'), ''), '[[:space:]]+', ' ', 'g');
  v_open := coalesce((p_payload ->> 'is_open_class')::boolean, false);
  v_status := coalesce(nullif(btrim(p_payload ->> 'status'), ''), 'interested');
  if v_belt is null or v_age is null or v_weight is null or private.championship_text_unsafe(v_weight, false)
     or private.has_measured_weight(v_weight) then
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
  v_withdrawing := p_entry_id is not null and v_status = 'withdrew';

  select * into v_student from public.students s where s.id = v_student_id and s.academy_id = p_academy_id;
  if not found then raise exception 'not_found'; end if;
  if not private.competition_can_manage(p_academy_id, v_student_id) then raise exception 'forbidden'; end if;
  if v_student.archived_at is not null and not v_withdrawing then raise exception 'competition_entry_invalid'; end if;
  if p_entry_id is null and v_student.status::text <> all ('{experimental,active,on_leave}'::text[]) then
    raise exception 'competition_entry_invalid';
  end if;

  select * into v_championship from public.championships c
  where c.id = v_championship_id and (c.academy_id is null or c.academy_id = p_academy_id)
  for share;
  if not found or v_championship.archived_at is not null then raise exception 'championship_not_found'; end if;
  if v_championship.status = 'cancelled' and not v_withdrawing then raise exception 'competition_entry_invalid'; end if;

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

-- Apaga a inscrição, só sem resultado: a definição de 20261229000100 com a recusa do evento
-- arquivado (SEG-B5, a mesma de record_ e clear_competition_result). O aluno arquivado não impede.
create or replace function public.delete_competition_entry(p_academy_id uuid, p_entry_id uuid)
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
  if exists (select 1 from public.competition_results r where r.entry_id = p_entry_id) then
    raise exception 'competition_entry_has_result';
  end if;
  delete from public.competition_entries e where e.id = p_entry_id and e.academy_id = p_academy_id;
end;
$$;

-- Grava (ou troca) o resultado: a definição de 20261229000100 com o evento travado (for share,
-- BD-M2: não se cruza com o cancelamento nem com a mudança do início) e o resultado só para
-- inscrição "inscrito" ou "confirmado" (BD-B3).
create or replace function public.record_competition_result(p_academy_id uuid, p_entry_id uuid, p_placement text,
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
  select * into v_championship from public.championships c where c.id = v_entry.championship_id for share;
  if v_championship.archived_at is not null then raise exception 'championship_not_found'; end if;
  if v_notes is not null and private.championship_text_unsafe(v_notes, true) then raise exception 'competition_result_invalid'; end if;
  if v_entry.status <> all ('{registered,confirmed}'::text[]) or v_championship.status = 'cancelled' then
    raise exception 'competition_result_invalid';
  end if;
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

-- -----------------------------------------------------------------------------
-- 7. Portal: a definição de 20261229000100 sem evento cancelado (BD-M2) e com o link nulo no
-- arquivado (SEG-M1)
-- -----------------------------------------------------------------------------
create or replace function public.portal_competitions(p_slug text, p_student_id uuid)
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
  select c.id, c.name, c.organizer, c.starts_on, c.ends_on, c.city, c.state,
         case when c.archived_at is null then c.official_url end, e.belt, e.age_division,
         e.weight_division, e.is_open_class, r.placement
  from public.competition_entries e
  join public.championships c on c.id = e.championship_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = v_academy and e.student_id = p_student_id
    and c.status <> 'cancelled'
    and (r.id is not null
         or (e.status = 'confirmed' and c.archived_at is null))
  order by c.starts_on desc, c.name, e.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Histórico (BD-M3): "sobre quem" das três tabelas novas. A definição de 20261226000100 com
-- championships (o nome do evento da academia; o do catálogo é gravado sem academia e fica sem
-- assunto), competition_entries (o aluno) e competition_results (o aluno da inscrição).
-- -----------------------------------------------------------------------------
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null or p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_subscriptions', 'invoices', 'graduations', 'competition_entries') then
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

-- -----------------------------------------------------------------------------
-- 9. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- As funções privadas novas (e o núcleo recriado), por ninguém da API.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  private.championship_text_unsafe(text, boolean),
  private.has_measured_weight(text),
  private.championship_rows(uuid, date, timestamptz),
  private.championship_athletes(uuid, uuid)
from authenticated;

grant execute on function public.list_competition_candidates(uuid, uuid) to authenticated;
