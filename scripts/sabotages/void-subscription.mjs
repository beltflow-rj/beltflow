// Revisão geral antes do piloto: anular a ligação do aluno com um plano (20270101000300, S670 a S689) e
// corrigir o último dia de um plano já encerrado (S720 a S729).
import { replaceInFunction } from "../lib/sabotage.mjs";

const VOID = "public.void_subscription(uuid, text)";
const END = "public.end_subscription(uuid, date)";
const SUBSCRIBE =
  "public.subscribe_student(uuid, uuid, date, public.discount_kind, integer, smallint, text)";
const LOCK =
  "perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || v_sub.academy_id::text, 0));";
const ENDED = "v_sub.ends_on is not null and (p_ends_on is null or p_ends_on >= v_sub.ends_on)";

export const sprint = "revisao-plano";
export const files = ["50_void_subscription"];
export const sabotages = [
  [
    "S670 o admin anula a ligação",
    replaceInFunction(
      "S670",
      VOID,
      "array['owner', 'financial']",
      "array['owner', 'financial', 'admin']",
    ),
  ],
  [
    "S671 anular sem conferir o papel",
    replaceInFunction(
      "S671",
      VOID,
      "perform private.require_role(v_sub.academy_id, array['owner', 'financial']::public.academy_role[]);",
      "",
    ),
  ],
  [
    "S672 visitante sem conta executa a função",
    "grant execute on function public.void_subscription(uuid, text) to anon;",
  ],
  [
    "S673 anula a mesma ligação duas vezes",
    replaceInFunction(
      "S673",
      VOID,
      "if v_sub.voided_at is not null then raise exception 'subscription_voided'; end if;",
      "",
    ),
  ],
  [
    "S674 anula com mensalidade",
    replaceInFunction(
      "S674",
      VOID,
      "i.subscription_id = v_sub.id and i.status <> 'cancelled'",
      "false",
    ),
  ],
  [
    "S675 só a mensalidade em aberto impede (a paga passa)",
    replaceInFunction("S675", VOID, "i.status <> 'cancelled'", "i.status = 'open'"),
  ],
  [
    "S676 a mensalidade cancelada também impede",
    replaceInFunction("S676", VOID, " and i.status <> 'cancelled'", ""),
  ],
  [
    "S677 motivo de qualquer tamanho",
    replaceInFunction("S677", VOID, " or char_length(v_reason) not between 3 and 300", ""),
  ],
  [
    "S678 a tabela sem os CHECKs da anulação",
    `alter table public.student_subscriptions
       drop constraint student_subscriptions_void_consistency,
       drop constraint student_subscriptions_void_reason_length;`,
  ],
  ["S679 anular sem a trava da geração", replaceInFunction("S679", VOID, LOCK, "")],
  [
    "S680 a geração usa outra chave de trava",
    replaceInFunction(
      "S680",
      "public.generate_invoices(uuid, date, uuid[])",
      "'generate_invoices:' || p_academy_id",
      "'invoices:' || p_academy_id",
    ),
  ],
  [
    "S681 a sobreposição conta a ligação anulada",
    replaceInFunction(
      "S681",
      SUBSCRIBE,
      "s.id is distinct from v_open.id and s.voided_at is null",
      "s.id is distinct from v_open.id",
    ),
  ],
  [
    "S682 a ligação anulada ainda é a aberta do aluno",
    replaceInFunction(
      "S682",
      SUBSCRIBE,
      "s.ends_on is null and s.voided_at is null for no key update",
      "s.ends_on is null for no key update",
    ),
  ],
  [
    "S683 encerra uma ligação anulada",
    replaceInFunction(
      "S683",
      "public.end_subscription(uuid, date)",
      "if v_sub.voided_at is not null then raise exception 'subscription_voided'; end if;",
      "",
    ),
  ],
  [
    "S684 a geração cobra a ligação anulada",
    replaceInFunction(
      "S684",
      "public.generate_invoices(uuid, date, uuid[])",
      " and sub.voided_at is null",
      "",
    ),
  ],
  [
    "S685 a ligação anulada prende o plano",
    replaceInFunction(
      "S685",
      "public.set_plan_archived(uuid, boolean)",
      " and s.voided_at is null",
      "",
    ),
  ],
  [
    "S686 o índice da ligação aberta conta a anulada",
    `drop index public.student_subscriptions_open_unique;
     create unique index student_subscriptions_open_unique on public.student_subscriptions (student_id)
       where ends_on is null;`,
  ],
  [
    "S687 o histórico mostra o texto do motivo",
    `update private.audit_field_map set show_value = true
     where entity = 'student_subscriptions' and column_name = 'void_reason';`,
  ],
  [
    "S688 o histórico não diz que a ligação foi anulada",
    replaceInFunction(
      "S688",
      "private.audit_action_text(text, text, jsonb, jsonb)",
      "if v_became like '%voided_at%' then return 'anulou a ligação de um aluno com um plano'; end if;",
      "",
    ),
  ],
  [
    "S689 anular a troca reabre a ligação anterior",
    replaceInFunction(
      "S689",
      VOID,
      "where id = v_sub.id;",
      `where id = v_sub.id;
       update public.student_subscriptions p set ends_on = null
       where p.student_id = v_sub.student_id and p.ends_on = v_sub.starts_on - 1 and p.voided_at is null;`,
    ),
  ],
  [
    "S720 a mensalidade paga em parte não impede de anular",
    replaceInFunction("S720", VOID, "i.status <> 'cancelled'", "i.status in ('open', 'paid')"),
  ],
  [
    "S721 o último dia digitado errado não tem conserto",
    replaceInFunction("S721", END, ENDED, "v_sub.ends_on is not null"),
  ],
  [
    "S722 adia o último dia de um plano encerrado",
    replaceInFunction("S722", END, "p_ends_on >= v_sub.ends_on", "p_ends_on = v_sub.ends_on"),
  ],
  [
    "S723 encerrar de novo com o mesmo dia passa em silêncio",
    replaceInFunction("S723", END, "p_ends_on >= v_sub.ends_on", "p_ends_on > v_sub.ends_on"),
  ],
  [
    "S724 plano já encerrado, sem dizer o dia: a recusa fala da data, não de que já terminou",
    replaceInFunction(
      "S724",
      END,
      "p_ends_on is null or p_ends_on >= v_sub.ends_on",
      "p_ends_on >= v_sub.ends_on",
    ),
  ],
  [
    "S725 a correção volta para antes de um mês já cobrado",
    replaceInFunction("S725", END, "if exists (", "if v_sub.ends_on is null and exists ("),
  ],
  [
    "S726 a correção passa do início do plano",
    replaceInFunction(
      "S726",
      END,
      "p_ends_on < v_sub.starts_on",
      "(v_sub.ends_on is null and p_ends_on < v_sub.starts_on)",
    ),
  ],
  ["S727 encerrar sem a trava da geração", replaceInFunction("S727", END, LOCK, "")],
  [
    "S728 encerrar trava a linha antes da geração",
    replaceInFunction(
      "S728",
      END,
      LOCK,
      `perform 1 from public.student_subscriptions s where s.id = p_subscription_id for no key update; ${LOCK}`,
    ),
  ],
  [
    "S729 o histórico não diz que o último dia foi corrigido",
    replaceInFunction(
      "S729",
      "private.audit_action_text(text, text, jsonb, jsonb)",
      "return 'corrigiu o último dia do plano de um aluno';",
      "null;",
    ),
  ],
];
