-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): o vencimento da mensalidade e o que se repete
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, seção "dinheiro". Decisões R5 e R6.
--
--   M1  A mensalidade nascia vencida. O vencimento era o dia combinado dentro do mês, mesmo já passado: a
--       academia que começava no dia 22 gerava o mês com vencimento no dia 10, e o resumo, os avisos e o
--       portal mostravam todo mundo em atraso no primeiro dia. Quem começava a treinar no dia 20 recebia
--       uma mensalidade que vencia no próprio dia 20.
--       Agora a do mês atual que venceria hoje ou antes vale hoje + 7 dias, a mesma regra da fatura da
--       BeltFlow (private.platform_invoice_candidates). A do mês seguinte nunca cai nisso. A de um mês
--       que já passou mantém a data: ali a pessoa está pondo o passado em dia, e o atraso é de verdade.
--       Do dia 25 em diante, hoje + 7 pode cair no mês seguinte. invoices_due_in_competence recusaria a
--       geração inteira, então passa a aceitar até 7 dias depois do fim do mês. Nada que lê due_on supõe
--       que ele fica dentro do mês: o resumo, os Resultados, os avisos, o portal e a exportação agrupam
--       pela competência e comparam due_on com hoje.
--   M2  A mensalidade cancelada travava o mês. O índice de ligação e mês contava a cancelada, e gerar de
--       novo não criava nada, sem dizer por quê. Agora ele só conta as que não estão canceladas, e
--       generate_invoices ganha p_cancelled_invoice_ids: as canceladas que a tela mostrou a quem pediu
--       "Gerar de novo". Quem tem no mês uma cancelada fora da lista continua de fora: cancelar de propósito
--       não pode voltar a cobrar sozinho na próxima geração, nem no toque de quem abriu a tela antes. A
--       conferência é na própria gravação, então não há intervalo entre conferir e gerar. A cancelada conta
--       por ligação, não por aluno: quem cancelou, anulou a ligação errada (20270101000300) e ligou de
--       novo sai na geração de sempre.
--   M3  O reenvio de um pagamento aceitava outros dados. O id do envio (20261223000400) devolvia o
--       pagamento já gravado sem olhar o que veio junto: quem perdia a resposta, corrigia o valor e
--       reenviava lia "Pagamento registrado." com o valor antigo no banco. E se o pagamento já tivesse sido
--       estornado, lia o mesmo sem nada gravado. Agora o mesmo id só devolve o pagamento se ele ainda vale
--       e se valor, data, forma e referência são os mesmos. Senão, payment_request_mismatch, e nada muda.
--       Vale para record_payment e para record_platform_payment (que já recusava o cancelado).
--   M4  A troca de plano não esperava a geração. subscribe_student recusa trocar o plano no meio de um mês
--       já cobrado (subscription_has_invoices), mas não via a mensalidade que outra sessão estava gerando
--       naquele instante: a troca passava e a mensalidade ficava no plano encerrado, com o valor antigo.
--       Agora ela pede a mesma trava consultiva de generate_invoices, void_subscription e end_subscription.
--
-- A ordem das travas é a da 20270101000300: a consultiva da academia primeiro, as linhas depois, nas quatro
-- funções. Quem chama subscribe_student depois de travar alunos ou planos tem de pedir a consultiva antes
-- deles; senão, duas sessões podem se cruzar (uma com o aluno, a outra com a trava).
--
-- As funções partem do corpo em vigor. Não destrutiva: nenhuma mensalidade já gerada muda de data nem de
-- situação. generate_invoices ganha um parâmetro no fim, então é apagada e criada de novo com os mesmos
-- grants; chamar com dois argumentos dá no mesmo que antes. As outras três mantêm os delas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- M1 e M2. Até onde o vencimento vai, e uma mensalidade não cancelada por ligação e mês
-- -----------------------------------------------------------------------------
alter table public.invoices drop constraint invoices_due_in_competence;
alter table public.invoices add constraint invoices_due_in_competence check (
  due_on between competence and (competence + interval '1 month - 1 day')::date + 7);

alter table public.invoices drop constraint invoices_subscription_id_competence_key;
create unique index invoices_subscription_competence_unique on public.invoices (subscription_id, competence)
  where status <> 'cancelled';

comment on table public.invoices is
  'Mensalidade: uma por ligação (e por aluno) em cada competência (primeiro dia do mês), sem contar as '
  'canceladas. Valor copiado na geração, já com o desconto. paid_cents e status são mantidos SÓ por '
  'private.refresh_invoice. "Vencida" é calculado (open ou partial com due_on antes de hoje), nunca guardado.';
comment on column public.invoices.due_on is
  'Vencimento, fixado na geração. Pode passar do fim da competência em até 7 dias: a mensalidade do mês atual '
  'que venceria hoje ou antes vale hoje + 7. Quem agrupa por mês usa competence.';

-- -----------------------------------------------------------------------------
-- M1 e M2. Gerar as mensalidades do mês
-- -----------------------------------------------------------------------------
drop function public.generate_invoices(uuid, date);
create function public.generate_invoices(
  p_academy_id uuid, p_competence date, p_cancelled_invoice_ids uuid[] default null
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today date;
  v_last date;
  v_default smallint;
  v_count integer;
begin
  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);
  v_today := private.today_in(p_academy_id);
  if p_competence is null or not isfinite(p_competence) or extract(day from p_competence) <> 1
     or p_competence > (date_trunc('month', v_today) + interval '1 month')::date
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
         -- Não nasce vencida nem vencendo hoje. A de um mês que já passou mantém a data.
         case when c.due_on <= v_today and p_competence >= date_trunc('month', v_today)::date then v_today + 7
              else c.due_on end,
         c.amount_cents, c.discount, c.amount_cents - c.discount, (select auth.uid())
  from (
    select distinct on (sub.student_id)
           sub.academy_id, sub.student_id, sub.id, p.id as plan_id, p.amount_cents,
           greatest(private.due_date(p_competence, coalesce(sub.due_day, v_default, 10::smallint)), sub.starts_on) as due_on,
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
    -- O aluno já tem a do mês; ou teve, nesta mesma ligação, uma cancelada que não está na lista.
    and not exists (
      select 1 from public.invoices i
      where i.student_id = c.student_id and i.competence = p_competence
        and (i.status <> 'cancelled' or (i.subscription_id = c.id and (i.id = any (p_cancelled_invoice_ids)) is not true))
    )
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- M3. O reenvio de um pagamento, com os mesmos dados ou com outros
-- -----------------------------------------------------------------------------
create or replace function public.record_payment(
  p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method public.payment_method, p_reference text,
  p_request_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_id uuid;
  v_mismatch boolean;
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'financial']::public.academy_role[]);
  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.
  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;
  -- Reenvio do mesmo formulário: devolve o pagamento já gravado (antes das checagens de saldo, que
  -- recusariam o reenvio de quem quitou a mensalidade). Já estornado, ou com outros dados, recusa:
  -- devolvê-lo diria "registrado" sem gravar o que a pessoa acabou de digitar.
  if p_request_id is not null then
    select p.id, p.reversed_at is not null
           or (p.amount_cents, p.paid_on, p.method, p.reference)
              is distinct from (p_amount_cents, p_paid_on, p_method, nullif(btrim(p_reference), ''))
      into v_id, v_mismatch
    from public.payments p where p.invoice_id = v_inv.id and p.request_id = p_request_id;
    if v_mismatch then raise exception 'payment_request_mismatch'; end if;
    if found then return v_id; end if;
  end if;
  if v_inv.status = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  if v_inv.status = 'paid' then raise exception 'invoice_paid'; end if;
  if p_amount_cents is null or p_amount_cents < 1 then raise exception 'invalid_amount'; end if;
  if p_amount_cents > v_inv.amount_cents - v_inv.paid_cents then raise exception 'payment_exceeds_balance'; end if;
  if p_paid_on is null or not isfinite(p_paid_on) or p_paid_on > private.today_in(v_inv.academy_id)
     or p_paid_on < v_inv.competence - interval '1 year' then
    raise exception 'invalid_payment_date';
  end if;
  if p_method is null then raise exception 'invalid_payment_method'; end if;
  if p_reference is not null and char_length(btrim(p_reference)) > 120 then raise exception 'invalid_payment_reference'; end if;

  insert into public.payments (academy_id, invoice_id, amount_cents, paid_on, method, reference, recorded_by, request_id)
  values (v_inv.academy_id, v_inv.id, p_amount_cents, p_paid_on, p_method, nullif(btrim(p_reference), ''),
          (select auth.uid()), p_request_id)
  returning id into v_id;
  perform private.refresh_invoice(v_inv.id);
  return v_id;
end;
$$;

-- A fatura da BeltFlow, com a mesma regra. O corpo é o da 20270101000200, mais os dados do envio.
create or replace function public.record_platform_payment(
  p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method text, p_reference text default null,
  p_request_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invoice public.platform_invoices;
  v_paid bigint;
  v_reference text := nullif(btrim(p_reference), '');
  v_id uuid;
  v_voided boolean;
  v_mismatch boolean;
  v_status text;
  v_sub public.platform_subscriptions;
begin
  perform private.require_platform_admin();
  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > 100000000 or p_paid_on is null
     or p_paid_on < date '2020-01-01' or p_paid_on > private.platform_today() or p_method is null
     or not (p_method = any ('{pix,transfer,boleto,other}'::text[]))
     or char_length(v_reference) > 80 or private.has_unsafe_text(v_reference, false) then
    raise exception 'platform_payment_invalid';
  end if;
  select * into v_invoice from public.platform_invoices i where i.id = p_invoice_id for update;
  if not found then raise exception 'not_found'; end if;
  -- Reenvio do mesmo formulário: devolve o pagamento já gravado (antes das checagens de situação e de
  -- saldo, que recusariam o reenvio de quem quitou a fatura). Já cancelado, ou com outros dados, recusa:
  -- devolvê-lo diria "registrado" sem gravar o que a pessoa acabou de digitar, e gravar outro cobraria em
  -- dobro ou desfaria o cancelamento sem ninguém pedir.
  if p_request_id is not null then
    select p.id, p.voided_at is not null,
           (p.amount_cents, p.paid_on, p.method, p.reference)
             is distinct from (p_amount_cents, p_paid_on, p_method, v_reference)
      into v_id, v_voided, v_mismatch
    from public.platform_payments p
    where p.invoice_id = p_invoice_id and p.request_id = p_request_id;
    if v_voided then raise exception 'payment_request_mismatch'; end if;
    if v_mismatch then raise exception 'payment_request_mismatch'; end if;
    if found then return v_id; end if;
  end if;
  if v_invoice.status = 'cancelled' then raise exception 'platform_invoice_invalid'; end if;
  select coalesce(sum(p.amount_cents), 0) into v_paid from public.platform_payments p
  where p.invoice_id = p_invoice_id and p.voided_at is null;
  if v_paid + p_amount_cents > v_invoice.amount_cents then raise exception 'platform_payment_exceeds_balance'; end if;

  insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method, reference, recorded_by,
                                        request_id)
  values (v_invoice.academy_id, p_invoice_id, p_amount_cents, p_paid_on, p_method, v_reference, (select auth.uid()),
          p_request_id)
  returning id into v_id;
  v_status := private.platform_refresh_invoice(p_invoice_id);
  perform private.platform_event(v_invoice.academy_id, 'payment_recorded', to_char(v_invoice.period, 'YYYY-MM'),
                                 p_amount_cents::text, null);

  if v_status = 'paid' then
    select * into v_sub from public.platform_subscriptions s where s.academy_id = v_invoice.academy_id for update;
    if v_sub.stored_status = 'trial' and v_sub.trial_ends_on < private.platform_today() then
      perform private.platform_set_status(v_invoice.academy_id, 'active', 'Fatura paga depois do fim do teste');
    end if;
  end if;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- M4. A troca de plano espera a geração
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
  -- A trava de generate_invoices, antes de qualquer linha (ver o cabeçalho): a conferência de mês já
  -- cobrado, abaixo, enxerga a mensalidade que estava sendo gerada.
  perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || v_s.academy_id::text, 0));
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

-- -----------------------------------------------------------------------------
-- Permissões (as outras três funções mantêm as suas)
-- -----------------------------------------------------------------------------
revoke execute on function public.generate_invoices(uuid, date, uuid[]) from public, anon;
grant execute on function public.generate_invoices(uuid, date, uuid[]) to authenticated;
