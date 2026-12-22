-- =============================================================================
-- BeltFlow — Sprint 10d: turma, plano e datas de faixa a partir da planilha
--
-- A importação trazia o cadastro e mais nada: numa academia de 120 alunos, sobravam 120 matrículas em
-- turma e 120 ligações a plano, feitas de uma em uma. A mesma planilha agora traz também:
--   1. a turma (até 5), o plano, o dia de vencimento e as datas da faixa declarada;
--   2. a situação "Afastado" (on_leave): entra na turma e fica sem plano (D-10d-7). Quem está parado não
--      pode nascer cobrado, e a mensalidade é gerada enquanto houver plano;
--   3. o que falta em quem já está cadastrado (D-10d-2 e D-10d-8): reenviar a planilha completa turma,
--      plano, faixa e datas vazias, e nunca troca o que a ficha já tem.
-- Turma, plano ou mês de início que não valem recusam a chamada inteira, antes de olhar as linhas: a
-- pessoa escolheu isso uma vez só, para a planilha toda. Vencimento e datas erradas são erro da linha.
--
-- Matrícula em turma e ligação a plano passam por public.enroll_student e public.subscribe_student, para
-- as regras de cada uma ficarem num lugar só. Tudo é uma transação: qualquer erro desfaz a planilha toda.
--
-- Ordem das travas na gravação: trava da importação na academia, trava das mensalidades (só quando alguma
-- linha traz plano), contador de matrícula, turmas, planos e fichas já cadastradas (cada grupo em ordem de
-- id). Conferida contra quem trava as mesmas linhas:
--   - subscribe_student pede a trava das mensalidades e depois a ficha (20270101000700). Se a importação só a
--     pedisse ao ligar o primeiro plano, já com as fichas travadas, as duas se cruzariam: por isso ela vem
--     antes de qualquer linha. Sem plano na planilha a importação não liga ninguém, nunca pede essa trava e
--     não tem como fechar o ciclo; então não segura a geração das mensalidades à toa.
--   - subscribe_student trava a ficha e depois o plano, ao contrário daqui. Os dois lados pedem o plano em
--     FOR SHARE, que não espera por outro FOR SHARE: não há ciclo.
--   - set_plan_archived e save_membership_plan travam só o plano; set_class_archived e save_class, só a
--     turma. Ou esperam a importação, ou ela espera, lê a turma ou o plano já arquivado e recusa.
--   - generate_invoices, void_subscription e end_subscription pegam a trava das mensalidades antes de
--     qualquer linha (regra da 20270101000300), como aqui: esperam a planilha com plano, ou ela as espera.
--     Nenhuma delas pede a trava da importação. E a chave estrangeira da mensalidade trava a ficha em FOR
--     KEY SHARE, que não espera por FOR NO KEY UPDATE.
--   - confirm_starting_belts trava várias fichas em ordem de id, como aqui. As outras funções travam uma só.
--   - create_student espera o contador: não nasce uma segunda ficha igual no meio da importação.
--   - enroll_student não trava a ficha: alguém pode matricular o mesmo aluno na mesma turma no meio da
--     gravação. O índice único decide, e a planilha trata esse aluno como quem já está na turma.
--
-- Nascer afastado não mexe em número nenhum: "Novas matrículas" conta quem passa a ativo sem vir de
-- afastado (private.results_rows), e a permanência e o aviso de falta olham quem está ativo. O evento de
-- nascimento continua com from_status nulo e o motivo 'Importação de planilha', também no afastado.
--
-- Não destrutiva: três contagens novas em student_imports (as importações antigas ficam com zero), um
-- índice, duas funções auxiliares e import_students com um parâmetro a mais. A de quatro sai porque a
-- lista de colunas devolvidas mudou; a chamada com os quatro parâmetros de antes continua valendo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. O registro de cada importação ganha completados, turmas e planos
-- -----------------------------------------------------------------------------
alter table public.student_imports
  add column completed_count integer not null default 0,
  add column class_count integer not null default 0,
  add column plan_count integer not null default 0;
alter table public.student_imports drop constraint student_imports_counts;
alter table public.student_imports add constraint student_imports_counts check (
  created_count >= 0 and inactive_minor_count >= 0 and completed_count >= 0 and skipped_count >= 0
  and error_count >= 0 and class_count >= 0 and plan_count >= 0
  -- Cada linha da planilha é uma destas cinco coisas. Turmas e planos contam à parte (um aluno pode ter 5 turmas).
  and created_count + inactive_minor_count + completed_count + skipped_count + error_count <= 1000
);

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('student_imports', 'completed_count', 'Cadastros completados', true, true, 'number', null),
  ('student_imports', 'class_count', 'Matrículas em turma', true, true, 'number', null),
  ('student_imports', 'plan_count', 'Alunos ligados a um plano', true, true, 'number', null);

-- subscribe_student procura as ligações do aluno, inclusive as encerradas, e só havia índice para a aberta:
-- cada linha da planilha lia as ligações de todas as academias.
create index student_subscriptions_student_idx on public.student_subscriptions (student_id);

-- -----------------------------------------------------------------------------
-- 2. Ler os ids que vêm no JSON sem erro cru do Postgres
-- -----------------------------------------------------------------------------
-- Um id no formato uuid, ou nulo (também para o que não é texto).
create function private.import_uuid(p_value jsonb)
returns uuid
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(p_value) = 'string'
               and (p_value #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then (p_value #>> '{}')::uuid end;
$$;

-- As turmas de uma linha, na ordem da planilha: vazio sem turma, NULO quando o formato não vale (não é
-- lista, mais de 5, id repetido ou malformado).
create function private.import_row_classes(p_row jsonb)
returns uuid[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_list jsonb := p_row -> 'class_ids';
  v_ids uuid[];
begin
  if v_list is null or jsonb_typeof(v_list) = 'null' then return '{}'::uuid[]; end if;
  if jsonb_typeof(v_list) <> 'array' then return null; end if;
  if jsonb_array_length(v_list) > 5 then return null; end if;
  select coalesce(array_agg(private.import_uuid(c.value) order by c.n), '{}') into v_ids
  from jsonb_array_elements(v_list) with ordinality as c(value, n);
  -- count(distinct) não conta o nulo: um id malformado ou repetido deixa a conta menor que a lista.
  if (select count(distinct u.id) from unnest(v_ids) as u(id)) <> cardinality(v_ids) then return null; end if;
  return v_ids;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Importar: o corpo em vigor (20270101000400) mais turma, plano, datas e o que falta na ficha
-- -----------------------------------------------------------------------------
-- enable_seqscan desligado, só dentro desta função e do que ela chama: no primeiro dia as tabelas acabaram de
-- encher e as estatísticas ainda dizem que estão vazias. O Postgres então lia students e
-- student_subscriptions inteiras a cada linha (1.000 linhas: 7 mil varreduras, 4,2 milhões de linhas lidas),
-- com os índices ali do lado. Todas as buscas daqui têm índice.
drop function public.import_students(uuid, jsonb, text, boolean);

create function public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean,
                                       p_plans_from date default null)
returns table(row_number integer, outcome text, error_key text, student_id uuid, classes_added integer,
              plan_linked boolean, belt_filled boolean)
language plpgsql security definer set search_path = '' set enable_seqscan = off
as $$
#variable_conflict use_column
declare
  v_actor uuid := (select auth.uid());
  v_commit boolean := coalesce(p_commit, false);
  v_notice text := btrim(coalesce(p_notice_version, ''));
  v_today date;
  v_seen jsonb;
  v_live jsonb;
  v_sheet_ids uuid[];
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
  v_class_ids uuid[];
  v_plan_id uuid;
  v_due_raw text;
  v_belt_since_raw text;
  v_belt_since date;
  v_degree_since_raw text;
  v_degree_since date;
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
  v_now record;
  v_training boolean;
  v_fill_belt boolean;
  v_join uuid[];
  v_join_id uuid;
  v_link uuid;
  v_created integer := 0;
  v_inactive integer := 0;
  v_completed integer := 0;
  v_class_count integer := 0;
  v_plan_count integer := 0;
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
    -- A trava de generate_invoices, que subscribe_student também pede: antes de qualquer linha (ver o cabeçalho).
    if exists (select 1 from jsonb_array_elements(p_rows) as r(value) where jsonb_typeof(r.value -> 'plan_id') <> 'null') then
      perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
    end if;
    -- Matrícula pelo contador da academia (como create_student), travado até o fim da transação.
    select c.next_registration into v_number from public.academy_counters c
    where c.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  -- Turmas da planilha: erro da chamada inteira, antes de qualquer trabalho por linha. O que veio
  -- malformado vira um nulo na lista, que nenhuma turma tem: a conta não fecha.
  select coalesce(array_agg(distinct u.id) filter (where u.id is not null or k.ids is null), '{}') into v_sheet_ids
  from (select private.import_row_classes(r.value) as ids from jsonb_array_elements(p_rows) as r(value) offset 0) k
  left join lateral unnest(k.ids) as u(id) on true;
  if v_commit then
    -- FOR SHARE: arquivar a turma ao mesmo tempo espera esta importação (ou esta já a vê arquivada).
    perform 1 from public.classes c where c.academy_id = p_academy_id and c.id = any (v_sheet_ids)
    order by c.id for share;
  end if;
  if (select count(*) from public.classes c
      where c.academy_id = p_academy_id and c.id = any (v_sheet_ids) and c.archived_at is null)
     <> cardinality(v_sheet_ids) then
    raise exception 'import_class_invalid';
  end if;

  -- Planos: a mesma coisa, e só o dono (D-S5-5). O administrador é recusado antes de o plano ser conferido.
  select coalesce(array_agg(distinct private.import_uuid(r.value -> 'plan_id')), '{}') into v_sheet_ids
  from jsonb_array_elements(p_rows) as r(value)
  where jsonb_typeof(r.value -> 'plan_id') <> 'null';
  if cardinality(v_sheet_ids) > 0 then
    if private.actor_role(p_academy_id) is distinct from 'owner' then raise exception 'import_plan_forbidden'; end if;
    if v_commit then
      perform 1 from public.membership_plans p where p.academy_id = p_academy_id and p.id = any (v_sheet_ids)
      order by p.id for share;
    end if;
    if (select count(*) from public.membership_plans p
        where p.academy_id = p_academy_id and p.id = any (v_sheet_ids) and p.archived_at is null)
       <> cardinality(v_sheet_ids) then
      raise exception 'import_plan_invalid';
    end if;
    -- D-10d-3: ou já neste mês (hoje), ou o dia 1º do mês que vem, no fuso da academia.
    if p_plans_from is null
       or p_plans_from not in (v_today, (date_trunc('month', v_today::timestamp) + interval '1 month')::date) then
      raise exception 'import_plans_from_invalid';
    end if;
  end if;

  if v_commit then
    -- As fichas que a planilha pode completar, travadas de uma vez e em ordem de id (a mesma ordem de
    -- confirm_starting_belts). Só linhas com nome e nascimento legíveis, no tamanho máximo (BD-B3).
    perform 1 from public.students s
    where s.academy_id = p_academy_id and s.archived_at is null
      and private.squish_text(s.search_name) || '|' || s.birth_date::text in (
        select private.import_name_key(private.squish_text(r.value ->> 'full_name')) || '|'
               || private.import_date(private.squish_text(r.value ->> 'birth_date'))::text
        from jsonb_array_elements(p_rows) as r(value)
        where jsonb_typeof(r.value -> 'full_name') = 'string' and char_length(r.value ->> 'full_name') <= 200
          and jsonb_typeof(r.value -> 'birth_date') = 'string' and char_length(r.value ->> 'birth_date') <= 40)
    order by s.id for no key update of s;
  end if;
  -- Quem já existe na academia (inclusive arquivado): mesmo nome normalizado e mesma data de nascimento.
  -- O valor diz de onde veio: 0 = já cadastrado; n > 0 = a linha n do próprio arquivo.
  select coalesce(jsonb_object_agg(k.key, 0), '{}'::jsonb) into v_seen
  from (select distinct private.squish_text(s.search_name) || '|' || s.birth_date::text as key
        from public.students s where s.academy_id = p_academy_id) k;
  -- As fichas não arquivadas de cada chave: só quem tem exatamente uma pode ser completado.
  select coalesce(jsonb_object_agg(k.key, k.ids), '{}'::jsonb) into v_live
  from (select private.squish_text(s.search_name) || '|' || s.birth_date::text as key, jsonb_agg(s.id) as ids
        from public.students s where s.academy_id = p_academy_id and s.archived_at is null
        group by 1) k;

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
    v_join := '{}';
    v_link := null;

    -- BD-B4: a linha tem de ser um objeto; cada campo, texto (o grau também pode ser número) e no
    -- tamanho máximo, conferidos ANTES de qualquer normalização (BD-B3).
    if jsonb_typeof(v_row) is distinct from 'object' then
      v_err := 'import_row_invalid';
    else
      select f.err into v_err
      from (values (1, 'full_name', 'import_name_invalid', 200), (2, 'birth_date', 'import_birth_date_invalid', 40),
                   (3, 'email', 'import_email_invalid', 254), (4, 'phone', 'import_phone_invalid', 40),
                   (5, 'enrolled_on', 'import_enrolled_on_invalid', 40), (6, 'status', 'import_status_invalid', 40),
                   (7, 'belt', 'import_belt_invalid', 40), (8, 'degree', 'import_degree_invalid', 40),
                   (9, 'belt_since', 'import_belt_dates_invalid', 40),
                   (10, 'degree_since', 'import_belt_dates_invalid', 40))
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
      -- Turmas e plano: o formato já foi conferido acima, na planilha inteira.
      v_class_ids := array(select c.value::uuid
                           from jsonb_array_elements_text(nullif(v_row -> 'class_ids', 'null'::jsonb)) as c(value));
      v_plan_id := (v_row ->> 'plan_id')::uuid;
      v_due_raw := nullif(private.squish_text(left(v_row ->> 'due_day', 40)), '');
      v_belt_since_raw := nullif(private.squish_text(v_row ->> 'belt_since'), '');
      v_belt_since := private.import_date(v_belt_since_raw);
      v_degree_since_raw := nullif(private.squish_text(v_row ->> 'degree_since'), '');
      v_degree_since := private.import_date(v_degree_since_raw);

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
      elsif v_enrolled_raw is not null and (v_enrolled is null or v_enrolled < v_birth or v_enrolled > v_today) then
        v_err := 'import_enrolled_on_invalid';
      elsif v_status not in ('active', 'experimental', 'on_leave') then
        v_err := 'import_status_invalid';
      elsif v_belt is not null and not (v_belt = any (enum_range(null::public.belt_color)::text[])) then
        v_err := 'import_belt_invalid';
      elsif v_degree_raw is not null
            and (v_degree_raw !~ '^[0-9]{1,2}$' or v_degree_raw::integer > 10 or v_belt is null) then
        v_err := 'import_degree_invalid';
      elsif v_plan_id is not null
            and (char_length(v_row ->> 'due_day') > 40 or v_due_raw !~ '^(0?[1-9]|[12][0-9]|3[01])$') then
        -- O vencimento só conta na linha com plano (número ou texto); vazio fica com o padrão da academia.
        v_err := 'import_due_day_invalid';
      elsif (v_belt_since_raw is not null
             and (v_belt_since is null or v_belt_since < v_birth or v_belt_since > v_today))
            or (v_degree_since_raw is not null
                and (v_degree_since is null or v_degree_since < v_birth or v_degree_since > v_today))
            or v_degree_since < v_belt_since then
        v_err := 'import_belt_dates_invalid';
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
        if v_note = 'import_duplicate_existing' and coalesce(jsonb_array_length(v_live -> v_key), 0) < 2 then
          -- D-10d-2 e D-10d-8: completa o que falta na ficha, sem nunca trocar o que ela já tem.
          select s.id, s.status, s.declared_belt::text as belt, coalesce(s.declared_degree, 0) as degree,
                 d.belt_since, d.degree_since,
                 exists (select 1 from public.graduations g where g.student_id = s.id) as graduated,
                 exists (select 1 from public.graduations g where g.student_id = s.id and g.voided_at is null) as ranked,
                 exists (select 1 from public.class_enrollments e join public.classes c on c.id = e.class_id
                         where e.student_id = s.id and e.ends_on is null and c.archived_at is null) as in_class,
                 exists (select 1 from public.student_subscriptions u
                         where u.student_id = s.id and u.voided_at is null
                           and coalesce(u.ends_on, 'infinity'::date) >= p_plans_from) as has_plan
            into v_now
          from public.students s left join public.student_declared_belt_dates d on d.student_id = s.id
          where s.academy_id = p_academy_id and s.id = (v_live -> v_key ->> 0)::uuid;
          v_training := coalesce(v_now.status in ('active', 'experimental', 'on_leave'), false);
          if not v_training and (cardinality(v_class_ids) > 0 or v_plan_id is not null) then
            v_note := 'import_duplicate_inactive';
          elsif v_now.id is not null then
            v_fill_belt := v_belt is not null and v_now.belt is null and not v_now.graduated;
            if v_fill_belt then
              -- A faixa entra agora, e o gatilho de students apaga as datas que sobraram de antes.
              v_now.belt := v_belt;
              v_now.degree := coalesce(v_degree_raw::integer, 0);
              v_now.belt_since := null;
              v_now.degree_since := null;
            end if;
            -- Das datas da linha fica só o que falta, e só da mesma faixa (a do grau, também do mesmo grau).
            if v_now.ranked or v_belt is distinct from v_now.belt then
              v_belt_since := null;
              v_degree_since := null;
            end if;
            if v_now.belt_since is not null then v_belt_since := null; end if;
            if v_now.degree_since is not null or coalesce(v_degree_raw::integer, 0) <> v_now.degree then
              v_degree_since := null;
            end if;
            if coalesce(v_degree_since, v_now.degree_since) < coalesce(v_belt_since, v_now.belt_since) then
              -- A data que falta não combina com a que a ficha já tem.
              v_err := 'import_belt_dates_invalid';
            else
              -- Vale a situação da ficha, não a da planilha: quem voltou do afastamento recebe o plano ao
              -- reenviar a mesma planilha (D-10d-7).
              if v_training and not v_now.in_class then v_join := v_class_ids; end if;
              if v_now.status in ('active', 'experimental') and not v_now.has_plan then v_link := v_plan_id; end if;
              if cardinality(v_join) > 0 or v_link is not null or v_fill_belt
                 or v_belt_since is not null or v_degree_since is not null then
                v_outcome := 'completed';
                v_note := null;
                -- Outra linha do mesmo aluno, mais abaixo, é repetição desta.
                v_seen := jsonb_set(v_seen, array[v_key], to_jsonb(v_i));
              end if;
            end if;
          end if;
        end if;

        if v_err is not null then
          v_outcome := 'error';
          v_errors := v_errors + 1;
        elsif v_outcome = 'completed' then
          v_completed := v_completed + 1;
          if v_commit then
            v_id := v_now.id;
            if v_fill_belt then
              update public.students s
              set declared_belt = v_belt::public.belt_color, declared_degree = v_degree_raw::smallint
              where s.id = v_id and s.academy_id = p_academy_id;
            end if;
            if v_belt_since is not null or v_degree_since is not null then
              insert into public.student_declared_belt_dates as d
                (student_id, academy_id, belt_since, degree_since, created_by)
              values (v_id, p_academy_id, v_belt_since, v_degree_since, v_actor)
              on conflict (student_id) do update
                set belt_since = coalesce(d.belt_since, excluded.belt_since),
                    degree_since = coalesce(d.degree_since, excluded.degree_since);
            end if;
          end if;
        else
          v_skipped := v_skipped + 1;
        end if;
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
        -- O menor que entra inativo fica sem turma e sem plano; o afastado, na turma e sem plano (D-10d-7).
        if v_status <> 'inactive' then v_join := v_class_ids; end if;
        if v_status in ('active', 'experimental') then v_link := v_plan_id; end if;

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

          if v_belt_since is not null or v_degree_since is not null then
            insert into public.student_declared_belt_dates (student_id, academy_id, belt_since, degree_since, created_by)
            values (v_id, p_academy_id, v_belt_since, v_degree_since, v_actor);
          end if;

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

    -- Turma e plano, num lugar só para quem entra e para quem é completado: a prévia conta o que a gravação faz.
    if v_commit then
      if v_outcome = 'completed' and cardinality(v_join) > 0 then
        -- A ficha já existia: outra pessoa pode ter acabado de matricular este aluno numa destas turmas. Vale
        -- o mesmo que se a matrícula dela já estivesse lá antes: a linha não soma turma, e o resto segue.
        begin
          foreach v_join_id in array v_join loop
            perform public.enroll_student(v_join_id, v_id);
          end loop;
        exception when raise_exception then
          if sqlerrm <> 'already_enrolled' then raise; end if;
          v_join := '{}';
          if v_link is null and not v_fill_belt and v_belt_since is null and v_degree_since is null then
            -- A turma era só o que faltava: a linha volta a ser a de quem já está cadastrado.
            v_outcome := 'duplicate';
            v_note := 'import_duplicate_existing';
            v_id := null;
            v_seen := jsonb_set(v_seen, array[v_key], to_jsonb(0));
            v_completed := v_completed - 1;
            v_skipped := v_skipped + 1;
          end if;
        end;
      else
        foreach v_join_id in array v_join loop
          perform public.enroll_student(v_join_id, v_id);
        end loop;
      end if;
      if v_link is not null then
        perform public.subscribe_student(v_id, v_link, p_plans_from, 'none'::public.discount_kind, null,
                                         v_due_raw::smallint, null);
      end if;
    end if;
    v_class_count := v_class_count + cardinality(v_join);
    if v_link is not null then v_plan_count := v_plan_count + 1; end if;

    row_number := v_i;
    outcome := v_outcome;
    error_key := coalesce(v_err, v_note);
    student_id := v_id;
    classes_added := cardinality(v_join);
    plan_linked := v_link is not null;
    -- A faixa que entrou numa ficha que não tinha nenhuma (só as datas não contam aqui).
    belt_filled := v_outcome = 'completed' and v_fill_belt;
    return next;
  end loop;

  if v_commit then
    update public.academy_counters c set next_registration = v_number where c.academy_id = p_academy_id;
    insert into public.student_imports (academy_id, created_by, created_count, inactive_minor_count, completed_count,
                                        class_count, plan_count, skipped_count, error_count, notice_version)
    values (p_academy_id, v_actor, v_created, v_inactive, v_completed, v_class_count, v_plan_count,
            v_skipped, v_errors, v_notice);
  end if;
  return;
end;
$$;
comment on function public.import_students(uuid, jsonb, text, boolean, date) is
  'Importa a planilha de alunos (dono e administrador; plano, só o dono). Sem p_commit nada é gravado, e o '
  'retorno diz o que aconteceria. outcome: create, create_inactive_minor, completed, duplicate ou error. '
  'classes_added e plan_linked valem para quem entra e para quem é completado; belt_filled, só para a ficha já '
  'cadastrada que ganhou a faixa. Completed com os três vazios ganhou só as datas da faixa.';

-- -----------------------------------------------------------------------------
-- 4. Grants, só destas funções
-- -----------------------------------------------------------------------------
revoke execute on function private.import_uuid(jsonb) from public, anon, authenticated;
revoke execute on function private.import_row_classes(jsonb) from public, anon, authenticated;
revoke execute on function public.import_students(uuid, jsonb, text, boolean, date) from public, anon;
grant execute on function public.import_students(uuid, jsonb, text, boolean, date) to authenticated;
