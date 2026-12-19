import { describe, expect, it } from "vitest";

import {
  guardianLinkVerificationText,
  isExpired,
  parsePortalFilter,
  portalAccessDetail,
  portalAccessLabel,
  portalInviteBlock,
  portalInviteMessage,
  verifyGuardianQuestion,
} from "@/components/portal-access/view";

// Sprint 07a — o "Acesso ao portal" do lado da equipe (TELAS-EQUIPE): textos, situação e o que
// a tela oferece. O banco decide de fato; aqui só a tela.

const TZ = "America/Sao_Paulo";
const NOW = new Date("2026-12-19T15:00:00Z");

describe("mensagem pronta do convite", () => {
  it("leva só o nome da academia e o link", () => {
    expect(
      portalInviteMessage("Academia Demo", "student", "https://x.test/invite/portal/abc"),
    ).toBe(
      "Oi! A Academia Demo te convidou para acompanhar seus treinos na BeltFlow: https://x.test/invite/portal/abc",
    );
  });

  it("para o responsável, não fala em 'seus treinos' e não cita o aluno", () => {
    const text = portalInviteMessage(" Academia Demo ", "guardian", "L");
    expect(text).toBe(
      "Oi! A Academia Demo te convidou para acompanhar os treinos do aluno na BeltFlow: L",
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
  it("pergunta exata, com o e-mail mascarado", () => {
    expect(verifyGuardianQuestion("ana.souza@exemplo.com")).toBe(
      "Você conferiu pessoalmente quem é esta pessoa, a relação com o aluno e o e-mail a***@exemplo.com?",
    );
    expect(verifyGuardianQuestion("ana.souza@exemplo.com")).not.toContain("ana.souza");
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

describe("filtro da lista de alunos", () => {
  it("aceita só os três valores", () => {
    expect(parsePortalFilter("none")).toBe("none");
    expect(parsePortalFilter(["pending", "x"])).toBe("pending");
    expect(parsePortalFilter("active")).toBe("active");
    expect(parsePortalFilter("ativo")).toBeUndefined();
    expect(parsePortalFilter(undefined)).toBeUndefined();
  });
});
