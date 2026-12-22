import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";

// Revisão antes do piloto, lote 2: a foto do aluno sai por uma rota do app. O link assinado do
// Storage abria para quem o tivesse, e a rede do Supabase podia guardar a resposta depois do prazo:
// aqui o papel é conferido a cada pedido, e nada fica em cache.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "22222222-0000-4000-8000-000000000002";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const SEES_PHOTOS: AcademyRole[] = ["owner", "admin", "instructor"];

const mocks = vi.hoisted(() => ({
  role: "owner" as AcademyRole,
  photo: vi.fn<(academyId: string, studentId: string) => Promise<Blob | null>>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/data/academies", () => ({
  // Sem vínculo ativo com a academia do slug: 404 (como o requireAcademy de verdade).
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { role: mocks.role } };
  },
}));
vi.mock("@/lib/data/students", () => ({ getStudentPhoto: mocks.photo }));

const { GET } = await import("@/app/app/[academySlug]/students/[studentId]/photo/route");

const get = (slug = ACADEMY.slug, studentId = STUDENT) =>
  GET(new NextRequest(`http://localhost:3000/app/${slug}/students/${studentId}/photo?v=x`), {
    params: Promise.resolve({ academySlug: slug, studentId }),
  });

beforeEach(() => {
  mocks.role = "owner";
  mocks.photo.mockReset();
  mocks.photo.mockResolvedValue(new Blob([JPEG]));
});

describe("GET /app/[academia]/students/[aluno]/photo", () => {
  it.each(SEES_PHOTOS)("%s recebe a foto, sem cache nenhum", async (role) => {
    mocks.role = role;
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-length")).toBe(String(JPEG.length));
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    expect(mocks.photo).toHaveBeenCalledWith(ACADEMY.id, STUDENT);
  });

  it("financeiro não vê fotos: 404, sem ler nada", async () => {
    mocks.role = "financial";
    await expect(get()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.photo).not.toHaveBeenCalled();
  });

  it("academia sem vínculo, ou endereço quebrado: 404, sem ler nada", async () => {
    await expect(get("outra")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(get(ACADEMY.slug, "1 or 1=1")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.photo).not.toHaveBeenCalled();
  });

  it("aluno sem foto ou de outra academia: 404", async () => {
    mocks.photo.mockResolvedValue(null);
    await expect(get()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("falha ao ler não vira 'não encontrado'", async () => {
    mocks.photo.mockRejectedValue(new Error("Falha ao ler a foto do aluno."));
    await expect(get()).rejects.toThrow("Falha ao ler a foto do aluno.");
  });
});
