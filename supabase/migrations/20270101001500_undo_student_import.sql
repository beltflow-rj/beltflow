-- =============================================================================
-- BeltFlow — Sprint 11b: desfazer uma importação de planilha (D-S11-4 e D-S11-5)
--
-- Coluna ligada ao lugar errado em 100 alunos se consertava ficha por ficha. Agora o dono e o administrador
-- desfazem a importação inteira em até 7 dias, com prévia. Só sai o aluno criado por ela que ninguém usou
-- ainda; quem tem presença, mensalidade, faixa confirmada, foto, observação, campeonato, portal ou ficha
-- corrigida à mão fica, com o motivo.
--
-- De quais alunos é a importação: não há tabela nova. A gravação é uma transação só, então o aluno, o evento
-- de nascimento ("Importação de planilha") e o registro da importação têm o mesmo instante. Por isso vale
-- também para as importações de antes desta migration.
--
-- Turma e plano que vieram de uma planilha não contam como uso: reenviá-la os completa. O que alguém ligou à mão
-- conta, porque a planilha não traria de volta (o administrador nem tem permissão de ligar plano). Prende também
-- o que nasce deles: a presença e a mensalidade (inclusive a cancelada). Quem já existia e só foi completado não
-- volta atrás. O número de matrícula não é reaproveitado. O Histórico guarda as cópias, como em toda exclusão.
--
-- Travas, na ordem de import_students: importação da academia, mensalidades, fichas em ordem de id e
-- responsáveis em ordem de id, avisos. As fichas vão com SKIP LOCKED: quem está sendo usado neste instante (alguém
-- marcando presença, por exemplo) fica, em vez de esperar e abrir caminho para um impasse. Depois da trava,
-- nenhuma linha nova consegue apontar para a ficha.
--
-- Quem confirma manda os alunos que viu na prévia: se a lista cresceu nesse meio-tempo, nada é apagado.
--
-- Não destrutiva: três colunas novas, índices, a guarda e a frase do Histórico recriadas, uma função nova.
-- =============================================================================

alter table public.student_imports
  add column undone_at timestamptz,
  add column undone_by uuid references public.profiles (id) on delete set null,
  add column undone_count integer not null default 0,
  add constraint student_imports_undone check (
    undone_count between 0 and created_count + inactive_minor_count and (undone_count > 0) = (undone_at is not null));

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('student_imports', 'undone_at', 'Desfeita em', false, false, 'datetime', null),
  ('student_imports', 'undone_by', 'Desfeita por', false, false, 'text', null),
  ('student_imports', 'undone_count', 'Alunos apagados ao desfazer', true, true, 'number', null);

-- O registro continua imutável. Muda só quem o assina, quando a conta é apagada, e o que diz do desfazer,
-- dentro da função (a contagem nunca diminui).
create or replace function private.student_imports_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.created_by is null or new.created_by = old.created_by)
     and (new.undone_by is null or new.undone_by is not distinct from old.undone_by)
     and (to_jsonb(new) - 'created_by' - 'undone_by') = (to_jsonb(old) - 'created_by' - 'undone_by') then
    return new;
  end if;
  if current_setting('beltflow.undo_import', true) = old.id::text and new.undone_count > old.undone_count
     and (to_jsonb(new) - 'undone_at' - 'undone_by' - 'undone_count')
       = (to_jsonb(old) - 'undone_at' - 'undone_by' - 'undone_count') then
    return new;
  end if;
  raise exception 'immutable_record';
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

-- Apagar um aluno confere cada tabela que aponta para ele. Sem estes índices, cada um dos até 1.000 lia a tabela
-- inteira, de todas as academias.
create index class_enrollments_student_all_idx on public.class_enrollments (student_id);
create index portal_invitations_student_idx on public.portal_invitations (student_id) where student_id is not null;
create index portal_invitations_guardian_idx on public.portal_invitations (guardian_id) where guardian_id is not null;

create function public.undo_student_import(p_academy_id uuid, p_import_id uuid, p_commit boolean default false,
                                           p_confirmed uuid[] default null)
returns table(student_id uuid, full_name text, registration_number integer, outcome text, reason text)
language plpgsql security definer set search_path = '' set enable_seqscan = off
as $$
#variable_conflict use_column
declare
  v_commit boolean := coalesce(p_commit, false);
  v_import public.student_imports;
  v_ids uuid[];
  v_free uuid[];
  v_gone uuid[];
  v_guardians uuid[];
  v_free_guardians uuid[];
  v_relinked uuid[];
  v_rows jsonb;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_commit then
    perform pg_advisory_xact_lock(hashtext('beltflow.import_students'), hashtext(p_academy_id::text));
    perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
  end if;
  select * into v_import from public.student_imports i where i.id = p_import_id and i.academy_id = p_academy_id;
  if not found then raise exception 'not_found'; end if;
  if v_import.created_at <= now() - interval '7 days' then raise exception 'import_undo_expired'; end if;

  select coalesce(array_agg(s.id order by s.id), '{}') into v_ids
  from public.students s
  where s.academy_id = p_academy_id
    and exists (select 1 from public.student_status_events e
                where e.student_id = s.id and e.from_status is null and e.reason = 'Importação de planilha'
                  and e.changed_at = v_import.created_at);
  -- Os responsáveis destes alunos que nasceram de uma planilha, desta ou de outra: sem mais nenhum aluno, saem
  -- junto. O cadastrado à mão nunca sai.
  select coalesce(array_agg(g.id order by g.id), '{}') into v_guardians
  from public.guardians g
  where g.academy_id = p_academy_id
    and exists (select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = g.created_at)
    and exists (select 1 from public.student_guardians k where k.guardian_id = g.id and k.student_id = any (v_ids));
  v_free := v_ids;
  v_free_guardians := v_guardians;
  if v_commit then
    select coalesce(array_agg(l.id), '{}') into v_free
    from (select s.id from public.students s where s.id = any (v_ids) order by s.id for update skip locked) l;
    select coalesce(array_agg(l.id), '{}') into v_free_guardians
    from (select g.id from public.guardians g where g.id = any (v_guardians) order by g.id for update skip locked) l;
    -- Um contato que está sendo registrado agora termina antes, e a consulta de baixo o enxerga.
    perform 1 from public.alerts a where a.academy_id = p_academy_id and a.student_id = any (v_free) order by a.id for update;
  end if;
  -- Parentesco corrigido, vínculo conferido ou desfeito: só o Histórico conta, porque a ficha não muda.
  select coalesce(array_agg(distinct (l.old_data ->> 'student_id')::uuid), '{}') into v_relinked
  from public.audit_logs l
  where l.academy_id = p_academy_id and l.created_at >= v_import.created_at
    and l.entity = 'student_guardians' and l.action in ('update', 'delete');

  -- Uma consulta nova depois da trava: enxerga o que terminou de ser gravado enquanto ela era pedida.
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.full_name, 'number', x.registration_number,
                                               'reason', x.why)), '[]')
  into v_rows
  from (
    select s.id, s.full_name, s.registration_number, case
      when not s.id = any (v_free)
        or exists (select 1 from public.student_guardians k
                   where k.student_id = s.id and k.guardian_id = any (v_guardians) and not k.guardian_id = any (v_free_guardians))
        then 'busy'
      when s.archived_at is not null then 'archived'
      when exists (select 1 from public.attendance a where a.student_id = s.id) then 'attendance'
      when exists (select 1 from public.invoices v where v.student_id = s.id) then 'finance'
      when exists (select 1 from public.graduations g where g.student_id = s.id)
        or exists (select 1 from public.student_ranks r where r.student_id = s.id) then 'graduation'
      when s.photo_path is not null then 'photo'
      when s.profile_id is not null
        or exists (select 1 from public.portal_invitations p where p.student_id = s.id)
        -- Apagar o vínculo revogaria o convite do responsável, mesmo o de quem tem outro filho aqui.
        or exists (select 1 from public.student_guardians k join public.portal_invitations p on p.guardian_id = k.guardian_id
                   where k.student_id = s.id and (k.guardian_id = any (v_guardians) or (p.accepted_at is null and p.revoked_at is null)))
        then 'portal'
      when exists (select 1 from public.competition_entries c where c.student_id = s.id) then 'championship'
      when exists (select 1 from public.student_notes n where n.student_id = s.id) then 'note'
      when exists (select 1 from public.leads l where l.converted_student_id = s.id) then 'lead'
      when exists (select 1 from public.alerts a join public.alert_events e on e.alert_id = a.id
                   where a.academy_id = p_academy_id and a.student_id = s.id and e.actor_id is not null) then 'contact'
      when s.updated_at <> s.created_at
        or exists (select 1 from public.student_status_events e
                   where e.student_id = s.id and e.changed_at <> v_import.created_at)
        or exists (select 1 from public.student_guardians g
                   where g.student_id = s.id and g.linked_at <> v_import.created_at)
        or s.id = any (v_relinked)
        or exists (select 1 from public.student_guardians k join public.guardians g on g.id = k.guardian_id
                   where k.student_id = s.id and g.id = any (v_guardians) and g.updated_at <> g.created_at)
        -- Turma ou plano ligado, encerrado ou anulado por alguém, e não por uma planilha.
        or exists (select 1 from public.class_enrollments e
                   where e.student_id = s.id and (e.ends_on is not null or not exists (
                     select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = e.created_at)))
        or exists (select 1 from public.student_subscriptions u
                   where u.student_id = s.id and (u.ends_on is not null or u.voided_at is not null or not exists (
                     select 1 from public.student_imports i where i.academy_id = p_academy_id and i.created_at = u.created_at)))
        then 'edited'
      end as why
    from public.students s where s.id = any (v_ids)
  ) x;

  if v_commit then
    select coalesce(array_agg((r.value ->> 'id')::uuid), '{}') into v_gone
    from jsonb_array_elements(v_rows) as r(value) where r.value ->> 'reason' is null;
    if not v_gone <@ coalesce(p_confirmed, '{}') then raise exception 'import_undo_changed'; end if;
    if cardinality(v_gone) > 0 then
      -- O que o sistema fez sozinho com estes alunos (avisos) e o que a planilha trouxe (turma e plano).
      delete from public.alerts a where a.academy_id = p_academy_id and a.student_id = any (v_gone);
      delete from public.class_enrollments e where e.academy_id = p_academy_id and e.student_id = any (v_gone);
      delete from public.student_subscriptions u where u.academy_id = p_academy_id and u.student_id = any (v_gone);
      -- Vínculo, evento de nascimento e datas da faixa saem com a ficha.
      delete from public.students s where s.academy_id = p_academy_id and s.id = any (v_gone);
      -- O responsável criado junto, se não sobrou nenhum aluno dele.
      delete from public.guardians g
      where g.id = any (v_guardians) and not exists (select 1 from public.student_guardians k where k.guardian_id = g.id);

      perform set_config('beltflow.undo_import', p_import_id::text, true);
      update public.student_imports i
      set undone_at = now(), undone_by = (select auth.uid()), undone_count = i.undone_count + cardinality(v_gone)
      where i.id = p_import_id;
      perform set_config('beltflow.undo_import', '', true);
    end if;
  end if;

  return query
    select (r.value ->> 'id')::uuid, r.value ->> 'name', (r.value ->> 'number')::integer,
           case when r.value ->> 'reason' is null then 'remove' else 'keep' end, r.value ->> 'reason'
    from jsonb_array_elements(v_rows) as r(value)
    order by r.value ->> 'reason' is null, r.value ->> 'name', (r.value ->> 'number')::integer;
end;
$$;
comment on function public.undo_student_import(uuid, uuid, boolean, uuid[]) is
  'Desfaz uma importação de planilha em até 7 dias (dono e administrador). Sem p_commit nada é gravado; com ele, '
  'p_confirmed são os alunos que a pessoa viu sair na prévia. '
  'outcome: remove (sai) ou keep (fica, com reason: attendance, finance, graduation, photo, portal, championship, '
  'note, lead, contact, edited, archived ou busy).';

revoke execute on function public.undo_student_import(uuid, uuid, boolean, uuid[]) from public, anon;
grant execute on function public.undo_student_import(uuid, uuid, boolean, uuid[]) to authenticated;
