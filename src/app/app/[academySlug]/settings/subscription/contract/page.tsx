import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ContractScreen } from "@/components/contract/contract-screen";
import { academySubscriptionPath } from "@/lib/billing/domain";
import { requireAcademy } from "@/lib/data/academies";
import { academyContract, contractStatus } from "@/lib/data/contract";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Contrato da BeltFlow" };

/** O contrato em vigor (Sprint 21b), para o dono reler e aceitar a versão nova. Onde não se aplica, não existe. */
export default async function SubscriptionContractPage({
  params,
}: PageProps<"/app/[academySlug]/settings/subscription/contract">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  if (!can.seeAcademySubscription(membership.role)) notFound();
  const [contract, status] = await Promise.all([
    academyContract(academy.id),
    contractStatus(academy.id),
  ]);
  if (!contract) notFound();
  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={academySubscriptionPath(academy.slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Assinatura
      </Link>
      <ContractScreen
        academy={academy}
        user={user}
        contract={contract}
        changes={status.changes}
        first={false}
      />
    </div>
  );
}
