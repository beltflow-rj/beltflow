import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { ReceiveNav } from "@/components/finance/receive/receive-nav";
import { ReceivePanel } from "@/components/finance/receive/receive-panel";
import { addDaysIso, todayIn } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { seesReceive } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Receber" };

/** Receber (Sprint 19c). Nenhum valor vem com a página: só o que ele buscar. */
export default async function ReceivePage({ params }: PageProps<"/app/[academySlug]/receive">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só o professor que o dono liberou. O layout já recusou, antes do streaming.
  if (!seesReceive(membership.role, membership.permissions)) notFound();
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  return (
    <div className="grid max-w-2xl min-w-0 gap-5">
      <PageHeader title="Receber" description="Ache quem está pagando e registre o pagamento." />
      <ReceiveNav slug={academy.slug} current="receive" />
      <ReceivePanel
        slug={academy.slug}
        today={today}
        yesterday={addDaysIso(today, -1)}
        timezone={timezone}
      />
    </div>
  );
}
