import { describe, expect, it } from "vitest";

import {
  compareAdvisors,
  groupRows,
  LINTS,
  parseAdvisors,
  parseDoc,
  renderDoc,
} from "../../scripts/lib/advisor.mjs";

// Revisão antes do piloto: a lista esperada do Security Advisor. No dia da subida, o que importa é um
// nome fora da lista: se a comparação deixar passar um, a função aberta por engano entra no ar.

const ANON = "anon_security_definer_function_executable";
const AUTHENTICATED = "authenticated_security_definer_function_executable";
const NO_POLICY = "rls_enabled_no_policy";

const expected = groupRows([
  `${AUTHENTICATED}|public.void_subscription`,
  `${AUTHENTICATED}|public.create_student`,
  `${AUTHENTICATED}|public.create_student`,
  `${ANON}|public.public_site`,
  `${NO_POLICY}|private.audit_entities`,
]);

const lint = (name: string, object?: string) => {
  const [schema, objectName] = object?.split(".") ?? [];
  return {
    name,
    level: "WARN",
    metadata: object ? { schema, name: objectName } : { type: "auth" },
  };
};
const panel = [
  lint(AUTHENTICATED, "public.create_student"),
  lint(AUTHENTICATED, "public.void_subscription"),
  lint(ANON, "public.public_site"),
  lint(NO_POLICY, "private.audit_entities"),
];
const compare = (lints: unknown) => compareAdvisors(expected, parseAdvisors(JSON.stringify(lints)));

describe("lista esperada do Security Advisor", () => {
  it("agrupa por tipo, sem repetir, em ordem; linha estranha é erro", () => {
    expect(expected[AUTHENTICATED]).toEqual(["public.create_student", "public.void_subscription"]);
    expect(Object.keys(expected)).toEqual(LINTS.map((l) => l.name));
    expect(() => groupRows(["outro_aviso|public.x"])).toThrow("linha inesperada");
  });

  it("o documento gerado volta igual quando é lido", () => {
    const doc = renderDoc(expected, "20270101000100");
    expect(parseDoc(doc)).toEqual(expected);
    expect(parseDoc(doc.replaceAll("\n", "\r\n"))).toEqual(expected);
    expect(doc).toContain("Funções abertas a quem entrou: 2");
    expect(doc).toContain("Tabelas públicas sem RLS: 0");
  });

  it("painel igual à lista: nada a dizer, no formato do CLI e no da API", () => {
    expect(compare(panel)).toEqual({ unexpected: [], missing: [], auth: [] });
    expect(compare({ lints: panel })).toEqual({ unexpected: [], missing: [], auth: [] });
  });

  it("função aberta por engano aparece pelo nome", () => {
    expect(compare([...panel, lint(ANON, "public.create_student")]).unexpected).toEqual([
      `${ANON} public.create_student`,
    ]);
  });

  it("a segunda versão de uma função, com outros parâmetros, é outra porta", () => {
    const signature = (args: string) => ({
      name: AUTHENTICATED,
      metadata: { schema: "public", name: "academy_results", type: "function", arguments: args },
    });
    const known = groupRows([
      `${AUTHENTICATED}|public.academy_results(p_academy_id uuid, p_month date)`,
    ]);
    const found = (...lints: unknown[]) =>
      compareAdvisors(known, parseAdvisors(JSON.stringify(lints))).unexpected;
    expect(found(signature("p_academy_id uuid, p_month date"))).toEqual([]);
    expect(
      found(signature("p_academy_id uuid, p_month date"), signature("p_academy_id uuid")),
    ).toEqual([`${AUTHENTICATED} public.academy_results(p_academy_id uuid)`]);
  });

  it("na nuvem, os parâmetros vêm só no texto do aviso; sem eles, a comparação para", () => {
    const cloud = (detail?: string) => ({
      name: AUTHENTICATED,
      detail,
      metadata: { schema: "public", name: "academy_results" },
    });
    const known = groupRows([`${AUTHENTICATED}|public.academy_results(p_academy_id uuid)`]);
    const found = (detail?: string) =>
      compareAdvisors(known, parseAdvisors(JSON.stringify([cloud(detail)]))).unexpected;
    const text = (signature: string, tick = "`") =>
      `Function ${tick}${signature}${tick} can be executed by the \`authenticated\` role`;

    expect(found(text("public.academy_results(p_academy_id uuid)"))).toEqual([]);
    expect(found(text("public.academy_results(p_academy_id uuid)", "\\`"))).toEqual([]);
    // Outra assinatura, texto de outra função, formato novo ou aviso sem texto: nunca passa em silêncio.
    expect(found(text("public.academy_results(p_month date)"))).toEqual([
      `${AUTHENTICATED} public.academy_results(p_month date)`,
    ]);
    for (const detail of [text("public.outra(p_academy_id uuid)"), "Formato novo", undefined]) {
      expect(found(detail)).toEqual([`${AUTHENTICATED} public.academy_results`]);
    }
  });

  it("tipo de aviso que o projeto não tem também para, mesmo sem objeto", () => {
    expect(compare([...panel, lint("security_definer_view", "public.v")]).unexpected).toEqual([
      "security_definer_view public.v",
    ]);
    expect(compare([...panel, lint("vulnerable_postgres_version")]).unexpected).toEqual([
      "vulnerable_postgres_version (sem objeto)",
    ]);
  });

  it("aviso de autenticação sai à parte, e policy com nome auth_ continua sendo achado", () => {
    expect(compare([...panel, lint("auth_leaked_password_protection")])).toEqual({
      unexpected: [],
      missing: [],
      auth: ["auth_leaked_password_protection"],
    });
    expect(compare([...panel, lint("auth_users_exposed", "public.v")]).unexpected).toEqual([
      "auth_users_exposed public.v",
    ]);
  });

  it("o próprio banco, com os tipos vazios, bate com o documento dele", () => {
    const doc = parseDoc(renderDoc(expected, "20270101000100"));
    expect(compareAdvisors(doc, expected)).toEqual({ unexpected: [], missing: [], auth: [] });
  });

  it("o que a lista espera e não veio é dito: banco sem todas as migrations", () => {
    expect(compare(panel.slice(1)).missing).toEqual([`${AUTHENTICATED} public.create_student`]);
    expect(compare([]).missing).toHaveLength(4);
  });

  it("arquivo que não é a saída do conferidor é erro, nunca 'tudo certo'", () => {
    expect(() => parseAdvisors("{}")).toThrow("não é a saída");
    expect(() => parseAdvisors("[{}]")).toThrow("sem nome");
    expect(() => parseAdvisors("Target: linked project")).toThrow();
  });
});
