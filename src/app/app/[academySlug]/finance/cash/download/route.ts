import { type NextRequest, NextResponse } from "next/server";

import { requireAcademy } from "@/lib/data/academies";
import { getCash } from "@/lib/data/cash";
import { getFinanceSettings } from "@/lib/data/finance";
import { buildCashCsv, cashFileName } from "@/lib/export/cash";
import { parseCashPeriod } from "@/lib/finance/cash";
import { cashHref, cashPath } from "@/lib/finance/paths";
import { fromThisSite } from "@/lib/http/same-origin";
import { can } from "@/lib/permissions/roles";

/**
 * "Baixar em planilha", no Caixa (Sprint 19a): os mesmos pagamentos da tela, para quem vê o Financeiro. Só POST, só do
 * próprio site (fromThisSite) e com a academia do slug (requireAcademy), nunca do corpo. O arquivo é montado na memória e
 * entregue com `no-store`. Só lê: funciona na academia suspensa.
 */
type Params = { params: Promise<{ academySlug: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

function toPage(request: NextRequest, path: string) {
  return NextResponse.redirect(new URL(path, request.nextUrl.origin), {
    status: 303,
    headers: NO_STORE,
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!fromThisSite(request) || !can.seeFinance(membership.role))
    return new NextResponse(null, { status: 403, headers: NO_STORE });

  const { today, timezone } = await getFinanceSettings(academy.id);
  const form = await request.formData().catch(() => null);
  // Vai de volta no endereço quando não vale: o que não cabe numa data é cortado.
  const text = (name: string) => String(form?.get(name) ?? "").slice(0, 10);
  const [from, to] = [text("from"), text("to")];
  const period = parseCashPeriod({ period: "custom", from, to }, today);
  // Datas que não valem: a tela diz por quê, com elas nos campos.
  if (period.problem) return toPage(request, cashHref(academy.slug, { key: "custom", from, to }));

  return new NextResponse(buildCashCsv(await getCash(academy.id, period, timezone)), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${cashFileName(period)}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Um GET (o login que volta para cá, um link copiado) só leva ao Caixa. */
export async function GET(request: NextRequest, { params }: Params) {
  const { academySlug } = await params;
  const { academy } = await requireAcademy(academySlug);
  return toPage(request, cashPath(academy.slug));
}
