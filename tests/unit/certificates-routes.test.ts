import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Rotas de PDF dos certificados (Sprint 06a): o certificado, a impressão do dia e a prévia do
// modelo. A academia vem do slug (requireAcademy: sem vínculo, 404); o papel é conferido no
// servidor; quem não pode, ou pede algo de outra academia, recebe 404 sem saber se existe. Toda
// resposta sai com no-store; o PDF abre inline com o nome do número.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const CERTIFICATE_ID = "66666666-0000-4000-8000-000000000001";
const LOGO = `${ACADEMY.id}/certificate-logo-88888888-0000-4000-8000-000000000001.png`;
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]); // "%PDF-"

const mocks = vi.hoisted(() => {
  class CertificateGlyphError extends Error {}
  class CertificateLayoutError extends Error {}
  return {
    CertificateGlyphError,
    CertificateLayoutError,
    role: "owner" as string,
    member: true,
    render: vi.fn(),
    getCertificate: vi.fn(),
    listForDate: vi.fn(),
    getVersion: vi.fn(),
    getLogo: vi.fn(),
    previewSnapshot: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  // Como o de verdade: só os sinais do Next passam adiante.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_")) throw error;
  },
}));
vi.mock("@/lib/data/academies", () => ({
  // Sem vínculo ativo com a academia do slug: 404 (como o requireAcademy de verdade).
  requireAcademy: async (slug: string) => {
    if (!mocks.member || slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: [] },
      user: { id: "u", email: "u@beltflow.test", fullName: "U" },
    };
  },
}));
vi.mock("@/lib/data/certificates", () => ({
  getCertificate: mocks.getCertificate,
  listActiveCertificatesForDate: mocks.listForDate,
  getCertificateSettingsVersion: mocks.getVersion,
  getCertificateLogo: mocks.getLogo,
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Manaus",
    phone: null,
    city: "Manaus",
    state: "AM",
  }),
}));
vi.mock("@/lib/certificates/render", () => ({
  renderCertificatesPdf: mocks.render,
  CertificateGlyphError: mocks.CertificateGlyphError,
  CertificateLayoutError: mocks.CertificateLayoutError,
}));
vi.mock("@/lib/certificates/preview", () => ({ previewSnapshot: mocks.previewSnapshot }));

const pdfRoute = await import("@/app/app/[academySlug]/certificates/[certificateId]/pdf/route");
const printRoute = await import("@/app/app/[academySlug]/certificates/print/route");
const previewRoute = await import("@/app/app/[academySlug]/settings/certificate/preview/route");
const { CERTIFICATE_GLYPH_ERROR, CERTIFICATE_LAYOUT_ERROR } = await import("@/lib/errors");

function snapshot(number: string, logoPath: string | null = LOGO) {
  return { number, logo_path: logoPath, graduated_on: "2026-12-10", student_name: "Aluno" };
}

function certificate(number: string, revokedAt: string | null = null, logoPath?: string | null) {
  return { id: CERTIFICATE_ID, number, revokedAt, snapshot: snapshot(number, logoPath) };
}

const get = (url: string) => new NextRequest(`http://localhost:3000${url}`);

const openPdf = (slug = "academia-a", id = CERTIFICATE_ID) =>
  pdfRoute.GET(get(`/app/${slug}/certificates/${id}/pdf`), {
    params: Promise.resolve({ academySlug: slug, certificateId: id }),
  });
const print = (query: string, slug = "academia-a") =>
  printRoute.GET(get(`/app/${slug}/certificates/print${query}`), {
    params: Promise.resolve({ academySlug: slug }),
  });
const preview = (query: string, slug = "academia-a") =>
  previewRoute.GET(get(`/app/${slug}/settings/certificate/preview${query}`), {
    params: Promise.resolve({ academySlug: slug }),
  });

// A falha vai para o log do servidor (loadSection); aqui, só para a conferência.
const logged = vi.spyOn(console, "error");

beforeEach(() => {
  logged.mockReset().mockImplementation(() => {});
  mocks.role = "owner";
  mocks.member = true;
  mocks.render.mockReset();
  mocks.render.mockResolvedValue(PDF);
  mocks.getCertificate.mockReset();
  mocks.getCertificate.mockResolvedValue(certificate("2026-0001"));
  mocks.listForDate.mockReset();
  mocks.listForDate.mockResolvedValue([
    certificate("2026-0001"),
    certificate("2026-0002"),
    certificate("2026-0003", null, null),
  ]);
  mocks.getVersion.mockReset();
  mocks.getVersion.mockResolvedValue({ version: 2, logoPath: LOGO, templateKey: "modern" });
  mocks.getLogo.mockReset();
  mocks.getLogo.mockImplementation(async (_ctx: unknown, path: string | null) =>
    path ? new Uint8Array([1, 2, 3]) : null,
  );
  mocks.previewSnapshot.mockReset();
  mocks.previewSnapshot.mockReturnValue(snapshot("2026-0000"));
});

function expectPdf(response: Response, filename: string) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(response.headers.get("content-disposition")).toBe(`inline; filename="${filename}"`);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
}

/** Banco ou Storage fora do ar: a página de "tente de novo", e nenhum PDF desenhado. */
async function expectUnavailable(response: Response, detail: string) {
  expect(response.status).toBe(503);
  expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(response.headers.get("content-disposition")).toBeNull();
  expect(response.headers.get("cache-control")).toBe("no-store");
  const html = await response.text();
  expect(html).toContain("Não foi possível gerar o PDF agora. Tente de novo em alguns minutos.");
  expect(html).not.toContain(detail);
  expect(mocks.render).not.toHaveBeenCalled();
}
const LOGO_DOWN = "Falha ao ler o logo da academia.";

describe("as três rotas rodam no Node", () => {
  it("runtime = nodejs", () => {
    for (const route of [pdfRoute, printRoute, previewRoute]) expect(route.runtime).toBe("nodejs");
  });
});

describe("GET .../certificates/[certificateId]/pdf", () => {
  it.each(["owner", "admin", "instructor"])("%s recebe o PDF inline, sem cache", async (role) => {
    mocks.role = role;
    const response = await openPdf();
    expectPdf(response, "certificado-2026-0001.pdf");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
    expect(mocks.render).toHaveBeenCalledWith([
      { snapshot: snapshot("2026-0001"), logo: new Uint8Array([1, 2, 3]), revoked: false },
    ]);
    expect(mocks.getLogo).toHaveBeenCalledWith(expect.anything(), LOGO);
  });

  it("certificado cancelado sai com a marca (revoked: true)", async () => {
    mocks.getCertificate.mockResolvedValue(certificate("2026-0007", "2026-12-15T12:00:00Z"));
    const response = await openPdf();
    expectPdf(response, "certificado-2026-0007.pdf");
    expect(mocks.render.mock.calls[0]?.[0]?.[0]?.revoked).toBe(true);
  });

  it("o financeiro recebe 404 sem nada ser lido", async () => {
    mocks.role = "financial";
    await expect(openPdf()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getCertificate).not.toHaveBeenCalled();
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("certificado de outra academia (a DAL não acha nesta) dá 404, igual a inexistente", async () => {
    mocks.getCertificate.mockResolvedValue(null);
    await expect(openPdf()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(openPdf("academia-a", "nao-e-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getCertificate).toHaveBeenLastCalledWith(
      expect.objectContaining({ academy: ACADEMY }),
      "nao-e-uuid",
    );
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("academia de que a pessoa não faz parte dá 404 antes de qualquer leitura", async () => {
    await expect(openPdf("academia-b")).rejects.toThrow("NEXT_NOT_FOUND");
    mocks.member = false;
    await expect(openPdf()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getCertificate).not.toHaveBeenCalled();
  });

  it("letra que a fonte não tem: página 422 em português, sem cache", async () => {
    mocks.render.mockRejectedValue(new mocks.CertificateGlyphError("missing glyph"));
    const response = await openPdf();
    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain(CERTIFICATE_GLYPH_ERROR);
    expect(html).not.toContain("missing glyph");
  });

  it("texto que não coube no modelo: página 422 em português, sem cache", async () => {
    mocks.render.mockRejectedValue(new mocks.CertificateLayoutError("overflow"));
    const response = await openPdf();
    expect(response.status).toBe(422);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain(CERTIFICATE_LAYOUT_ERROR);
    expect(html).not.toContain("overflow");
  });

  it("outro erro do desenho segue para o Next (500), sem virar PDF", async () => {
    mocks.render.mockRejectedValue(new Error("boom"));
    await expect(openPdf()).rejects.toThrow("boom");
  });

  it("logo que não pôde ser lido: página 503, e não um certificado sem logo", async () => {
    mocks.getLogo.mockRejectedValue(new Error(LOGO_DOWN));
    await expectUnavailable(await openPdf(), LOGO_DOWN);
    expect(logged).toHaveBeenCalledWith("Seção indisponível:", LOGO_DOWN);
  });

  it("certificado que não pôde ser lido: a mesma página, e não 404", async () => {
    mocks.getCertificate.mockRejectedValue(new Error("Falha ao carregar o certificado."));
    await expectUnavailable(await openPdf(), "Falha ao carregar o certificado.");
  });
});

describe("GET .../certificates/print?date=", () => {
  it("os ativos da data num PDF só, um download por logo diferente", async () => {
    mocks.role = "instructor";
    const response = await print("?date=2026-12-10");
    expectPdf(response, "certificados-2026-12-10.pdf");
    expect(mocks.listForDate).toHaveBeenCalledWith(
      expect.objectContaining({ academy: ACADEMY }),
      "2026-12-10",
    );
    const items = mocks.render.mock.calls[0]?.[0] as { revoked: boolean; logo: unknown }[];
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.revoked === false)).toBe(true);
    expect(items[2]?.logo).toBeNull();
    expect(mocks.getLogo.mock.calls.filter(([, path]) => path === LOGO)).toHaveLength(1);
  });

  it.each(["", "?date=", "?date=2026-02-30", "?date=10/12/2026", "?date=2026-12-10T00:00"])(
    "data inválida (%s) dá 404 sem consulta",
    async (query) => {
      await expect(print(query)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(mocks.listForDate).not.toHaveBeenCalled();
    },
  );

  it("dia sem certificado ativo dá 404", async () => {
    mocks.listForDate.mockResolvedValue([]);
    await expect(print("?date=2026-12-11")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("logo ou lista que não pôde ser lida: página 503, sem imprimir o dia sem logo", async () => {
    mocks.getLogo.mockRejectedValue(new Error(LOGO_DOWN));
    await expectUnavailable(await print("?date=2026-12-10"), LOGO_DOWN);
    mocks.listForDate.mockRejectedValue(new Error("Falha ao carregar os certificados."));
    await expectUnavailable(await print("?date=2026-12-10"), "Falha ao carregar os certificados.");
  });

  it("o financeiro e quem não é da academia recebem 404", async () => {
    mocks.role = "financial";
    await expect(print("?date=2026-12-10")).rejects.toThrow("NEXT_NOT_FOUND");
    mocks.role = "owner";
    await expect(print("?date=2026-12-10", "academia-b")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.listForDate).not.toHaveBeenCalled();
  });
});

describe("GET .../settings/certificate/preview?version=", () => {
  it.each(["owner", "admin"])(
    "%s vê a prévia da versão, com o fuso e a cidade da academia",
    async (role) => {
      mocks.role = role;
      const response = await preview("?version=2");
      expectPdf(response, "previa-certificado-v2.pdf");
      expect(mocks.getVersion).toHaveBeenCalledWith(
        expect.objectContaining({ academy: ACADEMY }),
        2,
      );
      expect(mocks.previewSnapshot).toHaveBeenCalledWith(expect.objectContaining({ version: 2 }), {
        name: "Academia A",
        city: "Manaus",
        timeZone: "America/Manaus",
      });
      expect(mocks.render).toHaveBeenCalledWith([
        { snapshot: snapshot("2026-0000"), logo: new Uint8Array([1, 2, 3]), revoked: false },
      ]);
    },
  );

  it.each(["instructor", "financial"])("%s recebe 404", async (role) => {
    mocks.role = role;
    await expect(preview("?version=1")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getVersion).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "?version=",
    "?version=0",
    "?version=-1",
    "?version=1.5",
    "?version=abc",
    "?version=01",
    "?version=99999999999",
  ])("versão inválida (%s) dá 404 sem consulta", async (query) => {
    await expect(preview(query)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getVersion).not.toHaveBeenCalled();
  });

  it("versão que não existe nesta academia dá 404", async () => {
    mocks.getVersion.mockResolvedValue(null);
    await expect(preview("?version=9")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.render).not.toHaveBeenCalled();
  });
});
