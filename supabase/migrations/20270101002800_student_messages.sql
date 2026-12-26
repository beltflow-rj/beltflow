-- =============================================================================
-- BeltFlow — Sprint 20c: o recado para o aluno (docs/sprints/SPRINT_20_PLAN.md, item 10; contrato
-- docs/sprints/sprint-20/CONTRACT_20B.md)
--
-- Dono, administrador e professor escrevem um recado a UM aluno; quem lê no portal é o próprio aluno adulto ou o
-- responsável legal conferido do menor. Fica separado de student_notes, que é da equipe: nenhuma função daqui a lê.
-- Não há edição: o recado é retirado e, se for o caso, escrito de novo.
--
-- Não destrutiva: duas tabelas e funções novas. A exportação, as exclusões, o desfazer da importação e as frases do
-- Histórico ganham a tabela no corpo EM VIGOR (private.patch_function): esta migration não desfaz o que outra acrescentou.
-- =============================================================================

create table public.student_messages (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies (id) on delete restrict,
  student_id    uuid not null,
  body          text not null,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  withdrawn_at  timestamptz,
  withdrawn_by  uuid references public.profiles (id) on delete set null,
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade,
  -- A quebra de linha é o único caractere de controle aceito.
  constraint student_messages_body check (body = btrim(body, E' \n') and char_length(body) between 1 and 500
    and not private.has_unsafe_text(translate(body, E'\n', ''), false))
);
comment on table public.student_messages is
  'Recado da equipe para o aluno (Sprint 20c). SELECT de dono, admin e professor; escrita só por send_student_message e '
  'withdraw_student_message; o portal lê só por portal_student_messages. Não tem relação com student_notes.';
create index student_messages_student_idx on public.student_messages (student_id, created_at desc);
create index student_messages_recent_idx on public.student_messages (academy_id, created_at);

-- Quem estava em "Quem vai ler" na hora do envio. Só eles leem: o segundo responsável conferido depois, ou o aluno que fez 18
-- anos, não vê o que foi escrito para outra pessoa. Perdeu o vínculo, deixa de ler: a regra do portal continua valendo junto.
create table public.student_message_recipients (
  academy_id  uuid not null references public.academies (id) on delete restrict,
  message_id  uuid not null references public.student_messages (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  primary key (message_id, user_id)
);
comment on table public.student_message_recipients is
  'As contas que podem ler cada recado, gravadas no envio (Sprint 20c). Fechada para a API: só send_student_message grava, e '
  'só portal_student_messages, os avisos e a exportação leem.';
create index student_message_recipients_user_idx on public.student_message_recipients (user_id);
create index student_message_recipients_academy_idx on public.student_message_recipients (academy_id);
alter table public.student_message_recipients enable row level security;
revoke all on public.student_message_recipients from public, anon, authenticated, service_role;

create trigger student_messages_audit after insert or update or delete on public.student_messages
  for each row execute function private.audit_row();

alter table public.student_messages enable row level security;
revoke all on public.student_messages from public, anon, authenticated, service_role;
grant select on public.student_messages to authenticated;
create policy student_messages_select on public.student_messages for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

alter table private.action_rate_limits drop constraint action_rate_limits_bucket;
alter table private.action_rate_limits add constraint action_rate_limits_bucket check (bucket in (
  'student_import', 'student_import_preview', 'data_export', 'support_message', 'invitation', 'open_invoice_search',
  'student_message', 'push_device'));

-- -----------------------------------------------------------------------------
-- Quem lê por cada aluno: a regra de private.portal_can_see_student, para todas as contas de uma vez. O pgTAP 76 compara
-- as duas, conta por conta. p_student_id nulo: a academia inteira.
-- -----------------------------------------------------------------------------
create function private.portal_readers(p_academy_id uuid, p_student_id uuid default null)
returns table (student_id uuid, user_id uuid, relation text, reader_name text, opted_out boolean)
language sql stable security definer set search_path = ''
as $$
  with t as (select private.today_in(p_academy_id) as today), s as (
    select s.id, s.profile_id, s.full_name, s.contact_opt_out, private.is_minor_on(s.birth_date, t.today) as minor
    from public.students s cross join t
    where s.academy_id = p_academy_id and (p_student_id is null or s.id = p_student_id)
      and s.archived_at is null and s.status <> 'cancelled'
  )
  select s.id, s.profile_id, 'self', s.full_name, s.contact_opt_out
  from s where not s.minor and s.profile_id is not null
  union all
  -- Dois cadastros de responsável com a mesma conta contam uma vez.
  select s.id, g.profile_id, 'guardian', min(g.full_name), s.contact_opt_out or bool_or(g.contact_opt_out)
  from s
  join public.student_guardians sg on sg.student_id = s.id and sg.academy_id = p_academy_id
    and sg.is_legal_guardian and sg.verified_at is not null
  join public.guardians g on g.id = sg.guardian_id and g.academy_id = p_academy_id and g.profile_id is not null
    and sg.verified_by is distinct from g.profile_id
  where s.minor
  group by s.id, g.profile_id, s.contact_opt_out;
$$;

-- -----------------------------------------------------------------------------
-- Escrever e retirar
-- -----------------------------------------------------------------------------
create function public.send_student_message(p_student_id uuid, p_body text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_id uuid;
  v_tz text;
  -- O navegador manda a quebra de linha do formulário como CR+LF. A tabulação, de quem colou de uma planilha, vira espaço.
  v_body text := btrim(replace(replace(p_body, E'\r\n', E'\n'), E'\t', ' '), E' \n');
begin
  select * into v_s from public.students s where s.id = p_student_id;
  -- O aluno de outra academia e o que não existe dão a mesma resposta.
  if not found or not private.is_academy_member(v_s.academy_id) then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  -- Um de cada vez por aluno: o repetido e o limite são contados aqui.
  perform 1 from public.students s where s.id = v_s.id for no key update;

  select m.id into v_id from public.student_messages m
  where m.student_id = v_s.id and m.created_by = (select auth.uid()) and m.body = v_body and m.withdrawn_at is null
    and m.created_at > now() - interval '10 minutes'
  order by m.created_at desc limit 1;
  if found then return v_id; end if;

  if not exists (select 1 from private.portal_readers(v_s.academy_id, v_s.id)) then
    raise exception 'student_message_no_reader';
  end if;
  v_tz := private.academy_timezone(v_s.academy_id);
  -- Os retirados também contam: retirar não abre espaço para mandar mais.
  if (select count(*) from public.student_messages m
      where m.student_id = v_s.id
        and m.created_at >= private.today_in(v_s.academy_id)::timestamp at time zone v_tz) >= 5 then
    raise exception 'student_message_limit';
  end if;
  perform private.consume_rate_limit('student_message', (select auth.uid()), 60, interval '1 hour');
  begin
    insert into public.student_messages (academy_id, student_id, body, created_by)
    values (v_s.academy_id, v_s.id, v_body, (select auth.uid()))
    returning id into v_id;
  exception when check_violation or not_null_violation then
    raise exception 'student_message_invalid';
  end;
  insert into public.student_message_recipients (academy_id, message_id, user_id)
  select v_s.academy_id, v_id, r.user_id from private.portal_readers(v_s.academy_id, v_s.id) r;
  return v_id;
end;
$$;

-- Some do portal na hora. Repetir não é erro. O professor retira só o que ele mesmo escreveu.
create function public.withdraw_student_message(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_m public.student_messages;
  v_role public.academy_role;
begin
  select * into v_m from public.student_messages m where m.id = p_id;
  if not found or not private.is_academy_member(v_m.academy_id) then raise exception 'not_found'; end if;
  v_role := private.require_role(v_m.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and v_m.created_by is distinct from (select auth.uid()) then raise exception 'forbidden'; end if;
  update public.student_messages m set withdrawn_at = now(), withdrawn_by = (select auth.uid())
  where m.id = v_m.id and m.withdrawn_at is null;
end;
$$;

create function public.portal_student_messages(p_academy_slug text, p_student_id uuid)
returns table (id uuid, body text, author_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
begin
  return query
    select m.id, m.body, nullif(btrim(p.full_name), ''), m.created_at
    from public.student_messages m
    left join public.profiles p on p.id = m.created_by
    where m.academy_id = v_academy and m.student_id = p_student_id and m.withdrawn_at is null
      and exists (select 1 from public.student_message_recipients c where c.message_id = m.id and c.user_id = (select auth.uid()))
    order by m.created_at desc, m.id
    limit 50;
end;
$$;

-- -----------------------------------------------------------------------------
-- Histórico
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('student_messages', 'students', 'Recado para o aluno', 'um recado para um aluno');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('student_messages', 'id', 'Identificador', false, false, 'text', null),
  ('student_messages', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_messages', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_messages', 'body', 'Texto', false, true, 'text', null),
  ('student_messages', 'created_by', 'Escrito por', false, false, 'text', null),
  ('student_messages', 'created_at', 'Enviado em', true, false, 'datetime', null),
  ('student_messages', 'withdrawn_at', 'Retirado em', true, true, 'datetime', null),
  ('student_messages', 'withdrawn_by', 'Retirado por', false, false, 'text', null);

-- Troca um trecho do corpo em vigor de uma função, que tem de existir uma vez só. Assim a ordem dos merges não importa.
create function private.patch_function(p_function regprocedure, p_from text, p_to text)
returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_old text := replace(pg_catalog.pg_get_functiondef(p_function), E'\r\n', E'\n');
begin
  if (length(v_old) - length(replace(v_old, p_from, ''))) <> length(p_from) then
    raise exception using message = p_function || ': o trecho a trocar mudou de forma: ' || p_from;
  end if;
  execute replace(v_old, p_from, p_to);
end;
$$;
revoke all on function private.patch_function(regprocedure, text, text) from public, anon, authenticated, service_role;

do $do$
begin
  perform private.patch_function('private.audit_subject(uuid, text, jsonb)',
    'when p_entity in (''student_guardians'', ''attendance'',', 'when p_entity in (''student_messages'', ''student_guardians'', ''attendance'',');
  perform private.patch_function('private.audit_action_text(text, text, jsonb, jsonb)',
    'when ''student_planned_absences'' then', $p$when 'student_messages' then
      if p_action = 'insert' then return 'mandou um recado para um aluno'; end if;
      if p_action = 'update' and (p_old ->> 'withdrawn_at') is null and (p_new ->> 'withdrawn_at') is not null then
        return 'retirou um recado para um aluno';
      end if;
    when 'student_planned_absences' then$p$);
  perform private.patch_function('public.export_academy_data(uuid)',
    '''student_planned_absences'', (', $p$'student_messages', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'student_name', s.full_name, 'body', m.body,
        'reader_names', (select coalesce(jsonb_agg(distinct n.name order by n.name), '[]'::jsonb)
                         from public.student_message_recipients c
                         cross join lateral (
                           select x.full_name from public.students x where x.academy_id = p_academy_id and x.profile_id = c.user_id
                           union all
                           select g.full_name from public.guardians g where g.academy_id = p_academy_id and g.profile_id = c.user_id) n (name)
                         where c.message_id = m.id),
        'created_at', m.created_at, 'withdrawn_at', m.withdrawn_at,
        'student_id', m.student_id, 'id', m.id)
        order by m.created_at, m.id), '[]'::jsonb)
      from public.student_messages m
      join public.students s on s.id = m.student_id and s.academy_id = p_academy_id
      where m.academy_id = p_academy_id),
    'student_planned_absences', ($p$);
  perform private.patch_function('private.erase_academy(uuid, text)',
    '''portal_invitations'', ''alert_events''', '''student_message_recipients'', ''student_messages'', ''portal_invitations'', ''alert_events''');
  perform private.patch_function('private.erase_student(uuid, boolean)',
    '-- A tabela é da Sprint 10d: pode não existir neste banco.', $p$delete from public.student_messages m where m.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Recados para o aluno', 'affected', v_n);

    -- A tabela é da Sprint 10d: pode não existir neste banco.$p$);
  perform private.patch_function('public.undo_student_import(uuid, uuid, boolean, uuid[])',
    'when exists (select 1 from public.student_notes n where n.student_id = s.id) then ''note''',
    'when exists (select 1 from public.student_notes n where n.student_id = s.id)
        or exists (select 1 from public.student_messages m where m.student_id = s.id) then ''note''');
end
$do$;

revoke all on function private.portal_readers(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.send_student_message(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.send_student_message(uuid, text) to authenticated;
revoke all on function public.withdraw_student_message(uuid) from public, anon, authenticated, service_role;
grant execute on function public.withdraw_student_message(uuid) to authenticated;
revoke all on function public.portal_student_messages(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.portal_student_messages(text, uuid) to authenticated;
