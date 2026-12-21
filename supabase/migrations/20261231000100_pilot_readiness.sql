-- =============================================================================
-- BeltFlow — Sprint 10a — Pronto para o piloto (frente BANCO)
-- Contrato: docs/sprints/sprint-10/CONTRACT_10A.md, seção 1; plano docs/sprints/SPRINT_10_PLAN.md,
-- seções 3 a 8 (decisões D-S10-2, D-S10-3, D-S10-5 e D-S10-6 em docs/DECISIONS.md).
--
-- O que entra:
--   1. Limite de tentativas genérico no banco (private.action_rate_limits e
--      private.consume_rate_limit): importar, prévia da importação, exportar, mensagem para a
--      BeltFlow e convites (equipe e portal).
--   2. Importar alunos de uma planilha (public.student_imports e public.import_students): prévia sem
--      gravar e gravação numa transação só; duplicados pulados, nunca sobrescritos (D-S10-5); menor
--      sem responsável entra inativo (D-S10-2).
--   3. Exportar os dados da academia (public.data_exports e public.export_academy_data): só o dono,
--      também na academia suspensa (D-S10-3), sem fotos, PDFs, Storage, tokens, auth nem outra
--      academia (D-S10-6).
--   4. Primeiros passos (public.onboarding_dismissals, public.academy_onboarding e
--      public.dismiss_onboarding), marcados só pelo dado real.
--   5. Fale com a BeltFlow (public.support_messages e as quatro funções).
--   6. Os convites (create_invitation e create_portal_invitation) com o limite, corpo em vigor.
--   7. Histórico (06b): importação e exportação no mapa, com a frase "importou N alunos de uma
--      planilha" e "exportou os dados da academia".
--
-- Porta nova: private.require_unguarded_role (o papel sem o guarda da academia suspensa) para as três
-- gravações que valem também na suspensa: exportar os dados (o dado é da academia), dispensar os
-- primeiros passos (preferência pessoal) e mandar mensagem para a BeltFlow (pedir ajuda). O teste de
-- catálogo (supabase/tests/database/40_academy_write_guard.sql) prende a lista dessas funções.
--
-- Não destrutiva: só tabelas e funções novas; create_invitation, create_portal_invitation,
-- private.audit_subject e private.audit_action_text são recriadas com a mesma assinatura e o corpo
-- em vigor, mais o acréscimo descrito em cada uma (os grants ficam).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Limite de tentativas (janela fixa)
-- -----------------------------------------------------------------------------
-- Uma linha por (balde, chave, início da janela). Sem grant nenhum: só as funções do banco gravam.
-- Limpeza: a cada consumo, as janelas velhas do MESMO balde e da MESMA chave são apagadas (pela chave
-- primária, barato). Assim cada chave guarda no máximo a janela corrente: a tabela fica do tamanho
-- de (academias + pessoas) x baldes, sem rotina diária.
create table private.action_rate_limits (
  bucket       text not null,
  key          uuid not null,
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (bucket, key, window_start),
  constraint action_rate_limits_bucket check (bucket in
    ('student_import', 'student_import_preview', 'data_export', 'support_message', 'invitation')),
  constraint action_rate_limits_count check (count >= 0)
);
comment on table private.action_rate_limits is
  'Sprint 10a: contador de tentativas por balde e chave (academia ou pessoa), janela fixa. Sem grant.';
alter table private.action_rate_limits enable row level security;
revoke all on private.action_rate_limits from public, anon, authenticated, service_role;

-- Início da janela fixa que contém agora (o mesmo para quem consulta e para os testes).
create function private.rate_limit_window(p_window interval)
returns timestamptz
language sql stable set search_path = ''
as $$
  select to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window)) * extract(epoch from p_window));
$$;

create function private.consume_rate_limit(p_bucket text, p_key uuid, p_max integer, p_window interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_bucket is null or p_key is null or coalesce(p_max, 0) < 1 or p_window is null or p_window <= interval '0' then
    raise exception 'invalid_rate_limit';
  end if;
  v_window := private.rate_limit_window(p_window);
  -- Janelas velhas desta chave (pela chave primária): a tabela não cresce sem fim.
  delete from private.action_rate_limits r
  where r.bucket = p_bucket and r.key = p_key and r.window_start < v_window;
  insert into private.action_rate_limits as r (bucket, key, window_start, count)
  values (p_bucket, p_key, v_window, 1)
  on conflict (bucket, key, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  -- Passou do máximo: recusa. O raise desfaz o incremento (a tentativa recusada não conta).
  if v_count > p_max then raise exception 'rate_limited'; end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Porta do papel sem o guarda da suspensa, para três gravações nomeadas
-- -----------------------------------------------------------------------------
-- A mesma checagem de private.require_read_role, com outro nome: o teste de catálogo prende QUAIS
-- funções usam esta porta (export_academy_data, dismiss_onboarding e send_support_message).
create function private.require_unguarded_role(p_academy_id uuid, p_roles public.academy_role[])
returns public.academy_role
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  v_role := private.actor_role(p_academy_id);
  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;
  return v_role;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Tabelas novas
-- -----------------------------------------------------------------------------
-- Uma linha por importação gravada (a prévia não grava). Imutável. As contagens batem com os
-- resultados de import_students: created_count = linhas 'create'; inactive_minor_count = linhas
-- 'create_inactive_minor' (menores sem responsável, que também foram criados); skipped_count =
-- 'duplicate'; error_count = 'error'. Total de alunos criados = created_count + inactive_minor_count.
create table public.student_imports (
  id                   uuid primary key default gen_random_uuid(),
  academy_id           uuid not null references public.academies (id) on delete restrict,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  created_count        integer not null,
  inactive_minor_count integer not null,
  skipped_count        integer not null,
  error_count          integer not null,
  notice_version       text not null,
  constraint student_imports_counts check (created_count >= 0 and inactive_minor_count >= 0
                                           and skipped_count >= 0 and error_count >= 0
                                           and created_count + inactive_minor_count + skipped_count + error_count <= 1000),
  constraint student_imports_notice_version check (notice_version ~ '^[a-z0-9][a-z0-9.-]{0,39}$')
);
comment on table public.student_imports is
  'Sprint 10a: importações de planilha gravadas (contagens, sem copiar os dados). Imutável.';
create index student_imports_academy_idx on public.student_imports (academy_id, created_at desc);

-- Uma linha por exportação entregue. Imutável; o dono lê (a última exportação na tela).
create table public.data_exports (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies (id) on delete restrict,
  exported_by uuid references public.profiles (id) on delete set null,
  exported_at timestamptz not null default now()
);
comment on table public.data_exports is
  'Sprint 10a: exportações dos dados da academia (quem e quando). O arquivo não é guardado. Imutável.';
create index data_exports_academy_idx on public.data_exports (academy_id, exported_at desc);

-- "Não mostrar mais" dos primeiros passos: uma linha por pessoa e academia.
create table public.onboarding_dismissals (
  academy_id   uuid not null references public.academies (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (academy_id, user_id)
);
comment on table public.onboarding_dismissals is
  'Sprint 10a: quem escondeu a lista dos primeiros passos (preferência pessoal).';

-- Fale com a BeltFlow. Sem anexo. Leitura só pelas funções (autor e plataforma).
create table public.support_messages (
  id                uuid primary key default gen_random_uuid(),
  academy_id        uuid not null references public.academies (id) on delete restrict,
  author_id         uuid references public.profiles (id) on delete set null,
  kind              text not null,
  body              text not null,
  page_path         text,
  status            text not null default 'new',
  created_at        timestamptz not null default now(),
  status_changed_at timestamptz,
  status_changed_by uuid references public.profiles (id) on delete set null,
  constraint support_messages_kind check (kind in ('suggestion', 'problem', 'question')),
  constraint support_messages_body check (body = btrim(body) and char_length(body) between 1 and 2000),
  constraint support_messages_page_path check (page_path is null
    or (char_length(page_path) between 1 and 200 and page_path ~ '^/[^?#[:space:]]*$')),
  constraint support_messages_status check (status in ('new', 'seen', 'resolved'))
);
comment on table public.support_messages is
  'Sprint 10a: mensagens da equipe da academia para a BeltFlow (sugestão, problema, dúvida).';
create index support_messages_author_idx on public.support_messages (academy_id, author_id, created_at desc);
create index support_messages_status_idx on public.support_messages (status, created_at desc);

-- Imutáveis que aceitam a conta apagada (como na 09a, BD-M1): só a coluna de autor vira nula.
create function private.student_imports_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.created_by is null and old.created_by is not null
     and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
create trigger student_imports_immutable before update on public.student_imports
  for each row execute function private.student_imports_guard();
create trigger student_imports_no_delete before delete on public.student_imports
  for each row execute function private.forbid_change();

create function private.data_exports_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.exported_by is null and old.exported_by is not null
     and (to_jsonb(new) - 'exported_by') = (to_jsonb(old) - 'exported_by') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
create trigger data_exports_immutable before update on public.data_exports
  for each row execute function private.data_exports_guard();
create trigger data_exports_no_delete before delete on public.data_exports
  for each row execute function private.forbid_change();

create trigger student_imports_audit after insert or update or delete on public.student_imports
  for each row execute function private.audit_row();
create trigger data_exports_audit after insert or update or delete on public.data_exports
  for each row execute function private.audit_row();

-- RLS e grants: leitura pela policy; escrita só pelas funções (nenhum INSERT/UPDATE/DELETE direto).
alter table public.student_imports enable row level security;
alter table public.data_exports enable row level security;
alter table public.onboarding_dismissals enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.student_imports, public.data_exports, public.onboarding_dismissals, public.support_messages
  from public, anon, authenticated;
revoke truncate on public.student_imports, public.data_exports, public.onboarding_dismissals, public.support_messages
  from service_role;
grant select on public.student_imports, public.data_exports, public.onboarding_dismissals to authenticated;
-- support_messages: nenhum grant nem policy (leitura só por my_support_messages e
-- platform_support_messages).

create policy student_imports_select on public.student_imports for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));
create policy data_exports_select on public.data_exports for select to authenticated
  using (private.has_academy_role(academy_id, array['owner']::public.academy_role[]));
create policy onboarding_dismissals_select on public.onboarding_dismissals for select to authenticated
  using (user_id = (select auth.uid()) and private.is_academy_member(academy_id));

-- -----------------------------------------------------------------------------
-- 4. Importar alunos
-- -----------------------------------------------------------------------------
-- Data ISO aaaa-mm-dd válida (sem exceção: nada de subtransação por linha); nula se inválida.
create function private.import_date(p_value text)
returns date
language plpgsql immutable set search_path = ''
as $$
declare
  v_y integer;
  v_m integer;
  v_d integer;
begin
  if p_value is null or p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  v_y := substr(p_value, 1, 4)::integer;
  v_m := substr(p_value, 6, 2)::integer;
  v_d := substr(p_value, 9, 2)::integer;
  if v_y < 1900 or v_m < 1 or v_m > 12 or v_d < 1 then return null; end if;
  if v_d > extract(day from (make_date(v_y, v_m, 1) + interval '1 month' - interval '1 day'))::integer then
    return null;
  end if;
  return make_date(v_y, v_m, v_d);
end;
$$;

-- Chave do nome para achar duplicados: sem maiúsculas, sem acentos e sem espaços extras.
create function private.import_name_key(p_name text)
returns text
language sql stable set search_path = ''
as $$
  select regexp_replace(btrim(private.normalize_search(p_name)), '\s+', ' ', 'g');
$$;

-- O e-mail que os CHECKs de students e guardians aceitam (já aparado e em minúsculas).
create function private.import_email_ok(p_email text)
returns boolean
language sql immutable set search_path = ''
as $$
  select char_length(p_email) <= 254 and p_email ~ '^[a-z0-9_''+.-]+@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$';
$$;

create function public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean)
returns table(row_number integer, outcome text, error_key text, student_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_actor uuid := (select auth.uid());
  v_commit boolean := coalesce(p_commit, false);
  v_notice text := btrim(coalesce(p_notice_version, ''));
  v_today date;
  v_seen jsonb;
  v_guardians jsonb := '{}'::jsonb;
  v_row jsonb;
  v_i integer := 0;
  v_name text;
  v_birth date;
  v_email text;
  v_phone_raw text;
  v_phone text;
  v_enrolled_raw text;
  v_enrolled date;
  v_status text;
  v_belt text;
  v_degree_raw text;
  v_minor boolean;
  v_has_guardian boolean;
  v_g_name text;
  v_g_email text;
  v_g_phone_raw text;
  v_g_phone text;
  v_g_rel text;
  v_g_key text;
  v_key text;
  v_err text;
  v_outcome text;
  v_number integer;
  v_id uuid;
  v_gid uuid;
  v_created integer := 0;
  v_inactive integer := 0;
  v_skipped integer := 0;
  v_errors integer := 0;
begin
  -- Dono e admin; a porta já passa pelo guarda (a academia suspensa não importa, nem a prévia).
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_notice !~ '^[a-z0-9][a-z0-9.-]{0,39}$' then raise exception 'data_notice_required'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'import_empty';
  end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'import_too_many_rows'; end if;
  if v_commit then
    perform private.consume_rate_limit('student_import', p_academy_id, 20, interval '1 hour');
  else
    perform private.consume_rate_limit('student_import_preview', p_academy_id, 60, interval '1 hour');
  end if;

  v_today := private.today_in(p_academy_id);
  -- Quem já existe na academia (inclusive arquivado): mesmo nome normalizado e mesma data de nascimento.
  select coalesce(jsonb_object_agg(k.key, true), '{}'::jsonb) into v_seen
  from (select distinct regexp_replace(btrim(s.search_name), '\s+', ' ', 'g') || '|' || s.birth_date::text as key
        from public.students s where s.academy_id = p_academy_id) k;

  if v_commit then
    -- Matrícula pelo contador da academia (como create_student), travado até o fim da transação.
    select c.next_registration into v_number from public.academy_counters c
    where c.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  for v_row in
    select e.value from jsonb_array_elements(p_rows) with ordinality as e(value, n) order by e.n
  loop
    v_i := v_i + 1;
    v_err := null;
    v_id := null;
    v_minor := false;
    v_has_guardian := false;
    if jsonb_typeof(v_row) is distinct from 'object' then v_row := '{}'::jsonb; end if;

    v_name := regexp_replace(btrim(coalesce(v_row ->> 'full_name', '')), '\s+', ' ', 'g');
    v_birth := private.import_date(btrim(v_row ->> 'birth_date'));
    v_email := nullif(lower(btrim(coalesce(v_row ->> 'email', ''))), '');
    v_phone_raw := nullif(btrim(coalesce(v_row ->> 'phone', '')), '');
    v_phone := regexp_replace(coalesce(v_phone_raw, ''), '[^0-9]', '', 'g');
    v_enrolled_raw := nullif(btrim(coalesce(v_row ->> 'enrolled_on', '')), '');
    v_enrolled := private.import_date(v_enrolled_raw);
    v_status := coalesce(nullif(lower(btrim(coalesce(v_row ->> 'status', ''))), ''), 'active');
    v_belt := nullif(lower(btrim(coalesce(v_row ->> 'belt', ''))), '');
    v_degree_raw := nullif(btrim(coalesce(v_row ->> 'degree', '')), '');

    if char_length(v_name) < 2 or char_length(v_name) > 120 then
      v_err := 'import_name_invalid';
    elsif v_birth is null then
      v_err := 'import_birth_date_invalid';
    elsif v_birth > v_today then
      v_err := 'birth_date_in_future';
    elsif v_email is not null and not private.import_email_ok(v_email) then
      v_err := 'import_email_invalid';
    elsif v_phone_raw is not null and v_phone !~ '^[0-9]{10,13}$' then
      v_err := 'import_phone_invalid';
    elsif v_enrolled_raw is not null and (v_enrolled is null or v_enrolled < v_birth) then
      v_err := 'import_enrolled_on_invalid';
    elsif v_status not in ('active', 'experimental') then
      v_err := 'import_status_invalid';
    elsif v_belt is not null and not (v_belt = any (enum_range(null::public.belt_color)::text[])) then
      v_err := 'import_belt_invalid';
    elsif v_degree_raw is not null
          and (v_degree_raw !~ '^[0-9]{1,2}$' or v_degree_raw::integer > 10 or v_belt is null) then
      v_err := 'import_degree_invalid';
    end if;

    if v_err is null then
      v_minor := private.is_minor_on(v_birth, v_today);
      -- Adulto: as colunas do responsável são ignoradas (sem erro).
      if v_minor then
        v_g_name := regexp_replace(btrim(coalesce(v_row ->> 'guardian_full_name', '')), '\s+', ' ', 'g');
        v_g_email := nullif(lower(btrim(coalesce(v_row ->> 'guardian_email', ''))), '');
        v_g_phone_raw := nullif(btrim(coalesce(v_row ->> 'guardian_phone', '')), '');
        v_g_phone := nullif(regexp_replace(coalesce(v_g_phone_raw, ''), '[^0-9]', '', 'g'), '');
        v_g_rel := nullif(lower(btrim(coalesce(v_row ->> 'guardian_relationship', ''))), '');
        v_has_guardian := v_g_name <> '' or v_g_email is not null or v_g_phone_raw is not null or v_g_rel is not null;
        -- Responsável pela metade (sem nome ou sem contato), contato inválido ou parentesco fora da lista.
        if v_has_guardian and (
             char_length(v_g_name) < 2 or char_length(v_g_name) > 120
             or (v_g_email is null and v_g_phone_raw is null)
             or (v_g_email is not null and not private.import_email_ok(v_g_email))
             or (v_g_phone_raw is not null and coalesce(v_g_phone, '') !~ '^[0-9]{10,13}$')
             or (v_g_rel is not null and not (v_g_rel = any (enum_range(null::public.guardian_relationship)::text[])))) then
          v_err := 'import_guardian_invalid';
        end if;
      end if;
    end if;

    if v_err is not null then
      v_outcome := 'error';
      v_errors := v_errors + 1;
    else
      v_key := private.import_name_key(v_name) || '|' || v_birth::text;
      if v_seen ? v_key then
        -- Já existe na academia ou já apareceu antes no próprio arquivo: pulado, nunca sobrescrito.
        v_outcome := 'duplicate';
        v_skipped := v_skipped + 1;
      else
        v_seen := v_seen || jsonb_build_object(v_key, true);
        if v_minor and not v_has_guardian then
          v_outcome := 'create_inactive_minor';
          v_inactive := v_inactive + 1;
          v_status := 'inactive';
        else
          v_outcome := 'create';
          v_created := v_created + 1;
        end if;

        if v_commit then
          insert into public.students (
            academy_id, full_name, birth_date, email, phone, status, registration_number, enrolled_on,
            declared_belt, declared_degree, data_notice_version, data_notice_confirmed_by, created_by
          ) values (
            p_academy_id, v_name, v_birth, v_email, nullif(v_phone, ''), v_status::public.student_status, v_number,
            coalesce(v_enrolled, v_today), v_belt::public.belt_color, v_degree_raw::smallint, v_notice, v_actor, v_actor
          ) returning id into v_id;
          v_number := v_number + 1;

          insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by)
          values (p_academy_id, v_id, null, v_status::public.student_status, 'Importação de planilha', v_actor);

          if v_has_guardian then
            -- O mesmo responsável (nome, e-mail e telefone) de irmãos no mesmo arquivo é criado uma vez só.
            v_g_key := private.import_name_key(v_g_name) || '|' || coalesce(v_g_email, '') || '|' || coalesce(v_g_phone, '');
            v_gid := (v_guardians ->> v_g_key)::uuid;
            if v_gid is null then
              insert into public.guardians (academy_id, full_name, email, phone, created_by)
              values (p_academy_id, v_g_name, v_g_email, v_g_phone, v_actor)
              returning id into v_gid;
              v_guardians := v_guardians || jsonb_build_object(v_g_key, v_gid);
            end if;
            insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
            values (p_academy_id, v_id, v_gid, coalesce(v_g_rel, 'legal_guardian')::public.guardian_relationship, true, v_actor);
          end if;
        end if;
      end if;
    end if;

    row_number := v_i;
    outcome := v_outcome;
    error_key := v_err;
    student_id := v_id;
    return next;
  end loop;

  if v_commit then
    update public.academy_counters c set next_registration = v_number where c.academy_id = p_academy_id;
    insert into public.student_imports (academy_id, created_by, created_count, inactive_minor_count, skipped_count,
                                        error_count, notice_version)
    values (p_academy_id, v_actor, v_created, v_inactive, v_skipped, v_errors, v_notice);
  end if;
  return;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Exportar os dados da academia
-- -----------------------------------------------------------------------------
-- Só o dono, também na academia suspensa (D-S10-3: o dado é dela). Um array de linhas por assunto,
-- com nomes de coluna em inglês e estáveis; datas em ISO; valores em centavos. Nunca: fotos e
-- caminhos de Storage (photo_path), PDFs, tokens (token_hash), dados de auth, contas ligadas
-- (profile_id), quem gravou (colunas *_by), snapshots, public_rate_limits nem outra academia.
create function public.export_academy_data(p_academy_id uuid)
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
      where ld.academy_id = p_academy_id)
  ) into v_result;
  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Primeiros passos
-- -----------------------------------------------------------------------------
-- Cada passo marcado só pelo dado real (sem "marcar como feito"):
--   academy_profile   telefone, cidade e UF preenchidos em academy_settings (o nome já nasce com a
--                     academia; são os campos das Configurações da academia);
--   class_schedule    uma turma não arquivada com pelo menos um horário ativo na grade;
--   first_student     um aluno não arquivado;
--   team_member       outra pessoa ativa na equipe (dois vínculos ativos ou mais);
--   graduation_rules  os critérios de graduação revisados: belt_systems.reviewed_at preenchido, que
--                     save_belt_system grava ao salvar os critérios (o modelo inicial nasce sem);
--   first_attendance  uma presença, falta ou falta justificada gravada numa chamada.
create function public.academy_onboarding(p_academy_id uuid)
returns table(step text, done boolean, dismissed boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_dismissed boolean;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  v_dismissed := exists (select 1 from public.onboarding_dismissals d
                         where d.academy_id = p_academy_id and d.user_id = (select auth.uid()));
  return query
  select s.step, s.done, v_dismissed
  from (values
    (1, 'academy_profile', exists (select 1 from public.academy_settings st where st.academy_id = p_academy_id
                                   and st.phone is not null and st.city is not null and st.state is not null)),
    (2, 'class_schedule', exists (select 1 from public.classes c
                                  join public.class_schedules cs on cs.class_id = c.id and cs.academy_id = p_academy_id
                                  where c.academy_id = p_academy_id and c.archived_at is null and cs.active)),
    (3, 'first_student', exists (select 1 from public.students s
                                 where s.academy_id = p_academy_id and s.archived_at is null)),
    (4, 'team_member', (select count(*) from public.academy_memberships m
                        where m.academy_id = p_academy_id and m.status = 'active') >= 2),
    (5, 'graduation_rules', exists (select 1 from public.belt_systems bs
                                    where bs.academy_id = p_academy_id and bs.reviewed_at is not null)),
    (6, 'first_attendance', exists (select 1 from public.attendance a where a.academy_id = p_academy_id))
  ) as s(position, step, done)
  order by s.position;
end;
$$;

create function public.dismiss_onboarding(p_academy_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- Preferência pessoal: vale também na academia suspensa (porta sem o guarda).
  perform private.require_unguarded_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  insert into public.onboarding_dismissals (academy_id, user_id)
  values (p_academy_id, (select auth.uid()))
  on conflict (academy_id, user_id) do nothing;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Fale com a BeltFlow
-- -----------------------------------------------------------------------------
create function public.send_support_message(p_academy_id uuid, p_kind text, p_body text, p_page_path text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_path text := nullif(btrim(coalesce(p_page_path, '')), '');
  v_id uuid;
begin
  -- Toda a equipe, também na academia suspensa (pedir ajuda é justamente o caso).
  perform private.require_unguarded_role(p_academy_id,
    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if p_kind is null or p_kind not in ('suggestion', 'problem', 'question')
     or char_length(v_body) < 1 or char_length(v_body) > 2000
     or (v_path is not null and (char_length(v_path) > 200 or v_path !~ '^/[^?#[:space:]]*$')) then
    raise exception 'support_message_invalid';
  end if;
  perform private.consume_rate_limit('support_message', (select auth.uid()), 10, interval '1 hour');
  insert into public.support_messages (academy_id, author_id, kind, body, page_path)
  values (p_academy_id, (select auth.uid()), p_kind, v_body, v_path)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.my_support_messages(p_academy_id uuid)
returns table(id uuid, kind text, body text, page_path text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id,
    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  return query
  select m.id, m.kind, m.body, m.page_path, m.status, m.created_at
  from public.support_messages m
  where m.academy_id = p_academy_id and m.author_id = (select auth.uid())
  order by m.created_at desc, m.id;
end;
$$;

create function public.platform_support_messages(p_status text default null)
returns table(id uuid, academy_id uuid, academy_name text, academy_slug text, author_name text, kind text,
              body text, page_path text, status text, created_at timestamptz, status_changed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status is not null and p_status not in ('new', 'seen', 'resolved') then
    raise exception 'support_message_invalid';
  end if;
  return query
  select m.id, m.academy_id, a.name, a.slug, nullif(btrim(p.full_name), ''), m.kind, m.body, m.page_path,
         m.status, m.created_at, m.status_changed_at
  from public.support_messages m
  join public.academies a on a.id = m.academy_id
  left join public.profiles p on p.id = m.author_id
  where p_status is null or m.status = p_status
  order by m.created_at desc, m.id;
end;
$$;

create function public.set_support_message_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status is null or p_status not in ('new', 'seen', 'resolved') then
    raise exception 'support_message_invalid';
  end if;
  update public.support_messages m
  set status = p_status, status_changed_at = now(), status_changed_by = (select auth.uid())
  where m.id = p_id;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Convites com o limite (30 por hora por academia). Corpos em vigor (create_invitation da
--    20261230000200_academy_write_guard.sql; create_portal_invitation da
--    20261226000300_portal_review_fixes.sql), com o consumo logo depois do guarda.
-- -----------------------------------------------------------------------------
create or replace function public.create_invitation(p_academy_id uuid, p_email text, p_role public.academy_role)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor public.academy_role := private.actor_role(p_academy_id);
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_email));
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(p_academy_id);
  -- Sprint 10a: limite de convites por academia.
  perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');
  if exists (
    select 1 from public.academy_memberships m join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'active' and lower(u.email) = v_email
  ) then raise exception 'already_member'; end if;
  if exists (
    select 1 from public.academy_invitations i
    where i.academy_id = p_academy_id and i.email = v_email
      and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
  ) then raise exception 'invitation_pending'; end if;

  -- Convites pendentes vencidos para o mesmo e-mail são revogados para liberar o índice único.
  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = p_academy_id and i.email = v_email
    and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (p_academy_id, v_email, p_role, private.hash_token(v_token), (select auth.uid()));

  return v_token;
end;
$$;

create or replace function public.create_portal_invitation(p_academy_id uuid, p_kind text, p_target_id uuid)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_token text := private.new_invitation_token();
  v_email text;
  v_profile uuid;
  v_student public.students;
  v_id uuid;
  v_expires timestamptz;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  -- Sprint 10a: limite de convites por academia (o mesmo balde dos convites da equipe).
  perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    select * into v_student from public.students s
    where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    if v_student.archived_at is not null or v_student.status = 'cancelled' then
      raise exception 'portal_invitation_student_unavailable';
    end if;
    if private.is_minor_on(v_student.birth_date, private.today_in(p_academy_id)) then
      raise exception 'portal_minor_no_account';
    end if;
    v_email := v_student.email;
    v_profile := v_student.profile_id;
  else
    select g.email, g.profile_id into v_email, v_profile from public.guardians g
    where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  if v_email is null then raise exception 'portal_invitation_no_email'; end if;
  if v_profile is not null then raise exception 'portal_invitation_already_linked'; end if;
  if exists (
    select 1 from public.portal_invitations i
    where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
      and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id))
  ) then raise exception 'portal_invitation_pending'; end if;

  update public.portal_invitations i set revoked_at = now(), revoked_by = (select auth.uid())
  where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now()
    and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id));

  insert into public.portal_invitations (academy_id, kind, student_id, guardian_id, email, token_hash, created_by)
  values (p_academy_id, p_kind,
          case when p_kind = 'student' then p_target_id end,
          case when p_kind = 'guardian' then p_target_id end,
          v_email, private.hash_token(v_token), (select auth.uid()))
  returning id, portal_invitations.expires_at into v_id, v_expires;

  return query select v_id, v_token, v_expires;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Histórico (06b): importação e exportação no mapa, com negação por padrão. A frase da ação
--    (private.audit_action_text, corpo em vigor da 20261226000100_portal.sql) ganha os dois casos.
--    Os alunos, responsáveis e vínculos criados pela importação continuam no Histórico como hoje.
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('student_imports', 'students', 'Importação de planilha', 'uma importação de planilha'),
  ('data_exports', 'settings', 'Exportação dos dados', 'uma exportação dos dados da academia');

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- student_imports
  ('student_imports', 'id', 'Identificador', false, false, 'text', null),
  ('student_imports', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_imports', 'created_by', 'Importada por', false, false, 'text', null),
  ('student_imports', 'created_at', 'Importada em', false, false, 'datetime', null),
  ('student_imports', 'created_count', 'Alunos criados', true, true, 'number', null),
  ('student_imports', 'inactive_minor_count', 'Menores sem responsável (inativos)', true, true, 'number', null),
  ('student_imports', 'skipped_count', 'Já existiam (pulados)', true, true, 'number', null),
  ('student_imports', 'error_count', 'Linhas com erro', true, true, 'number', null),
  ('student_imports', 'notice_version', 'Versão da ciência dos dados', true, false, 'text', null),
  -- data_exports
  ('data_exports', 'id', 'Identificador', false, false, 'text', null),
  ('data_exports', 'academy_id', 'Academia', false, false, 'text', null),
  ('data_exports', 'exported_by', 'Exportada por', false, false, 'text', null),
  ('data_exports', 'exported_at', 'Exportada em', true, true, 'datetime', null);

create or replace function private.audit_action_text(p_entity text, p_action text, p_old jsonb, p_new jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_noun text := (select e.noun from private.audit_entities e where e.entity = p_entity);
  v_became text;  -- coluna que passou de nula a preenchida (cancelou, arquivou...)
  v_status_from text := p_old ->> 'status';
  v_status_to text := p_new ->> 'status';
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
      if v_became like '%ends_on%' then return 'encerrou uma assinatura'; end if;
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
    when 'students' then
      if p_action = 'insert' then return 'cadastrou um aluno'; end if;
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
      if p_action = 'insert' then
        return 'importou ' || ((p_new ->> 'created_count')::integer + (p_new ->> 'inactive_minor_count')::integer)
               || case when (p_new ->> 'created_count')::integer + (p_new ->> 'inactive_minor_count')::integer = 1
                       then ' aluno de uma planilha' else ' alunos de uma planilha' end;
      end if;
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
-- 10. Grants das funções. Sem repetir o "revoke ... on all functions": cada função nova perde o
--     execute de public e anon uma a uma (o public_site do anon fica como está). As recriadas
--     (create_invitation, create_portal_invitation e audit_action_text) mantêm os grants.
-- -----------------------------------------------------------------------------
revoke execute on function
  private.rate_limit_window(interval),
  private.consume_rate_limit(text, uuid, integer, interval),
  private.require_unguarded_role(uuid, public.academy_role[]),
  private.student_imports_guard(),
  private.data_exports_guard(),
  private.import_date(text),
  private.import_name_key(text),
  private.import_email_ok(text)
from public, anon, authenticated;

revoke execute on function
  public.import_students(uuid, jsonb, text, boolean),
  public.export_academy_data(uuid),
  public.academy_onboarding(uuid),
  public.dismiss_onboarding(uuid),
  public.send_support_message(uuid, text, text, text),
  public.my_support_messages(uuid),
  public.platform_support_messages(text),
  public.set_support_message_status(uuid, text)
from public, anon;

grant execute on function
  public.import_students(uuid, jsonb, text, boolean),
  public.export_academy_data(uuid),
  public.academy_onboarding(uuid),
  public.dismiss_onboarding(uuid),
  public.send_support_message(uuid, text, text, text),
  public.my_support_messages(uuid),
  public.platform_support_messages(text),
  public.set_support_message_status(uuid, text)
to authenticated;
