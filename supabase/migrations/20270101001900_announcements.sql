-- =============================================================================
-- BeltFlow — Sprint 14: o Mural de recados (docs/sprints/SPRINT_14_PLAN.md, M1 a M6;
-- contrato docs/sprints/sprint-14/CONTRACT.md)
--
-- Dono e administrador publicam recados para a academia toda ou para turmas escolhidas, sempre com um último dia.
-- A equipe lê as tabelas pela RLS; o aluno e o responsável leem só por portal_announcements, que devolve os
-- recados que valem hoje para aquele aluno. O BeltFlow não envia nada a ninguém.
--
-- Não destrutiva: duas tabelas e três funções novas; a exportação, a exclusão da academia e as frases do Histórico
-- recriadas com elas, a partir dos corpos em vigor (20270101001700, 20270101001500 e 20270101001000).
-- =============================================================================

create table public.announcements (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies (id) on delete restrict,
  title         text not null,
  body          text not null,
  audience      text not null,
  -- O último dia em que o recado aparece, no fuso da academia.
  expires_on    date not null,
  published_at  timestamptz not null default now(),
  edited_at     timestamptz,
  withdrawn_at  timestamptz,
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint announcements_academy_id_id_key unique (academy_id, id),
  constraint announcements_title check (title = btrim(title) and char_length(title) between 3 and 80
    and not private.has_unsafe_text(title, false)),
  -- No texto, a quebra de linha é o único caractere de controle aceito.
  constraint announcements_body check (body = btrim(body, E' \n') and char_length(body) between 1 and 1000
    and not private.has_unsafe_text(translate(body, E'\n', ''), false)),
  constraint announcements_audience check (audience in ('all', 'classes'))
);
comment on table public.announcements is
  'Recados do Mural (Sprint 14). SELECT da equipe ativa; escrita só por save_announcement e withdraw_announcement. '
  'O portal lê só por portal_announcements.';
create index announcements_current_idx on public.announcements (academy_id, expires_on) where withdrawn_at is null;

create table public.announcement_classes (
  academy_id       uuid not null references public.academies (id) on delete restrict,
  announcement_id  uuid not null,
  class_id         uuid not null,
  primary key (academy_id, announcement_id, class_id),
  foreign key (academy_id, announcement_id) references public.announcements (academy_id, id) on delete cascade,
  foreign key (academy_id, class_id) references public.classes (academy_id, id) on delete restrict
);
comment on table public.announcement_classes is
  'As turmas de cada recado com audience = classes (Sprint 14). SELECT da equipe ativa; escrita só por save_announcement.';
create index announcement_classes_class_idx on public.announcement_classes (academy_id, class_id);

create trigger announcements_audit after insert or update or delete on public.announcements
  for each row execute function private.audit_row();
create trigger announcement_classes_audit after insert or update or delete on public.announcement_classes
  for each row execute function private.audit_row();

alter table public.announcements enable row level security;
alter table public.announcement_classes enable row level security;
revoke all on public.announcements, public.announcement_classes from public, anon, authenticated, service_role;
grant select on public.announcements, public.announcement_classes to authenticated;
create policy announcements_select on public.announcements for select to authenticated
  using (private.is_academy_member(academy_id));
create policy announcement_classes_select on public.announcement_classes for select to authenticated
  using (private.is_academy_member(academy_id));

-- -----------------------------------------------------------------------------
-- Escrita
-- -----------------------------------------------------------------------------
-- p_id nulo cria. p_class_ids nulo ou vazio: a academia toda. p_seen_at: o updated_at do recado que a pessoa abriu;
-- se outra pessoa gravou nesse meio-tempo, nada muda. A turma arquivada só continua valendo no recado que já a tinha.
-- O recado terminado que volta é publicado de novo: com a data e o autor de agora, no alto da lista de quem lê.
create function public.save_announcement(
  p_academy_id uuid, p_id uuid default null, p_title text default null, p_body text default null,
  p_class_ids uuid[] default null, p_expires_on date default null, p_seen_at timestamptz default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today date;
  v_old public.announcements;
  v_id uuid := p_id;
  v_title text := btrim(p_title);
  -- O navegador manda a quebra de linha do formulário como CR+LF.
  v_body text := btrim(replace(p_body, E'\r\n', E'\n'), E' \n');
  v_class_ids uuid[] := coalesce(p_class_ids, '{}'::uuid[]);
  v_audience text := case when cardinality(v_class_ids) = 0 then 'all' else 'classes' end;
  v_old_class_ids uuid[];
  v_again boolean;  -- terminado que volta
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  v_today := private.today_in(p_academy_id);
  if p_expires_on is null or p_expires_on < v_today or p_expires_on > v_today + 90 then
    raise exception 'announcement_expiry';
  end if;

  -- Uma gravação de cada vez por academia: o limite de recados valendo é contado aqui.
  perform pg_advisory_xact_lock(hashtextextended('announcements:' || p_academy_id::text, 0));
  if p_id is not null then
    select * into v_old from public.announcements an
    where an.id = p_id and an.academy_id = p_academy_id and an.withdrawn_at is null for update;
    if not found then raise exception 'announcement_not_found'; end if;
    if v_old.updated_at is distinct from p_seen_at then raise exception 'announcement_changed'; end if;
  end if;

  -- Cada turma pedida, uma vez só, tem de ser desta academia. Repetida, nula ou de fora: a conta não fecha.
  if (select count(*) from public.classes c
      where c.academy_id = p_academy_id and c.id = any (v_class_ids)
        and (c.archived_at is null
             or exists (select 1 from public.announcement_classes ac
                        where ac.academy_id = p_academy_id and ac.announcement_id = p_id and ac.class_id = c.id)))
     <> cardinality(v_class_ids) then
    raise exception 'announcement_class_invalid';
  end if;

  if p_id is not null then
    v_old_class_ids := array(select ac.class_id from public.announcement_classes ac
                             where ac.academy_id = p_academy_id and ac.announcement_id = p_id);
    -- Salvar sem mudar nada não é edição: quem lê não vê "Editado em" à toa.
    if (v_old.title, v_old.body, v_old.audience, v_old.expires_on) is not distinct from (v_title, v_body, v_audience, p_expires_on)
       and v_class_ids <@ v_old_class_ids and v_old_class_ids <@ v_class_ids then
      return p_id;
    end if;
    v_again := v_old.expires_on < v_today;
  end if;

  if (select count(*) from public.announcements an
      where an.academy_id = p_academy_id and an.withdrawn_at is null and an.expires_on >= v_today
        and an.id is distinct from p_id) >= 20 then
    raise exception 'announcement_limit';
  end if;

  begin
    if p_id is null then
      insert into public.announcements (academy_id, title, body, audience, expires_on, created_by, updated_by)
      values (p_academy_id, v_title, v_body, v_audience, p_expires_on, (select auth.uid()), (select auth.uid()))
      returning id into v_id;
    else
      update public.announcements an set
        title = v_title, body = v_body, audience = v_audience, expires_on = p_expires_on,
        published_at = case when v_again then now() else an.published_at end,
        created_by = case when v_again then (select auth.uid()) else an.created_by end,
        edited_at = case when v_again then null else now() end,
        updated_by = (select auth.uid()), updated_at = now()
      where an.id = p_id and an.academy_id = p_academy_id;
    end if;
  exception when check_violation or not_null_violation then
    raise exception 'announcement_invalid';
  end;

  -- Só o que mudou nas turmas: o Histórico mostra o que entrou e o que saiu.
  delete from public.announcement_classes ac
  where ac.academy_id = p_academy_id and ac.announcement_id = v_id and ac.class_id <> all (v_class_ids);
  insert into public.announcement_classes (academy_id, announcement_id, class_id)
  select p_academy_id, v_id, x.class_id from unnest(v_class_ids) x (class_id)
  on conflict do nothing;
  return v_id;
end;
$$;

-- Tirado, some do portal na hora e não volta: para publicar de novo, um recado novo. Repetir não é erro. p_seen_at: o
-- updated_at do recado que a página mostrava. Sem ele, uma página velha tiraria, sem volta, o recado que outra pessoa
-- acabou de corrigir ou de publicar de novo.
create function public.withdraw_announcement(p_academy_id uuid, p_id uuid, p_seen_at timestamptz default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.announcements;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  select * into v_old from public.announcements an where an.id = p_id and an.academy_id = p_academy_id for update;
  if not found then raise exception 'announcement_not_found'; end if;
  if v_old.withdrawn_at is not null then return; end if;
  if v_old.updated_at is distinct from p_seen_at then raise exception 'announcement_changed'; end if;
  update public.announcements an set withdrawn_at = now(), updated_by = (select auth.uid()), updated_at = now()
  where an.id = p_id and an.academy_id = p_academy_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Portal
-- -----------------------------------------------------------------------------
-- Os recados que valem hoje para este aluno. class_names diz só as turmas DELE: em quais outras o recado saiu não
-- é assunto do aluno. Nunca devolve o autor.
create function public.portal_announcements(p_academy_slug text, p_student_id uuid)
returns table (id uuid, title text, body text, class_names text[], published_at timestamptz, edited_at timestamptz,
  expires_on date)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
begin
  return query
    select an.id, an.title, an.body, mine.names, an.published_at, an.edited_at, an.expires_on
    from public.announcements an
    cross join lateral (
      select array_agg(c.name order by c.name, c.id) as names
      from public.announcement_classes ac
      join public.classes c on c.id = ac.class_id and c.academy_id = ac.academy_id and c.archived_at is null
      where an.audience = 'classes' and ac.announcement_id = an.id and ac.academy_id = v_academy
        and exists (select 1 from public.class_enrollments e
                    where e.class_id = c.id and e.academy_id = v_academy and e.student_id = p_student_id
                      and e.starts_on <= v_today and (e.ends_on is null or e.ends_on >= v_today))
    ) mine
    where an.academy_id = v_academy and an.withdrawn_at is null and an.expires_on >= v_today
      and (an.audience = 'all' or mine.names is not null)
    order by an.published_at desc, an.id;
end;
$$;

revoke all on function public.save_announcement(uuid, uuid, text, text, uuid[], date, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.save_announcement(uuid, uuid, text, text, uuid[], date, timestamptz) to authenticated;
revoke all on function public.withdraw_announcement(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.withdraw_announcement(uuid, uuid, timestamptz) to authenticated;
revoke all on function public.portal_announcements(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.portal_announcements(text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Histórico de alterações: o título diz de qual recado se trata; o texto aparece só como alterado
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('announcements', 'settings', 'Recado do mural', 'um recado do mural'),
  ('announcement_classes', 'settings', 'Turma do recado', 'uma turma de um recado');

insert into private.audit_value_labels (domain, value, label) values
  ('announcement_audience', 'all', 'Toda a academia'),
  ('announcement_audience', 'classes', 'Turmas escolhidas');

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('announcements', 'id', 'Identificador', false, false, 'text', null),
  ('announcements', 'academy_id', 'Academia', false, false, 'text', null),
  ('announcements', 'title', 'Título', false, true, 'text', null),
  ('announcements', 'body', 'Texto', false, true, 'text', null),
  ('announcements', 'audience', 'Para quem', true, true, 'enum', 'announcement_audience'),
  ('announcements', 'expires_on', 'Vale até', true, true, 'date', null),
  -- Com o valor, e fora da lista: é por ele que a frase diz "publicou de novo", também depois de uma limpeza a pedido.
  ('announcements', 'published_at', 'Publicado em', true, false, 'datetime', null),
  ('announcements', 'edited_at', 'Editado em', false, false, 'datetime', null),
  ('announcements', 'withdrawn_at', 'Tirado do mural em', true, true, 'datetime', null),
  ('announcements', 'created_by', 'Publicado por', false, false, 'text', null),
  ('announcements', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('announcements', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('announcements', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  ('announcement_classes', 'academy_id', 'Academia', false, false, 'text', null),
  ('announcement_classes', 'announcement_id', 'Recado', false, false, 'text', null),
  ('announcement_classes', 'class_id', 'Turma', false, false, 'text', null);

-- "Sobre quem" (o título do recado; na turma, o nome dela e o recado) e a frase de cada mudança: os corpos em vigor,
-- com as duas tabelas novas.
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null then return null; end if;
  -- Sprint 09a: o catálogo da BeltFlow não tem academia (o Super Admin lê pelo p_academy_id nulo).
  if p_entity = 'platform_plans' then return p_data ->> 'name'; end if;
  if p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_declared_belt_dates', 'student_subscriptions', 'invoices',
                      'graduations', 'competition_entries') then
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
    when p_entity = 'announcements' then
      -- O título de agora. Se na época era outro, "hoje" avisa: a linha antiga não diz que alguém publicou o que ainda
      -- não existia, nem mostra de novo o que a academia corrigiu.
      return (select case when an.title = coalesce(p_data ->> 'title', an.title) then an.title
                          else 'hoje "' || an.title || '"' end
              from public.announcements an
              where an.id = (p_data ->> 'id')::uuid and an.academy_id = p_academy_id);
    when p_entity = 'announcement_classes' then
      return (select c.name || ', em "' || an.title || '"' from public.classes c
              join public.announcements an on an.academy_id = c.academy_id
              where c.id = (p_data ->> 'class_id')::uuid and an.id = (p_data ->> 'announcement_id')::uuid
                and c.academy_id = p_academy_id);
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
    -- Sprint 09a: a assinatura pelo plano; a fatura e o pagamento pela competência.
    when p_entity = 'platform_subscriptions' then
      return (select pl.name from public.platform_plans pl where pl.id = (p_data ->> 'plan_id')::uuid);
    when p_entity = 'platform_invoices' then
      return 'competência ' || private.audit_format(p_data -> 'period', 'month', null, 'UTC');
    when p_entity = 'platform_payments' then
      return (select 'competência ' || to_char(i.period, 'MM/YYYY') from public.platform_invoices i
              where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id);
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

create or replace function private.audit_action_text(p_entity text, p_action text, p_old jsonb, p_new jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_noun text := (select e.noun from private.audit_entities e where e.entity = p_entity);
  v_became text;  -- coluna que passou de nula a preenchida (cancelou, arquivou...)
  v_status_from text := p_old ->> 'status';
  v_status_to text := p_new ->> 'status';
  v_created integer;
  v_completed integer;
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
      if v_became like '%voided_at%' then return 'anulou a ligação de um aluno com um plano'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma assinatura'; end if;
      if p_action = 'update' and (p_old ->> 'ends_on') is distinct from (p_new ->> 'ends_on') then
        return 'corrigiu o último dia do plano de um aluno';
      end if;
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
      if v_status_to = 'open' and v_status_from = 'cancelled' then return 'reabriu uma aula cancelada'; end if;
    when 'students' then
      if p_action = 'insert' then return 'cadastrou um aluno'; end if;
      -- A linha sem conteúdo que private.erase_student deixa no lugar das que apagou.
      if p_action = 'delete' and p_old is null and p_new is null then return 'apagou os dados de um aluno a pedido'; end if;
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
      if p_action = 'update' and ((p_old ->> 'relationship') is distinct from (p_new ->> 'relationship')
          or (p_old ->> 'is_legal_guardian') is distinct from (p_new ->> 'is_legal_guardian')) then
        return 'corrigiu o parentesco de um responsável';
      end if;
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
      -- Desfazer (20270101001500): a contagem acumula, e a frase diz quantos saíram desta vez.
      if p_action = 'update' and p_new ->> 'undone_count' is distinct from p_old ->> 'undone_count' then
        v_created := (p_new ->> 'undone_count')::integer - (p_old ->> 'undone_count')::integer;
        return 'desfez uma importação de planilha e apagou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end;
      end if;
      if p_action = 'insert' then
        v_created := (p_new ->> 'created_count')::integer + (p_new ->> 'inactive_minor_count')::integer;
        -- Cadastros completados por uma planilha reenviada: a contagem nasce na Sprint 10d.
        v_completed := coalesce((p_new ->> 'completed_count')::integer, 0);
        return case
          when v_completed = 0 then 'importou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end || ' de uma planilha'
          else case when v_created > 0 then 'importou ' || v_created || case when v_created = 1 then ' aluno' else ' alunos' end || ' e ' else '' end
               || 'completou ' || v_completed || case when v_completed = 1 then ' cadastro' else ' cadastros' end || ' com uma planilha'
        end;
      end if;
    -- Sprint 14: o Mural.
    when 'announcements' then
      if p_action = 'insert' then return 'publicou um recado no mural'; end if;
      if p_action = 'update' and (p_old ->> 'withdrawn_at') is null and (p_new ->> 'withdrawn_at') is not null then
        return 'tirou um recado do mural';
      end if;
      if p_action = 'update' and (p_old ->> 'published_at') is distinct from (p_new ->> 'published_at') then
        return 'publicou de novo um recado do mural';
      end if;
    when 'announcement_classes' then
      if p_action = 'insert' then return 'incluiu uma turma em um recado'; end if;
      if p_action = 'delete' then return 'tirou uma turma de um recado'; end if;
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
-- Exportação e exclusão da academia (as mesmas funções, com as tabelas novas)
-- -----------------------------------------------------------------------------
create or replace function public.export_academy_data(p_academy_id uuid)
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
      where ld.academy_id = p_academy_id),
    -- Sprint 12: os números que a academia informou, de antes do BeltFlow.
    'reported_baselines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period', rb.period, 'source', rb.source, 'attendance_rate', rb.attendance_rate,
        'delinquency_rate', rb.delinquency_rate, 'overdue_count', rb.overdue_count, 'due_count', rb.due_count,
        'new_enrollments', rb.new_enrollments, 'active_students', rb.active_students,
        'left_students', rb.left_students, 'admin_hours', rb.admin_hours, 'admin_hours_now', rb.admin_hours_now,
        'admin_hours_now_on', rb.admin_hours_now_on, 'updated_at', rb.updated_at)), '[]'::jsonb)
      from public.reported_baselines rb where rb.academy_id = p_academy_id),
    -- Sprint 14: os recados do Mural, inclusive os vencidos e os tirados.
    'announcements', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'title', an.title, 'body', an.body, 'audience', an.audience,
        'class_names', (select coalesce(jsonb_agg(c.name order by c.name, c.id), '[]'::jsonb)
                        from public.announcement_classes ac
                        join public.classes c on c.id = ac.class_id and c.academy_id = p_academy_id
                        where ac.announcement_id = an.id and ac.academy_id = p_academy_id),
        'expires_on', an.expires_on, 'published_at', an.published_at, 'edited_at', an.edited_at,
        'withdrawn_at', an.withdrawn_at, 'id', an.id)
        order by an.published_at, an.id), '[]'::jsonb)
      from public.announcements an where an.academy_id = p_academy_id)
  ) into v_result;
  return v_result;
end;
$$;

create or replace function private.erase_academy(p_academy_id uuid, p_confirm_slug text default null)
returns table (item text, affected bigint, note text)
language plpgsql set search_path = ''
as $$
declare
  -- Dos filhos para os pais. Tabela nova com academy_id entra aqui ou em v_keep: sem isso a função para (e o
  -- teste 64 também).
  v_tables constant text[] := array[
    'portal_invitations', 'alert_events', 'alerts', 'competition_results', 'competition_entries',
    'championships', 'payments', 'invoices', 'student_subscriptions', 'membership_plans', 'certificates',
    'certificate_counters', 'certificate_settings', 'student_ranks', 'graduations', 'belt_levels',
    'belt_systems', 'attendance_mark_clock', 'attendance', 'class_sessions', 'class_enrollments',
    'lead_events', 'leads', 'class_schedules', 'announcement_classes', 'announcements', 'classes', 'student_notes', 'student_declared_belt_dates',
    'student_status_events', 'student_guardians', 'students', 'guardians', 'instructors',
    'academy_invitations', 'academy_memberships', 'academy_sites', 'alert_settings', 'message_templates',
    'onboarding_dismissals', 'support_messages', 'student_imports', 'data_exports', 'academy_counters',
    'reported_baselines'
  ];
  v_keep constant text[] := array['academy_settings', 'audit_logs', 'platform_subscriptions', 'platform_invoices',
    'platform_payments', 'platform_subscription_events'];
  v_academy public.academies;
  v_status text;
  v_accounts uuid[];
  v_free uuid[];
  v_table text;
  v_unknown text;
  v_folder record;
  v_report jsonb := jsonb_build_array();
  v_total bigint := 0;
  v_n bigint;
begin
  select * into v_academy from public.academies a where a.id = p_academy_id for update;
  if not found then
    raise exception using message = 'Nenhuma academia com este id.';
  end if;
  select s.stored_status into v_status from public.platform_subscriptions s where s.academy_id = p_academy_id for update;
  if v_status is distinct from 'cancelled' then
    raise exception using message = 'O contrato desta academia não está encerrado. Encerre em Plataforma, Assinaturas, antes de apagar.';
  end if;
  if p_confirm_slug is not null and p_confirm_slug <> v_academy.slug then
    raise exception using message = 'O endereço digitado não é o desta academia. Nada foi apagado.';
  end if;
  select string_agg(c.relname, ', ' order by c.relname) into v_unknown
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute t on t.attrelid = c.oid and t.attname = 'academy_id' and not t.attisdropped
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
    and not (n.nspname = 'public' and c.relname = any (v_tables || v_keep));
  if v_unknown is not null then
    raise exception using message = 'Tabela com dados de academia fora da lista desta função: ' || v_unknown || '. Nada foi apagado.';
  end if;

  begin
    v_accounts := array(
      select m.user_id from public.academy_memberships m where m.academy_id = p_academy_id
      union select s.profile_id from public.students s where s.academy_id = p_academy_id and s.profile_id is not null
      union select g.profile_id from public.guardians g where g.academy_id = p_academy_id and g.profile_id is not null
      union select i.accepted_by from public.academy_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      union select i.accepted_by from public.portal_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      -- Quem criou a conta pelo convite desta academia e nunca aceitou: só o e-mail liga os dois.
      union select u.id from auth.users u
      where lower(u.email) in (select lower(i.email) from public.academy_invitations i where i.academy_id = p_academy_id
                               union all select lower(i.email) from public.portal_invitations i where i.academy_id = p_academy_id));

    perform set_config('beltflow.academy_erasure', p_academy_id::text, true);
    for v_table in select t.name from unnest(v_tables) with ordinality t (name, position) order by t.position loop
      execute format('delete from public.%I t where t.academy_id = $1', v_table) using p_academy_id;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
      if v_n > 0 then
        v_report := v_report || jsonb_build_object('item', 'Apagado: ' || v_table, 'affected', v_n);
      end if;
    end loop;
    perform set_config('beltflow.academy_erasure', '', true);

    -- A linha de configurações fica (as telas da Plataforma contam com ela), sem os contatos.
    update public.academy_settings t set phone = null, city = null, state = null
    where t.academy_id = p_academy_id and coalesce(t.phone, t.city, t.state) is not null;
    delete from private.action_rate_limits r where r.key = p_academy_id;

    -- O Histórico por último: os gatilhos acabaram de copiar para lá tudo o que saiu. Fica o da assinatura.
    -- Fica também a linha que diz que a academia foi apagada, se a função já rodou antes.
    delete from public.audit_logs l
    where l.academy_id = p_academy_id and l.entity not like 'platform\_%'
      and not (l.entity = 'academies' and l.action = 'delete');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Apagado: audit_logs', 'affected', v_n,
      'note', 'O histórico de alterações, com as cópias que esta exclusão gerou.');
    if v_total > 0 then
      insert into public.audit_logs (academy_id, action, entity, entity_id)
      values (p_academy_id, 'delete', 'academies', p_academy_id::text);
    end if;

    -- Contas de login: a de quem usa o BeltFlow em outra academia, ou é da equipe BeltFlow, fica.
    v_free := array(select a.id from unnest(v_accounts) a (id) where private.account_uses(a.id) = 0 order by a.id);
    update public.profiles p set full_name = '' where p.id = any (v_free) and p.full_name <> '';
    delete from private.action_rate_limits r where r.key = any (v_free);
    if cardinality(v_accounts) > cardinality(v_free) then
      v_report := v_report || jsonb_build_object('item', 'Contas de login que ficam',
        'affected', cardinality(v_accounts) - cardinality(v_free), 'note', 'Outro cadastro usa a mesma conta, ou há convite aberto em outra academia.');
    end if;
    if cardinality(v_free) > 0 then
      v_report := v_report || jsonb_build_object('item', 'Falta: contas de login', 'affected', cardinality(v_free),
        'note', 'Passo 3 do arquivo, com estes ids: ' || array_to_string(v_free, ','));
    end if;
    for v_folder in
      select o.bucket_id, count(*) as files from storage.objects o
      where o.name like p_academy_id || '/%'
      group by o.bucket_id order by o.bucket_id
    loop
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: arquivos', 'affected', v_folder.files,
        'note', 'Em Storage, ' || v_folder.bucket_id || ', apague a pasta ' || p_academy_id || '.');
    end loop;

    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_confirm_slug is null then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  v_report := jsonb_build_array(jsonb_build_object(
    'item', case when p_confirm_slug is null then 'Prévia: nada foi gravado' else 'Gravado' end, 'affected', v_total,
    'note', v_academy.name || ', endereço ' || v_academy.slug || case when p_confirm_slug is null
      then '. Confira se é a academia certa e se o dono já baixou os dados.'
      else '. Guarde este resultado até terminar o que falta.' end)) || v_report;
  return query
  select r.value ->> 'item', (r.value ->> 'affected')::bigint, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.value ->> 'item' like 'Falta%', r.position;
end;
$$;
