-- =============================================================================
-- BeltFlow — Sprint 06a — Certificados de graduação
-- Tabelas: certificate_settings, certificate_counters, certificates; coluna
-- academies.degree_certificates; bucket privado academy-assets (logo do certificado).
-- Contrato: docs/sprints/sprint-06/CONTRACT_06A.md, seções 1 a 3 (decisões do fundador de
-- 19/12/2026: D-S6-2 faixa sempre e grau só se a academia pedir; D-S6-3 vários modelos,
-- editados pelo dono).
-- Princípios mantidos: RLS só de SELECT, grants explícitos, escrita só por RPC SECURITY DEFINER
-- com search_path vazio e papel literal, academia derivada da linha (nunca do cliente quando a
-- RPC recebe o id de uma graduação ou de um certificado), CHECKs com nome e auditoria.
--
-- O certificado é IMUTÁVEL: o snapshot guarda os dados do dia da emissão. Corrigir é cancelar,
-- com motivo, e emitir de novo. O PDF é gerado na hora a partir do snapshot (nada guardado).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ajuste em tabela antiga (D-S6-2): certificado também nos graus, por academia. Só a equipe
-- BeltFlow liga e desliga (set_degree_certificates). Não destrutivo: nasce desligado. O UPDATE
-- direto de academies continua só na coluna name (grant da fundação).
-- -----------------------------------------------------------------------------
alter table public.academies
  add column degree_certificates boolean not null default false;
comment on column public.academies.degree_certificates is
  'D-S6-2: graus (promoção na mesma faixa) também ganham certificado. Só o Super Admin muda (set_degree_certificates).';

-- -----------------------------------------------------------------------------
-- 2. Auxiliares usadas nos CHECKs (imutáveis, sem acesso a tabela)
-- -----------------------------------------------------------------------------
-- Campos "{x}" do texto que não são {nome}, {faixa}, {data}, {cidade} ou {academia}, na mesma
-- leitura de unknownBodyFields (src/lib/certificates/settings-schema.ts): chaves sem outra chave
-- dentro. Lista vazia = texto aceito.
create function private.certificate_body_unknown_fields(p_body text)
returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(distinct m.found[1] order by m.found[1]), '{}'::text[])
  from regexp_matches(coalesce(p_body, ''), '\{([^{}]*)\}', 'g') as m (found)
  where m.found[1] not in ('nome', 'faixa', 'data', 'cidade', 'academia');
$$;

-- Assinaturas extras: lista JSON de 0 a 2 objetos, cada um com EXATAMENTE name (2 a 60) e role
-- (2 a 40), textos. Os CASE evitam chamar funções de lista ou objeto no tipo errado.
create function private.certificate_signatures_valid(p_value jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when p_value is null or jsonb_typeof(p_value) <> 'array' then false
    when jsonb_array_length(p_value) > 2 then false
    else not exists (
      select 1 from jsonb_array_elements(p_value) e (item)
      where case
        when jsonb_typeof(e.item) <> 'object' then true
        when (select count(*) from jsonb_object_keys(e.item)) <> 2 then true
        when jsonb_typeof(e.item -> 'name') is distinct from 'string'
          or jsonb_typeof(e.item -> 'role') is distinct from 'string' then true
        else char_length(btrim(e.item ->> 'name')) not between 2 and 60
          or char_length(btrim(e.item ->> 'role')) not between 2 and 40
      end)
  end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Tabelas
-- -----------------------------------------------------------------------------
-- Modelo do certificado, versionado e imutável: cada gravação do dono cria a versão seguinte.
-- Os padrões das colunas são a versão 1 de toda academia (trigger no insert de academies).
create table public.certificate_settings (
  academy_id        uuid not null references public.academies (id) on delete restrict,
  version           integer not null default 1,
  template_key      text not null default 'classic',
  accent_color      text not null default '#1D4ED8',
  title             text not null default 'Certificado de Graduação',
  body              text not null default 'Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.',
  lineage_line      text,
  extra_signatures  jsonb not null default '[]'::jsonb,
  logo_path         text,
  created_by        uuid,
  created_at        timestamptz not null default now(),
  primary key (academy_id, version),
  constraint certificate_settings_version_positive check (version >= 1),
  constraint certificate_settings_template_key check (template_key in ('classic', 'modern', 'minimal')),
  constraint certificate_settings_accent_color check (accent_color ~ '^#[0-9A-F]{6}$'),
  constraint certificate_settings_title_length check (char_length(btrim(title)) between 3 and 60),
  constraint certificate_settings_body_length check (char_length(btrim(body)) between 10 and 400),
  constraint certificate_settings_body_fields check (cardinality(private.certificate_body_unknown_fields(body)) = 0),
  constraint certificate_settings_lineage_length check (
    lineage_line is null or char_length(btrim(lineage_line)) between 1 and 120),
  constraint certificate_settings_extra_signatures check (private.certificate_signatures_valid(extra_signatures)),
  constraint certificate_settings_logo_path check (
    logo_path is null or logo_path ~ ('^' || academy_id::text
      || '/certificate-logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$'))
);
comment on table public.certificate_settings is
  'Modelo do certificado da academia, IMUTÁVEL e versionado (save_certificate_settings cria a versão seguinte). '
  'Vale a maior versão. created_by sem FK, como nos outros registros imutáveis. logo_path aponta para o bucket academy-assets.';

-- Número do certificado por academia e ano da emissão (fuso da academia). Sem grant: só a emissão
-- usa, com a linha travada (FOR NO KEY UPDATE).
create table public.certificate_counters (
  academy_id   uuid not null references public.academies (id) on delete restrict,
  year         integer not null,
  last_number  integer not null default 0,
  primary key (academy_id, year),
  constraint certificate_counters_year_range check (year between 2000 and 9999),
  constraint certificate_counters_last_number_range check (last_number >= 0)
);
comment on table public.certificate_counters is
  'Último número de certificado por academia e ano. Só private.issue_certificate_row lê e grava, com a linha travada.';

create table public.certificates (
  id                 uuid primary key default gen_random_uuid(),
  academy_id         uuid not null references public.academies (id) on delete restrict,
  graduation_id      uuid not null,
  settings_version   integer not null,
  render_version     integer not null,
  number             text not null,
  snapshot           jsonb not null,
  issued_by          uuid not null,
  issued_at          timestamptz not null default now(),
  request_id         uuid not null,
  revoked_by         uuid,
  revoked_at         timestamptz,
  revocation_reason  text,
  unique (academy_id, id),
  unique (academy_id, number),
  unique (academy_id, request_id),
  constraint certificates_render_version_positive check (render_version >= 1),
  constraint certificates_number_format check (number ~ '^[0-9]{4}-[0-9]{4,}$'),
  constraint certificates_snapshot_keys check (
    jsonb_typeof(snapshot) = 'object'
    and snapshot ?& array['student_name', 'belt_color', 'degree', 'is_kids_belt', 'graduated_on',
                          'academy_name', 'academy_city', 'approver_name', 'approver_belt', 'approver_degree',
                          'template_key', 'accent_color', 'title', 'body', 'lineage_line', 'extra_signatures',
                          'logo_path', 'number', 'issued_on']),
  constraint certificates_revocation_consistency check (
    (revoked_at is null and revoked_by is null and revocation_reason is null)
    or (revoked_at is not null and revoked_by is not null and revocation_reason is not null)),
  constraint certificates_revocation_reason_length check (
    revocation_reason is null or char_length(btrim(revocation_reason)) between 3 and 300),
  foreign key (academy_id, graduation_id) references public.graduations (academy_id, id) on delete restrict,
  foreign key (academy_id, settings_version) references public.certificate_settings (academy_id, version) on delete restrict
);
comment on table public.certificates is
  'Certificado de graduação. IMUTÁVEL: só o cancelamento, uma vez, com motivo (certificates_guard). O snapshot '
  '(CertificateSnapshot de src/lib/certificates/types.ts) guarda os dados do dia da emissão; o PDF é gerado na '
  'hora a partir dele. issued_by e revoked_by sem FK: apagar a conta não muda o histórico.';
-- Um certificado ativo por graduação.
create unique index certificates_active_graduation_unique on public.certificates (graduation_id)
  where revoked_at is null;
create index certificates_graduation_idx on public.certificates (graduation_id, issued_at desc);
create index certificates_academy_issued_idx on public.certificates (academy_id, issued_at desc);

-- -----------------------------------------------------------------------------
-- 4. Versão 1 do modelo para toda academia (as que existem e as novas)
-- -----------------------------------------------------------------------------
create function private.init_certificate_settings()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.certificate_settings (academy_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger academies_init_certificate_settings after insert on public.academies
  for each row execute function private.init_certificate_settings();

insert into public.certificate_settings (academy_id) select a.id from public.academies a on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 5. Regra do certificado (contrato, seção 1, regra 1): uma função só, lida pelo app
-- -----------------------------------------------------------------------------
-- Certificável: graduação não anulada; troca de trilha (branca infantil -> branca adulta); ou
-- promoção que muda de faixa (outra faixa da tabela, inclusive infantil -> adulto) em relação ao
-- passo ativo anterior do aluno, na ordem de private.refresh_student_rank; grau (mesma faixa) só
-- com academies.degree_certificates. O ponto de partida nunca.
create function private.graduation_certifiable(p_graduation_id uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_g record;
  v_prev_level uuid;
begin
  select g.*, s.track, l.position into v_g
  from public.graduations g
  join public.belt_levels l on l.id = g.level_id
  join public.belt_systems s on s.id = l.system_id
  where g.id = p_graduation_id;
  if not found or v_g.voided_at is not null or v_g.kind = 'starting_point' then return false; end if;
  if v_g.kind = 'track_change' then return true; end if;

  -- Passo ativo anterior, na mesma ordem do histórico (private.refresh_student_rank).
  select g.level_id into v_prev_level
  from public.graduations g
  join public.belt_levels l on l.id = g.level_id
  join public.belt_systems s on s.id = l.system_id
  where g.student_id = v_g.student_id and g.voided_at is null and g.id <> v_g.id
    and (g.graduated_on, g.approved_at, (g.kind <> 'starting_point'), s.track, l.position, g.degree, g.id)
        < (v_g.graduated_on, v_g.approved_at, (v_g.kind <> 'starting_point'), v_g.track, v_g.position, v_g.degree, v_g.id)
  order by g.graduated_on desc, g.approved_at desc, (g.kind <> 'starting_point') desc, s.track desc,
           l.position desc, g.degree desc, g.id desc
  limit 1;

  if v_prev_level is distinct from v_g.level_id then return true; end if;
  -- Mesma faixa da tabela: é um grau.
  return coalesce((select a.degree_certificates from public.academies a where a.id = v_g.academy_id), false);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Triggers: imutabilidade, manutenção e auditoria
-- -----------------------------------------------------------------------------
-- Certificado: DELETE sempre recusado; UPDATE só o cancelamento, uma vez, mudando só as colunas
-- dele. Sem exceção de pg_trigger_depth: vale para função privilegiada e trigger aninhado.
create function private.certificates_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  if old.revoked_at is not null or new.revoked_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['revoked_by', 'revoked_at', 'revocation_reason'])
     is distinct from (to_jsonb(old) - array['revoked_by', 'revoked_at', 'revocation_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

create trigger certificates_immutable before update or delete on public.certificates
  for each row execute function private.certificates_guard();

-- Modelo: cada versão é imutável (a próxima gravação cria outra).
create trigger certificate_settings_immutable before update or delete on public.certificate_settings
  for each row execute function private.forbid_change();

create trigger certificate_settings_audit after insert or update or delete on public.certificate_settings
  for each row execute function private.audit_row();
create trigger certificates_audit after insert or update or delete on public.certificates
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 7. RLS e grants (contrato, seção 2): só SELECT. Certificados: dono, admin e professor
-- (seeCertificates); modelo: dono e admin (seeCertificateSettings). O financeiro não vê nada
-- (D-S4-13). Contador: sem acesso.
-- -----------------------------------------------------------------------------
alter table public.certificate_settings enable row level security;
alter table public.certificate_counters enable row level security;
alter table public.certificates         enable row level security;

revoke all on public.certificate_settings, public.certificate_counters, public.certificates from anon, authenticated;
grant select on public.certificate_settings, public.certificates to authenticated;

create policy certificate_settings_select on public.certificate_settings for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));
create policy certificates_select on public.certificates for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- 8. Emissão (núcleo comum de issue_certificate e issue_certificates_for_date)
-- -----------------------------------------------------------------------------
-- Grava um certificado para a graduação já conferida e TRAVADA por quem chama: lê o modelo em
-- vigor, reserva o número (contador travado com FOR NO KEY UPDATE na mesma transação) e monta o
-- snapshot com as chaves de CertificateSnapshot. Ordem das travas: graduação, depois contador.
create function private.issue_certificate_row(p_graduation public.graduations, p_request_id uuid, p_render_version integer)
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
    raise exception 'certificate_already_issued';
  end;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. RPCs
-- -----------------------------------------------------------------------------
-- Emite o certificado de uma graduação (issueCertificate: dono, ou professor com a marca
-- "Aprova graduações"). Idempotente pelo request_id: o reenvio devolve o certificado já gravado.
-- A academia vem da graduação, nunca do cliente.
create function public.issue_certificate(p_graduation_id uuid, p_request_id uuid, p_render_version integer)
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
  -- Trava a graduação: emissões dela e a anulação entram em fila.
  select * into v_g from public.graduations g where g.id = p_graduation_id for no key update;

  -- Reenvio do mesmo formulário: devolve o certificado já gravado.
  select * into v_c from public.certificates c where c.academy_id = v_g.academy_id and c.request_id = p_request_id;
  if found then
    if v_c.graduation_id <> v_g.id then raise exception 'invalid_certificate_input'; end if;
    return v_c.id;
  end if;

  if not private.graduation_certifiable(v_g.id) then raise exception 'certificate_not_eligible'; end if;
  if exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null) then
    raise exception 'certificate_already_issued';
  end if;
  return private.issue_certificate_row(v_g, p_request_id, p_render_version);
end;
$$;

-- Dia de graduação: emite os certificados de todas as graduações certificáveis da data que ainda
-- não têm um ativo (idempotente por natureza). Devolve quantos emitiu. Trava primeiro todas as
-- graduações da data, em ordem de id, e só então reserva números: a mesma ordem de travas de
-- issue_certificate (graduação, depois contador), sem deadlock entre as duas. Números em ordem
-- alfabética dos alunos, para a pilha impressa.
create function public.issue_certificates_for_date(p_academy_id uuid, p_date date, p_render_version integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_g public.graduations;
  v_count integer := 0;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  if p_date is null or not isfinite(p_date) or p_render_version is null or p_render_version < 1 then
    raise exception 'invalid_certificate_input';
  end if;

  perform 1 from public.graduations g
    where g.academy_id = p_academy_id and g.graduated_on = p_date and g.voided_at is null
    order by g.id for no key update;

  for v_g in
    select g.* from public.graduations g
    join public.students s on s.id = g.student_id
    where g.academy_id = p_academy_id and g.graduated_on = p_date and g.voided_at is null
    order by s.full_name, g.id
  loop
    continue when not private.graduation_certifiable(v_g.id);
    continue when exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null);
    perform private.issue_certificate_row(v_g, gen_random_uuid(), p_render_version);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Cancela um certificado (revokeCertificate): uma vez só, com motivo de 3 a 300 caracteres. O
-- professor com a marca só cancela os que emitiu; o dono cancela qualquer um. A academia vem do
-- certificado.
create function public.revoke_certificate(p_certificate_id uuid, p_reason text)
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

-- Grava a versão seguinte do modelo (editCertificateSettings: só o dono; D-S6-3). Devolve a
-- versão nova. As regras são as dos CHECKs; o logo precisa ter sido enviado ao bucket
-- academy-assets, na pasta da academia.
create function public.save_certificate_settings(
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

  -- Trava a versão em vigor: duas gravações ao mesmo tempo entram em fila, e a segunda lê a
  -- versão nova da primeira (cada comando vê o que já foi confirmado).
  perform 1 from public.certificate_settings s where s.academy_id = p_academy_id
    order by s.version desc limit 1 for no key update;
  select coalesce(max(s.version), 0) + 1 into v_version from public.certificate_settings s
    where s.academy_id = p_academy_id;

  insert into public.certificate_settings (academy_id, version, template_key, accent_color, title, body,
                                           lineage_line, extra_signatures, logo_path, created_by)
  values (p_academy_id, v_version, p_template_key, p_accent_color, v_title, v_body, v_lineage, v_signatures,
          v_logo, (select auth.uid()));
  return v_version;
end;
$$;

-- Liga ou desliga o certificado nos graus de uma academia (D-S6-2). Só a equipe BeltFlow (Super
-- Admin). Idempotente. A mudança vai para o audit_logs pela auditoria de academies.
create function public.set_degree_certificates(p_academy_id uuid, p_enabled boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  if p_enabled is null then raise exception 'invalid_certificate_input'; end if;
  perform 1 from public.academies a where a.id = p_academy_id for no key update;
  if not found then raise exception 'not_found'; end if;
  update public.academies set degree_certificates = p_enabled
  where id = p_academy_id and degree_certificates is distinct from p_enabled;
end;
$$;

-- Graduações certificáveis do período (seeCertificates: dono, admin e professor), com o
-- certificado: o ativo quando existe (revoked = false); se não há ativo, o último cancelado
-- (revoked = true), para a tela mostrar que precisa emitir de novo; sem nenhum, colunas nulas.
create function public.certificate_candidates(p_academy_id uuid, p_from date, p_to date)
returns table (
  graduation_id uuid, student_id uuid, student_name text, belt_color public.belt_color, degree smallint,
  graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to
     or p_to - p_from > 366 then
    raise exception 'invalid_period';
  end if;
  return query
    select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
           c.id, c.number, coalesce(c.revoked_at is not null, false)
    from public.graduations g
    join public.students s on s.id = g.student_id
    join public.belt_levels l on l.id = g.level_id
    left join lateral (
      select x.id, x.number, x.revoked_at from public.certificates x
      where x.graduation_id = g.id
      order by (x.revoked_at is null) desc, x.issued_at desc, x.id desc
      limit 1
    ) c on true
    where g.academy_id = p_academy_id and g.graduated_on between p_from and p_to
      and g.voided_at is null and g.kind <> 'starting_point'
      and private.graduation_certifiable(g.id)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$$;

-- Anulação (Sprint 04) com a cascata do certificado: a definição em vigor de
-- 20261221000300_graduation_history_order.sql, igual, mais o cancelamento do certificado ativo
-- da graduação na mesma transação, por quem anulou e com o motivo "Graduação anulada: <motivo>"
-- (exceção à regra "o professor só cancela os que emitiu").
create or replace function public.void_graduation(p_graduation_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_g public.graduations;
  v_s public.students;
  v_profile public.instructors;
  v_latest uuid;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_g from public.graduations g where g.id = p_graduation_id;
  if not found then raise exception 'not_found'; end if;
  v_profile := private.require_approver(v_g.academy_id);
  select * into v_s from public.students s where s.id = v_g.student_id for update;
  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;
  select * into v_g from public.graduations g where g.id = p_graduation_id;
  if v_g.voided_at is not null then raise exception 'graduation_voided'; end if;
  if private.actor_role(v_g.academy_id) <> 'owner' and v_g.approved_by <> (select auth.uid()) then
    raise exception 'void_not_own';
  end if;
  -- Mesma ordem de private.refresh_student_rank, invertida.
  select g.id into v_latest from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    join public.belt_systems s on s.id = l.system_id
    where g.student_id = v_g.student_id and g.voided_at is null
    order by g.graduated_on desc, g.approved_at desc, (g.kind <> 'starting_point') desc, s.track desc,
             l.position desc, g.degree desc, g.id desc
    limit 1;
  if v_latest is distinct from v_g.id then raise exception 'graduation_not_latest'; end if;
  if v_reason is null or char_length(v_reason) not between 10 and 300 then raise exception 'void_reason_required'; end if;

  update public.graduations set voided_by = (select auth.uid()), voided_at = now(), void_reason = v_reason,
    voider_name = v_profile.full_name
  where id = v_g.id;
  -- Sprint 06a: o certificado ativo da graduação anulada é cancelado junto.
  update public.certificates set revoked_by = (select auth.uid()), revoked_at = now(),
    revocation_reason = left('Graduação anulada: ' || v_reason, 300)
  where graduation_id = v_g.id and academy_id = v_g.academy_id and revoked_at is null;
  perform private.refresh_student_rank(v_g.student_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Storage: logo do certificado (bucket privado academy-assets)
-- Caminho <academy_id>/certificate-logo-<uuid>.png|jpg, PNG ou JPEG até 1 MB. Como o
-- student-photos: o dono envia; quem vê o modelo ou os certificados (dono, admin e professor)
-- lê; nada se sobrescreve (sem UPDATE); só se apaga o logo que nenhuma versão do modelo usa.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-assets', 'academy-assets', false, 1048576, array['image/png', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- O logo é usado por alguma versão do modelo (e, por ela, pelos snapshots dos certificados).
create function private.is_certificate_logo_in_use(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.certificate_settings s where s.logo_path = p_name);
$$;

create policy academy_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'academy-assets'
         and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy academy_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-assets'
              and name ~ '^[0-9a-f-]{36}/certificate-logo-[0-9a-f-]{36}\.(png|jpg)$'
              and private.has_academy_role(private.photo_academy(name), array['owner']::public.academy_role[]));
create policy academy_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'academy-assets'
         and private.has_academy_role(private.photo_academy(name), array['owner']::public.academy_role[])
         and not private.is_certificate_logo_in_use(name));

-- -----------------------------------------------------------------------------
-- 11. Grants. Funções criadas depois do "revoke execute on all functions" das migrations
-- anteriores não herdam o revoke: anon e public perdem o acesso aqui. As funções privadas rodam
-- dentro das RPCs (SECURITY DEFINER) e dos CHECKs; só a do logo entra numa policy.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.issue_certificate(uuid, uuid, integer),
  public.issue_certificates_for_date(uuid, date, integer),
  public.revoke_certificate(uuid, text),
  public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text),
  public.set_degree_certificates(uuid, boolean),
  public.certificate_candidates(uuid, date, date),
  public.void_graduation(uuid, text)
to authenticated;
grant execute on function private.is_certificate_logo_in_use(text) to authenticated;
