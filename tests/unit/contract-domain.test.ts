import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contractTextSchema, marksOf } from "@/features/contract/schemas";
import {
  cleanInvisibleChars,
  CONTRACT_BODY_MAX,
  CONTRACT_BODY_MIN,
  CONTRACT_CHANGE_MAX,
  CONTRACT_STATES,
  CONTRACT_TITLE_MAX,
  CONTRACT_TITLE_MIN,
  contractCopyFileName,
  contractCopyText,
  type ContractTerms,
  contractTermsRows,
  COPY_END,
  COPY_START,
  findDraftMarks,
  hasInvisibleChars,
  hasUnsafeContractChars,
  INVISIBLE_CHARS,
  normalizeContractText,
  publishEffect,
} from "@/lib/contract/domain";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";

// Sprint 21b — o contrato da assinatura: o que a prévia e a cópia mostram é o que o banco grava.

const sql = readFileSync("supabase/migrations/20270101003000_subscription_contract.sql", "utf8");
const BODY = `Cláusula 1.\n\n${"Texto fictício, com acento. ".repeat(10)}Fim.`;
const TERMS: ContractTerms = {
  planName: "Belt Pro",
  planVersion: 1,
  studentLimit: 200,
  priceCents: 14990,
  discount: { cents: null, percent: 50, until: "2027-03-31" },
  trialEndsOn: "2027-01-27",
  dueDay: 15,
  firstDueOn: "2027-01-28",
};
const COPY = {
  version: 2,
  title: "Contrato fictício",
  body: BODY,
  sha256: createHash("sha256").update(BODY, "utf8").digest("hex"),
  publishedAt: "2027-02-10T02:30:00Z",
  acceptedAt: "2027-02-11T13:05:00Z",
  acceptedName: "Dona Fictícia",
  acceptedEmail: "dona@beltflow.test",
  terms: TERMS,
  termsSha256: "b".repeat(64),
};

describe("o texto", () => {
  it("as quebras do navegador viram as do banco, e as pontas saem", () => {
    expect(normalizeContractText("\r\n  um\r\n\r\ndois\rtrês \t\n")).toBe("um\n\ndois\ntrês");
  });

  it("caractere de controle ou que inverte a leitura não passa; quebra e tab, sim", () => {
    expect(hasUnsafeContractChars("um\n\tdois")).toBe(false);
    expect(hasUnsafeContractChars("um\u202Edois")).toBe(true);
    expect(hasUnsafeContractChars("um\u0000dois")).toBe(true);
  });

  it("os limites e as situações são os do banco", () => {
    expect(sql).toContain(
      `char_length(title) between ${CONTRACT_TITLE_MIN} and ${CONTRACT_TITLE_MAX}`,
    );
    expect(sql).toContain(
      `char_length(body) between ${CONTRACT_BODY_MIN} and ${CONTRACT_BODY_MAX}`,
    );
    expect(sql).toContain(`char_length(change_summary) between 1 and ${CONTRACT_CHANGE_MAX}`);
    for (const state of CONTRACT_STATES) expect(sql).toMatch(new RegExp(`(then|else) '${state}'`));
  });

  it("a migration não publica versão nenhuma", () => {
    const inserts = sql.match(/insert into public\.platform_contract_versions/g) ?? [];
    expect(inserts).toHaveLength(1);
    expect(sql.indexOf(inserts[0]!)).toBeGreaterThan(
      sql.indexOf("function public.publish_platform_contract"),
    );
  });
});

describe("caracteres invisíveis", () => {
  const LISTED = [
    0xad, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d,
    0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff,
  ];

  it("a lista da tela é a do banco, e o pgTAP testa os mesmos códigos", () => {
    const inSql = /p_text ~ '\[([^\]]+)\]', false/.exec(sql)?.[1];
    expect(inSql).toBe(INVISIBLE_CHARS);
    const pgtap = readFileSync("supabase/tests/database/79_subscription_contract.sql", "utf8");
    const codes = /unnest\(array\[(173,[\d,\s]+)\]\)/.exec(pgtap)![1]!.split(",").map(Number);
    expect(codes).toEqual(LISTED);
  });

  it("acha exatamente os da lista", () => {
    const found = Array.from({ length: 0xffff }, (_, code) => code).filter((code) =>
      hasInvisibleChars(String.fromCharCode(code)),
    );
    expect(found).toEqual(LISTED);
  });

  it("saem, com a conta; os separadores viram quebra de linha", () => {
    expect(cleanInvisibleChars("va\u00ADlor\u200B de\u2028R$ 79,90\uFEFF")).toEqual({
      text: "valor de\nR$ 79,90",
      removed: 4,
    });
    expect(cleanInvisibleChars("nada — “aqui”")).toEqual({ text: "nada — “aqui”", removed: 0 });
  });
});

describe("marcas de rascunho e de formatação", () => {
  it("colchete e (planejado) nunca passam; as outras, com confirmação", () => {
    const marks = findDraftMarks(
      "Aviso de [prazo].\n**(planejado)** Cartão.\n## Título\n|---|---|\nTexto (limpo) # 1.",
    );
    expect(marks.filter((m) => m.never).map((m) => m.mark)).toEqual(["colchete", "(planejado)"]);
    expect(marks.filter((m) => !m.never).map((m) => m.mark)).toEqual(["**", "##", "|---"]);
    expect(marks[0]?.line).toBe("Aviso de [prazo].");
  });

  it("vale para os três campos", () => {
    const text = { title: "Contrato", body: BODY, changeSummary: "" };
    expect(marksOf(text)).toEqual([]);
    expect(marksOf({ ...text, title: "Contrato [2027]" })).toHaveLength(1);
    expect(marksOf({ ...text, changeSummary: "Mudou **tudo**" })).toHaveLength(1);
  });
});

describe("as condições da academia", () => {
  const rows = (over: Partial<ContractTerms>) =>
    Object.fromEntries(contractTermsRows({ ...TERMS, ...over }));

  it("em teste, com desconto: o valor com ele e a primeira fatura", () => {
    // O Intl separa o R$ com espaço que não quebra.
    const text = JSON.stringify(rows({})).replaceAll("\u00a0", " ");
    expect(JSON.parse(text)).toEqual({
      Plano: "Belt Pro, versão 1",
      "Alunos ativos": "até 200",
      Valor: "R$ 149,90 por mês",
      Desconto: "50% até 31/03/2027: R$ 74,95 por mês",
      "Teste grátis": "até 27/01/2027",
      "Primeira fatura": "vence em 28/01/2027",
      "Vencimento das outras": "todo dia 15",
    });
  });

  it("sem teste, sem desconto e já com fatura", () => {
    const plain = rows({
      discount: { cents: null, percent: null, until: null },
      trialEndsOn: null,
      firstDueOn: null,
    });
    expect(plain).toMatchObject({ Desconto: "nenhum", Vencimento: "todo dia 15" });
    expect(Object.keys(plain)).not.toContain("Primeira fatura");
  });
});

describe("a versão a publicar", () => {
  const version = (over: Record<string, string>) =>
    contractTextSchema.safeParse({
      version: "1",
      title: "Contrato",
      body: BODY,
      changeSummary: "",
      ...over,
    });
  const field = (over: Record<string, string>) => version(over).error?.issues[0]?.path[0];

  it("a primeira não diz o que mudou; a segunda precisa dizer", () => {
    expect(version({}).success).toBe(true);
    expect(field({ version: "2" })).toBe("changeSummary");
    expect(field({ version: "2", changeSummary: " \r\n " })).toBe("changeSummary");
    expect(version({ version: "2", changeSummary: "Mudou o foro." }).success).toBe(true);
  });

  it("cada campo tem a sua recusa", () => {
    expect(field({ title: "C" })).toBe("title");
    expect(field({ title: "Contrato\u202E" })).toBe("title");
    expect(field({ body: " ".repeat(500) })).toBe("body");
    expect(field({ body: "a".repeat(CONTRACT_BODY_MAX + 1) })).toBe("body");
    expect(field({ version: "0" })).toBe("version");
  });
});

describe("a cópia", () => {
  it("traz quem, quando, no horário de Brasília, e a versão", () => {
    const text = contractCopyText(COPY, "Academia Teste");
    expect(text).toContain("Academia: Academia Teste");
    expect(text).toContain("Versão: 2, publicada em 09/02/2027, 23:30");
    expect(text).toContain("Aceito por: Dona Fictícia (dona@beltflow.test)");
    expect(text).toContain("Aceito em: 11/02/2027, 10:05");
    expect(text).toContain("Condições da academia no dia do aceite");
    for (const [label, value] of contractTermsRows(TERMS))
      expect(text).toContain(`- ${label}: ${value}`);
    expect(contractCopyFileName("time-a", 2)).toBe("contrato-beltflow-time-a-versao-2.txt");
  });

  it("o código confere com o texto entre as marcas", () => {
    const text = contractCopyText(COPY, "Academia Teste");
    const inside = text.slice(
      text.indexOf(COPY_START) + COPY_START.length + 1,
      text.indexOf(COPY_END) - 1,
    );
    expect(createHash("sha256").update(inside, "utf8").digest("hex")).toBe(COPY.sha256);
    expect(text).toContain(COPY.sha256);
  });

  it("sem aceite, diz que é só para leitura", () => {
    const text = contractCopyText(
      { ...COPY, acceptedAt: null, acceptedName: null, acceptedEmail: null },
      "A",
    );
    expect(text).toContain("Ainda não aceito");
    expect(text).not.toContain("Aceito por");
  });
});

describe("o que a publicação faz com cada academia", () => {
  it("para quem nunca aceitou, avisa quem aceitou, e não mexe nas outras", () => {
    const row = (effectiveStatus: string | null, n = 0) => ({
      effectiveStatus,
      acceptances: Array.from({ length: n }),
    });
    expect(
      publishEffect([
        row("trial"),
        row("active"),
        row("past_due"),
        row("active", 1),
        row("pilot"),
        row("suspended"),
        row("cancelled", 2),
        row(null),
      ]),
    ).toEqual({ stopped: 3, notified: 1 });
  });
});

describe("as recusas do banco", () => {
  const keys = [
    ...new Set([...sql.matchAll(/raise exception '(contract_\w+)'/g)].map((m) => m[1]!)),
  ];
  it("todas têm frase própria", () => {
    expect(keys).toHaveLength(11);
    const messages = keys.map((message) => translateDbError({ message }));
    expect(new Set(messages).size).toBe(keys.length);
    expect(messages).not.toContain(GENERIC_ERROR);
  });
});
