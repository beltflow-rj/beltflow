import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { reviewTexts } from "@/components/finance/invoices/view";
import {
  endingPlanText,
  endPlanForm,
  lastDayLimits,
  lastEndedPlan,
  type NoticeText,
  openPlanWarning,
  planLabel,
  statusNotice,
  type StudentPlans,
  voidNotice,
} from "@/components/finance/student/view";
import type { StudentFinance } from "@/lib/data/finance";
import {
  formatCompetence,
  isAway,
  lastDueMonth,
  monthState,
  nextDueMonth,
  previewGeneration,
} from "@/lib/finance/domain";

import {
  amountOf,
  cancelMonth,
  candidates,
  copy,
  describeWorld,
  endOn,
  generate,
  type Kind,
  live,
  monthOf,
  monthsOf,
  payerOf,
  plusDays,
  plusMonths,
  random,
  read,
  Refused,
  story,
  studentPlans,
  voidLink,
  type World,
} from "./support/finance-story";

// Sprint 15, parte C — quem parou de treinar e não vai pagar. A ficha, Mudar status, as confirmações e o cartão
// do Financeiro dizem como parar a cobrança. Aqui o texto de cada um é seguido ao pé da letra, um passo de cada
// vez e relendo a tela depois de cada um, em milhares de histórias sorteadas e nas combinações de plano, troca,
// bolsa e mensalidade. Quem confere são as regras do banco, reescritas do SQL em support/finance-story.ts:
//   I1. depois de cada passo, em qualquer ordem que a tela deixa fazer, sobra exatamente o resto da primeira
//       leitura; no fim, para quem não paga nada, não sobra aviso nenhum;
//       "Se alguém gerar dezembro, cancele a mensalidade dele" é um fato: some só quando alguém o gera, a qualquer
//       momento, e daí até a mensalidade ser cancelada ela é o primeiro passo;
//   I2. no fim, nem "Gerar mensalidades" nem "Gerar de novo" alcança o aluno, fora os meses que ele disse que paga;
//   I3. o formulário e a confirmação que o botão abre não dizem o contrário do aviso;
//   I4. a tela só nega a cobrança quando nenhum mês, passado ou à frente, ainda sairia se alguém o gerasse;
//   I5. todo botão citado está na tela, com aquele nome e naquele lugar, e o texto diz de qual plano;
//   I6. os meses que ele paga não mudam.
// Fica de fora do I2 só o que nenhum botão resolve (solves), num mês de antes de uma mensalidade que vale, e a
// cancelada de um mês que já passou num plano em que ninguém mexeu.

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/lib/data/finance", () => ({ STUDENT_INVOICES_LIMIT: 12 }));
vi.mock("@/features/finance/receipt", () => ({
  paymentReceiptAction: async () => ({ status: "idle" }),
}));
vi.mock("@/features/finance/actions", () => {
  const action = async () => ({ status: "idle" });
  return {
    subscribeStudentAction: action,
    endSubscriptionAction: action,
    correctSubscriptionEndAction: action,
    voidSubscriptionAction: action,
    recordPaymentAction: action,
    reversePaymentAction: action,
  };
});
const { FinanceSection } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/finance-section");

// ---------------------------------------------------------------- ler

type Step = {
  button: "Cancelar mensalidade" | "Encerrar plano" | "Corrigir último dia" | "Anular ligação";
  /** O plano, quando o botão está em Planos anteriores e o texto diz de qual. */
  plan?: string;
  until?: string;
  month?: string;
};
/** Um jeito de parar: até que mês ele paga (null: nada) e os passos. */
type Choice = { pays: string | null; steps: Step[] };
type Reading = {
  fact: string;
  next: string;
  choices: Choice[];
  promises: boolean;
  /** "cancele antes a mensalidade de …": o passo de todos os jeitos, também de quem já não tem outro. */
  before: Step[];
  /** "Se alguém gerar dezembro de 2026, cancele a mensalidade dele." */
  later: string | null;
};

const NO_PLAN = "Sem plano: o aluno não recebe mensalidade.";
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  formatCompetence(`2026-${String(i + 1).padStart(2, "0")}-01`).replace(" de 2026", ""),
);
const MONTH = `(?:${MONTH_NAMES.join("|")}) de \\d{4}`;
const DAY = "\\d{2}/\\d{2}/\\d{4}";
const iso = (day: string) => day.split("/").reverse().join("-");
const month = (label: string) => {
  const [name, year] = label.split(" de ");
  return `${year}-${String(MONTH_NAMES.indexOf(name!) + 1).padStart(2, "0")}-01`;
};
const br = (date: string) => date.split("-").reverse().join("/");

/** O texto não diz o que fazer, ou diz de um jeito que serve para dois botões. */
class Unclear extends Error {}
/** O aviso como se lê. No celular, dois links em linhas seguidas se cobririam. */
function plain(text: NoticeText): string {
  const words = text
    .map((part) => (typeof part === "string" ? part : formatCompetence(part.month)))
    .join("");
  if (text.filter((part) => typeof part !== "string").length > 1)
    throw new Unclear(`dois links: ${words}`);
  return words;
}
const patterns = new Map<string, RegExp>();
/** As partes do texto inteiro, se ele é assim. */
function match(pattern: string, text: string): (string | undefined)[] | undefined {
  if (!patterns.has(pattern)) patterns.set(pattern, new RegExp(`^${pattern}$`));
  return patterns.get(pattern)!.exec(text)?.slice(1);
}

/** Um comando, com o botão que ele cita e onde ele está. `above`: os passos do jeito de cima. */
function command(text: string, above: Step[]): Step[] {
  let found = match(`encerre o plano abaixo(?:, com o último dia até (${DAY}))?`, text);
  if (found) return [{ button: "Encerrar plano", ...(found[0] && { until: iso(found[0]) }) }];
  if (match("use (?:só )?“Anular ligação” abaixo", text)) return [{ button: "Anular ligação" }];
  found = match("use (?:só )?“Anular ligação” no plano (.+), em Planos anteriores", text);
  if (found) return [{ button: "Anular ligação", plan: found[0]! }];
  found = match(
    `use (?:só )?“Corrigir último dia” em Planos anteriores, com um dia até (${DAY})`,
    text,
  );
  if (found) return [{ button: "Corrigir último dia", until: iso(found[0]!) }];
  // Os mesmos botões, com outro dia no último.
  found = match(`escolha um dia até (${DAY})`, text);
  const until = found && iso(found[0]!);
  if (until && above.at(-1)?.until)
    return above.map((s, i) => (i === above.length - 1 ? { ...s, until } : s));
  found = match("cancele (a mensalidade|as mensalidades) de (.+)", text);
  if (found) return toCancel(found[0]!, found[1]!);
  throw new Unclear(text);
}

/** "a mensalidade de dezembro de 2026", ou "as mensalidades de novembro de 2026 e janeiro de 2027". */
function toCancel(what: string, list: string): Step[] {
  const months = list.split(/, | e /);
  if (months.some((m) => !match(MONTH, m)) || (what === "a mensalidade") !== (months.length === 1))
    throw new Unclear(list);
  return months.map((m) => ({ button: "Cancelar mensalidade", month: month(m) }));
}

/** O que o aviso manda fazer, palavra por palavra. */
function readNext(whole: string): Pick<Reading, "choices" | "promises" | "before" | "later"> {
  const fact = match(
    `(?:(.+\\.) )?Se alguém gerar (${MONTH}), cancele a mensalidade dele\\.`,
    whole,
  );
  const later = fact ? month(fact[1]!) : null;
  if (fact && !fact[0])
    return { choices: [{ pays: null, steps: [] }], promises: false, before: [], later };
  const text = fact?.[0] ?? whole;
  const before = match(
    "Se ele não vai (?:mais )?pagar, cancele antes (a mensalidade|as mensalidades) de (.+?)\\. Depois, se (.+)",
    text,
  );
  const cancel = before ? toCancel(before[0]!, before[1]!) : [];
  const [first, ...others] = (before ? `Se ele ${before[2]}` : text)
    .replace(/\.$/, "")
    .split(". Se vai pagar ");
  const none = match(
    `Se ele não vai (?:(?:mais )?pagar|pagar nem (${MONTH})|voltar), (.+)`,
    first!,
  );
  if (!none) throw new Unclear(text);
  let steps = none[1]!;
  const promises = steps.endsWith(", e nenhuma mensalidade nova sai");
  steps = steps.replace(/, e nenhuma mensalidade nova sai$/, "");
  const commands = (all: string, above: Step[]) =>
    all.split(/, e depois | e depois /).flatMap((c) => command(c, above));
  const choices: Choice[] = [{ pays: null, steps: commands(steps, []) }];
  for (const other of others) {
    const found = match(`(só|até) (${MONTH}), (.+)`, other);
    if (!found) throw new Unclear(other);
    choices.push({
      pays: month(found[1]!),
      steps: commands(found[2]!, choices.at(-1)!.steps),
    });
    // "Só" quando é um mês; o primeiro texto diz de que mês em diante ele não paga nada.
    if ((found[0] === "só") !== (none[0] === found[1])) throw new Unclear(text);
  }
  for (const choice of choices) choice.steps.unshift(...cancel);
  return { choices, promises, before: cancel, later };
}

const canVoid = (plan: StudentPlans["history"][number]) =>
  plan.voidedAt === null && plan.billedCompetences.length === 0;

/** A ficha como quem grava a vê: o aviso, "Plano atual" e os botões. */
type Page = ReturnType<typeof readPage>;
const pages = new WeakMap<World, Page>();
/** A mesma história não muda depois de lida: cada passo é outra. */
function page(world: World): Page {
  const found = pages.get(world) ?? readPage(world);
  pages.set(world, found);
  return found;
}
function readPage(world: World) {
  const student = studentPlans(world);
  const { current, history } = student;
  const warning = openPlanWarning(student, true);
  const last = current === null ? lastEndedPlan(history) : null;
  const limits = last && lastDayLimits(last);
  const texts = { warned: warning !== null, canCorrect: limits !== null };
  const next = warning && plain(warning.next);
  return {
    student,
    current,
    history,
    // O que ele já deve não muda os passos: vai à parte, entre o fato e eles.
    owed: warning?.owed ? plain(warning.owed) : null,
    reading: warning && { fact: warning.fact, next: next!, ...readNext(next!) },
    planNow: current ? null : (endingPlanText(student, texts) ?? NO_PLAN),
    correct: last && limits && { id: last.id, ...limits },
  };
}

// ---------------------------------------------------------------- fazer

/** Aperta o botão, com o que o campo aceita e o que o banco grava. Refused: a tela não deixa. */
function press(before: World, step: Step): World {
  const world = copy(before);
  const { current, history, correct } = page(before);
  const missing = () => new Refused(`não há “${step.button}”`);
  if (step.button === "Cancelar mensalidade") cancelMonth(world, step.month!);
  else if (step.button === "Encerrar plano") {
    if (!current) throw missing();
    const form = endPlanForm(current, world.today);
    const day = step.until ?? form.suggested;
    if (day < form.earliest) throw new Refused(`o campo só aceita de ${form.earliest} em diante`);
    endOn(world, current.id, day);
  } else if (step.button === "Corrigir último dia") {
    if (!correct) throw missing();
    if (step.until! < correct.earliest || step.until! > correct.latest)
      throw new Refused(`o campo só aceita de ${correct.earliest} a ${correct.latest}`);
    endOn(world, correct.id, step.until!);
  } else {
    const plans = step.plan
      ? history.filter((p) => canVoid(p) && [p.planName, planLabel(p)].includes(step.plan!))
      : [current].filter((p) => p !== null && canVoid(p));
    if (plans.length === 0) throw missing();
    if (plans.length > 1) throw new Unclear(`dois botões “Anular ligação” no plano ${step.plan}`);
    voidLink(world, plans[0]!.id);
  }
  return world;
}

// ---------------------------------------------------------------- conferir

/** Tudo o que deu errado, por tipo, com um exemplo cada. */
class Problems {
  private readonly found = new Map<string, { count: number; size: number; example: string }>();
  add(kind: string, world: World, detail: string) {
    const size = world.links.length * 5 + world.invoices.length + world.log.length;
    const old = this.found.get(kind);
    const example = old && old.size <= size ? old : { size, example: "" };
    this.found.set(kind, {
      count: (old?.count ?? 0) + 1,
      size: example.size,
      example: example.example || `${detail}\n    ${describeWorld(world)}`,
    });
  }
  get list(): string[] {
    return [...this.found].map(([kind, f]) => `${kind} (${f.count}): ${f.example}`);
  }
}

/** Os meses que "Gerar mensalidades" ainda cobraria dele. */
const due = (world: World) => monthsOf(world).filter((m) => payerOf(world, m));
/** Em aberto, gerada com ele já parado e depois da de um mês à frente (no mês de hoje, já paga): falta cancelar. */
const isLate = (world: World, { month: m, status, seq, away }: World["invoices"][number]) =>
  status === "open" &&
  away &&
  world.invoices.some(
    (i) =>
      i.month > m &&
      i.seq < seq &&
      (m < monthOf(world.today) || ["paid", "partial"].includes(i.status)),
  );
/** O último mês com mensalidade que fica: até este, ou a paga do mês que vem. */
const settled = (world: World) =>
  live(world)
    .filter((i) => (i.month <= world.today || i.status !== "open") && !isLate(world, i))
    .map((i) => i.month)
    .toSorted()
    .at(-1) ?? "";

/**
 * Só com os botões "Anular ligação" da tela, em qualquer combinação, o mês sai da conta? Não vale pôr outro mês nela,
 * nem o de hoje em outro plano: aí o botão troca um mês pelo outro.
 */
function solves(world: World, month: string): boolean {
  const thisMonth = monthOf(world.today);
  const charged = (w: World) => payerOf(w, month, month === thisMonth) !== null;
  if (!charged(world)) return false;
  const buttons = world.links.filter((l) => !l.voided && live(world, l.id).length === 0);
  return Array.from({ length: 2 ** buttons.length }, (_, bits) => bits).some((bits) => {
    const after = copy(world);
    buttons.forEach((l, i) => {
      if (bits & (1 << i)) voidLink(after, l.id);
    });
    if (charged(after)) return false;
    return due(after).every((m) =>
      m === thisMonth ? payerOf(world, m)?.id === payerOf(after, m)!.id : due(world).includes(m),
    );
  });
}

/** Do primeiro ao último destes meses, nenhuma mensalidade saiu, nem foi cancelada. */
const allBetween = (world: World, months: string[]) => {
  const links = world.links.filter((l) => !l.voided).map((l) => l.id);
  return !world.invoices.some(
    (i) => links.includes(i.linkId) && i.month > months[0]! && i.month < months.at(-1)!,
  );
};

/** O que o aviso afirma, contra o que a geração faria. */
function checkFact(world: World, fact: string, problems: Problems) {
  const wrong = (why: string) => problems.add(`o fato é falso: ${why}`, world, fact);
  const thisMonth = monthOf(world.today);
  // Os meses de antes do último que fica são do passado: o aviso só fala dos que um botão tira da conta.
  const months = due(world).filter(
    (m) => m > settled(world) || m === thisMonth || solves(world, m),
  );
  const open = world.links.find((l) => !l.voided && l.endsOn === null);
  const endless = open !== undefined && amountOf(open) > 0 && !world.archived;
  const text = fact.replace(/^Aluno [a-z]+(?: com plano aberto)?\. /, "");
  if (fact.includes("com plano aberto") !== (open !== undefined)) wrong("plano aberto");

  let found = match(`O plano (?:começa em (${DAY}) e )?não se encerra sozinho\\.`, text);
  if (found) {
    if (months.length > 0) wrong("cala o que ainda sai");
    if ((found[0] ?? null) !== (open!.startsOn > world.today ? br(open!.startsOn) : null))
      wrong("o início");
    return;
  }
  if (text === "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.") {
    if (!endless) wrong("nada continua saindo");
    return;
  }
  found = match(`O plano começa em (${DAY}), e as mensalidades saem dali em diante\\.`, text);
  if (found) {
    if (!endless || br(open.startsOn) !== found[0] || open.startsOn <= world.today)
      wrong("o plano não começa assim");
    else if (months[0]! < monthOf(open.startsOn)) wrong("cala o que sai antes dele");
    return;
  }
  // A que depende de alguém: a última que ninguém gerou, ou a cancelada.
  const pending = `A mensalidade de (${MONTH}) (ainda não saiu: se alguém gerar o mês|foi cancelada: se alguém gerar de novo), ele recebe\\.`;
  found = match(`(?:O plano (.+?)\\. )?${pending}`, text);
  if (found) {
    const [period, label, why] = found;
    const cancelled = why!.startsWith("foi cancelada");
    if (cancelled ? months.length > 0 : String(months) !== month(label!)) wrong("o mês");
    if (cancelled && !payerOf(world, month(label!), true)) wrong("não há o que gerar de novo");
    checkPeriod(world, period, wrong);
    return;
  }
  const several = `(As|Algumas) mensalidades até (${MONTH}) ainda não saíram: se alguém gerar os meses, ele recebe\\.`;
  found = match(`(?:O plano (.+?)\\. )?${several}`, text);
  if (found) {
    if (months.length < 2 || months.at(-1) !== month(found[2]!)) wrong("até que mês");
    if ((found[1] === "As") !== allBetween(world, months)) wrong("todas ou algumas");
    checkPeriod(world, found[0], wrong);
    return;
  }
  // O que cada plano ainda cobra.
  const charges = `(?:[Aa] mensalidade de (${MONTH}) (ainda sai|já saiu)|[Aa]inda saem mensalidades até (${MONTH}))`;
  const says = ([one, how, many]: (string | undefined)[], list: string[]) => {
    if (many) return list.length > 1 && list.at(-1) === month(many);
    if (how === "já saiu")
      return list.length === 0 && live(world).some((i) => i.month === month(one!));
    return list.length === 1 && list[0] === month(one!);
  };
  found = match(`${charges} pelo plano anterior, (.+?)(?:, e o novo começa em (${DAY}))?\\.`, text);
  if (found) {
    const newest = found[4] && world.links.find((l) => !l.voided && br(l.startsOn) === found![4]);
    if (found[4] && (!newest || newest.startsOn <= world.today || amountOf(newest) === 0))
      wrong("o novo não começa assim");
    const older = months.filter((m) => !newest || payerOf(world, m)!.id !== newest.id);
    if (!says(found, older)) wrong("o que o plano anterior ainda cobra");
    if (older.some((m) => payerOf(world, m)!.planName !== found![3])) wrong("de quem é o mês");
    return;
  }
  found = match(`(?:O plano (.+?), e )?${charges}\\.`, text);
  if (!found) throw new Unclear(fact);
  if (!says(found.slice(1), months)) wrong("o que ainda sai");
  checkPeriod(world, found[0], wrong);
}

/** "vai até 15/01/2027", "vai de … a …" ou "acabou em …" da última ligação. */
function checkPeriod(world: World, period: string | undefined, wrong: (why: string) => void) {
  const last = world.links
    .filter((l) => !l.voided)
    .toSorted((a, b) => b.startsOn.localeCompare(a.startsOn))[0]!;
  const { startsOn, endsOn } = last;
  const expected =
    endsOn === null
      ? undefined
      : endsOn < world.today
        ? `acabou em ${br(endsOn)}`
        : startsOn > world.today
          ? `vai de ${br(startsOn)} a ${br(endsOn)}`
          : `vai até ${br(endsOn)}`;
  if (period !== expected) wrong(`o período do plano: ${expected ?? "aberto"}`);
}

/** O que a tela diz neste momento, sem apertar nada: I3 e I4. */
function checkPage(world: World, problems: Problems) {
  const { student, current, history, reading, planNow } = page(world);
  const months = due(world);
  if (reading) {
    checkFact(world, reading.fact, problems);
    // Quem está de fora da conta (arquivado, bolsa) não lê sobre mensalidade.
    if (/^Se ele não vai voltar/.test(reading.next) && /mensalidade/.test(reading.next))
      problems.add("fala em mensalidade a quem não recebe", world, reading.next);
  }
  // I4: "Plano atual".
  if (planNow === NO_PLAN && months.length > 0)
    problems.add("I4 nega a cobrança em Plano atual", world, `sairia ${months}`);
  if (planNow && !reading) {
    const says = new RegExp(`mensalidades? (?:até|de) (${MONTH})`).exec(planNow)?.[1];
    const last = [...months, ...live(world).map((i) => i.month)].toSorted().at(-1);
    if (planNow.includes("ainda não saiu") && month(says!) !== String(months))
      problems.add("Plano atual diz o mês errado", world, planNow);
    if (planNow.includes("não saíram") && (months.length < 2 || month(says!) !== months.at(-1)))
      problems.add("Plano atual diz até quando errado", world, planNow);
    if (planNow.includes("não saíram") && planNow.includes(" As ") !== allBetween(world, months))
      problems.add("Plano atual diz todas, e são algumas", world, planNow);
    if (planNow.includes("recebe mensalidade até") && month(says!) !== last)
      problems.add("Plano atual diz até quando errado", world, planNow);
    if (!says && months.length > 0) problems.add("Plano atual cala o que sai", world, planNow);
  }
  // I3: o formulário "Encerrar plano" e o aviso, lado a lado.
  if (current) {
    const { hint } = endPlanForm(current, world.today);
    const undo = hint.includes("“Anular ligação”");
    if (undo !== (current.startsOn > world.today && canVoid(current)))
      problems.add("I3 a dica do formulário", world, hint);
    const none = reading?.choices[0]?.steps ?? [];
    if (undo && none.some((s) => s.button === "Encerrar plano"))
      problems.add("I3 o aviso manda encerrar, e o formulário, anular", world, reading!.next);
    if (/cobra|mensalidade/.test(hint)) problems.add("a dica fala em cobrar", world, hint);
  }
  // I3 e I4: a confirmação de cada "Anular ligação".
  for (const plan of [current, ...history].filter((p) => p !== null && canVoid(p))) {
    const { next } = voidNotice(plan!, student);
    const after = copy(world);
    voidLink(after, plan!.id);
    if (next.includes("não recebe mensalidade") && due(after).length > 0)
      problems.add("I4 a confirmação de anular nega", world, `${next} | sairia ${due(after)}`);
    if (!isAway(world.status) || world.archived || (current && current.id !== plan!.id)) continue;
    // Quem para de pagar lê o que a ficha vai dizer depois, nunca que é para ligar de novo.
    const expected = endingPlanText(studentPlans(after), { warned: false, canCorrect: false });
    if (!next.startsWith(expected ?? "O aluno fica sem plano e não recebe mensalidade."))
      problems.add("I3 a confirmação e a ficha depois dela", world, next);
    if (next.includes("de novo.")) problems.add("I3 manda ligar de novo", world, next);
  }
}

/** Segue um jeito de parar, em cada ordem que a tela deixa, e relê depois de cada passo. */
function follow(start: World, choice: Choice, problems: Problems) {
  const said = () => page(start).reading!.next;
  /** `later`: o mês por gerar de que a ficha fala. Alguém o gera entre dois passos, antes ou depois deles. */
  const walk = (world: World, left: Step[], later: string | null) => {
    if (left.length === 0) checkEnd(start, world, choice, problems);
    if (later) {
      const after = copy(world);
      generate(after, later);
      // As que faltam cancelar vêm primeiro, do mês mais antigo ao mais novo.
      const cancels = left.filter((s) => s.button === "Cancelar mensalidade");
      const cancel: Step = { button: "Cancelar mensalidade", month: later };
      const rest = left.filter((s) => !cancels.includes(s));
      reread(after, [...cancels, cancel, ...rest], null, `relendo, gerado ${later}`);
    }
    left.forEach((step, k) => {
      let after: World;
      try {
        after = press(world, step);
      } catch (error) {
        if (error instanceof Unclear) problems.add("I5 qual botão", start, error.message);
        else if (!(error instanceof Refused)) throw error;
        // Fora de ordem, a tela pode não deixar. O primeiro da vez, tem de deixar.
        else if (k === 0) problems.add("I5 passo recusado", start, `${said()} => ${error.message}`);
        return;
      }
      const rest = left.filter((_, i) => i !== k);
      reread(after, rest, later, `${k === 0 ? "relendo" : "fora de ordem"}, ${step.button}`);
    });
  };
  const reread = (world: World, rest: Step[], later: string | null, when: string) => {
    checkPage(world, problems);
    const again = page(world).reading;
    const same = again?.choices.find((c) => c.pays === choice.pays);
    const says = JSON.stringify(same?.steps ?? again?.before ?? []);
    const paysLess = again?.choices.every((c) => (c.pays ?? "") < (choice.pays ?? ""));
    const ok =
      rest.length > 0
        ? says === JSON.stringify(rest)
        : choice.pays
          ? !same && (paysLess ?? true)
          : later
            ? says === "[]"
            : !again;
    if (!ok || (again?.later ?? null) !== later)
      problems.add(
        `I1 ${when}, ${choice.pays ? "quem paga um mês" : "quem não paga nada"}`,
        start,
        `${said()}\n    e depois: ${again?.next ?? "sem aviso"}`,
      );
    walk(world, rest, later);
  };
  walk(start, choice.steps, page(start).reading!.later);
}

/** I2 e I6, com tudo feito. */
function checkEnd(start: World, end: World, { pays, steps }: Choice, problems: Problems) {
  const detail = () => page(start).reading!.next;
  /** O plano do mês é um em que nenhum passo mexeu. */
  const untouched = (id: string | undefined) => {
    const [before, after] = [start, end].map((w) => w.links.find((l) => l.id === id));
    return before?.endsOn === after?.endsOn;
  };
  const cancelled = steps.filter((s) => s.button === "Cancelar mensalidade").map((s) => s.month!);
  for (const m of monthsOf(end)) {
    const reaches = [payerOf(end, m)?.id, payerOf(end, m, true)?.id];
    if (pays !== null && m <= pays) {
      const before = [payerOf(start, m)?.id, payerOf(start, m, true)?.id];
      if (JSON.stringify(reaches) !== JSON.stringify(before) && !cancelled.includes(m))
        problems.add("I6 mexeu num mês que ele paga", start, `${m}: ${detail()}`);
    } else if (solves(end, m)) {
      problems.add("I2 há botão que tira o mês da conta", start, `${m}: ${detail()}`);
    } else if (m > settled(end)) {
      if (reaches[0]) problems.add("I2 Gerar mensalidades alcança", start, `${m}: ${detail()}`);
      // A cancelada de um mês que já passou, num plano que ficou como estava, já era assunto encerrado.
      else if (reaches[1] && (m >= monthOf(start.today) || !untouched(reaches[1])))
        problems.add("I2 Gerar de novo alcança", start, `${m}: ${detail()}`);
    }
  }
  // Nenhuma mensalidade some, a não ser a que o texto mandou cancelar.
  for (const invoice of live(start))
    if (live(end).some((i) => i.id === invoice.id) === cancelled.includes(invoice.month))
      problems.add("I6 mexeu numa mensalidade", start, `${invoice.month}: ${detail()}`);
}

// ---------------------------------------------------------------- o cartão do Financeiro

/** O que o cartão de `competence` mostra (previewInvoiceGeneration). */
function card(world: World, competence: string) {
  const invoices = world.invoices.map(read);
  const from = plusMonths(competence, -1);
  const links = candidates(world).filter((c) => c.endsOn === null || c.endsOn >= from);
  const ids = links.map((c) => c.subscriptionId);
  return previewGeneration(
    competence,
    links,
    invoices.filter((i) => i.competence === competence),
    {
      today: world.today,
      defaultDueDay: 10,
      nearby: invoices.filter((i) => ids.includes(i.subscriptionId) && i.competence !== competence),
    },
  );
}

/** Gera o mês, como o texto supôs, e cancela: até lá, o cartão mostra o nome dele e a ficha o que falta. */
function generateAndCancel(before: World, competence: string, problems: Problems): World {
  const world = copy(before);
  if (!generate(world, competence)) throw new Refused("nada a gerar");
  if (card(world, competence).toCancel.length !== 1)
    problems.add("gerado, o nome some do cartão", before, competence);
  // A ficha, para onde o nome leva, diz o mesmo, e quem a segue dali chega ao fim como qualquer outro.
  const { reading } = page(world);
  checkPage(world, problems);
  const says = reading?.choices[0]!.steps.some((s) => s.month === competence);
  if (!says) problems.add("gerado, a ficha não diz que falta cancelar", before, competence);
  for (const choice of reading?.choices ?? []) follow(world, choice, problems);
  const after = press(world, { button: "Cancelar mensalidade", month: competence });
  if (card(after, competence).toCancel.length > 0)
    problems.add("cancelado, o nome continua no cartão", before, competence);
  return after;
}

/** Segue o cartão, como quem não vai pagar, até o aluno sair do grupo. */
function followCard(start: World, competence: string, problems: Problems) {
  let world = copy(start);
  const past = competence < monthOf(start.today);
  let notice = false;
  for (let round = 0; round < 5; round += 1) {
    const { left, onLeave } = card(world, competence);
    const [person] = [...left, ...onLeave];
    if (!person) break;
    const texts = reviewTexts(competence, { left, onLeave, past });
    const { next } = left.length > 0 ? texts.left : texts.onLeave;
    const text = match("Se ele não vai (?:mais )?pagar, (.+)\\.", next)?.[0];
    const { reading } = page(world);
    try {
      if (text === "siga o aviso da ficha") {
        // Da conta deste mês em diante: os de antes, ele paga.
        notice = true;
        const choice = reading!.choices.findLast((c) => (c.pays ?? "") < competence);
        for (const step of choice!.steps) world = press(world, step);
        if (reading!.later === competence) world = generateAndCancel(world, competence, problems);
      } else if (text === "cancele a mensalidade dele depois de gerar")
        world = generateAndCancel(world, competence, problems);
      else {
        const step = cardStep(text!, competence, world);
        if (!step) {
          problems.add("o cartão e a ficha", start, `${next} | ${reading?.next}`);
          return;
        }
        world = press(world, step);
        if (payerOf(world, competence))
          problems.add(
            "o cartão diz um passo só, e ele não basta",
            start,
            `${competence}: ${next}`,
          );
      }
    } catch (error) {
      if (!(error instanceof Refused || error instanceof Unclear)) throw error;
      problems.add("o cartão manda e a tela não deixa", start, `${next} => ${error.message}`);
      return;
    }
  }
  if (payerOf(world, competence)) problems.add("o cartão não tira da conta", start, competence);
  // Os meses de antes, que ele paga, continuam como estavam. Dos que já passaram, a ficha só separa o último.
  if (!(past && notice))
    for (const m of monthsOf(start).filter((m) => m < competence))
      if (payerOf(world, m)?.id !== payerOf(start, m)?.id && (past || m >= monthOf(start.today)))
        problems.add("o cartão mexeu num mês de antes", start, `${competence}: ${m}`);
}

/** O passo do cartão. A ficha também o diz, a não ser o do meio de vários meses que já passaram. */
function cardStep(text: string, competence: string, world: World): Step | undefined {
  const eve = plusDays(competence, -1);
  const until = br(eve);
  const step: Step | undefined =
    text === `encerre o plano na ficha, com o último dia até ${until}`
      ? { button: "Encerrar plano", until: eve }
      : text === `use “Corrigir último dia” na ficha, em Planos anteriores, com um dia até ${until}`
        ? { button: "Corrigir último dia", until: eve }
        : text ===
            "use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta"
          ? { button: "Anular ligação" }
          : undefined;
  const says = page(world).reading?.choices.flatMap((c) => c.steps) ?? [];
  const same = says.some(
    (s) => s.button === step?.button && !s.plan && (s.until ?? step.until) === step.until,
  );
  return same || competence < monthOf(world.today) ? step : undefined;
}

// ---------------------------------------------------------------- as histórias

const AWAY = ["on_leave", "inactive", "cancelled"] as const;

/** 2.000 histórias sorteadas. A situação de hoje também é sorteada, e um em vinte está arquivado. */
function* drawn(): Generator<World> {
  for (let seed = 1; seed <= 2000; seed += 1) {
    const world = story(seed);
    const next = random(seed * 7919);
    world.status = AWAY[Math.floor(next() * 3)]!;
    world.archived = next() < 0.05;
    yield world;
  }
}

const OLD = "2026-10-01";
type ChainLink = [startsOn: string, endsOn?: string | null, kind?: Kind];
const STARTS = [OLD, "2026-12-01", "2026-12-10", "2026-12-24", "2026-12-28", "2027-01-01"];
const ENDS = [null, "2026-12-10", "2026-12-24", "2026-12-31", "2027-01-15", "2027-02-28"];
const SWITCHES = ["2026-12-01", "2026-12-10", "2026-12-28", "2027-01-01", "2027-01-15"];
const CHAINS: ChainLink[][] = [
  ...[...STARTS, "2027-01-20"].flatMap((startsOn) =>
    ENDS.filter((endsOn) => endsOn === null || endsOn >= startsOn).map((endsOn): ChainLink[] => [
      [startsOn, endsOn],
    ]),
  ),
  // Troca: para outro plano, para bolsa, de bolsa para plano, e com fim marcado.
  ...SWITCHES.flatMap((day): ChainLink[][] => {
    const eve = plusDays(day, -1);
    return [
      [[OLD, eve], [day]],
      [
        [OLD, eve],
        [day, null, "scholarship"],
      ],
      [[OLD, eve, "scholarship"], [day]],
      [
        [OLD, eve],
        [day, "2027-02-10"],
      ],
      [
        [OLD, eve],
        [day, "2027-02-10", "scholarship"],
      ],
    ];
  }),
  // Um mês sem plano no meio, duas trocas no mesmo mês, e três planos.
  [[OLD, "2026-12-05"], ["2026-12-20"]],
  [[OLD, "2026-12-05"], ["2026-12-06", "2026-12-14"], ["2026-12-15"]],
  [
    ["2026-12-01", "2026-12-05"],
    ["2026-12-06", "2026-12-14", "scholarship"],
    ["2026-12-15", null],
  ],
  [
    [OLD, "2026-12-10"],
    ["2026-12-11", "2027-01-31"],
    ["2027-02-01", null, "scholarship"],
  ],
  // Um plano para cada mês.
  [
    ["2026-11-01", "2026-11-30"],
    ["2026-12-01", "2026-12-31"],
  ],
  // Um plano que nunca foi cobrado, antes do que é. Nos três últimos, o mês em que ele acaba passa para o seguinte.
  [["2026-11-10", "2026-11-30"], ["2026-12-01"]],
  [["2026-12-05", "2026-12-31"], ["2027-01-01"]],
  [["2026-11-10", "2026-12-31"], ["2027-01-01"]],
  [["2026-10-05", "2026-11-14"], ["2026-11-15"]],
  [["2026-11-05", "2026-12-14"], ["2026-12-15"]],
  [["2026-10-05", "2026-11-14"], ["2026-11-15", "2026-12-31"], ["2027-01-01"]],
  // Acabou no mês passado, e dois meses atrás.
  [[OLD, "2026-11-15"]],
  [[OLD, "2026-10-20"]],
  [[OLD, "2026-11-30"], ["2027-01-01"]],
];
const INVOICE = ["none", "open", "paid", "cancelled"] as const;

/** As combinações: 3 dias, cada plano ou troca, e cada situação das mensalidades de novembro a janeiro. */
function* combined(): Generator<World> {
  for (const today of ["2026-12-01", "2026-12-24", "2026-12-31"])
    for (const chain of CHAINS)
      for (const before of ["paid", "none", "cancelled"] as const)
        for (const december of INVOICE)
          for (const january of INVOICE) {
            const world: World = {
              today,
              status: "on_leave",
              archived: false,
              links: chain.map(([startsOn, endsOn = null, kind = "none"], i) => ({
                id: `s${i}`,
                planName: ["Adulto", "Kids", "Livre"][i]!,
                cents: 18000,
                kind,
                value: null,
                startsOn,
                endsOn,
                voided: false,
              })),
              invoices: [],
              seq: 9,
              log: [],
            };
            // Só há mensalidade do mês de quem a geração cobraria nele.
            const months = { "2026-11-01": before, "2026-12-01": december, "2027-01-01": january };
            const possible = Object.entries(months).every(([m, status]) => {
              if (status === "none") return true;
              const invoice = generate(world, m);
              if (invoice) invoice.status = status;
              return invoice !== null;
            });
            if (chain[0]![0] === OLD && generate(world, OLD))
              world.invoices.at(-1)!.status = "paid";
            if (possible) yield world;
          }
}
const WORLDS = [...drawn(), ...combined()];

describe("quem segue o texto ao pé da letra, relendo a tela a cada passo", () => {
  it("na ficha: sobra o resto do que ela disse, e no fim ele só paga o que escolheu", () => {
    const problems = new Problems();
    const seen = {
      warned: 0,
      steps: 0,
      month: 0,
      cancel: 0,
      past: 0,
      old: 0,
      later: 0,
      promise: 0,
    };
    for (const world of WORLDS) {
      try {
        checkPage(world, problems);
        const { reading } = page(world);
        if (!reading) {
          // Sem aviso, ninguém o alcança: nem num mês que já passou, nem com "Gerar de novo" deste em diante.
          for (const m of monthsOf(world))
            if (
              solves(world, m) ||
              (m > settled(world) && payerOf(world, m, m >= monthOf(world.today)))
            )
              problems.add("I2 sem aviso, e ainda sai", world, m);
          continue;
        }
        seen.warned += 1;
        if (reading.promises) seen.promise += 1;
        if (reading.later) seen.later += 1;
        // Um mês de antes de uma mensalidade que vale, de um plano que nunca foi cobrado.
        if (monthsOf(world).some((m) => m <= settled(world) && solves(world, m))) seen.old += 1;
        for (const choice of reading.choices) {
          if (choice.steps.length > 1) seen.steps += 1;
          if (choice.pays === monthOf(world.today)) seen.month += 1;
          if (choice.pays && choice.pays < monthOf(world.today)) seen.past += 1;
          for (const { button } of choice.steps)
            if (button === "Cancelar mensalidade") seen.cancel += 1;
          follow(world, choice, problems);
        }
        if (reading.promises) {
          const after = reading.choices[0]!.steps.reduce(press, world);
          if (due(after).length > 0) problems.add("I4 promete, e ainda sai", world, reading.next);
        }
      } catch (error) {
        if (!(error instanceof Unclear)) throw error;
        problems.add("não dá para entender o texto", world, error.message);
      }
    }
    expect(problems.list).toEqual([]);
    // O sorteio passa por todos os casos, e não por um só.
    expect(WORLDS.length).toBeGreaterThan(5500);
    for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(20);
  });

  it("em Mudar status: a mesma frase da ficha, com o lugar dos botões", () => {
    for (const world of WORLDS.filter((w) => !w.archived)) {
      const { reading } = page(world);
      // Antes de mudar, ele ainda treina, e a ficha não avisa nada.
      const student = { ...studentPlans(world), studentStatus: "active" as const };
      expect(openPlanWarning(student, true), describeWorld(world)).toBeNull();
      const notice = statusNotice(world.status, student, { seesFinance: true, canManage: true });
      if (!notice) {
        // Bolsista: o plano aberto de quem saiu só aparece na ficha.
        if (reading) expect(reading.next).toMatch(/^Se ele não vai voltar, /);
        continue;
      }
      expect(plain(notice).replaceAll(" em Mensalidades", " abaixo"), describeWorld(world)).toBe(
        `${reading!.fact.replace(/^Aluno [a-z]+(?: com plano aberto)?\. /, "")} ${reading!.next}`,
      );
    }
  });

  it("no cartão de cada mês: ele sai da conta, os meses de antes ficam, e a ficha diz o mesmo", () => {
    const problems = new Problems();
    for (const world of WORLDS)
      for (const months of [-2, -1, 0, 1]) {
        const competence = plusMonths(world.today, months);
        const { toCreate, cancelled } = card(world, competence);
        const [now, again] = [payerOf(world, competence), payerOf(world, competence, true)];
        if (toCreate !== (now ? 1 : 0) || cancelled.length !== (again && !now ? 1 : 0))
          problems.add("a prévia não é o que o banco geraria", world, competence);
        followCard(world, competence, problems);
      }
    expect(problems.list).toEqual([]);
  });

  it("a ficha de verdade: o aviso, Plano atual e os botões são os que o teste leu", () => {
    const text = (html: string) =>
      html
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
    for (const world of WORLDS.filter((_, i) => i % 50 === 0)) {
      const { student, current, history, reading, owed, planNow, correct } = page(world);
      const html = renderToStaticMarkup(
        createElement(FinanceSection, {
          slug: "academia-demo",
          studentId: "a1",
          // As mensalidades têm o teste delas: aqui basta o que decide o aviso.
          finance: {
            ...student,
            invoices: student.invoices.map((i, n) => ({
              ...{ id: `i${n}`, dueOn: i.competence, displayStatus: i.status, payments: [] },
              ...i,
            })),
          } as unknown as StudentFinance,
          plans: [],
          timeZone: "America/Sao_Paulo",
          canManage: true,
        }),
      );
      const warning = /^<div class="grid gap-5"><div role="status".*?<p[^>]*>(.*?)<\/p>/.exec(
        html,
      )?.[1];
      const name = describeWorld(world);
      expect(warning ? text(warning) : null, name).toBe(
        reading && `${reading.fact} ${owed ? `${owed} ` : ""}${reading.next}`,
      );
      if (planNow) expect(text(html), name).toContain(planNow);
      const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(
        ([, attributes, label]) => /aria-label="([^"]*)"/.exec(attributes!)?.[1] ?? text(label!),
      );
      expect(buttons, name).toEqual([
        ...(current ? ["Encerrar plano"] : []),
        ...(current && canVoid(current) ? [`Anular ligação: ${current.planName}`] : []),
        ...history.flatMap((p) => [
          ...(correct?.id === p.id ? [`Corrigir último dia: ${planLabel(p)}`] : []),
          ...(canVoid(p) ? [`Anular ligação: ${planLabel(p)}`] : []),
        ]),
      ]);
    }
  });
});

describe("a regra, mês a mês", () => {
  it("monthState, nextDueMonth e lastDueMonth dizem o que o banco faria", () => {
    const problems = new Problems();
    for (const world of WORLDS.filter((w) => !w.archived)) {
      const links = world.links
        .filter((l) => !l.voided)
        .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
        .map((l) => ({
          ...{ startsOn: l.startsOn, endsOn: l.endsOn, charges: amountOf(l) > 0 },
          billed: live(world, l.id).map((i) => i.month),
          cancelled: world.invoices
            .filter((i) => i.linkId === l.id && i.status === "cancelled")
            .map((i) => i.month),
        }));
      const months = monthsOf(world);
      for (const m of months) {
        const state = live(world).some((i) => i.month === m)
          ? "billed"
          : payerOf(world, m)
            ? "due"
            : payerOf(world, m, true)
              ? "cancelled"
              : null;
        if (monthState(links, m) !== state) problems.add("monthState", world, `${m}: ${state}`);
      }
      const last = months.at(-1)!;
      const all = due(world);
      const next = nextDueMonth(links, monthOf(world.today));
      const expected = all.find((m) => m >= monthOf(world.today));
      if ((next && next <= last ? next : undefined) !== expected)
        problems.add("nextDueMonth", world, `${next}, e não ${expected}`);
      const end = links.at(-1)?.endsOn;
      if (end && end < last && lastDueMonth(links) !== (all.at(-1) ?? null))
        problems.add("lastDueMonth", world, `${lastDueMonth(links)}, e não ${all.at(-1)}`);
    }
    expect(problems.list).toEqual([]);
  });
});
