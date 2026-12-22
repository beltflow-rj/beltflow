import { describe, expect, it } from "vitest";

import {
  checkLeadForm,
  interpretLeadResponse,
  isMinorSelf,
  LEAD_ERROR_CODES,
  LEAD_ERROR_MESSAGES,
  LEAD_FORM_FIELDS,
  leadErrorCode,
  remainingErrors,
} from "@/components/site/lead-form-schema";
import {
  SITE_CONSENT_TEXT,
  SITE_CONSENT_VERSION,
  SITE_PRIVACY_VERSION,
  sitePrivacyNotice,
} from "@/components/site/legal";

const valid = {
  full_name: "Maria Fictícia",
  phone: "(11) 91234-5678",
  email: "",
  for_minor: "self",
  participant_first_name: "",
  participant_age: "30",
  class_id: "",
  preferred_period: "",
  message: "",
  consent: "on",
  consent_version: SITE_CONSENT_VERSION,
  hp_field: "",
  started_at: "1766140000000",
};

describe("campos do formulário (contrato com a frente APP)", () => {
  it("usa exatamente os nomes combinados", () => {
    expect([...LEAD_FORM_FIELDS]).toEqual([
      "full_name",
      "phone",
      "email",
      "for_minor",
      "participant_first_name",
      "participant_age",
      "class_id",
      "preferred_period",
      "message",
      "consent",
      "consent_version",
      "hp_field",
      "started_at",
      "started_sig",
    ]);
  });
});

describe("checkLeadForm", () => {
  it("aceita o envio válido para mim", () => {
    const result = checkLeadForm(valid);
    expect(result.ok).toBe(true);
  });

  it("pede telefone ou e-mail (pelo menos um)", () => {
    const result = checkLeadForm({ ...valid, phone: "" });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    if (!result.ok && result.reason === "invalid")
      expect(result.errors.phone).toMatch(/telefone ou um e-mail/);
    expect(checkLeadForm({ ...valid, phone: "", email: "maria@beltflow.test" }).ok).toBe(true);
  });

  it("confere telefone, e-mail, nome e idade", () => {
    const result = checkLeadForm({
      ...valid,
      full_name: "M",
      phone: "123",
      email: "nao-e-email",
      participant_age: "2",
    });
    expect(result.ok).toBe(false);
    if (!result.ok && result.reason === "invalid") {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["email", "full_name", "participant_age", "phone"].sort(),
      );
    }
    expect(checkLeadForm({ ...valid, participant_age: "100" }).ok).toBe(false);
  });

  it("consentimento é obrigatório", () => {
    const result = checkLeadForm({ ...valid, consent: undefined });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    if (!result.ok && result.reason === "invalid") expect(result.errors.consent).toBeTruthy();
  });

  it("para quem é a aula é obrigatório", () => {
    const result = checkLeadForm({ ...valid, for_minor: undefined });
    if (!result.ok && result.reason === "invalid") expect(result.errors.for_minor).toBeTruthy();
    else throw new Error("deveria recusar");
  });

  it("mensagem até 500 e turma só por id válido", () => {
    expect(checkLeadForm({ ...valid, message: "a".repeat(500) }).ok).toBe(true);
    expect(checkLeadForm({ ...valid, message: "a".repeat(501) }).ok).toBe(false);
    expect(checkLeadForm({ ...valid, class_id: "nao-e-uuid" }).ok).toBe(false);
    expect(checkLeadForm({ ...valid, class_id: "11111111-1111-4111-8111-111111111111" }).ok).toBe(
      true,
    );
    expect(checkLeadForm({ ...valid, preferred_period: "madrugada" }).ok).toBe(false);
    expect(checkLeadForm({ ...valid, preferred_period: "evening" }).ok).toBe(true);
  });

  it("nome vazio e nome com uma letra têm mensagens próprias", () => {
    const empty = checkLeadForm({ ...valid, full_name: " " });
    const one = checkLeadForm({ ...valid, full_name: "M" });
    expect(!empty.ok && empty.reason === "invalid" && empty.errors.full_name).toBe(
      "Escreva o seu nome.",
    );
    expect(!one.ok && one.reason === "invalid" && one.errors.full_name).toBe(
      "Escreva o nome completo.",
    );
  });

  describe("correção na hora (remainingErrors)", () => {
    it("o erro do campo corrigido some; os outros ficam", () => {
      const errors = { full_name: "Escreva o seu nome.", participant_age: "Informe a idade." };
      expect(remainingErrors(errors, { ...valid, participant_age: "" })).toEqual({
        participant_age: expect.any(String),
      });
    });

    it("o telefone vazio deixa de ser erro quando o e-mail é preenchido", () => {
      const errors = { phone: "Deixe um telefone ou um e-mail para a academia falar com você." };
      expect(remainingErrors(errors, { ...valid, phone: "", email: "" })).toEqual(errors);
      expect(
        remainingErrors(errors, { ...valid, phone: "", email: "maria@beltflow.test" }),
      ).toEqual({});
    });

    it("nenhum erro novo aparece antes de enviar, e a mensagem acompanha o valor", () => {
      expect(remainingErrors({}, { ...valid, full_name: "" })).toEqual({});
      expect(
        remainingErrors({ full_name: "Escreva o seu nome." }, { ...valid, full_name: "M" }),
      ).toEqual({ full_name: "Escreva o nome completo." });
    });
  });

  describe("menor de idade (S6)", () => {
    it('"para mim" com menos de 18 não envia', () => {
      expect(checkLeadForm({ ...valid, participant_age: "17" })).toEqual({
        ok: false,
        reason: "minor_self",
      });
      expect(isMinorSelf("self", "17")).toBe(true);
      expect(isMinorSelf("self", "18")).toBe(false);
      expect(isMinorSelf("child", "8")).toBe(false);
    });

    it('"para meu filho" pede só o primeiro nome e a idade da criança', () => {
      const ok = checkLeadForm({
        ...valid,
        for_minor: "child",
        participant_first_name: "Ana",
        participant_age: "8",
      });
      expect(ok.ok).toBe(true);
      const missing = checkLeadForm({ ...valid, for_minor: "child", participant_age: "8" });
      if (!missing.ok && missing.reason === "invalid")
        expect(missing.errors.participant_first_name).toMatch(/primeiro nome/);
      else throw new Error("deveria recusar");
      expect(
        checkLeadForm({
          ...valid,
          for_minor: "child",
          participant_first_name: "Ana 2",
          participant_age: "8",
        }).ok,
      ).toBe(false);
    });

    it('"para meu filho" com 18 ou mais: a própria pessoa preenche', () => {
      const result = checkLeadForm({
        ...valid,
        for_minor: "child",
        participant_first_name: "Ana",
        participant_age: "19",
      });
      if (!result.ok && result.reason === "invalid")
        expect(result.errors.participant_age).toMatch(/própria pessoa/);
      else throw new Error("deveria recusar");
    });

    it('"para mim" ignora o primeiro nome da criança', () => {
      const result = checkLeadForm({ ...valid, participant_first_name: "Ana" });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.values.participant_first_name).toBeUndefined();
    });
  });
});

describe("resposta da rota", () => {
  const slug = "academia-demo";
  const base = "http://localhost:3000";

  it("JSON de sucesso vai ao /obrigado desta academia", () => {
    expect(
      interpretLeadResponse({
        slug,
        status: 200,
        url: `${base}/a/${slug}/interesse`,
        json: { ok: true, redirect: "https://evil.test" },
      }),
    ).toEqual({
      kind: "success",
      href: `/a/${slug}/obrigado`,
    });
  });

  it("JSON de erro usa só códigos conhecidos", () => {
    expect(
      interpretLeadResponse({ slug, status: 429, url: "", json: { ok: false, error: "limite" } }),
    ).toEqual({ kind: "error", code: "limite" });
    expect(
      interpretLeadResponse({ slug, status: 400, url: "", json: { ok: false, error: "<b>x</b>" } }),
    ).toEqual({ kind: "error", code: "falha" });
  });

  it("redirecionamento seguido pelo fetch", () => {
    expect(interpretLeadResponse({ slug, status: 200, url: `${base}/a/${slug}/obrigado` })).toEqual(
      { kind: "success", href: `/a/${slug}/obrigado` },
    );
    expect(
      interpretLeadResponse({ slug, status: 200, url: `${base}/a/${slug}?erro=menor#agendar` }),
    ).toEqual({ kind: "error", code: "menor" });
    expect(interpretLeadResponse({ slug, status: 200, url: `${base}/a/outra/obrigado` })).toEqual({
      kind: "error",
      code: "falha",
    });
  });

  it("429 sem corpo é o limite; o resto é falha", () => {
    expect(interpretLeadResponse({ slug, status: 429, url: "" })).toEqual({
      kind: "error",
      code: "limite",
    });
    expect(interpretLeadResponse({ slug, status: 403, url: "" })).toEqual({
      kind: "error",
      code: "falha",
    });
  });

  it("?erro= da página: só códigos conhecidos, nunca o texto recebido", () => {
    expect(leadErrorCode(undefined)).toBeNull();
    expect(leadErrorCode("dados")).toBe("dados");
    expect(leadErrorCode(["limite", "x"])).toBe("limite");
    expect(leadErrorCode("<script>")).toBe("falha");
    for (const code of LEAD_ERROR_CODES) expect(LEAD_ERROR_MESSAGES[code]).toBeTruthy();
    expect(LEAD_ERROR_MESSAGES.limite).toBe(
      "Muitas tentativas agora. Tente de novo mais tarde ou chame a academia no WhatsApp.",
    );
  });
});

describe("textos provisórios (legal.ts)", () => {
  it("versões fixadas no contrato", () => {
    expect(SITE_PRIVACY_VERSION).toBe("2026-12-site-provisorio-2");
    expect(SITE_CONSENT_VERSION).toBe(SITE_PRIVACY_VERSION);
    expect(SITE_CONSENT_TEXT).toBe(
      "Li o aviso de privacidade e aceito ser contatado pela academia sobre a aula experimental.",
    );
  });

  it("o aviso diz quem é a controladora, para que serve, o prazo e como pedir exclusão", () => {
    const text = sitePrivacyNotice({ academyName: "Academia Demo", whatsapp: "5511912345678" })
      .flatMap((s) => [s.title, ...s.paragraphs])
      .join("\n");
    expect(text).toContain("Academia Demo");
    expect(text).toMatch(/controladora/);
    expect(text).toMatch(/aula experimental/);
    expect(text).toMatch(/180 dias/);
    expect(text).toMatch(/apagar/);
    expect(text).toMatch(/contatos abaixo/);
    expect(text).not.toMatch(/cookies? (de|para) (propaganda|rastreamento) são usados/);
  });

  it("sem contatos, não aponta para contatos que não existem", () => {
    const text = sitePrivacyNotice({ academyName: "Academia Demo" })
      .flatMap((s) => s.paragraphs)
      .join("\n");
    expect(text).not.toMatch(/contatos abaixo/);
    expect(text).toMatch(/na própria academia/);
  });
});

describe("correção na hora com “para mim” e menos de 18", () => {
  it("a idade corrigida sai dos erros; o aviso do menor fica à parte", () => {
    const errors = { participant_age: "Informe a idade, de 3 a 99 anos." };
    expect(
      remainingErrors(errors, {
        full_name: "Maria Fictícia",
        phone: "(11) 91234-5678",
        for_minor: "self",
        participant_age: "15",
        consent: "on",
      }),
    ).toEqual({});
  });
});
