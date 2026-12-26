import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { ALONE, OWN, splitSpecs } from "../../scripts/lib/e2e-groups.mjs";

// scripts/e2e-groups.mjs divide a suíte do navegador. Que cada spec tem um projeto no Playwright é o e2e-projects.test.ts.

const specs = readdirSync("tests/e2e").filter((file) => file.endsWith(".spec.ts"));

describe("os grupos da suíte do navegador", () => {
  const groups = splitSpecs(specs);

  it("cada spec roda uma vez só, em um dos três", () => {
    const run = [...groups.own, ...groups.demo, ...groups.alone];
    expect(run.toSorted()).toEqual(specs.toSorted());
  });

  it("os nomes das listas existem", () => {
    expect([...OWN, ...ALONE].filter((file) => !specs.includes(file))).toEqual([]);
  });

  it("quem publica contrato roda sozinho", () => {
    const publishers = specs.filter((file) =>
      /publish_platform_contract|platform_contract_versions/.test(
        readFileSync(`tests/e2e/${file}`, "utf8"),
      ),
    );
    expect(publishers).toEqual(["contract.spec.ts"]);
    expect(groups.alone).toEqual(publishers);
  });

  it("o que roda sozinho espera os outros dois terminarem", () => {
    const script = readFileSync("scripts/e2e-groups.mjs", "utf8");
    const pair = script.indexOf(
      'await Promise.all([run("propria", groups.own), run("demo", groups.demo)])',
    );
    expect(pair).toBeGreaterThan(0);
    expect(script.indexOf("groups.alone")).toBeGreaterThan(pair);
  });

  it("no GitHub, a suíte inteira roda: as quatro partes, cada uma com o próprio banco, e um spec por vez", () => {
    const workflow = readFileSync(".github/workflows/browser.yml", "utf8");
    const shards = [...workflow.matchAll(/--shard=(\d)\/(\d)/g)].map((m) => `${m[1]}/${m[2]}`);
    expect(shards).toEqual(["1/4", "2/4", "3/4", "4/4"]);
    expect(workflow).toContain("npx playwright test ${{ matrix.args }}");
    expect(readFileSync("playwright.config.ts", "utf8")).toMatch(
      /fullyParallel: false,\s+workers: 1,/,
    );
  });
});
