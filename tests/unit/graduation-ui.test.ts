import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BeltSystem } from "@/lib/data/graduation";
import type { PortalGraduation } from "@/lib/data/portal";
import { stepsOnDate } from "@/lib/graduation/approval";
import type { EligibilityRow } from "@/lib/graduation/domain";
import { type BeltColor, OFFICIAL_BELT_RULES } from "@/lib/graduation/official-rules";
import { levelsToRows } from "@/lib/graduation/rules-form";
import { BELT_LABELS } from "@/lib/students/domain";

// As telas da graduação renderizadas, sem navegador (revisão antes do piloto): o que a pessoa lê ao
// aprovar, confirmar, anular, emitir o certificado e cuidar da ficha de professor.

// Aqui não há quem toque nos botões: `opened` começa com o segundo passo aberto, `typed` com o que a
// pessoa teria escolhido no formulário, e `answer` com a resposta que o servidor já deu.
const screen = vi.hoisted(() => ({
  opened: false,
  confirming: undefined as unknown,
  typed: {} as Record<string, unknown>,
  answer: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) => {
      if (screen.opened && initial === false) return react.useState(true);
      if (screen.opened && initial === null) return react.useState(screen.confirming ?? 0);
      return react.useState(initial);
    },
    useActionState: (run: never, initial: unknown) =>
      react.useActionState(run, (screen.answer ?? initial) as never),
  };
});
vi.mock("react-hook-form", async (importOriginal) => {
  const real = await importOriginal<typeof import("react-hook-form")>();
  const useForm = (options: { defaultValues?: object }) =>
    real.useForm({ ...options, defaultValues: { ...options.defaultValues, ...screen.typed } });
  return { ...real, useForm };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
const action = vi.hoisted(() => async () => ({ status: "idle" as const }));
vi.mock("@/features/graduation/actions", () => ({
  voidGraduationAction: action,
  saveBeltSystemAction: action,
}));
vi.mock("@/features/certificates/actions", () => ({ issueCertificateAction: action }));
vi.mock("@/features/academy/actions", () => ({ saveInstructorAction: action }));

const { initialActionState } = await import("@/lib/forms");
const { GraduationTimeline } = await import("@/components/portal/graduation-timeline");
const { IssueCertificate } = await import("@/components/certificates/issue-certificate");
const { VoidGraduation } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/void-graduation");
const { ApproveForm } =
  await import("../../src/app/app/[academySlug]/graduation/[studentId]/approve/approve-form");
const { ConfirmBeltForm } =
  await import("../../src/app/app/[academySlug]/graduation/[studentId]/confirm/confirm-form");
const { BeltSystemReadOnly } =
  await import("../../src/app/app/[academySlug]/graduation/rules/rules-read-only");
const { BeltSystemForm } =
  await import("../../src/app/app/[academySlug]/graduation/rules/belt-system-form");
const { CreateInstructorForm, EditInstructorForm } =
  await import("../../src/app/app/[academySlug]/instructors/instructor-forms");

/** O texto que a pessoa lê, sem as marcas e sem as opções dos seletores. */
const text = (html: string) =>
  html
    .replace(/<option.*?<\/option>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1");
/** As opções de um seletor, pelo id: o texto de cada uma, com "*" na escolhida. */
function options(html: string, id: string): string[] {
  const select = new RegExp(`<select[^>]*id="${id}".*?</select>`).exec(html);
  if (!select) throw new Error(`seletor ${id} não encontrado`);
  return [...select[0].matchAll(/<option([^>]*)>(.*?)<\/option>/g)].map(
    ([, attributes = "", label = ""]) => (attributes.includes("selected") ? `*${label}` : label),
  );
}

beforeEach(() => {
  screen.opened = false;
  screen.confirming = undefined;
  screen.typed = {};
  screen.answer = undefined;
});

describe("portal: quem confirmou a faixa de entrada não deu essa faixa", () => {
  const entry = (over: Partial<PortalGraduation> = {}): PortalGraduation => ({
    id: "g1",
    graduatedOn: "2026-06-01",
    kind: "promotion",
    track: "adults",
    belt: "blue",
    degree: 0,
    approverName: "Mestre Fictício",
    approverBelt: "black",
    approverDegree: 2,
    ...over,
  });
  const timeline = (...entries: PortalGraduation[]) =>
    text(renderToStaticMarkup(createElement(GraduationTimeline, { entries, forGuardian: false })));

  it("ponto de partida: a faixa que o aluno já tinha, confirmada", () => {
    const read = timeline(entry({ kind: "starting_point" }));
    expect(read).toContain("Faixa que o aluno já tinha, confirmada por Mestre Fictício");
    expect(read).not.toContain("Aprovado por");
  });

  it("graduação dada aqui: quem aprovou, com a faixa do dia", () => {
    const read = timeline(
      entry({ id: "g2", graduatedOn: "2026-12-01", belt: "purple" }),
      entry({ kind: "starting_point", approverName: "Outra Mestra Fictícia" }),
    );
    expect(read).toContain("Aprovado por Mestre Fictício, faixa preta, 2º grau");
    expect(read).toContain("confirmada por Outra Mestra Fictícia");
    expect(read.match(/Aprovado por/g)).toHaveLength(1);
  });

  it("sem o nome guardado, não inventa quem foi", () => {
    const read = timeline(entry({ kind: "starting_point", approverName: null }));
    expect(read).not.toMatch(/confirmada por|Aprovado por/);
  });
});

describe("anular: o que acontece com a faixa e com o certificado", () => {
  const step = (over: Partial<Parameters<typeof VoidGraduation>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(VoidGraduation, {
        slug: "academia-demo",
        studentId: "s1",
        graduationId: "g1",
        label: "10/12/2026, Azul",
        ...over,
      }),
    );

  it("o botão diz o que será anulado", () => {
    expect(step()).toContain('aria-label="Anular graduação: 10/12/2026, Azul"');
    const start = step({ startingPoint: true });
    expect(start).toContain('aria-label="Anular confirmação: 10/12/2026, Azul"');
    expect(text(start)).toContain("Anular confirmação");
  });

  it("graduação: volta à faixa anterior; com certificado valendo, avisa que ele cai junto", () => {
    screen.opened = true;
    const read = text(step());
    expect(read).toContain("A faixa volta à anterior.");
    expect(read).toContain("A linha fica no histórico, riscada, com o motivo.");
    expect(read).not.toContain("certificado");
    expect(text(step({ hasCertificate: true }))).toContain(
      "O certificado desta graduação é cancelado junto.",
    );
  });

  it("ponto de partida: não há faixa anterior, e a nova confirmação pede justificativa", () => {
    screen.opened = true;
    const read = text(step({ startingPoint: true }));
    expect(read).toContain(
      "O aluno volta para Faixa a confirmar. A nova confirmação vai pedir justificativa.",
    );
    expect(read).not.toContain("volta à anterior");
  });
});

// ---------------------------------------------------------------- aprovar e confirmar

const SYSTEMS: BeltSystem[] = (["adults", "kids"] as const).map((track) => ({
  id: track,
  track,
  templateVersion: "ibjjf-3.3-2026-06",
  reviewedAt: null,
  levels: OFFICIAL_BELT_RULES.filter((r) => r.track === track).map((r) => ({
    id: `${track}-${r.belt}`,
    belt: r.belt,
    position: r.position,
    active: true,
    maxDegrees: r.officialMaxDegrees ?? 3,
    minMonthsInBelt: null,
    degreeMinMonths: null,
    beltMinClasses: null,
    degreeMinClasses: null,
    requireAllDegrees: false,
  })),
}));

/** Azul há 10 meses: para a roxa faltam 14 dos 24 (art. 3.1.3 II). */
const TO_PURPLE: EligibilityRow = {
  studentId: "s1",
  fullName: "Aluno Fictício",
  status: "active",
  birthDate: "1996-05-10",
  declaredBelt: null,
  declaredDegree: null,
  track: "adults",
  belt: "blue",
  degree: 0,
  beltSince: "2026-02-22",
  lastGraduatedOn: "2026-02-22",
  stepKind: "belt",
  targetLevelId: "adults-purple",
  targetBelt: "purple",
  targetDegree: 0,
  situation: "not_yet",
  withinOfficial: false,
  withinAcademy: true,
  criteria: [],
  reductions: [],
  warnings: [],
  yearAge: 30,
};
const BLUE = { track: "adults", belt: "blue", degree: 0 } as const;

function approve(
  minDate = "2026-02-22",
  over: Partial<Parameters<typeof ApproveForm>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(ApproveForm, {
      action: async (state) => state,
      checkDate: async () => ({ ok: false as const }),
      studentName: "Aluno Fictício",
      birthDate: "1996-05-10",
      current: BLUE,
      initial: stepsOnDate([TO_PURPLE], SYSTEMS, BLUE),
      today: "2026-12-22",
      minDate,
      approver: { name: "Mestre Fictício", belt: "black", degree: 3 },
      signerHelp: "Se estiver errado, corrija antes a sua ficha em Professores.",
      cancelHref: "/app/academia-demo/students/s1",
      rulesHref: null,
      ...over,
    }),
  );
}
/** O botão de enviar está desligado? */
const submitDisabled = (html: string) => {
  const button = /<button[^>]*type="submit"[^>]*>/.exec(html);
  if (!button) throw new Error("botão de enviar não encontrado");
  return / disabled=""/.test(button[0]);
};

describe("aprovar: quem assina, a data escolhida e a exceção oficial marcada", () => {
  it("o nome de quem assina aparece antes de aprovar, e diz onde corrigir", () => {
    const signer =
      "Quem assina: Mestre Fictício. O nome vai para o histórico e para o certificado. Se estiver errado, corrija antes a sua ficha em Professores.";
    expect(text(approve())).toContain(signer);
    screen.opened = true;
    screen.confirming = initialActionState;
    expect(text(approve())).toContain(signer);
  });

  it("data de outro ano: a idade é a do ano dela, e o botão espera a resposta da data", () => {
    expect(text(approve())).not.toContain("Idade no ano de");
    expect(submitDisabled(approve())).toBe(false);
    screen.typed = { graduatedOn: "2025-12-20" };
    const waiting = approve("2025-01-10");
    expect(submitDisabled(waiting)).toBe(true);
    const read = text(waiting);
    expect(read).toContain("Idade no ano de 2025: 29 anos.");
    expect(read).toContain("Conferindo a situação nessa data…");
    // Antes da última graduação não há o que conferir: o aviso é o da data inválida, ao enviar.
    expect(text(approve())).not.toMatch(/Idade no ano de|Conferindo a situação/);
    expect(submitDisabled(approve())).toBe(false);
  });

  it("sem exceção marcada: o selo da IBJJF e a justificativa obrigatória", () => {
    const read = text(approve());
    expect(read).toContain("Este passo sai com o selo:");
    expect(read).toContain("Fora da regra da IBJJF");
    expect(read).toContain("Justificativa (obrigatória)");
  });

  it("marcada: sem selo, com a justificativa opcional, e o registro confere ao enviar", () => {
    screen.typed = { exceptions: ["world_champion"] };
    const read = text(approve());
    expect(read).not.toMatch(/Este passo sai com|Justificativa \(obrigatória\)/);
    expect(read).toContain("Os critérios acima não contam a exceção marcada");
    expect(read).toContain("Se não cobrir, a justificativa passa a ser obrigatória.");

    screen.opened = true;
    screen.confirming = initialActionState;
    const confirmation = text(approve());
    expect(confirmation).toContain("Exceção declarada:");
    expect(confirmation).toContain("O registro confere se ela cobre o que falta.");
    expect(confirmation).not.toContain("Sai com o selo");
  });

  it("o banco recusou a exceção: o selo e a obrigação voltam, só para o mesmo pedido", () => {
    screen.typed = { exceptions: ["prior_kids_grey_yellow_orange"] };
    screen.answer = {
      status: "error",
      fieldErrors: { justification: ["Escreva a justificativa."] },
    };
    screen.opened = true;
    // O pedido que foi enviado (sentRequest).
    screen.confirming = JSON.stringify([
      "adults-purple",
      0,
      "2026-12-22",
      ["prior_kids_grey_yellow_orange"],
    ]);
    const refused = text(approve());
    expect(refused).toContain("Este passo sai com o selo:");
    expect(refused).toContain("Justificativa (obrigatória)");
    // Trocou a exceção: é outro pedido, e a recusa não vale para ele.
    screen.typed = { exceptions: ["world_champion"] };
    const other = text(approve());
    expect(other).not.toMatch(/Este passo sai com|Justificativa \(obrigatória\)/);
    expect(other).toContain("A justificativa só fica no histórico se o registro sair com selo.");
  });

  it("justificativa escrita num passo sem selo: a confirmação avisa que ela não fica", () => {
    screen.opened = true;
    screen.confirming = initialActionState;
    const notKept = "Para guardar um comentário, use Observação.";
    const typed = { justification: "Campeão mundial em 2026, conferido no site." };
    screen.typed = { ...typed, exceptions: ["world_champion"] };
    // Na dica do campo e na confirmação.
    expect(text(approve()).split(notKept)).toHaveLength(3);
    // Com selo, ela fica no histórico: nenhum aviso.
    screen.typed = typed;
    expect(text(approve())).not.toContain(notKept);
  });

  it("na roxa, a caixa e a confirmação falam só da laranja", () => {
    const purple = { track: "adults", belt: "purple", degree: 0 } as const;
    const row: EligibilityRow = {
      ...TO_PURPLE,
      belt: "purple",
      targetLevelId: "adults-brown",
      targetBelt: "brown",
    };
    screen.typed = { exceptions: ["prior_kids_grey_yellow_orange"] };
    screen.opened = true;
    screen.confirming = initialActionState;
    const read = text(
      approve(undefined, { current: purple, initial: stepsOnDate([row], SYSTEMS, purple) }),
    );
    expect(read.match(/Foi faixa laranja no infantil \(antes do app\)/g)).toHaveLength(2);
    expect(read).not.toContain("cinza, amarela ou laranja");
  });

  it("marcada num pulo de faixa: a ordem não tem exceção, e o selo da IBJJF fica", () => {
    screen.typed = { exceptions: ["world_champion"], destination: "o:adults-brown", degree: "0" };
    const read = text(approve());
    expect(read).toContain(
      "Pular faixa no adulto sai com os selos Fora da regra da IBJJF e Fora do critério da academia.",
    );
    expect(read).toContain("Justificativa (obrigatória)");
  });
});

describe("confirmar a faixa: quem confirma e o grau declarado depois da preta", () => {
  const confirm = (declaredBelt: BeltColor, declaredDegree: number | null) =>
    renderToStaticMarkup(
      createElement(ConfirmBeltForm, {
        action: async (state) => state,
        studentName: "Aluno Fictício",
        birthDate: "1960-05-10",
        declaredBelt,
        declaredDegree,
        hasHistory: false,
        sheetDates: { beltSince: "", degreeSince: "" },
        listPage: null,
        levels: {
          kids: SYSTEMS[1]!.levels,
          adults: SYSTEMS[0]!.levels,
        },
        today: "2026-12-22",
        approver: { name: "Mestre Fictício", belt: "black", degree: 3 },
        signerHelp:
          "Se estiver errado, peça antes ao dono para corrigir a sua ficha em Professores.",
        cancelHref: "/app/academia-demo/students/s1",
      }),
    );

  it("o nome de quem confirma aparece antes, e diz onde corrigir", () => {
    expect(text(confirm("blue", 2))).toContain(
      "Quem confirma: Mestre Fictício. O nome vai para o histórico. Se estiver errado, peça antes ao dono para corrigir a sua ficha em Professores.",
    );
  });

  it("vermelha e preta com 7º grau declarado: é a própria faixa, sem aviso de limite", () => {
    for (const [belt, degree] of [
      ["red_black", 7],
      ["red_white", 8],
      ["red", 9],
      ["red", 10],
    ] as const) {
      const label = BELT_LABELS[belt];
      screen.opened = false;
      screen.typed = {};
      expect(text(confirm(belt, degree)), label).not.toContain("passa do limite desta faixa");
      // O grau já vem escolhido: com a data, dá para confirmar.
      screen.opened = true;
      screen.confirming = initialActionState;
      screen.typed = { beltSince: "2020-01-01" };
      expect(text(confirm(belt, degree)), label).toContain(
        `Aluno Fictício: faixa atual ${label} desde 01/01/2020.`,
      );
    }
  });

  it("grau que a faixa não representa continua com o aviso", () => {
    const html = confirm("red_black", 3);
    expect(text(html)).toContain("O grau declarado (3º) passa do limite desta faixa.");
    expect(text(confirm("blue", 6))).toContain(
      "O grau declarado (6º) passa do limite desta faixa.",
    );
  });
});

// ---------------------------------------------------------------- critérios

describe("critérios: três sistemas infantis, faixas depois da preta e faixa fora de uso", () => {
  const off = (track: "adults" | "kids", belt: BeltColor) =>
    SYSTEMS.find((s) => s.track === track)!.levels.map((l) =>
      l.belt === belt ? { ...l, active: false } : l,
    );
  const read = (track: "adults" | "kids", levels: BeltSystem["levels"]) =>
    text(renderToStaticMarkup(createElement(BeltSystemReadOnly, { track, levels })));

  it("adulto: as vermelhas dizem o grau da preta que são, e nenhuma diz 'Sem graus'", () => {
    const adults = read("adults", SYSTEMS[0]!.levels);
    for (const degrees of ["ao 7º grau", "ao 8º grau", "ao 9º e ao 10º graus"])
      expect(adults).toContain(`Equivale ${degrees} da preta.`);
    expect(adults).not.toContain("Sem graus.");
  });

  it("infantil: o sistema mensal existe, e o app não o preenche", () => {
    const kids = read("kids", SYSTEMS[1]!.levels);
    expect(kids).toContain(
      "Mensal: 11 graus, 1 mês entre graus, 12 meses na faixa. Não disponível no BeltFlow.",
    );
  });

  it("faixa fora de uso: no adulto, a leitura e o formulário avisam do selo da IBJJF", () => {
    const seal = "o aluno pula esta faixa, e a graduação sai com o selo Fora da regra da IBJJF";
    expect(read("adults", off("adults", "purple"))).toContain(`Fora de uso: ${seal}`);
    expect(read("kids", off("kids", "grey"))).toContain(
      "Fora de uso: o aluno pula esta faixa na próxima graduação",
    );
    const form = text(
      renderToStaticMarkup(
        createElement(BeltSystemForm, {
          slug: "academia-demo",
          systemId: "adults",
          track: "adults",
          defaults: { levels: levelsToRows(SYSTEMS[0]!.levels) },
        }),
      ),
    );
    expect(form).toContain(`Fora de uso, ${seal}.`);
  });
});

// ---------------------------------------------------------------- certificado e professor

describe("o nome que sai no certificado", () => {
  it("emitir: diz que o nome de quem aprovou acompanha a ficha, e quem corrige", () => {
    screen.opened = true;
    const read = text(
      renderToStaticMarkup(
        createElement(IssueCertificate, {
          slug: "academia-demo",
          graduationId: "g1",
          issuable: true,
          label: "Aluno Fictício, faixa azul em 10/12/2026",
        }),
      ),
    );
    expect(read).toContain(
      "Só o nome de quem aprovou acompanha a ficha dele em Professores: se estiver errado, o dono corrige lá, e os certificados já emitidos passam a sair certos.",
    );
  });

  const values = {
    fullName: "Mestre Fictício",
    belt: "black",
    degree: "3",
    membershipId: "",
    active: true,
  } as const;
  const edit = (over: Partial<Parameters<typeof EditInstructorForm>[0]["values"]> = {}) =>
    renderToStaticMarkup(
      createElement(EditInstructorForm, {
        slug: "academia-demo",
        instructorId: "i1",
        updatedAt: "2026-12-10T12:00:00.123456+00:00",
        values: { ...values, ...over },
        members: [],
        staleLink: false,
      }),
    );
  const create = () =>
    renderToStaticMarkup(
      createElement(CreateInstructorForm, { slug: "academia-demo", members: [] }),
    );

  it("a ficha de professor avisa que o nome sai impresso", () => {
    for (const html of [edit(), create()])
      expect(text(html)).toContain(
        "Sai impresso na assinatura dos certificados, inclusive dos já emitidos.",
      );
  });

  it("a edição manda quando a ficha foi lida, no texto do banco; o cadastro, não", () => {
    expect(edit()).toContain(
      '<input type="hidden" name="updatedAt" value="2026-12-10T12:00:00.123456+00:00"/>',
    );
    expect(create()).not.toContain("updatedAt");
  });

  it("depois de um erro, a data da leitura continua a dos campos enviados", () => {
    // A ficha mudou, a tela foi recusada, e salvar outra ficha trouxe a data nova para esta.
    const readBefore = "2026-12-10T11:00:00+00:00";
    screen.answer = {
      status: "error",
      message: "",
      values: { ...values, active: "on", fullName: "Mestre Antigo", updatedAt: readBefore },
    };
    const html = edit();
    expect(html).toContain('value="Mestre Antigo"');
    expect(html).toContain(`<input type="hidden" name="updatedAt" value="${readBefore}"/>`);
  });

  it("depois da preta, só os graus que a faixa representa; um grau antigo continua escolhido", () => {
    const degrees = (html: string) => options(html, "instructor-i1-degree");
    expect(degrees(edit({ belt: "red_black", degree: "7" }))).toEqual(["Sem grau", "*7º grau"]);
    expect(degrees(edit({ belt: "red", degree: "" }))).toEqual([
      "*Sem grau",
      "9º grau",
      "10º grau",
    ]);
    // Salvo antes desta mudança: some da lista ao trocar a faixa, e não ao abrir a ficha.
    expect(degrees(edit({ belt: "red_black", degree: "3" }))).toEqual([
      "Sem grau",
      "*3º grau",
      "7º grau",
    ]);
    expect(degrees(edit({ degree: "3" }))).toHaveLength(7);
  });
});
