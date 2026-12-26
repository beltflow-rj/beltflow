import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { applyExceptions, compareApi } from "../../scripts/lib/api-compat.mjs";

// Publicar com a academia usando (docs/CLOUD_RUNBOOK.md, seção 11): o banco novo quebra a versão no ar?
// Conferido em 25/12/2026 com um PostgREST de verdade, num banco à parte. As 65 migrations, uma a uma: das 12.960
// chamadas que a versão anterior aceitava, ele só recusou as das cinco funções que o api-compat acusa. E cada mudança
// de "cada tipo de mudança": o app antigo falhou nas que ele acusa ou manda conferir, e em nenhuma que ele deixa passar.

const ROOT = process.cwd();
const REAL = readFileSync(join(ROOT, "src/types/database.ts"), "utf8");

type Parts = { tables?: string[]; views?: string[]; functions?: string[]; enums?: string[] };

/** Um database.ts como o CLI do Supabase grava, só com o que o caso usa. */
const database = ({ tables = [], views = [], functions = [], enums = [] }: Parts) => {
  const block = (members: string[]) => `{\n${members.join(",\n") || "[_ in never]: never"}\n}`;
  return `export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]
export type Database = {
  "public": {
    Tables: ${block(tables)}
    Views: ${block(views)}
    Functions: ${block(functions)}
    Enums: ${block(enums)}
    CompositeTypes: ${block([])}
  }
}
`;
};
const ids = (before: Parts, after: Parts, breaks = true) =>
  compareApi(database(before), database(after))
    .filter((finding) => finding.breaks === breaks)
    .map(({ id }) => id);

describe("migrations que já aconteceram", () => {
  // O que o CLI gravou no database.ts antes e depois de cada uma (git log -- src/types/database.ts).
  const enums = [`"payment_method": "pix"|"cash"|"card"|"transfer"|"other"`];
  const REAL_CHANGES: [migration: string, name: string, was: string, now: string, ids: string[]][] =
    [
      [
        "20261228000400_actions_review_fixes",
        "act_on_alert",
        `{ Args: { "p_alert_id": string,"p_channel": string,"p_note"?: string,"p_outcome": string }; Returns: string }`,
        `{ Args: { "p_academy_id": string,"p_alert_id": string,"p_channel": string,"p_note"?: string,"p_outcome": string }; Returns: string }`,
        ["Functions.act_on_alert(p_academy_id) required"],
      ],
      [
        "20261228000400_actions_review_fixes",
        "alert_history",
        `{ Args: { "p_alert_id": string }; Returns: { "actor_name": string,"channel": string,"created_at": string,"evidence": Json,"id": string,"kind": string,"note": string,"outcome": string,"reason": string,"snoozed_until": string }[] }`,
        `{ Args: { "p_academy_id": string,"p_alert_id": string }; Returns: { "actor_name": string,"channel": string,"created_at": string,"evidence": Json,"id": string,"kind": string,"note": string,"outcome": string,"reason": string,"snoozed_until": string }[] }`,
        ["Functions.alert_history(p_academy_id) required"],
      ],
      [
        "20261228000400_actions_review_fixes",
        "list_alerts",
        `{ Args: { "p_academy_id": string,"p_include_snoozed"?: boolean,"p_kind"?: string,"p_subject_id"?: string }; Returns: { "contact": Json,"details": Json,"id": string,"kind": string,"opened_at": string,"snoozed_until": string,"status": string,"student_id": string,"subject_id": string,"subject_name": string,"subject_type": string }[] }`,
        `{ Args: { "p_academy_id": string,"p_include_snoozed"?: boolean,"p_kind"?: string,"p_limit"?: number,"p_offset"?: number,"p_subject_id"?: string }; Returns: { "contact": Json,"details": Json,"fact_on": string,"id": string,"kind": string,"last_action": Json,"opened_at": string,"snoozed_until": string,"status": string,"student_id": string,"subject_id": string,"subject_name": string,"subject_type": string }[] }`,
        [],
      ],
      [
        "20261219000300_security_hardening",
        "set_student_photo",
        `{ Args: { "p_path": string,"p_student_id": string }; Returns: undefined }`,
        `{ Args: { "p_path": string,"p_student_id": string }; Returns: string }`,
        [],
      ],
      [
        "20261223000400_payment_request_id",
        "record_payment",
        `{ Args: { "p_amount_cents": number,"p_invoice_id": string,"p_method": Database["public"]['Enums']["payment_method"],"p_paid_on": string,"p_reference": string }; Returns: string }`,
        `{ Args: { "p_amount_cents": number,"p_invoice_id": string,"p_method": Database["public"]['Enums']["payment_method"],"p_paid_on": string,"p_reference": string,"p_request_id"?: string }; Returns: string }`,
        [],
      ],
      [
        "20261226000300_portal_review_fixes",
        "create_portal_invitation",
        `{ Args: { "p_academy_id": string,"p_kind": string,"p_target_id": string }; Returns: { "invitation_id": string,"token": string }[] }`,
        `{ Args: { "p_academy_id": string,"p_kind": string,"p_target_id": string }; Returns: { "expires_at": string,"invitation_id": string,"token": string }[] }`,
        [],
      ],
      [
        "20270101000700_invoice_due_dates",
        "generate_invoices",
        `{ Args: { "p_academy_id": string,"p_competence": string }; Returns: number }`,
        `{ Args: { "p_academy_id": string,"p_cancelled_invoice_ids"?: (string)[],"p_competence": string }; Returns: number }`,
        [],
      ],
    ];

  it.each(REAL_CHANGES)("%s, %s", (_, name, was, now, expected) => {
    const version = (signature: string) => ({ functions: [`"${name}":\n${signature}`], enums });
    expect(ids(version(was), version(now))).toEqual(expected);
  });
});

describe("cada tipo de mudança", () => {
  const sum = (args: string, returns = "number") => `{ Args: ${args}; Returns: ${returns} }`;
  const SUM = sum(`{ "p_a": number,"p_b"?: number }`);
  const FUNCTIONS: [change: string, was: string, now: string | null, ids: string[]][] = [
    ["a função sumiu", SUM, null, ["Functions.f gone"]],
    ["parâmetro novo, com padrão", SUM, sum(`{ "p_a": number,"p_b"?: number,"p_c"?: number }`), []],
    [
      "parâmetro novo, obrigatório",
      SUM,
      sum(`{ "p_a": number,"p_b"?: number,"p_c": number }`),
      ["Functions.f(p_c) required"],
    ],
    [
      "função sem parâmetro que passou a pedir um",
      sum("Record<PropertyKey, never>"),
      sum(`{ "p_a": number }`),
      ["Functions.f(p_a) required"],
    ],
    [
      "parâmetro com outro nome",
      SUM,
      sum(`{ "p_a": number,"p_x"?: number }`),
      ["Functions.f(p_b) gone"],
    ],
    [
      "parâmetro com outro tipo",
      SUM,
      sum(`{ "p_a": number,"p_b"?: string }`),
      ["Functions.f(p_b) type"],
    ],
    [
      "parâmetro que perdeu o padrão",
      SUM,
      sum(`{ "p_a": number,"p_b": number }`),
      ["Functions.f(p_b) required"],
    ],
    ["parâmetro que ganhou padrão", SUM, sum(`{ "p_a"?: number,"p_b"?: number }`), []],
    [
      "duas versões que atendem à mesma chamada: a API recusa (PGRST203)",
      SUM,
      `${SUM} |\n${sum(`{ "p_a": number,"p_b"?: number,"p_c"?: number }`)}`,
      ["Functions.f ambiguous"],
    ],
    [
      "uma segunda versão que só atende à chamada nova",
      SUM,
      `${SUM} |\n${sum(`{ "p_a": number,"p_b": number,"p_c": number }`)}`,
      [],
    ],
    [
      "uma segunda versão que não aceita o que a chamada sempre manda",
      SUM,
      `${SUM} |\n${sum(`{ "p_b"?: number }`)}`,
      [],
    ],
    [
      "já eram duas versões assim, e continuam",
      `${SUM} |\n${sum(`{ "p_a": number,"p_b"?: number,"p_c"?: number }`)}`,
      `${SUM} |\n${sum(`{ "p_a": number,"p_b"?: number,"p_c"?: number }`)}`,
      [],
    ],
    [
      "das duas versões, só uma ficou",
      `${SUM} |\n${sum(`{ "p_x": string }`)}`,
      SUM,
      ["Functions.f(p_x) gone", "Functions.f(p_a) required"],
    ],
    [
      "o retorno perdeu um campo, e outro mudou de tipo",
      sum("{}", `{ "id": number,"label": string,"tags": (string)[] }[]`),
      sum("{}", `{ "id": string,"tags": (string)[] }[]`),
      ["Functions.f -> id type", "Functions.f -> label gone"],
    ],
    [
      "o retorno ganhou um campo",
      sum("{}", `{ "id": number }[]`),
      sum("{}", `{ "id": number,"label": string }[]`),
      [],
    ],
    ["o retorno mudou de tipo", sum("{}"), sum("{}", "string"), ["Functions.f -> type"]],
    ["parou de devolver", sum("{}"), sum("{}", "undefined"), ["Functions.f -> type"]],
    ["não devolvia nada, e agora devolve", sum("{}", "undefined"), sum("{}"), []],
    [
      "devolvia uma lista de textos, e agora de números",
      sum("{}", "(string)[]"),
      sum("{}", "(number)[]"),
      ["Functions.f -> type"],
    ],
    [
      "devolvia uma lista, e agora uma linha só",
      sum("{}", `{ "id": number }[]`),
      sum("{}", `{ "id": number }`),
      ["Functions.f -> type"],
    ],
    [
      "devolvia jsonb, e agora linhas",
      sum("{}", "Json"),
      sum("{}", `{ "id": number }[]`),
      ["Functions.f -> type"],
    ],
    [
      "devolvia jsonb, e agora uma lista dele",
      sum("{}", "Json"),
      sum("{}", "Json[]"),
      ["Functions.f -> type"],
    ],
    [
      "devolvia uma lista de jsonb, e agora de textos",
      sum("{}", "Json[]"),
      sum("{}", "(string)[]"),
      ["Functions.f -> type"],
    ],
    [
      "no retorno, um campo jsonb virou texto",
      sum("{}", `{ "id": number,"last_action": Json }[]`),
      sum("{}", `{ "id": number,"last_action": string }[]`),
      ["Functions.f -> last_action type"],
    ],
  ];
  it.each(FUNCTIONS)("função: %s", (_, was, now, expected) => {
    const version = (signature: string | null) => ({
      functions: signature ? [`"f":\n${signature}`] : [],
    });
    expect(ids(version(was), version(now))).toEqual(expected);
  });

  /** Uma tabela. O INSERT aceita ficar sem o que tem padrão ou pode ficar em branco. */
  const table = (row: string, insert = row, links: string[] = [], name = "t") =>
    `"${name}": {
      Row: { ${row} }
      ComputedFields: never
      Insert: { ${insert} }
      Update: { ${insert} }
      Relationships: [${links}]
    }`;
  const NOTES = table(`"id": number,"note": string | null`, `"id": number,"note"?: string | null`);
  const TABLES: [change: string, was: string, now: string[], ids: string[]][] = [
    ["a tabela sumiu", NOTES, [], ["Tables.t gone"]],
    [
      "coluna sumiu: um achado só, e não um na leitura e outro ao gravar",
      NOTES,
      [table(`"id": number`)],
      ["Tables.t.note gone"],
    ],
    [
      "coluna mudou de tipo",
      NOTES,
      [table(`"id": string,"note": string | null`, `"id": string,"note"?: string | null`)],
      ["Tables.t.id type"],
    ],
    [
      "coluna que nunca vinha em branco agora pode vir",
      table(`"name": string`),
      [table(`"name": string | null`, `"name"?: string | null`)],
      ["Tables.t.name type"],
    ],
    [
      "coluna nova e obrigatória ao gravar",
      NOTES,
      [
        table(
          `"id": number,"note": string | null,"origin": string`,
          `"id": number,"note"?: string | null,"origin": string`,
        ),
      ],
      ["Tables.t.origin required"],
    ],
    [
      "coluna nova, com padrão",
      NOTES,
      [
        table(
          `"id": number,"note": string | null,"origin": string`,
          `"id": number,"note"?: string | null,"origin"?: string`,
        ),
      ],
      [],
    ],
    [
      "coluna que podia ficar em branco e virou obrigatória",
      NOTES,
      [table(`"id": number,"note": string`)],
      ["Tables.t.note type", "Tables.t.note required"],
    ],
    [
      "coluna que o banco passou a calcular",
      table(`"id": number,"qty": number`, `"id": number,"qty"?: number`),
      [table(`"id": number,"qty": number`, `"id": number,"qty"?: never`)],
      ["Tables.t.qty type"],
    ],
    [
      "coluna jsonb que virou texto",
      table(`"evidence": Json | null`),
      [table(`"evidence": string | null`)],
      ["Tables.t.evidence type"],
    ],
  ];
  it.each(TABLES)("tabela: %s", (_, was, now, expected) => {
    expect(ids({ tables: [was] }, { tables: now })).toEqual(expected);
  });

  it("visão que sumiu, ou que perdeu uma coluna", () => {
    const view = (row: string) => `"v": { Row: { ${row} }\nRelationships: [] }`;
    const was = { views: [view(`"id": number | null,"name": string | null`)] };
    expect(ids(was, {})).toEqual(["Views.v gone"]);
    expect(ids(was, { views: [view(`"id": number | null`)] })).toEqual(["Views.v.name gone"]);
  });

  it("lista (enum): o valor que saiu quebra, dito uma vez só; o que entrou é para conferir", () => {
    const LIST = `Database["public"]['Enums']["belt"]`;
    const version = (values: string, name = "belt") => ({
      tables: [table(`"belt": ${LIST.replace("belt", name)}`)],
      functions: [`"f": { Args: { "p_belt": ${LIST.replace("belt", name)} }; Returns: undefined }`],
      enums: [`"${name}": ${values}`],
    });
    const was = version(`"white"|"blue"`);
    expect(ids(was, version(`"white"`))).toEqual(["Enums.belt blue gone"]);
    expect(ids(was, version(`"white"|"blue"|"black"`))).toEqual([]);
    expect(ids(was, version(`"white"|"blue"|"black"`), false)).toEqual(["Enums.belt black new"]);
    // Só o nome da lista mudou: a API manda e recebe os mesmos valores.
    expect(ids(was, version(`"white"|"blue"`, "color"))).toEqual([]);
    expect(ids(was, version(`"white"`, "color"))).toEqual([
      "Tables.t.belt type",
      "Functions.f(p_belt) type",
    ]);
  });

  /** Um vínculo, e um banco em que a tabela payments tem estes. */
  const link = (to: string, name = `payments_${to}_fkey`, isOneToOne = false) =>
    `{ foreignKeyName: "${name}"\nisOneToOne: ${isOneToOne}\nreferencedRelation: "${to}" }`;
  const linked = (links: string[], others = ["invoices", "people"]) => ({
    tables: [
      table(`"id": number`, undefined, links, "payments"),
      ...others.map((name) => table(`"id": number`, undefined, [], name)),
    ],
  });
  const [INVOICE, PERSON] = [link("invoices"), link("people")];
  const LINKS: [change: string, was: string[], now: string[], ids: string[]][] = [
    ["sumiu", [INVOICE, PERSON], [PERSON], ["Relationships.payments.payments_invoices_fkey gone"]],
    [
      "mudou de nome",
      [INVOICE],
      [link("invoices", "payments_bill_fkey")],
      ["Relationships.payments.payments_invoices_fkey gone"],
    ],
    [
      "vai para outra tabela, com o mesmo nome",
      [INVOICE],
      [link("people", "payments_invoices_fkey")],
      ["Relationships.payments.payments_invoices_fkey gone"],
    ],
    [
      "virou um para um",
      [INVOICE],
      [link("invoices", undefined, true)],
      ["Relationships.payments.payments_invoices_fkey type"],
    ],
    [
      "deixou de ser um para um",
      [link("invoices", undefined, true)],
      [INVOICE],
      ["Relationships.payments.payments_invoices_fkey type"],
    ],
    ["é novo, entre duas tabelas que não tinham nenhum", [PERSON], [PERSON, INVOICE], []],
  ];
  it.each(LINKS)("vínculo entre duas tabelas: %s", (_, was, now, expected) => {
    expect(ids(linked(was), linked(now))).toEqual(expected);
    expect(ids(linked(was), linked(now), false)).toEqual([]);
  });

  it("a tabela que sumiu já diz tudo: os vínculos dela não viram outro achado", () => {
    expect(ids(linked([INVOICE, PERSON]), linked([PERSON], ["people"]))).toEqual([
      "Tables.invoices gone",
    ]);
    expect(ids(linked([INVOICE]), { tables: linked([]).tables.slice(1) })).toEqual([
      "Tables.payments gone",
    ]);
  });

  it("segundo vínculo entre duas tabelas: não acusa, mas manda conferir", () => {
    const two = [INVOICE, link("invoices", "payments_refund_fkey")];
    expect(ids(linked([INVOICE]), linked(two))).toEqual([]);
    const note = ["Relationships.invoices+payments ambiguous"];
    expect(ids(linked([INVOICE]), linked(two), false)).toEqual(note);
    // Com dois, a versão no ar já dizia por qual ler.
    expect(ids(linked(two), linked([...two, link("invoices", "x_fkey")]), false)).toEqual([]);
    // O segundo pode ser no sentido contrário.
    const back = table(`"id": number`, undefined, [link("payments", "last_fkey")], "invoices");
    const both = { tables: [...linked([INVOICE], ["people"]).tables, back] };
    expect(ids(linked([INVOICE]), both, false)).toEqual(note);
  });
});

describe("o database.ts de verdade", () => {
  it("contra ele mesmo, nada; sem uma função, uma coluna ou um vínculo, acusa pelo nome", () => {
    expect(compareApi(REAL, REAL)).toEqual([]);
    const changes = [
      ['"act_on_alert":', '"act_on_alert_v2":'],
      ['"registration_number": number,"search_name":', '"search_name":'],
      // O Mural pede este vínculo pelo nome (src/lib/data/announcements.ts).
      ['"announcements_created_by_fkey"', '"announcements_author_fkey"'],
      // As duas leituras sem conta, do site e do aplicativo (src/lib/public).
      ['"p_slug": string }; Returns: Json', '"p_slug": string }; Returns: { "name": string }[]'],
    ] as const;
    const after = changes.reduce((types, [was, now]) => types.replaceAll(was, now), REAL);
    expect(compareApi(REAL, after).map(({ id }) => id)).toEqual([
      "Tables.students.registration_number gone",
      "Relationships.announcements.announcements_created_by_fkey gone",
      "Functions.act_on_alert gone",
      "Functions.public_app -> type",
      "Functions.public_site -> type",
    ]);
  });

  it("arquivo que o TypeScript não entende é erro, e não 'nada mudou'", () => {
    const unknown = database({ functions: [`"f": { Args: { "p": Missing }; Returns: string }`] });
    expect(() => compareApi(REAL, unknown)).toThrow("banco novo: Cannot find name 'Missing'");
    expect(() => compareApi(REAL.slice(0, REAL.length / 2), REAL)).toThrow("banco antigo");
    expect(() => compareApi(REAL, "export type Nothing = 1;")).toThrow("esquema public");
  });
});

describe("applyExceptions", () => {
  const found = [
    { id: "Functions.f gone", text: "a função f sumiu", breaks: true },
    { id: "Functions.g gone", text: "a função g sumiu", breaks: true },
    { id: "Enums.e x new", text: "a lista e ganhou x", breaks: false },
  ];

  it("tira só o que foi aceito, e devolve a que não serve mais", () => {
    const result = applyExceptions(found, {
      "Functions.f gone": "Saiu do app em 10/02; publicado há 7 dias.",
      "Functions.old gone": "Saiu do app em 01/02; publicado há 7 dias.",
    });
    expect(result.breaks.map(({ id }) => id)).toEqual(["Functions.g gone"]);
    expect(result.notes.map(({ id }) => id)).toEqual(["Enums.e x new"]);
    expect(result.accepted.map(({ id }) => id)).toEqual(["Functions.f gone"]);
    expect(result.unused).toEqual(["Functions.old gone"]);
  });

  it.each(["", "ok", "de propósito", true, null])("sem motivo, recusa: %j", (reason) => {
    expect(() => applyExceptions(found, { "Functions.f gone": reason })).toThrow("sem o motivo");
  });

  it("as que estão no repositório têm motivo", () => {
    const file = join(ROOT, "supabase/api-compat-exceptions.json");
    applyExceptions([], JSON.parse(readFileSync(file, "utf8")));
  });
});

describe("api-compat.mjs", () => {
  const TIMEOUT = 120_000;
  const TYPES = "src/types/database.ts";
  const EXCEPTIONS = "supabase/api-compat-exceptions.json";
  const photo = (args: string, methods = `"pix"`) =>
    database({
      functions: [`"set_photo": { Args: { ${args} }; Returns: string }`],
      enums: [`"payment_method": ${methods}`],
    });
  const [OLD, NEW] = [
    photo(`"p_path": string`),
    photo(`"p_academy_id": string,"p_path": string`),
  ] as const;
  /** O main do GitHub, e a pasta do fundador, que é uma cópia dele. */
  let github: string;
  let repo: string;

  // Sem as variáveis de quem chamou: num hook, GIT_DIR aponta para o repositório de verdade; no CI, o resumo é o
  // do próprio PR.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (/^(GIT|GITHUB)_/i.test(name)) delete env[name];
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Teste",
    GIT_AUTHOR_EMAIL: "teste@example.invalid",
    GIT_COMMITTER_NAME: "Teste",
    GIT_COMMITTER_EMAIL: "teste@example.invalid",
  });
  const git = (cwd: string, args: string[], extra: Record<string, string> = {}) =>
    execFileSync("git", args, {
      cwd,
      env: { ...env, ...extra },
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const write = (path: string, content: string, folder = repo) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  };
  /** Um merge no main do GitHub, nesta data. */
  const publish = (day: string, path: string, content: string) => {
    write(path, content, github);
    git(github, ["add", "-A"]);
    const date = { GIT_COMMITTER_DATE: `${day}T12:00:00-03:00` };
    git(github, ["commit", "-q", "-m", "publicação"], date);
  };
  const run = (args: string[] = [], extra: Record<string, string> = {}) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(ROOT, "scripts/api-compat.mjs"), ...args],
      { cwd: repo, env: { ...env, ...extra }, encoding: "utf8" },
    );
    return { code: status, out: stdout + stderr };
  };

  beforeAll(() => {
    const base = mkdtempSync(join(tmpdir(), "beltflow-compat-"));
    [github, repo] = [join(base, "github"), join(base, "repo")];
    git(base, ["init", "-q", "-b", "main", "github"]);
    publish("2026-12-17", "README.md", "Kit de planejamento\n");
    git(github, ["tag", "kit"]);
    publish("2027-02-05", TYPES, OLD);
    git(base, ["clone", "-q", "github", "repo"]);
  }, TIMEOUT);
  // O que está na pasta e ainda não foi publicado: a função passou a pedir a academia.
  beforeEach(() => {
    write(TYPES, NEW);
    write(EXCEPTIONS, "{}\n");
  });
  afterAll(() => rmSync(dirname(repo), { recursive: true, force: true, maxRetries: 5 }));

  it(
    "quebra: falha, diz o que é e onde ler; com --warn, só avisa, também no resumo do GitHub",
    () => {
      const strict = run();
      expect(strict.code).toBe(1);
      expect(strict.out).toContain(
        "A versão no ar (origin/main, de 05/02/2027) quebra com o banco desta pasta (último commit em 05/02/2027).",
      );
      expect(strict.out).toContain("a função set_photo passou a exigir o parâmetro p_academy_id");
      expect(strict.out).toContain(`seção 11, "O teste barrou"`);

      const summary = join(repo, "summary.md");
      const warned = run(["--warn"], { GITHUB_STEP_SUMMARY: summary });
      expect(warned.code).toBe(0);
      expect(readFileSync(summary, "utf8")).toContain("set_photo passou a exigir");
      expect(readFileSync(summary, "utf8")).toContain("No PR para o `main`, isto barra");
    },
    TIMEOUT,
  );

  it(
    "o que não barra, mas pode quebrar, sai na tela e no resumo",
    () => {
      write(TYPES, photo(`"p_path": string`, `"pix"|"cash"`));
      const summary = join(repo, "notes.md");
      const { code, out } = run([], { GITHUB_STEP_SUMMARY: summary });
      expect(code).toBe(0);
      expect(out).toMatch(/^Nada que quebre a versão no ar \(origin\/main, de 05\/02\/2027\)/);
      for (const text of [out, readFileSync(summary, "utf8")]) {
        expect(text).toContain("Não barra, mas confira:\n\n- a lista payment_method ganhou cash");
      }
    },
    TIMEOUT,
  );

  it(
    "a versão no ar ainda não tem o app (o main só com o kit): diz isso e passa",
    () => {
      expect(run(["kit"])).toEqual({
        code: 0,
        out:
          `A versão no ar (kit, de 17/12/2026) ainda não tem o app (${TYPES}).\n` +
          "Com o banco desta pasta (último commit em 05/02/2027), não há o que quebrar.\n",
      });
    },
    TIMEOUT,
  );

  it(
    "com a exceção escrita, passa e mostra o motivo; sem o motivo, falha",
    () => {
      const id = "Functions.set_photo(p_academy_id) required";
      const reason = "Nenhuma tela da versão no ar usa esta função.";
      write(EXCEPTIONS, JSON.stringify({ [id]: reason }));
      const accepted = run();
      expect(accepted.code).toBe(0);
      expect(accepted.out).toContain("fora o que foi aceito por escrito");
      expect(accepted.out).toContain(`Motivo: ${reason}`);

      write(EXCEPTIONS, JSON.stringify({ [id]: "" }));
      const silent = run(["--warn"]);
      expect(silent.code).toBe(1);
      expect(silent.out).toContain("sem o motivo");
    },
    TIMEOUT,
  );

  it(
    "exceção que sobrou reprova, também com --warn: ela aceitaria a próxima mudança igual",
    () => {
      write(TYPES, OLD);
      write(EXCEPTIONS, JSON.stringify({ "Functions.old gone": "Publicado em 05/02/2027." }));
      for (const args of [[], ["--warn"]]) {
        const { code, out } = run(args);
        expect(code).toBe(1);
        expect(out).toContain("Nada que quebre a versão no ar");
        expect(out).toContain("Exceção que não serve mais, e por isso o teste reprova");
        expect(out).toContain("- `Functions.old gone`");
      }
      // Entre dois commits, não: as exceções são as desta pasta.
      const { code, out } = run(["HEAD", "HEAD"]);
      expect(code).toBe(0);
      expect(out).not.toContain("Exceção");
    },
    TIMEOUT,
  );

  it(
    "não conseguiu comparar: falha, mesmo com --warn, em vez de passar em silêncio",
    () => {
      const missing = run(["--warn", "nao-existe"]);
      expect(missing.out).toContain('não achei "nao-existe" no Git');
      expect(missing.code).toBe(1);
      // Dois commits: a primeira versão com o banco da segunda, que aqui não tem app.
      expect(run(["origin/main", "kit"]).code).toBe(1);
      expect(run(["origin/main", "HEAD"]).code).toBe(0);
      expect(run(["--wrn"]).code).toBe(2);
    },
    TIMEOUT,
  );

  // O último: publica no "GitHub", e a versão no ar passa a ser outra.
  it(
    "dá para voltar atrás? Busca o GitHub antes de responder; sem rede, avisa e responde com o que tem",
    () => {
      publish("2027-02-17", TYPES, NEW);
      const online = run(["origin/main~1", "origin/main"]);
      expect(online.code).toBe(1);
      expect(online.out).toContain(
        "A versão no ar (origin/main~1, de 05/02/2027) quebra com o banco de origin/main, de 17/02/2027.",
      );
      expect(online.out).not.toContain("Aviso");

      publish("2027-02-20", "README.md", "BeltFlow\n");
      git(repo, ["remote", "set-url", "origin", join(github, "nao-existe")]);
      const offline = run(["origin/main~1", "origin/main"]);
      expect(offline.code).toBe(1);
      expect(offline.out).toContain("Aviso: não consegui buscar o GitHub");
      expect(offline.out).toContain("com o banco de origin/main, de 17/02/2027.");
    },
    TIMEOUT,
  );
});

describe("o CI confere", () => {
  /** Os passos de um trabalho do ci.yml, inteiros e sem os comentários: passo comentado não roda. */
  const steps = (job: string) =>
    readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/^\s*#.*\n/gm, "")
      .split(`\n  ${job}:\n`)[1]!
      .split(/\n {2}(?=\w)/)[0]!
      .split(/\n {6}- /)
      .map((step) => step.trim().split(/\n\s*/));

  it("nos PRs: para o main, barra; para os outros, avisa", () => {
    // O passo inteiro: um `continue-on-error` ou outro `if` deixaria de barrar.
    expect(steps("app")).toContainEqual([
      "name: Live app against the new database",
      "if: steps.plan.outputs.run != 'false' && github.event_name == 'pull_request'",
      "run: npm run db:api-compat -- ${{ github.base_ref == 'main' && 'origin/main' || '--warn' }}",
    ]);
    // Com o histórico inteiro: a versão no ar é outra branch.
    const checkout = steps("app").find(([uses]) => uses!.startsWith("uses: actions/checkout@"));
    expect(checkout!.slice(1)).toEqual(["with:", "fetch-depth: 0"]);
  });

  it("e o arquivo de tipos é o que as migrations geram: sem isso, o teste não vê a mudança", () => {
    expect(steps("database")).toContainEqual([
      "name: Generated types match the migrations",
      "if: steps.plan.outputs.run != 'false'",
      "run: npx supabase gen types typescript --schema public | diff src/types/database.ts -",
    ]);
  });
});
