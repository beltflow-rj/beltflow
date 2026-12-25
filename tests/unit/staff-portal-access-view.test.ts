import { describe, expect, it } from "vitest";

import {
  emailChangeNote,
  guardianLinkNote,
  guardianLinkVerificationText,
  isExpired,
  parsePortalFilter,
  portalAccessDetail,
  portalAccessLabel,
  portalInviteBlock,
  portalInviteMessage,
  undoneVerificationText,
  verifyGuardianQuestion,
} from "@/components/portal-access/view";

// Sprint 07a — o "Acesso ao portal" do lado da equipe (TELAS-EQUIPE): textos, situação e o que
// a tela oferece. O banco decide de fato; aqui só a tela.

const TZ = "America/Sao_Paulo";
const NOW = new Date("2026-12-19T15:00:00Z");

describe("mensagem pronta do convite", () => {
  const STUDENT =
    "Oi! A Academia Demo usa o BeltFlow. Por ele, você acompanha a sua frequência, a sua graduação e as suas mensalidades.";

  it("diz o que é o BeltFlow e o que a pessoa vai ver; sem os detalhes, só mais o link", () => {
    expect(
      portalInviteMessage("Academia Demo", "student", "https://x.test/invite/portal/abc"),
    ).toBe(`${STUDENT} Link: https://x.test/invite/portal/abc`);
  });

  it("diz qual e-mail usar (mascarado) e até quando o link vale, no fuso da academia", () => {
    const text = portalInviteMessage("Academia Demo", "student", "https://x.test/i", {
      email: " ana.souza@exemplo.com ",
      expiresAt: "2026-12-26T15:00:00Z",
      timeZone: TZ,
    });
    expect(text).toBe(
      `${STUDENT} Para aceitar o convite, crie a conta (ou entre) com o e-mail a***@exemplo.com. O link vale até 26/12/2026, 12:00, uma vez só: https://x.test/i`,
    );
    // O e-mail inteiro não vai na mensagem (ela pode ser encaminhada).
    expect(text).not.toContain("ana.souza");
  });

  it("para o responsável, é sobre o filho ou a filha, sem o nome do aluno", () => {
    const text = portalInviteMessage(" Academia Demo ", "guardian", "L");
    expect(text).toBe(
      "Oi! A Academia Demo usa o BeltFlow. Por ele, você acompanha a frequência, a graduação e as mensalidades do seu filho ou da sua filha. Link: L",
    );
  });
});

describe("situação do acesso", () => {
  it("sem acesso", () => {
    expect(portalAccessLabel({ state: "none" }, NOW)).toBe("Sem acesso");
    expect(portalAccessDetail({ state: "none" }, "student", TZ, NOW)).toBe(
      "O aluno ainda não entra no portal.",
    );
  });

  it("convite pendente mostra a validade no fuso da academia", () => {
    const access = {
      state: "pending",
      invitationId: "i",
      expiresAt: "2026-12-26T15:00:00Z",
    } as const;
    expect(portalAccessLabel(access, NOW)).toBe("Convite pendente");
    expect(portalAccessDetail(access, "guardian", TZ, NOW)).toBe(
      "Vale até 26/12/2026, 12:00. O link só funciona uma vez.",
    );
  });

  it("convite vencido", () => {
    const access = {
      state: "pending",
      invitationId: "i",
      expiresAt: "2026-12-19T15:00:00Z",
    } as const;
    expect(isExpired(access.expiresAt, NOW)).toBe(true);
    expect(portalAccessLabel(access, NOW)).toBe("Convite vencido");
    expect(portalAccessDetail(access, "student", TZ, NOW)).toContain("Crie um convite novo.");
  });

  it("ativo desde", () => {
    expect(portalAccessLabel({ state: "active", since: null }, NOW)).toBe("Acesso ativo");
    expect(
      portalAccessDetail({ state: "active", since: "2026-12-01T13:30:00Z" }, "student", TZ),
    ).toBe("Ativo desde 01/12/2026, 10:30.");
    expect(portalAccessDetail({ state: "active", since: null }, "guardian", TZ)).toBe(
      "O responsável já entra no portal.",
    );
  });
});

describe("o que impede o convite", () => {
  it("menor não tem conta, mesmo com e-mail", () => {
    expect(portalInviteBlock({ kind: "student", email: "a@b.test", minor: true })).toBe("minor");
  });
  it("aluno cancelado ou arquivado", () => {
    expect(portalInviteBlock({ kind: "student", email: "a@b.test", inactive: true })).toBe(
      "inactive",
    );
  });
  it("sem e-mail no cadastro", () => {
    expect(portalInviteBlock({ kind: "student", email: null })).toBe("no_email");
    expect(portalInviteBlock({ kind: "guardian", email: "  " })).toBe("no_email");
  });
  it("o responsável não depende de idade", () => {
    expect(portalInviteBlock({ kind: "guardian", email: "r@b.test", minor: true })).toBeNull();
  });
  it("adulto com e-mail pode ser convidado", () => {
    expect(portalInviteBlock({ kind: "student", email: "a@b.test", minor: false })).toBeNull();
  });
});

describe("conferência do vínculo", () => {
  it("pergunta exata, com o e-mail inteiro do cadastro (é a equipe que confere)", () => {
    expect(verifyGuardianQuestion(" ana.souza@exemplo.com ")).toBe(
      "Você conferiu pessoalmente quem é esta pessoa, a relação com o aluno e o e-mail ana.souza@exemplo.com?",
    );
    expect(verifyGuardianQuestion(null)).toBe(
      "Você conferiu pessoalmente quem é esta pessoa, a relação com o aluno e o e-mail do cadastro?",
    );
  });

  it("na tela por turma, a mesma pergunta com os nomes dos filhos", () => {
    expect(verifyGuardianQuestion("ana@exemplo.com", "Theo e Nina")).toBe(
      "Você conferiu pessoalmente quem é esta pessoa, a relação com Theo e Nina e o e-mail ana@exemplo.com?",
    );
  });

  it("desfeita, a resposta diz com quais crianças e que o convite aberto caiu", () => {
    expect(undoneVerificationText(["Theo"], false)).toBe(
      "Conferência desfeita. O vínculo com Theo precisa ser conferido de novo.",
    );
    expect(undoneVerificationText(["Nina", "Theo"], true)).toBe(
      "Conferência desfeita. O vínculo com Nina e Theo precisa ser conferido de novo. O convite que estava aberto não vale mais.",
    );
  });

  it("a frase de cada vínculo segue a regra e a situação real do acesso", () => {
    const ok = { isLegal: true, minor: true, verified: true };
    expect(guardianLinkNote(ok, "active")).toBe("Vê este aluno no portal.");
    expect(guardianLinkNote(ok, "pending")).toBe(
      "Vê este aluno no portal depois de aceitar o convite.",
    );
    expect(guardianLinkNote(ok, "none")).toBe(
      "Vê este aluno no portal depois de receber e aceitar um convite.",
    );
    expect(guardianLinkNote({ ...ok, verified: false }, "active")).toBe(
      "Só vê este aluno no portal depois da conferência.",
    );
    expect(guardianLinkNote({ ...ok, minor: false }, "active")).toBe(
      "Aluno com 18 anos ou mais: ele mesmo tem o acesso, o responsável não vê.",
    );
    expect(guardianLinkNote({ ...ok, isLegal: false }, "active")).toBe(
      "Sem a marca de responsável legal: não vê este aluno no portal.",
    );
  });

  it("aluno cancelado: ninguém o vê, com o vínculo conferido ou não", () => {
    const link = { isLegal: true, minor: true, inactive: true };
    const note = "Aluno cancelado: não aparece no portal enquanto não voltar.";
    expect(guardianLinkNote({ ...link, verified: true }, "active")).toBe(note);
    expect(guardianLinkNote({ ...link, verified: false }, "active")).toBe(note);
    // O que não muda quando ele voltar continua dito.
    expect(guardianLinkNote({ ...link, verified: true, isLegal: false }, "active")).toBe(
      "Sem a marca de responsável legal: não vê este aluno no portal.",
    );
  });

  it("situação: conferido em <data> por <nome>, ou não conferido", () => {
    expect(guardianLinkVerificationText(null, null, TZ)).toBe("Não conferido");
    expect(guardianLinkVerificationText("2026-12-19T13:05:00Z", "Ana Dona", TZ)).toBe(
      "Conferido em 19/12/2026, 10:05 por Ana Dona",
    );
    expect(guardianLinkVerificationText("2026-12-19T13:05:00Z", null, TZ)).toBe(
      "Conferido em 19/12/2026, 10:05",
    );
  });
});

describe("aviso embaixo do e-mail, nos formulários", () => {
  const pending = (expiresAt: string) =>
    ({ state: "pending", invitationId: "i", expiresAt }) as const;
  const active = { state: "active", since: null } as const;
  const note = (access: Parameters<typeof emailChangeNote>[0]["access"], verified?: boolean) =>
    emailChangeNote({ access, verified }, NOW);
  const LEAVES = "Trocar o e-mail tira esta pessoa do portal: será preciso convidar de novo";

  it("com conta ou convite aberto: sai do portal; com o vínculo conferido, também confere de novo", () => {
    for (const access of [active, pending("2026-12-26T15:00:00Z")]) {
      expect(note(access)).toBe(`${LEAVES}.`);
      expect(note(access, true)).toBe(`${LEAVES} e conferir o vínculo outra vez.`);
    }
  });

  it("só conferido: a conferência se desfaz; sem nada a perder, sem aviso", () => {
    const none = { state: "none" } as const;
    const VERIFY =
      "Trocar o e-mail desfaz a conferência do vínculo: será preciso conferir outra vez.";
    expect(note(none, true)).toBe(VERIFY);
    // O convite vencido já não funciona.
    expect(note(pending("2026-12-19T15:00:00Z"), true)).toBe(VERIFY);
    expect(note(none)).toBeUndefined();
    expect(note(pending("2026-12-19T15:00:00Z"))).toBeUndefined();
  });

  it("com o outro cadastro no mesmo e-mail, diz que ele precisa mudar nos dois", () => {
    const none = { state: "none" } as const;
    const both = (role: string) =>
      `Esta pessoa também é ${role} na academia, com este mesmo e-mail: troque nas duas fichas, para uma conta só ver os dois.`;
    expect(note({ ...none, twin: "guardian" })).toBe(both("responsável"));
    expect(note({ ...none, twin: "student" })).toBe(both("aluno"));
    // Ela continua entrando pelo outro cadastro: quem sai do portal é só esta ficha.
    expect(note({ ...active, twin: "guardian" })).toBe(
      `Trocar o e-mail desliga esta ficha do portal: será preciso convidar de novo. ${both("responsável")}`,
    );
    expect(note({ ...none, twin: "student" }, true)).toBe(
      `Trocar o e-mail desfaz a conferência do vínculo: será preciso conferir outra vez. ${both("aluno")}`,
    );
  });

  it("sem conseguir ler a situação, avisa para o caso de haver", () => {
    expect(note(null)).toBe("Trocar o e-mail tira do portal quem já tem convite ou acesso.");
  });
});

describe("filtro da lista de alunos", () => {
  it("aceita só os três valores", () => {
    expect(parsePortalFilter("none")).toBe("none");
    expect(parsePortalFilter(["pending", "x"])).toBe("pending");
    expect(parsePortalFilter("active")).toBe("active");
    expect(parsePortalFilter("ativo")).toBeUndefined();
    expect(parsePortalFilter(undefined)).toBeUndefined();
  });
});
