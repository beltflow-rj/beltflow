import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

/** Uma linha posta no meio de outra quebra a tabela sem aviso nenhum, e o advogado leria o dado errado. */
it("no inventário de dados, toda linha de tabela tem as colunas do cabeçalho dela", () => {
  const lines = readFileSync(join(process.cwd(), "docs/legal/DATA_INVENTORY.md"), "utf8").split(
    /\r?\n/,
  );
  let columns = 0;
  const broken: string[] = [];
  lines.forEach((line, i) => {
    if (!line.startsWith("|")) return void (columns = 0);
    const cells = line.replaceAll("\\|", "").split("|").length;
    columns ||= cells;
    if (cells !== columns) broken.push(`${i + 1}: ${line.slice(0, 60)}`);
  });
  expect(broken).toEqual([]);
});
