import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Toda leitura que conta o total (`count: "exact"`), lida no código. Duas regras, uma de cada lado:
// - `tabela!inner` sem filtro na tabela faz o Postgres cruzar tudo de novo só para contar: logo depois da planilha, o
//   Financeiro passou dos 8 segundos do banco (docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md);
// - filtro na tabela sem `!inner` não tira a linha: ela vem com `tabela: null`, e a tela quebra.
const DATA = path.resolve("src/lib/data");
const TO_ONE =
  "students|classes|guardians|membership_plans|student_subscriptions|class_sessions|invoices";

/** As constantes de colunas do arquivo, com as trocas feitas por `.replace` já aplicadas no texto. */
const constants = (source: string) =>
  new Map(
    [...source.matchAll(/const ([A-Z_]+) =\s*(?:\/\/[^\n]*\s*)*["`]([^"`]*)["`];/g)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  );

/** Cada `.from(...)` do código, até a consulta terminar. */
export function reads(source: string) {
  const known = constants(source);
  return source
    .split(/\.from\(/)
    .slice(1)
    .map((chunk) => {
      const text = chunk.split(/\n\s*(?:const|return|if|let|export|function|\}\s*from) /)[0]!;
      const columns = /\.select\(([\s\S]*?)(?:,\s*\{|\)\s*\n|,?\s*\)\s*\.)/.exec(text)?.[1] ?? "";
      const all = [...columns.matchAll(/[A-Z_]{6,}/g)].map((m) => known.get(m[0]) ?? "").join(" ");
      return { table: /^"(\w+)"/.exec(text)?.[1] ?? "?", text, columns: `${columns} ${all}` };
    });
}

/** Os `!inner` do primeiro nível: um dentro de outro recurso não entra na conta do total. */
function topLevelInner(columns: string) {
  let depth = 0;
  const names: string[] = [];
  for (const [token, name] of columns.matchAll(/(\w+)!inner(?=\()|[()]/g))
    if (token === "(") depth += 1;
    else if (token === ")") depth -= 1;
    else if (depth === 0) names.push(name!);
  return names;
}

/** O que está errado numa leitura; vazio se nada. */
export function problems({ table, text, columns }: ReturnType<typeof reads>[number]) {
  const found: string[] = [];
  const filtered = (name: string) =>
    new RegExp(`\\.(?!select|order)\\w+\\(\\s*"${name}\\.`).test(text) ||
    new RegExp(`referencedTable: "${name}"`).test(text);
  if (/count: "exact"/.test(text))
    for (const name of topLevelInner(columns))
      if (!filtered(name)) found.push(`${table}: ${name}!inner sem filtro, só para contar`);
  for (const [, name] of text.matchAll(
    new RegExp(`\\.(?:is|in|eq|neq|gt|gte|lt|lte)\\(\\s*"(${TO_ONE})\\.`, "g"),
  ))
    // As ligações de um aluno são uma lista: sem nenhuma, vem vazia, e não null.
    if (table === "students" && name === "student_subscriptions") continue;
    else if (
      new RegExp(`(?<![\\w:])${name}\\(`).test(columns) &&
      !columns.includes(`${name}!inner`)
    )
      found.push(`${table}: filtro em ${name} sem !inner`);
  return found;
}

describe("leituras que contam o total", () => {
  const files = readdirSync(DATA).filter((file) => file.endsWith(".ts"));

  it("nenhuma cruza tabela só para contar, nem filtra por uma que pode vir vazia", () => {
    const wrong = files.flatMap((file) =>
      reads(readFileSync(path.join(DATA, file), "utf8"))
        .flatMap(problems)
        .map((what) => `${file}: ${what}`),
    );
    expect(wrong).toEqual([]);
  });

  it("acha as consultas de verdade, e não uma lista vazia", () => {
    const all = files.flatMap((file) => reads(readFileSync(path.join(DATA, file), "utf8")));
    expect(all.filter((r) => /count: "exact"/.test(r.text)).length).toBeGreaterThan(50);
    expect(all.filter((r) => r.columns.includes("!inner")).length).toBeGreaterThan(15);
  });

  it("acusa os dois erros", () => {
    const check = (body: string) =>
      reads(`x\n  supabase.from(${body}\n  const y = 1;`).flatMap(problems);
    expect(
      check(
        `"payments").select("id, invoices!inner(student_id)", { count: "exact" })\n.eq("a", 1)`,
      ),
    ).toEqual(["payments: invoices!inner sem filtro, só para contar"]);
    expect(
      check(
        `"class_enrollments").select("id, students(id)", { count: "exact" })\n.is("students.archived_at", null)`,
      ),
    ).toEqual(["class_enrollments: filtro em students sem !inner"]);
    expect(
      check(
        `"class_enrollments").select("id, students!inner(id)", { count: "exact" })\n.is("students.archived_at", null)`,
      ),
    ).toEqual([]);
  });
});
