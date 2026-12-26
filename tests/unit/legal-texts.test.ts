import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  PORTAL_TERMS,
  PORTAL_TERMS_EARLIER_VERSIONS,
  PORTAL_TERMS_VERSION,
  PORTAL_TERMS_VERSION_LABEL,
} from "@/components/portal/terms";
import { PORTAL_TABS } from "@/components/portal/view";
import { COMPANY_PRIVACY, COMPANY_PRIVACY_VERSION } from "@/components/sales/privacy";
import {
  SITE_CONSENT_TEXT,
  SITE_PRIVACY_VERSION,
  sitePrivacyNotice,
} from "@/components/site/legal";
import {
  DATA_NOTICE_TEXT,
  DATA_NOTICE_VERSION,
  DATA_NOTICES,
  dataNoticeText,
} from "@/lib/students/domain";

// O banco guarda só o NOME da versão que a pessoa leu (aceite do portal, ciência do cadastro, pedido
// pelo site). Se o texto muda e a versão fica, ninguém mais sabe o que ela leu. Este teste guarda o
// resumo de cada texto: mudou uma palavra, falha. O conserto é uma versão nova, com o resumo novo
// nesta lista; o resumo de versão antiga não se troca.
const digest = (text: unknown) =>
  createHash("sha256").update(JSON.stringify(text)).digest("hex").slice(0, 16);

describe("texto legal publicado não muda sem versão nova", () => {
  it("portal: cada versão continua com o texto que alguém aceitou", () => {
    expect(
      Object.fromEntries(Object.entries(PORTAL_TERMS).map(([v, terms]) => [v, digest(terms)])),
    ).toEqual({
      "2026-12-portal-provisorio-2": "2b85b3fa64c9eb77",
      "2026-12-portal-provisorio-3": "7b9875da904f5892",
      "2026-12-portal-provisorio-4": "5b8a8efcdd0c8d1f",
      "2026-12-portal-provisorio-5": "2e04d0eab97bd0fc",
    });
  });

  it("cadastro do aluno: cada versão da ciência continua com o texto que alguém confirmou", () => {
    expect(
      Object.fromEntries(Object.entries(DATA_NOTICES).map(([v, text]) => [v, digest(text)])),
    ).toEqual({
      "2026-12-provisorio": "baf4799385c08954",
      "2026-12-provisorio-2": "839b93249a4b665e",
    });
    // A ficha mostra o texto de qualquer versão gravada, não só o da versão em vigor.
    expect(Object.keys(DATA_NOTICES)[0]).toBe(DATA_NOTICE_VERSION);
    expect(DATA_NOTICE_TEXT).toBe(dataNoticeText(DATA_NOTICE_VERSION));
    expect(dataNoticeText("2026-12-provisorio")).toMatch(/graduação e cobrança\.$/);
    expect(dataNoticeText("toString")).toBeNull();
  });

  it("site da academia: o aviso de privacidade e o consentimento em vigor", () => {
    const contacts = { academyName: "Academia" };
    const text = [
      SITE_CONSENT_TEXT,
      sitePrivacyNotice(contacts),
      sitePrivacyNotice({ ...contacts, contactEmail: "contato@academia.test" }),
    ];
    expect({ [SITE_PRIVACY_VERSION]: digest(text) }).toEqual({
      "2026-12-site-provisorio-2": "b308228403033e1d",
    });
  });
});

describe("política de privacidade da BeltFlow", () => {
  it("o texto em vigor é o desta versão", () => {
    expect({ [COMPANY_PRIVACY_VERSION]: digest(COMPANY_PRIVACY) }).toEqual({
      "2026-12-beltflow-rascunho-1": "938b65b2b84e348d",
    });
  });
});

describe("termos do portal", () => {
  const current = PORTAL_TERMS[PORTAL_TERMS_VERSION];

  it("a versão em vigor é a mais nova, e as outras continuam à vista", () => {
    const versions = Object.keys(PORTAL_TERMS);
    expect(versions[0]).toBe(PORTAL_TERMS_VERSION);
    expect(PORTAL_TERMS_EARLIER_VERSIONS).toEqual(versions.slice(1));
    // Na tela só aparece a versão em palavras: duas iguais não se distinguem.
    expect(PORTAL_TERMS_VERSION_LABEL).toBe(current.label);
    expect(new Set(Object.values(PORTAL_TERMS).map((terms) => terms.label)).size).toBe(
      versions.length,
    );
  });

  it("falam de tudo o que o portal mostra", () => {
    const text = current.termsOfUse.paragraphs.join(" ").toLowerCase();
    const tabs = PORTAL_TABS.filter((tab) => tab.segment !== "").map((tab) =>
      tab.label.toLowerCase(),
    );
    expect(tabs).toContain("campeonatos");
    expect(tabs.filter((tab) => !text.includes(tab))).toEqual([]);
    // Não é aba, mas o portal mostra (Sprint 14).
    expect(text).toContain("recados");
  });

  it("não prometem avisar de mudança: o app não avisa", () => {
    expect(JSON.stringify(current)).not.toMatch(/avisaremos|vamos avisar|será avisad/i);
  });

  it("dizem com quem falar para ver, corrigir ou apagar os dados", () => {
    expect(current.privacyPolicy.paragraphs.join(" ")).toMatch(/exclusão .*fale com a academia/);
  });
});
