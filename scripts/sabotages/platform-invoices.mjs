// Sprint 21c: a fatura automática, a personalização e os e-mails de cobrança (20270101003100 a 20270101003300, S1700 a S1754).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "21c-faturas";
export const files = [
  "80_platform_invoices",
  "77_notices",
  "64_erase_academy",
  "49_platform_billing_review",
];

const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inCreate = inside("private.create_platform_invoices(date, uuid, date, date)");
const inRun = inside("private.run_platform_invoices(timestamptz)");
const inStatus = inside("public.platform_invoice_run_status()");
const inAdd = inside("public.add_platform_customization(uuid)");
const inRemoveDoor = inside("public.remove_platform_customization(uuid, text)");
const inPlace = inside("private.platform_place_extra(uuid)");
const inRemove = inside("private.platform_remove_extra(uuid, text, uuid)");
const inTotal = inside("private.platform_invoice_total(uuid)");
const inGuard = inside("private.platform_invoice_extras_guard()");
const inPlan = inside("public.set_academy_plan(uuid, uuid, text)");
const inWho = inside("private.platform_invoice_email_candidates(timestamptz)");
const inClaim = inside("public.claim_platform_invoice_email(integer)");
const inReport = inside("public.report_platform_invoice_email(uuid, text, integer)");
const inSwitch = inside("public.set_platform_invoice_emails(uuid, boolean)");
const PLATFORM = "perform private.require_platform_admin();";

export const sabotages = [
  // A rotina.
  inCreate(
    "S1700",
    "a rotina cobra de novo o mês cancelado",
    "and i.status = 'cancelled'))",
    "and false))",
  ),
  inCreate(
    "S1701",
    "a rotina cobra o mês que já venceu",
    "between p_today and p_due_until",
    "<= p_due_until",
  ),
  inCreate(
    "S1702",
    "a rotina empurra o vencimento",
    "else '-infinity'::date end",
    "else p_today end",
  ),
  inCreate(
    "S1703",
    "a personalização que esperava não entra",
    "x.invoice_id is null and x.withdrawn_at is null;",
    "false;",
  ),
  inCreate(
    "S1704",
    "o registro não diz que foi automática",
    "then 'Geração automática' end",
    "then null end",
  ),
  inCreate(
    "S1705",
    "o registro da geração diz só a mensalidade",
    "private.platform_invoice_total(i.id)",
    "i.amount_cents",
  ),
  inRun("S1706", "a fatura sai com 6 dias", "v_today + 7", "v_today + 6"),
  inRun("S1707", "o dia é o de UTC", "'America/Sao_Paulo'", "'UTC'"),
  inRun(
    "S1708",
    "só o mês de hoje: quem vence no dia 1º fica sem",
    "array[v_today, v_until]",
    "array[v_today]",
  ),
  inRun("S1709", "a falha vira zero fatura", "v_count := null;", "v_error := null;"),
  inRun(
    "S1710",
    "o registro das rodadas nunca é apagado",
    "interval '400 days'",
    "interval '4000 days'",
  ),
  inStatus("S1711", "o dono vê a rotina", PLATFORM, ""),
  inStatus(
    "S1712",
    "parada há dois dias, e a tela diz que está em dia",
    "interval '26 hours'",
    "interval '260 hours'",
  ),
  inStatus("S1713", "a falha não aparece", "when r.error_code is not null then 'failed'", ""),
  inStatus(
    "S1714",
    "a cancelada de propósito conta como esquecida",
    "and i.status = 'cancelled')",
    "and false)",
  ),
  // A personalização.
  inAdd("S1715", "o dono lança", PLATFORM, ""),
  inAdd("S1716", "cobra nos outros planos", "<> 'start'", "= 'nenhum'"),
  inAdd("S1717", "cobra do piloto", "'{trial,active}'", "'{trial,active,pilot}'"),
  inAdd("S1718", "cobra da suspensa", "'{trial,active}'", "'{trial,active,suspended}'"),
  ["S1719 duas vezes na mesma academia", "drop index public.platform_invoice_extras_once;"],
  inPlace(
    "S1720",
    "entra na fatura paga em parte",
    "i.status = 'open' and private.platform_invoice_paid(i.id) = 0",
    "i.status = any ('{open,partial}'::text[])",
  ),
  inPlace(
    "S1721",
    "entra na última, e não na primeira",
    "order by i.period, i.id",
    "order by i.period desc, i.id",
  ),
  inPlace(
    "S1722",
    "a fatura não é refeita",
    "perform private.platform_refresh_invoice(v_invoice);",
    "update public.platform_invoices i set status = 'paid' where i.id = v_invoice;",
  ),
  inside("private.platform_customization_cents()")("S1723", "outro valor", "10000", "9990"),
  inTotal("S1724", "o total esquece a linha", "x.withdrawn_at is null", "false"),
  inTotal("S1725", "a linha retirada continua cobrando", "x.withdrawn_at is null", "true"),
  inRemoveDoor("S1726", "o dono tira", PLATFORM, ""),
  inRemove(
    "S1727",
    "tira a que já foi paga",
    "> v_invoice.amount_cents then return 'paid'; end if;",
    "> 100000000 then return 'paid'; end if;",
  ),
  inRemove(
    "S1728",
    "quem pagou só a mensalidade não consegue tirar",
    "> v_invoice.amount_cents",
    ">= v_invoice.amount_cents",
  ),
  inRemove(
    "S1729",
    "cancelar outra fatura tira a linha",
    "(p_invoice_id is null or x.invoice_id = p_invoice_id)",
    "true",
  ),
  inRemove(
    "S1730",
    "a fatura quitada pela retirada não confirma o contrato",
    "perform private.platform_confirm_trial(p_academy_id);",
    "null;",
  ),
  inPlan(
    "S1731",
    "subiu de plano e a linha fica (VP7)",
    "if v_new.code <> 'start' then",
    "if false then",
  ),
  inside("public.cancel_platform_invoice(uuid, text)")(
    "S1732",
    "fatura cancelada deixa a linha presa",
    "perform private.platform_remove_extra(",
    "perform coalesce(",
  ),
  inside("public.extend_trial(uuid, integer, text)")(
    "S1733",
    "o teste estendido perdoa a personalização",
    "perform private.platform_place_extra(p_academy_id);",
    "null;",
  ),
  inside("private.platform_set_status(uuid, text, text, text)")(
    "S1734",
    "no piloto a linha continua esperando",
    "'{pilot,cancelled}'",
    "'{cancelled}'",
  ),
  inside("private.platform_set_status(uuid, text, text, text)")(
    "S1735",
    "na encerrada também",
    "'{pilot,cancelled}'",
    "'{pilot}'",
  ),
  inGuard(
    "S1736",
    "a linha muda de fatura",
    "old.invoice_id is null and new.invoice_id is not null",
    "true",
  ),
  inGuard(
    "S1737",
    "troca quem lançou",
    "(new.created_by is null or new.created_by is not distinct from old.created_by)",
    "true",
  ),
  [
    "S1738 a linha se apaga",
    "drop trigger platform_invoice_extras_no_delete on public.platform_invoice_extras;",
  ],
  [
    "S1739 leitura direta das linhas",
    "grant select on public.platform_invoice_extras to authenticated;",
  ],
  inside("public.platform_billing_summary(date)")(
    "S1740",
    "o em aberto da Plataforma esquece a linha",
    "private.platform_invoice_total(i.id)",
    "i.amount_cents",
  ),
  // Os e-mails.
  inWho("S1741", "e-mail para o piloto", "'{trial,active}'", "'{trial,active,pilot}'"),
  inWho("S1742", "desligado pela equipe, e sai", "and s.invoice_emails", ""),
  inWho("S1743", "o administrador recebe", "m.role = 'owner'", "m.role in ('owner', 'admin')"),
  inWho("S1744", "atrasada dentro da carência", "s.grace_days", "0"),
  inWho(
    "S1745",
    "avisa 3 dias antes",
    "t.today and t.today + 2 then",
    "t.today and t.today + 3 then",
  ),
  inWho("S1746", "fatura velha vira fatura nova", "interval '3 days'", "interval '30 days'"),
  inWho("S1747", "quem pagou recebe", "'{open,partial}'", "'{open,partial,paid}'"),
  inClaim(
    "S1748",
    "o limite do dia não vale",
    ">= p_daily_limit then return null",
    "< 0 then return null",
  ),
  inClaim(
    "S1749",
    "sai de madrugada",
    "or not private.notice_hour(v_now, 'America/Sao_Paulo')",
    "",
  ),
  inClaim(
    "S1750",
    "quem pegou e sumiu manda de novo",
    "set status = 'unknown', finished_at",
    "set status = 'retry', next_try_at",
  ),
  inReport(
    "S1751",
    "tenta para sempre",
    "e.attempts >= 3 then 'failed'",
    "e.attempts >= 300 then 'failed'",
  ),
  inSwitch("S1752", "o dono desliga a cobrança", PLATFORM, ""),
  inside("private.service_emails_today(timestamptz)")(
    "S1753",
    "os de cobrança não entram na conta dos avisos",
    "where e.status <> 'retry'",
    "where false",
  ),
  inside("private.erase_academy(uuid, text)")(
    "S1754",
    "a exclusão esquece as tabelas",
    "'platform_invoice_extras', ",
    "",
  ),
];
