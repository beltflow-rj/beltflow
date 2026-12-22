import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Revisão geral antes do piloto (22/12/2026): o 59_cross_academy_writers.sql exige, no catálogo, que toda
// função que grava tenha o teste com gente de outra academia, e guarda a lista das que já têm em outro
// arquivo. O banco não vê arquivos: aqui a lista é conferida com eles (existem e chamam a função). Que a
// recusa funciona, quem prova são as sabotagens.

const DIR = join(__dirname, "..", "..", "supabase", "tests", "database");
/** O SQL sem os comentários: uma chamada comentada não testa nada. */
const sql = (file: string) => readFileSync(join(DIR, `${file}.sql`), "utf8").replace(/--.*$/gm, "");

const list = /insert into tested_elsewhere values([^;]*);/.exec(sql("59_cross_academy_writers"));
const rows = [...(list?.[1] ?? "").matchAll(/\('(\w+)', '(\w+)'\)/g)].map(
  ([, fn = "", file = ""]) => ({
    fn,
    file,
  }),
);

describe('lista "já testada em" do 59_cross_academy_writers.sql', () => {
  it("foi lida inteira", () => {
    expect(rows.length).toBeGreaterThan(60);
    expect(rows.length).toBe(list?.[1]?.match(/\(/g)?.length);
  });

  it("cada arquivo citado existe e chama a função", () => {
    const wrong = rows.filter(
      ({ fn, file }) =>
        !existsSync(join(DIR, `${file}.sql`)) || !sql(file).includes(`public.${fn}(`),
    );
    expect(wrong).toEqual([]);
  });
});
