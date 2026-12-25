import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix, win32 } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildCheck,
  copySource,
  decodeText,
  explainStop,
  fingerprint,
  folderRefusal,
  isWhole,
  readCheck,
  realPlace,
} from "../../scripts/lib/backup-check.mjs";

// A cópia da nuvem (scripts/backup-cloud.mjs) e a conferência dela num banco descartável
// (scripts/verify-backup.mjs): as partes que não pedem o Docker. O resto é ensaiado por
// scripts/rehearse-backup.mjs, que roda no CI. Dados fictícios.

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

describe("folderRefusal", () => {
  /** O disco sem atalho nenhum: cada caminho já é o de verdade. */
  const plain = (place: string) => place;
  const forbidden = {
    repo: ["C:\\Users\\ana\\beltflow"],
    oneDrive: ["C:\\Users\\ana\\OneDrive", undefined, ""],
  };
  const windows = (place: string) => folderRefusal(place, forbidden, win32, plain);

  it("aceita a pasta padrão, que só tem o nome parecido com o do projeto, e outro disco", () => {
    expect(windows("C:\\Users\\ana\\beltflow-copias\\cloud-1")).toBe("");
    expect(windows("C:\\Users\\ana\\beltflow-copias\\.env.cloud.local")).toBe("");
    expect(windows("C:\\Users\\ana\\OneDrive-antigo")).toBe("");
    expect(windows("D:\\copias")).toBe("");
    const linux = { repo: ["/home/ana/app"], oneDrive: [] };
    expect(folderRefusal("/home/ana/copias", linux, posix, plain)).toBe("");
    expect(folderRefusal("/home/ana/app/backups", linux, posix, plain)).toBe("repo");
    expect(folderRefusal("/home/ana/app/.env.cloud.local", linux, posix, plain)).toBe("repo");
  });

  it("recusa a pasta do projeto, escrita de qualquer jeito, inclusive a backups/", () => {
    for (const place of [
      "C:\\Users\\ana\\beltflow",
      "C:\\Users\\ana\\beltflow\\.env.cloud.local",
      "C:\\Users\\ana\\beltflow\\backups\\cloud-1",
      "c:/Users/ana/beltflow/docs/copia",
      "C:\\USERS\\Ana\\BeltFlow\\docs",
      "C:\\Users\\ana\\beltflow-copias\\..\\beltflow\\docs",
      "C:\\Users\\ana\\beltflow\\..copias",
    ]) {
      expect(windows(place), place).toBe("repo");
    }
  });

  it("recusa o OneDrive, onde o Windows guarda Documentos e a Área de Trabalho", () => {
    expect(windows("C:\\Users\\ana\\OneDrive\\Documentos\\copias")).toBe("onedrive");
    expect(windows("c:/users/ana/onedrive")).toBe("onedrive");
  });

  it("o projeto pode ter mais de uma pasta: a cópia de trabalho do Git e a principal", () => {
    const both = { repo: ["D:\\worktree", "C:\\Users\\ana\\beltflow"], oneDrive: [] };
    for (const place of ["D:\\worktree\\docs", "C:\\Users\\ana\\beltflow\\.env.cloud.local"]) {
      expect(folderRefusal(place, both, win32, plain), place).toBe("repo");
    }
    expect(folderRefusal("D:\\outra", both, win32, plain)).toBe("");
  });

  // O mesmo lugar do Windows também atende pelo nome curto (8.3) e por um atalho de pasta (junction). O
  // disco daqui é de mentira, para a prova valer também no Linux do CI; o de verdade é testado abaixo, em
  // realPlace, e nos scripts inteiros (cloud-scripts.test.ts).
  describe("nome curto e atalho de pasta", () => {
    const home = "C:\\Users\\Ana Maria";
    const disk: [alias: string, target: string][] = [
      ["C:\\Users\\ANAMAR~1", home],
      // O nome curto parece o do projeto, e é o da pasta certa.
      [`${home}\\BELTFL~1`, `${home}\\beltflow-copias`],
      [`${home}\\beltflow\\saida`, `${home}\\beltflow-copias`],
      ["D:\\atalho", `${home}\\beltflow\\docs`],
      ["D:\\fotos", `${home}\\OneDrive\\Imagens`],
    ];
    const real = (place: string) =>
      disk.reduce(
        (at, [alias, target]) => (at.startsWith(alias) ? target + at.slice(alias.length) : at),
        place,
      );
    const check = (place: string, repo = `${home}\\beltflow`) =>
      folderRefusal(place, { repo: [repo], oneDrive: [`${home}\\OneDrive`] }, win32, real);

    it("não deixam passar o que fica no projeto ou no OneDrive", () => {
      expect(check("C:\\Users\\ANAMAR~1\\beltflow\\.env.cloud.local")).toBe("repo");
      expect(check("D:\\atalho\\.env.cloud.local")).toBe("repo");
      expect(check("D:\\fotos\\copia")).toBe("onedrive");
      expect(check("C:\\Users\\ANAMAR~1\\ONEDRIVE\\copia")).toBe("onedrive");
    });

    it("valem também para o projeto aberto pelo nome curto", () => {
      const repo = "C:\\Users\\ANAMAR~1\\beltflow";
      expect(check(`${home}\\beltflow\\docs`, repo)).toBe("repo");
      expect(check(`${home}\\beltflow-copias`, repo)).toBe("");
    });

    it("não recusam a pasta certa, nem quando o nome curto dela parece o do projeto", () => {
      expect(check("C:\\Users\\ANAMAR~1\\BELTFL~1\\.env.cloud.local")).toBe("");
    });

    it("o atalho dentro do projeto que leva para fora continua recusado: por ele, as IAs chegam lá", () => {
      expect(check(`${home}\\beltflow\\saida\\.env.cloud.local`)).toBe("repo");
    });
  });
});

describe("realPlace", () => {
  let base: string;
  beforeEach(() => {
    base = realpathSync.native(mkdtempSync(join(tmpdir(), "beltflow-place-")));
    mkdirSync(join(base, "projeto/docs"), { recursive: true });
    // No Windows, uma junction; no Linux do CI, um link simbólico.
    symlinkSync(join(base, "projeto"), join(base, "atalho"), "junction");
  });
  afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

  it("segue o atalho de pasta até o lugar de verdade", () => {
    expect(realPlace(join(base, "atalho"))).toBe(join(base, "projeto"));
    expect(realPlace(join(base, "atalho", "docs"))).toBe(join(base, "projeto", "docs"));
  });

  it("o que ainda não existe conta a partir da pasta que existe", () => {
    expect(realPlace(join(base, "atalho", "nova", "cloud-1"))).toBe(
      join(base, "projeto", "nova", "cloud-1"),
    );
    // Nem o disco existe: fica como foi escrito, sem erro.
    const nowhere = process.platform === "win32" ? "B:\\nada\\copia" : "/nada-aqui/copia";
    expect(realPlace(nowhere)).toBe(nowhere);
  });
});

describe("a cópia inteira e intacta", () => {
  it("a impressão digital muda com um byte a menos, e é a mesma para o texto e para os bytes", () => {
    const bytes = Buffer.from("João\n");
    expect(fingerprint(bytes)).toBe(fingerprint("João\n"));
    expect(fingerprint(bytes.subarray(0, -1))).not.toBe(fingerprint(bytes));
  });

  it("recusa a letra estragada, que o Node trocaria sem avisar", () => {
    expect(decodeText(Buffer.from("João"))).toBe("João");
    expect(() => decodeText(Buffer.from([0x4a, 0x6f, 0xc3, 0x6f]))).toThrow("letras estragadas");
  });

  it("reconhece o dump cortado pelo fim do arquivo", () => {
    const end = "\n--\n-- PostgreSQL database dump complete\n--\n\n-- \\unrestrict AbC123\n\n";
    const data = `COPY "public"."plans" ("id") FROM stdin;\n1\n\\.\n${end}RESET ALL;\n`;
    expect(isWhole("data.sql", data)).toBe(true);
    expect(isWhole("data.sql", data.replace("RESET ALL;\n", ""))).toBe(false);
    // Uma linha de dado com o mesmo texto, no meio do arquivo, não engana.
    expect(isWhole("data.sql", `1\nRESET ALL;\n${"1\n".repeat(200)}`)).toBe(false);
    const schema = `CREATE TABLE IF NOT EXISTS "public"."plans" ();\n${end}`;
    expect(isWhole("schema.sql", schema)).toBe(true);
    expect(isWhole("schema.sql", schema.replace(end, ""))).toBe(false);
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
    // A marca na saída de erros separa o que falhou aqui do que parar a conferência depois.
    const mark = at("\\warn '>> extensions'");
    expect(mark).toBeGreaterThan(at('CREATE EXTENSION IF NOT EXISTS "pg_cron"'));
    expect(mark).toBeLessThan(at("begin;"));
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

  // O que o psql diz antes da marca é das extensões que não existem aqui, e não parou nada.
  const EXTENSIONS = "psql:<stdin>:4: ERROR:  0A000\n>> extensions\n";

  it("lê as contagens e os vínculos quando o roteiro chega ao fim", () => {
    expect(readCheck(finished, EXTENSIONS)).toEqual({
      finished: true,
      last: "end",
      links: 2,
      counts: { "auth.users": 1, "public.students": 0 },
      error: "",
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

  const stopped = (last: string, error: string) =>
    explainStop(readCheck(`>> schema\n>> ${last}\n`, `${EXTENSIONS}psql:<stdin>:90: ${error}\n`));

  it("o que é da cópia: diz onde parou só com o nome da tabela e o código, nunca a mensagem", () => {
    expect(stopped("public.students", 'ERROR:  22007: invalid date: "Fulano de Tal"')).toBe(
      "A cópia NÃO passou. A carga parou na tabela public.students (código 22007).",
    );
    expect(stopped("schema", "ERROR:  42601")).toBe(
      "A cópia NÃO passou. O esquema não se montou (código 42601).",
    );
    expect(stopped("link public.enrollments", "ERROR:  23503")).toBe(
      "A cópia NÃO passou. Há linha em public.enrollments que aponta para outra que não está na " +
        "cópia (código 23503).",
    );
  });

  it("o que é do computador: não culpa a cópia", () => {
    const innocent = "A conferência não terminou, e isso não diz nada da cópia: ";
    expect(stopped("public.students", "ERROR:  53100")).toBe(
      `${innocent}faltou disco ou memória no Docker (código 53100).`,
    );
    expect(stopped("link public.enrollments", "ERROR:  53200")).toContain("disco ou memória");
    expect(stopped("link public.enrollments", "FATAL:  57P01")).toBe(
      `${innocent}o Docker ou o banco local parou no meio (código 57P01).`,
    );
    // A conexão caiu sem código: o das extensões, lá do começo, não é a causa.
    expect(stopped("public.students", "server closed the connection unexpectedly")).toBe(
      `${innocent}o Docker ou o banco local parou no meio (sem código de erro).`,
    );
    expect(explainStop(readCheck("", "psql: ERROR:  42501"))).toBe(
      `${innocent}o banco descartável não foi criado (código 42501).`,
    );
    expect(stopped("link public.enrollments", "ERROR:  XX000")).toContain(innocent);
    expect(stopped("count", "ERROR:  XX000")).toContain(innocent);
  });
});
