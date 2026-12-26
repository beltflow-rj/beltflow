import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CertificateRecord } from "@/components/certificates/view";
import { minimal } from "@/lib/certificates/templates/minimal";
import { OFFICIAL_BELT_RULES } from "@/lib/graduation/official-rules";
import { levelsToRows } from "@/lib/graduation/rules-form";
import {
  DEGREE_CERTIFICATE_TEXT,
  graduationNoticeText,
  isUncertifiedDegree,
} from "@/lib/graduation/student-view";

// Ensaio do app: o que a tela diz depois de gravar na graduação e nos certificados. Os componentes
// são os reais, montados sem navegador; só as Server Actions são trocadas.

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useSearchParams: () => new URL(window.location.href).searchParams,
}));
vi.mock("@/features/certificates/actions", () => ({
  issueCertificateAction: async () => ({
    status: "success",
    message: "Certificado emitido agora.",
    data: { number: "2026-0002" },
  }),
  revokeCertificateAction: async () => ({ status: "success", message: "Certificado cancelado." }),
}));
vi.mock("@/features/graduation/actions", () => ({
  saveBeltSystemAction: async () => ({ status: "success", message: "Critérios salvos." }),
}));

const { CertificateStep } = await import("@/components/certificates/certificate-step");
const { TemplateThumbnail } = await import("@/components/certificates/template-thumbnail");
const { GraduationNotice } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/graduation-notice");
const { BeltSystemForm } =
  await import("../../src/app/app/[academySlug]/graduation/rules/belt-system-form");
const { TRACK_TITLES } =
  await import("../../src/app/app/[academySlug]/graduation/rules/rules-parts");

type El = { localName: string; textContent: string };
let box: { all: () => El[]; textContent: string };
let root: Root | null = null;

async function mount(node: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () => root!.render(node));
}
async function click(label: string) {
  const el = box.all().find((e) => e.localName === "button" && e.textContent.startsWith(label));
  if (!el) throw new Error(`sem o botão ${label}`);
  await act(async () => void props(el).onClick({}));
}
const form = () => props(box.all().find((e) => e.localName === "form"));

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("certificado: um aviso por vez, o do certificado que está na tela", () => {
  const record = (n: number, revokedAt: string | null): CertificateRecord => ({
    id: `c${n}`,
    graduationId: "g1",
    number: `2026-000${n}`,
    issuedBy: "u1",
    issuedAt: "2026-12-24T12:00:00Z",
    revokedAt,
    revocationReason: revokedAt ? "Nome errado." : null,
  });
  const step = (active: CertificateRecord | null, revoked: CertificateRecord[]) =>
    createElement(CertificateStep, {
      slug: "academia-demo",
      graduationId: "g1",
      studentLabel: "10/12/2026, Azul",
      active,
      revoked,
      timeZone: "America/Sao_Paulo",
      canIssue: true,
      canRevoke: active !== null,
    });
  const send = () => act(async () => startTransition(() => form().action(new FormData())));
  const show = (active: CertificateRecord | null, revoked: CertificateRecord[]) =>
    act(async () => root!.render(step(active, revoked)));

  it("cancelar, emitir outro e cancelar de novo", async () => {
    const cancelled = record(1, "2026-12-24T13:00:00Z");
    await mount(step(record(1, null), []));
    await click("Cancelar certificado");
    await send();
    await show(null, [cancelled]);
    expect(box.textContent).toContain("Certificado cancelado.");

    await click("Emitir certificado");
    await send();
    await show(record(2, null), [cancelled]);
    expect(box.textContent).toContain("Certificado emitido agora.");
    expect(box.textContent).not.toContain("Certificado cancelado.");

    await click("Cancelar certificado");
    await send();
    await show(null, [record(2, "2026-12-24T14:00:00Z"), cancelled]);
    expect(box.textContent).toContain("Certificado cancelado.");
    expect(box.textContent).not.toContain("Certificado emitido agora.");
  });
});

describe("aviso depois de aprovar ou de confirmar a faixa", () => {
  it("só diz o que o último registro em vigor confirma", () => {
    const promotion = { kind: "promotion" } as const;
    const start = { kind: "starting_point" } as const;
    expect(graduationNoticeText("aprovada", promotion)).toMatch(/^Graduação aprovada\./);
    expect(graduationNoticeText("aprovada", { kind: "track_change" })).toMatch(/^Graduação/);
    expect(graduationNoticeText("confirmada", start)).toBe("Faixa atual confirmada.");
    // Endereço forjado ou guardado de antes, e a ficha aberta sem o parâmetro.
    expect(graduationNoticeText("aprovada", start)).toBeNull();
    expect(graduationNoticeText("aprovada", null)).toBeNull();
    expect(graduationNoticeText("confirmada", promotion)).toBeNull();
    expect(graduationNoticeText("outra", promotion)).toBeNull();
    expect(graduationNoticeText(undefined, promotion)).toBeNull();
  });

  it("grau aprovado, na academia que só certifica faixa: diz isso, e com quem pedir", () => {
    const at = (belt: "blue" | "white", day: number) => ({
      ...{ kind: "promotion" as const, belt, voidedAt: null },
      approvedAt: `2026-12-${day}T12:00:00Z`,
    });
    const start = at("white", 10);
    const degree = [at("white", 22), start];
    const ASK =
      "Esta academia emite certificado só na troca de faixa. Quem quiser o de grau pede em Fale com a BeltFlow.";
    expect(DEGREE_CERTIFICATE_TEXT).toBe(ASK);
    expect(isUncertifiedDegree(degree[0]!, degree, false)).toBe(true);
    // Trocou de faixa, a academia já emite nos graus, ou não deu para saber: nada.
    expect(isUncertifiedDegree(at("blue", 22), [at("blue", 22), start], false)).toBe(false);
    expect(isUncertifiedDegree(degree[0]!, degree, true)).toBe(false);
    expect(isUncertifiedDegree(degree[0]!, degree, null)).toBe(false);
    expect(isUncertifiedDegree(null, [], false)).toBe(false);
  });

  it("recebe o foco e sai do endereço, que continua na seção", async () => {
    const replaceState = vi.fn();
    const before = { ...window.location };
    // O estado do Next no histórico: devolvê-lo mudaria só a barra, e a próxima ação traria o aviso de volta.
    Object.assign(window, { history: { state: { __NA: true }, replaceState } });
    window.location.href =
      "https://localhost/app/academia/students/s1?graduacao=aprovada#graduacao";
    try {
      await mount(createElement(GraduationNotice, { text: "Graduação aprovada." }));
      expect(replaceState).toHaveBeenCalledWith(null, "", "/app/academia/students/s1#graduacao");
      expect(doc.activeElement.getAttribute("role")).toBe("status");
      expect(doc.activeElement.textContent).toBe("Graduação aprovada.");

      // O Voltar do navegador traz a página guardada, com o aviso dentro, mas sem o parâmetro no endereço.
      window.location.href = "https://localhost/app/academia/students/s1#graduacao";
      await act(async () => root!.unmount());
      await mount(createElement(GraduationNotice, { text: "Graduação aprovada." }));
      expect(box.textContent).toBe("");
      expect(replaceState).toHaveBeenCalledTimes(1);
    } finally {
      window.location.href = before.href;
    }
  });
});

describe("critérios", () => {
  it("salvou: o 'Nada foi salvo ainda' da sugestão sai; outra sugestão traz de volta", async () => {
    const levels = OFFICIAL_BELT_RULES.filter((r) => r.track === "kids").map((r) => ({
      id: `kids-${r.belt}`,
      belt: r.belt,
      position: r.position,
      active: true,
      maxDegrees: 3,
      minMonthsInBelt: null,
      degreeMinMonths: null,
      beltMinClasses: null,
      degreeMinClasses: null,
      requireAllDegrees: false,
    }));
    await mount(
      createElement(BeltSystemForm, {
        slug: "academia-demo",
        systemId: "kids",
        track: "kids",
        defaults: { levels: levelsToRows(levels) },
      }),
    );
    await click("Usar a sugestão da IBJJF: quadrimestral");
    expect(box.textContent).toContain("Nada foi salvo ainda");
    await act(async () => void form().onSubmit({ preventDefault() {}, persist() {} }));
    expect(box.textContent).toContain("Critérios salvos.");
    expect(box.textContent).not.toContain("Nada foi salvo ainda");
    await click("Usar a sugestão da IBJJF: trimestral");
    expect(box.textContent).toContain("Sugestão trimestral preenchida. Nada foi salvo ainda");
  });

  it("os títulos concordam com 'trilha'", () => {
    expect(TRACK_TITLES).toEqual({ kids: "Trilha infantil", adults: "Trilha adulta" });
  });
});

it("miniatura do Minimalista: centralizada, como o PDF", () => {
  expect(minimal.layout.align).toBe("center");
  const html = renderToStaticMarkup(
    createElement(TemplateThumbnail, { template: "minimal", color: "#123456" }),
  );
  const centers = [...html.matchAll(/<rect x="([\d.]+)"[^>]*? width="([\d.]+)"/g)].map(
    ([, x, width]) => Number(x) + Number(width) / 2,
  );
  expect(centers).toHaveLength(5);
  for (const center of centers) expect(center).toBeCloseTo(minimal.layout.cx, 0);
});
