import { describe, expect, it } from "vitest";

import { buildCheck, copySource, explainStop, readCheck } from "../../scripts/lib/backup-check.mjs";

// A conferência da cópia da nuvem num banco descartável (scripts/verify-backup.mjs): as partes que não
// pedem o Docker. O resto é ensaiado por scripts/rehearse-backup.mjs. Dados fictícios.

const SCHEMA = [
  'CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA "extensions";',
  'CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";',
  "SELECT pg_catalog.set_config('search_path', '', false);",
  'CREATE TABLE IF NOT EXISTS "public"."students" (',
  '    "id" "uuid" NOT NULL',
  ");",
].join("\n");

const DATA = [
  "SET session_replication_role = replica;",
  'COPY "auth"."users" ("id", "email") FROM stdin;',
  "1\ta@beltflow.test",
  "\\.",
  'COPY "cron"."job" ("jobid", "command") FROM stdin;',
  "1\tselect public.purge_old_alerts()",
  "\\.",
  'COPY "public"."students" ("id", "full_name") FROM stdin;',
  // Texto de aluno que parece comando: é linha de dado, e vai como está.
  'COPY "x"."y" ("id") FROM stdin;\tnome',
  "\\.",
  'SELECT pg_catalog.setval(\'"cron"."jobid_seq"\', 3, true);',
  'SELECT pg_catalog.setval(\'"public"."audit_logs_id_seq"\', 9, true);',
  "RESET ALL;",
].join("\n");

describe("copySource", () => {
  it("só reconhece as duas marcas; sem marca, ou com outra, não se sabe de onde veio", () => {
    expect(copySource({ source: "cloud" })).toBe("cloud");
    expect(copySource({ source: "local" })).toBe("local");
    for (const meta of [{}, null, undefined, { source: "" }, { source: "Local" }, { source: 1 }]) {
      expect(copySource(meta)).toBe("unknown");
    }
  });
});

describe("buildCheck", () => {
  const { sql, skipped, unknown } = buildCheck(SCHEMA, DATA);
  const at = (text: string) => {
    const index = sql.indexOf(text);
    expect(index, text).toBeGreaterThanOrEqual(0);
    return index;
  };

  it("nada é gravado: uma transação só, desfeita no fim", () => {
    expect(sql.match(/^begin;$/gm)).toHaveLength(1);
    expect(sql).not.toMatch(/^commit\b/im);
    expect(sql.trimEnd().endsWith("rollback;")).toBe(true);
    expect(at("begin;")).toBeLessThan(at('"public"."students" ('));
  });

  it("a extensão que não existe aqui não para a conferência; o resto para no primeiro erro", () => {
    const off = at("\\set ON_ERROR_STOP off");
    const on = at("\\set ON_ERROR_STOP on");
    for (const line of [
      'create schema if not exists "extensions";',
      'CREATE EXTENSION IF NOT EXISTS "unaccent"',
      'CREATE EXTENSION IF NOT EXISTS "pg_cron"',
    ]) {
      expect(at(line)).toBeGreaterThan(off);
      expect(at(line)).toBeLessThan(on);
      expect(sql.split(line)).toHaveLength(2);
    }
    expect(on).toBeLessThan(at("begin;"));
  });

  it("as tabelas são UNLOGGED: as linhas não vão para o diário do Postgres", () => {
    expect(sql).toContain('CREATE UNLOGGED TABLE IF NOT EXISTS "public"."students" (');
    expect(sql).not.toMatch(/^CREATE TABLE/m);
  });

  it("deixa de fora as tabelas e os contadores da plataforma, e diz quais", () => {
    expect(skipped).toEqual(["cron.job"]);
    expect(unknown).toEqual([]);
    expect(sql).not.toContain("purge_old_alerts");
    expect(sql).not.toContain("jobid_seq");
    expect(sql).toContain("audit_logs_id_seq");
  });

  it("anuncia cada tabela antes de carregá-la, e não mexe nas linhas", () => {
    expect(at("\\echo '>> auth.users'")).toBeLessThan(at('COPY "auth"."users"'));
    expect(sql).toContain(
      '\\echo \'>> public.students\'\nCOPY "public"."students" ("id", "full_name") FROM stdin;\n' +
        'COPY "x"."y" ("id") FROM stdin;\tnome\n\\.\n',
    );
  });

  it("acusa a tabela de um schema que ninguém previu, em vez de conferir sem ela", () => {
    const extra = `${DATA}\nCOPY "reports"."monthly" ("id") FROM stdin;\n1\n\\.\n`;
    expect(buildCheck(SCHEMA, extra).unknown).toEqual(["reports.monthly"]);
  });

  it("aceita quebra de linha do Windows no data.sql", () => {
    expect(buildCheck(SCHEMA, DATA.replace(/\n/g, "\r\n")).sql).toBe(sql);
  });
});

describe("readCheck e explainStop", () => {
  const finished = [
    ">> schema",
    "",
    ">> auth.users",
    ">> public.students",
    "9",
    ">> link public.students",
    ">> link public.enrollments",
    ">> count",
    "auth.users|1",
    "public.students|0",
    ">> end",
  ].join("\n");

  it("lê as contagens e os vínculos quando o roteiro chega ao fim", () => {
    // O erro da extensão que não existe aqui não conta: o roteiro seguiu.
    expect(readCheck(finished, "psql:<stdin>:4: ERROR:  0A000\n")).toEqual({
      finished: true,
      last: "end",
      links: 2,
      counts: { "auth.users": 1, "public.students": 0 },
      error: "0A000",
    });
  });

  it("saída cortada não é conferência terminada, mesmo sem erro", () => {
    expect(readCheck(finished.replace("\n>> end", ""), "").finished).toBe(false);
    expect(readCheck("", "")).toEqual({
      finished: false,
      last: "",
      links: 0,
      counts: {},
      error: "",
    });
  });

  it("diz onde parou só com o nome da tabela e o código, nunca com a mensagem do Postgres", () => {
    const stderr = [
      "psql:<stdin>:4: ERROR:  0A000",
      'psql:<stdin>:90: ERROR:  22007: invalid input syntax for type date: "Fulano de Tal"',
    ].join("\n");
    const stopped = (last: string) => explainStop(readCheck(`>> schema\n>> ${last}\n`, stderr));
    expect(stopped("public.students")).toBe(
      "A carga parou na tabela public.students (código 22007).",
    );
    expect(stopped("schema")).toBe("O esquema da cópia não se montou (código 22007).");
    expect(stopped("link public.enrollments")).toBe(
      "Há linha em public.enrollments que aponta para outra que não está na cópia (código 22007).",
    );
    expect(stopped("count")).toBe("A contagem das linhas não terminou (código 22007).");
    expect(explainStop(readCheck("", "Error response from daemon"))).toBe(
      "O banco descartável não foi criado (sem código de erro).",
    );
  });
});
