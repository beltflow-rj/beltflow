// Revisão antes do piloto: a lista esperada do Security Advisor do Supabase. Funções puras, testadas em
// tests/unit/security-advisor.test.ts; quem lê o banco e grava o documento é scripts/security-advisor.mjs.

/** Os avisos que o desenho do app gera de propósito, e os que têm de vir vazios. */
export const LINTS = [
  {
    name: "anon_security_definer_function_executable",
    title: "Função aberta a quem não entrou",
    why: "Só o site público da academia. Ela devolve o que o visitante já vê na página, e nada mais.",
  },
  {
    name: "authenticated_security_definer_function_executable",
    title: "Funções abertas a quem entrou",
    why: "São as portas do app. Cada uma confere por dentro quem chamou, a academia e o papel, e tem teste negativo no pgTAP.",
  },
  {
    name: "rls_enabled_no_policy",
    title: "Tabelas com RLS e sem policy",
    why: "Fechadas de propósito: ninguém lê nem grava pela API, só as funções do banco.",
  },
  {
    name: "function_search_path_mutable",
    title: "Funções sem search_path fixo",
    why: "Tem de vir vazio: toda função do projeto fixa o search_path.",
  },
  {
    name: "rls_disabled_in_public",
    title: "Tabelas públicas sem RLS",
    why: "Tem de vir vazio: é o aviso mais grave de todos.",
  },
];

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const unique = (names) => [...new Set(names)].sort(byName);

/** As linhas "tipo|objeto" da consulta no banco, em { tipo: [objetos] }, com todos os tipos da lista. */
export function groupRows(rows) {
  const expected = Object.fromEntries(LINTS.map((lint) => [lint.name, []]));
  for (const row of rows) {
    const [lint, object] = row.split("|");
    if (!(lint in expected) || !object) throw new Error(`linha inesperada da consulta: ${row}`);
    expected[lint].push(object);
  }
  for (const lint of LINTS) expected[lint.name] = unique(expected[lint.name]);
  return expected;
}

/** O documento inteiro. O título de cada seção traz o nome técnico, que parseDoc lê de volta. */
export function renderDoc(expected, migration) {
  const sections = LINTS.map((lint) => {
    const objects = expected[lint.name];
    const list = objects.length ? objects.map((name) => `- \`${name}\``).join("\n") : "Nenhuma.";
    return `## ${lint.title}: ${objects.length}\n\nAviso \`${lint.name}\`. ${lint.why}\n\n${list}`;
  });
  return `# O que o Security Advisor do Supabase deve mostrar

> **Arquivo gerado**, não edite à mão: \`node scripts/security-advisor.mjs --write\`, com o banco local em dia. Banco até a migration \`${migration}\`.
> **Para que serve:** no dia da subida, o painel lista mais de cem avisos. Quase todos são o desenho do app. O que importa é um nome **fora** desta lista. Como comparar: \`docs/CLOUD_RUNBOOK.md\`, passo 2.6.

${sections.join("\n\n")}
`;
}

/** Lê o documento de volta, em { tipo: [objetos] }. */
export function parseDoc(text) {
  const expected = Object.fromEntries(LINTS.map((lint) => [lint.name, []]));
  let current;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("## ")) current = undefined;
    const section = /^Aviso `(\w+)`/.exec(line);
    if (section) current = section[1];
    const item = /^- `([^`]+)`$/.exec(line);
    if (item) {
      if (!current || !(current in expected)) throw new Error(`item fora de seção: ${line}`);
      expected[current].push(item[1]);
    }
  }
  return expected;
}

/** Aviso que não aponta para uma tabela ou função, como os de autenticação. */
const NO_OBJECT = "(sem objeto)";

/**
 * Na nuvem, os parâmetros vêm só no texto do aviso ("Function `public.f(p_id uuid)` can be..."), sem
 * `metadata.arguments` (visto no beltflow-dev em 24/12/2026). Sem achar, volta vazio: o nome sozinho não
 * está na lista, e a comparação para.
 */
function signatureInDetail(detail, object) {
  const quoted = /^Function \\?`([^`\\]+)\\?`/.exec(typeof detail === "string" ? detail : "")?.[1];
  return quoted?.startsWith(`${object}(`) ? quoted.slice(object.length) : "";
}

/**
 * A saída de `supabase db advisors --type security --level info -o json` (ou o { lints: [...] } da API),
 * em { tipo: [objetos] }.
 */
export function parseAdvisors(text) {
  const data = JSON.parse(text);
  const lints = Array.isArray(data) ? data : data?.lints;
  if (!Array.isArray(lints)) throw new Error("o arquivo não é a saída em JSON do db advisors");
  const found = {};
  for (const lint of lints) {
    if (typeof lint?.name !== "string") throw new Error("aviso sem nome no arquivo");
    const { schema, name, arguments: args } = lint.metadata ?? {};
    // Função aberta vem com os parâmetros: duas versões com o mesmo nome são duas portas.
    const object = `${schema}.${name}`;
    const signature =
      typeof args === "string" ? `(${args})` : signatureInDetail(lint.detail, object);
    (found[lint.name] ??= []).push(schema && name ? `${object}${signature}` : NO_OBJECT);
  }
  for (const name of Object.keys(found)) found[name] = unique(found[name]);
  return found;
}

/**
 * Compara o que o painel mostrou com o esperado. `unexpected` é o que faz parar: nome fora da lista ou
 * tipo de aviso que o projeto não tem. `missing` é o que a lista espera e não veio. `auth` são os avisos de
 * autenticação, conferidos na seção 3 do roteiro.
 */
export function compareAdvisors(expected, found) {
  const except = (objects, known, lint) =>
    objects.filter((object) => !known.includes(object)).map((object) => `${lint} ${object}`);
  const isAuth = ([lint, objects]) =>
    lint.startsWith("auth_") && objects.every((object) => object === NO_OBJECT);
  const entries = Object.entries(found);
  return {
    unexpected: entries
      .filter((entry) => !isAuth(entry))
      .flatMap(([lint, objects]) => except(objects, expected[lint] ?? [], lint)),
    missing: Object.entries(expected).flatMap(([lint, objects]) =>
      except(objects, found[lint] ?? [], lint),
    ),
    auth: entries.filter(isAuth).map(([lint]) => lint),
  };
}
