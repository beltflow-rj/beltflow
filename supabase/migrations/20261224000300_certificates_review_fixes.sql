-- =============================================================================
-- BeltFlow — Sprint 06a — Correções da revisão do banco dos certificados (19/12/2026)
-- Não destrutiva: recria funções (as definições em vigor de 20261224000100 e 20261224000200,
-- com as correções abaixo) e acrescenta dois triggers. Nenhum dado muda.
--
-- 1. (M1) Lote do dia: issue_certificates_for_date percorre só as graduações que travou. Antes o
--    laço relia a data sem trava: uma graduação aprovada depois da trava entrava sem estar presa,
--    e uma anulação ao mesmo tempo deixava certificado ativo numa graduação anulada (ou uma emissão
--    avulsa da mesma graduação derrubava o lote inteiro no índice único).
-- 2. (M2) Marca de grau desligada: certificate_candidates devolve também as graduações que têm
--    certificado (ativo ou cancelado) mesmo que deixaram de ser certificáveis, e a coluna nova
--    certifiable diz se dá para emitir de novo. A marca vale na hora da emissão (DECISIONS).
-- 3. Reenvio com o request_id de um certificado já cancelado: certificate_already_revoked (antes
--    devolvia o id do cancelado como se tivesse emitido).
-- 4. Número repetido (unique (academy_id, number)) vira a chave própria certificate_number_conflict,
--    separada pelo nome da constraint; o resto continua certificate_already_issued.
-- 5. save_certificate_settings trava a linha da academia antes de calcular a versão.
-- 6. TRUNCATE recusado em certificates e certificate_settings (o TRUNCATE não passa pelos
--    triggers de linha nem pela auditoria).
-- 7. Professor que também é aluno (DECISIONS): ninguém emite nem cancela o próprio certificado
--    (cannot_graduate_self), com a mesma regra de approve_graduation — o aluno da graduação ligado
--    ao perfil de quem chama, inclusive o dono. O lote pula o próprio.
-- 8. certificate_candidates com o aluno usa uma consulta própria (graduations_student_idx).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 4. Núcleo da emissão: a definição de 20261224000100, igual, com o número repetido separado.
-- -----------------------------------------------------------------------------
create or replace function private.issue_certificate_row(p_graduation public.graduations, p_request_id uuid, p_render_version integer)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_set public.certificate_settings;
  v_today date := private.today_in(p_graduation.academy_id);
  v_year integer := extract(year from private.today_in(p_graduation.academy_id))::integer;
  v_last integer;
  v_number text;
  v_student_name text;
  v_belt public.belt_color;
  v_track public.belt_track;
  v_academy_name text;
  v_city text;
  v_id uuid;
  v_constraint text;
begin
  select * into v_set from public.certificate_settings s
    where s.academy_id = p_graduation.academy_id order by s.version desc limit 1;
  if not found then raise exception 'not_found'; end if;
  select s.full_name into v_student_name from public.students s where s.id = p_graduation.student_id;
  select l.belt, bs.track into v_belt, v_track from public.belt_levels l
    join public.belt_systems bs on bs.id = l.system_id where l.id = p_graduation.level_id;
  select a.name into v_academy_name from public.academies a where a.id = p_graduation.academy_id;
  select st.city into v_city from public.academy_settings st where st.academy_id = p_graduation.academy_id;

  -- Número AAAA-NNNN: duas emissões ao mesmo tempo entram em fila na linha do contador.
  insert into public.certificate_counters (academy_id, year) values (p_graduation.academy_id, v_year)
    on conflict (academy_id, year) do nothing;
  select c.last_number into v_last from public.certificate_counters c
    where c.academy_id = p_graduation.academy_id and c.year = v_year for no key update;
  v_last := v_last + 1;
  update public.certificate_counters set last_number = v_last
    where academy_id = p_graduation.academy_id and year = v_year;
  v_number := v_year::text || '-' || lpad(v_last::text, greatest(4, char_length(v_last::text)), '0');

  begin
    insert into public.certificates (
      academy_id, graduation_id, settings_version, render_version, number, snapshot, issued_by, request_id
    ) values (
      p_graduation.academy_id, p_graduation.id, v_set.version, p_render_version, v_number,
      jsonb_build_object(
        'student_name', v_student_name,
        'belt_color', v_belt,
        'degree', p_graduation.degree,
        'is_kids_belt', v_track = 'kids',
        'graduated_on', to_char(p_graduation.graduated_on, 'YYYY-MM-DD'),
        'academy_name', v_academy_name,
        'academy_city', v_city,
        'approver_name', p_graduation.approver_name,
        'approver_belt', p_graduation.approver_belt,
        'approver_degree', p_graduation.approver_degree,
        'template_key', v_set.template_key,
        'accent_color', v_set.accent_color,
        'title', v_set.title,
        'body', v_set.body,
        'lineage_line', v_set.lineage_line,
        'extra_signatures', v_set.extra_signatures,
        'logo_path', v_set.logo_path,
        'number', v_number,
        'issued_on', to_char(v_today, 'YYYY-MM-DD')),
      (select auth.uid()), p_request_id
    ) returning id into v_id;
  exception when unique_violation then
    -- O contador anda junto com os números; um número repetido é dado fora do lugar (contador
    -- mexido à mão), não uma segunda emissão: chave própria, para não confundir quem lê.
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'certificates_academy_id_number_key' then raise exception 'certificate_number_conflict'; end if;
    raise exception 'certificate_already_issued';
  end;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3 e 7. Emissão avulsa: a definição de 20261224000100 com o reenvio do cancelado e a autoemissão.
-- -----------------------------------------------------------------------------
create or replace function public.issue_certificate(p_graduation_id uuid, p_request_id uuid, p_render_version integer)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_g public.graduations;
  v_role public.academy_role;
  v_c public.certificates;
begin
  select * into v_g from public.graduations g where g.id = p_graduation_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_g.academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(v_g.academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  if p_request_id is null or p_render_version is null or p_render_version < 1 then
    raise exception 'invalid_certificate_input';
  end if;
  -- Ninguém emite o próprio certificado, nem o dono (a regra de approve_graduation).
  if exists (select 1 from public.students s where s.id = v_g.student_id and s.profile_id = (select auth.uid())) then
    raise exception 'cannot_graduate_self';
  end if;
  -- Trava a graduação: emissões dela e a anulação entram em fila.
  select * into v_g from public.graduations g where g.id = p_graduation_id for no key update;

  -- Reenvio do mesmo formulário: devolve o certificado já gravado, se ainda vale.
  select * into v_c from public.certificates c where c.academy_id = v_g.academy_id and c.request_id = p_request_id;
  if found then
    if v_c.graduation_id <> v_g.id then raise exception 'invalid_certificate_input'; end if;
    if v_c.revoked_at is not null then raise exception 'certificate_already_revoked'; end if;
    return v_c.id;
  end if;

  if not private.graduation_certifiable(v_g.id) then raise exception 'certificate_not_eligible'; end if;
  if exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null) then
    raise exception 'certificate_already_issued';
  end if;
  return private.issue_certificate_row(v_g, p_request_id, p_render_version);
end;
$$;

-- -----------------------------------------------------------------------------
-- 1 e 7. Lote do dia: percorre só as graduações travadas, e pula a de quem chama.
-- -----------------------------------------------------------------------------
-- Trava as graduações da data, em ordem de id, e guarda os ids travados: o laço percorre só
-- elas (uma graduação aprovada depois da trava fica para o próximo lote). Presas, nenhuma é
-- anulada nem recebe emissão avulsa no meio; a anulação que veio antes já foi vista pela trava
-- (a linha é relida e sai do lote), e a emissão avulsa que veio antes é vista no "exists" do laço.
-- A mesma ordem de travas da emissão avulsa (graduação, depois contador): sem deadlock. Números
-- em ordem alfabética dos alunos, para a pilha impressa.
create or replace function public.issue_certificates_for_date(p_academy_id uuid, p_date date, p_render_version integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_g public.graduations;
  v_locked uuid[];
  v_count integer := 0;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  if p_date is null or not isfinite(p_date) or p_render_version is null or p_render_version < 1 then
    raise exception 'invalid_certificate_input';
  end if;

  select coalesce(array_agg(x.id), '{}'::uuid[]) into v_locked from (
    select g.id from public.graduations g
    where g.academy_id = p_academy_id and g.graduated_on = p_date and g.voided_at is null
    order by g.id for no key update
  ) x;

  for v_g in
    select g.* from public.graduations g
    join public.students s on s.id = g.student_id
    where g.id = any (v_locked) and g.voided_at is null
    order by s.full_name, g.id
  loop
    continue when not private.graduation_certifiable(v_g.id);
    continue when exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null);
    -- Ninguém emite o próprio certificado: o lote pula o de quem chama (o dono emite depois).
    continue when exists (select 1 from public.students s where s.id = v_g.student_id and s.profile_id = (select auth.uid()));
    perform private.issue_certificate_row(v_g, gen_random_uuid(), p_render_version);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Cancelamento: a definição de 20261224000100 com a recusa do próprio certificado.
-- -----------------------------------------------------------------------------
create or replace function public.revoke_certificate(p_certificate_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_c public.certificates;
  v_role public.academy_role;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_c from public.certificates c where c.id = p_certificate_id;
  if not found then raise exception 'certificate_not_found'; end if;
  v_role := private.require_role(v_c.academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(v_c.academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  -- Ninguém cancela o próprio certificado, nem o dono (a regra de approve_graduation e de
  -- void_graduation). A cascata da anulação não passa por aqui.
  if exists (select 1 from public.graduations g join public.students s on s.id = g.student_id
             where g.id = v_c.graduation_id and s.profile_id = (select auth.uid())) then
    raise exception 'cannot_graduate_self';
  end if;
  select * into v_c from public.certificates c where c.id = p_certificate_id for no key update;
  if v_c.revoked_at is not null then raise exception 'certificate_already_revoked'; end if;
  if v_role <> 'owner' and v_c.issued_by <> (select auth.uid()) then
    raise exception 'certificate_revoke_not_own';
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 300 then raise exception 'reason_required'; end if;

  update public.certificates set revoked_by = (select auth.uid()), revoked_at = now(), revocation_reason = v_reason
  where id = v_c.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Modelo: a definição de 20261224000100 com a trava na linha da academia.
-- -----------------------------------------------------------------------------
create or replace function public.save_certificate_settings(
  p_academy_id uuid, p_template_key text, p_accent_color text, p_title text, p_body text,
  p_lineage_line text, p_extra_signatures jsonb, p_logo_path text
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_title text := btrim(p_title);
  v_body text := btrim(p_body);
  v_lineage text := nullif(btrim(p_lineage_line), '');
  v_signatures jsonb := coalesce(p_extra_signatures, '[]'::jsonb);
  v_logo text := nullif(btrim(p_logo_path), '');
  v_version integer;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);

  if p_template_key is null or p_template_key not in ('classic', 'modern', 'minimal')
     or p_accent_color is null or p_accent_color !~ '^#[0-9A-F]{6}$'
     or v_title is null or char_length(v_title) not between 3 and 60
     or v_body is null or char_length(v_body) not between 10 and 400
     or cardinality(private.certificate_body_unknown_fields(v_body)) > 0
     or (v_lineage is not null and char_length(v_lineage) > 120)
     or not private.certificate_signatures_valid(v_signatures) then
    raise exception 'invalid_certificate_settings';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', btrim(e.item ->> 'name'), 'role', btrim(e.item ->> 'role'))
                            order by e.n), '[]'::jsonb)
    into v_signatures
    from jsonb_array_elements(v_signatures) with ordinality e (item, n);

  if v_logo is not null and (
       v_logo !~ ('^' || p_academy_id::text
                  || '/certificate-logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'academy-assets' and o.name = v_logo)) then
    raise exception 'invalid_certificate_settings';
  end if;

  -- Trava a linha da academia: duas gravações ao mesmo tempo entram em fila, e a segunda calcula
  -- a versão depois de a primeira confirmar (cada comando vê o que já foi confirmado). A trava não
  -- depende de qual versão é a maior no instante da leitura.
  perform 1 from public.academies a where a.id = p_academy_id for no key update;
  select coalesce(max(s.version), 0) + 1 into v_version from public.certificate_settings s
    where s.academy_id = p_academy_id;

  insert into public.certificate_settings (academy_id, version, template_key, accent_color, title, body,
                                           lineage_line, extra_signatures, logo_path, created_by)
  values (p_academy_id, v_version, p_template_key, p_accent_color, v_title, v_body, v_lineage, v_signatures,
          v_logo, (select auth.uid()));
  return v_version;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2 e 8. Candidatos: também os passos com certificado que deixaram de ser certificáveis, a coluna
-- certifiable e uma consulta própria para o aluno. O tipo de retorno muda: DROP + CREATE (sem
-- dado envolvido), com os grants de novo.
-- -----------------------------------------------------------------------------
drop function public.certificate_candidates(uuid, date, date, uuid);

-- Graduações do período (seeCertificates: dono, admin e professor) que são certificáveis OU já
-- tiveram certificado (por exemplo, um grau emitido antes de a marca ser desligada: continua para
-- baixar e cancelar). certifiable = dá para emitir agora (private.graduation_certifiable). O
-- certificado: o ativo quando existe (revoked = false); sem ativo, o último cancelado
-- (revoked = true); sem nenhum, colunas nulas. Anuladas e pontos de partida ficam fora.
create function public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid default null)
returns table (
  graduation_id uuid, student_id uuid, student_name text, belt_color public.belt_color, degree smallint,
  graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean,
  issued_by_name text, revoked_by_name text, certifiable boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to
     or (p_student_id is null and p_to - p_from > 366) then
    raise exception 'invalid_period';
  end if;
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;

  if p_student_id is not null then
    -- Os passos de um aluno (a ficha): pelo índice graduations_student_idx.
    return query
      select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
             c.id, c.number, coalesce(c.revoked_at is not null, false),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
             k.ok
      from public.graduations g
      join public.students s on s.id = g.student_id
      join public.belt_levels l on l.id = g.level_id
      cross join lateral (select private.graduation_certifiable(g.id) as ok) k
      left join lateral (
        select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
        where x.graduation_id = g.id
        order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
        limit 1
      ) c on true
      where g.student_id = p_student_id and g.academy_id = p_academy_id
        and g.graduated_on between p_from and p_to
        and g.voided_at is null and g.kind <> 'starting_point'
        and (k.ok or c.id is not null)
      order by g.graduated_on desc, s.full_name, g.id;
    return;
  end if;

  -- A academia no período (a lista por data): pelo índice graduations_academy_month_idx.
  return query
    select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
           c.id, c.number, coalesce(c.revoked_at is not null, false),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
           k.ok
    from public.graduations g
    join public.students s on s.id = g.student_id
    join public.belt_levels l on l.id = g.level_id
    cross join lateral (select private.graduation_certifiable(g.id) as ok) k
    left join lateral (
      select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
      where x.graduation_id = g.id
      order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
      limit 1
    ) c on true
    where g.academy_id = p_academy_id and g.graduated_on between p_from and p_to
      and g.voided_at is null and g.kind <> 'starting_point'
      and (k.ok or c.id is not null)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$$;

revoke execute on function public.certificate_candidates(uuid, date, date, uuid) from public, anon;
grant execute on function public.certificate_candidates(uuid, date, date, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. TRUNCATE recusado. private.forbid_change só levanta immutable_record (não lê NEW nem OLD):
-- serve também para trigger de comando (FOR EACH STATEMENT).
-- -----------------------------------------------------------------------------
create trigger certificates_no_truncate before truncate on public.certificates
  for each statement execute function private.forbid_change();
create trigger certificate_settings_no_truncate before truncate on public.certificate_settings
  for each statement execute function private.forbid_change();
