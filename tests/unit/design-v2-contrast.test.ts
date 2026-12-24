import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";
import { THEME_COLOR, THEMES } from "@/lib/theme";

import { contrast, token } from "./theme-tokens";

// Design v2 (docs/design/DESIGN_V2.md): laranja #E45735 na ação principal; destaque, painel de entrada
// e item ativo claros (v2 "claro", 19/12/2026), com o azul-marinho só nos acentos pequenos.
// Branco sobre #E45735 dá 3,68:1: só passa como texto grande (WCAG AA 3:1, a partir de 18,66 px em
// negrito). O botão "action" precisa então de texto de pelo menos 18,66 px em negrito, e o hover
// (#C94A26) e o laranja de texto (--action-ink) passam como texto normal (4,5:1). As cores vêm de
// src/app/globals.css, na versão Claro.

describe("design v2: contraste dos tokens novos (versão Claro)", () => {
  it("a ação principal é o laranja #E45735 da paleta do Beltinho", () => {
    expect(token("action").toLowerCase()).toBe("#e45735");
  });

  it("branco sobre o laranja passa como texto grande, e o botão usa texto grande em negrito", () => {
    const ratio = contrast(token("action-foreground"), token("action"));
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeLessThan(4.5); // por isso o texto grande: se um dia passar, revise o botão
    const classes = buttonVariants({ variant: "action" });
    const size = /text-\[(\d+(?:\.\d+)?)rem\]/.exec(classes)?.[1];
    expect(size, "o botão action precisa declarar o tamanho do texto").toBeDefined();
    expect(Number(size) * 16).toBeGreaterThanOrEqual(18.66);
    expect(classes).toContain("font-bold");
  });

  it("o hover do laranja e o laranja de texto passam como texto normal", () => {
    expect(contrast(token("action-foreground"), token("action-hover"))).toBeGreaterThanOrEqual(4.5);
    for (const surface of [token("card"), token("background"), token("action-soft")]) {
      expect(contrast(token("action-ink"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("o cartão de destaque claro: tinta, cinza e rótulo passam no ponto mais escuro do degradê", () => {
    const surfaces = [token("highlight"), token("highlight-tint")];
    for (const surface of surfaces) {
      expect(contrast(token("foreground"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("muted-foreground"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("brand"), surface)).toBeGreaterThanOrEqual(4.5); // rótulo
    }
  });

  it("o tom laranja claro: tinta, cinza e o rótulo laranja escuro passam no laranja suave", () => {
    for (const surface of [token("highlight"), token("highlight-warm")]) {
      expect(contrast(token("foreground"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("muted-foreground"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("action-ink"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("o botão azul-marinho do destaque: branco passa no azul tatame e no hover mais fundo", () => {
    expect(contrast("#ffffff", token("brand"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", token("navy-deep"))).toBeGreaterThanOrEqual(4.5);
  });

  it("o item ativo da barra lateral é claro e passa como texto normal", () => {
    expect(token("sidebar-active").toLowerCase()).not.toBe(token("brand").toLowerCase());
    expect(
      contrast(token("sidebar-active-foreground"), token("sidebar-active")),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("o verde de presença e pago passa no branco e no fundo suave", () => {
    for (const surface of [token("card"), token("success-soft")]) {
      expect(contrast(token("success"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// Sprint 13: as mesmas peças têm de dar para ler nas três versões. Medido nas telas em 22/12/2026 com o
// axe-core: branco sobre o azul claro dava 2,13:1, e as medalhas, 1,05:1.
describe.each(THEMES)("versão %s: todo texto passa como texto normal (4,5:1)", (theme) => {
  const t = (name: string) => token(name, theme);
  const PAIRS: [text: string, surfaces: string[]][] = [
    [
      "foreground",
      [
        "background",
        "card",
        "popover",
        "muted",
        "sidebar",
        "highlight",
        "highlight-tint",
        "highlight-warm",
      ],
    ],
    ["foreground", ["brand-soft", "action-soft", "success-soft", "warning-soft", "info-soft"]],
    [
      "muted-foreground",
      ["background", "card", "muted", "sidebar", "highlight", "highlight-tint", "highlight-warm"],
    ],
    ["brand", ["background", "card", "brand-soft", "highlight", "highlight-tint"]],
    ["primary-foreground", ["primary", "brand"]],
    ["sidebar-active-foreground", ["sidebar-active"]],
    ["action-ink", ["background", "card", "action-soft", "highlight-warm"]],
    ["success", ["background", "card", "success-soft"]],
    ["warning", ["background", "card"]],
    ["info", ["background", "card", "info-soft"]],
    ["destructive", ["background", "card"]],
  ];
  for (const [text, surfaces] of PAIRS) {
    it(`${text} sobre ${surfaces.join(", ")}`, () => {
      const failing = surfaces
        .map((surface) => [surface, contrast(t(text), t(surface))] as const)
        .filter(([, ratio]) => ratio < 4.5);
      expect(failing).toEqual([]);
    });
  }

  it("a cor da barra do navegador é a do fundo", () => {
    expect(THEME_COLOR[theme]).toBe(t("background"));
  });
});

describe("versões de fundo escuro", () => {
  it("a medalha tem fundo escuro no tema escuro", () => {
    const pills = readFileSync(
      path.join(process.cwd(), "src/components/championships/pills.tsx"),
      "utf8",
    );
    const backgrounds = [...pills.matchAll(/dark:bg-\[(#[0-9A-F]{6})\]/gi)].map((m) => m[1]!);
    expect(backgrounds).toHaveLength(3);
    for (const background of backgrounds) {
      for (const theme of ["dark", "blue"] as const) {
        expect(contrast(token("foreground", theme), background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("versão Claro: cartão branco sobre página branca", () => {
  it("todo cartão com sombra tem contorno: sem o fundo cinza, só a sombra deixa o topo sumir", () => {
    const root = path.join(process.cwd(), "src");
    const classes = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) =>
        [...readFileSync(path.join(root, file), "utf8").matchAll(/"([^"\n]*)"/g)].map(
          (match) => [file, match[1]!.split(/\s+/)] as const,
        ),
      )
      .filter(([, list]) => list.some((name) => /^([a-z]+:)?shadow-card$/.test(name)));
    expect(classes.length).toBeGreaterThan(20);
    const bare = classes.filter(
      ([, list]) => !list.some((name) => /^([a-z]+:)?ring-1$/.test(name) || name === "border"),
    );
    expect(bare.map(([file, list]) => `${file}: ${list.join(" ").slice(0, 90)}`)).toEqual([]);
  });
});

describe("fundo escuro: a marca fica clara, e o texto sobre ela precisa ser o token", () => {
  it("o botão que escurece para o azul-marinho no hover tem hover próprio no fundo escuro", () => {
    const root = path.join(process.cwd(), "src");
    const lines = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => readFileSync(path.join(root, file), "utf8").split("\n"))
      .filter((line) => /hover:bg-(\(--navy-deep\)|navy-deep)/.test(line));
    expect(lines.length).toBeGreaterThanOrEqual(5);
    expect(lines.filter((line) => !line.includes("dark:hover:bg-brand/85"))).toEqual([]);
  });

  it("nenhuma tela põe branco fixo sobre o azul da marca", () => {
    const files = readdirSync(path.join(process.cwd(), "src"), {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => /\.tsx?$/.test(file));
    const wrong = files.flatMap((file) =>
      readFileSync(path.join(process.cwd(), "src", file), "utf8")
        .split("\n")
        .filter((line) => /bg-brand(?![-\w/])/.test(line) && /text-white/.test(line))
        .map((line) => `${file}: ${line.trim().slice(0, 80)}`),
    );
    expect(wrong).toEqual([]);
  });
});
