import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WritableOnly } from "@/components/app/academy-read-only";
import { PageHeader } from "@/components/app/page-header";
import { BatchPayments } from "@/components/finance/payments/batch-payments";
import {
  recordPaymentBatchAction,
  resumePaymentBatchAction,
} from "@/features/finance/batch-payments";
import { requireAcademy } from "@/lib/data/academies";
import { getFinanceSettings, listPendingInvoices } from "@/lib/data/finance";
import { financePath } from "@/lib/finance/paths";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Registrar vários pagamentos" };

export default async function BatchPaymentsPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  // Só quem registra (dono e financeiro). O layout já recusou, antes do streaming.
  if (!can.manageFinance(membership.role)) notFound();
  const [{ today }, invoices] = await Promise.all([
    getFinanceSettings(academy.id),
    listPendingInvoices(academy.id),
  ]);
  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link
        href={financePath(academy.slug)}
        className="text-muted-foreground hover:text-foreground -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Financeiro
      </Link>
      <PageHeader
        title="Registrar vários pagamentos"
        description={
          invoices.length > 0 ? (
            <WritableOnly>
              Marque quem pagou neste dia. O valor é o que falta de cada mensalidade; quem pagou
              outro valor, registre um por um.
            </WritableOnly>
          ) : null
        }
      />
      <BatchPayments
        slug={academy.slug}
        owner={{ userId: user.id, academyId: academy.id }}
        invoices={invoices}
        today={today}
        record={recordPaymentBatchAction.bind(null, academy.slug)}
        lookUp={resumePaymentBatchAction.bind(null, academy.slug)}
      />
    </div>
  );
}
