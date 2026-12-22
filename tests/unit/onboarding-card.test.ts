import { existsSync } from "node:fs";

import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Revisão antes do piloto (D3): os textos e os caminhos dos "Primeiros passos". O passo dos dados da
// academia só fica marcado com telefone, cidade e UF (public.academy_onboarding), e o do primeiro
// aluno oferece o cadastro e a planilha.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { OnboardingCard } = await import("@/components/onboarding/onboarding-card");
const { ONBOARDING_STEP_KEYS, ONBOARDING_STEP_LABELS, onboardingStepHref } =
  await import("@/lib/data/onboarding");
const { can } = await import("@/lib/permissions/roles");

type StepKey = (typeof ONBOARDING_STEP_KEYS)[number];
type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];

function render(
  done: StepKey[] = [],
  kind: ProviderProps["kind"] = null,
  canSaveRules = true,
): string {
  const card = createElement(OnboardingCard, {
    slug: "academia-demo",
    onboarding: {
      steps: ONBOARDING_STEP_KEYS.map((step) => ({
        step,
        label: ONBOARDING_STEP_LABELS[step],
        done: done.includes(step),
      })),
      doneCount: done.length,
      total: ONBOARDING_STEP_KEYS.length,
      dismissed: false,
    },
    canSaveRules,
    dismiss: null,
  });
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, card),
  );
}

/** O pedaço da lista de um passo. */
function item(html: string, step: StepKey): string {
  const match = new RegExp(`<li data-onboarding-step="${step}".*?</li>`, "s").exec(html);
  if (!match) throw new Error(`passo ${step} não encontrado`);
  return match[0];
}

/** Os links do pedaço, com o texto que o leitor de tela lê. */
const links = (html: string) =>
  [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((m) => ({
    href: m[1],
    text: (m[2] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  }));

const REGISTER = "/app/academia-demo/students/new";
const IMPORT = "/app/academia-demo/students/import";

describe("Primeiros passos", () => {
  it("os dados da academia pedem os três campos que o banco exige", () => {
    const text = links(item(render(), "academy_profile"))[0]?.text;
    expect(text).toContain("Telefone, cidade e UF");
  });

  it("equipe: a dica diz que o passo espera o aceite do convite", () => {
    expect(links(item(render(), "team_member"))[0]?.text).toContain(
      "Fica feito quando a pessoa aceita o convite.",
    );
  });

  it("critérios: o administrador lê que quem salva é o dono; o dono, não", () => {
    const text = (canSaveRules: boolean) =>
      links(item(render([], null, canSaveRules), "graduation_rules"))[0]?.text;
    expect(can.manageGraduationRules("owner")).toBe(true);
    expect(can.manageGraduationRules("admin")).toBe(false);
    expect(text(false)).toContain("Quem salva é o dono.");
    expect(text(true)).not.toContain("dono");
  });

  it("primeiro aluno: o cadastro e a planilha, em dois links separados", () => {
    const step = item(render(), "first_student");
    expect(links(step)).toEqual([
      {
        href: REGISTER,
        text: "Cadastrar o primeiro aluno (por fazer) Um de cada vez, pelo cadastro.",
      },
      {
        href: IMPORT,
        text: "Importar planilha Vários de uma vez, com a planilha que você já usa.",
      },
    ]);
    // Um link nunca fica dentro do outro.
    expect(step).not.toMatch(/<a (?:(?!<\/a>).)*<a /s);
  });

  it("a tela da planilha existe, e quem vê o cartão pode importar", () => {
    expect(existsSync("src/app/app/[academySlug]/students/import/page.tsx")).toBe(true);
    const roles = ["owner", "admin", "instructor", "financial"] as const;
    for (const role of roles)
      if (can.seeOnboarding(role)) expect(can.importStudents(role), role).toBe(true);
  });

  it("academia suspensa ou encerrada: a planilha some, como na lista de alunos", () => {
    for (const kind of ["suspended", "cancelled"] as const)
      expect(links(item(render([], kind), "first_student")).map((l) => l.href)).toEqual([REGISTER]);
  });

  it("passo feito: um link só, sem a planilha", () => {
    const step = item(render(["first_student"]), "first_student");
    expect(step).toContain('data-done="true"');
    expect(links(step)).toEqual([
      { href: REGISTER, text: "Cadastrar o primeiro aluno (feito) Feito." },
    ]);
  });

  it("os outros passos continuam com um link, para a mesma tela de antes", () => {
    const html = render();
    expect(html.match(/data-onboarding-step=/g)).toHaveLength(6);
    for (const step of ONBOARDING_STEP_KEYS) {
      if (step === "first_student") continue;
      expect(links(item(html, step)).map((l) => l.href)).toEqual([
        onboardingStepHref("academia-demo", step),
      ]);
    }
  });
});
