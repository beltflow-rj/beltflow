import { CircleAlert, Clock3, ShieldOff, Users } from "lucide-react";

import {
  academySubscriptionPath,
  type BannerKind,
  bannerLink,
  bannerLinksToSubscription,
  bannerText,
  sortBanners,
} from "@/lib/billing/domain";
import type { BillingBanner } from "@/lib/data/subscription";
import { cn } from "@/lib/utils";

import { SupportOpenButton } from "@/components/support/support-sheet";

import { BannerLink } from "./banner-link";

// Na hora da aula, no celular de menos de 360 px, a faixa encolhe: a primeira linha e o link, com menos respiro. O botão
// da chamada cabe na primeira tela com folga, também onde as letras são um pouco mais largas e a saudação quebra.
const TIGHT_BOX =
  "max-[359px]:[main:has([data-class-time])_&]:gap-y-0 max-[359px]:[main:has([data-class-time])_&]:pb-1";

/**
 * A frase de apoio de cada aviso (a primeira linha vem de bannerText, em domain.ts). Na suspensa e
 * na encerrada, o contato da equipe BeltFlow vem junto quando estiver cadastrado (UX-A3).
 */
function bannerDetail(kind: BannerKind, contact: string | null): string {
  const talk = contact ? `Fale com a equipe BeltFlow: ${contact}.` : "Fale com a equipe BeltFlow.";
  switch (kind) {
    case "suspended":
      return `Dá para ver tudo, mas nada pode ser alterado. ${talk}`;
    case "cancelled":
      return `Dá para ver tudo, mas nada pode ser alterado. ${
        contact
          ? `Para exportar os dados, fale com a equipe BeltFlow: ${contact}.`
          : "Fale com a equipe BeltFlow para exportar os dados."
      }`;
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
 * papel vê (academy_billing_banner): "suspensa" e "encerrada" para toda a equipe, com o contato da
 * BeltFlow; teste acabando, fatura vencida e acima do limite só para o dono. Para o dono, toda
 * faixa leva à assinatura (a suspensa e a encerrada, direto a "Como pagar"), menos quando ele já
 * está nela. Sem aviso, não ocupa espaço.
 */
export function BillingBannerStrip({
  banners,
  slug,
  canSeeSubscription,
  onSubscriptionPage = false,
}: {
  banners: readonly BillingBanner[];
  slug: string;
  /** O dono: as faixas dele levam à assinatura. */
  canSeeSubscription: boolean;
  /** A página aberta já é a assinatura: o link levaria para ela mesma (UX-B5). */
  onSubscriptionPage?: boolean;
}) {
  if (banners.length === 0) return null;
  return (
    <aside
      aria-label="Avisos da assinatura"
      className="mb-6 grid gap-2 lg:mb-8 max-[359px]:[main:has([data-class-time])_&]:mb-4"
      data-billing-banner
    >
      {sortBanners(banners).map((banner) => {
        const { box, icon: Icon } = STYLE[banner.kind];
        const link =
          canSeeSubscription && !onSubscriptionPage && bannerLinksToSubscription(banner.kind)
            ? bannerLink(banner.kind)
            : null;
        return (
          <div
            key={banner.kind}
            data-banner-kind={banner.kind}
            className={cn(
              "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3",
              TIGHT_BOX,
              box,
            )}
          >
            <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
              <Icon className={cn("mt-0.5 size-5 shrink-0", ICON_TONE[banner.kind])} aria-hidden />
              <p className="grid min-w-0 gap-0.5 text-sm">
                <strong className="font-bold">{bannerText(banner.kind, banner.daysLeft)}</strong>
                {/* Na hora da aula, no celular de 320 px, só a primeira linha: o botão da chamada cabe na primeira tela. */}
                <span className="text-muted-foreground text-pretty max-[359px]:[main:has([data-class-time])_&]:sr-only">
                  {bannerDetail(banner.kind, banner.supportContact)}
                </span>
              </p>
            </div>
            {/* Suspensa e encerrada: o "Fale com a equipe BeltFlow" abre a folha (10a, UX-B5). */}
            {banner.kind === "suspended" || banner.kind === "cancelled" ? (
              <SupportOpenButton />
            ) : null}
            {link ? (
              <BannerLink
                path={academySubscriptionPath(slug)}
                hash={link.hash}
                label={link.label}
              />
            ) : null}
          </div>
        );
      })}
    </aside>
  );
}
