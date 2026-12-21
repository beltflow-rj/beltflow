import { describe, expect, it } from "vitest";

import { countCopyRows } from "../../scripts/lib/dump-counts.mjs";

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
