import { spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fingerprint } from "../../scripts/lib/backup-check.mjs";
import { RECORD_FILE } from "../../scripts/lib/weekly-copy.mjs";

// O `npm run cloud:weekly` INTEIRO, com o backup-cloud e o verify-backup de verdade, numa pasta temporária.
// Sem rede, sem Docker e sem conta: o CLI do Supabase, o Docker e o PowerShell são programas de mentira. O
// CLI guarda o login num arquivo, e a prova é esse arquivo não sobrar em nenhum caso. Dados fictícios.

const TIMEOUT = 60_000;
const PROD = "prodprodprodprodprod";
const DEV = "devdevdevdevdevdevde";
const COMPLETE = "\n--\n-- PostgreSQL database dump complete\n--\n\n-- \\unrestrict AbC123\n\n";
const SCHEMA = `CREATE TABLE IF NOT EXISTS "public"."academies" ();\n${COMPLETE}`;
const DATA = `COPY "public"."academies" ("id") FROM stdin;\n1\n\\.\n${COMPLETE}RESET ALL;\n`;
/** Um acesso de mentira: se aparecer na tela ou no registro, vazou. */
const TOKEN = "acesso-ficticio-0123456789";

/** O começo de cada programa de mentira: anota a chamada e, no passo pedido, faz o papel do Ctrl+C. */
const COMMON = `
const fs = require("node:fs");
const args = process.argv.slice(2);
const fake = (process.env.FAKE ?? "").split(",");
const call = (name) => {
  fs.appendFileSync("calls.txt", name + "\\n");
  if (process.env.FAKE_CTRL_C !== name || fs.existsSync("ctrl-c")) return false;
  fs.writeFileSync("ctrl-c", "");
  return true;
};
const end = (code, stopped) => setTimeout(() => process.exit(stopped ? 130 : code), stopped ? 400 : 0);
`;

const CLI = `${COMMON}
const session = "session.txt";
const refFile = "supabase/.temp/project-ref";
const fail = (message) => {
  console.log(JSON.stringify({ _tag: "Error", error: { message } }));
  return 1;
};
const name = args[0] === "db" ? (args.includes("--data-only") ? "dump-data" : "dump-schema") : args[0];
const stopped = call(name);
let code = 0;
if (name === "login") {
  // O login recusado também deixa um acesso gravado: é o pior caso.
  fs.writeFileSync(session, "${TOKEN}");
  if (fake.includes("login-denied")) code = 1;
} else if (name === "logout") {
  const count = fs.readFileSync("calls.txt", "utf8").split("\\n").filter((c) => c === "logout").length;
  if (fake.includes("logout-fails") || (fake.includes("logout-fails-once") && count === 1)) code = 1;
  else fs.rmSync(session, { force: true });
} else if (name === "projects") {
  if (!fs.existsSync(session)) code = fail("Access token not provided. Supply an access token.");
  else {
    const projects = [{ name: "beltflow-dev", ref: "${DEV}" }];
    if (!fake.includes("wrong-account")) projects.push({ name: "beltflow-prod", ref: "${PROD}" });
    console.log(JSON.stringify({ projects, message: "" }));
  }
} else if (name === "link") {
  fs.mkdirSync("supabase/.temp", { recursive: true });
  fs.writeFileSync(refFile, args[args.indexOf("--project-ref") + 1]);
} else if (name === "unlink") {
  if (fs.existsSync(refFile)) fs.rmSync("supabase/.temp", { recursive: true });
  else code = fail("Cannot find project ref.");
} else if (name === "migration") {
  console.log(JSON.stringify({ migrations: [{ local: "20261218000100", remote: "20261218000100" }] }));
} else {
  const text = name === "dump-data" ? ${JSON.stringify(DATA)} : ${JSON.stringify(SCHEMA)};
  const cut = fake.includes(name + "-cut");
  fs.writeFileSync(args[args.indexOf("-f") + 1], cut ? text.slice(0, 20) : text);
}
end(code, stopped);
`;

const DOCKER = `${COMMON}
const name = args[0] === "version" ? "docker" : args.includes("bash") ? "restore" : "psql";
const stopped = call(name);
if (fake.includes(name + "-off")) end(1);
else if (name !== "restore") end(0, stopped);
else {
  process.stdin.resume();
  process.stdin.on("end", () => {
    if (fake.includes("restore-dies")) return end(2);
    const rows = fake.includes("restore-differs") ? 2 : 1;
    console.log(">> schema\\n>> public.academies\\n>> count\\npublic.academies|" + rows + "\\n>> end");
    end(0, stopped);
  });
}
`;

const POWERSHELL = `${COMMON}
const stopped = call("bitlocker");
console.log(process.env.FAKE_BITLOCKER ?? "1");
end(0, stopped);
`;

/**
 * Entra em cada Node aberto pelo teste: troca o Docker e o PowerShell pelos de mentira e, quando o arquivo
 * `ctrl-c` aparece, entrega o Ctrl+C aos três scripts, como o terminal faz com todos os da janela.
 */
const HOOK = `
const cp = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const fakes = { docker: "docker.cjs", "powershell.exe": "powershell.cjs" };
for (const name of ["spawn", "execFileSync"]) {
  const real = cp[name];
  cp[name] = (file, args, options) =>
    fakes[file]
      ? real(process.execPath, [path.join(__dirname, fakes[file]), ...args], options)
      : real(file, args, options);
}
require("node:module").syncBuiltinESMExports();
if (/(cloud-weekly|backup-cloud|verify-backup)\\.mjs$/.test(process.argv[1] ?? "")) {
  const timer = setInterval(() => {
    if (!fs.existsSync("ctrl-c")) return;
    clearInterval(timer);
    process.emit("SIGINT", "SIGINT");
  }, 20);
  timer.unref();
}
`;

let dir: string;
let home: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "beltflow-weekly-"));
  home = mkdtempSync(join(tmpdir(), "beltflow-home-"));
  cpSync(join(process.cwd(), "scripts"), join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "node_modules/supabase/dist"), { recursive: true });
  writeFileSync(join(dir, "node_modules/supabase/dist/supabase.js"), CLI);
  writeFileSync(join(dir, "docker.cjs"), DOCKER);
  writeFileSync(join(dir, "powershell.cjs"), POWERSHELL);
  writeFileSync(join(dir, "hook.cjs"), HOOK);
});
afterEach(() => {
  for (const temp of [dir, home]) rmSync(temp, { recursive: true, force: true, maxRetries: 10 });
});

const copies = () => join(home, "beltflow-copias");
const folders = () => readdirSync(copies()).filter((name) => name !== RECORD_FILE);
const record = () => {
  const file = join(copies(), RECORD_FILE);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};
const calls = () => {
  const file = join(dir, "calls.txt");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};
const isOpen = () => existsSync(join(dir, "session.txt"));
const isLinked = () => existsSync(join(dir, "supabase/.temp/project-ref"));

type Options = { env?: Record<string, string>; answer?: string; args?: string[] };
function run({ env = {}, answer = "", args = [] }: Options = {}) {
  const inherited = { ...process.env };
  for (const name of Object.keys(inherited)) {
    if (/^(home|userprofile|onedrive.*|git_.*|supabase_.*)$/i.test(name)) delete inherited[name];
  }
  return new Promise<{ code: number | null; out: string }>((done) => {
    const child = spawn(process.execPath, [join(dir, "scripts/cloud-weekly.mjs"), ...args], {
      cwd: dir,
      env: {
        ...inherited,
        GIT_CEILING_DIRECTORIES: tmpdir(),
        HOME: home,
        USERPROFILE: home,
        NODE_OPTIONS: `--require ${JSON.stringify(join(dir, "hook.cjs").replaceAll("\\", "/"))}`,
        ...env,
      },
    });
    let out = "";
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8").on("data", (part: string) => (out += part));
    }
    child.on("close", (code) => done({ code, out }));
    child.stdin.on("error", () => {});
    child.stdin.end(answer);
  });
}

/** O que vale em todo caso: a conta fechada, a pasta desligada e nada que não deva na tela nem no registro. */
function expectClosed(out: string) {
  expect(isOpen(), "a conta ficou aberta").toBe(false);
  expect(isLinked(), "a pasta ficou ligada").toBe(false);
  expect(out).toContain("Conta do Supabase: fechada.");
  expect(out + record()).not.toContain(TOKEN);
  expect(out).not.toMatch(/node:internal|at .*\.mjs/);
  for (const ref of [PROD, DEV]) expect(record()).not.toContain(ref);
}

/** Uma cópia antiga, como o cloud:backup a deixa. */
function oldCopy(name: string, days: number) {
  const folder = join(copies(), name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "data.sql"), DATA);
  writeFileSync(join(folder, "schema.sql"), SCHEMA);
  writeFileSync(
    join(folder, "meta.json"),
    JSON.stringify({
      created_at: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString(),
      source: "cloud",
      project_ref: PROD,
      sha256: { "data.sql": fingerprint(DATA), "schema.sql": fingerprint(SCHEMA) },
    }),
  );
}

describe("cloud-weekly: o caminho certo", () => {
  it(
    "copia, sai da conta, testa sem o acesso, anota e termina bem",
    async () => {
      const { code, out } = await run();
      expect(out).toContain("TUDO CERTO.");
      expect(code).toBe(0);
      expectClosed(out);
      const order = ["docker", "bitlocker", "login", "link", "dump-data", "logout", "restore"];
      // Fora do Windows não há disco com letra, e o BitLocker nem é perguntado.
      const seen = order.filter((name) => process.platform === "win32" || name !== "bitlocker");
      const at = seen.map((name) => calls().indexOf(name));
      expect(at).not.toContain(-1);
      expect(at).toEqual(at.toSorted((a, b) => a - b));
      expect(folders()).toHaveLength(1);
      expect(record()).toMatch(
        /^\d\d\/\d\d\/\d{4} \d\d:\d\d \| passou \| 0 min \d\d s \| cloud-[\dT-]+\n$/,
      );
      // O que o comando já faz sozinho não aparece como tarefa da pessoa.
      expect(out).not.toMatch(/Feche o acesso|Para provar que ela se restaura|confirmar a saída/);
      const [folder] = folders();
      const meta = JSON.parse(readFileSync(join(copies(), folder!, "meta.json"), "utf8"));
      expect(meta.project_ref).toBe(PROD);
    },
    TIMEOUT,
  );

  it(
    "--dev copia o beltflow-dev, e aí o BitLocker desligado só avisa",
    async () => {
      const { code, out } = await run({ args: ["--dev"], env: { FAKE_BITLOCKER: "2" } });
      expect(code).toBe(0);
      expectClosed(out);
      const [folder] = folders();
      const meta = JSON.parse(readFileSync(join(copies(), folder!, "meta.json"), "utf8"));
      expect(meta.project_ref).toBe(DEV);
    },
    TIMEOUT,
  );

  it(
    "BitLocker que não se lê só avisa",
    async () => {
      const { code, out } = await run({ env: { FAKE_BITLOCKER: "" } });
      expect(out).toContain("BitLocker: não consegui ler.");
      expect(code).toBe(0);
    },
    TIMEOUT,
  );
});

describe("cloud-weekly: quando algo falha, a conta fecha do mesmo jeito", () => {
  it.each([
    ["Docker desligado", "docker-off", "Abra o Docker Desktop", "Docker desligado", 0],
    ["banco local desligado", "psql-off", "Rode npm run db:start", "banco local desligado", 0],
    ["login negado", "login-denied", "O login não terminou.", "login não foi feito", 0],
    ["conta errada", "wrong-account", "Esta conta não tem o beltflow-prod.", "não encontrado", 0],
    ["dados cortados", "dump-data-cut", "A CÓPIA FALHOU.", "cópia não terminou", 0],
    ["esquema cortado", "dump-schema-cut", "A CÓPIA FALHOU.", "cópia incompleta", 1],
    ["não passou", "restore-differs", "A CÓPIA NÃO PASSOU NA CONFERÊNCIA.", "NÃO passou", 1],
    ["Docker cai", "restore-dies", "AINDA NÃO FOI TESTADA.", "conferência não terminou", 1],
  ])(
    "%s",
    async (_, fake, says, noted, left) => {
      const { code, out } = await run({ env: { FAKE: fake } });
      expect(out).toContain(says);
      expect(out).toContain("NÃO TERMINOU BEM:");
      expect(out).not.toContain("TUDO CERTO");
      expect(code).toBe(1);
      expectClosed(out);
      expect(calls()).toContain("logout");
      expect(record()).toContain(noted);
      expect(record()).not.toContain("| passou |");
      expect(folders()).toHaveLength(left);
    },
    TIMEOUT,
  );

  it.runIf(process.platform === "win32")(
    "BitLocker desligado: não copia dados reais",
    async () => {
      const { code, out } = await run({ env: { FAKE_BITLOCKER: "2" } });
      expect(out).toContain("O BitLocker não está ligado por completo");
      expect(code).toBe(1);
      expect(calls()).not.toContain("login");
      expectClosed(out);
    },
    TIMEOUT,
  );

  it(
    "a primeira saída falha: tenta de novo e confere",
    async () => {
      const { code, out } = await run({ env: { FAKE: "logout-fails-once" } });
      expect(code).toBe(0);
      expectClosed(out);
      expect(calls().filter((name) => name === "logout")).toHaveLength(2);
    },
    TIMEOUT,
  );

  it(
    "a saída nunca funciona: grita, diz o que rodar e termina com erro, mesmo com a cópia boa",
    async () => {
      const { code, out } = await run({ env: { FAKE: "logout-fails" } });
      expect(isOpen()).toBe(true);
      expect(isLinked()).toBe(false);
      expect(out.split("A CONTA DO SUPABASE PODE ESTAR ABERTA")).toHaveLength(3);
      expect(out).toContain("Rode agora: npx supabase logout --yes");
      expect(out).not.toMatch(/TUDO CERTO|Conta do Supabase: fechada/);
      expect(code).toBe(1);
      expect(record()).toContain("| passou |");
      expect(record()).toContain("| saída da conta sem confirmação |");
    },
    TIMEOUT,
  );
});

describe("cloud-weekly: Ctrl+C em cada passo", () => {
  const steps = ["docker", "psql", "login", "projects", "link", "dump-data", "migration"];
  it.each([
    ...steps.map((name) => [name, 0] as const),
    ["dump-schema", 0] as const,
    // Já fora do caminho da cópia: ela fica pronta, sem teste, e a tela diz isso.
    ["logout", 1] as const,
    ["unlink", 1] as const,
    ["restore", 1] as const,
  ])(
    "em %s",
    async (name, left) => {
      const { code, out } = await run({ env: { FAKE_CTRL_C: name } });
      expect(existsSync(join(dir, "ctrl-c"))).toBe(true);
      expect(out).toContain("INTERROMPIDO.");
      expect(code).toBe(130);
      expectClosed(out);
      expect(calls()).toContain("logout");
      expect(record()).toContain("| interrompida |");
      expect(folders()).toHaveLength(left);
      expect(out.includes("não foi testada, e tem dados reais")).toBe(left === 1);
    },
    TIMEOUT,
  );
});

describe("cloud-weekly: as cópias vencidas", () => {
  it(
    "3 vencidas e um 'sim': apaga as três, e deixa a no prazo, a pasta estranha e o atalho",
    async () => {
      for (const [name, days] of [
        ["cloud-1", 90],
        ["cloud-2", 60],
        ["sem o nome de cópia", 31],
        ["cloud-no-prazo", 20],
      ] as const) {
        oldCopy(name, days);
      }
      mkdirSync(join(copies(), "cloud-estranha"));
      writeFileSync(join(copies(), "cloud-estranha/data.sql"), "x");
      const outside = join(home, "fora");
      cpSync(join(copies(), "cloud-1"), outside, { recursive: true });
      symlinkSync(outside, join(copies(), "cloud-atalho"), "junction");

      const { code, out } = await run({ answer: "sim\n" });
      expect(code).toBe(0);
      expectClosed(out);
      expect(out.match(/Digite sim/g)).toHaveLength(1);
      const [today, ...others] = folders().sort();
      expect(today).toMatch(/^cloud-2\d{3}-/);
      expect(others).toEqual(["cloud-atalho", "cloud-estranha", "cloud-no-prazo"]);
      expect(readdirSync(outside)).toHaveLength(3);
      expect(out).toContain("cloud-atalho: não mexo, porque é um atalho.");
      expect(out).toContain("cloud-estranha: não mexo, porque não tem o meta.json da cópia.");
      expect(record().match(/\| apagada \|/g)).toHaveLength(3);
    },
    TIMEOUT,
  );

  it(
    "a que vence antes da próxima cópia já entra na pergunta, com a data e o porquê",
    async () => {
      oldCopy("cloud-1", 28);
      const { code, out } = await run({ answer: "sim\n" });
      expect(out).toMatch(/cloud-1, de [\d/]+: vence em [\d/]+, antes da próxima cópia\./);
      expect(code).toBe(0);
      expectClosed(out);
      expect(folders()).not.toContain("cloud-1");
    },
    TIMEOUT,
  );

  it.each([["s\n"], ["\n"], [""], ["não\n"]])(
    "1 vencida e a resposta %j: não apaga",
    async (answer) => {
      oldCopy("cloud-1", 31);
      const { code, out } = await run({ answer });
      expect(out).toContain("cloud-1, de ");
      expect(out).toContain("Nada foi apagado.");
      expect(code).toBe(0);
      expect(folders()).toContain("cloud-1");
    },
    TIMEOUT,
  );

  it(
    "a cópia de hoje não passou: a antiga vencida fica, e nem há pergunta",
    async () => {
      oldCopy("cloud-1", 31);
      const { out } = await run({ answer: "sim\n", env: { FAKE: "restore-differs" } });
      expect(out).toMatch(/venceu em [\d/]+, mas fica/);
      expect(out).not.toContain("Digite sim");
      expect(folders()).toContain("cloud-1");
    },
    TIMEOUT,
  );
});

describe("cloud-weekly: antes de começar", () => {
  it(
    "duas ao mesmo tempo: a segunda sai sem mexer na conta da primeira",
    async () => {
      const first = run();
      while (!calls().includes("login")) await new Promise((next) => setTimeout(next, 20));
      const second = await run();
      expect(second.out).toContain("já está rodando em outra janela");
      expect(second.code).toBe(2);
      const { code, out } = await first;
      expect(code).toBe(0);
      expectClosed(out);
      expect(calls().filter((name) => name === "login")).toHaveLength(1);
      expect(calls().filter((name) => name === "logout")).toHaveLength(1);
      expect(folders()).toHaveLength(1);
    },
    TIMEOUT,
  );

  it(
    "recusa a pasta no projeto, no OneDrive e por atalho, sem chamar nada",
    async () => {
      const inProject = await run({ env: { HOME: dir, USERPROFILE: dir } });
      expect(inProject.out).toContain("fica na pasta do projeto");
      const inDrive = await run({ env: { OneDrive: home } });
      expect(inDrive.out).toContain("fica no OneDrive");
      mkdirSync(join(home, "outra"));
      symlinkSync(join(home, "outra"), copies(), "junction");
      const shortcut = await run();
      expect(shortcut.out).toContain("é um atalho para outra pasta");
      for (const { code } of [inProject, inDrive, shortcut]) expect(code).toBe(2);
      expect(calls()).toEqual([]);
      expect(existsSync(join(dir, "beltflow-copias"))).toBe(false);
    },
    TIMEOUT,
  );

  it(
    "recusa o acesso guardado numa variável, que sair da conta não fecha, sem mostrá-lo",
    async () => {
      const { code, out } = await run({ env: { SUPABASE_ACCESS_TOKEN: TOKEN } });
      expect(out).toContain("Remove-Item Env:SUPABASE_ACCESS_TOKEN");
      expect(out).not.toContain(TOKEN);
      expect(code).toBe(2);
      expect(calls()).toEqual([]);
    },
    TIMEOUT,
  );
});
