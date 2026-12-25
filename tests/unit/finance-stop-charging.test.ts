import { describe, expect, it } from "vitest";

import { reviewTexts } from "@/components/finance/invoices/view";
import {
  endingPlanText,
  endPlanForm,
  lastDayLimits,
  lastEndedPlan,
  type NoticeText,
  openPlanWarning,
  planStop,
  statusNotice,
  type StudentPlans,
  voidNotice,
} from "@/components/finance/student/view";
import { addDaysIso } from "@/lib/classes/domain";
import {
  addMonths,
  competenceOf,
  formatCompetence,
  nextDueMonth,
  previewGeneration,
} from "@/lib/finance/domain";

// Sprint 15, parte C — quem parou de treinar e não vai pagar. A ficha, Mudar status e o cartão do Financeiro
// dizem como parar a cobrança. Aqui o texto de cada um é seguido ao pé da letra, em mais de 1.500 combinações
// de plano, troca, bolsa e mensalidade, contra o espelho da geração (previewGeneration) e o que o banco e a
// ficha aceitam: nenhum passo é recusado, e no fim só paga quem o texto disse que pagaria.

type Link = {
  id: string;
  planName: string;
  startsOn: string;
  endsOn: string | null;
  voided: boolean;
  scholarship: boolean;
};
type Invoice = {
  subscriptionId: string;
  competence: string;
  status: "open" | "paid" | "cancelled";
};
type State = { today: string; links: Link[]; invoices: Invoice[] };

const CENTS = 18000;
const MONTHS = ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"];

const live = ({ invoices }: State, id?: string) =>
  invoices
    .filter((i) => i.status !== "cancelled" && (id === undefined || i.subscriptionId === id))
    .map((i) => i.competence)
    .toSorted();

/** O que a ficha lê (getStudentFinance). */
function studentPlans(state: State, studentStatus: StudentPlans["studentStatus"]): StudentPlans {
  const plans = state.links.map((link) => ({
    id: link.id,
    planName: link.planName,
    startsOn: link.startsOn,
    endsOn: link.endsOn,
    voidedAt: link.voided ? "2026-12-02T10:00:00Z" : null,
    expectedAmountCents: link.scholarship ? 0 : CENTS,
    billedCompetences: live(state, link.id),
  }));
  const current = plans.find((p) => p.endsOn === null && p.voidedAt === null) ?? null;
  return {
    today: state.today,
    studentStatus,
    studentArchived: false,
    current,
    history: plans.filter((p) => p !== current).toReversed(),
    invoices: state.invoices,
  };
}

/** O que o cartão de `month` lê (previewInvoiceGeneration). */
function card(state: State, month: string) {
  const candidates = state.links.map((link) => ({
    subscriptionId: link.id,
    studentId: "a1",
    studentName: "Ana Fictícia",
    studentStatus: "on_leave" as const,
    startsOn: link.startsOn,
    endsOn: link.endsOn,
    dueDay: null,
    planAmountCents: CENTS,
    discountKind: link.scholarship ? ("scholarship" as const) : ("none" as const),
    discountValue: null,
    studentArchived: false,
    voided: link.voided,
  }));
  const existing = state.invoices
    .filter((i) => i.competence === month)
    .map((i, n) => ({ ...i, id: `i${n}`, studentId: "a1" }));
  const ahead = live(state).some((m) => m > month);
  return previewGeneration(month, candidates, existing, {
    today: state.today,
    defaultDueDay: 10,
    billedAhead: new Set(ahead ? ["a1"] : []),
  });
}

/** Os meses, de hoje em diante, em que a geração ainda cobraria o aluno. */
const charged = (state: State) =>
  MONTHS.filter((m) => m >= competenceOf(state.today) && card(state, m).toCreate > 0);
/** As que já saíram, de meses à frente, e ninguém pagou. */
const openAhead = (state: State) =>
  state.invoices
    .filter((i) => i.status === "open" && i.competence > competenceOf(state.today))
    .map((i) => i.competence);

// ---------------------------------------------------------------- o que o banco e a ficha aceitam

/** end_subscription: encerra, ou antecipa o último dia. */
function endOn(state: State, link: Link, day: string) {
  if (link.endsOn !== null && day >= link.endsOn) throw new Error("subscription_ended");
  if (day < link.startsOn) throw new Error("invalid_subscription");
  if (live(state, link.id).some((m) => m > day)) throw new Error("subscription_has_invoices");
  link.endsOn = day;
}

/** Os botões da ficha; um que o texto cita e não está lá derruba o teste. */
const BUTTONS = {
  end(state: State, day: string | null) {
    const link = state.links.find((l) => !l.voided && l.endsOn === null);
    if (!link) throw new Error("não há “Encerrar plano”");
    const plan = { ...link, discountKind: "none" as const };
    const form = endPlanForm({ ...plan, billedCompetences: live(state, link.id) }, state.today);
    const chosen = day ?? form.suggested;
    expect(chosen >= form.earliest, "o campo aceita o dia").toBe(true);
    endOn(state, link, chosen);
  },
  correct(state: State, day: string) {
    const { current, history } = studentPlans(state, "on_leave");
    const plan = lastEndedPlan(history);
    const limits = current === null && plan ? lastDayLimits(plan) : null;
    if (!limits) throw new Error("não há “Corrigir último dia”");
    expect(day >= limits.earliest && day <= limits.latest, "o campo aceita o dia").toBe(true);
    endOn(
      state,
      state.links.find((l) => l.id === plan!.id)!,
      day,
    );
  },
  void(state: State, ended: boolean) {
    const id = ended
      ? lastEndedPlan(studentPlans(state, "on_leave").history)?.id
      : studentPlans(state, "on_leave").current?.id;
    const link = state.links.find((l) => l.id === id);
    if (!link || live(state, link.id).length > 0) throw new Error("não há “Anular ligação”");
    link.voided = true;
  },
  /** "Cancelar mensalidade", em Financeiro: só a que não tem pagamento. */
  cancel(state: State, month: string) {
    const invoice = state.invoices.find((i) => i.competence === month && i.status !== "cancelled");
    if (invoice?.status !== "open") throw new Error(`não dá para cancelar ${month}`);
    invoice.status = "cancelled";
  },
  /** "Gerar mensalidades" do mês. */
  generate(state: State, month: string) {
    expect(card(state, month).toCreate, month).toBe(1);
    const last = addDaysIso(addMonths(month, 1), -1);
    const payer = state.links
      .filter((l) => !l.voided && l.startsOn <= last && (l.endsOn === null || l.endsOn >= month))
      .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))[0]!;
    state.invoices.push({ subscriptionId: payer.id, competence: month, status: "open" });
  },
};

// ---------------------------------------------------------------- seguir o texto

const plain = (text: NoticeText) =>
  text.map((part) => (typeof part === "string" ? part : formatCompetence(part.month))).join("");
const iso = (day: string) => day.split("/").reverse().join("-");
const monthOf = (label: string) => MONTHS.find((m) => formatCompetence(m) === label)!;
const DAY = String.raw`(\d{2}/\d{2}/\d{4})`;
const MONTH = String.raw`(\S+ de \d{4})`;

/** Um comando, com o botão que ele cita. */
function press(state: State, command: string): void {
  const day = new RegExp(`até ${DAY}`).exec(command)?.[1];
  if (command.startsWith("encerre o plano ")) return BUTTONS.end(state, day ? iso(day) : null);
  if (command.includes("“Corrigir último dia”")) return BUTTONS.correct(state, iso(day!));
  if (command.includes("“Anular ligação”"))
    return BUTTONS.void(state, command.includes("em Planos anteriores"));
  throw new Error(`comando desconhecido: ${command}`);
}

/** Faz o que o texto manda, como quem não paga nem este mês (`none`) ou como quem paga só ele (`only`). */
function obey(before: State, text: string, choice: "none" | "only"): State {
  const state = structuredClone(before);
  const cancel = /cancele (?:antes )?(a mensalidade de .+?)(?: e depois |\. Depois, )/.exec(text);
  for (const [, label] of (cancel?.[1] ?? "").matchAll(new RegExp(`de ${MONTH}`, "g")))
    BUTTONS.cancel(state, monthOf(label!));
  const both = new RegExp(`nem ${MONTH}, (.+?)\\. Se vai pagar só \\1, (.+?)\\.$`).exec(text);
  const single = new RegExp(
    `não vai (?:mais )?pagar, (?:cancele a mensalidade.+? e depois )?(.+?)(?:, e nenhuma mensalidade nova sai)?\\.(?: A mensalidade de ${MONTH} só dá para cancelar depois de gerar\\.)?$`,
  ).exec(text);
  const later = new RegExp(`cancele a mensalidade de ${MONTH} depois de gerar\\.$`).exec(text);
  if (later) {
    BUTTONS.generate(state, monthOf(later[1]!));
    BUTTONS.cancel(state, monthOf(later[1]!));
    return state;
  }
  expect(both ?? single, text).not.toBeNull();
  const none = (both ? both[2] : single![1])!;
  const only = both?.[3];
  // "Escolha um dia até": os mesmos passos, com outro dia.
  const otherDay = only && new RegExp(`^escolha um dia até ${DAY}$`).exec(only)?.[1];
  const chosen =
    choice === "only" ? (otherDay ? none.replace(new RegExp(DAY), otherDay) : only!) : none;
  for (const command of chosen.split(", e depois ")) press(state, command);
  if (!both && single![2]) {
    BUTTONS.generate(state, monthOf(single![2]));
    BUTTONS.cancel(state, monthOf(single![2]));
  }
  return state;
}

/** O aviso da ficha de um afastado, com a saída. */
function pageText(state: State): string {
  const stop = planStop(studentPlans(state, "on_leave"))!;
  return plain(openPlanWarning("on_leave", false, stop, true).next);
}

/** Segue o cartão de `month` até o aluno sair do grupo "Afastados que serão cobrados". */
function obeyCard(before: State, month: string): State {
  let state = structuredClone(before);
  const past = month < competenceOf(state.today);
  for (let round = 0; round < 4; round += 1) {
    const { onLeave } = card(state, month);
    if (onLeave.length === 0) return state;
    const { next } = reviewTexts(month, { left: [], onLeave, past }).onLeave;
    const command = /^Se ele não vai pagar, (.+?)(?:: encerrar o plano não.+)?\.$/.exec(next)?.[1];
    if (command === "siga o aviso da ficha") state = obey(state, pageText(state), "none");
    else if (command === "cancele a mensalidade dele depois de gerar") {
      BUTTONS.generate(state, month);
      BUTTONS.cancel(state, month);
    } else press(state, command!);
  }
  throw new Error("o aluno continua no cartão");
}

// ---------------------------------------------------------------- os casos

const OLD = "2026-10-01";
const link = (startsOn: string, endsOn: string | null = null, scholarship = false) => ({
  startsOn,
  endsOn,
  scholarship,
});
const STARTS = [OLD, "2026-12-01", "2026-12-10", "2026-12-24", "2026-12-28", "2027-01-01"];
const ENDS = [null, "2026-12-10", "2026-12-24", "2026-12-31", "2027-01-15", "2027-02-28"];
const SWITCHES = ["2026-12-01", "2026-12-10", "2026-12-28", "2027-01-01", "2027-01-15"];
const CHAINS = [
  ...[...STARTS, "2027-01-20"].flatMap((startsOn) =>
    ENDS.filter((endsOn) => endsOn === null || endsOn >= startsOn).map((endsOn) => [
      link(startsOn, endsOn),
    ]),
  ),
  // Troca: para outro plano, para bolsa, de bolsa para plano, e com fim marcado.
  ...SWITCHES.flatMap((day) => {
    const eve = addDaysIso(day, -1);
    return [
      [link(OLD, eve), link(day)],
      [link(OLD, eve), link(day, null, true)],
      [link(OLD, eve, true), link(day)],
      [link(OLD, eve), link(day, "2027-02-10")],
      [link(OLD, eve), link(day, "2027-02-10", true)],
    ];
  }),
  // Um mês sem plano no meio, e duas trocas no mesmo mês.
  [link(OLD, "2026-12-05"), link("2026-12-20")],
  [link(OLD, "2026-12-05"), link("2026-12-06", "2026-12-14"), link("2026-12-15")],
];
const INVOICE = ["none", "open", "paid", "cancelled"] as const;

function* states(): Generator<[name: string, state: State]> {
  for (const today of ["2026-12-01", "2026-12-24", "2026-12-31"])
    for (const chain of CHAINS)
      for (const december of INVOICE)
        for (const january of INVOICE) {
          const links = chain.map((l, i) => ({
            ...l,
            id: `s${i}`,
            planName: `Plano ${i + 1}`,
            voided: false,
          }));
          const state: State = { today, links, invoices: [] };
          let possible = true;
          for (const [month, status] of [
            ["2026-12-01", december],
            ["2027-01-01", january],
          ] as const) {
            if (status === "none") continue;
            // Só há mensalidade do mês de quem a geração cobraria nele.
            if (card(state, month).toCreate === 0) possible = false;
            else {
              BUTTONS.generate(state, month);
              state.invoices.at(-1)!.status = status;
            }
          }
          if (!possible) continue;
          const periods = chain.map(
            (l) => `${l.startsOn}/${l.endsOn ?? ""}${l.scholarship ? " bolsa" : ""}`,
          );
          const name = `em ${today}, ${periods.join(" + ")}, dezembro ${december}, janeiro ${january}`;
          yield [name, state];
        }
}
const CASES = [...states()];

describe("quem segue o texto ao pé da letra", () => {
  it("são mais de 1.500 casos, com trocas, bolsas e meses pagos à frente", () => {
    expect(CASES.length).toBeGreaterThan(1500);
  });

  it("na ficha: a cobrança para, ou sobra só este mês para quem disse que paga só ele", () => {
    let choices = 0;
    for (const [name, state] of CASES) {
      const stop = planStop(studentPlans(state, "on_leave"));
      if (!stop?.charges) {
        expect([charged(state), openAhead(state)], name).toEqual([[], []]);
        continue;
      }
      expect(charged(state).length + openAhead(state).length, name).toBeGreaterThan(0);
      const text = pageText(state);
      const none = obey(state, text, "none");
      expect([charged(none), openAhead(none)], `${name}: ${text}`).toEqual([[], []]);
      if (!stop.onlyThisMonth) continue;
      choices += 1;
      const only = obey(state, text, "only");
      const thisMonth = [competenceOf(state.today)];
      expect([charged(only), openAhead(only)], `${name}: ${text}`).toEqual([thisMonth, []]);
    }
    expect(choices).toBeGreaterThan(200);
  });

  it("em Mudar status: a mesma frase da ficha, com o lugar dos botões", () => {
    for (const [name, state] of CASES) {
      const plans = studentPlans(state, "active");
      const notice = statusNotice("on_leave", plans, { seesFinance: true, canManage: true });
      const stop = planStop(plans);
      if (!stop?.charges) {
        expect(notice, name).toBeNull();
        continue;
      }
      const { fact, next } = openPlanWarning("on_leave", false, stop, true);
      expect(plain(notice!).replaceAll(" em Mensalidades", " abaixo"), name).toBe(
        `${fact.replace(/^Aluno afastado( com plano aberto)?\. /, "")} ${plain(next)}`,
      );
    }
  });

  it("no cartão: o do mês de hoje leva ao mesmo que a ficha, e o do mês que vem deixa este na conta", () => {
    let ahead = 0;
    for (const [name, state] of CASES) {
      const thisMonth = competenceOf(state.today);
      for (const month of [addMonths(thisMonth, -1), thisMonth, addMonths(thisMonth, 1)]) {
        const [person] = card(state, month).onLeave;
        if (!person) continue;
        if (person.exit === "ahead") ahead += 1;
        const after = obeyCard(state, month);
        expect(card(after, month).toCreate, `${name}, cartão de ${month}`).toBe(0);
        if (month === thisMonth) expect(charged(after), name).toEqual([]);
        // O mês de antes que ainda não saiu continua saindo, como a ficha diz a quem paga só ele.
        if (month > thisMonth)
          expect(charged(after), name).toEqual(charged(state).filter((m) => m < month));
      }
    }
    expect(ahead).toBeGreaterThan(100);
  });
});

describe("o que a ficha afirma, contra o que a geração faria", () => {
  it("depois de anular: só diz que ele não recebe mensalidade, sem mais, quando nada mais sai", () => {
    for (const [name, state] of CASES)
      for (const wrong of state.links) {
        const plans = studentPlans(state, "on_leave");
        const plan = [plans.current, ...plans.history].find((p) => p?.id === wrong.id)!;
        if (plan.billedCompetences.length > 0) continue;
        const { next } = voidNotice(plan, plans);
        expect(next, name).not.toContain("de novo");
        if (plans.current && plans.current.id !== plan.id) {
          expect(next, name).toBe("O plano atual não muda.");
          continue;
        }
        const after = structuredClone(state);
        after.links.find((l) => l.id === wrong.id)!.voided = true;
        const months = charged(after);
        if (months.length === 0) expect(next, name).not.toMatch(/ainda sa(i|em)/);
        else if (months.length === 1)
          expect(next, name).toContain(
            `a mensalidade de ${formatCompetence(months[0]!)} ainda sai.`,
          );
        else expect(next, name).toContain(`até ${formatCompetence(months.at(-1)!)}.`);
        expect(next, name).toContain("fica sem plano e não recebe mensalidade.");
      }
  });

  it("sem plano aberto: só nega a cobrança quando nada mais sai, e diz qual é a última", () => {
    let denied = 0;
    for (const [name, state] of CASES) {
      const plans = studentPlans(state, "active");
      if (plans.current) continue;
      const text = endingPlanText(plans, planStop(plans), { warned: false, canCorrect: false });
      if (text === null) {
        denied += 1;
        expect(charged(state), name).toEqual([]);
        continue;
      }
      const last = new RegExp(`mensalidade (?:até|de) ${MONTH}`).exec(text)?.[1];
      const months = [...charged(state), ...live(state)].toSorted();
      // Sem dizer mês nenhum, só a bolsa e o plano de que nunca saiu nem sai mensalidade.
      if (!state.links.at(-1)!.scholarship)
        expect(last && monthOf(last), `${name}: ${text}`).toBe(months.at(-1));
    }
    expect(denied).toBeGreaterThan(20);
  });

  it("nextDueMonth é a geração, mês a mês", () => {
    for (const [name, state] of CASES) {
      const links = state.links.map((l) => ({
        startsOn: l.startsOn,
        endsOn: l.endsOn,
        charges: !l.scholarship,
        cancelled: state.invoices
          .filter((i) => i.subscriptionId === l.id && i.status === "cancelled")
          .map((i) => i.competence),
      }));
      for (const from of MONTHS) {
        const next = MONTHS.find((m) => m >= from && card(state, m).toCreate > 0);
        const found = nextDueMonth(links, live(state), from);
        expect(found && found <= MONTHS.at(-1)! ? found : undefined, `${name}, de ${from}`).toBe(
          next,
        );
      }
    }
  });
});
