-- =============================================================================
-- BeltFlow — Sprint 19c: o professor que o dono liberar dá baixa em pagamentos
-- (docs/sprints/SPRINT_19_PLAN.md, itens 9 a 11; contrato docs/sprints/sprint-19/CONTRACT_19C.md)
--
--   1. A marca "Registra pagamentos" ('payments.record') no vínculo de professor, ao lado de "Aprova graduações".
--   2. start_invoice_search e find_open_invoices: as mensalidades em aberto de quem ele procurou, e só delas.
--   3. record_payment aceita o professor com a marca, com data de hoje ou de ontem.
--   4. my_received_payments e my_payment_receipt: só o que ele mesmo registrou.
--   5. O professor não troca o e-mail da própria ficha nem da de filho dele: é por ele que o banco sabe que é dele.
--
-- O professor continua sem ler payments, invoices, planos e assinaturas: nenhuma policy muda. Estornar, cancelar, gerar e
-- mexer em planos continuam com o dono e o financeiro.
--
-- Não destrutiva: nenhuma tabela, coluna ou linha muda; dois CHECKs passam a aceitar um valor a mais; as funções
-- recriadas partem dos corpos em vigor (20261221000100, 20270101000700, 20270101001700 e 20270101002200).
-- =============================================================================

alter table public.academy_memberships drop constraint academy_memberships_permissions_check;
alter table public.academy_memberships add constraint academy_memberships_permissions_check
  check (permissions <@ array['graduation.approve', 'payments.record']);
alter table private.action_rate_limits drop constraint action_rate_limits_bucket;
alter table private.action_rate_limits add constraint action_rate_limits_bucket check (bucket in (
  'student_import', 'student_import_preview', 'data_export', 'support_message', 'invitation', 'open_invoice_search'));

-- -----------------------------------------------------------------------------
-- A marca
-- -----------------------------------------------------------------------------
-- As duas marcas são independentes: ligar ou desligar uma não mexe na outra.
create or replace function public.set_graduation_approver(p_membership_id uuid, p_allowed boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_m public.academy_memberships;
begin
  select * into v_m from public.academy_memberships m where m.id = p_membership_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_m.academy_id, array['owner']::public.academy_role[]);
  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;
  if v_m.status <> 'active' or v_m.role <> 'instructor' then raise exception 'approver_must_be_instructor'; end if;
  if p_allowed is null then raise exception 'invalid_graduation_input'; end if;

  if p_allowed and not ('graduation.approve' = any (v_m.permissions)) then
    update public.academy_memberships set permissions = array_append(permissions, 'graduation.approve') where id = v_m.id;
  elsif not p_allowed and 'graduation.approve' = any (v_m.permissions) then
    update public.academy_memberships set permissions = array_remove(permissions, 'graduation.approve') where id = v_m.id;
  end if;
end;
$$;

-- Só o dono, só em professor ativo. Trocar de papel (change_member_role) ou sair da equipe (remove_member) já esvazia as
-- marcas, e o CHECK academy_memberships_permissions_instructor_only não deixa sobrar em outro papel.
create function public.set_payment_recorder(p_membership_id uuid, p_allowed boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_m public.academy_memberships;
begin
  select * into v_m from public.academy_memberships m where m.id = p_membership_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_m.academy_id, array['owner']::public.academy_role[]);
  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;
  if v_m.status <> 'active' or v_m.role <> 'instructor' or p_allowed is null then
    raise exception 'recorder_must_be_instructor';
  end if;

  if p_allowed <> ('payments.record' = any (v_m.permissions)) then
    update public.academy_memberships m
    set permissions = case when p_allowed then array_append(m.permissions, 'payments.record')
                           else array_remove(m.permissions, 'payments.record') end
    where m.id = v_m.id;
  end if;
end;
$$;

-- O portão do professor: recebe o papel que a porta de cada função acabou de conferir. Dono e financeiro passam.
create function private.require_payment_mark(p_academy_id uuid, p_role public.academy_role)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_role = 'instructor' and not private.has_permission(p_academy_id, 'payments.record') then
    raise exception 'forbidden';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Achar o que receber
-- -----------------------------------------------------------------------------
-- Em duas chamadas, para o limite por hora valer. O que uma função conta some quando a requisição falha depois dela, e pela
-- API quem chama faz isso de propósito: uma conversão no select ou um filtro que dá erro desfaz a contagem, e o erro (ou a
-- falta dele) conta o que havia na resposta. Por isso a primeira chamada conta e devolve só uma senha, sem dado nenhum; a
-- segunda mostra o resultado, e só daquela busca, com a senha já gravada. Desfeita a primeira, não há senha.
create table private.invoice_search_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Só o resumo do que foi procurado: o nome não fica guardado.
  query_hash bytea not null,
  created_at timestamptz not null default clock_timestamp()
);
create index invoice_search_tickets_user_idx on private.invoice_search_tickets (user_id);
alter table private.invoice_search_tickets enable row level security;
revoke all on private.invoice_search_tickets from public, anon, authenticated, service_role;

create function private.invoice_search_hash(p_academy_id uuid, p_search text, p_student_id uuid)
returns bytea
language sql stable set search_path = ''
as $$
  select sha256(convert_to(jsonb_build_array(p_academy_id, p_search, p_student_id)::text, 'UTF8'));
$$;

-- O professor faz até 120 por hora, e toda busca que ganhou senha conta, ache ou não. A de número 120 fica no Histórico.
-- Dono e financeiro já leem a tabela: sem limite.
create function public.start_invoice_search(p_academy_id uuid, p_search text default null, p_student_id uuid default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);
  perform private.require_payment_mark(p_academy_id, v_role);
  if v_role = 'instructor' then
    perform private.consume_rate_limit('open_invoice_search', v_uid, 120, interval '1 hour');
    if (select r.count from private.action_rate_limits r where r.bucket = 'open_invoice_search' and r.key = v_uid
          and r.window_start = private.rate_limit_window(interval '1 hour')) = 120 then
      insert into public.audit_logs (academy_id, actor_id, action, entity, new_data)
      values (p_academy_id, v_uid, 'insert', 'invoice_searches', jsonb_build_object('count', 120));
    end if;
  end if;
  delete from private.invoice_search_tickets t where t.user_id = v_uid and t.created_at < now() - interval '2 minutes';
  insert into private.invoice_search_tickets (user_id, query_hash)
  values (v_uid, private.invoice_search_hash(p_academy_id, p_search, p_student_id))
  returning id into v_id;
  return v_id;
end;
$$;

-- Pelo aluno escolhido ou por uma busca: a matrícula, ou o começo das palavras do nome do aluno ou do responsável, sem
-- acento. A busca que serve para mais de 10 alunos, devendo ou não, não devolve nada: pede mais uma palavra. Assim, "mar"
-- não vira a lista de quem deve.
-- Devolve só o que falta pagar de cada mês, numa lista jsonb. Nada de plano, desconto, valor cheio, observação nem total.
create function public.find_open_invoices(p_ticket uuid, p_academy_id uuid, p_search text default null, p_student_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date;
  v_words text[];
  v_number integer;
  v_ids uuid[];
begin
  perform private.require_payment_mark(p_academy_id,
    private.require_role(p_academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]));
  -- A senha é da pessoa, desta busca, de até 2 minutos, e de uma requisição anterior: now() é o começo desta.
  if not exists (
    select 1 from private.invoice_search_tickets t
    where t.id = p_ticket and t.user_id = (select auth.uid())
      and t.query_hash = private.invoice_search_hash(p_academy_id, p_search, p_student_id)
      and t.created_at < now() and t.created_at >= now() - interval '2 minutes') then
    raise exception 'invoice_search_expired';
  end if;

  if p_student_id is not null then
    v_ids := array(select s.id from public.students s where s.id = p_student_id and s.academy_id = p_academy_id);
    if cardinality(v_ids) = 0 then raise exception 'not_found'; end if;
  else
    v_words := array(select w from regexp_split_to_table(private.normalize_search(left(p_search, 120)), '[^a-z0-9]+') w where w <> '');
    if cardinality(v_words) = 1 and v_words[1] ~ '^[0-9]{1,9}$' then
      v_number := v_words[1]::integer;
    elsif not exists (select 1 from unnest(v_words) w where w ~ '[a-z].*[a-z].*[a-z]') then
      raise exception 'invoice_search_short';
    end if;
    v_ids := array(
      select s.id from public.students s
      where s.academy_id = p_academy_id and not private.is_erased_student(s.id)
        and case when v_number is not null then s.registration_number = v_number
              else private.name_has_words(s.full_name, v_words)
                or exists (select 1 from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
                           where sg.student_id = s.id and sg.academy_id = p_academy_id
                             and private.name_has_words(g.full_name, v_words)) end
      limit 11);
    if cardinality(v_ids) > 10 then raise exception 'invoice_search_broad'; end if;
  end if;

  v_today := private.today_in(p_academy_id);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'student_id', s.id, 'student_name', s.full_name, 'registration_number', s.registration_number,
             'guardian_name', m.guardian_name, 'invoice_id', i.id, 'competence', i.competence,
             'balance_cents', i.amount_cents - i.paid_cents, 'due_on', i.due_on, 'status', i.status,
             'overdue', i.due_on < v_today)
           order by s.full_name, s.id, i.due_on, i.competence), '[]'::jsonb)
    from public.students s
    cross join lateral (
      -- Só o responsável que a busca achou, e só quando o nome do aluno não serviu.
      select case when v_words is not null and v_number is null and not private.name_has_words(s.full_name, v_words) then (
        select g.full_name from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
        where sg.student_id = s.id and sg.academy_id = p_academy_id and private.name_has_words(g.full_name, v_words)
        order by g.full_name, g.id limit 1) end as guardian_name
    ) m
    cross join lateral (
      select * from public.invoices v
      where v.student_id = s.id and v.academy_id = p_academy_id and v.status in ('open', 'partial')
      order by v.due_on, v.competence, v.id limit 12
    ) i
    where s.id = any (v_ids));
end;
$$;

-- Cada palavra é o começo de alguma palavra do nome: "ana li" acha "Ana Beatriz Lima", e não "Mariana".
create function private.name_has_words(p_name text, p_words text[])
returns boolean
language sql stable set search_path = ''
as $$
  select cardinality(p_words) > 0 and not exists (
    select 1 from unnest(p_words) w
    where strpos(' ' || regexp_replace(private.normalize_search(p_name), '[^a-z0-9]+', ' ', 'g'), ' ' || w) = 0);
$$;

-- -----------------------------------------------------------------------------
-- Registrar
-- -----------------------------------------------------------------------------
-- O professor com a marca, com as mesmas travas. A data é de hoje ou de ontem: o acerto dele é do dia. O reenvio só
-- devolve o pagamento que ele mesmo gravou. E ele não dá baixa na própria mensalidade nem na de filho dele.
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
  v_role public.academy_role;
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);
  perform private.require_payment_mark(v_inv.academy_id, v_role);
  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.
  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;
  -- A espera na fila pode ser longa: o papel e a marca valem os de agora, e não os de quando ele enviou.
  v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);
  perform private.require_payment_mark(v_inv.academy_id, v_role);
  -- Reenvio do mesmo formulário: devolve o pagamento já gravado (antes das checagens de saldo, que
  -- recusariam o reenvio de quem quitou a mensalidade). Já estornado, ou com outros dados, recusa:
  -- devolvê-lo diria "registrado" sem gravar o que a pessoa acabou de digitar.
  if p_request_id is not null then
    select p.id, p.reversed_at is not null
           or (v_role = 'instructor' and p.recorded_by <> (select auth.uid()))
           or (p.amount_cents, p.paid_on, p.method, p.reference)
              is distinct from (p_amount_cents, p_paid_on, p_method, nullif(btrim(p_reference), ''))
      into v_id, v_mismatch
    from public.payments p where p.invoice_id = v_inv.id and p.request_id = p_request_id;
    if v_mismatch then raise exception 'payment_request_mismatch'; end if;
    if found then return v_id; end if;
  end if;
  if v_role = 'instructor' and private.acts_on_own_student(v_inv.student_id) then raise exception 'payment_own_student'; end if;
  if v_inv.status = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  if v_inv.status = 'paid' then raise exception 'invoice_paid'; end if;
  if p_amount_cents is null or p_amount_cents < 1 then raise exception 'invalid_amount'; end if;
  if p_amount_cents > v_inv.amount_cents - v_inv.paid_cents then raise exception 'payment_exceeds_balance'; end if;
  if p_paid_on is null or not isfinite(p_paid_on) or p_paid_on > private.today_in(v_inv.academy_id)
     or p_paid_on < v_inv.competence - interval '1 year' then
    raise exception 'invalid_payment_date';
  end if;
  if v_role = 'instructor' and p_paid_on < private.today_in(v_inv.academy_id) - 1 then
    raise exception 'payment_date_window';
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

-- -----------------------------------------------------------------------------
-- O que ele mesmo recebeu
-- -----------------------------------------------------------------------------
-- Pela data do pagamento, como o Caixa: de hoje a 7 dias atrás. Os totais vêm repetidos em cada linha; o estornado tem o
-- seu, fora do recebido. Vale também para o dono e o financeiro, só com os deles.
create function public.my_received_payments(p_academy_id uuid, p_on date)
returns table (payment_id uuid, student_name text, competence date, amount_cents integer, method public.payment_method,
  recorded_at timestamptz, reversed boolean, received_total_cents bigint, reversed_total_cents bigint)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
begin
  perform private.require_payment_mark(p_academy_id,
    private.require_read_role(p_academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]));
  v_today := private.today_in(p_academy_id);
  if p_on is null or p_on < v_today - 7 or p_on > v_today then raise exception 'invalid_period'; end if;
  return query
  select p.id, s.full_name, i.competence, p.amount_cents, p.method, p.recorded_at, p.reversed_at is not null,
         coalesce(sum(p.amount_cents) filter (where p.reversed_at is null) over (), 0)::bigint,
         coalesce(sum(p.amount_cents) filter (where p.reversed_at is not null) over (), 0)::bigint
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  join public.students s on s.id = i.student_id
  where p.academy_id = p_academy_id and p.paid_on = p_on and p.recorded_by = (select auth.uid())
  order by p.reversed_at is not null, p.recorded_at, p.id;
end;
$$;

-- O recibo de um pagamento que ele mesmo registrou. O de outra pessoa não existe para ele; o estornado não tem recibo.
create function public.my_payment_receipt(p_payment_id uuid)
returns table (academy_name text, student_name text, competence date, amount_cents integer, paid_on date,
  method public.payment_method)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pay public.payments;
begin
  select * into v_pay from public.payments p where p.id = p_payment_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_payment_mark(v_pay.academy_id,
    private.require_read_role(v_pay.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]));
  if v_pay.recorded_by <> (select auth.uid()) then raise exception 'not_found'; end if;
  if v_pay.reversed_at is not null then raise exception 'payment_reversed'; end if;
  return query
  select a.name, s.full_name, i.competence, v_pay.amount_cents, v_pay.paid_on, v_pay.method
  from public.invoices i
  join public.students s on s.id = i.student_id
  join public.academies a on a.id = i.academy_id
  where i.id = v_pay.invoice_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Quem registrou, para quem vê o Financeiro
-- -----------------------------------------------------------------------------
-- A equipe de agora e a de antes. O RLS de profiles esconde quem saiu, e o Caixa chamava de "conta removida" o professor que
-- recebeu o dinheiro: o dono não sabia com quem acertar. Cada um muda o próprio nome: o papel vem junto, e quem tem o mesmo
-- nome de outra pessoa da equipe, sem contar acento, maiúscula e pontuação, vem também com o e-mail da conta.
create function public.payment_people(p_academy_id uuid)
returns table (user_id uuid, full_name text, role public.academy_role, removed boolean, email text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);
  return query
  with team as (
    select m.user_id, btrim(p.full_name) as full_name, m.role, m.status = 'removed' as removed,
           regexp_replace(private.normalize_search(p.full_name), '[^a-z0-9]+', '', 'g') as name_key
    from public.academy_memberships m
    join public.profiles p on p.id = m.user_id
    where m.academy_id = p_academy_id
  )
  select t.user_id, t.full_name, t.role, t.removed,
         case when count(*) over (partition by t.name_key) > 1
              then (select lower(u.email) from auth.users u where u.id = t.user_id) end
  from team t
  order by t.user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- A própria ficha continua sendo a dele
-- -----------------------------------------------------------------------------
-- "O próprio aluno" (private.acts_on_own_student) sai da conta ligada e do e-mail da ficha, e o professor edita fichas. Sem
-- esta trava, ele trocava o e-mail, dava baixa na própria mensalidade (ou aprovava a própria faixa) e devolvia o e-mail. Vale
-- para todo professor e por qualquer caminho. O dono e o administrador trocam.
create function private.forbid_own_record_email_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_own boolean;
begin
  if new.email is not distinct from old.email or private.actor_role(old.academy_id) is distinct from 'instructor' then
    return new;
  end if;
  if tg_table_name = 'students' then
    v_own := private.acts_on_own_student(old.id);
  else
    v_own := coalesce(old.profile_id = (select auth.uid()), false)
             or coalesce(old.email = private.current_user_email(), false);
  end if;
  if v_own then raise exception 'own_record_email'; end if;
  return new;
end;
$$;
create trigger students_own_email before update of email on public.students
  for each row execute function private.forbid_own_record_email_change();
create trigger guardians_own_email before update of email on public.guardians
  for each row execute function private.forbid_own_record_email_change();

-- O outro lado do mesmo e-mail: o da conta. O app não tem tela para trocar, mas o login aceita o pedido pela API. A conta do
-- professor não muda de e-mail enquanto uma ficha da academia dele só for reconhecida por ele.
create function private.forbid_account_email_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.academy_memberships m
    where m.user_id = old.id and m.status = 'active' and m.role = 'instructor'
      and (exists (select 1 from public.students s where s.academy_id = m.academy_id and s.email = lower(old.email)
                     and s.profile_id is distinct from old.id)
        or exists (select 1 from public.guardians g where g.academy_id = m.academy_id and g.email = lower(old.email)
                     and g.profile_id is distinct from old.id))) then
    raise exception 'own_record_email';
  end if;
  return new;
end;
$$;
create trigger on_auth_user_email_changed before update of email on auth.users
  for each row when (lower(old.email) is distinct from lower(new.email))
  execute function private.forbid_account_email_change();

revoke all on function private.forbid_own_record_email_change() from public, anon, authenticated, service_role;
revoke all on function private.forbid_account_email_change() from public, anon, authenticated, service_role;
revoke all on function private.require_payment_mark(uuid, public.academy_role) from public, anon, authenticated, service_role;
revoke all on function private.name_has_words(text, text[]) from public, anon, authenticated, service_role;
revoke all on function public.set_payment_recorder(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_payment_recorder(uuid, boolean) to authenticated;
-- Quanto falta da mensalidade logo depois de ele registrar: outra pessoa pode ter recebido uma parte com a tela dele aberta.
-- Só do pagamento dele, e só por uma hora: depois, é na busca, que conta no limite.
create function public.my_payment_balance(p_payment_id uuid)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_pay public.payments;
begin
  select * into v_pay from public.payments p where p.id = p_payment_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_payment_mark(v_pay.academy_id,
    private.require_read_role(v_pay.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]));
  if v_pay.recorded_by <> (select auth.uid()) or v_pay.recorded_at < now() - interval '1 hour' then
    raise exception 'not_found';
  end if;
  return (select i.amount_cents - i.paid_cents from public.invoices i where i.id = v_pay.invoice_id);
end;
$$;

revoke all on function public.my_payment_balance(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_payment_balance(uuid) to authenticated;
revoke all on function private.invoice_search_hash(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.start_invoice_search(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.start_invoice_search(uuid, text, uuid) to authenticated;
revoke all on function public.find_open_invoices(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.find_open_invoices(uuid, uuid, text, uuid) to authenticated;
revoke all on function public.my_received_payments(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.my_received_payments(uuid, date) to authenticated;
revoke all on function public.payment_people(uuid) from public, anon, authenticated, service_role;
grant execute on function public.payment_people(uuid) to authenticated;
revoke all on function public.my_payment_receipt(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_payment_receipt(uuid) to authenticated;

create index payments_recorder_idx on public.payments (academy_id, recorded_by, paid_on);

-- -----------------------------------------------------------------------------
-- Histórico: a marca nova pelo nome dela, quem chegou ao limite de buscas e quem mudou o próprio nome
-- -----------------------------------------------------------------------------
-- A troca do próprio nome, em toda academia que mostra esse nome: a equipe de agora e a de antes. Com o nome do dono, o
-- professor passava por ele no Caixa e no próprio Histórico, sem deixar rastro.
create function private.audit_profile_name()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Sem ninguém logado, é a exclusão de dados ou da conta: o nome sai também do Histórico.
  if tg_op = 'DELETE' or ((select auth.uid()) is null and btrim(new.full_name) = '') then
    delete from public.audit_logs l where l.entity = 'profiles' and l.entity_id = old.id::text;
    return null;
  end if;
  insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data)
  select m.academy_id, (select auth.uid()), 'update', 'profiles', old.id::text,
         jsonb_build_object('full_name', old.full_name), jsonb_build_object('full_name', new.full_name)
  from public.academy_memberships m where m.user_id = old.id;
  return null;
end;
$$;
create trigger profiles_name_audit after update of full_name on public.profiles
  for each row when (old.full_name is distinct from new.full_name) execute function private.audit_profile_name();
create trigger profiles_name_erased after delete on public.profiles
  for each row execute function private.audit_profile_name();
revoke all on function private.audit_profile_name() from public, anon, authenticated, service_role;

insert into private.audit_entities (entity, kind, label, noun) values
  ('profiles', 'team', 'Nome na conta', 'o nome de uma conta'),
  ('invoice_searches', 'payments', 'Buscas em Receber', 'uma busca de mensalidade');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('profiles', 'full_name', 'Nome', true, true, 'text', null),
  ('invoice_searches', 'count', 'Buscas em uma hora', true, true, 'number', null);

create or replace function private.audit_format(p_value jsonb, p_format text, p_domain text, p_tz text)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_text text;
  v_cents numeric;
  v_money text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  v_text := p_value #>> '{}';
  case p_format
    when 'money' then
      v_cents := v_text::numeric;
      v_money := to_char(abs(v_cents) / 100.0, 'FM999,999,999,990.00');
      return case when v_cents < 0 then '-' else '' end
             || 'R$ ' || translate(v_money, ',.', '.,');
    -- Sprint 12: os primeiros números com casa decimal no Histórico (62,5).
    when 'number' then return translate(v_text, '.', ',');
    when 'date' then return to_char(v_text::date, 'DD/MM/YYYY');
    when 'month' then return to_char(v_text::date, 'MM/YYYY');
    when 'datetime' then return to_char(v_text::timestamptz at time zone p_tz, 'DD/MM/YYYY HH24:MI');
    when 'time' then return left(v_text, 5);
    when 'weekday' then
      return (array['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira',
                    'sexta-feira', 'sábado'])[v_text::int + 1];
    when 'bool' then return case when v_text::boolean then 'Sim' else 'Não' end;
    when 'enum' then
      return coalesce((select l.label from private.audit_value_labels l
                       where l.domain = p_domain and l.value = v_text), 'valor não reconhecido');
    when 'permissions' then
      return coalesce((select string_agg(case x when 'graduation.approve' then 'Aprova graduações'
                                               when 'payments.record' then 'Registra pagamentos' else 'valor não reconhecido' end, ', ' order by x)
                       from jsonb_array_elements_text(case when jsonb_typeof(p_value) = 'array' then p_value else '[]'::jsonb end) as t (x)),
                      'nenhuma');
    else
      return case when char_length(v_text) > 80 then left(v_text, 79) || '…' else v_text end;
  end case;
exception when others then
  -- Valor que não cabe no formato (mudança de tipo no futuro): melhor não mostrar do que errar.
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
      if not coalesce((p_old -> 'permissions') ? 'payments.record', false)
         and coalesce((p_new -> 'permissions') ? 'payments.record', false) then
        return 'deu a marca Registra pagamentos';
      end if;
      if coalesce((p_old -> 'permissions') ? 'payments.record', false)
         and not coalesce((p_new -> 'permissions') ? 'payments.record', false)
         and (p_old ->> 'role') is not distinct from (p_new ->> 'role') then
        return 'tirou a marca Registra pagamentos';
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
    -- Sprint 19b: dias sem aula e ausência combinada.
    when 'no_class_periods' then
      if p_action = 'insert' then return 'registrou dias sem aula'; end if;
      if p_action = 'delete' then return 'desfez os dias sem aula'; end if;
    when 'no_class_period_classes' then
      if p_action = 'insert' then return 'pôs uma turma nos dias sem aula'; end if;
      if p_action = 'delete' then return 'tirou uma turma dos dias sem aula'; end if;
    when 'student_planned_absences' then
      if p_action = 'insert' then return 'registrou a ausência combinada de um aluno'; end if;
      if p_action = 'delete' then return 'tirou a ausência combinada de um aluno'; end if;
      return 'mudou a data da ausência combinada de um aluno';
    when 'data_exports' then
      if p_action = 'insert' then return 'exportou os dados da academia'; end if;
    -- Sprint 19c.
    when 'profiles' then
      return 'mudou o próprio nome';
    when 'invoice_searches' then
      return 'chegou ao limite de buscas de mensalidade por hora';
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
