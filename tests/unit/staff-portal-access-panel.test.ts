import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: o painel "Acesso ao portal" das fichas não promete o que o banco nega (o
// aluno cancelado ou arquivado sai do portal na hora, com a conta ainda ligada) nem que o app mandou
// e-mail (quem manda o link é a pessoa).

// "Revogar acesso" tem dois passos, e aqui não há navegador para tocar no botão: com
// `secondStep.open`, todo useState(false) já começa em true.
const secondStep = vi.hoisted(() => ({ open: false }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) =>
      react.useState(secondStep.open && initial === false ? true : initial),
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));

const { PortalAccessPanel } = await import("@/components/portal-access/portal-access-panel");
const { GuardianLinks } = await import("@/components/portal-access/guardian-links");
const { portalInviteBlock } = await import("@/components/portal-access/view");

type PanelProps = Parameters<typeof PortalAccessPanel>[0];

const noop = async () => ({ status: "idle" as const });
const ACTIONS = { invite: noop, revokeInvitation: noop, revokeAccess: noop };
const ACTIVE = { state: "active", since: "2026-12-01T13:30:00Z" } as const;
const PENDING = {
  state: "pending",
  invitationId: "55555555-0000-4000-8000-000000000001",
  expiresAt: "2026-12-26T15:00:00Z",
} as const;
const INACTIVE = portalInviteBlock({ kind: "student", email: "ana@exemplo.test", inactive: true });

/** O texto que se lê, sem as marcas do HTML. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();

function panel(props: Partial<PanelProps>): string {
  return renderToStaticMarkup(
    createElement(PortalAccessPanel, {
      academyName: "Academia Demo",
      kind: "student",
      access: { state: "none" },
      timeZone: "America/Sao_Paulo",
      now: "2026-12-22T15:00:00Z",
      actions: ACTIONS,
      block: null,
      email: "ana@exemplo.test",
      ...props,
    }),
  );
}
const pill = (html: string) =>
  text(/data-slot="status-pill"[^>]*>(.*?)<\/span><\/span>/s.exec(html)?.[1] ?? "");

beforeEach(() => {
  secondStep.open = false;
});

describe("aluno cancelado ou arquivado", () => {
  it("com a conta ligada: acesso suspenso, que volta sozinho, e nunca ativo", () => {
    const html = panel({ access: ACTIVE, block: INACTIVE });
    expect(pill(html)).toBe("Acesso suspenso");
    expect(text(html)).toContain(
      "O portal fica fechado enquanto o aluno estiver cancelado ou arquivado. A conta continua ligada: se ele voltar, o acesso volta sozinho.",
    );
    expect(text(html)).not.toMatch(/Acesso ativo|Ativo desde/);
    // Quem revoga aqui desliga a conta: a pergunta não diz que a pessoa ainda vê o portal.
    expect(text(html)).toContain("Revogar acesso");
    secondStep.open = true;
    const confirming = text(panel({ access: ACTIVE, block: INACTIVE }));
    expect(confirming).toContain(
      "Revogar o acesso? A conta deixa de estar ligada ao aluno. Se ele voltar, só com um convite novo.",
    );
    expect(confirming).not.toContain("deixa de ver o portal na hora");
  });

  it("o aluno que treina segue com acesso ativo, e a revogação diz que ele deixa de ver", () => {
    const html = panel({ access: ACTIVE });
    expect(pill(html)).toBe("Acesso ativo");
    expect(text(html)).toContain("Ativo desde 01/12/2026, 10:30.");
    secondStep.open = true;
    expect(text(panel({ access: ACTIVE }))).toContain("A pessoa deixa de ver o portal na hora.");
  });

  it("com convite pendente, diz que ele não funciona agora; sem convite, que não recebe", () => {
    const stopped = "O convite não funciona enquanto o aluno estiver cancelado ou arquivado.";
    const none = "Aluno cancelado ou arquivado não recebe convite para o portal.";
    expect(text(panel({ access: PENDING, block: INACTIVE }))).toContain(stopped);
    expect(text(panel({ access: PENDING }))).not.toContain(stopped);
    expect(text(panel({ block: INACTIVE }))).toContain(none);
    const expired = { ...PENDING, expiresAt: "2026-12-20T15:00:00Z" };
    expect(text(panel({ access: expired, block: INACTIVE }))).toContain(none);
  });

  it("na ficha do responsável, o vínculo diz que o aluno cancelado não aparece", () => {
    const link = {
      studentId: "44444444-0000-4000-8000-000000000001",
      studentName: "Bia Menor",
      relationshipLabel: "Mãe",
      isLegal: true,
      minor: true,
      verifiedAt: "2026-12-19T13:05:00Z",
      verifiedByName: "Ana Dona",
    };
    const links = (over: object) =>
      text(
        renderToStaticMarkup(
          createElement(GuardianLinks, {
            slug: "academia-demo",
            links: [{ ...link, ...over }],
            guardianEmail: "mae@exemplo.test",
            guardianAccess: "active",
            timeZone: "America/Sao_Paulo",
            verify: null,
          }),
        ),
      );
    expect(links({ inactive: true })).toContain(
      "Aluno cancelado: não aparece no portal enquanto não voltar.",
    );
    expect(links({ inactive: true })).not.toContain("Vê este aluno no portal.");
    expect(links({ inactive: false })).toContain("Vê este aluno no portal.");
  });
});

describe("Editar responsável: conferiu por engano", () => {
  const link = (studentName: string, verifiedAt: string | null) => ({
    studentId: `id-${studentName}`,
    studentName,
    relationshipLabel: "Mãe",
    isLegal: true,
    minor: true,
    verifiedAt,
    verifiedByName: "Ana Dona",
  });
  const undo = {
    action: noop,
    guardianId: "g-1",
    verified: ["Nina", "Theo"].map((name) => ({ id: `id-${name}`, name })),
    invitationId: "i-1" as string | null,
  };
  const render = (props: Partial<Parameters<typeof GuardianLinks>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(GuardianLinks, {
        slug: "academia-demo",
        links: [link("Nina", "2026-12-19T13:05:00Z"), link("Theo", "2026-12-19T13:05:00Z")],
        guardianEmail: "mae@exemplo.test",
        guardianAccess: "pending",
        timeZone: "America/Sao_Paulo",
        verify: noop,
        undo,
        ...props,
      }),
    );
  const OFFER = "Conferiu por engano? Desfazer";

  it("uma saída só, embaixo dos vínculos, que diz o que acontece com todos eles", () => {
    expect(text(render()).match(/Conferiu por engano/g)).toHaveLength(1);
    secondStep.open = true;
    const html = render();
    expect(text(html)).toContain(
      "Desfazer a conferência? O vínculo com Nina e Theo volta para “Não conferido”, e o convite aberto deixa de valer.",
    );
    // O formulário leva o que a pergunta diz: mudou no meio, a ação recusa.
    for (const [name, value] of [
      ["personId", "g-1"],
      ["childIds", "id-Nina,id-Theo"],
      ["invitationId", "i-1"],
    ])
      expect(html).toContain(`name="${name}" value="${value}"`);
    const closed = render({ undo: { ...undo, invitationId: null } });
    expect(text(closed)).not.toContain("deixa de valer");
    expect(closed).toContain('name="invitationId" value=""');
  });

  it("cita também o aluno arquivado, que não está na lista, e não o que falta conferir", () => {
    secondStep.open = true;
    const verified = ["Beto", "Nina"].map((name) => ({ id: `id-${name}`, name }));
    const links = [link("Nina", "2026-12-19T13:05:00Z"), link("Theo", null)];
    expect(text(render({ links, undo: { ...undo, verified } }))).toContain(
      "O vínculo com Beto e Nina volta para “Não conferido”",
    );
  });

  it("nada conferido, quem já entrou ou quem não confere: sem a saída", () => {
    expect(text(render({ links: [link("Nina", null)] }))).not.toContain(OFFER);
    expect(text(render({ undo: null }))).not.toContain(OFFER);
  });
});

describe("aluno que passou a constar como menor, com a conta ligada", () => {
  // A data de nascimento foi corrigida depois do aceite: o banco fecha o portal na hora.
  it.each([
    ["ativo", false],
    ["cancelado", true],
  ])("%s: acesso suspenso, com o motivo certo, e ainda dá para revogar", (_, inactive) => {
    const block = portalInviteBlock({
      kind: "student",
      email: "ana@exemplo.test",
      minor: true,
      inactive,
    });
    const html = panel({ access: ACTIVE, block });
    expect(pill(html)).toBe("Acesso suspenso");
    expect(text(html)).toContain(
      "Pela data de nascimento, o aluno é menor, e quem acompanha é o responsável. A conta continua ligada, mas não abre o portal. Se a data estiver errada, corrija o cadastro.",
    );
    // "Menores não têm conta" seria falso aqui: esta conta está ligada.
    expect(text(html)).not.toMatch(/Acesso ativo|Ativo desde|Menores não têm conta/);
    expect(text(html)).toContain("Revogar acesso");
    secondStep.open = true;
    expect(text(panel({ access: ACTIVE, block }))).toContain(
      "A conta deixa de estar ligada ao aluno. Quando ele fizer 18 anos, só com um convite novo.",
    );
  });

  it("menor sem conta: segue dizendo quem acompanha", () => {
    const html = panel({ block: "minor" });
    expect(pill(html)).toBe("Sem acesso");
    expect(text(html)).toContain("Menores não têm conta: quem acompanha é o responsável.");
  });
});

describe("o convite do portal", () => {
  it("diz que só vale para o e-mail do cadastro e que a pessoa manda o link", () => {
    expect(text(panel({}))).toContain(
      "O convite só vale para o e-mail do cadastro: ana@exemplo.test. O convite não vai por e-mail sozinho: depois de criar, copie o link e envie você mesmo.",
    );
    expect(text(panel({}))).not.toContain("O convite vai para");
  });

  it.each([
    ["student", "este aluno"],
    ["guardian", "este responsável"],
  ] as const)("sem e-mail no cadastro (%s): manda preencher", (kind, who) => {
    const html = text(panel({ kind, email: null, block: "no_email", editHref: "#dados" }));
    expect(html).toContain(
      `O convite só vale para o e-mail do cadastro, e ${who} ainda não tem e-mail. Preencha o cadastro primeiro.`,
    );
    expect(html).toContain("Preencher o e-mail");
  });
});
