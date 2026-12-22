// Revisão geral antes do piloto: mensalidades (20270101000700, S840 a S849).
import { replaceInFunction } from "../lib/sabotage.mjs";

const GENERATE = "public.generate_invoices(uuid, date, uuid[])";
const PAY = "public.record_payment(uuid, integer, date, public.payment_method, text, uuid)";
const PAY_PLATFORM = "public.record_platform_payment(uuid, integer, date, text, text, uuid)";
const SUBSCRIBE =
  "public.subscribe_student(uuid, uuid, date, public.discount_kind, integer, smallint, text)";
const LOCK =
  "perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || v_s.academy_id::text, 0));";
const REVERSED = "p.reversed_at is not null\n           or ";

export const sprint = "revisao-dinheiro";
export const files = ["54_invoice_due_dates", "24_payment_request_id"];
export const sabotages = [
  [
    "S840 a mensalidade que vence hoje nasce vencendo hoje",
    replaceInFunction("S840", GENERATE, "c.due_on <= v_today", "c.due_on < v_today"),
  ],
  [
    "S841 a do mês que já passou também muda de data",
    replaceInFunction(
      "S841",
      GENERATE,
      " and p_competence >= date_trunc('month', v_today)::date",
      "",
    ),
  ],
  [
    "S842 o vencimento não pode passar do fim do mês (a geração do dia 25 em diante é recusada)",
    `alter table public.invoices drop constraint invoices_due_in_competence;
     alter table public.invoices add constraint invoices_due_in_competence check (
       due_on between competence and (competence + interval '1 month - 1 day')::date) not valid;`,
  ],
  [
    "S843 a cancelada volta a cobrar sozinha na próxima geração",
    replaceInFunction(
      "S843",
      GENERATE,
      "(i.id = any (p_cancelled_invoice_ids)) is not true",
      "false",
    ),
  ],
  [
    "S844 a cancelada volta a travar o mês da ligação",
    `drop index public.invoices_subscription_competence_unique;
     create unique index invoices_subscription_competence_unique
       on public.invoices (subscription_id, competence);`,
  ],
  [
    "S845 a cancelada conta por aluno, não por ligação",
    replaceInFunction("S845", GENERATE, "i.subscription_id = c.id and ", ""),
  ],
  [
    "S846 o reenvio com outros dados devolve o pagamento antigo",
    replaceInFunction(
      "S846",
      PAY,
      "if v_mismatch then raise exception 'payment_request_mismatch'; end if;",
      "",
    ),
  ],
  [
    "S847 o reenvio de um pagamento estornado devolve o estornado",
    replaceInFunction("S847", PAY, REVERSED, ""),
  ],
  [
    "S848 o reenvio da fatura da BeltFlow com outros dados devolve o pagamento antigo",
    replaceInFunction(
      "S848",
      PAY_PLATFORM,
      "if v_mismatch then raise exception 'payment_request_mismatch'; end if;",
      "",
    ),
  ],
  ["S849 ligar a um plano não espera a geração", replaceInFunction("S849", SUBSCRIBE, LOCK, "")],
  [
    "S849a ligar a um plano trava o aluno antes de pedir a trava da geração",
    [
      replaceInFunction("S849a", SUBSCRIBE, LOCK, ""),
      replaceInFunction(
        "S849a",
        SUBSCRIBE,
        "if v_s.archived_at is not null",
        `${LOCK}\n  if v_s.archived_at is not null`,
      ),
    ].join("\n"),
  ],
  [
    "S849b visitante sem conta gera mensalidades",
    "grant execute on function public.generate_invoices(uuid, date, uuid[]) to anon;",
  ],
  [
    "S849c o admin gera mensalidades",
    replaceInFunction(
      "S849c",
      GENERATE,
      "array['owner', 'financial']",
      "array['owner', 'financial', 'admin']",
    ),
  ],
  [
    "S849d gerar de novo cobra também quem a tela não mostrou",
    replaceInFunction(
      "S849d",
      GENERATE,
      "(i.id = any (p_cancelled_invoice_ids)) is not true",
      "p_cancelled_invoice_ids is null",
    ),
  ],
  [
    "S849e uma lista com id nulo libera todas as canceladas",
    replaceInFunction(
      "S849e",
      GENERATE,
      "(i.id = any (p_cancelled_invoice_ids)) is not true",
      "not (i.id = any (coalesce(p_cancelled_invoice_ids, '{}')))",
    ),
  ],
];
