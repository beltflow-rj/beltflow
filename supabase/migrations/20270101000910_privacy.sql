-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): apagar os dados de quem pede
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "privacidade".
--
-- 1. Exclusão a pedido do titular (LGPD). Os termos do portal dizem "para pedir exclusão, fale com a
--    academia", e não havia como atender: o aluno só se arquiva, e o nome e os textos dele ficam em
--    registros que não se apagam (graduação, certificado, pagamento, situação) e nas cópias do Histórico
--    de alterações. Agora:
--      private.erase_student(p_student_id, p_commit)    o aluno e o que só existia por causa dele;
--      private.erase_guardian(p_guardian_id, p_commit)  o responsável sem nenhum aluno vinculado.
--    Só o operador roda, pelo SQL Editor (supabase/production/03_erase_student.sql): nenhum papel da API
--    tem execute, nem a chave de serviço. Sem p_commit = true, fazem tudo, contam e desfazem: é a prévia.
--      - Some o que identifica a pessoa. Ficam os fatos da academia sem nome (aulas, faixas, valores),
--        para a frequência, os Resultados e as contas dos meses passados não mudarem.
--      - Onde o banco exige um texto (motivo junto da data de anulação, cancelamento ou estorno), entra
--        "Removido a pedido": apagar os dois faria o cancelado voltar a valer.
--      - A categoria de peso do campeonato também é texto livre e obrigatório, e o índice único não deixa
--        repetir: vira "Removido a pedido", "Removido a pedido 2"...
--      - Registro imutável: a marca da transação beltflow.privacy_erasure, como a que já apaga as notas
--        dos avisos (beltflow.alert_note_purge). Com ela ligada, cada guarda aceita SÓ a saída dos textos;
--        outra coluna e DELETE continuam recusados. A marca desliga antes de a função sair, e um erro no
--        meio a desfaz com o resto. session_replication_role não serve: desliga também as chaves
--        estrangeiras.
--      - Certificado que ainda vale é cancelado, sem autor: quem apaga é o operador, que não tem conta na
--        academia, e pôr o nome de outra pessoa seria falso. Por isso revoked_by passa a poder ser nulo num
--        certificado cancelado (o app já mostra o cancelamento sem o nome).
--      - O Histórico é limpo por último: os gatilhos acabaram de copiar para lá o que saiu. Fica quem,
--        quando e o quê; saem os campos que a tela não mostra e os que saíram da ficha. Uma linha nova, sem
--        conteúdo, registra a exclusão.
--      - Fora do alcance do SQL, e a função lista: o arquivo da foto no Storage e a conta de login.
--      - O aluno removido não volta a pedir certificado: sai de Ações, da tela Certificados e da emissão.
-- 2. Interessado que virou aluno. O nome e o contato saíam na conversão; as notas, os resultados de
--    contato e as notas do aviso ficavam para sempre, porque o prazo de 180 dias pula o convertido. Agora
--    saem na conversão, e os que já viraram são limpos aqui uma vez. A nota escrita no aviso entre a
--    conversão e o fechamento dele sai na rotina diária.
-- 3. Código do IP do formulário do site. Só saía quando chegava outro pedido; num site parado, ficava.
--    Agora a rotina diária apaga os contadores que não servem mais para nenhum limite (25 horas).
--
-- As funções recriadas partem do corpo em vigor e mantêm os grants. Não destrutiva para o que já está
-- gravado, fora as notas dos interessados que já viraram alunos (item 2).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Guardas: o que a exclusão a pedido pode mudar num registro imutável
-- -----------------------------------------------------------------------------
-- O texto saiu, ou deu lugar ao texto fixo (nunca aparece onde não havia texto).
create function private.is_erased_text(p_old text, p_new text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_new is null or (p_old is not null and p_new = 'Removido a pedido');
$$;

create or replace function private.graduations_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  -- Exclusão a pedido (private.erase_student): só saem os textos.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['justification', 'notes', 'void_reason'])
         = (to_jsonb(old) - array['justification', 'notes', 'void_reason'])
       and new.notes is null
       and private.is_erased_text(old.justification, new.justification)
       and private.is_erased_text(old.void_reason, new.void_reason) then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.voided_at is not null then raise exception 'immutable_record'; end if;
  if new.voided_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['voided_by', 'voided_at', 'void_reason', 'voider_name'])
     is distinct from (to_jsonb(old) - array['voided_by', 'voided_at', 'void_reason', 'voider_name']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

-- Cancelado sem autor: só pela exclusão a pedido (revoke_certificate e void_graduation gravam quem foi).
alter table public.certificates
  drop constraint certificates_revocation_consistency,
  add constraint certificates_revocation_consistency check (
    (revoked_at is null and revoked_by is null and revocation_reason is null)
    or (revoked_at is not null and revocation_reason is not null));

create or replace function private.certificates_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  -- Exclusão a pedido (private.erase_student): sai o nome da cópia do dia e o motivo; o que valia fica
  -- cancelado, sem autor.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['snapshot', 'revoked_at', 'revocation_reason'])
         = (to_jsonb(old) - array['snapshot', 'revoked_at', 'revocation_reason'])
       and new.snapshot = jsonb_set(old.snapshot, '{student_name}', '"Aluno removido a pedido"')
       and new.revoked_at is not null and new.revoked_at = coalesce(old.revoked_at, new.revoked_at)
       and new.revocation_reason = 'Removido a pedido' then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.revoked_at is not null or new.revoked_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['revoked_by', 'revoked_at', 'revocation_reason'])
     is distinct from (to_jsonb(old) - array['revoked_by', 'revoked_at', 'revocation_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

create or replace function private.payments_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  -- Exclusão a pedido (private.erase_student): só saem a referência e o motivo do estorno.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['reference', 'reversal_reason']) = (to_jsonb(old) - array['reference', 'reversal_reason'])
       and new.reference is null
       and private.is_erased_text(old.reversal_reason, new.reversal_reason) then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.reversed_at is not null or new.reversed_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['reversed_by', 'reversed_at', 'reversal_reason'])
     is distinct from (to_jsonb(old) - array['reversed_by', 'reversed_at', 'reversal_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

create or replace function private.student_status_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    raise exception 'immutable_record';
  end if;
  if new.changed_by is null and old.changed_by is not null
     and (to_jsonb(new) - 'changed_by') = (to_jsonb(old) - 'changed_by') then
    return new;
  end if;
  -- Exclusão a pedido (private.erase_student): só sai o motivo.
  if current_setting('beltflow.privacy_erasure', true) = 'on' and new.reason is null
     and (to_jsonb(new) - 'reason') = (to_jsonb(old) - 'reason') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;

create or replace function private.alert_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    if new.actor_id is null and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then return new; end if;
  end if;
  if tg_op = 'UPDATE' and current_setting('beltflow.alert_note_purge', true) = 'on'
     and (new.note is null or new.note = 'Nota apagada com os dados do interessado.')
     and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then
    return new;
  end if;
  -- Exclusão a pedido (private.erase_student): só sai a nota.
  if tg_op = 'UPDATE' and current_setting('beltflow.privacy_erasure', true) = 'on'
     and private.is_erased_text(old.note, new.note)
     and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Histórico de alterações e conta de login de quem saiu
-- -----------------------------------------------------------------------------
-- A linha do Histórico sem o que identifica: fica só o que a tela mostra com o valor
-- (private.audit_field_map, show_value), menos o que também saiu da ficha.
create function private.audit_without_personal_data(p_entity text, p_data jsonb)
returns jsonb
language sql stable set search_path = ''
as $$
  select case when p_data is not null then coalesce((
    select jsonb_object_agg(d.key, d.value)
    from jsonb_each(p_data) d
    join private.audit_field_map m on m.entity = p_entity and m.column_name = d.key and m.show_value
    where p_entity <> 'student_declared_belt_dates'
      and (p_entity, d.key) not in (('students', 'declared_belt'), ('students', 'declared_degree'),
                                    ('competition_entries', 'weight_division'))), '{}'::jsonb) end;
$$;

-- Limpa as linhas dadas e devolve quantas mudaram.
create function private.erase_audit_rows(p_ids bigint[])
returns integer
language sql volatile set search_path = ''
as $$
  with clean as (
    select l.id, private.audit_without_personal_data(l.entity, l.old_data) as old_data,
           private.audit_without_personal_data(l.entity, l.new_data) as new_data
    from public.audit_logs l
    where l.id = any (p_ids)
  ), done as (
    update public.audit_logs l set old_data = c.old_data, new_data = c.new_data
    from clean c
    where l.id = c.id and (l.old_data, l.new_data) is distinct from (c.old_data, c.new_data)
    returning l.id
  )
  select count(*)::integer from done;
$$;

-- Quantos cadastros usam a conta (aluno, responsável, equipe, Super Admin), em qualquer academia.
create function private.account_uses(p_profile_id uuid)
returns integer
language sql stable set search_path = ''
as $$
  select ((select count(*) from public.students s where s.profile_id = p_profile_id)
        + (select count(*) from public.guardians g where g.profile_id = p_profile_id)
        + (select count(*) from public.academy_memberships m where m.user_id = p_profile_id)
        + (select count(*) from public.platform_admins a where a.user_id = p_profile_id))::integer;
$$;

-- As contas de quem saiu, já sem cadastro nem convite: tira o nome da que ninguém mais usa e devolve o que
-- falta fazer no painel (o SQL não apaga login).
create function private.erase_accounts(p_academy_id uuid, p_profile_ids uuid[])
returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_report jsonb := jsonb_build_array();
  v_nobody uuid;
  v_id uuid;
  v_n integer;
begin
  foreach v_id in array p_profile_ids loop
    -- Sem vínculo e sem convite na academia, o Histórico chamaria a pessoa de "Equipe BeltFlow". Com o id de
    -- ninguém, o que ela mesma fez no portal aparece como "Conta removida".
    if not exists (select 1 from public.academy_memberships m where m.academy_id = p_academy_id and m.user_id = v_id)
       and not exists (select 1 from public.portal_invitations i where i.academy_id = p_academy_id and i.accepted_by = v_id) then
      v_nobody := gen_random_uuid();
      update public.audit_logs l set actor_id = v_nobody where l.academy_id = p_academy_id and l.actor_id = v_id;
    end if;
    if private.account_uses(v_id) > 0 then
      v_report := v_report || jsonb_build_object('item', 'Conta de login', 'affected', 0,
        'note', 'Fica: outro cadastro usa a conta ' || v_id || '.');
    else
      update public.profiles p set full_name = '' where p.id = v_id and p.full_name <> '';
      get diagnostics v_n = row_count;
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: conta de login', 'affected', v_n,
        'note', 'O nome saiu. Em Authentication, Users, apague a conta ' || v_id || '.');
    end if;
  end loop;
  return v_report;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Apagar o responsável que não está vinculado a nenhum aluno
-- -----------------------------------------------------------------------------
create function private.erase_guardian(p_guardian_id uuid, p_commit boolean default false)
returns table (item text, affected integer, note text)
language plpgsql volatile set search_path = ''
as $$
declare
  v_g public.guardians;
  v_accounts uuid[];
  v_report jsonb;
begin
  select * into v_g from public.guardians g where g.id = p_guardian_id for update;
  if not found then
    raise exception using message = 'Nenhum responsável com este id. Ele já saiu, ou o id está errado.';
  end if;
  if exists (select 1 from public.student_guardians sg where sg.guardian_id = v_g.id) then
    raise exception using message = 'Este responsável está vinculado a um aluno. Desfaça o vínculo na ficha do aluno, ou apague o aluno, e rode de novo.';
  end if;

  begin
    v_accounts := array(
      select v_g.profile_id where v_g.profile_id is not null
      union
      select i.accepted_by from public.portal_invitations i where i.guardian_id = v_g.id and i.accepted_by is not null);
    -- Os convites dele vão junto (on delete cascade).
    delete from public.guardians g where g.id = v_g.id;
    v_report := jsonb_build_array(jsonb_build_object('item', 'Responsável', 'affected', 1,
      'note', case when p_commit then 'Apagado: ' || v_g.id || '.'
                   else 'Prévia: nada foi gravado. ' || v_g.full_name || '. Confira se é a pessoa certa.' end));
    v_report := v_report || private.erase_accounts(v_g.academy_id, v_accounts);
    -- Por último: o gatilho acabou de copiar para o Histórico o que saiu.
    v_report := v_report || jsonb_build_object('item', 'Histórico de alterações do responsável', 'affected',
      private.erase_audit_rows(array(
        select l.id from public.audit_logs l
        where l.academy_id = v_g.academy_id
          and ((l.entity = 'guardians' and l.entity_id = v_g.id::text)
               or coalesce(l.new_data, l.old_data) ->> 'guardian_id' = v_g.id::text))));
    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_commit is not true then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  return query
  select r.value ->> 'item', (r.value ->> 'affected')::integer, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.position;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Apagar os dados de um aluno
-- -----------------------------------------------------------------------------
create function private.erase_student(p_student_id uuid, p_commit boolean default false)
returns table (item text, affected integer, note text)
language plpgsql volatile set search_path = ''
as $$
declare
  v_s public.students;
  v_academy text;
  v_accounts uuid[];
  v_guardians uuid[];
  v_unlinked uuid[];
  v_guardian record;
  v_who text;
  v_entries text[];
  v_leads uuid[];
  v_photos text;
  v_report jsonb := jsonb_build_array();
  v_n integer;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then
    raise exception using message = 'Nenhum aluno com este id. Copie o id do fim do endereço da ficha dele.';
  end if;
  -- Quem está gravando agora um pagamento, um certificado, um resultado ou a nota de um aviso dele termina antes;
  -- senão, o texto entraria logo depois da limpeza. Sempre em ordem de id. A trava do aluno já segura linha nova.
  perform 1 from public.graduations g where g.student_id = v_s.id order by g.id for update;
  perform 1 from public.invoices i where i.student_id = v_s.id order by i.id for update;
  perform 1 from public.competition_entries e where e.student_id = v_s.id order by e.id for update;
  perform 1 from public.alerts x where x.student_id = v_s.id order by x.id for update;
  perform 1 from public.leads l where l.converted_student_id = v_s.id order by l.id for update;
  select a.name into v_academy from public.academies a where a.id = v_s.academy_id;

  begin
    v_accounts := array(
      select v_s.profile_id where v_s.profile_id is not null
      union
      select i.accepted_by from public.portal_invitations i where i.student_id = v_s.id and i.accepted_by is not null);
    v_guardians := array(select sg.guardian_id from public.student_guardians sg where sg.student_id = v_s.id);
    -- O responsável já desvinculado, que ficou cadastrado sem nenhum aluno: só o Histórico ainda o liga a este
    -- aluno, e a limpeza apaga essa ligação.
    v_unlinked := array(
      select g.id from public.guardians g
      where g.academy_id = v_s.academy_id
        and not exists (select 1 from public.student_guardians sg where sg.guardian_id = g.id)
        and g.id::text in (
          select coalesce(l.new_data, l.old_data) ->> 'guardian_id' from public.audit_logs l
          where l.academy_id = v_s.academy_id and l.entity = 'student_guardians'
            and coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text));
    v_leads := array(select l.id from public.leads l where l.converted_student_id = v_s.id);
    -- O resultado no Histórico só aponta para a inscrição, que pode já ter sido apagada: os ids vêm da tabela e
    -- das linhas dela no próprio Histórico, antes da limpeza.
    v_entries := array(
      select e.id::text from public.competition_entries e where e.student_id = v_s.id
      union
      select l.entity_id from public.audit_logs l
      where l.academy_id = v_s.academy_id and l.entity = 'competition_entries'
        and coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text);

    -- O que some por inteiro.
    delete from public.portal_invitations i where i.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Convites do portal', 'affected', v_n);

    delete from public.student_notes n where n.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Observações', 'affected', v_n);

    -- A tabela é da Sprint 10d: pode não existir neste banco.
    if to_regclass('public.student_declared_belt_dates') is not null then
      execute format('delete from %s d where d.student_id = $1', to_regclass('public.student_declared_belt_dates')::text)
        using v_s.id;
      get diagnostics v_n = row_count;
      v_report := v_report || jsonb_build_object('item', 'Datas de faixa da planilha', 'affected', v_n);
    end if;

    delete from public.student_guardians sg where sg.student_id = v_s.id;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Vínculos com responsáveis', 'affected', v_n);

    -- A ficha. O número de matrícula e a data de matrícula ficam: os Resultados contam por eles.
    update public.students s set
      full_name = 'Aluno removido a pedido', birth_date = '1900-01-01', email = null, phone = null,
      profile_id = null, photo_path = null, declared_belt = null, declared_degree = null,
      status = 'cancelled', archived_at = coalesce(s.archived_at, now()), contact_opt_out = true
    where s.id = v_s.id
      and (s.full_name <> 'Aluno removido a pedido' or s.birth_date <> '1900-01-01' or s.status <> 'cancelled'
           or s.archived_at is null or not s.contact_opt_out
           or coalesce(s.email, s.phone, s.profile_id::text, s.photo_path, s.declared_belt::text) is not null);
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Ficha do aluno', 'affected', v_n);
    if v_s.status <> 'cancelled' then
      insert into public.student_status_events (academy_id, student_id, from_status, to_status)
      values (v_s.academy_id, v_s.id, v_s.status, 'cancelled');
    end if;

    -- O responsável que só existia por causa deste aluno vai junto; os outros ficam, e a função diz por quê. O
    -- nome só aparece na prévia: o resultado de quem gravou fica guardado.
    for v_guardian in
      select g.id, g.full_name, g.profile_id,
             exists (select 1 from public.student_guardians o where o.guardian_id = g.id) as has_student
      from public.guardians g where g.id = any (v_guardians)
      order by g.created_at, g.id
    loop
      v_who := case when p_commit then v_guardian.id::text else v_guardian.full_name || ', ' || v_guardian.id end;
      if v_guardian.has_student then
        v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
          'note', 'Fica, porque tem outro aluno vinculado: ' || v_who || '.');
      elsif private.account_uses(v_guardian.profile_id) > 1 then
        v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
          'note', 'Fica, porque outro cadastro usa a mesma conta: ' || v_who
            || '. Se ele também pediu para sair, rode private.erase_guardian com esse id.');
      else
        select v_report || jsonb_agg(jsonb_build_object('item', r.item, 'affected', r.affected,
                 'note', case when r.item = 'Responsável' then 'Apagado: ' || v_who || '.' else r.note end))
          into v_report
        from private.erase_guardian(v_guardian.id, true) r;
      end if;
    end loop;

    for v_guardian in
      select g.id, g.full_name from public.guardians g where g.id = any (v_unlinked) order by g.created_at, g.id
    loop
      v_report := v_report || jsonb_build_object('item', 'Responsável', 'affected', 0,
        'note', 'Continua cadastrado, sem nenhum aluno; o vínculo com este aluno já tinha sido desfeito: '
          || case when p_commit then v_guardian.id::text else v_guardian.full_name || ', ' || v_guardian.id end
          || '. Se o pedido também for dele, rode private.erase_guardian com esse id.');
    end loop;

    -- Os textos dos registros imutáveis: só com a marca ligada.
    perform set_config('beltflow.privacy_erasure', 'on', true);

    -- Os dois motivos que o próprio sistema grava ficam: não têm dado da pessoa, e "Novas matrículas" lê o da
    -- planilha para não contar o aluno antigo como novo (private.results_rows).
    update public.student_status_events e set reason = null
    where e.student_id = v_s.id and e.reason not in ('Cadastro', 'Importação de planilha');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Motivos de mudança de situação', 'affected', v_n);

    -- Fora da regra, a justificativa é obrigatória; na anulação, o motivo.
    update public.graduations g set justification = t.justification, notes = null, void_reason = t.void_reason
    from (
      select x.id, case when not (x.within_official and x.within_academy) then 'Removido a pedido' end as justification,
             case when x.voided_at is not null then 'Removido a pedido' end as void_reason
      from public.graduations x where x.student_id = v_s.id
    ) t
    where g.id = t.id and (g.justification, g.notes, g.void_reason) is distinct from (t.justification, null, t.void_reason);
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos das graduações', 'affected', v_n);

    update public.certificates c set
      snapshot = jsonb_set(c.snapshot, '{student_name}', '"Aluno removido a pedido"'),
      revoked_at = coalesce(c.revoked_at, now()), revocation_reason = 'Removido a pedido'
    where c.graduation_id in (select g.id from public.graduations g where g.student_id = v_s.id)
      and (c.revoked_at is null or c.revocation_reason <> 'Removido a pedido'
           or c.snapshot ->> 'student_name' <> 'Aluno removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Certificados', 'affected', v_n,
      'note', 'Sem o nome e cancelados. O PDF que alguém já baixou continua com essa pessoa.');

    update public.payments p set
      reference = null, reversal_reason = case when p.reversed_at is not null then 'Removido a pedido' end
    where p.invoice_id in (select i.id from public.invoices i where i.student_id = v_s.id)
      and (p.reference is not null or p.reversal_reason <> 'Removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos dos pagamentos', 'affected', v_n);

    -- A dispensa com "outro motivo" exige a nota.
    update public.alert_events e set
      note = case when e.kind = 'dismiss' and e.reason = 'other' then 'Removido a pedido' end
    where e.alert_id in (select a.id from public.alerts a where a.student_id = v_s.id) and e.note <> 'Removido a pedido';
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Notas dos avisos', 'affected', v_n);

    perform set_config('beltflow.privacy_erasure', 'off', true);

    -- Os outros textos.
    -- No aviso ficam as datas, os valores e as faixas que os Resultados e a lista leem.
    update public.alerts a set details = t.details
    from (
      select x.id, coalesce((
        select jsonb_object_agg(d.key, d.value) from jsonb_each(x.details) d
        where d.key in ('last_present_on', 'since', 'escalated_on', 'episode_ended_on', 'competence', 'due_on',
                        'amount_cents', 'graduated_on', 'belt', 'degree', 'rank_graduation_id', 'steps')), '{}') as details
      from public.alerts x where x.student_id = v_s.id
    ) t
    where a.id = t.id and a.details <> t.details;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Detalhes dos avisos', 'affected', v_n);

    update public.student_subscriptions b set
      notes = null, void_reason = case when b.voided_at is not null then 'Removido a pedido' end
    where b.student_id = v_s.id and (b.notes is not null or b.void_reason <> 'Removido a pedido');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Textos dos planos do aluno', 'affected', v_n);

    update public.invoices i set cancel_reason = 'Removido a pedido'
    where i.student_id = v_s.id and i.cancel_reason <> 'Removido a pedido';
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Motivos de mensalidade cancelada', 'affected', v_n);

    update public.competition_results r set notes = null
    where r.entry_id in (select e.id from public.competition_entries e where e.student_id = v_s.id) and r.notes is not null;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Notas de campeonato', 'affected', v_n);

    update public.competition_entries e set weight_division = t.label
    from (
      select x.id, 'Removido a pedido' || case when row_number() over w > 1 then ' ' || row_number() over w else '' end as label
      from public.competition_entries x where x.student_id = v_s.id
      window w as (partition by x.championship_id, x.age_division order by x.created_at, x.id)
    ) t
    where e.id = t.id and e.weight_division <> t.label;
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Categorias de peso', 'affected', v_n);

    update public.lead_events e set note = null, outcome = null
    where e.lead_id = any (v_leads) and (e.note is not null or e.outcome is not null);
    get diagnostics v_n = row_count;
    perform private.purge_lead_alert_notes(v_leads);
    v_report := v_report || jsonb_build_object('item', 'Notas do interessado que virou este aluno', 'affected', v_n);

    -- O que o SQL não alcança.
    select string_agg(o.name, ', ' order by o.name) into v_photos from storage.objects o
    where o.bucket_id = 'student-photos' and o.name like v_s.academy_id || '/' || v_s.id || '/%';
    if v_photos is not null then
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: foto', 'affected', 0,
        'note', 'Em Storage, student-photos, apague ' || v_photos || '.');
    end if;
    v_report := v_report || private.erase_accounts(v_s.academy_id, v_accounts);

    -- O Histórico por último: os gatilhos acabaram de copiar para lá o que saiu.
    v_n := private.erase_audit_rows(array(
      select l.id from public.audit_logs l
      where l.academy_id = v_s.academy_id
        and ((l.entity = 'students' and l.entity_id = v_s.id::text)
             or coalesce(l.new_data, l.old_data) ->> 'student_id' = v_s.id::text
             or (l.entity = 'payments' and coalesce(l.new_data, l.old_data) ->> 'invoice_id' in (
                   select i.id::text from public.invoices i where i.student_id = v_s.id))
             or (l.entity = 'certificates' and coalesce(l.new_data, l.old_data) ->> 'graduation_id' in (
                   select g.id::text from public.graduations g where g.student_id = v_s.id))
             or (l.entity = 'competition_results' and coalesce(l.new_data, l.old_data) ->> 'entry_id' = any (v_entries))
             or (l.entity = 'leads' and l.entity_id = any (v_leads::text[]))
             or (l.entity = 'lead_events' and coalesce(l.new_data, l.old_data) ->> 'lead_id' = any (v_leads::text[])))));
    v_report := v_report || jsonb_build_object('item', 'Histórico de alterações', 'affected', v_n);

    -- Uma linha nova, sem conteúdo. Rodar de novo, sem nada para mudar, não grava outra.
    if exists (select 1 from jsonb_array_elements(v_report) r where (r.value ->> 'affected')::integer > 0) then
      insert into public.audit_logs (academy_id, action, entity, entity_id)
      values (v_s.academy_id, 'delete', 'students', v_s.id::text);
    end if;

    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_commit is not true then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  v_report := jsonb_build_array(case when p_commit
    then jsonb_build_object('item', 'Gravado', 'affected', 0, 'note', 'Matrícula ' || v_s.registration_number || ', '
           || v_academy || '. Guarde este resultado até terminar o que falta no painel.')
    else jsonb_build_object('item', 'Prévia: nada foi gravado', 'affected', 0, 'note', v_s.full_name || ', matrícula '
           || v_s.registration_number || ', ' || v_academy || '. Confira se é a pessoa certa.') end) || v_report;
  -- O que falta fazer no painel, do aluno e do responsável, por último.
  return query
  select r.value ->> 'item', (r.value ->> 'affected')::integer, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.value ->> 'item' like 'Falta no painel%', r.position;
end;
$$;

-- Coluna nova de texto livre num registro do aluno precisa entrar na função, na guarda e no pgTAP 57.
comment on function private.erase_student(uuid, boolean) is
  'Exclusão a pedido do titular (LGPD). Só o operador, pelo SQL Editor: supabase/production/03_erase_student.sql. '
  'Sem p_commit = true, só mostra o que vai mudar.';
comment on function private.erase_guardian(uuid, boolean) is
  'Exclusão a pedido do responsável que não está vinculado a nenhum aluno. Só o operador, pelo SQL Editor. '
  'Sem p_commit = true, só mostra o que vai mudar.';

-- O schema private não tem default privileges: a função nasce executável por todos.
revoke execute on function
  private.is_erased_text(text, text), private.audit_without_personal_data(text, jsonb),
  private.erase_audit_rows(bigint[]), private.account_uses(uuid), private.erase_accounts(uuid, uuid[]),
  private.erase_guardian(uuid, boolean), private.erase_student(uuid, boolean)
from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Certificado: o aluno removido não pede outro
-- -----------------------------------------------------------------------------
-- A exclusão cancela o certificado, e sem isto a graduação voltaria a pedir um: em Ações (por 90 dias), na
-- tela Certificados e em "Emitir todos desta data". private.graduation_certifiable é a regra única dos três.
create function private.is_erased_student(p_student_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.students s
                 where s.id = p_student_id and s.full_name = 'Aluno removido a pedido' and s.birth_date = '1900-01-01');
$$;
revoke execute on function private.is_erased_student(uuid) from public, anon, authenticated, service_role;

create or replace function private.graduation_certifiable(p_graduation_id uuid)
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
  if private.is_erased_student(v_g.student_id) then return false; end if;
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

-- O cancelado dele também sai da lista: a tela diria que a academia não emite mais certificado de grau, e o
-- motivo não é esse. A linha do certificado continua no banco.
create or replace function public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid default null)
returns table (graduation_id uuid, student_id uuid, student_name text, belt_color public.belt_color, degree smallint,
               graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean,
               issued_by_name text, revoked_by_name text, certifiable boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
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
        and not private.is_erased_student(g.student_id)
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
      and not private.is_erased_student(g.student_id)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Interessado que virou aluno: as notas saem com o contato
-- -----------------------------------------------------------------------------
create or replace function public.convert_lead_to_student(
  p_lead_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color,
  p_declared_degree smallint, p_notice_version text,
  p_guardian_full_name text default null, p_guardian_email text default null,
  p_guardian_phone text default null, p_guardian_relationship public.guardian_relationship default null,
  p_guardian_is_legal boolean default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_email text := nullif(lower(btrim(p_email)), '');
  v_g_name text := nullif(btrim(p_guardian_full_name), '');
  v_g_email text := nullif(lower(btrim(p_guardian_email)), '');
  v_g_phone text := nullif(btrim(p_guardian_phone), '');
  v_initial public.student_status := p_status;
  v_student uuid;
begin
  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.lead_require_workable(v_lead);
  if v_lead.stage = 'lost' then raise exception 'lead_not_open'; end if;
  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 120
     or private.has_unsafe_text(p_full_name, false) then
    raise exception 'lead_conversion_invalid_name';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                              or private.has_unsafe_text(v_email, false)) then
    raise exception 'lead_conversion_invalid_email';
  end if;

  -- Criança: o responsável vem junto (o contato do lead é dele e não pode se perder).
  if v_lead.for_minor then
    if v_g_name is null or p_guardian_relationship is null then
      raise exception 'lead_conversion_guardian_required';
    end if;
    if char_length(v_g_name) not between 2 and 120 or private.has_unsafe_text(v_g_name, false) then
      raise exception 'lead_conversion_invalid_guardian_name';
    end if;
    if v_g_email is not null and (char_length(v_g_email) > 254 or v_g_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                                  or private.has_unsafe_text(v_g_email, false)) then
      raise exception 'lead_conversion_invalid_guardian_email';
    end if;
    if v_g_phone is not null and v_g_phone !~ '^[0-9]{10,13}$' then
      raise exception 'lead_conversion_invalid_guardian_phone';
    end if;
    if v_g_email is null and v_g_phone is null then
      raise exception 'lead_conversion_guardian_contact_required';
    end if;
    -- Menor "ativo": nasce Experimental e é ativado depois do vínculo, pelas regras de sempre.
    if p_status = 'active' and private.is_minor(p_birth_date, v_lead.academy_id) then
      v_initial := 'experimental';
    end if;
  end if;

  v_student := public.create_student(v_lead.academy_id, p_full_name, p_birth_date, p_email, p_phone, v_initial,
                                     p_enrolled_on, p_declared_belt, p_declared_degree, p_notice_version);

  if v_lead.for_minor then
    perform public.create_and_link_guardian(v_student, v_g_name, v_g_email, v_g_phone,
                                            p_guardian_relationship, coalesce(p_guardian_is_legal, true));
    if v_initial is distinct from p_status then
      -- Recusa (minor_requires_guardian) se o vínculo não for de responsável legal.
      perform public.change_student_status(v_student, p_status, 'Cadastro');
    end if;
  end if;

  update public.leads set
    stage = 'converted', converted_student_id = v_student, lost_reason = null,
    full_name = null, phone = null, email = null, participant_first_name = null, message = null,
    last_activity_at = now()
  where id = v_lead.id;
  -- As notas e os resultados de contato saem com o contato, como na anonimização: o prazo de 180 dias não
  -- alcança o convertido.
  update public.lead_events e set note = null, outcome = null
  where e.lead_id = v_lead.id and (e.note is not null or e.outcome is not null);
  perform private.purge_lead_alert_notes(array[v_lead.id]);

  insert into public.lead_events (academy_id, lead_id, kind, from_stage, to_stage, actor_id)
  values (v_lead.academy_id, v_lead.id, 'stage_change', v_lead.stage, 'converted', (select auth.uid()));
  return v_student;
end;
$$;

-- Os que já viraram aluno, uma vez.
update public.lead_events e set note = null, outcome = null
from public.leads l
where l.id = e.lead_id and l.converted_student_id is not null and (e.note is not null or e.outcome is not null);
select private.purge_lead_alert_notes(array(select l.id from public.leads l where l.converted_student_id is not null));

-- -----------------------------------------------------------------------------
-- 7. Rotina diária: o código do IP e a nota do aviso de quem virou aluno
-- -----------------------------------------------------------------------------
create or replace function public.anonymize_stale_leads(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_spam uuid[];
begin
  with gone as (
    delete from public.leads l where l.suspected_spam and l.created_at < p_now - interval '7 days'
    returning l.id
  )
  select coalesce(array_agg(gone.id), '{}') into v_spam from gone;
  perform private.purge_lead_alert_notes(v_spam);

  -- O código do IP: nenhum limite do formulário olha além de 24 horas (submit_public_lead).
  delete from public.public_rate_limits r where r.window_start < p_now - interval '25 hours';
  -- O aviso de quem virou aluno ainda aceita nota até fechar.
  perform private.purge_lead_alert_notes(array(select l.id from public.leads l where l.converted_student_id is not null));

  select coalesce(array_agg(l.id), '{}') into v_ids
  from public.leads l
  where l.anonymized_at is null and l.stage <> 'converted' and not l.suspected_spam
    and (greatest(l.last_activity_at,
                  coalesce((select max(e.created_at) from public.lead_events e where e.lead_id = l.id), l.last_activity_at))
         at time zone private.academy_timezone(l.academy_id))::date
        <= (p_now at time zone private.academy_timezone(l.academy_id))::date - 180;

  update public.lead_events e set note = null, outcome = null
  where e.lead_id = any (v_ids) and (e.note is not null or e.outcome is not null);
  perform private.purge_lead_alert_notes(v_ids);

  update public.leads set
    full_name = null, phone = null, email = null, participant_first_name = null, message = null,
    anonymized_at = p_now
  where id = any (v_ids);
  return cardinality(v_ids);
end;
$$;
