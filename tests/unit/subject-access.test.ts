import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Quem pede para ver os próprios dados (supabase/production/06_subject_access.sql). A prova com o banco é o
// `npm run db:verify-production`, que não roda no CI. Aqui, sem banco: o 57_privacy.sql (parte L1) já obriga a
// classificar toda tabela nova com dado do aluno, e a lista tem de ler cada uma delas.

const SUPABASE = join(__dirname, "..", "..", "supabase");
const read = (...parts: string[]) =>
  readFileSync(join(SUPABASE, ...parts), "utf8").replaceAll("\r\n", "\n");
const file = read("production", "06_subject_access.sql");
/** Só o que o banco executa: sem os comentários e sem os textos. */
const code = file
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/--.*$/gm, "")
  .replace(/'(?:''|[^'])*'/g, "''");
const tablesRead = new Set(
  [...code.matchAll(/\b(?:from|join) ((?:public|private|auth|storage)\.\w+)/g)].map(([, t]) => t),
);

describe("06_subject_access.sql", () => {
  it("lê toda tabela com dado do aluno", () => {
    const list = /table_name <> all \('\{([^}]+)\}'::text\[\]\) \$\$,\s*'L1:/.exec(
      read("tests", "database", "57_privacy.sql"),
    );
    const tables = (list?.[1] ?? "").split(",").map((name) => name.trim());
    expect(tables.length).toBeGreaterThan(20);
    // O que é da fatura que a academia paga à BeltFlow: aponta para ela, e não para a mensalidade do aluno.
    const expected = tables.filter((name) => !name.startsWith("platform_"));
    expect(expected.filter((name) => !tablesRead.has(`public.${name}`))).toEqual([]);
  });

  it("lê também o que a exclusão a pedido alcança fora delas", () => {
    const others = ["public.profiles", "public.audit_logs", "public.announcements"];
    const outside = ["auth.users", "auth.audit_log_entries", "storage.objects"];
    expect([...others, ...outside].filter((name) => !tablesRead.has(name))).toEqual([]);
  });

  it("é uma consulta só, e só lê", () => {
    expect(code.trim()).toMatch(/^with [\s\S]*;$/);
    expect(code.match(/;/g)).toHaveLength(1);
    expect(code).not.toMatch(
      /\b(insert|update|delete|merge|drop|alter|create|truncate|call|do)\b/i,
    );
  });

  it("não traz senha, código de convite nem dado de ninguém", () => {
    expect(code).not.toMatch(/encrypted_password|_token\b|refresh_tokens|one_time_tokens/);
    // A linha do convite entra inteira na consulta: quem deixa o código dele de fora é esta lista de campos.
    expect(file).toMatch(/where k\.key not in \([^)]*'token_hash'[^)]*\)/);
    expect(file.match(/TROQUE-PELO-[A-Z-]+[A-Z]/g)).toEqual(
      expect.arrayContaining(["TROQUE-PELO-ENDERECO-DA-ACADEMIA", "TROQUE-PELO-ID-DA-PESSOA"]),
    );
    expect(file).not.toMatch(/[\w.]+@[\w.]+\.\w+|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/i);
  });
});
