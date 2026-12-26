// Revisão geral antes do piloto: assinatura da academia na BeltFlow (20270101000200, S640 a S669).
import { replaceInFunction } from "../lib/sabotage.mjs";

// Frente A (cobranca): 20270101000200_platform_billing_review.sql, pega pelo pgTAP 49.
export const sprint = "revisao-cobranca";
export const files = ["49_platform_billing_review"];

const PILOT = "public.start_academy_pilot(uuid, date, text)";
const EXTEND = "public.extend_trial(uuid, integer, text)";
const RECORD = "public.record_platform_payment(uuid, integer, date, text, text, uuid)";
const GENERATE = "private.create_platform_invoices(date, uuid, date, boolean)";
/** A trava consultiva da geração, nas três funções da A4. */
const LOCK = "perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));";
const PAYMENTS_GUARD = "private.platform_payments_guard()";

export const sabotages = [
  // ---------------------------------------------------------------- A1: pôr em piloto
  [
    "S640 o dono se põe em piloto",
    replaceInFunction("S640", PILOT, "perform private.require_platform_admin();", ""),
  ],
  [
    "S641 piloto sem motivo",
    replaceInFunction(
      "S641",
      PILOT,
      "v_reason := private.platform_reason(p_reason);",
      "v_reason := coalesce(nullif(btrim(p_reason), ''), 'Sem motivo');",
    ),
  ],
  ["S642 fim do piloto no passado", replaceInFunction("S642", PILOT, "p_until < v_today or ", "")],
  [
    "S643 fim do piloto depois de um ano",
    replaceInFunction("S643", PILOT, " or p_until > (v_today + interval '1 year')::date", ""),
  ],
  [
    "S644 piloto com fatura em aberto",
    replaceInFunction("S644", PILOT, "i.status <> 'cancelled') then", "i.status = 'paid') then"),
  ],
  [
    "S645 só a fatura em aberto impede o piloto (paga e paga em parte passam)",
    replaceInFunction("S645", PILOT, "i.status <> 'cancelled') then", "i.status = 'open') then"),
  ],
  [
    "S646 a suspensa vira piloto",
    replaceInFunction(
      "S646",
      PILOT,
      "'{trial,active}'::text[]",
      "'{trial,active,suspended}'::text[]",
    ),
  ],
  [
    "S647 a encerrada vira piloto",
    replaceInFunction(
      "S647",
      PILOT,
      "'{trial,active}'::text[]",
      "'{trial,active,cancelled}'::text[]",
    ),
  ],
  [
    "S648 o fim do teste fica na assinatura do piloto",
    replaceInFunction("S648", PILOT, "trial_ends_on = null, ", ""),
  ],
  [
    "S649 o início da cobrança fica na assinatura do piloto",
    replaceInFunction("S649", PILOT, ", billing_starts_on = null", ""),
  ],
  [
    "S650 a data do piloto não é gravada ao entrar",
    replaceInFunction(
      "S650",
      PILOT,
      "set pilot_until = p_until, trial_ends_on = null",
      "set trial_ends_on = null",
    ),
  ],
  [
    "S651 mudar a data do piloto sem evento",
    replaceInFunction(
      "S651",
      PILOT,
      "set pilot_until = p_until, updated_by = (select auth.uid())\n    where s.academy_id = p_academy_id;",
      "set pilot_until = p_until, updated_by = (select auth.uid())\n    where s.academy_id = p_academy_id; return;",
    ),
  ],
  [
    "S652 repetir a mesma data grava de novo",
    replaceInFunction(
      "S652",
      PILOT,
      "if v_sub.pilot_until is not distinct from p_until then return; end if;",
      "",
    ),
  ],
  [
    "S653 o anônimo executa start_academy_pilot",
    "grant execute on function public.start_academy_pilot(uuid, date, text) to anon;",
  ],

  // ---------------------------------------------------------------- A3: reenvio do pagamento
  [
    "S654 a situação da fatura é conferida antes do id do envio (o reenvio de quem quitou vira erro)",
    replaceInFunction(
      "S654",
      RECORD,
      "if p_request_id is not null then",
      "if v_invoice.status = any ('{paid,cancelled}'::text[]) then raise exception 'platform_invoice_invalid'; end if; if p_request_id is not null then",
    ),
  ],

  // ---------------------------------------------------------------- A2: estender o teste
  [
    "S655 a fatura do mês antigo continua em aberto",
    replaceInFunction("S655", EXTEND, "i.period < v_month", "false"),
  ],
  [
    "S656 a fatura é cancelada sem evento",
    replaceInFunction(
      "S656",
      EXTEND,
      "perform private.platform_event(p_academy_id, 'invoice_cancelled'",
      "perform concat(p_academy_id, 'invoice_cancelled'",
    ),
  ],
  [
    "S657 a fatura paga em parte também é cancelada",
    replaceInFunction(
      "S657",
      EXTEND,
      "i.status = 'open' and i.period < v_month\n      and not exists (select 1 from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null)",
      "i.status = any ('{open,partial}'::text[]) and i.period < v_month",
    ),
  ],
  [
    "S658 o dia do vencimento não acompanha o novo fim",
    replaceInFunction(
      "S658",
      EXTEND,
      "case when s.due_day = least(extract(day from v_sub.trial_ends_on + 1)::integer, 28)",
      "case when false",
    ),
  ],
  [
    "S659 o dia escolhido à mão é trocado",
    replaceInFunction(
      "S659",
      EXTEND,
      "case when s.due_day = least(extract(day from v_sub.trial_ends_on + 1)::integer, 28)",
      "case when true",
    ),
  ],
  [
    "S660 o novo dia do vencimento sem o teto de 28",
    replaceInFunction(
      "S660",
      EXTEND,
      "then least(extract(day from v_new_end + 1)::integer, 28)",
      "then extract(day from v_new_end + 1)::integer",
    ),
  ],
  [
    "S661 o padrão antigo comparado sem o teto de 28",
    replaceInFunction(
      "S661",
      EXTEND,
      "case when s.due_day = least(extract(day from v_sub.trial_ends_on + 1)::integer, 28)",
      "case when s.due_day = extract(day from v_sub.trial_ends_on + 1)::integer",
    ),
  ],
  [
    "S662 o motivo do cancelamento não cita a extensão",
    replaceInFunction(
      "S662",
      EXTEND,
      "'Teste estendido até ' || to_char(v_new_end, 'DD/MM/YYYY') || ': ' || v_reason",
      "v_reason",
    ),
  ],
  [
    "S663 o motivo longo cortado com espaço no fim",
    replaceInFunction("S663", EXTEND, "btrim(left(", "(left("),
  ],
  [
    "S664 só a fatura do dia seguinte ao fim antigo muda de vencimento (a de fevereiro vence dentro do teste)",
    replaceInFunction(
      "S664",
      EXTEND,
      "i.period = v_month and i.due_on < v_new_end + 1",
      "i.period = v_month and i.due_on = v_sub.trial_ends_on + 1",
    ),
  ],

  // ---------------------------------------------------------------- A3: reenvio do pagamento
  [
    "S665 o id do envio não é consultado",
    replaceInFunction("S665", RECORD, "if p_request_id is not null then", "if false then"),
  ],
  [
    "S666 o id do envio não é gravado",
    replaceInFunction(
      "S666",
      RECORD,
      "(select auth.uid()),\n          p_request_id)",
      "(select auth.uid()),\n          null)",
    ),
  ],
  [
    "S667 o id do envio vale para qualquer fatura",
    replaceInFunction(
      "S667",
      RECORD,
      "where p.invoice_id = p_invoice_id and p.request_id = p_request_id;",
      "where p.request_id = p_request_id;",
    ),
  ],
  [
    "S668 o id do envio muda depois de gravado",
    replaceInFunction(
      "S668",
      PAYMENTS_GUARD,
      "or new.request_id is distinct from old.request_id",
      "",
    ),
  ],
  [
    "S669 dois pagamentos com o mesmo id de envio na mesma fatura",
    "drop index public.platform_payments_invoice_request_unique;",
  ],
  [
    "S669a o reenvio de um pagamento cancelado devolve o cancelado (a tela diria que registrou)",
    replaceInFunction(
      "S669a",
      RECORD,
      "if v_voided then raise exception 'payment_request_mismatch'; end if;",
      "",
    ),
  ],
  [
    "S669b o pagamento cancelado some da busca pelo id do envio (e o índice único derruba o reenvio)",
    replaceInFunction(
      "S669b",
      RECORD,
      "and p.request_id = p_request_id;",
      "and p.request_id = p_request_id and p.voided_at is null;",
    ),
  ],

  // ---------------------------------------------------------------- A4: gerar, estender e piloto em fila
  ["S669c gerar não pega a trava da geração", replaceInFunction("S669c", GENERATE, LOCK, "")],
  ["S669d estender não pega a trava da geração", replaceInFunction("S669d", EXTEND, LOCK, "")],
  ["S669e pôr em piloto não pega a trava da geração", replaceInFunction("S669e", PILOT, LOCK, "")],
  [
    "S669f gerar só pega a trava depois de ler quem vai ser cobrado",
    [
      replaceInFunction("S669f", GENERATE, LOCK, ""),
      replaceInFunction(
        "S669f",
        GENERATE,
        "into v_ids from ins;",
        `into v_ids from ins;\n  ${LOCK}`,
      ),
    ].join("\n"),
  ],
  [
    "S669g estender trava só as faturas em aberto (a paga em parte fica de fora)",
    replaceInFunction(
      "S669g",
      EXTEND,
      "i.status <> 'cancelled' order by i.id for update",
      "i.status = 'open' order by i.id for update",
    ),
  ],

  // ---------------------------------------------------------------- quem lê o motivo
  [
    "S669h o dono lê no Histórico o motivo de cancelar a fatura e o pagamento",
    `update private.audit_field_map set show_value = true
     where entity in ('platform_invoices', 'platform_payments') and column_name in ('cancel_reason', 'void_reason');`,
  ],
];
