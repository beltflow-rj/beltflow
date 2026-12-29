import { NextResponse } from "next/server";

import { contractCopyFileName, contractCopyText } from "@/lib/contract/domain";
import { requireAcademy } from "@/lib/data/academies";
import { academyContract } from "@/lib/data/contract";
import { can } from "@/lib/permissions/roles";

/**
 * "Baixar a cópia" do contrato (Sprint 21b): um arquivo de texto com quem aceitou, quando, o código e o texto exato. Só o
 * dono, só a versão em vigor ou uma que a academia aceitou (o banco confere). Vale também na suspensa e na encerrada.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/app/[academySlug]/settings/subscription/contract/[version]">,
) {
  const { academySlug, version } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const wanted = /^[1-9]\d{0,5}$/.test(version) ? Number(version) : null;
  const contract =
    wanted && can.seeAcademySubscription(membership.role)
      ? await academyContract(academy.id, wanted)
      : null;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (!contract) return new NextResponse("Contrato não encontrado.", { status: 404, headers });
  // Com BOM: o Bloco de Notas e o Word abrem os acentos certos.
  return new NextResponse(`\uFEFF${contractCopyText(contract, academy.name)}`, {
    headers: {
      ...headers,
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${contractCopyFileName(academy.slug, contract.version)}"`,
    },
  });
}
