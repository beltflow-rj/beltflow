-- Sprint 05: registrar o mesmo pagamento duas vezes não grava dois (revisão de segurança, L3).
-- Cada formulário de pagamento manda um id de envio (request_id, gerado ao abrir o formulário). Um
-- reenvio com o mesmo id (dois toques, duas abas com a mesma folha, nova tentativa depois de a
-- resposta se perder) devolve o pagamento já gravado em vez de gravar outro. Sem id, o
-- comportamento de antes. payments_guard já impede mudar o request_id depois (compara a linha
-- inteira).
alter table public.payments add column request_id uuid;
comment on column public.payments.request_id is
  'Id do envio do formulário de pagamento: um reenvio com o mesmo id devolve este pagamento (idempotência).';
create unique index payments_invoice_request_unique on public.payments (invoice_id, request_id)
  where request_id is not null;

drop function public.record_payment(uuid, integer, date, public.payment_method, text);
create function public.record_payment(
  p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method public.payment_method, p_reference text,
  p_request_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_id uuid;
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'financial']::public.academy_role[]);
  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.
  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;
  -- Reenvio do mesmo formulário: devolve o pagamento já gravado (antes das checagens de saldo, que
  -- recusariam o reenvio de quem quitou a mensalidade).
  if p_request_id is not null then
    select p.id into v_id from public.payments p where p.invoice_id = v_inv.id and p.request_id = p_request_id;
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

revoke execute on function public.record_payment(uuid, integer, date, public.payment_method, text, uuid) from public, anon;
grant execute on function public.record_payment(uuid, integer, date, public.payment_method, text, uuid) to authenticated;
