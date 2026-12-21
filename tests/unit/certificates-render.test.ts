import { createHash } from "node:crypto";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  CertificateGlyphError,
  CertificateLayoutError,
  renderCertificatesPdf,
} from "@/lib/certificates/render";
import { beltPhrase } from "@/lib/certificates/text";
import type {
  CertificateRenderItem,
  CertificateSnapshot,
  TemplateKey,
} from "@/lib/certificates/types";
import { BELTS, maxDegree } from "@/lib/students/domain";

// Lê o PDF com o pdfjs (o leitor da Mozilla), como um leitor de verdade: páginas, tamanho e texto.
async function readPdf(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages: { width: number; height: number; text: string }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str + (item.hasEOL ? " " : "") : ""))
      .join(" ")
      .replace(/\s+/g, " ");
    pages.push({ width, height, text });
  }
  await task.destroy();
  return pages;
}

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");
/** Texto sem espaços: o leitor pode separar trechos de uma mesma linha. */
const squash = (text: string) => text.replace(/\s+/g, "");

const BASE: CertificateSnapshot = {
  student_name: "João Pedro Almeida",
  belt_color: "blue",
  degree: 2,
  is_kids_belt: false,
  graduated_on: "2026-12-14",
  academy_name: "Academia Exemplo de Jiu-Jitsu",
  academy_city: "São Paulo",
  approver_name: "Rafael Moreira Lima",
  approver_belt: "black",
  approver_degree: 3,
  template_key: "classic",
  accent_color: "#1D4ED8",
  title: "Certificado de Graduação",
  body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
  lineage_line: "Equipe Tatame Exemplo, linhagem do mestre Antônio Fictício",
  extra_signatures: [
    { name: "Carla Souza Prado", role: "Professora" },
    { name: "Diego Nunes", role: "Coordenador técnico" },
  ],
  logo_path: null,
  number: "2026-0001",
  issued_on: "2026-12-19",
};

/** O caso "limite" das maquetes: tudo no tamanho máximo que o banco aceita. */
const LIMIT: CertificateSnapshot = {
  ...BASE,
  academy_name: "Associação Esportiva Exemplo de Jiu-Jitsu Brasileiro e Defesa Pessoal",
  academy_city: "São José dos Campos",
  approver_name: "Francisco de Assis Bragança Cavalcanti de Albuquerque Neto",
  approver_degree: 6,
  title: "Certificado de Graduação em Jiu-Jitsu Brasileiro e Defesa",
  student_name: "Ana Carolina Maria Conceição de Albuquerque Figueiredo Müller Bragança",
  belt_color: "black",
  degree: 6,
  graduated_on: "2026-12-01",
  body: "Certificamos que {nome} cumpriu com dedicação, disciplina e respeito todas as etapas de treinamento técnico e formação exigidas, demonstrando domínio dos fundamentos, espírito esportivo e conduta exemplar dentro e fora do tatame, e por isso foi graduado(a) na {faixa} em {data}, na cidade de {cidade}, pela {academia}, que reconhece seu mérito. Parabéns pela conquista com o orgulho de toda a equipe.",
  lineage_line:
    "Equipe Tatame Exemplo, linhagem do mestre Antônio Fictício, aluno do mestre Bento Imaginário, da escola Carlos Inventado",
  extra_signatures: [
    {
      name: "Ana Beatriz Cavalcanti de Albuquerque Figueiredo Souza Prado",
      role: "Coordenadora técnica da equipe infantil",
    },
    {
      name: "Diego Henrique Nunes de Oliveira Bragança Cavalcanti Ferraz",
      role: "Professor responsável pela turma adulta",
    },
  ],
  number: "2026-0147",
};

const TEMPLATE_KEYS: TemplateKey[] = ["classic", "modern", "minimal"];
const item = (snapshot: CertificateSnapshot, extra: Partial<CertificateRenderItem> = {}) => ({
  snapshot,
  logo: null,
  revoked: false,
  ...extra,
});

/** A4 deitado em pontos PDF. */
const A4_W = 841.89;
const A4_H = 595.28;

// Gerar o PDF inteiro várias vezes leva alguns segundos; com a suíte toda rodando em paralelo, o
// padrão de 5 s estourou (Sprint 10a). O prazo maior vale só para estes testes pesados.
describe("renderCertificatesPdf: bytes estáveis", { timeout: 30_000 }, () => {
  it("o mesmo snapshot gera os mesmos bytes (sha256), nos 3 modelos", async () => {
    for (const template_key of TEMPLATE_KEYS) {
      const items = [item({ ...BASE, template_key })];
      const a = await renderCertificatesPdf(items);
      const b = await renderCertificatesPdf(items);
      expect(sha256(a)).toBe(sha256(b));
    }
  });

  it("um lote com logo e cancelado também é estável", async () => {
    const logo = new Uint8Array(
      await sharp({ create: { width: 60, height: 24, channels: 4, background: "#1D4ED8" } })
        .png()
        .toBuffer(),
    );
    const items = [
      item(BASE, { logo }),
      item({ ...LIMIT, template_key: "modern" }, { logo, revoked: true }),
    ];
    expect(sha256(await renderCertificatesPdf(items))).toBe(
      sha256(await renderCertificatesPdf(items)),
    );
  });

  it("qualquer mudança no snapshot muda os bytes", async () => {
    const a = await renderCertificatesPdf([item(BASE)]);
    const b = await renderCertificatesPdf([item({ ...BASE, number: "2026-0002" })]);
    expect(sha256(a)).not.toBe(sha256(b));
  });

  it("datas, Producer e /ID saem do snapshot, não do relógio", async () => {
    const raw = latin1(await renderCertificatesPdf([item(BASE)]));
    expect(raw).toContain("(D:20261219000000Z)");
    expect(raw).toMatch(/\/Producer \d+ 0 R/);
    expect(raw).toContain("(BeltFlow)");
    expect(raw).toMatch(/\/ID \[<[0-9a-f]{32}> <[0-9a-f]{32}>\]/);
    const other = latin1(await renderCertificatesPdf([item({ ...BASE, issued_on: "2027-01-02" })]));
    expect(other).toContain("(D:20270102000000Z)");
  });
});

// Mesmo motivo dos "bytes estáveis": com a suíte toda em paralelo, um PDF passou de 5 s (Sprint 10c).
describe("renderCertificatesPdf: estrutura e texto", { timeout: 30_000 }, () => {
  it("uma página A4 deitada por item, com a Manrope embutida e recortada", async () => {
    const items = TEMPLATE_KEYS.map((template_key) => item({ ...BASE, template_key }));
    const bytes = await renderCertificatesPdf(items);
    const pages = await readPdf(bytes);
    expect(pages).toHaveLength(3);
    for (const p of pages) {
      expect(p.width).toBeCloseTo(A4_W, 1);
      expect(p.height).toBeCloseTo(A4_H, 1);
    }
    const raw = latin1(bytes);
    expect(raw).toContain("/FontFile2");
    expect(raw).toMatch(/\/BaseFont \/[A-Z]{6}\+Manrope-Bold/);
    expect(raw).toMatch(/\/BaseFont \/[A-Z]{6}\+Manrope-Regular/);
    expect(raw).toMatch(/\/BaseFont \/[A-Z]{6}\+Manrope-SemiBold/);
    expect(raw).not.toMatch(/Helvetica/);
  });

  it("texto pesquisável com nome, faixa, data e número, nos 3 modelos", async () => {
    for (const template_key of TEMPLATE_KEYS) {
      const [page] = await readPdf(await renderCertificatesPdf([item({ ...BASE, template_key })]));
      const text = squash(page?.text ?? "");
      expect(text).toContain(squash("João Pedro Almeida"));
      expect(text).toContain(squash("conferida a faixa azul, 2º grau"));
      expect(text).toContain(squash("São Paulo, 14 de dezembro de 2026"));
      expect(text).toContain(squash("Certificado nº 2026-0001"));
      expect(text).toContain(squash("Emitido em 19 de dezembro de 2026"));
      expect(text).toContain(squash("Rafael Moreira Lima"));
      expect(text).toContain(squash("Faixa preta, 3º grau"));
      expect(text).toContain(squash("Aprovou a graduação"));
      expect(text).toContain(squash("Coordenador técnico"));
      expect(text).not.toContain("CANCELADO");
    }
  });

  it("o caso limite cabe nos 3 modelos", async () => {
    for (const template_key of TEMPLATE_KEYS) {
      const [page] = await readPdf(await renderCertificatesPdf([item({ ...LIMIT, template_key })]));
      const text = squash(page?.text ?? "");
      expect(text).toContain(squash("conferida a faixa preta, 6º grau"));
      expect(text).toContain(squash("1º de dezembro de 2026"));
      expect(text).toContain(squash("Professor responsável pela turma adulta"));
    }
  });

  it("o item cancelado leva a marca CANCELADO", async () => {
    const pages = await readPdf(
      await renderCertificatesPdf([item(BASE), item(BASE, { revoked: true })]),
    );
    expect(pages[0]?.text).not.toContain("CANCELADO");
    expect(pages[1]?.text).toContain("CANCELADO");
  });

  it("embute o logo PNG ou JPEG uma vez só no lote e ignora bytes que não são imagem", async () => {
    const jpeg = new Uint8Array(
      await sharp({ create: { width: 40, height: 20, channels: 3, background: "#C1121F" } })
        .jpeg()
        .toBuffer(),
    );
    const raw = latin1(
      await renderCertificatesPdf([item(BASE, { logo: jpeg }), item(BASE, { logo: jpeg })]),
    );
    expect(raw.match(/\/Subtype \/Image/g)).toHaveLength(1);
    const png = new Uint8Array(
      await sharp({ create: { width: 40, height: 20, channels: 4, background: "#00000000" } })
        .png()
        .toBuffer(),
    );
    const withPng = latin1(
      await renderCertificatesPdf([item({ ...BASE, template_key: "modern" }, { logo: png })]),
    );
    expect(withPng).toMatch(/\/Subtype \/Image/);
    const junk = latin1(
      await renderCertificatesPdf([
        item(BASE, { logo: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]) }),
      ]),
    );
    expect(junk).not.toMatch(/\/Subtype \/Image/);
  });

  it("logo gigante em pixels ou entrelaçado sai fora do PDF, sem decodificar (decompression bomb)", async () => {
    // Cabeçalho de um PNG de 16000 × 16000: o renderizador não pode tentar decodificá-lo.
    const header = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0,
      0x3e, 0x80, 0, 0, 0x3e, 0x80, 8, 6, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const huge = latin1(await renderCertificatesPdf([item(BASE, { logo: header })]));
    expect(huge).not.toMatch(/\/Subtype \/Image/);
    const interlaced = new Uint8Array(
      await sharp({ create: { width: 40, height: 20, channels: 4, background: "#C1121F" } })
        .png({ progressive: true })
        .toBuffer(),
    );
    expect(interlaced[28]).toBe(1);
    const withInterlaced = latin1(await renderCertificatesPdf([item(BASE, { logo: interlaced })]));
    expect(withInterlaced).not.toMatch(/\/Subtype \/Image/);
  });
});

describe("renderCertificatesPdf: nomes e glifos", () => {
  it.each(["João", "Conceição", "Müller", "Łukasz"])("desenha %s", async (name) => {
    const student_name = `${name} da Silva`;
    const [page] = await readPdf(await renderCertificatesPdf([item({ ...BASE, student_name })]));
    expect(squash(page?.text ?? "")).toContain(squash(student_name));
  });

  it("aceita o nome decomposto (NFD) e desenha composto", async () => {
    const [page] = await readPdf(
      await renderCertificatesPdf([
        item({ ...BASE, student_name: "Joa\u0303o Conceic\u0327a\u0303o" }),
      ]),
    );
    expect(squash(page?.text ?? "")).toContain("JoãoConceição");
  });

  it("recusa com CertificateGlyphError o caractere que a fonte não tem", async () => {
    const error = await renderCertificatesPdf([item({ ...BASE, student_name: "Ana 李 🥋" })]).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(CertificateGlyphError);
    expect((error as CertificateGlyphError).characters).toEqual(["李", "🥋"]);
  });

  it("confere também a academia, o modelo e as assinaturas, antes de desenhar", async () => {
    await expect(
      renderCertificatesPdf([item({ ...BASE, lineage_line: "Equipe ☯" })]),
    ).rejects.toBeInstanceOf(CertificateGlyphError);
    await expect(
      renderCertificatesPdf([
        item(BASE),
        item({ ...BASE, extra_signatures: [{ name: "Χρήστος", role: "Professor" }] }),
      ]),
    ).resolves.toBeInstanceOf(Uint8Array);
    await expect(
      renderCertificatesPdf([
        item({ ...BASE, extra_signatures: [{ name: "Ana", role: "Mestre 🥋" }] }),
      ]),
    ).rejects.toBeInstanceOf(CertificateGlyphError);
  });

  it("recusa com CertificateLayoutError uma palavra maior que o papel", async () => {
    await expect(
      renderCertificatesPdf([item({ ...BASE, body: `Certificamos ${"A".repeat(120)}` })]),
    ).rejects.toBeInstanceOf(CertificateLayoutError);
  });

  it("recusa lista vazia", async () => {
    await expect(renderCertificatesPdf([])).rejects.toBeInstanceOf(RangeError);
  });
});

describe("renderCertificatesPdf: todas as faixas e graus", () => {
  it("cada faixa (adulto, infantil de duas cores, coral, vermelha) em cada grau", async () => {
    const cases = BELTS.flatMap((belt) =>
      Array.from({ length: maxDegree(belt.value) + 1 }, (_, degree) => ({ belt, degree })),
    );
    const items = cases.map(({ belt, degree }, i) =>
      item({
        ...BASE,
        belt_color: belt.value,
        degree,
        is_kids_belt: Boolean(belt.kids),
        template_key: TEMPLATE_KEYS[i % 3] ?? "classic",
        number: `2026-${String(i + 1).padStart(4, "0")}`,
      }),
    );
    const pages = await readPdf(await renderCertificatesPdf(items));
    expect(pages).toHaveLength(cases.length);
    cases.forEach(({ belt, degree }, i) => {
      const text = squash(pages[i]?.text ?? "");
      expect(text, `${belt.value} ${degree}`).toContain(
        squash(`conferida a ${beltPhrase(belt.value, degree)}`),
      );
    });
    // Inclui as infantis de duas cores e os 6 graus da preta.
    expect(cases.some((c) => c.belt.value === "grey_white")).toBe(true);
    expect(cases.some((c) => c.belt.value === "black" && c.degree === 6)).toBe(true);
  }, 60_000);
});
