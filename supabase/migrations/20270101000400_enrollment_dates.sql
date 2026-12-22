-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): a data de matrícula em Resultados e na importação
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT.md, Frente C (itens C1 e C2).
--
-- 1. "Novas matrículas" contava pela data do evento de situação. Importar a planilha grava um evento
--    "ativo" por aluno com a hora da importação, então a base antiga inteira virava matrícula nova do
--    mês: no ensaio, 99 alunos que treinam há anos deram "Novas matrículas 99". O mesmo valia para o
--    aluno antigo cadastrado à mão já ativo e para o menor importado sem responsável, que entra inativo
--    e contava no dia em que alguém o ativasse. O mês que abre a comparação do piloto nascia falso.
--    Agora a data depende de como o aluno virou ativo:
--      - criado já ativo: a data de matrícula da ficha (students.enrolled_on). A criança que vem de um
--        interessado também: a conversão a cria experimental, vincula o responsável e a ativa na mesma
--        transação, então os dois eventos têm a mesma hora;
--      - nascido inativo, na primeira ativação (nunca foi ativo nem experimental): também;
--      - experimental que virou ativo, e volta de inativo ou cancelado (rematrícula): o dia da mudança,
--        como antes;
--      - volta de afastamento: não conta, como antes.
--    Cada aluno conta uma vez por mês, na primeira data que valeu nele. Matrícula com data futura só
--    conta quando o dia chega. As outras sete métricas ficam iguais.
--    O número é calculado na hora, nada fica gravado: os meses passados mudam junto, e corrigir a data
--    de matrícula na ficha muda o mês em que o aluno conta.
--    O que decide são as situações e as horas do histórico, nunca o texto do motivo: ele é livre, e sai
--    quando alguém pede a exclusão dos dados.
--    Continua de fora o menor antigo cadastrado à mão: por ali ele só entra como experimental, então conta
--    no dia em que é ativado, como todo experimental.
--
-- 2. import_students aceitava data de matrícula no futuro, embora a mensagem dela (e o cadastro, a
--    edição e a conversão de interessado, que conferem na ação do app) digam que não. Agora recusa
--    com import_enrolled_on_invalid, pelo "hoje" da academia, na prévia e na gravação.
--
-- As duas funções partem do corpo em vigor (20261228000400 e 20261231000200) e só mudam o bloco das
-- novas matrículas e a condição da data.
--
-- Não destrutiva: duas funções trocadas, nenhum dado alterado. Aluno já importado com data futura
-- continua com ela, até alguém corrigir a ficha.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Novas matrículas pela data de matrícula
-- -----------------------------------------------------------------------------
create or replace function private.results_rows(p_academy_id uuid, p_month date, p_today date, p_now timestamptz)
returns table (
  metric text, row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean,
  num_weight numeric, den_weight numeric, related_on date, observing boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.academy_timezone(p_academy_id);
  v_end date := least((p_month + interval '1 month' - interval '1 day')::date, p_today);
  v_start_at timestamptz := (p_month::timestamp at time zone private.academy_timezone(p_academy_id));
  v_end_at timestamptz := least(((v_end + 1)::timestamp at time zone private.academy_timezone(p_academy_id)), p_now);
begin
  -- Frequência (Sprint 03): presenças e faltas nas aulas não canceladas do mês.
  return query
  select 'attendance_rate'::text, 'attendance'::text, a.id, s.full_name || ' — ' || c.name, cs.session_date,
         a.status = 'present', (a.status = 'present')::integer::numeric, 1::numeric, null::date, false
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  join public.classes c on c.id = cs.class_id
  join public.students s on s.id = a.student_id
  where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status <> 'cancelled'
    and cs.session_date between p_month and v_end and a.status in ('present', 'absent');

  -- Inadimplência (Sprint 05): faturas da competência, não canceladas, já vencidas; numerador = o
  -- saldo das abertas e parciais, denominador = o valor de todas (centavos). Data: o vencimento.
  return query
  select 'delinquency_rate'::text, 'invoice'::text, i.id, s.full_name, i.due_on,
         i.status in ('open', 'partial'),
         case when i.status in ('open', 'partial') then (i.amount_cents - i.paid_cents)::numeric else 0::numeric end,
         i.amount_cents::numeric, i.due_on, false
  from public.invoices i
  join public.students s on s.id = i.student_id
  where i.academy_id = p_academy_id and i.competence = p_month and i.status <> 'cancelled' and i.due_on < p_today;

  -- Conversão (D-S7-15): interessados criados no mês (fora da quarentena); numerador = os que viraram
  -- aluno e esse aluno passou a ativo (até hoje).
  return query
  select 'lead_conversion'::text, 'lead'::text, l.id, coalesce(l.full_name, s.full_name, 'Interessado anonimizado'),
         (l.created_at at time zone v_tz)::date, x.converted, x.converted::integer::numeric, 1::numeric, null::date, false
  from public.leads l
  left join public.students s on s.id = l.converted_student_id
  cross join lateral (
    select l.converted_student_id is not null and exists (
      select 1 from public.student_status_events e
      where e.student_id = l.converted_student_id and e.to_status = 'active'
        and (e.changed_at at time zone v_tz)::date <= p_today) as converted
  ) x
  where l.academy_id = p_academy_id and not l.suspected_spam
    and (l.created_at at time zone v_tz)::date between p_month and v_end;

  -- Retenção: ativos (e não arquivados) no início do mês; numerador = os que ainda estão ativos e
  -- não arquivados no fim (ou agora). O arquivado sai na data do arquivamento.
  return query
  select 'retention'::text, 'student'::text, s.id, s.full_name, p_month,
         y.active_end, y.active_end::integer::numeric, 1::numeric, null::date, false
  from public.students s
  cross join lateral (
    select private.student_status_at(s, v_start_at) = 'active'
             and (s.archived_at is null or s.archived_at >= v_start_at) as active_start,
           coalesce(private.student_status_at(s, v_end_at) = 'active', false)
             and (s.archived_at is null or s.archived_at >= v_end_at) as active_end
  ) y
  where s.academy_id = p_academy_id and y.active_start;

  -- Reengajamento: avisos de ausência com a primeira ação no mês; numerador = o aluno treinou de
  -- novo em até 14 dias depois da ação. Com menos de 14 dias, em observação. Observação, não causa.
  return query
  select 'reengagement'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.returned and not o.observing, (z.returned and not o.observing)::integer::numeric,
         (not o.observing)::integer::numeric, null::date, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select exists (
      select 1 from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.student_id = al.student_id and a.status = 'present' and cs.status <> 'cancelled'
        and cs.session_date > (al.details ->> 'last_present_on')::date
        and cs.session_date between f.acted_on and least(f.acted_on + 14, p_today)) as returned
  ) z
  where al.academy_id = p_academy_id and al.kind in ('absence_short', 'absence_long')
    and f.acted_on between p_month and v_end;

  -- Recebido após lembrete: faturas com a primeira ação (lembrete) no mês; numerador = o que foi
  -- pago dessa fatura em até 14 dias depois (centavos, estornos fora; o pago antes do lembrete
  -- não conta). Data: o último pagamento na janela. Com menos de 14 dias, em observação.
  return query
  select 'paid_after_reminder'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.paid > 0 and not o.observing, case when o.observing then 0::numeric else z.paid end,
         (not o.observing)::integer::numeric, z.paid_on, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select coalesce(sum(p.amount_cents), 0)::numeric as paid, max(p.paid_on) as paid_on from public.payments p
    where p.invoice_id = al.subject_id and p.academy_id = p_academy_id and p.reversed_at is null
      and p.paid_on between f.acted_on and least(f.acted_on + 14, p_today)
  ) z
  where al.academy_id = p_academy_id and al.kind = 'invoice_overdue' and f.acted_on between p_month and v_end;

  -- Avaliações realizadas: graduações aprovadas no mês (anuladas e ponto de partida fora);
  -- numerador = dentro dos critérios oficiais e da academia.
  return query
  select 'graduations'::text, 'graduation'::text, g.id, s.full_name, g.graduated_on,
         g.within_official and g.within_academy, (g.within_official and g.within_academy)::integer::numeric, 1::numeric,
         null::date, false
  from public.graduations g
  join public.students s on s.id = g.student_id
  where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
    and g.graduated_on between p_month and v_end;

  -- Novas matrículas (contagem, sem denominador). A data que vale depende de como o aluno virou ativo:
  --   - criado já ativo: a data de matrícula da ficha (enrolled_on), não o dia em que foi lançado. A
  --     criança convertida de um interessado também: nasce experimental e fica ativa no mesmo instante;
  --   - nascido inativo, na primeira ativação (o menor importado sem responsável, que nunca foi ativo
  --     nem experimental): a data de matrícula também;
  --   - experimental que virou ativo, e volta de inativo ou cancelado (rematrícula): o dia da mudança.
  -- A volta de afastamento não conta. Cada aluno conta uma vez por mês, na primeira data que valeu
  -- nele, e a matrícula com data futura espera o dia (v_end nunca passa de hoje).
  return query
  select 'new_enrollments'::text, 'student'::text, d.student_id, d.full_name, min(d.became_on), true, 1::numeric,
         null::numeric, null::date, false
  from (
    select s.id as student_id, s.full_name,
           case when e.from_status is null
                     or (e.from_status = 'experimental'
                         and exists (select 1 from public.student_status_events b
                                     where b.student_id = s.id and b.from_status is null and b.to_status = 'experimental'
                                       and b.changed_at = e.changed_at))
                     or (exists (select 1 from public.student_status_events b
                                 where b.student_id = s.id and b.from_status is null and b.to_status = 'inactive')
                         and not exists (select 1 from public.student_status_events b
                                         where b.student_id = s.id and b.to_status in ('active', 'experimental')
                                           and (b.changed_at, b.id) < (e.changed_at, e.id)))
                then s.enrolled_on
                else (e.changed_at at time zone v_tz)::date end as became_on
    from public.student_status_events e
    join public.students s on s.id = e.student_id
    where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct from 'active'
      and e.from_status is distinct from 'on_leave'
      and (e.changed_at at time zone v_tz)::date <= p_today
  ) d
  where d.became_on between p_month and v_end
  group by d.student_id, d.full_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Importação: data de matrícula no futuro é erro da linha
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
      elsif v_enrolled_raw is not null and (v_enrolled is null or v_enrolled < v_birth or v_enrolled > v_today) then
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

-- -----------------------------------------------------------------------------
-- 3. Grants, só destas funções (create or replace já os mantém; aqui ficam ditos)
-- -----------------------------------------------------------------------------
revoke execute on function private.results_rows(uuid, date, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.import_students(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.import_students(uuid, jsonb, text, boolean) to authenticated;
