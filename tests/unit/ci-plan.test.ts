import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  affects,
  BROWSER_LABEL,
  decide,
  type Facts,
  type Job,
  MAX_FILES,
  passed,
} from "../../scripts/lib/ci-plan.mjs";

// Os testes do GitHub dentro da cota: o que cada trabalho precisa rodar. O perigo é pular o que devia rodar
// e o check sair verde sem testar nada. Por isso toda dúvida roda.

const ROOT = process.cwd();
const SCREEN = "src/app/page.tsx";
const DATABASE = "supabase/migrations/20270201000100_new.sql";
const DOCUMENT = "docs/ROADMAP.md";

describe("que arquivo interessa a cada trabalho", () => {
  it.each<[string, Job[]]>([
    [SCREEN, ["app", "browser"]],
    ["tests/e2e/portal.spec.ts", ["app", "browser"]],
    ["public/brand/beltflow-icone-app-192.png", ["app", "browser"]],
    ["next.config.ts", ["app", "browser"]],
    [".github/workflows/browser.yml", ["app", "browser"]],
    // Arquivo que ninguém previu conta como código.
    ["qualquer-coisa.toml", ["app", "browser"]],
    [DATABASE, ["app", "database", "browser"]],
    ["supabase/tests/database/59_cross_academy_writers.sql", ["app", "database", "browser"]],
    ["supabase/config.jsonc", ["app", "database", "browser"]],
    ["scripts/db-clones.mjs", ["app", "database", "browser"]],
    [".github/workflows/ci.yml", ["app", "database", "browser"]],
    // A versão do Supabase e a do Node vêm destes.
    ["package-lock.json", ["app", "database", "browser"]],
    ["package.json", ["app", "database", "browser"]],
    [".nvmrc", ["app", "database", "browser"]],
    // Gerado do banco.
    ["src/types/database.ts", ["app", "database", "browser"]],
    [DOCUMENT, []],
    ["CLAUDE.md", []],
    [".claude/skills/beltflow-brand/SKILL.md", []],
    ["docs/legal/lawyer/anexo.docx", []],
    ["docs/sprints/sprint-14/captures/mural.png", []],
    ["brand/social/instagram/LEGENDAS.md", []],
    ["brand/mascot/beltinho/beltinho.svg", []],
    // Moram em docs/ e brand/, e um teste lê.
    ["docs/SECURITY_ADVISOR.md", ["database"]],
    ["docs/test-data/alunos-ficticios.csv", ["app"]],
    ["docs/CLOUD_RUNBOOK.md", ["app"]],
    ["docs/sprints/sprint-10/PR_MAIN.md", ["app"]],
    ["docs/design/temas/check.mjs", ["app"]],
    ["docs/sprints/sprint-06/check-pdf.mjs", ["app", "browser"]],
    ["brand/logo/beltflow-favicon.svg", ["app"]],
    ["brand/exports/png/beltflow-favicon-16.png", ["app"]],
    ["brand/fonts/Manrope-Bold.ttf", ["app", "browser"]],
    // Parecem documento, e não são.
    ["src/docs/page.tsx", ["app", "browser"]],
    ["docsify.config.js", ["app", "browser"]],
  ])("%s", (path, jobs) => {
    const all: Job[] = ["app", "database", "browser"];
    expect(all.filter((job) => affects(job, path))).toEqual(jobs);
  });

  /**
   * Os textos "docs/..." e "brand/..." do código, também montados com join("docs", ...), que existem de fato. Não vê
   * .md de fora dessas pastas, caminho montado com variável nem a pasta inteira: aí a linha é posta à mão (decisão Q3).
   */
  function documentsIn(...places: string[]) {
    const files = places.flatMap((place) =>
      statSync(place).isDirectory()
        ? readdirSync(place, { recursive: true, encoding: "utf8" }).map((name) => join(place, name))
        : [place],
    );
    const found = files
      // As próprias regras e esta tabela citam documentos sem ler nenhum.
      .filter((file) => /\.m?[jt]sx?$/.test(file) && !/ci-plan\./.test(file))
      .flatMap((file) => {
        const code = readFileSync(file, "utf8").replace(/^\s*(?:\/\/|\/?\*).*$/gm, "");
        const whole = [...code.matchAll(/(?<!\\)["'`](?:\.{1,2}\/)*((?:docs|brand)\/[^"'`$*]+)/g)];
        const joined = [...code.matchAll(/"(docs|brand)"((?:,\s*"[^"]+")+)/g)];
        return [
          ...whole.map(([, path]) => path!),
          ...joined.map(([, top, rest]) => [top, ...rest!.matchAll(/[^",\s]+/g)].join("/")),
        ];
      })
      // "brand/fonts/Manrope-*.ttf" vira a pasta.
      .map((path) => (existsSync(path) ? path : dirname(path)))
      .filter((path) => path.includes("/") && existsSync(path))
      .map((path) => (statSync(path).isDirectory() ? `${path.replace(/\/$/, "")}/x` : path));
    return [...new Set(found)];
  }

  it.each<[Job, string[], string]>([
    ["app", ["tests/unit", "src", "brand/scripts", "next.config.ts"], "brand/exports/png/x"],
    ["browser", ["tests/e2e", "src", "next.config.ts"], "docs/sprints/sprint-06/check-pdf.mjs"],
    ["database", ["scripts"], "docs/SECURITY_ADVISOR.md"],
  ])("%s: documento que o código lê não é só documento", (job, places, known) => {
    const documents = documentsIn(...places);
    expect(documents).toContain(known);
    // Falhou aqui? Um teste passou a ler este arquivo: ponha a linha dele em AFFECTS (scripts/lib/ci-plan.mjs).
    expect(documents.filter((path) => !affects(job, path))).toEqual([]);
  });

  it("documento não entra na montagem do app: o Tailwind lê só src/", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain('@import "tailwindcss" source("../../src");');
  });
});

describe("a tabela de decisões", () => {
  const pullRequest = (target: string, files: string[], more: Partial<Facts> = {}): Facts => ({
    ...{ isPrivate: true, event: "pull_request", target, labels: [], files },
    ...more,
  });
  const merge = (target: string, files: string[], more: Partial<Facts> = {}): Facts => ({
    ...{ isPrivate: true, event: "push", target, labels: [], files, provenByPr: false },
    ...more,
  });
  const open = { isPrivate: false };
  const doubt = { doubt: "não deu para listar", files: [] };
  const asked = { labels: ["bug", BROWSER_LABEL] };
  const [yes, no] = [true, false];

  // O CI não abre rodada para etiqueta nem à mão, e a suíte do navegador não roda depois do merge: "null".
  it.each<[string, Facts, boolean | null, boolean | null, boolean | null]>([
    // Público: como sempre foi.
    ["público, PR de tela", pullRequest("develop", [SCREEN], open), yes, yes, yes],
    ["público, PR só de documento", pullRequest("develop", [DOCUMENT], open), yes, yes, no],
    ["público, PR para o main", pullRequest("main", [SCREEN], open), yes, yes, yes],
    ["público, na dúvida", pullRequest("develop", [], { ...open, ...doubt }), yes, yes, yes],
    ["público, depois do merge", merge("develop", [DOCUMENT], open), yes, yes, null],

    // Privado, PR para o develop: o navegador só com a etiqueta.
    ["PR de tela", pullRequest("develop", [SCREEN]), yes, no, no],
    ["PR de banco", pullRequest("develop", [SCREEN, DATABASE]), yes, yes, no],
    ["PR só de documento", pullRequest("develop", [DOCUMENT, "CLAUDE.md"]), no, no, no],
    ["PR de documento e tela", pullRequest("develop", [DOCUMENT, SCREEN]), yes, no, no],
    ["PR na dúvida", pullRequest("develop", [], doubt), yes, yes, no],
    ["PR de tela com a etiqueta", pullRequest("develop", [SCREEN], asked), yes, no, yes],
    ["PR de documento com a etiqueta", pullRequest("develop", [DOCUMENT], asked), no, no, yes],

    // Privado, PR para o main: a suíte do navegador sempre que muda o app.
    ["publicar tela", pullRequest("main", [SCREEN]), yes, no, yes],
    ["publicar banco", pullRequest("main", [SCREEN, DATABASE]), yes, yes, yes],
    ["publicar só documento", pullRequest("main", [DOCUMENT]), no, no, no],
    ["publicar na dúvida", pullRequest("main", [], doubt), yes, yes, yes],

    // Privado, depois do merge.
    ["merge provado pelo PR", merge("develop", [DATABASE], { provenByPr: true }), no, no, null],
    ["merge com mistura nova, de tela", merge("develop", [SCREEN]), yes, no, null],
    ["merge com mistura nova, de banco", merge("develop", [DATABASE]), yes, yes, null],
    ["merge só de documento", merge("develop", [DOCUMENT]), no, no, null],
    ["merge na dúvida", merge("develop", [], doubt), yes, yes, null],
    ["publicação", merge("main", [DOCUMENT], { provenByPr: true }), yes, yes, null],
  ])("%s", (_, facts, app, database, browser) => {
    const expected = { app, database, browser };
    for (const job of ["app", "database", "browser"] as const) {
      if (expected[job] !== null)
        expect([job, decide(job, facts).run]).toEqual([job, expected[job]]);
    }
  });

  it("pôr uma etiqueta só abre a suíte do navegador se for a dela, público ou privado", () => {
    for (const isPrivate of [true, false]) {
      const label = (newLabel: string, labels = [newLabel]) =>
        decide("browser", pullRequest("main", [SCREEN], { isPrivate, newLabel, labels })).run;
      expect(label(BROWSER_LABEL)).toBe(true);
      expect(label("bug")).toBe(false);
      // A outra já estava no PR: a rodada dela não se repete.
      expect(label("bug", ["bug", BROWSER_LABEL])).toBe(false);
    }
  });

  it("pedida à mão, a suíte do navegador roda sempre", () => {
    const facts = {
      isPrivate: true,
      event: "workflow_dispatch",
      target: "x",
      labels: [],
      files: [],
    };
    expect(decide("browser", facts).run).toBe(true);
  });

  it("a resposta diz por quê", () => {
    expect(decide("app", pullRequest("develop", [DOCUMENT, SCREEN])).why).toBe(`mudou "${SCREEN}"`);
    expect(decide("app", pullRequest("develop", [], doubt)).why).toContain("não deu para listar");
  });
});

describe("a rodada de antes passou", () => {
  it.each<[boolean, (string | null)[]]>([
    [true, ["success"]],
    [true, ["cancelled", "success"]],
    [false, []],
    [false, ["cancelled"]],
    [false, ["failure"]],
    [false, ["success", "failure"]],
    // Ainda rodando.
    [false, ["success", null]],
    [false, ["skipped"]],
    [false, ["timed_out"]],
  ])("%s: %j", (expected, conclusions) => {
    expect(passed(conclusions.map((conclusion) => ({ conclusion })))).toBe(expected);
  });
});

describe("scripts/ci-plan.mjs num repositório de verdade", () => {
  // Cada caso são alguns processos do Git: folga para máquina ocupada.
  const TIMEOUT = 120_000;
  type Files = Record<string, string | null>;
  const SEED = "supabase/seed.sql";

  /** O histórico inteiro: os pais de cada commit e o que ele muda em relação ao primeiro. `null` apaga. */
  const commits: Record<string, { parents: string[]; files: Files }> = {};
  const commit = (name: string, parents: string[], files: Files) => {
    commits[name] = { parents, files };
  };
  /** A mistura do PR com o destino: é o que o GitHub baixa para testar e também o que o merge grava. */
  const merge = (name: string, target: string, tip: string) =>
    commit(name, [target, tip], commits[tip]!.files);

  commit("start", [], { [SCREEN]: "1", [SEED]: "1", [DOCUMENT]: "1" });
  // Com acento, o Git escreveria o nome entre aspas e em códigos, e ele não pareceria estar em docs/.
  commit("notes", ["start"], { "docs/anotações do dia.md": "1", "CLAUDE.md": "1" });
  commit("screen", ["start"], { [SCREEN]: "2" });
  commit("database", ["start"], { [SCREEN]: "2", [DATABASE]: "1" });
  commit("moved", ["start"], { [SEED]: null, "docs/seed.sql": "1" });
  commit("nothing", ["start"], {});
  const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => [`docs/many/${i}.md`, "1"]);
  commit("huge", ["start"], Object.fromEntries(many));
  for (const tip of Object.keys(commits).slice(1)) merge(`start+${tip}`, "start", tip);

  // O develop andou: outro PR, que mexe no banco, entrou antes.
  commit("other", ["start"], { "supabase/other.sql": "1" });
  merge("ahead", "start", "other");
  merge("ahead+screen", "ahead", "screen");
  merge("ahead+database", "ahead", "database");
  // E depois desfez o que esse outro trouxe.
  commit("undo", ["ahead"], { "supabase/other.sql": null });
  merge("undone", "ahead", "undo");
  merge("undone+database", "undone", "database");
  // Um PR feito em cima de outro, que entrou antes.
  commit("stacked", ["database"], { "src/lib/x.ts": "1" });
  merge("start+database+stacked", "start+database", "stacked");
  // Envios que não são o merge de um PR.
  commit("by-hand", ["start", "screen"], { [SCREEN]: "2", [DATABASE]: "1" });
  commit("two-commits", ["screen"], { [DOCUMENT]: "2" });
  commit("rewritten", [], { [DOCUMENT]: "1" });

  let base: string;
  let repo: string;
  let server: Server;
  const sha: Record<string, string> = {};
  const nameOf = (id: string) => Object.keys(sha).find((name) => sha[name] === id);
  /** Como terminou o CI de cada commit ("nome evento"). Sem linha aqui, terminou verde. */
  let results: Record<string, string[]>;
  /** O nome das rodadas. O das de PR começa pelo destino (`run-name` do ci.yml). */
  let runName: string;
  let status: number;
  let asked: string[];

  // Sem as variáveis GIT_* de quem chamou nem a configuração do Git desta máquina (secret-scan.test.ts).
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (/^(GIT|GITHUB)_/i.test(name)) delete env[name];
  Object.assign(env, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
  const git = (args: string[], input?: string) =>
    execFileSync("git", args, { cwd: repo, env, input, encoding: "utf8", stdio: "pipe" }).trim();

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), "beltflow ci "));
    repo = base;
    git(["init", "-q", "--bare", "repo.git"]);
    repo = join(base, "repo.git");
    // Um processo só cria todos os commits: um `git commit` para cada levaria minutos em máquina ocupada.
    const names = Object.keys(commits);
    const data = (text: string) => `data ${Buffer.byteLength(text)}\n${text}\n`;
    const stream = names.map((name, i) => {
      const { parents, files } = commits[name]!;
      const [first, second] = parents.map((parent) => `:${names.indexOf(parent) + 1}\n`);
      return [
        `commit refs/heads/c${i}\nmark :${i + 1}\n`,
        `committer Teste <teste@example.invalid> ${1_800_000_000 + i} +0000\n${data(name)}`,
        first ? `from ${first}` : "",
        second ? `merge ${second}` : "",
        ...Object.entries(files).map(([path, content]) =>
          content === null ? `D ${path}\n` : `M 100644 inline ${path}\n${data(content)}`,
        ),
      ].join("");
    });
    const marks = join(base, "marks");
    git(["fast-import", "--quiet", `--export-marks=${marks}`], stream.join(""));
    for (const line of readFileSync(marks, "utf8").trim().split("\n")) {
      const [mark, id] = line.split(" ");
      sha[names[Number(mark!.slice(1)) - 1]!] = id!;
    }

    server = createServer((request, response) => {
      const { pathname, searchParams } = new URL(request.url!, "http://github");
      const question = `${nameOf(searchParams.get("head_sha")!)} ${searchParams.get("event")}`;
      asked.push(`${question} ${pathname} ${request.headers.authorization}`);
      const conclusions = results[question] ?? ["success"];
      const runs = conclusions.map((conclusion) => ({ conclusion, display_title: runName }));
      response.statusCode = status;
      response.end(JSON.stringify({ workflow_runs: runs }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  }, TIMEOUT);

  beforeEach(() => {
    results = {};
    runName = "[develop] Um PR";
    status = 200;
    asked = [];
  });

  afterAll(() => {
    server?.close();
    rmSync(base, { recursive: true, force: true, maxRetries: 5 });
  });

  /** O evento de um PR, com a mistura `on` baixada. */
  const opened = (on: string, target = "develop") => ({
    action: "synchronize",
    pull_request: {
      ...{ base: { ref: target }, head: { sha: sha[commits[on]!.parents[1]!]! } },
      labels: [] as object[],
    },
  });
  /** O evento do envio que deixou o commit `on` no destino. */
  const pushed = (on: string, before = commits[on]!.parents[0]!, target = "develop") => ({
    ...{ ref: `refs/heads/${target}`, before: sha[before], after: sha[on] },
  });

  async function plan(job: string, on: string, event: object, more: Record<string, string> = {}) {
    const file = (name: string) => join(base, name);
    writeFileSync(join(repo, "HEAD"), `${sha[on]}\n`);
    writeFileSync(file("event.json"), JSON.stringify({ repository: { private: true }, ...event }));
    for (const name of ["output", "summary"]) writeFileSync(file(name), "");
    const variables = {
      GITHUB_EVENT_NAME: "pull_request" in event ? "pull_request" : "push",
      GITHUB_EVENT_PATH: file("event.json"),
      GITHUB_OUTPUT: file("output"),
      GITHUB_STEP_SUMMARY: file("summary"),
      GITHUB_REPOSITORY: "conta/projeto",
      GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      GITHUB_TOKEN: "ficticio",
    };
    const script = join(ROOT, "scripts/ci-plan.mjs");
    const { code, out } = await new Promise<{ code: unknown; out: string }>((resolve) => {
      execFile(
        process.execPath,
        [script, job],
        { cwd: repo, env: { ...env, ...variables, ...more } },
        (error, stdout, stderr) => resolve({ code: error?.code ?? 0, out: stdout + stderr }),
      );
    });
    const [output, summary] = ["output", "summary"].map((name) => readFileSync(file(name), "utf8"));
    return { code, out, output, summary };
  }
  /** A resposta tem de sair nos três lugares: o código do programa, a saída do passo e o motivo. */
  async function answers(expected: boolean, why: string, ...args: Parameters<typeof plan>) {
    const { code, out, output, summary } = await plan(...args);
    expect({ code, output }, out).toEqual({ code: 0, output: `run=${expected}\n` });
    expect(out).toContain(why);
    // O check que fica verde em segundos se explica na página da rodada.
    expect(summary).toBe(expected ? "" : out);
  }

  it.each<[string, Job, string, string, boolean, string]>([
    ["só documento", "app", "start+notes", "develop", false, "só mudaram documentos"],
    ["só documento", "database", "start+notes", "develop", false, "não mudou nada do banco"],
    ["de tela, atrás", "database", "ahead+screen", "develop", false, "não mudou nada do banco"],
    ["que tira do banco", "database", "start+moved", "develop", true, `mudou "${SEED}"`],
    ["enorme", "app", "start+huge", "develop", true, `(${MAX_FILES + 1} arquivos)`],
    ["sem mudança", "app", "start+nothing", "develop", true, "(0 arquivos)"],
    ["empilhado", "app", "start+notes", "feature/a", true, "(o destino é feature/a)"],
    ["de tela", "browser", "start+screen", "develop", false, "rodam no PR para o main"],
    ["para o main", "browser", "start+screen", "main", true, `mudou "${SCREEN}"`],
  ])(
    "PR %s: %s em %s para %s → %s",
    async (_, job, on, target, expected, why) =>
      answers(expected, why, job, on, opened(on, target)),
    TIMEOUT,
  );

  it(
    "PR baixado pela metade: outro commit, ou sem o histórico",
    async () => {
      const event = opened("start+notes");
      await answers(true, "não é este PR", "app", "start+screen", event);
      // É assim que o Git marca o que veio com fetch-depth: 1.
      writeFileSync(join(repo, "shallow"), `${sha["start+notes"]}\n`);
      try {
        await answers(true, "não é este PR", "app", "start+notes", event);
      } finally {
        rmSync(join(repo, "shallow"));
      }
      await answers(false, "só mudaram documentos", "app", "start+notes", event);
    },
    TIMEOUT,
  );

  it(
    "as etiquetas vêm do evento",
    async () => {
      const event = opened("start+notes");
      event.pull_request.labels.push({ name: BROWSER_LABEL });
      await answers(true, `"${BROWSER_LABEL}" pede`, "browser", "start+notes", event);
      const other = { ...event, action: "labeled", label: { name: "bug" } };
      await answers(false, `"bug" não pede`, "browser", "start+notes", other);
    },
    TIMEOUT,
  );

  it.each([{ private: false }, {}, { private: "true" }])(
    "público, ou sem saber (%j): roda tudo, sem perguntar nada",
    async (repository) => {
      const event = { ...opened("start+notes"), repository };
      await answers(true, "repositório público", "app", "start+notes", event);
      await answers(false, "só mudaram documentos", "browser", "start+notes", event);
      expect(asked).toEqual([]);
    },
    TIMEOUT,
  );

  it.each<[string, Job, string, boolean, string]>([
    ["o PR em dia provou", "database", "start+database", false, "o PR já passou"],
    ["o PR em cima de outro provou", "app", "start+database+stacked", false, "o PR já passou"],
    ["só documento", "app", "start+notes", false, "só mudaram documentos"],
    ["o develop andou, de tela", "app", "ahead+screen", true, `mudou "${SCREEN}"`],
    ["o develop andou, de tela", "database", "ahead+screen", false, "não mudou nada do banco"],
    ["o develop andou, de banco", "database", "ahead+database", true, `mudou "${DATABASE}"`],
    ["o develop andou e desfez", "database", "undone+database", true, `mudou "${DATABASE}"`],
    ["merge com algo a mais", "database", "by-hand", true, `mudou "${DATABASE}"`],
    ["commit direto", "app", "screen", true, `mudou "${SCREEN}"`],
  ])(
    "depois do merge, %s: %s em %s → %s",
    async (_, job, on, expected, why) => answers(expected, why, job, on, pushed(on)),
    TIMEOUT,
  );

  it.each<[string, string]>([
    ["o PR empilhado que mudou de destino", "[feature/a] Um PR"],
    ["o título que imita o destino", "[feature/a] [develop] Um PR"],
    ["a rodada que não diz o destino", "Um PR"],
  ])(
    "depois do merge, só prova o que foi testado contra o develop: %s não prova",
    async (_, name) => {
      runName = name;
      const on = "start+database+stacked";
      await answers(true, 'mudou "src/lib/x.ts"', "app", on, pushed(on));
    },
    TIMEOUT,
  );

  it("o develop que andou e desfez tem o mesmo conteúdo do PR: só o histórico mostra a diferença", () => {
    const trees = ["undone+database", "database"].map((name) => `${sha[name]}^{tree}`);
    const [landed, tip] = git(["rev-parse", ...trees]).split("\n");
    expect(landed).toBe(tip);
  });

  it(
    "pergunta pela rodada de antes e pela do PR, com a chave do trabalho",
    async () => {
      await answers(false, "", "database", "start+database", pushed("start+database"));
      const runs = "/repos/conta/projeto/actions/workflows/ci.yml/runs Bearer ficticio";
      expect(asked).toEqual([`start push ${runs}`, `database pull_request ${runs}`]);
    },
    TIMEOUT,
  );

  it.each<[string, Record<string, string[]>, number, string]>([
    ["o PR ficou vermelho", { "database pull_request": ["failure"] }, 200, "mudou"],
    ["o PR não foi testado", { "database pull_request": [] }, 200, "mudou"],
    ["a de antes foi interrompida", { "start push": ["cancelled"] }, 200, "(a rodada de antes"],
    ["o GitHub recusou", {}, 403, "(o GitHub respondeu 403)"],
  ])(
    "depois do merge, sem a prova, roda: %s",
    async (_, runs, code, why) => {
      results = runs;
      status = code;
      await answers(true, why, "database", "start+database", pushed("start+database"));
    },
    TIMEOUT,
  );

  it(
    "na dúvida, roda: GitHub fora do ar, dois commits de uma vez, histórico refeito e evento perdido",
    async () => {
      const event = pushed("start+database");
      const nobody = { GITHUB_API_URL: "http://127.0.0.1:1" };
      await answers(true, "na dúvida", "database", "start+database", event, nobody);
      const notMerge = "(não é um merge só";
      await answers(true, notMerge, "app", "two-commits", pushed("two-commits", "start"));
      await answers(true, notMerge, "app", "rewritten", pushed("rewritten", "start"));
      const lost = { GITHUB_EVENT_PATH: join(base, "nao-existe.json") };
      await answers(true, "na dúvida", "app", "start", {}, lost);
    },
    TIMEOUT,
  );

  it(
    "publicação no main: roda tudo, mesmo o que o PR já provou",
    async () => {
      const event = pushed("start+notes", "start", "main");
      await answers(true, "é a publicação", "database", "start+notes", event);
    },
    TIMEOUT,
  );

  it(
    "com o nome do trabalho errado, falha em voz alta",
    async () => {
      const { code, out, output } = await plan("banco", "start", {});
      expect({ code, output }).toEqual({ code: 1, output: "" });
      expect(out).toContain("app | database | browser");
    },
    TIMEOUT,
  );
});

describe("os arquivos de .github/workflows", () => {
  const workflow = (name: string) =>
    readFileSync(join(ROOT, ".github/workflows", name), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/^\s*#.*\n/gm, "");
  /** O começo de um trabalho e os passos dele, sem os comentários. */
  function job(source: string, id: string) {
    const body = source.split(`\n  ${id}:\n`)[1]!.split(/\n {2}(?=\w)/)[0]!;
    const [head, ...steps] = body.split(/\n {6}- /);
    return { head: head!, steps };
  }
  const CONDITION = "if: steps.plan.outputs.run != 'false'";
  const ci = workflow("ci.yml");
  const browser = workflow("browser.yml");

  it.each([
    ["app", "Lint, typecheck, unit tests, build"],
    ["database", "Database (migrations + pgTAP RLS tests)"],
  ])("%s é check obrigatório: nunca é pulado por fora", (id, name) => {
    const { head } = job(ci, id);
    // A proteção das branches procura este nome (docs/CLOUD_RUNBOOK.md, seção 8).
    expect(head).toContain(`    name: ${name}\n`);
    expect(head).not.toMatch(/^ {4}(?:if|needs|strategy|continue-on-error):/m);
    expect(ci).toContain("on:\n  pull_request:\n  push:\n    branches: [main, develop]\n\n");
  });

  it.each(["app", "database"])("%s: a decisão vem logo depois de baixar o código", (id) => {
    const [checkout, plan] = job(ci, id).steps;
    expect(checkout).toMatch(/^uses: actions\/checkout@\S+\n +with:\n +fetch-depth: 0$/);
    // Com o "|| true", um defeito no script não deixa o check vermelho: sem resposta, os testes rodam.
    expect(plan).toContain(`id: plan\n        run: node scripts/ci-plan.mjs ${id} || true\n`);
    expect(plan).toContain("GITHUB_TOKEN: ${{ github.token }}");
  });

  it("ci.yml: a rodada diz o destino do PR, e a chave do trabalho lê as rodadas anteriores", () => {
    const name = "format('[{0}] {1}', github.base_ref, github.event.pull_request.title)";
    expect(ci).toContain(`\nrun-name: \${{ github.base_ref && ${name} || '' }}\n`);
    expect(ci).toContain("\npermissions:\n  contents: read\n  actions: read\n");
  });

  it("todo passo depois da decisão a obedece, menos a busca de segredos, que roda sempre", () => {
    const loose = ["app", "database"].flatMap((id) =>
      job(ci, id)
        .steps.slice(2)
        .filter((step) => !step.includes(CONDITION)),
    );
    // Um passo novo apareceu aqui? Ponha nele o mesmo `if` dos outros.
    expect(loose.map((step) => step.split("\n")[0])).toEqual([
      "uses: actions/setup-node@v4",
      "name: Secret scan (all commits)",
    ]);
    expect(loose.join("\n")).not.toMatch(/\bif:/);
    // Guardar o cache sem ter instalado nada faz o setup-node terminar em erro.
    expect(loose[0]).toContain("cache: ${{ steps.plan.outputs.run != 'false' && 'npm' || '' }}");
  });

  it.each(["app", "database"] as const)("%s: o arquivo que um passo cita faz ele rodar", (id) => {
    const words = job(ci, id).steps.flatMap((step) => step.split(/[\s'"]+/));
    const files = words.filter((word) => word.includes("/") && existsSync(join(ROOT, word)));
    expect(files).toContain("scripts/ci-plan.mjs");
    // Falhou aqui? Ponha a linha do arquivo em AFFECTS (scripts/lib/ci-plan.mjs).
    expect(files.filter((path) => !affects(id, path))).toEqual([]);
  });

  it("a suíte do navegador: PR para o develop e o main, etiqueta e pedido à mão, sem filtro por cima", () => {
    expect(browser).toContain(
      "on:\n  pull_request:\n    types: [opened, synchronize, reopened, labeled]\n" +
        "    branches: [main, develop]\n  workflow_dispatch:\n\n",
    );
    // Sem uma destas linhas, a decisão falha ou não chega ao outro trabalho, e a suíte roda sempre.
    const plan = job(browser, "plan");
    expect(plan.steps[0]).toMatch(/^uses: actions\/checkout@\S+\n +with:\n +fetch-depth: 2$/);
    expect(plan.steps[1]).toContain("id: plan\n        run: node scripts/ci-plan.mjs browser\n");
    expect(plan.head).toContain("    outputs:\n      run: ${{ steps.plan.outputs.run }}\n");
    const { head } = job(browser, "browser");
    expect(head).toContain("needs: plan\n");
    expect(head).toContain("if: ${{ !cancelled() && needs.plan.outputs.run != 'false' }}\n");
  });

  it("um envio novo interrompe a suíte do anterior, e uma etiqueta qualquer não", () => {
    const other = `github.event.action == 'labeled' && github.event.label.name != '${BROWSER_LABEL}'`;
    const group = `browser-\${{ github.ref }}-\${{ ${other} && github.run_id || 'suite' }}`;
    // No trabalho, o grupo só valeria depois do "plan", e o envio velho poderia cancelar o novo.
    expect(browser.match(/^ *concurrency:\n.*\n.*$/gm)).toEqual([
      `concurrency:\n  group: ${group}\n  cancel-in-progress: true`,
    ]);
  });

  it("todo trabalho tem limite de tempo: travado, gastaria 6 horas da cota", () => {
    for (const [source, ids] of [
      [ci, ["app", "database"]],
      [browser, ["plan", "browser"]],
    ] as const) {
      expect(source.match(/^ {4}runs-on:/gm)).toHaveLength(ids.length);
      for (const id of ids) expect(job(source, id).head).toMatch(/^ {4}timeout-minutes: \d+$/m);
    }
  });
});
