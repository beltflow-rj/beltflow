import type { StudentPlans } from "@/components/finance/student/view";
import type { GenerationCandidate } from "@/lib/finance/domain";
import type { StudentStatus } from "@/lib/students/domain";

// O financeiro de um aluno na memória: as regras do banco, escritas de novo a partir do SQL (migrations
// 20270101000300 e 20270101000700) sem usar as contas do app, e histórias sorteadas com semente fixa. Quem usa
// é finance-stop-charging.test.ts.

export type Kind = "none" | "percent" | "fixed" | "scholarship";
export type Link = {
  id: string;
  planName: string;
  cents: number;
  kind: Kind;
  value: number | null;
  startsOn: string;
  endsOn: string | null;
  voided: boolean;
};
export type Invoice = {
  id: string;
  linkId: string;
  month: string;
  status: "open" | "partial" | "paid" | "cancelled";
  /** A ordem em que saiu (generated_at), e se o aluno já não treinava. */
  seq: number;
  away: boolean;
};
export type World = {
  today: string;
  status: StudentStatus;
  archived: boolean;
  /** Na ordem em que foram ligadas. */
  links: Link[];
  invoices: Invoice[];
  seq: number;
  /** O que aconteceu, para a mensagem do teste. */
  log: string[];
};

export function plusDays(from: string, days: number): string {
  const date = new Date(`${from}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;
export function plusMonths(from: string, months: number): string {
  const count = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + months;
  return `${Math.floor(count / 12)}-${String((count % 12) + 1).padStart(2, "0")}-01`;
}
export const monthEnd = (month: string) => plusDays(plusMonths(month, 1), -1);

/** private.discount_cents. */
export const amountOf = ({ cents, kind, value }: Pick<Link, "cents" | "kind" | "value">) => {
  if (kind === "scholarship") return 0;
  if (kind === "percent") return cents - Math.min(cents, Math.round((cents * value!) / 100));
  return kind === "fixed" ? cents - Math.min(cents, value!) : cents;
};

/** O banco recusou. */
export class Refused extends Error {}
const refuse = (key: string): never => {
  throw new Refused(key);
};

export const live = (world: World, linkId?: string) =>
  world.invoices.filter(
    (i) => i.status !== "cancelled" && (linkId === undefined || i.linkId === linkId),
  );
const linkOf = (world: World, id: string) => world.links.find((l) => l.id === id)!;

/** Uma cópia para mexer. */
export const copy = (world: World): World => ({
  ...world,
  links: world.links.map((l) => ({ ...l })),
  invoices: world.invoices.map((i) => ({ ...i })),
});

/** subscribe_student: encerra a aberta na véspera. */
export function subscribe(
  world: World,
  plan: Pick<Link, "planName" | "cents" | "kind" | "value" | "startsOn">,
): Link {
  if (world.archived || world.status === "inactive" || world.status === "cancelled")
    refuse("student_not_eligible");
  const open = world.links.find((l) => !l.voided && l.endsOn === null);
  if (world.links.some((l) => l !== open && !l.voided && l.endsOn! >= plan.startsOn))
    refuse("subscription_overlap");
  if (open) {
    if (open.startsOn >= plan.startsOn) refuse("subscription_overlap");
    if (live(world, open.id).some((i) => i.month > plusDays(plan.startsOn, -1)))
      refuse("subscription_has_invoices");
    open.endsOn = plusDays(plan.startsOn, -1);
  }
  world.seq += 1;
  const link: Link = { ...plan, id: `s${world.seq}`, endsOn: null, voided: false };
  world.links.push(link);
  return link;
}

/** end_subscription: encerra, ou antecipa o último dia. */
export function endOn(world: World, id: string, last: string) {
  const link = linkOf(world, id);
  if (link.voided) refuse("subscription_voided");
  if (link.endsOn !== null && last >= link.endsOn) refuse("subscription_ended");
  if (last < link.startsOn) refuse("invalid_subscription");
  if (live(world, id).some((i) => i.month > last)) refuse("subscription_has_invoices");
  link.endsOn = last;
}

/** void_subscription. */
export function voidLink(world: World, id: string) {
  if (linkOf(world, id).voided) refuse("subscription_voided");
  if (live(world, id).length > 0) refuse("subscription_void_has_invoices");
  linkOf(world, id).voided = true;
}

/** De qual ligação sairia a mensalidade do mês agora; `again`: por "Gerar de novo". null: não sai. */
export function payerOf(world: World, month: string, again = false): Link | null {
  if (world.archived) return null;
  // Nenhum dia do mês vem depois do 31, no texto da data.
  const last = `${month.slice(0, 8)}31`;
  let payer: Link | null = null;
  for (const l of world.links)
    if (!l.voided && l.startsOn <= last && (l.endsOn === null || l.endsOn >= month))
      if (!payer || l.startsOn < payer.startsOn) payer = l;
  if (!payer || amountOf(payer) <= 0) return null;
  const { id } = payer;
  const blocked = world.invoices.some(
    (i) => i.month === month && (i.status !== "cancelled" || (i.linkId === id && !again)),
  );
  return blocked ? null : payer;
}

/** generate_invoices, só com este aluno na academia. */
export function generate(world: World, month: string, again = false): Invoice | null {
  if (month > plusMonths(world.today, 1)) refuse("invalid_competence");
  const payer = payerOf(world, month, again);
  if (!payer) return null;
  world.seq += 1;
  const invoice: Invoice = {
    id: `i${world.seq}`,
    linkId: payer.id,
    month,
    status: "open",
    seq: world.seq,
    away: !["active", "experimental"].includes(world.status),
  };
  world.invoices.push(invoice);
  return invoice;
}

/** cancel_invoice: só a que não tem pagamento. */
export function cancelMonth(world: World, month: string) {
  const invoice = live(world).find((i) => i.month === month);
  if (!invoice) refuse("not_found");
  if (invoice!.status !== "open") refuse("invoice_has_payments");
  invoice!.status = "cancelled";
}

/** Do primeiro mês com plano ao terceiro depois do mês que vem. */
export function monthsOf(world: World): string[] {
  const starts = world.links.map((l) => monthOf(l.startsOn)).toSorted();
  const months: string[] = [];
  const last = plusMonths(world.today, 4);
  for (let m = starts[0] ?? monthOf(world.today); m <= last; m = plusMonths(m, 1)) months.push(m);
  return months;
}

/** A mensalidade como as leituras a trazem. */
export const read = (i: Invoice) => ({
  id: i.id,
  subscriptionId: i.linkId,
  studentId: "a1",
  competence: i.month,
  status: i.status,
  generatedAt: String(i.seq).padStart(6, "0"),
  billedAway: i.away,
});

/** Quantas mensalidades a ficha lista (STUDENT_INVOICES_LIMIT). */
const LISTED = 12;

/** O que a ficha lê (getStudentFinance). */
export function studentPlans(world: World): StudentPlans {
  const plans = world.links
    .map((link, i) => ({ link, i }))
    .toSorted((a, b) => b.link.startsOn.localeCompare(a.link.startsOn) || b.i - a.i)
    .map(({ link }) => {
      const months = (cancelled: boolean) =>
        world.invoices
          .filter((i) => i.linkId === link.id && (i.status === "cancelled") === cancelled)
          .map((i) => i.month)
          .toSorted();
      return {
        id: link.id,
        planName: link.planName,
        startsOn: link.startsOn,
        endsOn: link.endsOn,
        voidedAt: link.voided ? "2026-12-02T10:00:00Z" : null,
        expectedAmountCents: amountOf(link),
        billedCompetences: months(false),
        cancelledCompetences: months(true),
      };
    });
  const current = plans.find((p) => p.endsOn === null && p.voidedAt === null) ?? null;
  return {
    today: world.today,
    studentStatus: world.status,
    studentArchived: world.archived,
    current,
    history: plans.filter((p) => p !== current),
    invoices: world.invoices
      .toSorted((a, b) => b.month.localeCompare(a.month) || a.id.localeCompare(b.id))
      .slice(0, LISTED)
      .map(read),
  };
}

/** O que o cartão do Financeiro lê das ligações do aluno (previewInvoiceGeneration). */
export function candidates(world: World): GenerationCandidate[] {
  return world.links.map((link) => ({
    subscriptionId: link.id,
    studentId: "a1",
    studentName: "Ana Fictícia",
    studentStatus: world.status,
    startsOn: link.startsOn,
    endsOn: link.endsOn,
    dueDay: null,
    planAmountCents: link.cents,
    discountKind: link.kind,
    discountValue: link.value,
    studentArchived: world.archived,
    voided: link.voided,
  }));
}

/** A história em uma linha, para a mensagem do teste. */
export function describeWorld(world: World): string {
  const links = world.links.map(
    (l) =>
      `${l.id} ${l.planName} ${l.kind}${l.value ?? ""} ${l.startsOn}..${l.endsOn ?? ""}${l.voided ? " anulada" : ""}`,
  );
  const invoices = world.invoices.map((i) => `${i.month.slice(0, 7)} ${i.status} (${i.linkId})`);
  const who = `${world.status}${world.archived ? " arquivado" : ""}`;
  return `hoje ${world.today}, ${who} | ${links.join(" + ")} | ${invoices.join(", ")} | ${world.log.join("; ")}`;
}

/** Números de 0 a 1 sempre iguais para a mesma semente (mulberry32). */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PLAN_NAMES = ["Adulto", "Kids", "Livre", "Duas vezes"];

/**
 * Uma história sorteada, um acontecimento de cada vez, e só o que o banco aceita: liga, troca, encerra,
 * corrige, anula, gera, cancela, recebe, gera de novo e deixa o tempo passar. Metade das academias gera todo
 * mês; a outra esquece alguns.
 */
export function story(seed: number): World {
  const next = random(seed);
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(list: readonly T[]): T => list[int(list.length)]!;
  const world: World = {
    today: plusDays("2026-08-01", int(900)),
    status: "active",
    archived: false,
    links: [],
    invoices: [],
    seq: 0,
    log: [],
  };
  if (next() < 0.25)
    world.today = next() < 0.5 ? monthOf(world.today) : monthEnd(monthOf(world.today));
  const everyMonth = next() < 0.5;
  /** Faz, se o banco aceitar. */
  const attempt = (what: string, run: () => void) => {
    try {
      run();
      world.log.push(`${world.today} ${what}`);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
    }
  };
  const date = () => {
    const [thisMonth, nextMonth, later] = [0, 1, 2].map((n) => plusMonths(world.today, n));
    return pick([
      world.today,
      thisMonth!,
      nextMonth!,
      later!,
      monthEnd(thisMonth!),
      plusDays(thisMonth!, -1),
      plusMonths(world.today, -1),
      plusDays(thisMonth!, int(28)),
      plusDays(nextMonth!, int(28)),
      plusDays(later!, int(28)),
      plusDays(world.today, int(40)),
      plusDays(world.today, -int(40)),
    ]);
  };
  const link = () => {
    const kind = pick(["none", "none", "none", "none", "percent", "fixed", "scholarship"] as const);
    // R$ 300,00 de desconto zera qualquer um dos planos.
    const value =
      kind === "percent" ? pick([10, 33, 99]) : kind === "fixed" ? pick([2550, 30000]) : null;
    const plan = { planName: pick(PLAN_NAMES), cents: pick([10000, 15000, 18990]), kind, value };
    const startsOn = date();
    attempt(`liga ${plan.planName} em ${startsOn}`, () => {
      subscribe(world, { ...plan, startsOn });
    });
  };
  const bill = (month: string, again = false) =>
    attempt(`gera ${again ? "de novo " : ""}${month}`, () => {
      if (!generate(world, month, again)) refuse("nada a gerar");
    });
  link();
  for (let left = 1 + int(9); left > 0; left -= 1) {
    const what = next();
    const open = world.links.find((l) => !l.voided && l.endsOn === null);
    const unpaid = world.invoices.filter((i) => i.status === "open");
    const thisMonth = monthOf(world.today);
    if (what < 0.2) link();
    else if (what < 0.36) {
      // "Encerrar plano" no aberto ou, sem ele, "Corrigir último dia" no último encerrado.
      const target =
        open ??
        world.links
          .filter((l) => !l.voided)
          .toSorted((a, b) => b.endsOn!.localeCompare(a.endsOn!))[0];
      const last = date();
      if (target) attempt(`encerra ${target.id} em ${last}`, () => endOn(world, target.id, last));
    } else if (what < 0.42) {
      const target = pick(world.links);
      if (target) attempt(`anula ${target.id}`, () => voidLink(world, target.id));
    } else if (what < 0.68)
      bill(pick([thisMonth, thisMonth, plusMonths(thisMonth, 1), plusMonths(thisMonth, -1)]));
    else if (what < 0.77) {
      const invoice = unpaid.length > 0 && pick(unpaid);
      if (invoice) attempt(`cancela ${invoice.month}`, () => cancelMonth(world, invoice.month));
    } else if (what < 0.85) {
      const invoice = unpaid.length > 0 && pick(unpaid);
      if (invoice)
        attempt(`recebe ${invoice.month}`, () => {
          invoice.status = next() < 0.7 ? "paid" : "partial";
        });
    } else if (what < 0.88) bill(pick([thisMonth, plusMonths(thisMonth, 1)]), true);
    else {
      const until = plusDays(world.today, 1 + int(35));
      if (everyMonth) bill(thisMonth);
      world.today = until;
      world.log.push(`passa para ${until}`);
      if (everyMonth && monthOf(until) > plusMonths(thisMonth, 1)) bill(plusMonths(thisMonth, 1));
    }
  }
  return world;
}
