import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { BillingSettingsForm } from "@/components/billing/billing-settings-form";
import { savePlatformSettingsAction } from "@/features/billing/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { PLATFORM_BILLING_SETTINGS_PATH } from "@/lib/billing/domain";
import { getPlatformSettings } from "@/lib/data/platform-billing";

export const metadata: Metadata = { title: "Cobrança da BeltFlow" };

/**
 * Plataforma, Cobrança (Sprint 09a): o texto de "Como pagar" que o dono vê, o contato de suporte e
 * os dias padrão de teste e carência. Só `platform_admins`. Sem integração de pagamento: a academia
 * paga pelo que estiver escrito aqui e a equipe registra o pagamento à mão.
 */
export default async function PlatformBillingSettingsPage() {
  await requireUser(PLATFORM_BILLING_SETTINGS_PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const settings = await getPlatformSettings();

  return (
    <AuthedShell nextPath={PLATFORM_BILLING_SETTINGS_PATH}>
      <div className="grid gap-6 lg:gap-8">
        <PageHeader
          title="Cobrança"
          description="Como as academias pagam a BeltFlow. Não há pagamento online: a academia segue estas instruções e a equipe registra o pagamento na assinatura dela."
        />
        <SectionCard
          roomy
          className="max-w-3xl"
          icon={<ReceiptText />}
          title="Instruções e padrões"
          description="Nada de dado de aluno nem de senha. Chave Pix só a da conta da BeltFlow."
        >
          <BillingSettingsForm
            action={savePlatformSettingsAction}
            defaults={{
              paymentInstructions: settings.paymentInstructions ?? "",
              supportContact: settings.supportContact ?? "",
              defaultTrialDays: settings.defaultTrialDays,
              defaultGraceDays: settings.defaultGraceDays,
            }}
          />
        </SectionCard>
      </div>
    </AuthedShell>
  );
}
