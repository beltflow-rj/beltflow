import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 16 — Editar responsável: a quem a página oferece "Conferiu por engano? Desfazer", e o que a pergunta diz com o
// convite aberto e com o vencido. As regras de cada vínculo: staff-portal-access-view.test.ts.

const GUARDIAN = "66666666-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({
  role: "owner",
  portal: {} as unknown,
  /** "Desfazer" tem dois passos, e aqui não há navegador para tocar no botão: com `open`, os dois passos já abertos. */
  open: false,
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) =>
      react.useState(mocks.open && initial === false ? true : initial),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useLinkStatus: () => ({ pending: false }),
}));
const action = async () => ({ status: "idle" });
vi.mock("@/features/portal/actions", () => ({
  createPortalInvitationAction: action,
  revokePortalAccessAction: action,
  revokePortalInvitationAction: action,
  undoVerificationAction: action,
  verifyGuardianLinkAction: action,
}));
vi.mock("@/features/actions/actions", () => ({ setContactOptOutAction: action }));
vi.mock("@/features/students/actions", () => ({ updateGuardianAction: action }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", slug: "academia-a", name: "Academia A" },
    membership: { role: mocks.role },
  }),
}));
vi.mock("@/lib/data/contact-opt-out", () => ({ getContactOptOut: async () => false }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
  getGuardian: async (_academyId: string, id: string) => ({
    ...{ id, fullName: "Rui Prado", phone: null, email: "rui@exemplo.test" },
  }),
}));
vi.mock("@/lib/data/portal-access", () => ({ getGuardianPortalAccess: async () => mocks.portal }));

const { default: EditGuardianPage } =
  await import("@/app/app/[academySlug]/guardians/[guardianId]/edit/page");

const theo = {
  ...{ studentId: "s-theo", studentName: "Theo Prado", relationship: "father", isLegal: true },
  ...{ minor: true, inactive: false, verifiedAt: "2027-02-20T12:00:00Z", verifiedByName: "Ana" },
};
const verified = [
  { id: "s-beto", name: "Beto Arquivado" },
  { id: "s-theo", name: "Theo Prado" },
];
const pending = (expiresAt: string) => ({ state: "pending", invitationId: "convite-1", expiresAt });
/** Os vínculos como a página os mostra, em texto corrido. */
async function links() {
  const page = await EditGuardianPage({
    params: Promise.resolve({ academySlug: "academia-a", guardianId: GUARDIAN }),
    searchParams: Promise.resolve({}),
  });
  return renderToStaticMarkup(page)
    .split('id="vinculos"')[1]!
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.open = false;
  mocks.portal = { access: { state: "none" }, links: [theo], verified };
});

describe("Conferiu por engano? Desfazer", () => {
  const OFFER = "Conferiu por engano? Desfazer";

  it("para o dono e o administrador; o professor abre a página e vê a situação, sem a saída", async () => {
    for (const role of ["owner", "admin"]) {
      mocks.role = role;
      expect(await links(), role).toContain(OFFER);
    }
    mocks.role = "instructor";
    const seen = await links();
    expect(seen).toContain("Conferido em 20/02/2027, 09:00 por Ana");
    expect(seen).not.toMatch(/Conferiu por engano|Desfazer/);
  });

  it("de quem já entrou, não: aí é Revogar acesso", async () => {
    mocks.portal = { access: { state: "active", since: null }, links: [theo], verified };
    expect(await links()).not.toContain(OFFER);
  });

  it("a pergunta cita todos os vínculos que caem; o convite, só o que ainda vale", async () => {
    mocks.open = true;
    const both = "O vínculo com Beto Arquivado e Theo Prado volta para “Não conferido”";
    mocks.portal = { access: pending("2999-01-01T12:00:00Z"), links: [theo], verified };
    expect(await links()).toContain(`${both}, e o convite aberto deixa de valer.`);
    mocks.portal = { access: pending("2027-01-01T12:00:00Z"), links: [theo], verified };
    vi.useFakeTimers({ now: new Date("2027-02-22T22:10:00Z"), toFake: ["Date"] });
    try {
      expect(await links()).toContain(`${both}.`);
    } finally {
      vi.useRealTimers();
    }
  });
});
