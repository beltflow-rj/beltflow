import { ArrowRight, CircleAlert, Clock3, ShieldOff, Users } from "lucide-react";
import Link from "next/link";

import {
  academySubscriptionPath,
  type BannerKind,
  bannerLinksToSubscription,
  bannerText,
  sortBanners,
} from "@/lib/billing/domain";
import type { BillingBanner } from "@/lib/data/subscription";
import { cn } from "@/lib/utils";

/** A frase de apoio de cada aviso (a primeira linha vem de bannerText, em domain.ts). */
function bannerDetail(kind: BannerKind): string {
  switch (kind) {
    case "suspended":
      return "Dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow.";
    case "cancelled":
      return "Dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow para exportar os dados.";
    case "past_due":
      return "A academia continua funcionando normalmente. Veja como pagar na assinatura.";
    case "trial_ending":
      return "Depois do teste, a primeira fatura vence no dia seguinte. Veja o plano e como pagar.";
    case "over_limit":
      return "Ninguém é desativado. Veja o plano da academia e fale com a equipe BeltFlow para mudar.";
  }
}

const STYLE: Record<BannerKind, { box: string; icon: typeof ShieldOff }> = {
  suspended: { box: "border-destructive/30 bg-destructive/[0.06]", icon: ShieldOff },
  cancelled: { box: "border-destructive/30 bg-destructive/[0.06]", icon: ShieldOff },
  past_due: { box: "border-warning/40 bg-warning-soft", icon: CircleAlert },
  trial_ending: { box: "border-info/30 bg-info-soft", icon: Clock3 },
  over_limit: { box: "border-warning/40 bg-warning-soft", icon: Users },
};

const ICON_TONE: Record<BannerKind, string> = {
  suspended: "text-destructive",
  cancelled: "text-destructive",
  past_due: "text-warning",
  trial_ending: "text-info",
  over_limit: "text-warning",
};

/**
 * Faixa de aviso da assinatura no topo do app da academia (Sprint 09a). O banco decide o que cada
 * papel vê (academy_billing_banner): "suspensa" e "encerrada" para toda a equipe; teste acabando,
 * fatura vencida e acima do limite só para o dono, com o link para Configurações, Assinatura.
 * Sem aviso, não ocupa espaço.
 */
export function BillingBannerStrip({
  banners,
  slug,
  canSeeSubscription,
}: {
  banners: readonly BillingBanner[];
  slug: string;
  /** O dono: as faixas dele levam à assinatura. */
  canSeeSubscription: boolean;
}) {
  if (banners.length === 0) return null;
  return (
    <aside
      aria-label="Avisos da assinatura"
      className="mb-6 grid gap-2 lg:mb-8"
      data-billing-banner
    >
      {sortBanners(banners).map((banner) => {
        const { box, icon: Icon } = STYLE[banner.kind];
        const link = canSeeSubscription && bannerLinksToSubscription(banner.kind);
        return (
          <div
            key={banner.kind}
            data-banner-kind={banner.kind}
            className={cn(
              "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3",
              box,
            )}
          >
            <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
              <Icon className={cn("mt-0.5 size-5 shrink-0", ICON_TONE[banner.kind])} aria-hidden />
              <p className="grid min-w-0 gap-0.5 text-sm">
                <strong className="font-bold">{bannerText(banner.kind, banner.daysLeft)}</strong>
                <span className="text-muted-foreground text-pretty">
                  {bannerDetail(banner.kind)}
                </span>
              </p>
            </div>
            {link ? (
              <Link
                href={academySubscriptionPath(slug)}
                className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
              >
                Ver assinatura
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : null}
          </div>
        );
      })}
    </aside>
  );
}
