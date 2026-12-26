import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fingerprint } from "../../scripts/lib/backup-check.mjs";
import {
  inspectCopy,
  isSignedOut,
  isYes,
  projectByName,
  readBitLocker,
  recordLine,
  removeCopy,
  sortCopies,
  takeTurn,
} from "../../scripts/lib/weekly-copy.mjs";

// As regras da cópia da semana (Sprint 18c): o que é uma cópia, o que pode ser apagado e o que se lê do CLI.
// O comando inteiro está em cloud-weekly.test.ts. Dados fictícios.

const PROD = "prodprodprodprodprod";
const DEV = "devdevdevdevdevdevde";
const NOW = Date.parse("2027-03-12T21:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "beltflow-copias-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

/** Uma cópia como o cloud:backup grava, com tantos dias de idade. */
function copy(name: string, days: number, meta: Record<string, unknown> = {}) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "data.sql"), `dados de ${name}`);
  writeFileSync(join(dir, "schema.sql"), "esquema");
  writeFileSync(
    join(dir, "meta.json"),
    JSON.stringify({
      created_at: new Date(NOW - days * DAY).toISOString(),
      source: "cloud",
      project_ref: PROD,
      sha256: { "data.sql": fingerprint(`dados de ${name}`), "schema.sql": fingerprint("esquema") },
      ...meta,
    }),
  );
  return dir;
}
const passed = (...names: string[]) =>
  names
    .map((folder) => recordLine({ at: new Date(NOW), result: "passou", ms: 1000, folder }))
    .join("");
const names = (list: { name: string }[]) => list.map(({ name }) => name);
const sort = (record: string) => sortCopies(root, record, NOW);

describe("inspectCopy: a pasta se reconhece pelo conteúdo, e não pelo nome", () => {
  it("aceita a cópia com qualquer nome, também a que ficou sem o esquema", () => {
    expect(inspectCopy(copy("outro nome", 1)).copy).toMatchObject({ project: PROD });
    const partial = copy("cloud-parcial", 1);
    rmSync(join(partial, "schema.sql"));
    expect(inspectCopy(partial).copy).toBeDefined();
  });

  it.each([
    ["a cópia do banco local", { source: "local" }],
    ["sem dizer de onde veio", { source: undefined }],
    ["sem o projeto", { project_ref: undefined }],
    ["sem a impressão digital", { sha256: {} }],
    ["sem data", { created_at: "ontem" }],
  ])("recusa %s, mesmo com o nome certo", (_, meta) => {
    expect(inspectCopy(copy("cloud-2027-01-01T00-00-00", 60, meta))).toEqual({
      why: "o meta.json não é o de uma cópia da nuvem",
    });
  });

  it("recusa pasta sem meta.json, com meta.json ilegível, arquivo solto e o que não existe", () => {
    const empty = join(root, "cloud-vazia");
    mkdirSync(empty);
    expect(inspectCopy(empty).why).toBe("não tem o meta.json da cópia");
    for (const text of ["{", "null", "[]", '"x"']) {
      writeFileSync(join(empty, "meta.json"), text);
      expect(inspectCopy(empty).copy, text).toBeUndefined();
    }
    expect(inspectCopy(join(empty, "meta.json")).copy).toBeUndefined();
    expect(inspectCopy(join(root, "nada")).copy).toBeUndefined();
  });

  it("recusa a cópia com fotos, com uma subpasta ou com uma pasta no lugar do arquivo", () => {
    writeFileSync(join(copy("cloud-a", 60), "fotos.zip"), "x");
    mkdirSync(join(copy("cloud-b", 60), "fotos"));
    const odd = copy("cloud-c", 60);
    rmSync(join(odd, "schema.sql"));
    mkdirSync(join(odd, "schema.sql"));
    for (const name of ["cloud-a", "cloud-b", "cloud-c"]) {
      expect(inspectCopy(join(root, name)), name).toEqual({ why: "tem outras coisas dentro" });
    }
  });

  it("nunca segue um atalho de pasta, nem para uma cópia de verdade", () => {
    const real = copy("cloud-real", 60);
    symlinkSync(real, join(root, "cloud-atalho"), "junction");
    expect(inspectCopy(join(root, "cloud-atalho"))).toEqual({ why: "é um atalho" });
  });
});

describe("sortCopies: o que pode ser apagado", () => {
  it("a vencida e a que venceria antes da próxima semana, e só se uma mais nova passou", () => {
    copy("velha", 31);
    copy("vence-domingo", 28);
    copy("vence-na-semana", 23.01);
    copy("no-prazo", 23);
    copy("nova", 0);
    const { due, kept } = sort(passed("nova"));
    expect(names(due)).toEqual(["velha", "vence-domingo", "vence-na-semana"]);
    expect(kept).toEqual([]);
  });

  it("as sextas do piloto: a de 05/02 sai em 05/03, a de 12/02 em 12/03, nenhuma passa do prazo", () => {
    const friday = (month: number, date: number) => new Date(2027, month - 1, date, 18).getTime();
    const fridays = [
      friday(2, 5),
      friday(2, 12),
      friday(2, 19),
      friday(2, 26),
      friday(3, 5),
      friday(3, 12),
    ];
    const at = (today: number) => {
      rmSync(root, { recursive: true });
      mkdirSync(root);
      const made = fridays.filter((date) => date <= today);
      for (const date of made) copy(String(date), (NOW - date) / DAY);
      return names(sortCopies(root, passed(...made.map(String)), today).due).map(Number);
    };
    expect(at(friday(2, 26))).toEqual([]);
    expect(at(friday(3, 5))).toEqual([friday(2, 5)]);
    expect(at(friday(3, 12))).toEqual([friday(2, 5), friday(2, 12)]);
  });

  it("nunca a mais nova que passou, mesmo vencida e com outras mais novas que não passaram", () => {
    copy("a", 60);
    copy("b", 40);
    copy("c", 35);
    copy("d", 0);
    const { due, kept } = sort(passed("a", "b"));
    expect(names(due)).toEqual(["a"]);
    expect(names(kept)).toEqual(["b", "c"]);
  });

  it("nenhuma passou: não sai nenhuma", () => {
    copy("a", 60);
    copy("b", 0);
    const failed = recordLine({
      at: new Date(NOW),
      result: "NÃO passou na conferência",
      ms: 1,
      folder: "b",
    });
    for (const record of ["", failed, "b passou"]) {
      expect(sort(record).due, record).toEqual([]);
      expect(names(sort(record).kept)).toEqual(["a"]);
    }
  });

  it("a que passou e depois foi cortada ou perdeu um arquivo não garante nada", () => {
    copy("a", 60);
    const good = copy("b", 0);
    expect(names(sort(passed("b")).due)).toEqual(["a"]);
    writeFileSync(join(good, "data.sql"), "dados");
    expect(sort(passed("b")).due).toEqual([]);
    rmSync(join(good, "data.sql"));
    expect(sort(passed("b")).due).toEqual([]);
  });

  it("o ensaio do beltflow-dev não libera a cópia da produção", () => {
    copy("producao", 60);
    copy("ensaio", 0, { project_ref: DEV });
    expect(sort(passed("ensaio")).due).toEqual([]);
  });

  it("a de data futura não conta como a mais nova, não libera outra e não se apaga", () => {
    copy("a", 60);
    copy("futura", -400);
    const { due, kept, future } = sort(passed("futura"));
    expect(due).toEqual([]);
    expect(names(kept)).toEqual(["a"]);
    expect(names(future)).toEqual(["futura"]);
    // O relógio que se acerta por segundos não tira a cópia de hoje da conta.
    copy("hoje", -1 / 1440);
    expect(names(sort(passed("hoje")).due)).toEqual(["a"]);
  });

  it("cita as fotos no fim do prazo e a sobra vencida, pela data no nome", () => {
    for (const name of ["fotos-2027-02-01", "fotos-2027-02-12", "fotos-2027-03-05"]) {
      mkdirSync(join(root, name));
    }
    mkdirSync(join(root, "cloud-2027-02-01T10-00-00"));
    mkdirSync(join(root, "cloud-2027-03-11T10-00-00"));
    const { photos, strange } = sort("");
    const flags = (list: { name: string; overdue: boolean }[]) =>
      list.map(({ name, overdue }) => [name, overdue]);
    expect(flags(photos)).toEqual([
      ["fotos-2027-02-01", true],
      ["fotos-2027-02-12", false],
    ]);
    expect(flags(strange)).toEqual([
      ["cloud-2027-02-01T10-00-00", true],
      ["cloud-2027-03-11T10-00-00", false],
    ]);
  });

  it("avisa do que parece cópia e não é, e nem cita o resto da pasta", () => {
    copy("nova", 0);
    mkdirSync(join(root, "cloud-interrompida"));
    mkdirSync(join(root, "cadastro"));
    writeFileSync(join(root, ".env.cloud.local"), "x");
    symlinkSync(join(root, "cadastro"), join(root, "cloud-atalho"), "junction");
    const { due, kept, strange } = sort(passed("nova"));
    expect([...due, ...kept]).toEqual([]);
    expect(names(strange)).toEqual(["cloud-atalho", "cloud-interrompida"]);
  });
});

describe("removeCopy", () => {
  it("apaga a pasta da cópia, e só ela", () => {
    const dir = copy("a", 60);
    copy("b", 0);
    removeCopy(inspectCopy(dir).copy!);
    expect(readdirSync(root)).toEqual(["b"]);
  });

  it("olha de novo na hora: o que mudou desde a pergunta fica como está", () => {
    const dir = copy("a", 60);
    const found = inspectCopy(dir).copy!;
    writeFileSync(join(dir, "fotos.zip"), "x");
    expect(() => removeCopy(found)).toThrow("tem outras coisas dentro");
    rmSync(join(dir, "fotos.zip"));
    copy("a", 10);
    expect(() => removeCopy(found)).toThrow("a pasta mudou");
    // A mesma data, com outro conteúdo.
    copy("a", 60);
    writeFileSync(join(dir, "data.sql"), "outra coisa importante");
    expect(() => removeCopy(found)).toThrow("a pasta mudou");
    expect(readdirSync(dir)).toHaveLength(3);

    // A pasta virou um atalho para outra cópia.
    rmSync(dir, { recursive: true });
    const other = copy("outra", 60);
    symlinkSync(other, dir, "junction");
    expect(() => removeCopy(found)).toThrow("é um atalho");
    expect(existsSync(join(other, "data.sql"))).toBe(true);
  });
});

describe("as leituras", () => {
  it("só 'sim' por extenso apaga", () => {
    for (const yes of ["sim", " SIM ", "Sim\r"]) expect(isYes(yes), yes).toBe(true);
    for (const no of ["", "s", "si", "sim!", "não", "sim sim", "yes", "y"]) {
      expect(isYes(no), no).toBe(false);
    }
  });

  it("BitLocker: só o 1 é ligado; o que não se lê não vale como desligado", () => {
    expect(readBitLocker("1\r\n")).toBe("on");
    for (const off of ["0", "2", "3", "5\r\n"]) expect(readBitLocker(off)).toBe("off");
    for (const text of ["", "9", "erro", "12"]) expect(readBitLocker(text)).toBe("unknown");
  });

  it("a conta só está fechada quando o CLI diz que não há login", () => {
    const missing = "Access token not provided. Supply an access token by running ...";
    expect(isSignedOut({ code: 1, text: missing })).toBe(true);
    expect(isSignedOut({ code: 0, text: '{"projects":[]}' })).toBe(false);
    expect(isSignedOut({ code: 0, text: missing })).toBe(false);
    expect(isSignedOut({ code: null, text: missing })).toBe(false);
    expect(isSignedOut({ code: 1, text: "failed to list projects: no network" })).toBe(false);
  });

  it("acha o projeto pelo nome exato, e só se houver um", () => {
    const list = (...projects: object[]) => `aviso\n${JSON.stringify({ projects })}`;
    const prod = { name: "beltflow-prod", ref: PROD };
    expect(projectByName(list({ name: "beltflow-dev", ref: DEV }, prod), "beltflow-prod")).toBe(
      PROD,
    );
    expect(projectByName(list({ name: "beltflow-prod", id: PROD }), "beltflow-prod")).toBe(PROD);
    for (const text of [
      list(),
      list(prod, prod),
      list({ ...prod, name: "beltflow-prod-2" }),
      list({ ...prod, ref: "--x" }),
      "",
      "{}",
    ]) {
      expect(projectByName(text, "beltflow-prod"), text).toBe("");
    }
  });

  it("o registro diz quando, o resultado, o tempo e a pasta", () => {
    const at = new Date(2027, 1, 12, 18, 4);
    expect(recordLine({ at, result: "passou", ms: 192_400, folder: "cloud-1" })).toBe(
      "12/02/2027 18:04 | passou | 3 min 12 s | cloud-1\n",
    );
    expect(recordLine({ at, result: "interrompida", ms: 0 })).toBe(
      "12/02/2027 18:04 | interrompida | 0 min 00 s | sem cópia\n",
    );
  });

  it("a vez é de um só, em cada pasta", async () => {
    expect(await takeTurn(root)).toBe(true);
    expect(await takeTurn(root)).toBe(false);
    expect(await takeTurn(`${root}-outra`)).toBe(true);
  });
});
