import { createHash } from "node:crypto";

import { notFound, redirect } from "next/navigation";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CertificateSnapshot } from "@/lib/certificates/types";

// Sprint 07a, critério P7: o certificado pelo portal (/portal/[slug]/certificados/[id]/pdf) é o
// MESMO PDF da rota da equipe: o renderizador e a resposta da 06a de verdade, a partir do mesmo
// snapshot e do mesmo logo, dão o mesmo sha256. Cabeçalhos: no-store, nosniff, PDF inline com o
// número. A conta precisa ver alguém na academia (requirePortal, senão 404); certificado cancelado,
// de outro aluno ou de outra academia (portal_certificate_snapshot devolve nada) dá 404.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const CERTIFICATE_ID = "66666666-0000-4000-8000-000000000001";
const LOGO_PATH = `${ACADEMY.id}/certificate-logo-88888888-0000-4000-8000-000000000001.png`;

const SNAPSHOT: CertificateSnapshot = {
  student_name: "Aluno Adulto (fictício)",
  belt_color: "blue",
  degree: 0,
  is_kids_belt: false,
  graduated_on: "2026-12-10",
  academy_name: "Academia A",
  academy_city: "São Paulo",
  approver_name: "Mestre (fictício)",
  approver_belt: "black",
  approver_degree: 3,
  template_key: "classic",
  accent_color: "#1D4ED8",
  title: "Certificado de Graduação",
  body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
  lineage_line: null,
  extra_signatures: [],
  logo_path: LOGO_PATH,
  number: "2026-0001",
  issued_on: "2026-12-12",
};

const mocks = vi.hoisted(() => ({
  portalMember: true,
  signedOut: false,
  snapshot: null as CertificateSnapshot | null,
  logo: null as Uint8Array | null,
  logoDown: false,
  snapshotCalls: [] as [string, string][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/portal", () => ({
  requirePortal: async (slug: string) => {
    if (mocks.signedOut) redirect("/login");
    if (!mocks.portalMember || slug !== ACADEMY.slug) notFound();
    return {
      user: { id: "u", email: "aluno@beltflow.test", fullName: "Aluno" },
      academy: { slug: ACADEMY.slug, name: ACADEMY.name },
      student: {},
      students: [],
    };
  },
}));
vi.mock("@/lib/data/portal", () => ({
  getPortalCertificateSnapshot: async (slug: string, id: string) => {
    mocks.snapshotCalls.push([slug, id]);
    return mocks.snapshot && id === CERTIFICATE_ID
      ? { id, number: mocks.snapshot.number, renderVersion: 1, snapshot: mocks.snapshot }
      : null;
  },
  getPortalCertificateLogo: async (path: string | null) => {
    if (mocks.logoDown) throw new Error("Falha ao ler o logo da academia.");
    return path ? mocks.logo : null;
  },
}));
// A rota da equipe, para comparar os bytes: o mesmo snapshot e o mesmo logo.
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: "owner", permissions: [] },
    user: { id: "u2", email: "dono@beltflow.test", fullName: "Dono" },
  }),
}));
vi.mock("@/lib/data/certificates", () => ({
  getCertificate: async () => ({
    id: CERTIFICATE_ID,
    number: SNAPSHOT.number,
    revokedAt: null,
    snapshot: SNAPSHOT,
  }),
  getCertificateLogo: async (_ctx: unknown, path: string | null) => (path ? mocks.logo : null),
}));

const portalRoute =
  await import("@/app/portal/[academySlug]/certificados/[certificateId]/pdf/route");
const teamRoute = await import("@/app/app/[academySlug]/certificates/[certificateId]/pdf/route");

const sha256 = (bytes: ArrayBuffer) =>
  createHash("sha256").update(new Uint8Array(bytes)).digest("hex");

const params = (slug: string, id: string) => ({
  params: Promise.resolve({ academySlug: slug, certificateId: id }),
});
const openPortal = (slug = ACADEMY.slug, id = CERTIFICATE_ID) =>
  portalRoute.GET(
    new NextRequest(`http://localhost:3000/portal/${slug}/certificados/${id}/pdf`),
    params(slug, id),
  );
const openTeam = () =>
  teamRoute.GET(
    new NextRequest(`http://localhost:3000/app/${ACADEMY.slug}/certificates/${CERTIFICATE_ID}/pdf`),
    params(ACADEMY.slug, CERTIFICATE_ID),
  );

/** 404 com a frase das outras telas: a aba do PDF nunca fica em branco (e nunca vai para cache). */
async function expectNotFoundPage(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).toContain("A página não existe ou você não tem acesso a ela.");
}

beforeEach(async () => {
  mocks.portalMember = true;
  mocks.signedOut = false;
  mocks.snapshot = SNAPSHOT;
  mocks.snapshotCalls = [];
  mocks.logoDown = false;
  mocks.logo = new Uint8Array(
    await sharp({ create: { width: 60, height: 24, channels: 4, background: "#1D4ED8" } })
      .png()
      .toBuffer(),
  );
});

describe("PDF do certificado pelo portal (P7)", () => {
  it("os mesmos bytes da rota da equipe (sha256 igual), com e sem logo", async () => {
    const portal = await openPortal();
    const team = await openTeam();
    expect(portal.status).toBe(200);
    expect(team.status).toBe(200);
    const portalHash = sha256(await portal.arrayBuffer());
    expect(portalHash).toBe(sha256(await team.arrayBuffer()));

    mocks.logo = null;
    const withoutLogo = sha256(await (await openPortal()).arrayBuffer());
    expect(withoutLogo).toBe(sha256(await (await openTeam()).arrayBuffer()));
    expect(withoutLogo).not.toBe(portalHash);
  }, 30_000);

  it("cabeçalhos: no-store, nosniff, PDF inline com o número", async () => {
    const response = await openPortal();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      'inline; filename="certificado-2026-0001.pdf"',
    );
    const body = new Uint8Array(await response.arrayBuffer());
    expect(response.headers.get("content-length")).toBe(String(body.byteLength));
    expect(Buffer.from(body.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  }, 30_000);

  it("o certificado é procurado na academia do slug resolvido pelo requirePortal", async () => {
    await openPortal();
    expect(mocks.snapshotCalls).toEqual([[ACADEMY.slug, CERTIFICATE_ID]]);
  }, 30_000);

  it("cancelado, de outro aluno ou de outra academia (snapshot ausente): 404", async () => {
    mocks.snapshot = null;
    await expectNotFoundPage(await openPortal());
  });

  it("Storage fora do ar: 503 com a página de aviso, nunca um PDF sem logo", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.logoDown = true;
    const response = await openPortal();
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toContain("Não foi possível gerar o PDF agora.");
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("id desconhecido: 404", async () => {
    await expectNotFoundPage(
      await openPortal(ACADEMY.slug, "99999999-0000-4000-8000-000000000001"),
    );
  });

  it("conta sem ninguém visível na academia do slug: 404 antes de procurar o certificado", async () => {
    mocks.portalMember = false;
    await expectNotFoundPage(await openPortal());
    await expectNotFoundPage(await openPortal("academia-b"));
    expect(mocks.snapshotCalls).toEqual([]);
  });

  it("sessão que acabou: segue para o login, sem virar 404", async () => {
    mocks.signedOut = true;
    await expect(openPortal()).rejects.toThrow("NEXT_REDIRECT");
  });
});
