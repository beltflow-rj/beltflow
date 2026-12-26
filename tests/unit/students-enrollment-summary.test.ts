import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { planBrief } from "@/components/finance/student/view";
import type { AcademyRole } from "@/lib/permissions/roles";
import { enrollmentQuery, readEnrollmentQuery } from "@/lib/students/enrollment";
import {
  activeSummary,
  enrollmentSummary,
  experimentalSummary,
  recordCards,
  type SummaryLine,
  type SummaryStudent,
  type SummaryText,
} from "@/lib/students/enrollment-summary";

// Sprint 17, parte A — os dois cartões do alto da ficha: cada linha, por papel, com o que carregou e o que não.

vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { ActiveNotice, EnrollmentReceipt, ExperimentalNotice } =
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
const infantil = { className: "Infantil", startsOn: TODAY, classArchived: false };
const inClass = { classes: { ok: true as const, value: [infantil] } };
const archivedClass = {
  classes: { ok: true as const, value: [{ ...infantil, classArchived: true }] },
};
const FINANCE_IS_WITH = "Mensalidade: é com o dono ou o financeiro.";

describe("o endereço da ficha", () => {
  it("leva só valores fechados, e volta igual", () => {
    const asked = { situation: "enrolled", classes: 2, guardian: true, plan: true } as const;
    expect(enrollmentQuery(asked)).toBe("cadastro=matricula&turmas=2&responsavel=1&plano=1");
    expect(
      readEnrollmentQuery(Object.fromEntries(new URLSearchParams(enrollmentQuery(asked)))),
    ).toEqual(asked);
    const kept = { ...asked, guardian: "kept", plan: "kept" } as const;
    expect(enrollmentQuery(kept)).toMatch(/&responsavel=mantido&plano=mantido$/);
    expect(
      readEnrollmentQuery(Object.fromEntries(new URLSearchParams(enrollmentQuery(kept)))),
    ).toEqual(kept);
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

describe("quais cartões aparecem", () => {
  const trial = { situation: "trial", classes: 0, guardian: false, plan: false } as const;
  const enrolled = { ...trial, situation: "enrolled" } as const;
  const born = {
    status: "experimental" as const,
    archived: false,
    createdAt: "2027-02-17T02:30:00Z",
  };
  const reader = { canEdit: true, today: TODAY, timeZone: "America/Sao_Paulo" };

  it("quem se matriculou: só o do cadastro, mesmo ainda Experimental", () => {
    expect(recordCards(born, enrolled, reader)).toEqual({
      receipt: enrolled,
      experimental: false,
      active: false,
    });
  });
  it("quem veio experimentar: o do cadastro e o que fazer se ele se matricular", () => {
    expect(recordCards(born, trial, reader)).toEqual({
      receipt: trial,
      experimental: true,
      active: false,
    });
    expect(recordCards({ ...born, status: "active" }, trial, reader).experimental).toBe(false);
  });
  it("o do cadastro sai só no dia, no fuso da academia, e só para quem cadastra", () => {
    const only = { receipt: null, experimental: true, active: false };
    expect(recordCards(born, enrolled, { ...reader, today: "2027-02-17" })).toEqual(only);
    expect(recordCards(born, enrolled, { ...reader, canEdit: false })).toEqual(only);
    expect(recordCards(born, null, reader)).toEqual(only);
  });
  it("o do Ativo: em qualquer dia, para todos os papéis, e nunca junto com o do cadastro", () => {
    const active = { ...born, status: "active" as const };
    const only = { receipt: null, experimental: false, active: true };
    expect(recordCards(active, null, reader)).toEqual(only);
    expect(recordCards(active, null, { ...reader, canEdit: false })).toEqual(only);
    expect(recordCards(active, enrolled, { ...reader, today: "2027-02-17" })).toEqual(only);
    for (const asked of [trial, enrolled])
      expect(recordCards(active, asked, reader).active).toBe(false);
    for (const status of ["on_leave", "inactive", "cancelled"] as const)
      expect(recordCards({ ...born, status }, null, reader).active).toBe(false);
  });
  it("arquivado: nenhum", () => {
    const none = { receipt: null, experimental: false, active: false };
    for (const asked of [null, trial, enrolled])
      for (const status of ["experimental", "active"] as const)
        expect(recordCards({ ...born, status, archived: true }, asked, reader)).toEqual(none);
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
      "2 turmas marcadas não entraram. Elas podem ter sido arquivadas ou retiradas.",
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
      "1 turma marcada não entrou. Ela pode ter sido arquivada ou retirada.",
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
    // Com quem não é responsável legal, falta ele, e o status vem depois.
    const other = child("owner", { guardians: [{ ...ana, isLegal: false }] });
    for (const guardian of [false, true, "kept"] as const) {
      const { missing } = enrollmentSummary(other, { ...nothing, guardian });
      expect(lines(missing)[0]).toBe("Responsável legal. Sem ele, o aluno continua Experimental.");
      expect(hrefs(missing)[0]).toBe("#responsaveis");
      expect(lines(missing)).not.toContain("Status: mude para Ativo.");
    }
    const grown = lines(enrollmentSummary(adult("owner"), nothing).missing);
    expect(grown[0]).toBe("Status: mude para Ativo.");
    expect(enrollmentSummary(other, nothing).entered).toEqual(["Responsável: Ana Lima, mãe"]);
  });

  it("o reenvio pediu outro responsável e outro plano: ficou o da ficha, e onde mudar", () => {
    const kept = { ...asked, guardian: "kept", plan: "kept" } as const;
    const { failed, complete: done } = enrollmentSummary(complete("owner"), kept);
    expect(lines(failed)).toEqual([
      "O responsável da ficha não mudou: confira em Responsáveis.",
      "O plano da ficha não mudou: confira em Mensalidades.",
    ]);
    expect(hrefs(failed)).toEqual(["#responsaveis", "#mensalidades"]);
    expect(failed.map((line) => line.fact)).toEqual([
      "O responsável da ficha não mudou.",
      "O plano da ficha não mudou.",
    ]);
    expect(done).toBe(false);
    // Tirados da ficha depois, o que vale é que não entraram.
    expect(lines(enrollmentSummary(child("owner"), { ...kept, classes: 0 }).failed)).toEqual([
      "O responsável não entrou: cadastre em Responsáveis. Sem ele, o aluno continua Experimental.",
      "O plano escolhido não entrou: ligue em Mensalidades.",
    ]);
    // O professor, com o endereço escrito à mão, não lê se há plano.
    const teacher = enrollmentSummary(complete("instructor"), kept);
    expect(JSON.stringify(teacher)).not.toMatch(/R\$|[Pp]lano/);
    const leaked = { ...complete("instructor"), plan: { ok: true as const, value: WITH_PLAN } };
    expect(lines(enrollmentSummary(leaked, kept).failed)).toEqual([
      "O responsável da ficha não mudou: confira em Responsáveis.",
    ]);
  });

  it("o plano anulado e a turma tirada no mesmo dia entraram: vão em Falta, e não em Não entrou", () => {
    const voided = money(null, [link({ voidedAt: "2027-02-16T12:00:00Z" })]);
    const undone = {
      ...complete("owner"),
      classes: { ok: true as const, value: [] },
      joined: { ok: true as const, value: 1 },
      plan: { ok: true as const, value: voided },
    };
    const summary = enrollmentSummary(undone, asked);
    expect(summary.failed).toEqual([]);
    expect(lines(summary.missing)).toEqual([
      "Turma. Sem ela, ele não aparece na chamada.",
      "Plano. Sem ele, a mensalidade não sai.",
    ]);
    // Duas pedidas, uma entrou e foi tirada: só a outra não entrou.
    const { failed, missing } = enrollmentSummary(undone, { ...asked, classes: 2 });
    expect(lines(failed)).toEqual([
      "1 turma marcada não entrou. Ela pode ter sido arquivada ou retirada.",
    ]);
    expect(lines(missing)).toEqual(["Plano. Sem ele, a mensalidade não sai."]);
    // Sem conseguir ler as que ele deixou, a tela não diz que não entrou.
    const unread = enrollmentSummary({ ...undone, joined: { ok: false } }, asked);
    expect(unread.failed).toEqual([]);
    expect(lines(unread.missing)).toEqual(["Plano. Sem ele, a mensalidade não sai."]);
    expect(lines(unread.notes)).toEqual([
      "Não deu para conferir as turmas agora. Recarregue a página.",
    ]);
  });

  it("veio experimentar e virou Ativo no mesmo dia: o cartão diz o que falta", () => {
    const trial = { situation: "trial", classes: 0, guardian: false, plan: false } as const;
    const active = adult("owner", { status: "active" });
    expect(lines(enrollmentSummary(active, trial).missing)).toEqual([
      "Turma. Sem ela, ele não aparece na chamada.",
      "Plano. Sem ele, a mensalidade não sai.",
    ]);
    expect(enrollmentSummary(adult("owner"), trial).missing).toEqual([]);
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
  const GUARDIAN = ["Vincule o responsável legal", "#responsaveis"];
  const ACTIVE = ["Mude o status para Ativo", "#status"];
  const CLASS = ["Matricule em uma turma", "#turmas"];
  const PLAN = ["Ligue um plano", "#mensalidades"];

  it("dono: os quatro passos, e só os que faltam", () => {
    expect(steps(child("owner"))).toEqual([GUARDIAN, ACTIVE, CLASS, PLAN]);
    expect(steps(child("owner", { guardians: [ana] }))).toEqual([ACTIVE, CLASS, PLAN]);
    expect(steps(adult("owner", inClass))).toEqual([ACTIVE, PLAN]);
    // A turma arquivada não tem chamada.
    expect(steps(adult("owner", archivedClass))).toEqual([ACTIVE, CLASS, PLAN]);
    const planned = { ...inClass, plan: { ok: true as const, value: WITH_PLAN } };
    expect(steps(child("owner", planned))).toEqual([GUARDIAN, ACTIVE]);
    expect(steps(child("owner", { guardians: [{ ...ana, isLegal: false }], ...planned }))).toEqual([
      GUARDIAN,
      ACTIVE,
    ]);
  });

  it("a turma que não carregou não vira passo", () => {
    for (const role of ["owner", "admin", "instructor"] as const) {
      const summary = experimentalSummary(adult(role, { classes: { ok: false } }));
      expect(JSON.stringify(summary)).not.toContain("Matricule");
      expect(lines(summary.notes)).toContain(
        "Não deu para conferir as turmas agora. Recarregue a página.",
      );
    }
  });

  it("administrador: todos menos o plano, e com quem é a mensalidade quando falta", () => {
    expect(steps(child("admin"))).toEqual([GUARDIAN, ACTIVE, CLASS]);
    expect(lines(experimentalSummary(child("admin")).notes)).toEqual([FINANCE_IS_WITH]);
    const planned = child("admin", { plan: { ok: true, value: WITH_PLAN } });
    expect(experimentalSummary(planned).notes).toEqual([]);
  });

  it("professor: muda o status ou avisa quem vincula; da mensalidade, sempre a mesma linha", () => {
    const young = experimentalSummary(child("instructor"));
    expect(young.steps).toEqual([]);
    expect(plain(young.ask)).toBe(
      "Avise o dono ou um administrador, que vincula o responsável legal. A turma você escolhe em Turmas.",
    );
    expect(plain(experimentalSummary(child("instructor", inClass)).ask)).toBe(
      "Avise o dono ou um administrador, que vincula o responsável legal.",
    );
    expect(steps(child("instructor", { guardians: [ana] }))).toEqual([ACTIVE, CLASS]);
    const grown = experimentalSummary(adult("instructor"));
    expect(grown).toMatchObject({ fact: "Está como Experimental.", ask: null });
    expect(lines(grown.notes)).toEqual([FINANCE_IS_WITH]);
  });

  it("financeiro: a quem avisar e, sem plano, onde ele liga", () => {
    const summary = experimentalSummary(child("financial"));
    expect(summary.steps).toEqual([]);
    expect(plain(summary.ask)).toBe(
      "Avise o dono ou um administrador, que muda o status. O plano você liga em Mensalidades.",
    );
    const planned = child("financial", { plan: { ok: true, value: WITH_PLAN } });
    expect(plain(experimentalSummary(planned).ask)).toBe(
      "Avise o dono ou um administrador, que muda o status.",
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
    expect(summary.steps.some((s) => s.label === "Ligue um plano")).toBe(asksPlan);
  });

  it.each(["owner", "admin", "financial"] as const)(
    "%s: o plano que não carregou não vira falta",
    (role) => {
      const summary = experimentalSummary(adult(role, { plan: { ok: false } }));
      expect(summary.fact).toBe("Está como Experimental.");
      expect(lines(summary.notes)).toEqual([
        "Não deu para conferir o plano agora. Recarregue a página.",
      ]);
      expect(JSON.stringify(summary)).not.toMatch(/Ligue um plano|você liga/);
    },
  );
});

describe("Ativo a quem falta turma ou plano", () => {
  const CLASS = "Turma. Sem ela, ele não aparece na chamada.";
  const PLAN = "Plano. Sem ele, a mensalidade não sai.";
  const active = (role: AcademyRole, changes: Partial<SummaryStudent> = {}) =>
    adult(role, { status: "active", ...changes });
  const planned = { plan: { ok: true as const, value: WITH_PLAN } };
  const said = (student: SummaryStudent) => {
    const summary = activeSummary(student);
    return summary && lines(summary.missing);
  };

  it("dono: só o que falta, com o lugar de resolver, e some quando nada falta", () => {
    expect(said(active("owner"))).toEqual([CLASS, PLAN]);
    expect(hrefs(activeSummary(active("owner"))!.missing)).toEqual(["#turmas", "#mensalidades"]);
    expect(said(active("owner", planned))).toEqual([CLASS]);
    expect(said(active("owner", inClass))).toEqual([PLAN]);
    expect(said(active("owner", { ...archivedClass, ...planned }))).toEqual([CLASS]);
    expect(activeSummary(active("owner", { ...inClass, ...planned }))).toBeNull();
    // Bolsa conta como plano.
    const free = money(link({ discountKind: "scholarship", expectedAmountCents: 0 }));
    expect(
      activeSummary(active("owner", { ...inClass, plan: { ok: true, value: free } })),
    ).toBeNull();
  });

  it("administrador lê com quem é o plano; financeiro, a quem avisar da turma", () => {
    expect(said(active("admin"))).toEqual([CLASS, `${PLAN} É com o dono ou o financeiro.`]);
    expect(hrefs(activeSummary(active("admin"))!.missing)).toEqual(["#turmas"]);
    expect(said(active("financial"))).toEqual([
      `${CLASS} Avise o dono, um administrador ou o professor.`,
      PLAN,
    ]);
    expect(hrefs(activeSummary(active("financial"))!.missing)).toEqual(["#mensalidades"]);
  });

  it("professor: só a turma, e a mesma resposta com e sem plano, mesmo que ele chegasse aqui", () => {
    const leaks = [NO_PLAN, WITH_PLAN, null].map((value) => ({ ok: true as const, value }));
    for (const plan of [...leaks, { ok: false as const }]) {
      expect(activeSummary(active("instructor", { plan }))).toEqual({
        missing: [expect.objectContaining({ fact: "Está sem turma." })],
        notes: [],
      });
      expect(activeSummary(active("instructor", { ...inClass, plan }))).toBeNull();
    }
  });

  it("o que não carregou nunca vira falta", () => {
    const down = { ok: false as const };
    expect(activeSummary(active("owner", { classes: down, plan: down }))).toBeNull();
    const classes = activeSummary(active("owner", { classes: down }))!;
    expect(lines(classes.missing)).toEqual([PLAN]);
    expect(lines(classes.notes)).toEqual([
      "Não deu para conferir as turmas agora. Recarregue a página.",
    ]);
    const plan = activeSummary(active("owner", { plan: down }))!;
    expect(lines(plan.missing)).toEqual([CLASS]);
    expect(lines(plan.notes)).toEqual([
      "Não deu para conferir o plano agora. Recarregue a página.",
    ]);
  });
});

describe("na tela", () => {
  const receipt = (student: SummaryStudent) =>
    renderToStaticMarkup(
      createElement(EnrollmentReceipt, {
        summary: enrollmentSummary(student, {
          situation: "enrolled",
          classes: 1,
          guardian: false,
          plan: false,
        }),
      }),
    );
  const planned = { plan: { ok: true as const, value: WITH_PLAN } };

  it("o verde é de quem entrou inteiro: com algo que não entrou, o tom é de aviso", () => {
    const lost = receipt(adult("owner", { status: "active", ...planned }));
    expect(lost).toContain("Não entrou");
    expect(lost).toContain("bg-warning-soft");
    expect(lost).not.toContain("bg-success-soft");
    const whole = receipt(adult("owner", { status: "active", ...planned, ...inClass }));
    expect(whole).toContain("bg-success-soft");
    expect(whole).not.toContain("bg-warning-soft");
  });

  it("cadastrar outro aluno, dali mesmo", () => {
    expect(receipt(adult("owner"))).toMatch(
      /<a(?=[^>]*href="\/app\/academia\/students\/new")[^>]*>.*Cadastrar outro aluno<\/a>/,
    );
  });

  it("os passos do Experimental são uma lista, com título", () => {
    const html = renderToStaticMarkup(
      createElement(ExperimentalNotice, { summary: experimentalSummary(adult("owner")) }),
    );
    expect(html).toMatch(
      /<p>Já se matriculou\? Falta:<\/p><ul class="list-disc[^"]*"><li><a[^>]*>Mude o status para Ativo<\/a><\/li><li><a[^>]*>Matricule em uma turma</,
    );
  });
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
  it("os três cartões, sem link nem passo", () => {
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

    const active = suspended(
      createElement(ActiveNotice, {
        summary: activeSummary(adult("owner", { status: "active" }))!,
      }),
    );
    expect(active).not.toContain("<a");
    expect(active.replace(/<[^>]+>/g, "")).toBe("Está como Ativo.Está sem turma.Está sem plano.");
  });
});

describe("o professor cadastra uma criança sem responsável", () => {
  const TRIAL = { situation: "trial", guardian: false, classes: 0, plan: false } as const;
  const REMIND =
    "Responsável. Passe ao mestre o nome e o telefone dele, para a academia ter a quem ligar.";
  const missing = (student: SummaryStudent) => lines(enrollmentSummary(student, TRIAL).missing);

  it("a tela lembra de passar ao mestre o nome e o telefone", () => {
    expect(missing(child("instructor"))).toEqual([REMIND]);
  });

  it("adulto, criança que já tem responsável, e quem mesmo cadastra o responsável: nada", () => {
    expect(missing(adult("instructor"))).toEqual([]);
    expect(missing(child("instructor", { guardians: [ana] }))).toEqual([]);
    for (const role of ["owner", "admin"] as const) expect(missing(child(role))).toEqual([]);
  });
});
