import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProofList, type ProofRow } from "@/components/results/proof-list";
import { ProofPager } from "@/components/results/proof-pager";
import {
  countRows,
  monthSummary,
  parsePage,
  PROOF_PAGE_SIZE,
  proofPageRows,
  proofPages,
  proofTotals,
  resultRowsPath,
} from "@/components/results/view";
import { type MetricResult, RESULT_METRICS, type ResultMetric } from "@/lib/actions/metrics";

vi.mock("@/components/app/link-pending", () => ({
  LinkPending: () => createElement("i", { "data-waits": "" }),
}));

// Revisão pré-piloto, C3 — a lista de prova em páginas: a contagem e o total saem de TODOS os
// registros do mês, a tela desenha só a página aberta, e o rodapé diz de que o total é.

const MONTH = "2026-12-01";

/** Uma presença (ou falta) do mês, com nome e turma como o banco manda. */
const presence = (i: number, over: Partial<ProofRow> = {}): ProofRow => ({
  rowType: "attendance",
  rowId: `44444444-0000-4000-8000-${String(i).padStart(12, "0")}`,
  label: `Aluno ${i} — Adulto noite`,
  occurredOn: "2026-12-03",
  inNumerator: true,
  numWeight: 1,
  denWeight: 1,
  relatedOn: null,
  observing: false,
  studentId: null,
  ...over,
});

/** 3.250 registros, uma falta a cada cinco: 2.600 presenças. */
const bigMonth = Array.from({ length: 3250 }, (_, i) =>
  presence(i, i % 5 === 0 ? { inNumerator: false, numWeight: 0 } : {}),
);

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/[\s\u00a0]+/g, " ")
    .trim();

const list = (rows: ProofRow[], metric: ResultMetric, page = 1) => {
  const pages = proofPages(rows.length);
  return renderToStaticMarkup(
    createElement(ProofList, {
      rows: proofPageRows(rows, page),
      totals: proofTotals(rows),
      paged: pages > 1,
      metric,
      numeratorLabel: "presenças",
      academyBase: "/app/academia-a",
    }),
  );
};

describe("proofTotals", () => {
  it("soma o mês inteiro, não a página", () => {
    expect(proofTotals(bigMonth)).toEqual({
      counted: 3250,
      inNumerator: 2600,
      observing: 0,
      numerator: 2600,
      denominator: 3250,
      hasRelatedDate: false,
    });
  });

  it("em dinheiro, soma os centavos; o registro em observação fica fora da conta", () => {
    const rows: ProofRow[] = [
      presence(1, { rowType: "alert", numWeight: 15000, denWeight: 1, relatedOn: "2026-12-10" }),
      presence(2, { rowType: "alert", inNumerator: false, numWeight: 0, denWeight: 1 }),
      presence(3, {
        rowType: "alert",
        inNumerator: false,
        numWeight: 0,
        denWeight: 0,
        observing: true,
      }),
    ];
    expect(proofTotals(rows)).toEqual({
      counted: 2,
      inNumerator: 1,
      observing: 1,
      numerator: 15000,
      denominator: 2,
      hasRelatedDate: true,
    });
  });

  it("sem os pesos (novas matrículas), cada registro vale 1", () => {
    const rows = [presence(1, { numWeight: null, denWeight: null }), presence(2)];
    expect(proofTotals(rows)).toMatchObject({ numerator: 2, denominator: 2 });
  });

  it("a segunda data igual à do registro não vira coluna (o vencimento da inadimplência)", () => {
    expect(proofTotals([presence(1, { relatedOn: "2026-12-03" })]).hasRelatedDate).toBe(false);
  });

  it("mês vazio", () => {
    expect(proofTotals([])).toMatchObject({ counted: 0, numerator: 0, denominator: 0 });
  });
});

describe("páginas da lista", () => {
  it("todas as páginas juntas dão a lista inteira, sem repetir nem pular", () => {
    const pages = proofPages(bigMonth.length);
    expect(pages).toBe(65);
    const all = Array.from({ length: pages }, (_, i) => proofPageRows(bigMonth, i + 1)).flat();
    expect(all.map((r) => r.rowId)).toEqual(bigMonth.map((r) => r.rowId));
    expect(proofPageRows(bigMonth, 1)).toHaveLength(PROOF_PAGE_SIZE);
  });

  it("quantas páginas: a cheia não abre outra, e a lista vazia tem uma", () => {
    expect(proofPages(0)).toBe(1);
    expect(proofPages(PROOF_PAGE_SIZE)).toBe(1);
    expect(proofPages(PROOF_PAGE_SIZE + 1)).toBe(2);
  });

  it("?page= da URL: ausente, torto, zero ou negativo abre a primeira", () => {
    for (const bad of [undefined, "", "abc", "0", "-3", ["x", "2"]]) expect(parsePage(bad)).toBe(1);
    expect(parsePage("7")).toBe(7);
    expect(parsePage(["3", "9"])).toBe(3);
  });

  it("o endereço leva o mês e a página; a primeira fica sem ?page=", () => {
    expect(resultRowsPath("academia-a", "attendance_rate", MONTH)).toBe(
      "/app/academia-a/results/attendance_rate?month=2026-12",
    );
    expect(resultRowsPath("academia-a", "attendance_rate", MONTH, 1)).not.toContain("page");
    expect(resultRowsPath("academia-a", "attendance_rate", MONTH, 3)).toBe(
      "/app/academia-a/results/attendance_rate?month=2026-12&page=3",
    );
  });
});

describe("ProofList em páginas", () => {
  it("desenha só a página aberta, com o total do mês", () => {
    const html = list(bigMonth, "attendance_rate", 2);
    // Cada registro sai duas vezes (cartão no celular, linha no computador): 50, não 3.250.
    expect(html.match(/<li/g)).toHaveLength(PROOF_PAGE_SIZE);
    expect(html.match(/<tr/g)).toHaveLength(PROOF_PAGE_SIZE + 2);
    expect(html).toContain("Aluno 50<");
    expect(html).toContain("Aluno 99<");
    expect(html).not.toContain("Aluno 49<");
    expect(html).not.toContain("Aluno 100<");
    expect(text(html)).toContain("Total do mês 2.600 de 3.250");
    expect(text(html)).toContain("Total do mês: 2.600 de 3.250.");
    // Antes: 5,6 MB com o mês inteiro numa página só.
    expect(html.length).toBeLessThan(100_000);
  });

  it("numa página só, o rodapé continua Total", () => {
    const html = text(list([presence(1), presence(2)], "attendance_rate"));
    expect(html).toContain("Total 2 de 2");
    expect(html).not.toContain("Total do mês");
  });

  it("as colunas e o aviso de observação não mudam de uma página para a outra", () => {
    // O único pagamento e o único em observação estão na segunda página.
    const rows = Array.from({ length: PROOF_PAGE_SIZE + 2 }, (_, i) =>
      presence(i, { rowType: "alert", inNumerator: false, numWeight: 0, denWeight: 1 }),
    );
    rows[PROOF_PAGE_SIZE] = presence(900, {
      rowType: "alert",
      numWeight: 15000,
      denWeight: 1,
      relatedOn: "2026-12-10",
    });
    rows[PROOF_PAGE_SIZE + 1] = presence(901, {
      rowType: "alert",
      inNumerator: false,
      numWeight: 0,
      denWeight: 0,
      observing: true,
    });
    const heads = [1, 2].map(
      (page) => list(rows, "paid_after_reminder", page).match(/<thead>.*?<\/thead>/s)?.[0] ?? "",
    );
    expect(heads[0]).toBe(heads[1]);
    expect(text(heads[0]!)).toBe("Registro Tipo Data Pagamento Pago Presenças");
    for (const page of [1, 2]) {
      const html = text(list(rows, "paid_after_reminder", page));
      expect(html).toContain("Total do mês: R$ 150,00 pagos.");
      expect(html).toContain("1 registro em observação");
    }
  });
});

describe("ProofPager", () => {
  const pager = (page: number, pages: number) =>
    renderToStaticMarkup(
      createElement(ProofPager, {
        page,
        pages,
        hrefFor: (n) => resultRowsPath("academia-a", "attendance_rate", MONTH, n),
      }),
    );

  it("com uma página só, nada aparece", () => {
    expect(pager(1, 1)).toBe("");
  });

  it("primeira, do meio e última: só leva aonde há página", () => {
    expect(text(pager(1, 65))).toBe("Página 1 de 65 Próxima");
    expect(text(pager(2, 65))).toBe("Anterior Página 2 de 65 Próxima");
    expect(text(pager(65, 65))).toBe("Anterior Página 65 de 65");
    const hrefs = [...pager(2, 65).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([
      "/app/academia-a/results/attendance_rate?month=2026-12",
      "/app/academia-a/results/attendance_rate?month=2026-12&amp;page=3",
    ]);
  });

  it("mudar de página avisa que está carregando: a lista de um mês cheio pode demorar", () => {
    expect(
      pager(2, 65)
        .match(/<a [^>]*>.*?<\/a>/gs)
        ?.map((a) => a.includes("data-waits")),
    ).toEqual([true, true]);
  });

  it("alvo de toque de 44 px (h-11) e navegação com nome", () => {
    const html = pager(2, 65);
    expect(html).toContain('aria-label="Paginação"');
    expect(
      [...html.matchAll(/<a [^>]*class="([^"]*)"/g)].every((m) => /\bh-11\b/.test(m[1]!)),
    ).toBe(true);
  });
});

describe("monthSummary (a frase do alto da lista)", () => {
  const result = (metric: ResultMetric, over: Partial<MetricResult> = {}): MetricResult => ({
    metric,
    numerator: 132,
    denominator: 167,
    value: 79,
    windowStart: MONTH,
    windowEnd: "2026-12-31",
    ...over,
  });

  it("com número: o mês, o número e o denominador", () => {
    expect(monthSummary(MONTH, result("attendance_rate"))).toBe(
      "Dezembro de 2026: 79,0%, 132 presenças de 167 presenças e faltas.",
    );
    expect(
      monthSummary(MONTH, result("new_enrollments", { numerator: 4, denominator: null })),
    ).toBe("Dezembro de 2026: 4.");
  });

  it.each(RESULT_METRICS)("%s sem nada a contar: uma frase inteira, sem zero nem traço", (m) => {
    const summary = monthSummary(
      MONTH,
      result(m, { numerator: 0, denominator: m === "new_enrollments" ? null : 0, value: null }),
    );
    expect(summary).toMatch(/^Dezembro de 2026: nenhuma? [^,:]+ mês\.$/);
    expect(summary).not.toMatch(/—|\b0\b/);
  });

  it("mês de antes do BeltFlow: o vazio é falta de registro, e o número de verdade continua", () => {
    for (const m of RESULT_METRICS) {
      const empty = { numerator: 0, denominator: m === "new_enrollments" ? null : 0, value: null };
      expect(monthSummary(MONTH, result(m, empty), true)).toBe(
        "Dezembro de 2026: nada registrado no BeltFlow neste mês.",
      );
    }
    const three = result("new_enrollments", { numerator: 3, denominator: null, value: null });
    expect(monthSummary(MONTH, three, true)).toBe("Dezembro de 2026: 3.");
  });

  it("sem o indicador, e com os avisos já apagados", () => {
    expect(monthSummary(MONTH, null)).toBe("Dezembro de 2026: nenhum registro no mês.");
    expect(monthSummary(MONTH, { ...result("reengagement"), dataPurged: true })).toBe(
      "Dezembro de 2026: dados de avisos apagados após 13 meses.",
    );
  });
});

describe("countRows", () => {
  it("no singular, no plural e com milhar", () => {
    expect([0, 1, 12, 3250].map(countRows)).toEqual([
      "0 registros",
      "1 registro",
      "12 registros",
      "3.250 registros",
    ]);
  });
});
