-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): a assinatura da BeltFlow
--
-- Quatro defeitos que o ensaio do primeiro dia do piloto, a leitura do sistema integrado e a revisão
-- deste arquivo acharam:
--
--   A1  A academia do piloto não ficava em "Piloto". create_academy cria "Em teste" (14 dias, Belt
--       Start, 50 alunos) e nenhuma função levava a 'pilot': só as academias anteriores à 09a
--       nasceram assim. No ensaio, depois de importar 111 alunos, a faixa "Acima do limite do
--       plano" apareceu em todas as telas do mestre. Agora start_academy_pilot põe em piloto a
--       academia em teste ou em dia que não tem fatura, com ou sem data de fim, e muda a data de
--       quem já está em piloto. Que o piloto não gera fatura (private.platform_invoice_candidates)
--       e não mostra a faixa do limite (academy_billing_banner) já era regra; nada disso muda aqui.
--       A data do piloto é um combinado, não um prazo: quando ela passa, nada muda sozinho. A tela
--       da equipe BeltFlow avisa, e quem encerra é end_academy_pilot.
--   A2  Estender o teste para o mês seguinte deixava duas faturas cheias. extend_trial só movia o
--       vencimento; a fatura do mês antigo continuava em aberto e a do mês em que a cobrança passou
--       a começar também era gerada. Agora a fatura em aberto, sem pagamento, de mês anterior ao do
--       novo início é cancelada, com o motivo e o evento de cancel_platform_invoice. A do mesmo mês
--       continua só mudando de vencimento. E o dia do vencimento que nasceu do fim do teste
--       acompanha o novo fim; o que a equipe escolheu à mão fica.
--   A3  Reenviar o formulário de pagamento gravava dois pagamentos. record_payment (a mensalidade
--       do aluno) ganhou o id do envio na 20261223000400; record_platform_payment ficou sem. É o
--       mesmo desenho: o reenvio com o mesmo id devolve o pagamento já gravado, com a fatura já
--       travada, para dois toques ao mesmo tempo entrarem em fila. Se aquele pagamento foi cancelado
--       depois, o reenvio é recusado (payment_request_mismatch). Sem id, o comportamento de antes.
--   A4  Gerar faturas não esperava quem estava mexendo no teste ou no piloto. Janeiro gerado no mesmo
--       instante em que o teste era estendido para fevereiro continuava em aberto, e fevereiro vinha
--       inteiro também; no mesmo instante de "Colocar em piloto", sobrava uma fatura no piloto. Agora
--       as três funções (gerar, estender e pôr em piloto) pedem a mesma trava consultiva, como a
--       geração das mensalidades (20270101000300): uma espera a outra, e a segunda lê o que a primeira
--       gravou. As outras mudanças da assinatura não decidem nada pelas faturas: para elas, gerar no
--       mesmo instante dá no mesmo que gerar antes ou depois.
--
-- A ordem de trava: primeiro a consultiva da geração (só nas três da A4), antes de qualquer linha;
-- depois a de toda a cobrança, as faturas (por id) e a assinatura. Quem trava uma fatura ou a
-- assinatura nunca pede a consultiva depois, então não há impasse. Travar só a assinatura na geração
-- também acertaria a conta, mas deixaria a fatura recém-criada fora da trava do começo, e duas sessões
-- se cruzariam (uma com a assinatura, a outra com a fatura).
-- E a trava das faturas pega toda fatura que vale, não só as em aberto: a paga em parte, com o pagamento
-- cancelado no mesmo instante, ficava de fora, e a extensão podia cancelar uma fatura paga de novo.
-- Não destrutiva: uma coluna nova (nula), um índice parcial, uma linha no mapa do Histórico, uma
-- função nova e quatro recriadas. record_platform_payment ganha um parâmetro no fim, então é apagada e
-- criada de novo, com os mesmos grants; as outras três mantêm os delas (create or replace).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- A1. Pôr a academia em piloto, e mudar a data do piloto
-- -----------------------------------------------------------------------------
create function public.start_academy_pilot(p_academy_id uuid, p_until date, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_today date := private.platform_today();
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  -- Sem data vale. Com data, a faixa também recusa 'infinity' e '-infinity'.
  if p_until is not null and (p_until < v_today or p_until > (v_today + interval '1 year')::date) then
    raise exception 'platform_pilot_until_invalid';
  end if;
  -- A ordem de trava: a geração, as faturas que valem, a assinatura.
  perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));
  perform 1 from public.platform_invoices i
  where i.academy_id = p_academy_id and i.status <> 'cancelled' order by i.id for update;
  v_sub := private.platform_lock_subscription(p_academy_id);

  -- Já em piloto: só a data. Repetir a mesma data não grava nem deixa evento.
  if v_sub.stored_status = 'pilot' then
    if v_sub.pilot_until is not distinct from p_until then return; end if;
    update public.platform_subscriptions s set pilot_until = p_until, updated_by = (select auth.uid())
    where s.academy_id = p_academy_id;
    -- O texto nunca é igual a uma situação: reactivate_academy procura o evento com to_value = 'suspended'.
    perform private.platform_event(p_academy_id, 'status_change',
      coalesce('Piloto até ' || to_char(v_sub.pilot_until, 'YYYY-MM-DD'), 'Piloto sem data'),
      coalesce('Piloto até ' || to_char(p_until, 'YYYY-MM-DD'), 'Piloto sem data'), v_reason);
    return;
  end if;

  if not (v_sub.stored_status = any ('{trial,active}'::text[])) then
    raise exception 'platform_status_transition_invalid';
  end if;
  -- Piloto não tem cobrança: a fatura que existir (em aberto, paga em parte ou paga) é resolvida antes.
  if exists (select 1 from public.platform_invoices i where i.academy_id = p_academy_id and i.status <> 'cancelled') then
    raise exception 'platform_pilot_has_invoices';
  end if;
  -- A situação antes das datas: o CHECK platform_subscriptions_trial exige o fim do teste enquanto é 'trial'.
  perform private.platform_set_status(p_academy_id, 'pilot', v_reason);
  update public.platform_subscriptions s
  set pilot_until = p_until, trial_ends_on = null, billing_starts_on = null
  where s.academy_id = p_academy_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- A2. Estender o teste sem deixar duas faturas
-- -----------------------------------------------------------------------------
create or replace function public.extend_trial(p_academy_id uuid, p_days integer, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_new_end date;
  v_month date;
  v_cancel_reason text;
  v_invoice record;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  if p_days is null or p_days not between 1 and 30 then raise exception 'platform_trial_extension_invalid'; end if;
  -- A ordem de trava: a geração, as faturas que valem, a assinatura.
  perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));
  perform 1 from public.platform_invoices i
  where i.academy_id = p_academy_id and i.status <> 'cancelled' order by i.id for update;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'trial' or v_sub.trial_ends_on < private.platform_today() then
    raise exception 'platform_trial_extension_invalid';
  end if;
  v_new_end := v_sub.trial_ends_on + p_days;
  -- A cobrança começa no dia seguinte ao novo fim; este é o primeiro mês cobrado.
  v_month := date_trunc('month', v_new_end + 1)::date;
  update public.platform_subscriptions s
  set trial_ends_on = v_new_end, billing_starts_on = v_new_end + 1, updated_by = (select auth.uid()),
      -- O dia do vencimento que nasceu do fim do teste acompanha o novo fim; o escolhido à mão fica.
      due_day = case when s.due_day = least(extract(day from v_sub.trial_ends_on + 1)::integer, 28)
                     then least(extract(day from v_new_end + 1)::integer, 28)
                     else s.due_day end
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'trial_extended', v_sub.trial_ends_on::text, v_new_end::text, v_reason);

  -- A fatura do primeiro mês cobrado não pode vencer dentro do teste: passa para o dia seguinte ao fim.
  perform set_config('beltflow.platform_due_move', 'on', true);
  update public.platform_invoices i set due_on = v_new_end + 1
  where i.academy_id = p_academy_id and i.status = 'open' and i.period = v_month and i.due_on < v_new_end + 1
    and not exists (select 1 from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null);
  perform set_config('beltflow.platform_due_move', '', true);

  -- A de um mês anterior sairia em dobro com a do primeiro mês cobrado: cancelada, como em
  -- cancel_platform_invoice. Com pagamento válido, fica como está: quem decide é a equipe.
  v_cancel_reason := btrim(left('Teste estendido até ' || to_char(v_new_end, 'DD/MM/YYYY') || ': ' || v_reason, 300));
  for v_invoice in
    select i.id, i.period from public.platform_invoices i
    where i.academy_id = p_academy_id and i.status = 'open' and i.period < v_month
      and not exists (select 1 from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null)
    order by i.period
  loop
    update public.platform_invoices i set status = 'cancelled', cancel_reason = v_cancel_reason where i.id = v_invoice.id;
    perform private.platform_event(p_academy_id, 'invoice_cancelled', to_char(v_invoice.period, 'YYYY-MM'),
                                   'cancelled', v_cancel_reason);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- A3. O reenvio do mesmo pagamento devolve o já gravado
-- -----------------------------------------------------------------------------
alter table public.platform_payments add column request_id uuid;
comment on column public.platform_payments.request_id is
  'Id do envio do formulário de pagamento: um reenvio com o mesmo id devolve este pagamento (idempotência) ou, se ele foi cancelado, é recusado.';
create unique index platform_payments_invoice_request_unique on public.platform_payments (invoice_id, request_id)
  where request_id is not null;

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('platform_payments', 'request_id', 'Envio', false, false, 'text', null);

-- A lista de colunas é escrita à mão: a nova entra nela.
create or replace function private.platform_payments_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- A conta de quem registrou foi apagada: só recorded_by vira nulo.
  if new.recorded_by is null and old.recorded_by is not null
     and (to_jsonb(new) - 'recorded_by') = (to_jsonb(old) - 'recorded_by') then
    return new;
  end if;
  if new.academy_id is distinct from old.academy_id or new.invoice_id is distinct from old.invoice_id
     or new.amount_cents is distinct from old.amount_cents or new.paid_on is distinct from old.paid_on
     or new.method is distinct from old.method or new.reference is distinct from old.reference
     or new.recorded_by is distinct from old.recorded_by or new.recorded_at is distinct from old.recorded_at
     or new.request_id is distinct from old.request_id
     or old.voided_at is not null then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

drop function public.record_platform_payment(uuid, integer, date, text, text);
create function public.record_platform_payment(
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
  -- saldo, que recusariam o reenvio de quem quitou a fatura). Já cancelado, recusa: devolvê-lo diria
  -- "registrado" sem gravar nada, e gravar outro desfaria o cancelamento sem ninguém pedir.
  if p_request_id is not null then
    select p.id, p.voided_at is not null into v_id, v_voided from public.platform_payments p
    where p.invoice_id = p_invoice_id and p.request_id = p_request_id;
    if v_voided then raise exception 'payment_request_mismatch'; end if;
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
-- A4. Gerar faturas não corre junto com estender o teste nem com pôr em piloto
-- -----------------------------------------------------------------------------
-- Gera as faturas da competência (regras em private.platform_invoice_candidates). Repetir, ou rodar
-- em duas sessões, não duplica (índice único das não canceladas). Devolve quantas criou.
create or replace function public.generate_platform_invoices(p_period date, p_academy_id uuid default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_period date;
  v_count integer;
begin
  perform private.require_platform_admin();
  v_period := private.platform_check_period(p_period);

  -- A mesma trava de extend_trial e start_academy_pilot, num comando próprio: o seguinte, que lê quem vai
  -- ser cobrado, já enxerga o que a outra sessão gravou. Uma só para todas as academias.
  perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));

  with ins as (
    insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status, created_by)
    select c.academy_id, v_period, c.amount_cents, c.due_on, case when c.amount_cents = 0 then 'paid' else 'open' end,
           (select auth.uid())
    from private.platform_invoice_candidates(v_period, p_academy_id, private.platform_today()) c
    order by c.academy_id
    on conflict (academy_id, period) where status <> 'cancelled' do nothing
    returning academy_id, amount_cents
  ), ev as (
    insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
    select ins.academy_id, 'invoice_generated', null, to_char(v_period, 'YYYY-MM') || ' (' || ins.amount_cents || ')',
           null, (select auth.uid())
    from ins
    returning 1
  )
  select count(*)::integer into v_count from ins;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões: só das funções criadas aqui
-- -----------------------------------------------------------------------------
revoke execute on function public.start_academy_pilot(uuid, date, text) from public, anon;
grant execute on function public.start_academy_pilot(uuid, date, text) to authenticated;
revoke execute on function public.record_platform_payment(uuid, integer, date, text, text, uuid) from public, anon;
grant execute on function public.record_platform_payment(uuid, integer, date, text, text, uuid) to authenticated;
