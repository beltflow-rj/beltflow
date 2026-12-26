import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TeamMember } from "@/lib/data/academies";
import type { MemberGraduationInfo } from "@/lib/data/graduation";
import type { TeamInvitation } from "@/lib/data/invitations";
import { type ActionState, initialActionState } from "@/lib/forms";
import type { AcademyRole } from "@/lib/permissions/roles";

// Revisão antes do piloto: a Equipe diz antes o que acontece ao remover, revogar e trocar o papel,
// diz que o link do convite aparece uma vez só (e o que fazer se ele se perdeu) e quem convidou, e
// ensina a ligar a ficha de professor ao acesso.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia Demo",
  slug: "academia-demo",
};

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  team: [] as unknown[],
  graduation: new Map<string, unknown>(),
  invitations: [] as unknown[],
  // Os passos de confirmação guardam o "confirmando" num useState(false), e aqui não há navegador
  // para tocar no botão: com `secondStep`, eles já começam abertos.
  secondStep: false,
  /** O interruptor de uma marca, no passo de confirmar. */
  confirming: false,
  /** A resposta das ações dos formulários, como se a pessoa já tivesse enviado. */
  answer: null as object | null,
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) => {
      const [value, set] = react.useState(mocks.secondStep && initial === false ? true : initial);
      return [mocks.confirming && value === null ? initialActionState : value, set];
    },
    useActionState: (...args: Parameters<typeof react.useActionState>) => {
      const [state, run, pending] = react.useActionState(...args);
      return [mocks.answer ?? state, run, pending];
    },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m-eu", role: mocks.role, permissions: [] },
    user: { id: "u-eu", email: "eu@beltflow.test", fullName: "Eu Mesmo" },
  }),
  getTeam: async () => mocks.team,
}));
vi.mock("@/lib/data/graduation", () => ({ getTeamGraduationInfo: async () => mocks.graduation }));
vi.mock("@/lib/data/invitations", () => ({ getTeamInvitations: async () => mocks.invitations }));
const noop = vi.hoisted(() => async () => ({ status: "idle" }));
vi.mock("@/features/graduation/actions", () => ({ setGraduationApproverAction: noop }));
vi.mock("@/features/team/actions", () => ({
  changeMemberRoleAction: noop,
  inviteMemberAction: noop,
  removeMemberAction: noop,
  revokeInvitationAction: noop,
  setPaymentRecorderAction: noop,
}));

const { default: TeamPage } = await import("../../src/app/app/[academySlug]/team/page");
const { removeMemberNote, roleChangeNote } =
  await import("../../src/app/app/[academySlug]/team/view");

const member = (id: string, fullName: string, role: AcademyRole): TeamMember => ({
  id,
  userId: `u-${id}`,
  fullName,
  role,
  status: "active",
  createdAt: "2026-12-01T12:00:00Z",
  recordsPayments: false,
});
const info = (
  approves: boolean,
  hasBeltProfile: boolean,
  hasProfile = true,
): MemberGraduationInfo => ({ approves, hasBeltProfile, hasProfile });
const invitation = (over: Partial<TeamInvitation> = {}): TeamInvitation => ({
  id: "55555555-0000-4000-8000-000000000001",
  email: "professora@beltflow.test",
  role: "instructor",
  expiresAt: "2026-12-29T12:00:00Z",
  invitedByName: "Ana Administradora",
  ...over,
});

/** O texto que se lê, sem as marcas do HTML. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();

const open = async () =>
  renderToStaticMarkup(
    await TeamPage({
      params: Promise.resolve({ academySlug: ACADEMY.slug }),
      searchParams: Promise.resolve({}),
    }),
  );

beforeEach(() => {
  mocks.role = "owner";
  mocks.team = [
    member("dono", "Mestre Dono", "owner"),
    member("adm", "Ana Administradora", "admin"),
    member("prof", "Paulo Professor", "instructor"),
  ];
  mocks.graduation = new Map([
    ["dono", info(false, true)],
    ["prof", info(true, true)],
  ]);
  mocks.invitations = [];
  mocks.secondStep = false;
  mocks.confirming = false;
  mocks.answer = null;
});

describe("convites da equipe", () => {
  it("antes de convidar: o app não manda e-mail, quem manda o link é a pessoa", async () => {
    expect(text(await open())).toContain(
      "O convite gera um link que vale por 7 dias, uma vez, só para o e-mail informado. O convite não vai por e-mail sozinho: copie o link e envie você mesmo.",
    );
  });

  it("pendente: quem convidou, e a saída para quem perdeu o link", async () => {
    mocks.invitations = [invitation()];
    const read = text(await open());
    expect(read).toContain("Convite feito por Ana Administradora");
    expect(read).toContain(
      "1 convite esperando o aceite. O link só aparece quando o convite é criado: se ele se perdeu, revogue o convite e crie outro.",
    );
  });

  it("sem o nome de quem convidou (já saiu da equipe): não inventa", async () => {
    mocks.invitations = [invitation({ invitedByName: null })];
    const read = text(await open());
    expect(read).toContain("professora@beltflow.test");
    expect(read).not.toContain("Convite feito por");
  });

  // O administrador vê o convite de outro administrador, mas o banco não o deixa revogar.
  it.each([
    ["admin", "admin", "Só o dono revoga este convite."],
    ["admin", "owner", "Só a equipe BeltFlow troca este convite."],
  ] as const)(
    "%s diante de um convite de %s: sem botão, diz quem resolve",
    async (me, role, says) => {
      mocks.role = me;
      mocks.invitations = [invitation({ role })];
      const html = await open();
      expect(html).not.toContain("Revogar convite de");
      expect(text(html)).toContain(says);
      mocks.invitations = [invitation({ role: "instructor" })];
      const mine = await open();
      expect(mine).toContain("Revogar convite de");
      expect(text(mine)).not.toContain(says);
    },
  );

  it("revogar pergunta antes, e diz que o link para de funcionar", async () => {
    mocks.invitations = [invitation()];
    const html = await open();
    expect(html).toContain('aria-label="Revogar convite de professora@beltflow.test"');
    expect(html).not.toContain("Confirmar revogação");
    mocks.secondStep = true;
    expect(text(await open())).toContain(
      "Revogar o convite? O link deixa de funcionar na hora. Confirmar revogação Cancelar",
    );
  });
});

describe("remover alguém da equipe", () => {
  it("a tela diz o que acontece antes de confirmar", async () => {
    const html = await open();
    expect(html).toContain('aria-label="Remover Paulo Professor"');
    expect(html).not.toContain("Confirmar remoção");
    mocks.secondStep = true;
    const read = text(await open());
    for (const name of ["Ana Administradora", "Paulo Professor"])
      expect(read).toContain(
        `Remover ${name} da equipe? A pessoa perde o acesso ao painel na hora.`,
      );
  });

  it("quem convida leva junto os convites que criou; quem não convida, não", () => {
    const invitations = "Os convites da equipe que ela criou e ninguém aceitou deixam de valer.";
    expect(removeMemberNote("Ana", "admin")).toBe(
      `Remover Ana da equipe? A pessoa perde o acesso ao painel na hora. ${invitations} Para voltar, só com um convite novo.`,
    );
    expect(removeMemberNote("Paulo", "instructor")).toBe(
      "Remover Paulo da equipe? A pessoa perde o acesso ao painel na hora. Para voltar, só com um convite novo.",
    );
    expect(removeMemberNote("Fábio", "financial")).not.toContain(invitations);
  });
});

describe("trocar o papel", () => {
  const LOSES_MARK =
    "Ao salvar, a marca “Aprova graduações” é desligada. Se a pessoa voltar a ser professor, o dono precisa ligar de novo.";
  const LOSES_INVITATIONS =
    "Ao salvar, os convites da equipe que a pessoa criou e ninguém aceitou deixam de valer.";

  it("diz o que se perde, e só quando se perde", () => {
    const note = (from: AcademyRole, to: AcademyRole, approves = false) =>
      roleChangeNote({ from, to, approves });
    expect(note("instructor", "financial", true)).toBe(LOSES_MARK);
    expect(note("instructor", "admin", true)).toBe(LOSES_MARK);
    expect(note("admin", "instructor")).toBe(LOSES_INVITATIONS);
    expect(note("admin", "financial")).toBe(LOSES_INVITATIONS);
    expect(note("instructor", "instructor", true)).toBeNull();
    expect(note("instructor", "financial")).toBeNull();
    expect(note("financial", "admin")).toBeNull();
  });

  /** O papel escolhido volta do erro: a tela é a de quem acabou de escolher. */
  const choosing = async (role: AcademyRole) => {
    mocks.answer = { status: "error", message: "Erro.", values: { role } } satisfies ActionState;
    return text(await open());
  };

  it("a frase aparece ao lado de Salvar para quem aprova, e some se o papel não muda", async () => {
    expect(await choosing("financial")).toContain(LOSES_MARK);
    expect(await choosing("instructor")).not.toContain(LOSES_MARK);
    mocks.answer = null;
    expect(text(await open())).not.toContain("Ao salvar");
  });

  it("professor sem a marca: nada a avisar", async () => {
    mocks.graduation = new Map([["prof", info(false, true)]]);
    expect(await choosing("financial")).not.toContain(LOSES_MARK);
  });
});

describe("quem registra pagamentos (Sprint 19c)", () => {
  const recorder = { ...member("prof", "Paulo Professor", "instructor"), recordsPayments: true };
  const SEES =
    "Ligar: Paulo Professor vai poder buscar um aluno, ver o que falta pagar das mensalidades dele, dar baixa e tirar o recibo. Vai ver também quem atrasou na academia inteira, com o mês, o valor e o WhatsApp.";
  const DOES_NOT =
    "Não vai ver os totais da academia, o Caixa, os planos nem os descontos. Também não estorna.";

  it("só o dono liga, e antes lê o que o professor passa a ver e o que não vê", async () => {
    expect(await open()).toContain(
      'aria-label="Registra pagamentos: desligado. Ligar para Paulo Professor"',
    );
    // O passo de confirmar guarda a resposta em que abriu: `null` ainda não é nenhuma.
    mocks.confirming = true;
    const read = text(await open());
    expect(read).toContain(SEES);
    expect(read).toContain(DOES_NOT);
    mocks.confirming = false;
    for (const role of ["admin", "financial", "instructor"]) {
      mocks.role = role;
      expect(await open(), role).not.toContain("Registra pagamentos");
    }
  });

  it("a lista mostra quem está liberado, para todos os papéis", async () => {
    mocks.team = [member("dono", "Mestre Dono", "owner"), recorder];
    for (const role of ["owner", "admin", "financial", "instructor"]) {
      mocks.role = role;
      expect(text(await open()), role).toContain("Paulo Professor Professor");
      expect(text(await open()), role).toContain("Registra pagamentos");
    }
  });

  it("trocar o papel desliga, e a tela avisa antes", () => {
    const note = (approves: boolean) =>
      roleChangeNote({ from: "instructor", to: "financial", approves, recordsPayments: true });
    expect(note(false)).toContain("a marca “Registra pagamentos” é desligada");
    expect(note(true)).toContain(
      "as marcas “Aprova graduações” e “Registra pagamentos” são desligadas",
    );
  });
});

describe("quem ainda não consegue aprovar", () => {
  const MISSING =
    "Ainda não consegue aprovar: falta uma ficha de professor ativa, com faixa e ligada a este acesso.";

  // Antes: "Sem ficha de professor com faixa", mesmo quando a ficha existia e faltava só ligar.
  it.each(["owner", "admin"])("%s: diz como ligar a ficha que já existe", async (role) => {
    mocks.role = role;
    mocks.graduation = new Map([["prof", info(true, false)]]);
    expect(text(await open())).toContain(
      `${MISSING} Em Professores, abra a ficha (ou cadastre uma), preencha a faixa e escolha o nome da pessoa em Acesso ao painel.`,
    );
  });

  it("professor: não edita fichas, então pede a quem edita", async () => {
    mocks.role = "instructor";
    mocks.graduation = new Map([["prof", info(true, false)]]);
    expect(text(await open())).toContain(
      `${MISSING} Peça ao dono ou a um administrador para revisar a ficha em Professores.`,
    );
  });

  it("com a ficha ligada, nenhum aviso", async () => {
    expect(text(await open())).not.toContain("Ainda não consegue aprovar");
  });
});

describe("professor sem ficha ligada ao acesso", () => {
  const BLIND =
    "Não vê em Ações as ausências dos alunos dele. Em Professores, abra a ficha dele e escolha o nome em Acesso ao painel.";

  it.each(["owner", "admin"])("%s: sabe o que o professor não vê e onde ligar", async (role) => {
    mocks.role = role;
    mocks.graduation = new Map([["prof", info(false, false, false)]]);
    const html = await open();
    expect(text(html)).toContain(BLIND);
    expect(html).toContain('href="/app/academia-demo/instructors"');
  });

  it("com a ficha ligada, mesmo sem faixa, não há aviso", async () => {
    mocks.graduation = new Map([["prof", info(false, false, true)]]);
    expect(text(await open())).not.toContain("Não vê em Ações");
  });

  it("o professor não edita fichas: não recebe uma ordem que não pode cumprir", async () => {
    mocks.role = "instructor";
    mocks.graduation = new Map([["prof", info(true, false, false)]]);
    expect(text(await open())).not.toContain("Não vê em Ações");
  });
});

it("quem está sem nome: a Equipe diz como resolver, e só quando há alguém assim", async () => {
  const HOW = "Peça para a pessoa entrar no app, abrir Minha conta e preencher.";
  expect(text(await open())).not.toContain(HOW);
  mocks.team = [member("prof", "Sem nome", "instructor")];
  expect(text(await open())).toContain(HOW);
});
