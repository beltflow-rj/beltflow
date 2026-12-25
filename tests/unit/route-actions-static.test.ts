import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { reach } from "./support/import-graph";

// Um route.ts não pode alcançar um arquivo "use server". O Next registra a rota como dona das ações dele: a ação que
// sai com a pessoa já em outra tela (a de antes demorou) é entregue ao primeiro dono, em ordem alfabética, e o route.ts
// não sabe responder. Ela se perde calada: "Não houve aula" ficou sem registro, e nenhuma tela disse. O miolo que a rota
// usa mora num arquivo só de servidor (src/features/attendance/roll-requests.ts), e a ação o embrulha.

/** As rotas sem tela: os route.ts e os arquivos especiais que o Next também serve assim. */
const HANDLER =
  /(^|\/)(route|manifest|sitemap|robots|icon|apple-icon|opengraph-image|twitter-image)\.tsx?$/;
const handlers = readdirSync("src/app", { recursive: true, encoding: "utf8" })
  .map((path) => `src/app/${path.replaceAll("\\", "/")}`)
  .filter((path) => HANDLER.test(path));

/** Os arquivos com ações que `entry` alcança: a diretiva no alto do arquivo ou dentro de uma função. */
const actionFiles = (entry: string) =>
  reach(entry, { lazy: true }).files.filter((path) =>
    /^\s*["']use server["'];?\s*$/m.test(readFileSync(path, "utf8")),
  );

describe("rotas sem tela e as Server Actions", () => {
  it("as páginas da chamada chegam às ações: o caminho é seguido de verdade", () => {
    expect(actionFiles("src/app/app/[academySlug]/attendance/page.tsx")).toContain(
      "src/features/attendance/actions.ts",
    );
    expect(handlers).toContain("src/app/app/[academySlug]/attendance/[sessionId]/close/route.ts");
  });

  it.each(handlers)("%s não alcança um arquivo de ações", (path) => {
    expect(actionFiles(path)).toEqual([]);
  });
});
