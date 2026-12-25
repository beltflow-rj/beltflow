import { describe, expect, it } from "vitest";

import {
  compareCounts,
  COUNT_ROWS_SQL,
  countCopyRows,
  COUNTED_SCHEMAS,
  parseCounts,
} from "../../scripts/lib/dump-counts.mjs";

// Sprint 10b (P5): a contagem do backup da nuvem sai das linhas de cada COPY do dump.
const DUMP = [
  "SET statement_timeout = 0;",
  'COPY "auth"."users" ("id", "email") FROM stdin;',
  "1\ta@beltflow.test",
  "2\tb@beltflow.test",
  "\\.",
  "",
  'COPY "public"."students" ("id", "full_name") FROM stdin;',
  "10\tAluno com \\t tab no nome",
  "\\.",
  'COPY "public"."plans" ("id") FROM stdin;',
  "\\.",
  'COPY "supabase_migrations"."schema_migrations" ("version") FROM stdin;',
  "20261218000100",
  "\\.",
  "COPY private.audit_entities (code) FROM stdin;",
  "student",
  "\\.",
].join("\n");

describe("countCopyRows", () => {
  it("conta as linhas de cada COPY, inclusive as vazias, só nos schemas conferidos", () => {
    expect(countCopyRows(DUMP)).toEqual({
      "auth.users": 2,
      "public.students": 1,
      "public.plans": 0,
      "private.audit_entities": 1,
    });
  });

  it("aceita quebra de linha do Windows", () => {
    expect(countCopyRows(DUMP.replace(/\n/g, "\r\n"))["auth.users"]).toBe(2);
  });
});

describe("contagem no banco e comparação", () => {
  it("conta no banco os mesmos schemas do dump, e lê a saída do psql", () => {
    for (const schema of COUNTED_SCHEMAS) expect(COUNT_ROWS_SQL).toContain(`'${schema}'`);
    expect(parseCounts("auth.users|2\r\npublic.plans|0\n\n")).toEqual({
      "auth.users": 2,
      "public.plans": 0,
    });
  });

  it("iguais: devolve o total do que foi comparado", () => {
    // As de versão do Auth e do Storage, que o dump nunca copia, não entram na conta.
    const found = {
      ...{ "auth.users": 2, "public.plans": 0 },
      ...{ "auth.schema_migrations": 70, "storage.migrations": 84 },
    };
    expect(compareCounts({ "auth.users": 2, "public.plans": 0 }, found)).toEqual({
      tables: 2,
      rows: 2,
      diffs: [],
    });
  });

  it("acusa linha a mais, linha a menos e tabela que só existe de um lado, mesmo vazia", () => {
    const { diffs } = compareCounts(
      { "public.students": 3, "auth.schema_migrations": 70, "public.plans": 1 },
      // O dump que parou antes do Storage: a tabela existe, vazia, e a cópia não a traz.
      { "public.students": 2, "auth.schema_migrations": 69, "storage.objects": 0 },
    );
    expect(diffs).toEqual([
      "public.students: cópia 3, banco 2",
      "auth.schema_migrations: cópia 70, banco 69",
      "public.plans: cópia 1, banco ausente",
      "storage.objects: cópia ausente, banco 0",
    ]);
  });
});
