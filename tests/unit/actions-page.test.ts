import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertItem } from "@/lib/actions/domain";
import type { AcademyRole } from "@/lib/permissions/roles";

// Revisão antes do piloto: o professor convidado pela Equipe entra sem a ficha de professor ligada ao
// acesso, e o banco, sem saber quais são as turmas dele, não manda nenhuma ausência. A tela Ações
// dizia "Tudo em dia por aqui"; agora diz o que falta e a quem pedir.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia Sintética",
  slug: "academia-a",
};
const MEMBERSHIP = "99999999-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  role: "instructor" as string,
  permissions: [] as string[],
  linked: false,
  alerts: [] as unknown[],
  missed: new Map<string, unknown[]>(),
  /** De quem a página perguntou a ficha: [academia, vínculo]. */
  asked: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: MEMBERSHIP, role: mocks.role, permissions: mocks.permissions },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/alert-missed-rolls", () => ({
  missedRollsOfAlerts: async () => mocks.missed,
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => null,
  refreshGraduationAlerts: async () => null,
  listAlerts: async () => mocks.alerts,
  alertCounts: async () => {
    const open = mocks.alerts as { kind: string; status: string }[];
    const of = (ready: boolean) =>
      open.filter((a) => a.status === "open" && (a.kind === "graduation_ready") === ready).length;
    return { byKind: { graduation_ready: of(true) }, total: open.length, pressing: of(false) };
  },
  getMessageTemplates: async () => ({}),
  hasInstructorProfile: async (...args: unknown[]) => {
    mocks.asked.push(args);
    return mocks.linked;
  },
}));
// "Ainda não vieram" (Sprint 15) tem o próprio teste: never-came.test.ts.
vi.mock("@/lib/data/never-came", () => ({ NEVER_CAME_DAYS: 7, listNeverCame: async () => [] }));
vi.mock("@/features/actions/actions", () => {
  const action = async () => ({ status: "idle" });
  return { actOnAlertAction: action, dismissAlertAction: action, snoozeAlertAction: action };
});

vi.mock("@/features/days/actions", () => ({
  setPlannedAbsenceAction: async () => ({ status: "idle" }),
}));

const { default: ActionsPage } = await import("@/app/app/[academySlug]/actions/page");

/** Certificado pendente: o professor vê este tipo com ou sem a ficha ligada. */
const certificate = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  kind: "certificate_pending",
  status: "open",
  subjectType: "graduation",
  subjectId: "bbbbbbbb-0000-4000-8000-000000000001",
  studentId: "22222222-0000-4000-8000-000000000001",
  subjectName: "Ana (fictícia)",
  openedAt: "2026-12-15T12:00:00Z",
  snoozedUntil: null,
  details: { days: 9, graduatedOn: "2026-12-06" },
  contact: null,
  lastAction: null,
} as unknown as AlertItem;

const open = async (search: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await ActionsPage({
      params: Promise.resolve({ academySlug: ACADEMY.slug }),
      searchParams: Promise.resolve(search),
    }),
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();

const MISSING =
  "Seu cadastro de professor ainda não está ligado ao seu acesso, então as ausências dos seus alunos não aparecem aqui. Peça ao dono ou a um administrador para ligar em Professores.";
const ALL_CLEAR = /tudo em dia|nada pedindo ação/i;

beforeEach(() => {
  mocks.role = "instructor";
  mocks.permissions = [];
  mocks.linked = false;
  mocks.alerts = [];
  mocks.missed = new Map();
  mocks.asked = [];
});

describe("professor sem a ficha ligada ao acesso", () => {
  it("lista vazia: diz o que falta e a quem pedir, e nunca que está tudo em dia", async () => {
    const seen = await open();
    expect(seen).toContain(MISSING);
    expect(seen).toContain("Falta ligar o seu cadastro de professor");
    expect(seen).not.toMatch(ALL_CLEAR);
    expect(seen).not.toContain("Você vê as ausências");
  });

  it("com aviso de outro tipo: conta o que há e continua dizendo o que falta", async () => {
    mocks.alerts = [certificate];
    const seen = await open();
    expect(seen).toContain("1 aviso pede ação.");
    expect(seen).toContain("Ana (fictícia)");
    expect(seen).toContain(MISSING);
  });

  it("filtrando as ausências, o que falta também está na tela", async () => {
    const seen = await open({ kind: "absence_short" });
    expect(seen).toContain("Nada em “Sem treinar”.");
    expect(seen).toContain(MISSING);
    expect(seen).not.toMatch(ALL_CLEAR);
  });

  it("a ficha procurada é a do próprio vínculo, na academia da sessão", async () => {
    await open();
    expect(mocks.asked).toEqual([[ACADEMY.id, MEMBERSHIP]]);
  });
});

describe("quem vê tudo o que lhe cabe", () => {
  it("professor com a ficha ligada e nada aberto: tudo em dia", async () => {
    mocks.linked = true;
    const seen = await open();
    expect(seen).toContain("Nada pedindo ação agora.");
    expect(seen).toContain("Você vê as ausências dos alunos das suas turmas");
    expect(seen).toContain("Tudo em dia por aqui");
    expect(seen).not.toContain("Falta ligar");
  });

  it.each<AcademyRole>(["owner", "admin", "financial"])(
    "%s não depende de ficha de professor: nem é perguntado",
    async (role) => {
      mocks.role = role;
      const seen = await open();
      expect(seen).toContain("Tudo em dia por aqui");
      expect(seen).not.toContain("cadastro de professor");
      expect(mocks.asked).toEqual([]);
    },
  );

  it.each<[AcademyRole, string[], string]>([
    [
      "owner",
      [],
      "a frequência, as mensalidades, os interessados, as graduações e os certificados",
    ],
    ["admin", [], "a frequência, as mensalidades, os interessados e os certificados"],
    ["instructor", [], "a frequência e os certificados"],
    ["instructor", ["graduation.approve"], "a frequência, as graduações e os certificados"],
    ["financial", [], "as mensalidades"],
  ])("tela vazia do %s (%s): só cita o que ele recebe", async (role, permissions, watched) => {
    Object.assign(mocks, { role, permissions, linked: true });
    expect(await open()).toContain(
      `Tudo em dia por aqui O app olha ${watched}. Quando algo pedir ação, aparece aqui.`,
    );
  });
});

describe("prontos para avaliação", () => {
  const ready = (n: number, adult = false) => ({
    ...certificate,
    id: `aaaaaaaa-0000-4000-8000-0000000001${n}`,
    kind: "graduation_ready",
    subjectName: `Aluno ${n}`,
    details: { adultTransition: adult },
  });

  it("em Todos, uma linha só, com a quantidade e o link; no filtro, um por um", async () => {
    Object.assign(mocks, { role: "owner", alerts: [certificate, ready(10), ready(11, true)] });
    const html = async (search: Record<string, string> = {}) =>
      renderToStaticMarkup(
        await ActionsPage({
          params: Promise.resolve({ academySlug: ACADEMY.slug }),
          searchParams: Promise.resolve(search),
        }),
      );
    const all = await html();
    expect(all).toContain("1 aviso pede ação. 2 alunos prontos para avaliação.");
    expect(all).toContain("2 alunos cumprem os critérios de graduação. A avaliação é do mestre.");
    expect(all).toMatch(/<a[^>]*href="\/app\/academia-a\/graduation"[^>]*>Ver em Graduações/);
    expect(all).not.toMatch(/Aluno 1[01]/);
    expect(all).toContain("Ana (fictícia)");
    const one = await html({ kind: "graduation_ready" });
    expect(one).toContain("Aluno 10");
    expect(one).toContain("Aluno 11");
  });
});

describe("aviso de sumiço com aula da turma sem chamada", () => {
  const roll = { className: "Feminino", sessionDate: "2026-12-26", action: "open" };
  const absence = {
    ...certificate,
    kind: "absence_short",
    subjectName: "Mônica Prestes (fictícia)",
    details: { days: 7, lastPresentOn: "2026-12-21" },
  };
  const card = async (rolls: object[]) => {
    Object.assign(mocks, {
      ...{ role: "owner", alerts: [absence], missed: new Map([[absence.id, rolls]]) },
    });
    return renderToStaticMarkup(
      await ActionsPage({
        params: Promise.resolve({ academySlug: ACADEMY.slug }),
        searchParams: Promise.resolve({}),
      }),
    );
  };

  it("diz qual aula, com o caminho para fazer a chamada, antes de oferecer a mensagem", async () => {
    const html = await card([roll]);
    const text =
      "A aula de Feminino de sábado, 26/12, ficou sem chamada. Antes de escrever, confira se Mônica treinou.";
    expect(html).toContain(text);
    expect(html).toMatch(
      /<a[^>]*href="\/app\/academia-a\/attendance\?date=2026-12-26"[^>]*>Fazer a chamada<\/a>/,
    );
    expect(html.indexOf(text)).toBeLessThan(html.indexOf("Registrar contato"));
    expect(await card([roll, roll])).toContain(
      "2 aulas da turma ficaram sem chamada desde então. A mais recente é a de Feminino de sábado, 26/12.",
    );
  });

  it("o professor fora do prazo não recebe o caminho, e sim a quem pedir", async () => {
    const html = await card([{ ...roll, action: "expired" }]);
    expect(html).toContain("Peça ao dono ou a um administrador para abrir.");
    expect(html).not.toContain("Fazer a chamada");
  });
});
