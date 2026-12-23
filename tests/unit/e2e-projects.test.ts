import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import config from "../../playwright.config";

// Revisão geral antes do piloto (22/12/2026): o billing-mobile.spec.ts se pula fora do celular e tinha
// ficado fora do testMatch do projeto "mobile". Nunca rodou, e a suíte saía verde. Este teste cruza o
// playwright.config.ts de verdade com os specs: cada um tem de ser escolhido onde ele não se pula.

const DIR = join(__dirname, "..", "e2e");

function matches(pattern: unknown, path: string): boolean {
  if (!(pattern instanceof RegExp)) throw new Error("playwright.config.ts: use uma RegExp só.");
  return pattern.test(path);
}

/** Os projetos que escolhem o arquivo, como o Playwright faz com testMatch e testIgnore. */
function projectsOf(path: string) {
  return (config.projects ?? [])
    .filter(({ testMatch }) => testMatch === undefined || matches(testMatch, path))
    .filter(({ testIgnore }) => testIgnore === undefined || !matches(testIgnore, path))
    .map(({ name }) => name);
}

const specs = readdirSync(DIR)
  .filter((file) => file.endsWith(".spec.ts"))
  .map((file) => {
    const source = readFileSync(join(DIR, file), "utf8");
    return {
      file,
      projects: projectsOf(join(DIR, file)),
      phoneOnly: source.includes("({ isMobile }) => !isMobile"),
      desktopOnly: source.includes("({ isMobile }) => isMobile"),
    };
  });
const filesWhere = (wrong: (spec: (typeof specs)[number]) => boolean) =>
  specs.filter(wrong).map(({ file }) => file);

describe("todo spec de tests/e2e roda em algum projeto", () => {
  it("a leitura achou os specs, e o das Assinaturas no celular é do mobile", () => {
    expect(specs.find(({ file }) => file === "billing-mobile.spec.ts")).toEqual({
      file: "billing-mobile.spec.ts",
      projects: ["mobile"],
      phoneOnly: true,
      desktopOnly: false,
    });
  });

  it("nenhum spec fica sem projeto", () => {
    expect(filesWhere(({ projects }) => projects.length === 0)).toEqual([]);
  });

  it('quem se pula fora do celular está no "mobile"', () => {
    expect(filesWhere((spec) => spec.phoneOnly && !spec.projects.includes("mobile"))).toEqual([]);
  });

  it('quem se pula no celular está no "desktop"', () => {
    expect(filesWhere((spec) => spec.desktopOnly && !spec.projects.includes("desktop"))).toEqual(
      [],
    );
  });

  it('arquivo "-mobile" que se pula fora do celular não entra no "desktop"', () => {
    expect(
      filesWhere(
        ({ file, phoneOnly, projects }) =>
          file.includes("-mobile") && phoneOnly && projects.includes("desktop"),
      ),
    ).toEqual([]);
  });
});

describe("o servidor de cada rodada", () => {
  it("ninguém reaproveita o servidor que outra rodada abriu e vai fechar", () => {
    // Reaproveitado, ele sumia no meio da segunda rodada: conexão recusada em todos os testes seguintes.
    expect(config.webServer).toMatchObject({ reuseExistingServer: false });
  });
});
