import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 08b, critério C2: o app nunca busca o site oficial do evento. O link só é conferido no
// formato (isSafeOfficialUrl) e aberto pela pessoa numa aba nova. Teste estático: nenhum arquivo
// do app que trate de campeonatos ou do link oficial faz requisição de rede (fetch, axios,
// XMLHttpRequest, http/https do Node, undici) nem tem rota que sirva de proxy para o link.

const ROOT = join(__dirname, "..", "..");
const SRC = join(ROOT, "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f));
const rel = (f: string) => relative(ROOT, f).replace(/\\/g, "/");

/** Arquivos que tratam de campeonatos ou do link oficial. */
const championshipFiles = files.filter((f) => {
  const path = rel(f);
  if (/championship|competition/i.test(path)) return true;
  const source = readFileSync(f, "utf8");
  return /official_?url|officialUrl|portalCompetitions|portal_competitions/.test(source);
});

const NETWORK = [
  /\bfetch\s*\(/,
  /\baxios\b/,
  /XMLHttpRequest/,
  /from\s+["']node:https?["']/,
  /require\(["'](node:)?https?["']\)/,
  /from\s+["']undici["']/,
  /\bnew\s+WebSocket\b/,
  /navigator\.sendBeacon/,
];

describe("C2: nada no app busca o link oficial", () => {
  it("os arquivos dos campeonatos existem (o teste olha algo de verdade)", () => {
    const paths = championshipFiles.map(rel);
    expect(paths).toContain("src/lib/championships/domain.ts");
    expect(paths).toContain("src/lib/data/championships.ts");
    expect(paths).toContain("src/features/championships/actions.ts");
  });

  it.each(championshipFiles.map((f) => [rel(f), f]))("%s não faz requisição de rede", (_p, f) => {
    const source = readFileSync(f, "utf8");
    for (const pattern of NETWORK) expect(source, String(pattern)).not.toMatch(pattern);
  });

  it("nenhuma rota (route.ts) de campeonatos", () => {
    const routes = files
      .map(rel)
      .filter((p) => /championship|competition/i.test(p) && /\/route\.tsx?$/.test(p));
    expect(routes).toEqual([]);
  });
});
