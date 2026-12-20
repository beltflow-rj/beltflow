import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LeadForm } from "@/components/site/lead-form";
import { SITE_CONSENT_VERSION } from "@/components/site/legal";
import { siteContactItems } from "@/components/site/site-parts";
import { SiteSchedule } from "@/components/site/site-schedule";
import { groupSiteSchedule } from "@/components/site/site-view";

const renderForm = (props: Partial<Parameters<typeof LeadForm>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(LeadForm, {
      slug: "academia-demo",
      classOptions: [{ id: "11111111-1111-4111-8111-111111111111", label: "Kids (fictício)" }],
      startedAt: 1766140000000,
      startedSig: "ab".repeat(32),
      ...props,
    }),
  );

/** A tag de abertura do elemento com aquele `name`. */
function tagWithName(html: string, name: string): string {
  const match = new RegExp(`<(input|select|textarea)[^>]*name="${name}"[^>]*>`).exec(html);
  if (!match) throw new Error(`campo ${name} não encontrado`);
  return match[0];
}

describe("LeadForm (HTML do servidor, sem JavaScript)", () => {
  const html = renderForm();

  it("é um formulário nativo que posta para a rota da academia", () => {
    const form = /<form[^>]*>/.exec(html)?.[0] ?? "";
    expect(form).toContain('method="post"');
    expect(form).toContain('action="/a/academia-demo/interesse"');
    // Sem JavaScript, valem as regras nativas do navegador.
    expect(html).not.toMatch(/<form[^>]*novalidate/i);
  });

  it("tem todos os campos combinados", () => {
    for (const name of [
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
    ]) {
      expect(tagWithName(html, name)).toBeTruthy();
    }
  });

  it("consentimento desmarcado, com a versão e o instante da montagem", () => {
    const consent = tagWithName(html, "consent");
    expect(consent).toContain('type="checkbox"');
    expect(consent).not.toContain("checked");
    expect(tagWithName(html, "consent_version")).toContain(`value="${SITE_CONSENT_VERSION}"`);
    expect(tagWithName(html, "started_at")).toContain('value="1766140000000"');
    expect(tagWithName(html, "started_sig")).toContain(`value="${"ab".repeat(32)}"`);
  });

  it("honeypot fora da tela, fora do teclado e escondido do leitor de tela", () => {
    const honeypot = tagWithName(html, "hp_field");
    expect(honeypot).toContain('tabindex="-1"');
    expect(honeypot).toMatch(/autocomplete="off"/i);
    const wrapper = /<div aria-hidden="true"[^>]*>(?:(?!<\/div>).)*name="hp_field"/s.exec(html);
    expect(wrapper?.[0]).toMatch(/-left-\[9999px\]/);
  });

  it("cada campo tem rótulo ligado pelo id", () => {
    for (const name of ["full_name", "phone", "email", "participant_age", "message", "consent"]) {
      const id = /id="([^"]+)"/.exec(tagWithName(html, name))?.[1];
      expect(id, name).toBeTruthy();
      expect(html).toContain(`for="${id}"`);
    }
  });

  it("mensagem com o aviso de saúde e limite de 500", () => {
    expect(tagWithName(html, "message")).toContain('maxLength="500"');
    expect(html).toMatch(/Não escreva dados de saúde/);
  });

  it("link do aviso de privacidade ao lado do consentimento", () => {
    expect(html).toContain('href="/a/academia-demo/privacidade"');
  });

  it("erro vindo da rota (sem JavaScript) aparece como alerta, só pelo código", () => {
    const withError = renderForm({ initialError: "limite" });
    expect(withError).toMatch(/role="alert"/);
    expect(withError).toContain("Muitas tentativas agora.");
  });

  it("sem turmas publicadas, não mostra o campo de turma", () => {
    expect(renderForm({ classOptions: [] })).not.toContain('name="class_id"');
  });
});

describe("SiteSchedule", () => {
  const days = groupSiteSchedule([
    {
      id: "c1",
      name: "Adulto (fictício)",
      audience: "adults",
      minAge: null,
      maxAge: null,
      slots: [
        { weekday: 1, startsAt: "19:00:00", durationMinutes: 90 },
        { weekday: 4, startsAt: "07:00:00", durationMinutes: 60 },
      ],
    },
  ]);

  it("sem JavaScript, mostra todos os dias (as pílulas só aparecem no navegador)", () => {
    const html = renderToStaticMarkup(createElement(SiteSchedule, { days }));
    expect(html).toContain("Segunda-feira");
    expect(html).toContain("Quinta-feira");
    expect(html).toContain("19:00 às 20:30");
    expect(html).not.toContain("aria-pressed");
    expect(html).not.toContain("max-sm:hidden");
  });

  it("sem horários, diz que a grade não foi publicada", () => {
    expect(renderToStaticMarkup(createElement(SiteSchedule, { days: [] }))).toMatch(
      /ainda não foi publicada/,
    );
  });
});

describe("siteContactItems", () => {
  it("monta os links de cada app, sem nada além dos contatos da academia", () => {
    const items = siteContactItems({
      addressLine: "Rua Fictícia, 100",
      city: "Campinas",
      state: "SP",
      whatsapp: "5511912345678",
      instagram: "demo",
      contactEmail: "contato@beltflow.test",
    });
    expect(items.map((i) => [i.key, i.value, i.href])).toEqual([
      ["address", "Rua Fictícia, 100, Campinas/SP", undefined],
      ["whatsapp", "+55 (11) 91234-5678", "https://wa.me/5511912345678"],
      ["instagram", "@demo", "https://www.instagram.com/demo/"],
      ["email", "contato@beltflow.test", "mailto:contato@beltflow.test"],
    ]);
  });

  it("contato ausente não aparece", () => {
    expect(
      siteContactItems({
        addressLine: null,
        city: null,
        state: null,
        whatsapp: null,
        instagram: null,
        contactEmail: null,
      }),
    ).toEqual([]);
  });
});
