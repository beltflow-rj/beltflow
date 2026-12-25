import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { planBrief } from "@/components/finance/student/view";
import type { AcademyRole } from "@/lib/permissions/roles";
import { enrollmentQuery, readEnrollmentQuery } from "@/lib/students/enrollment";
import {
  enrollmentSummary,
  experimentalSummary,
  type SummaryLine,
  type SummaryStudent,
  type SummaryText,
} from "@/lib/students/enrollment-summary";

// Sprint 17, parte A — os dois cartões do alto da ficha: cada linha, por papel, com o que carregou e o que não.

vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { EnrollmentReceipt, ExperimentalNotice } =
  await import("@/components/students/enrollment-notices");

const TODAY = "2027-02-16";
type Finance = Parameters<typeof planBrief>[0];
type Plan = NonNullable<Finance["current"]>;
const link = (changes: Partial<Plan> = {}): Plan => ({
  id: "l1",
  planName: "Mensal",
  startsOn: TODAY,
  endsOn: null,
  voidedAt: null,
  expectedAmountCents: 13500,
  billedCompetences: [],
  cancelledCompetences: [],
  discountKind: "percent",
  effectiveDueDay: 10,
  ...changes,
});
/** O que a ficha sabe do plano: as ligações, da atual às anteriores. */
const money = (current: Plan | null, history: Plan[] = []) =>
  planBrief({
    today: TODAY,
    studentStatus: "experimental",
    studentArchived: false,
    current,
    history,
    invoices: [],
  });
const NO_PLAN = money(null);
const WITH_PLAN = money(link());

const ana = { fullName: "Ana Lima", relationship: "mother" as const, isLegal: true };
const child = (role: AcademyRole, changes: Partial<SummaryStudent> = {}): SummaryStudent => ({
  slug: "academia",
  role,
  today: TODAY,
  status: "experimental",
  birthDate: "2017-06-01",
  guardians: [],
  classes: { ok: true, value: [] },
  // O professor não vê dinheiro, e a página nem busca.
  plan: { ok: true, value: role === "instructor" ? null : NO_PLAN },
  ...changes,
});
const adult = (role: AcademyRole, changes: Partial<SummaryStudent> = {}) =>
  child(role, { birthDate: "1995-05-20", ...changes });

const plain = (text: SummaryText | null) =>
  text && text.map((part) => (typeof part === "string" ? part : part.label)).join("");
const lines = (all: readonly SummaryLine[]) => all.map((line) => plain(line.text));
const hrefs = (all: readonly SummaryLine[]) =>
  all.flatMap((line) => line.text.flatMap((p) => (typeof p === "string" ? [] : [p.href])));
const infantil = { className: "Infantil", startsOn: TODAY };
const FINANCE_IS_WITH = "Mensalidade: é com o dono ou o financeiro.";

describe("o endereço da ficha", () => {
  it("leva só valores fechados, e volta igual", () => {
    const asked = { situation: "enrolled", classes: 2, guardian: true, plan: true } as const;
    expect(enrollmentQuery(asked)).toBe("cadastro=matricula&turmas=2&responsavel=1&plano=1");
    expect(
      readEnrollmentQuery(Object.fromEntries(new URLSearchParams(enrollmentQuery(asked)))),
    ).toEqual(asked);
    const trial = { situation: "trial", classes: 0, guardian: false, plan: false } as const;
    expect(enrollmentQuery(trial)).toBe("cadastro=experimental");
    expect(readEnrollmentQuery({ cadastro: "experimental" })).toEqual(trial);
  });
  it.each([
    [{}, null],
    [{ cadastro: "<b>" }, null],
    [{ cadastro: ["matricula", "experimental"] }, null],
    [
      { cadastro: "matricula", turmas: "-1", responsavel: "sim", plano: "2" },
      { situation: "enrolled", classes: 0, guardian: false, plan: false },
    ],
    [
      { cadastro: "experimental", turmas: "99999", plano: "1" },
      { situation: "trial", classes: 0, guardian: false, plan: false },
    ],
  ])("escrito à mão: %j", (params, asked) => {
    expect(readEnrollmentQuery(params as Record<string, string>)).toEqual(asked);
  });
});

describe("Aluno cadastrado", () => {
  const asked = { situation: "enrolled", classes: 1, guardian: true, plan: true } as const;
  const nothing = { situation: "enrolled", classes: 0, guardian: false, plan: false } as const;
  const complete = (role: AcademyRole) =>
    child(role, {
      status: "active",
      guardians: [ana],
      classes: { ok: true, value: [infantil] },
      plan: { ok: true, value: role === "instructor" ? null : WITH_PLAN },
    });

  it("o que entrou, e quando sai a mensalidade", () => {
    const summary = enrollmentSummary(complete("owner"), asked);
    expect(summary.entered).toEqual([
      "Status: Ativo",
      "Responsável: Ana Lima, mãe, responsável legal",
      "Turma: Infantil, desde 16/02/2027",
      "Plano: Mensal, R$ 135,00, vence no dia 10",
    ]);
    expect(summary).toMatchObject({ failed: [], missing: [], notes: [], complete: true });
    expect(plain(summary.next!.text)).toBe(
      "A mensalidade de fevereiro de 2027 sai em Gerar mensalidades.",
    );
    expect(hrefs([summary.next!])).toEqual(["/app/academia/finance?month=2027-02"]);
  });

  it("com bolsa: não sai mensalidade, e ninguém manda gerar", () => {
    const free = money(link({ discountKind: "scholarship", expectedAmountCents: 0 }));
    const student = { ...complete("owner"), plan: { ok: true as const, value: free } };
    const summary = enrollmentSummary(student, asked);
    expect(summary.entered).toContain("Plano: Mensal, não sai mensalidade");
    expect(summary).toMatchObject({ next: null, complete: true });
  });

  it("pedido que não entrou: o lugar de resolver, sem repetir em Falta", () => {
    const summary = enrollmentSummary(child("owner"), { ...asked, classes: 2 });
    expect(lines(summary.failed)).toEqual([
      "O responsável não entrou: cadastre em Responsáveis. Sem ele, o aluno continua Experimental.",
      "2 turmas marcadas não entraram. Elas podem ter sido arquivadas.",
      "O plano escolhido não entrou: ligue em Mensalidades.",
    ]);
    expect(hrefs(summary.failed)).toEqual(["#responsaveis", "#turmas", "#mensalidades"]);
    expect(summary).toMatchObject({ entered: [], missing: [], complete: false });
  });

  it("uma de duas turmas, e quem veio experimentar", () => {
    const student = child("owner", { classes: { ok: true, value: [infantil] } });
    const summary = enrollmentSummary(student, {
      situation: "trial",
      classes: 2,
      guardian: true,
      plan: false,
    });
    expect(summary.entered).toEqual(["Status: Experimental", "Turma: Infantil, desde 16/02/2027"]);
    expect(lines(summary.failed)).toEqual([
      "O responsável não entrou: cadastre em Responsáveis.",
      "1 turma marcada não entrou. Ela pode ter sido arquivada.",
    ]);
    // O que falta e "Não falta nada" são só de quem se matriculou.
    expect(summary).toMatchObject({ missing: [], notes: [], complete: false, next: null });
  });

  it("o que falta a quem se matriculou, com o status só depois do responsável legal", () => {
    const guarded = child("owner", { guardians: [ana] });
    expect(lines(enrollmentSummary(guarded, nothing).missing)).toEqual([
      "Status: mude para Ativo.",
      "Turma. Sem ela, ele não aparece na chamada.",
      "Plano. Sem ele, a mensalidade não sai.",
    ]);
    expect(hrefs(enrollmentSummary(guarded, nothing).missing)).toEqual([
      "#status",
      "#turmas",
      "#mensalidades",
    ]);
    const other = child("owner", { guardians: [{ ...ana, isLegal: false }] });
    expect(lines(enrollmentSummary(other, nothing).missing)).not.toContain(
      "Status: mude para Ativo.",
    );
    expect(enrollmentSummary(other, nothing).entered).toEqual(["Responsável: Ana Lima, mãe"]);
  });

  it("administrador: a mensalidade é com outro, e só quando falta", () => {
    const { plan: _plan, ...rest } = asked;
    const without = { ...complete("admin"), plan: { ok: true as const, value: NO_PLAN } };
    const summary = enrollmentSummary(without, { ...rest, plan: false });
    expect(lines(summary.notes)).toEqual([FINANCE_IS_WITH]);
    expect(summary).toMatchObject({ missing: [], complete: false, next: null });
    expect(enrollmentSummary(complete("admin"), asked)).toMatchObject({
      notes: [],
      complete: true,
      next: null,
    });
  });

  it("professor: a mesma resposta com e sem plano, também com o endereço escrito à mão", () => {
    const summary = enrollmentSummary(complete("instructor"), asked);
    expect(lines(summary.notes)).toEqual([FINANCE_IS_WITH]);
    expect(summary).toMatchObject({ failed: [], missing: [], complete: false, next: null });
    expect(JSON.stringify(summary)).not.toMatch(/R\$|Plano/);
  });

  it("o que não carregou nunca vira falta", () => {
    const summary = enrollmentSummary(
      child("owner", {
        status: "active",
        guardians: [ana],
        classes: { ok: false },
        plan: { ok: false },
      }),
      asked,
    );
    expect(summary).toMatchObject({ failed: [], missing: [], complete: false, next: null });
    expect(lines(summary.notes)).toEqual([
      "Não deu para conferir as turmas agora. Recarregue a página.",
      "Não deu para conferir o plano agora. Recarregue a página.",
    ]);
  });
});

describe("Está como Experimental", () => {
  const steps = (student: SummaryStudent) =>
    experimentalSummary(student).steps.map((s) => [s.label, s.href]);
  const GUARDIAN = ["vincule o responsável legal", "#responsaveis"];
  const ACTIVE = ["mude o status para Ativo", "#status"];
  const PLAN = ["ligue um plano", "#mensalidades"];

  it("dono: os três passos, e só os que faltam", () => {
    expect(steps(child("owner"))).toEqual([GUARDIAN, ACTIVE, PLAN]);
    expect(steps(child("owner", { guardians: [ana] }))).toEqual([ACTIVE, PLAN]);
    expect(steps(adult("owner"))).toEqual([ACTIVE, PLAN]);
    const planned = { plan: { ok: true as const, value: WITH_PLAN } };
    expect(steps(child("owner", planned))).toEqual([GUARDIAN, ACTIVE]);
    expect(steps(child("owner", { guardians: [{ ...ana, isLegal: false }], ...planned }))).toEqual([
      GUARDIAN,
      ACTIVE,
    ]);
  });

  it("administrador: os dois primeiros, e com quem é a mensalidade quando falta", () => {
    expect(steps(child("admin"))).toEqual([GUARDIAN, ACTIVE]);
    expect(lines(experimentalSummary(child("admin")).notes)).toEqual([FINANCE_IS_WITH]);
    const planned = child("admin", { plan: { ok: true, value: WITH_PLAN } });
    expect(experimentalSummary(planned).notes).toEqual([]);
  });

  it("professor: muda o status ou avisa quem vincula; da mensalidade, sempre a mesma linha", () => {
    const young = experimentalSummary(child("instructor"));
    expect(young.steps).toEqual([]);
    expect(plain(young.ask)).toBe(
      "avise o dono ou um administrador, que vincula o responsável legal.",
    );
    expect(steps(child("instructor", { guardians: [ana] }))).toEqual([ACTIVE]);
    const grown = experimentalSummary(adult("instructor"));
    expect(grown).toMatchObject({ fact: "Está como Experimental.", ask: null });
    expect(lines(grown.notes)).toEqual([FINANCE_IS_WITH]);
  });

  it("financeiro: a quem avisar e, sem plano, onde ele liga", () => {
    const summary = experimentalSummary(child("financial"));
    expect(summary.steps).toEqual([]);
    expect(plain(summary.ask)).toBe(
      "avise o dono ou um administrador, que muda o status. O plano você liga em Mensalidades.",
    );
    const planned = child("financial", { plan: { ok: true, value: WITH_PLAN } });
    expect(plain(experimentalSummary(planned).ask)).toBe(
      "avise o dono ou um administrador, que muda o status.",
    );
  });

  const ended = (endsOn: string, changes: Partial<Plan> = {}) =>
    link({ startsOn: "2026-10-01", endsOn, billedCompetences: ["2026-10-01"], ...changes });
  it.each<[string, ReturnType<typeof money>, string, boolean]>([
    ["sem plano", NO_PLAN, "Está como Experimental.", true],
    ["com plano", WITH_PLAN, "Está como Experimental, mas tem plano: a mensalidade sai.", false],
    [
      "com plano que ainda vai começar",
      money(link({ startsOn: "2027-05-01" })),
      "Está como Experimental, mas tem plano: a mensalidade sai.",
      false,
    ],
    [
      "com bolsa",
      money(link({ discountKind: "scholarship", expectedAmountCents: 0 })),
      "Está como Experimental, com bolsa: não sai mensalidade.",
      false,
    ],
    [
      "com desconto que zera",
      money(link({ discountKind: "fixed", expectedAmountCents: 0 })),
      "Está como Experimental, com desconto total: não sai mensalidade.",
      false,
    ],
    [
      "com plano encerrado no mês passado",
      money(null, [ended("2027-01-31")]),
      "Está como Experimental.",
      true,
    ],
    [
      "com plano que acaba neste mês",
      money(null, [ended("2027-02-20")]),
      "Está como Experimental, mas tem plano: a mensalidade sai.",
      false,
    ],
    [
      "com plano que acaba neste mês, já cobrado",
      money(null, [ended("2027-02-20", { billedCompetences: ["2027-02-01"] })]),
      "Está como Experimental.",
      false,
    ],
    [
      "com a ligação anulada",
      money(null, [link({ voidedAt: "2027-02-16T12:00:00Z" })]),
      "Está como Experimental.",
      true,
    ],
  ])("%s", (_case, value, fact, asksPlan) => {
    const summary = experimentalSummary(adult("owner", { plan: { ok: true, value } }));
    expect(summary.fact).toBe(fact);
    expect(summary.steps.some((s) => s.label === "ligue um plano")).toBe(asksPlan);
  });

  it.each(["owner", "admin", "financial"] as const)(
    "%s: o plano que não carregou não vira falta",
    (role) => {
      const summary = experimentalSummary(adult(role, { plan: { ok: false } }));
      expect(summary.fact).toBe("Está como Experimental.");
      expect(lines(summary.notes)).toEqual([
        "Não deu para conferir o plano agora. Recarregue a página.",
      ]);
      expect(JSON.stringify(summary)).not.toMatch(/ligue um plano|você liga/);
    },
  );
});

describe("na academia suspensa, só os fatos", () => {
  const suspended = (node: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(
      createElement(
        AcademyReadOnlyProvider,
        { kind: "suspended" } as Parameters<typeof AcademyReadOnlyProvider>[0],
        node,
      ),
    );
  it("os dois cartões, sem link nem passo", () => {
    const receipt = suspended(
      createElement(EnrollmentReceipt, {
        summary: enrollmentSummary(child("owner"), {
          situation: "enrolled",
          classes: 1,
          guardian: true,
          plan: true,
        }),
      }),
    );
    expect(receipt).not.toContain("<a");
    expect(receipt).toContain("O responsável não entrou. Sem ele, o aluno continua Experimental.");
    expect(receipt).toContain("1 turma marcada não entrou.");
    expect(receipt).toContain("O plano escolhido não entrou.");
    expect(receipt).not.toMatch(/cadastre em|ligue em|Gerar mensalidades/);

    const notice = suspended(
      createElement(ExperimentalNotice, { summary: experimentalSummary(child("admin")) }),
    );
    expect(notice.replace(/<[^>]+>/g, "")).toBe("Está como Experimental.");
  });
});
