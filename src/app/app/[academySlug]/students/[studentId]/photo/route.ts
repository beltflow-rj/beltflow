import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";

import { requireAcademy } from "@/lib/data/academies";
import { getStudentPhoto } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { uuidSchema } from "@/lib/validations/schemas";

/**
 * A foto do aluno, pelo próprio app. O link assinado do Storage abriria para quem o tivesse, e a rede
 * do Supabase pode guardar a resposta dele depois do prazo; aqui o papel é conferido a cada pedido e
 * nada fica em cache. A academia vem do slug (sem vínculo ativo, 404); quem não vê fotos (o
 * financeiro) ou pede a de outra academia recebe 404. O arquivo gravado é sempre JPEG.
 */
export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; studentId: string }> },
) {
  const { academySlug, studentId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success || !can.seePhotos(membership.role)) notFound();
  const photo = await getStudentPhoto(academy.id, id.data);
  if (!photo) notFound();
  return new Response(photo, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Length": String(photo.size),
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
