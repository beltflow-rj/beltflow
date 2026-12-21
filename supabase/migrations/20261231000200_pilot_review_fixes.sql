-- =============================================================================
-- BeltFlow — Sprint 10a — Correções das revisões (frente FIX-BANCO)
-- Decisões: docs/sprints/sprint-10/REVIEWS_10A.md, "Decisões do coordenador para a rodada de
-- correções", tabela FIX-BANCO. Corrige a migration 20261231000100_pilot_readiness.sql.
--
-- O que muda:
--   BD-M1   Texto da planilha normalizado ANTES de aparar: todo espaço Unicode e caractere de
--           controle vira espaço, os caracteres invisíveis de largura zero somem, junta e só então
--           apara (private.squish_text). Prévia e gravação iguais; nenhum CHECK cru chega ao app.
--           A chave de duplicado (private.import_name_key) e a leitura de quem já existe usam o mesmo.
--   SEG-B1  Trava explícita por academia na gravação (pg_advisory_xact_lock) e o contador da
--   BD-B1   matrícula travado ANTES de ler quem já existe (duas gravações simultâneas não duplicam).
--   BD-B3   Teto do corpo: p_rows acima de 2 MB → import_too_large; campo acima do tamanho vira erro
--           da linha antes de qualquer normalização.
--   BD-B4   Tipos estritos: linha que não é objeto → import_row_invalid; campo que não é texto (o grau
--           pode ser número) → erro do campo; telefone com letra → import_phone_invalid (nada é
--           apagado em silêncio). A versão da ciência segue a regra do cadastro manual (não vazia,
--           até 40, no formato do CHECK de students).
--   SEG-B2  Só "mãe", "pai" e "responsável legal" (o padrão quando o parentesco vem vazio) contam
--   BD-B5   como responsável legal. "Avô/avó" e "Outro" são vinculados sem a marca de legal, e o menor
--           entra inativo (create_inactive_minor, chave import_guardian_not_legal), como na D-S2-4.
--   BD-B6   Responsável que já existe na academia com o mesmo e-mail (sem maiúsculas) é reaproveitado
--           (nunca alterado); a prévia avisa com a chave import_guardian_existing. Sem e-mail, cria um
--           novo (irmãos no mesmo arquivo continuam dividindo um só).
--   UX-M1   Duplicado: error_key = import_duplicate_in_file (repetido no próprio arquivo) ou
--           import_duplicate_existing (já cadastrado na academia).
--   BD-B7   Mensagem: page_path começa com "/" seguido de algo que não seja "/" nem "\" (nada de
--           caminho protocol-relative); o corpo precisa de algum caractere visível.
--   UX-M7   platform_support_messages devolve também o e-mail de acesso de quem mandou
--           (author_email, última coluna), lido de auth.users só pela plataforma.
--   BD-B2   Aceito para o piloto. O banco não muda; o tempo esgotado (57014) vira export_too_large no
--           app. O script supabase/tests/perf/data_export.mjs mede a fronteira.
--   SEG-B4  Aceito (janela fixa; tentativa que falha no fim não conta). Documentado e preso em teste.
--
-- Não destrutiva: create or replace com as mesmas assinaturas; platform_support_messages é recriada
-- (drop + create) porque ganha uma coluna de saída no fim, com o mesmo argumento e o mesmo grant; o
-- CHECK de support_messages.page_path é trocado pelo mais estrito (os dados atuais passam); um
-- índice novo em guardians (academy_id, email).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Texto normalizado (BD-M1)
-- -----------------------------------------------------------------------------
-- Tira os invisíveis de largura zero (U+200B a U+200D, U+2060, U+FEFF), troca todo espaço Unicode e
-- caractere de controle por um espaço, junta as sequências e só então apara. Nunca devolve nulo.
create function private.squish_text(p_text text)
returns text
language sql immutable set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(coalesce(p_text, ''), '[\u200b-\u200d\u2060\ufeff]', '', 'g'),
    '[\s\u0001-\u001f\u007f-\u009f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+', ' ', 'g'), ' ');
$$;

-- Chave do nome para achar duplicados: sem maiúsculas, sem acentos, com o texto normalizado.
create or replace function private.import_name_key(p_name text)
returns text
language sql stable set search_path = ''
as $$
  select private.squish_text(private.normalize_search(p_name));
$$;

-- O responsável existente é procurado por e-mail na academia (BD-B6).
create index if not exists guardians_academy_email_idx on public.guardians (academy_id, email) where email is not null;

-- -----------------------------------------------------------------------------
-- 2. Importar alunos (corpo novo, mesma assinatura)
-- -----------------------------------------------------------------------------
create or replace function public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean)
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
  v_g_legal boolean;
  v_g_key text;
  v_g_found jsonb;
  v_g_existing boolean;
  v_key text;
  v_err text;
  v_note text;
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
  -- A ciência dos dados segue o cadastro manual: não vazia, até 40, no formato do CHECK de students.
  if v_notice !~ '^[a-z0-9][a-z0-9.-]{0,39}$' then raise exception 'data_notice_required'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'import_empty';
  end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'import_too_many_rows'; end if;
  -- BD-B3: teto do corpo (2 MB), antes de qualquer trabalho por linha.
  if octet_length(p_rows::text) > 2097152 then raise exception 'import_too_large'; end if;
  if v_commit then
    perform private.consume_rate_limit('student_import', p_academy_id, 20, interval '1 hour');
  else
    perform private.consume_rate_limit('student_import_preview', p_academy_id, 60, interval '1 hour');
  end if;

  v_today := private.today_in(p_academy_id);
  if v_commit then
    -- SEG-B1/BD-B1: uma gravação por academia de cada vez. A trava e o contador vêm ANTES de ler quem
    -- já existe: a segunda gravação espera a primeira terminar e enxerga os alunos que ela criou.
    perform pg_advisory_xact_lock(hashtext('beltflow.import_students'), hashtext(p_academy_id::text));
    -- Matrícula pelo contador da academia (como create_student), travado até o fim da transação.
    select c.next_registration into v_number from public.academy_counters c
    where c.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;
  -- Quem já existe na academia (inclusive arquivado): mesmo nome normalizado e mesma data de nascimento.
  -- O valor diz de onde veio: 0 = já cadastrado; n > 0 = a linha n do próprio arquivo.
  select coalesce(jsonb_object_agg(k.key, 0), '{}'::jsonb) into v_seen
  from (select distinct private.squish_text(s.search_name) || '|' || s.birth_date::text as key
        from public.students s where s.academy_id = p_academy_id) k;

  for v_row in
    select e.value from jsonb_array_elements(p_rows) with ordinality as e(value, n) order by e.n
  loop
    v_i := v_i + 1;
    v_err := null;
    v_note := null;
    v_id := null;
    v_minor := false;
    v_has_guardian := false;
    v_g_name := '';
    v_g_email := null;
    v_g_phone_raw := null;
    v_g_phone := null;
    v_g_rel := null;
    v_g_legal := false;
    v_g_found := null;

    -- BD-B4: a linha tem de ser um objeto; cada campo, texto (o grau também pode ser número) e no
    -- tamanho máximo, conferidos ANTES de qualquer normalização (BD-B3).
    if jsonb_typeof(v_row) is distinct from 'object' then
      v_err := 'import_row_invalid';
    else
      select f.err into v_err
      from (values (1, 'full_name', 'import_name_invalid', 200), (2, 'birth_date', 'import_birth_date_invalid', 40),
                   (3, 'email', 'import_email_invalid', 254), (4, 'phone', 'import_phone_invalid', 40),
                   (5, 'enrolled_on', 'import_enrolled_on_invalid', 40), (6, 'status', 'import_status_invalid', 40),
                   (7, 'belt', 'import_belt_invalid', 40), (8, 'degree', 'import_degree_invalid', 40))
           as f(pos, k, err, max_len)
      where (jsonb_typeof(v_row -> f.k) not in ('string', 'null')
             and not (f.k = 'degree' and jsonb_typeof(v_row -> f.k) = 'number'))
         or char_length(v_row ->> f.k) > f.max_len
      order by f.pos limit 1;
    end if;

    if v_err is null then
      v_name := private.squish_text(v_row ->> 'full_name');
      v_birth := private.import_date(private.squish_text(v_row ->> 'birth_date'));
      v_email := nullif(lower(private.squish_text(v_row ->> 'email')), '');
      v_phone_raw := nullif(private.squish_text(v_row ->> 'phone'), '');
      v_phone := regexp_replace(coalesce(v_phone_raw, ''), '[^0-9]', '', 'g');
      v_enrolled_raw := nullif(private.squish_text(v_row ->> 'enrolled_on'), '');
      v_enrolled := private.import_date(v_enrolled_raw);
      v_status := coalesce(nullif(lower(private.squish_text(v_row ->> 'status')), ''), 'active');
      v_belt := nullif(lower(private.squish_text(v_row ->> 'belt')), '');
      v_degree_raw := nullif(private.squish_text(v_row ->> 'degree'), '');

      if char_length(v_name) < 2 or char_length(v_name) > 120 then
        v_err := 'import_name_invalid';
      elsif v_birth is null then
        v_err := 'import_birth_date_invalid';
      elsif v_birth > v_today then
        v_err := 'birth_date_in_future';
      elsif v_email is not null and not private.import_email_ok(v_email) then
        v_err := 'import_email_invalid';
      elsif v_phone_raw is not null and (v_phone_raw ~ '[^0-9 ()+./-]' or v_phone !~ '^[0-9]{10,13}$') then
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
    end if;

    if v_err is null then
      v_minor := private.is_minor_on(v_birth, v_today);
      -- Adulto: as colunas do responsável são ignoradas (sem erro).
      if v_minor then
        if exists (select 1 from (values ('guardian_full_name', 200), ('guardian_email', 254), ('guardian_phone', 40),
                                         ('guardian_relationship', 40)) as f(k, max_len)
                   where jsonb_typeof(v_row -> f.k) not in ('string', 'null') or char_length(v_row ->> f.k) > f.max_len) then
          v_err := 'import_guardian_invalid';
        else
          v_g_name := private.squish_text(v_row ->> 'guardian_full_name');
          v_g_email := nullif(lower(private.squish_text(v_row ->> 'guardian_email')), '');
          v_g_phone_raw := nullif(private.squish_text(v_row ->> 'guardian_phone'), '');
          v_g_phone := nullif(regexp_replace(coalesce(v_g_phone_raw, ''), '[^0-9]', '', 'g'), '');
          v_g_rel := nullif(lower(private.squish_text(v_row ->> 'guardian_relationship')), '');
          v_has_guardian := v_g_name <> '' or v_g_email is not null or v_g_phone_raw is not null or v_g_rel is not null;
          -- Responsável pela metade (sem nome ou sem contato), contato inválido ou parentesco fora da lista.
          if v_has_guardian and (
               char_length(v_g_name) < 2 or char_length(v_g_name) > 120
               or (v_g_email is null and v_g_phone_raw is null)
               or (v_g_email is not null and not private.import_email_ok(v_g_email))
               or (v_g_phone_raw is not null
                   and (v_g_phone_raw ~ '[^0-9 ()+./-]' or coalesce(v_g_phone, '') !~ '^[0-9]{10,13}$'))
               or (v_g_rel is not null and not (v_g_rel = any (enum_range(null::public.guardian_relationship)::text[])))) then
            v_err := 'import_guardian_invalid';
          end if;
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
        v_note := case when (v_seen ->> v_key)::integer = 0 then 'import_duplicate_existing'
                       else 'import_duplicate_in_file' end;
        v_skipped := v_skipped + 1;
      else
        v_seen := v_seen || jsonb_build_object(v_key, v_i);
        -- SEG-B2/BD-B5: só mãe, pai e responsável legal (o padrão) contam como responsável legal.
        v_g_rel := coalesce(v_g_rel, 'legal_guardian');
        v_g_legal := v_has_guardian and v_g_rel in ('mother', 'father', 'legal_guardian');
        if v_minor and not v_g_legal then
          v_outcome := 'create_inactive_minor';
          v_inactive := v_inactive + 1;
          v_status := 'inactive';
          if v_has_guardian then v_note := 'import_guardian_not_legal'; end if;
        else
          v_outcome := 'create';
          v_created := v_created + 1;
        end if;

        if v_has_guardian then
          -- BD-B6: com e-mail, o e-mail é a identidade (o responsável que já existe na academia é
          -- reaproveitado, nunca alterado); sem e-mail, irmãos no mesmo arquivo dividem um só.
          v_g_key := case when v_g_email is not null then 'e|' || v_g_email
                          else 'n|' || private.import_name_key(v_g_name) || '|' || coalesce(v_g_phone, '') end;
          v_g_found := v_guardians -> v_g_key;
          if v_g_found is null and v_g_email is not null then
            select jsonb_build_object('id', g.id, 'existing', true) into v_g_found
            from public.guardians g
            where g.academy_id = p_academy_id and g.email = v_g_email
            order by g.created_at, g.id limit 1;
            if v_g_found is not null then v_guardians := v_guardians || jsonb_build_object(v_g_key, v_g_found); end if;
          end if;
          v_g_existing := coalesce((v_g_found ->> 'existing')::boolean, false);
          if v_g_existing and v_note is null then v_note := 'import_guardian_existing'; end if;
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
            v_gid := (v_g_found ->> 'id')::uuid;
            if v_gid is null then
              insert into public.guardians (academy_id, full_name, email, phone, created_by)
              values (p_academy_id, v_g_name, v_g_email, v_g_phone, v_actor)
              returning id into v_gid;
              v_guardians := v_guardians || jsonb_build_object(v_g_key, jsonb_build_object('id', v_gid, 'existing', false));
            end if;
            insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
            values (p_academy_id, v_id, v_gid, v_g_rel::public.guardian_relationship, v_g_legal, v_actor);
          end if;
        elsif v_has_guardian and v_g_found is null then
          -- Na prévia, o responsável novo fica marcado para os irmãos seguintes (sem gravar).
          v_guardians := v_guardians || jsonb_build_object(v_g_key, jsonb_build_object('id', null, 'existing', false));
        end if;
      end if;
    end if;

    row_number := v_i;
    outcome := v_outcome;
    error_key := coalesce(v_err, v_note);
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

-- O Histórico diz que os pulados são os repetidos (já cadastrados ou repetidos na planilha).
update private.audit_field_map set label = 'Pulados (já cadastrados ou repetidos)'
where entity = 'student_imports' and column_name = 'skipped_count';

-- -----------------------------------------------------------------------------
-- 3. Fale com a BeltFlow (BD-B7 e UX-M7)
-- -----------------------------------------------------------------------------
alter table public.support_messages drop constraint support_messages_page_path;
alter table public.support_messages add constraint support_messages_page_path check (page_path is null
  or (char_length(page_path) between 1 and 200 and page_path ~ '^/([^/\\?#[:space:]][^\\?#[:space:]]*)?$'));

create or replace function public.send_support_message(p_academy_id uuid, p_kind text, p_body text, p_page_path text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_path text := nullif(btrim(coalesce(p_page_path, '')), '');
  v_id uuid;
begin
  -- Toda a equipe, também na academia suspensa (pedir ajuda é justamente o caso).
  perform private.require_unguarded_role(p_academy_id,
    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  -- BD-B7: o corpo precisa de algum caractere visível; a página começa com "/" seguido de algo que
  -- não seja "/" nem "\" (nada de caminho protocol-relative).
  if p_kind is null or p_kind not in ('suggestion', 'problem', 'question')
     or char_length(v_body) < 1 or char_length(v_body) > 2000 or private.squish_text(v_body) = ''
     or (v_path is not null and (char_length(v_path) > 200 or v_path !~ '^/([^/\\?#[:space:]][^\\?#[:space:]]*)?$')) then
    raise exception 'support_message_invalid';
  end if;
  perform private.consume_rate_limit('support_message', (select auth.uid()), 10, interval '1 hour');
  insert into public.support_messages (academy_id, author_id, kind, body, page_path)
  values (p_academy_id, (select auth.uid()), p_kind, v_body, v_path)
  returning id into v_id;
  return v_id;
end;
$$;

-- UX-M7: a lista da plataforma ganha o e-mail de acesso de quem mandou (última coluna), para a equipe
-- BeltFlow responder fora do app. Lido de auth.users só aqui (require_platform_admin); nada disso nas
-- funções das academias. Recriada porque o tipo de saída muda; o argumento e o grant são os mesmos.
drop function public.platform_support_messages(text);
create function public.platform_support_messages(p_status text default null)
returns table(id uuid, academy_id uuid, academy_name text, academy_slug text, author_name text, kind text,
              body text, page_path text, status text, created_at timestamptz, status_changed_at timestamptz,
              author_email text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status is not null and p_status not in ('new', 'seen', 'resolved') then
    raise exception 'support_message_invalid';
  end if;
  return query
  select m.id, m.academy_id, a.name, a.slug, nullif(btrim(p.full_name), ''), m.kind, m.body, m.page_path,
         m.status, m.created_at, m.status_changed_at, u.email::text
  from public.support_messages m
  join public.academies a on a.id = m.academy_id
  left join public.profiles p on p.id = m.author_id
  left join auth.users u on u.id = m.author_id
  where p_status is null or m.status = p_status
  order by m.created_at desc, m.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Grants. Sem o "revoke ... on all functions" (o public_site do anon fica como está).
-- -----------------------------------------------------------------------------
revoke execute on function private.squish_text(text) from public, anon, authenticated;
revoke execute on function public.platform_support_messages(text) from public, anon;
grant execute on function public.platform_support_messages(text) to authenticated;
