-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): anular a ligação errada do aluno com um plano
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT.md, Frente B.
--
-- O defeito: plano, bolsa, desconto ou vencimento ligado errado ao aluno não tinha conserto no mês em
-- que começou. subscribe_student recusa uma ligação nova com início igual ou anterior ao da aberta
-- (subscription_overlap), e encerrar não resolve: o último dia nunca é antes do início
-- (student_subscriptions_date_order), então a ligação errada continua ocupando a data. A mensalidade
-- saía com o valor errado, ou não saía (bolsa por engano).
--
-- A correção: public.void_subscription (dono e financeiro) anula a ligação, aberta ou já encerrada, com
-- motivo. Nada se apaga: a linha fica, com quem, quando e por quê. A partir daí ela não existe para as
-- regras: ligar e trocar de plano (subscribe_student), encerrar (end_subscription), gerar mensalidade
-- (generate_invoices), arquivar o plano (set_plan_archived) e o índice de uma ligação aberta por aluno
-- (student_subscriptions_open_unique). As quatro funções partem do corpo em vigor e só ganham o
-- "voided_at is null", mais a correção do último dia em end_subscription (abaixo).
--   - Só anula quem não tem mensalidade viva: com qualquer uma que não esteja cancelada,
--     subscription_void_has_invoices. Cancelar já exige estornar o pagamento, então nenhum valor
--     cobrado ou recebido fica apontando para uma ligação anulada.
--   - Não reabre a ligação anterior, que a troca de plano encerrou: quem anula liga o aluno de novo (a
--     tela avisa).
--
-- O último dia errado: a troca encerra o plano antigo na véspera do novo. Com a data da troca errada e o
-- antigo já cobrado, anular a troca não bastava: ligar na data certa caía em subscription_overlap, o
-- antigo não se encerrava de novo (subscription_ended) nem se anulava (subscription_void_has_invoices), e
-- a mensalidade saía por ele até a data errada. Um ano errado em "Encerrar plano" dava no mesmo.
--   end_subscription passa a ANTECIPAR o último dia de uma ligação já encerrada e não anulada, com as
--   mesmas conferências de sempre: nunca antes do início nem de um mês já cobrado. Adiar continua recusado
--   (subscription_ended): para o aluno ficar mais tempo, liga-se de novo a partir do dia seguinte.
--
-- A corrida com a geração e a ordem das travas (a da 20261223000200):
--   generate_invoices segura a trava consultiva da academia e grava as mensalidades. A FK delas pega só
--   FOR KEY SHARE na ligação, que não conflita com o FOR NO KEY UPDATE das funções do financeiro.
--   Travar só a linha não bastaria: a anulação não veria a mensalidade ainda não confirmada, as duas
--   transações passariam, e sobraria mensalidade de ligação anulada.
--   Por isso void_subscription pega PRIMEIRO a mesma trava consultiva e DEPOIS a linha da ligação:
--     - geração em andamento: a anulação espera, enxerga a mensalidade gravada e recusa;
--     - anulação em andamento: a geração espera, enxerga a ligação já anulada e não cobra.
--   end_subscription faz igual: sem a consultiva, a conferência de mês já cobrado não veria o mês que
--   está sendo gerado naquele instante.
--   Sem deadlock: as três pedem a consultiva antes de travar qualquer linha, e subscribe_student, que
--   trava linhas, nunca pede a consultiva. Contra ela basta a linha: cada uma relê a ligação depois de
--   travar.
--
-- Histórico de alterações: "anulou a ligação de um aluno com um plano" e "corrigiu o último dia do plano
-- de um aluno". O motivo entra na lista sem mostrar o conteúdo, como os outros motivos; quem anulou já é o
-- autor da linha.
--
-- Não destrutiva: três colunas que começam vazias. O índice é recriado mais estreito.
-- =============================================================================

alter table public.student_subscriptions
  add column voided_at   timestamptz,
  add column voided_by   uuid references public.profiles (id) on delete set null,
  add column void_reason text,
  -- voided_by fica nulo se a conta de quem anulou for apagada; quando e por quê continuam.
  add constraint student_subscriptions_void_consistency check (
    (voided_at is null) = (void_reason is null) and (voided_by is null or voided_at is not null)),
  add constraint student_subscriptions_void_reason_length check (
    void_reason is null
    or (void_reason = btrim(void_reason, E' \t\r\n') and char_length(void_reason) between 3 and 300));
comment on column public.student_subscriptions.voided_at is
  'Ligação anulada (void_subscription): não vale para nenhuma regra, e a linha fica no histórico. Toda '
  'leitura que decide algo por esta tabela filtra voided_at is null.';

drop index public.student_subscriptions_open_unique;
create unique index student_subscriptions_open_unique on public.student_subscriptions (student_id)
  where ends_on is null and voided_at is null;

-- -----------------------------------------------------------------------------
-- Anular
-- -----------------------------------------------------------------------------
create function public.void_subscription(p_subscription_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.student_subscriptions;
  v_reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
begin
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_sub.academy_id, array['owner', 'financial']::public.academy_role[]);
  -- A trava de generate_invoices, antes da linha: as duas nunca rodam juntas (ver o cabeçalho).
  perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || v_sub.academy_id::text, 0));
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id for no key update;
  if v_sub.voided_at is not null then raise exception 'subscription_voided'; end if;
  if exists (
    select 1 from public.invoices i where i.subscription_id = v_sub.id and i.status <> 'cancelled'
  ) then raise exception 'subscription_void_has_invoices'; end if;
  if v_reason is null or char_length(v_reason) not between 3 and 300 then raise exception 'reason_required'; end if;
  -- ends_on fica como estava: anular não encerra, e a ligação anterior não reabre.
  update public.student_subscriptions
  set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason
  where id = v_sub.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- A ligação anulada não existe para as regras (corpo em vigor + voided_at)
-- -----------------------------------------------------------------------------
create or replace function public.subscribe_student(
  p_student_id uuid,
  p_plan_id uuid,
  p_starts_on date,
  p_discount_kind public.discount_kind,
  p_discount_value integer,
  p_due_day smallint,
  p_notes text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_plan public.membership_plans;
  v_open public.student_subscriptions;
  v_id uuid;
  v_kind public.discount_kind := coalesce(p_discount_kind, 'none'::public.discount_kind);
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_s from public.students s where s.id = p_student_id for no key update;
  if v_s.archived_at is not null or v_s.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'student_not_eligible';
  end if;
  -- FOR SHARE: um arquivamento ao mesmo tempo espera esta ligação (ou esta vê o plano arquivado).
  select * into v_plan from public.membership_plans p where p.id = p_plan_id and p.academy_id = v_s.academy_id
    for share;
  if not found then raise exception 'not_found'; end if;
  if v_plan.archived_at is not null then raise exception 'plan_archived'; end if;
  if p_starts_on is null or not isfinite(p_starts_on) then raise exception 'invalid_subscription'; end if;
  if p_due_day is not null and p_due_day not between 1 and 31 then raise exception 'invalid_due_day'; end if;
  if not (
    (v_kind in ('none', 'scholarship') and p_discount_value is null)
    or (v_kind = 'percent' and p_discount_value between 1 and 99)
    or (v_kind = 'fixed' and p_discount_value between 1 and 10000000)
  ) then raise exception 'invalid_discount'; end if;
  if p_notes is not null and char_length(btrim(p_notes)) > 300 then raise exception 'invalid_subscription'; end if;

  -- Ligação anulada não conta: nem como a aberta, nem na sobreposição.
  select * into v_open from public.student_subscriptions s
  where s.student_id = v_s.id and s.ends_on is null and s.voided_at is null for no key update;
  -- Nenhuma outra assinatura do aluno pode alcançar o novo início (a aberta é encerrada abaixo).
  if exists (
    select 1 from public.student_subscriptions s
    where s.student_id = v_s.id and s.id is distinct from v_open.id and s.voided_at is null
      and coalesce(s.ends_on, 'infinity'::date) >= p_starts_on
  ) then raise exception 'subscription_overlap'; end if;
  if found then
    if v_open.starts_on >= p_starts_on then raise exception 'subscription_overlap'; end if;
    -- Encerrar antes de um mês já cobrado deixaria a mensalidade sem assinatura em vigor.
    if exists (
      select 1 from public.invoices i
      where i.subscription_id = v_open.id and i.status <> 'cancelled' and i.competence > p_starts_on - 1
    ) then raise exception 'subscription_has_invoices'; end if;
    update public.student_subscriptions set ends_on = p_starts_on - 1, ended_by = (select auth.uid())
    where id = v_open.id;
  end if;

  insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, discount_kind, discount_value,
                                            due_day, notes, created_by)
  values (v_s.academy_id, v_s.id, v_plan.id, p_starts_on, v_kind, p_discount_value, p_due_day,
          nullif(btrim(p_notes), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.end_subscription(p_subscription_id uuid, p_ends_on date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.student_subscriptions;
begin
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_sub.academy_id, array['owner', 'financial']::public.academy_role[]);
  -- A mesma trava de generate_invoices, antes da linha (ver o cabeçalho).
  perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || v_sub.academy_id::text, 0));
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id for no key update;
  if v_sub.voided_at is not null then raise exception 'subscription_voided'; end if;
  -- Já encerrada: só antecipar o último dia (data errada). Repetir, adiar ou não dizer o dia é recusado.
  if v_sub.ends_on is not null and (p_ends_on is null or p_ends_on >= v_sub.ends_on) then
    raise exception 'subscription_ended';
  end if;
  if p_ends_on is null or not isfinite(p_ends_on) or p_ends_on < v_sub.starts_on then
    raise exception 'invalid_subscription';
  end if;
  if exists (
    select 1 from public.invoices i
    where i.subscription_id = v_sub.id and i.status <> 'cancelled' and i.competence > p_ends_on
  ) then raise exception 'subscription_has_invoices'; end if;
  update public.student_subscriptions set ends_on = p_ends_on, ended_by = (select auth.uid()) where id = v_sub.id;
end;
$$;

create or replace function public.set_plan_archived(p_plan_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_plan public.membership_plans;
begin
  select * into v_plan from public.membership_plans p where p.id = p_plan_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_plan.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_plan from public.membership_plans p where p.id = p_plan_id for no key update;
  if p_archived is null then raise exception 'invalid_finance_input'; end if;
  if p_archived and exists (
    select 1 from public.student_subscriptions s
    where s.plan_id = v_plan.id and s.ends_on is null and s.voided_at is null
  ) then raise exception 'plan_in_use'; end if;
  begin
    update public.membership_plans set archived_at = case when p_archived then now() end
    where id = v_plan.id and (archived_at is not null) is distinct from p_archived;
  exception when unique_violation then
    raise exception 'plan_name_taken';
  end;
end;
$$;

create or replace function public.generate_invoices(p_academy_id uuid, p_competence date)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_last date;
  v_default smallint;
  v_count integer;
begin
  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);
  if p_competence is null or not isfinite(p_competence) or extract(day from p_competence) <> 1
     or p_competence > (date_trunc('month', private.today_in(p_academy_id)) + interval '1 month')::date
     or p_competence < date '2000-01-01' then
    raise exception 'invalid_competence';
  end if;
  -- Uma geração por academia por vez, por trava consultiva da transação: não trava a linha da
  -- academia (que FKs e auditoria de toda a academia leem com FOR KEY SHARE).
  perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
  v_last := (p_competence + interval '1 month - 1 day')::date;
  select s.default_due_day into v_default from public.academy_settings s where s.academy_id = p_academy_id;

  -- Uma mensalidade por aluno e mês: vale a assinatura que começou primeiro no mês (a que estava em
  -- vigor no dia 1, ou a primeira de quem entrou no meio). Vencimento nunca antes do início.
  insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on,
                               base_amount_cents, discount_cents, amount_cents, generated_by)
  select c.academy_id, c.student_id, c.id, c.plan_id, p_competence,
         greatest(private.due_date(p_competence, coalesce(c.due_day, v_default, 10::smallint)), c.starts_on),
         c.amount_cents, c.discount, c.amount_cents - c.discount, (select auth.uid())
  from (
    select distinct on (sub.student_id)
           sub.academy_id, sub.student_id, sub.id, sub.starts_on, sub.due_day, p.id as plan_id, p.amount_cents,
           private.discount_cents(p.amount_cents, sub.discount_kind, sub.discount_value) as discount
    from public.student_subscriptions sub
    join public.membership_plans p on p.id = sub.plan_id
    join public.students st on st.id = sub.student_id
    where sub.academy_id = p_academy_id
      and sub.starts_on <= v_last and (sub.ends_on is null or sub.ends_on >= p_competence)
      and st.archived_at is null and sub.voided_at is null
    order by sub.student_id, sub.starts_on
  ) c
  where c.amount_cents - c.discount > 0
    and not exists (
      select 1 from public.invoices i
      where i.student_id = c.student_id and i.competence = p_competence and i.status <> 'cancelled'
    )
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Histórico de alterações
-- -----------------------------------------------------------------------------
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('student_subscriptions', 'voided_at', 'Anulada em', true, true, 'datetime', null),
  ('student_subscriptions', 'voided_by', 'Anulada por', false, false, 'text', null),
  ('student_subscriptions', 'void_reason', 'Motivo da anulação', false, true, 'text', null);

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
-- Permissões (as funções recriadas mantêm as suas)
-- -----------------------------------------------------------------------------
revoke execute on function public.void_subscription(uuid, text) from public, anon;
grant execute on function public.void_subscription(uuid, text) to authenticated;
