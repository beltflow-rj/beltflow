import { Settings2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AlertCard } from "@/components/actions/alert-card";
import { alertCardItem } from "@/components/actions/card-item";
import { ActionsEmptyState } from "@/components/actions/empty-state";
import { FilterNav } from "@/components/actions/filter-nav";
import { LinkPending } from "@/components/app/link-pending";
import {
  ALERT_GROUP_LABELS,
  alertScopeText,
  countAlerts,
  GROUP_LIMIT,
  groupAlerts,
} from "@/components/actions/view";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import {
  actionsPath,
  actionsSettingsPath,
  type AlertKind,
  isAlertKind,
} from "@/lib/actions/domain";
import { requireAcademy } from "@/lib/data/academies";
import {
  getMessageTemplates,
  hasInstructorProfile,
  listAlerts,
  refreshAlerts,
  refreshGraduationAlerts,
} from "@/lib/data/actions";
import { getAcademySettings } from "@/lib/data/students";
import { alertKindsForMembership, can, canApproveGraduation } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ações" };

/** Com o filtro de um tipo, até quantos avisos a página mostra. */
const KIND_LIMIT = 200;

/** Filtro da URL: `?kind=<tipo>` ou `?show=snoozed`; sem nada, os abertos que o papel vê. */
type Filter = { kind?: AlertKind; snoozed: boolean };

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Pílula de filtro com o contador (o mesmo desenho dos Interessados). */
function FilterPill({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  count: number;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full pr-2 pl-4 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3",
        active
          ? "bg-brand text-primary-foreground shadow-[0_6px_16px_-8px_rgb(27_58_107/0.6)]"
          : "bg-card ring-border hover:bg-muted text-foreground ring-1",
      )}
    >
      {children}
      <span
        className={cn(
          "grid min-w-7 place-items-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums",
          active ? "bg-white/20" : "bg-muted",
        )}
      >
        {count}
      </span>
      <LinkPending />
    </Link>
  );
}

/**
 * Ações (Sprint 08a, plano 3.5): a lista do que fazer, agrupada por tipo, o fato mais antigo
 * primeiro (vencimento, última presença, pedido, graduação). Ao abrir, o app atualiza os avisos da
 * academia (o banco decide o intervalo, D-S8-1). Cada papel recebe só os avisos que vê
 * (list_alerts, tabela 6), e uma linha sob o título diz o que ele vê; "Todos" é essa lista
 * inteira, e as pílulas filtram por tipo. Os silenciados ficam numa pílula à parte. O professor sem
 * a ficha ligada ao acesso não recebe ausência nenhuma: a tela diz isso, e nunca "tudo em dia".
 */
export default async function ActionsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/actions">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeActions(role)) notFound();

  const kindParam = one(sp.kind);
  const filter: Filter = {
    kind: isAlertKind(kindParam) ? kindParam : undefined,
    snoozed: one(sp.show) === "snoozed",
  };

  // Atualiza antes de ler (engole a recusa por intervalo; a rodada é a mesma do layout, uma por
  // requisição). Só aqui roda a elegibilidade da graduação (cara; o banco decide quem e quando).
  // Depois, uma leitura só, com os silenciados, para os contadores das pílulas.
  await Promise.all([refreshAlerts(academy.id), refreshGraduationAlerts(academy.id)]);
  const [settings, all, templates, linked] = await Promise.all([
    getAcademySettings(academy.id),
    listAlerts(academy.id, { includeSnoozed: true }),
    getMessageTemplates(academy.id),
    role === "instructor" ? hasInstructorProfile(academy.id, membership.id) : true,
  ]);
  const timeZone = settings.timezone;
  const today = todayIn(timeZone);

  const open = all.filter((a) => a.status === "open");
  const snoozed = all.filter((a) => a.status === "snoozed");
  const visibleKinds = alertKindsForMembership(role, membership.permissions);
  const countBy = (kind: AlertKind) => open.filter((a) => a.kind === kind).length;
  // Pílulas: os tipos que o papel vê e que estão ligados ou têm aviso aberto.
  const pillKinds = visibleKinds.filter((k) => countBy(k) > 0 || filter.kind === k);

  const shown = filter.snoozed
    ? snoozed
    : filter.kind
      ? open.filter((a) => a.kind === filter.kind)
      : open;
  // Num tipo só, a lista vai mais longe (o "e mais N" leva até aqui).
  const groups = groupAlerts(shown, filter.kind ? KIND_LIMIT : GROUP_LIMIT);

  const base = actionsPath(academy.slug);
  const card = (alert: (typeof all)[number]) =>
    alertCardItem({
      slug: academy.slug,
      alert,
      templates,
      academyName: academy.name,
      today,
      timeZone,
    });

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Ações"
        description={
          <>
            {open.length > 0
              ? `${countAlerts(open.length)} pedindo ação. Os mais antigos primeiro.`
              : linked
                ? "Nada pedindo ação agora."
                : null}
            <span className="mt-1 block text-sm">
              {alertScopeText(role, canApproveGraduation(role, membership.permissions), linked)}
            </span>
          </>
        }
        action={
          can.editSettings(role) ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={actionsSettingsPath(academy.slug)}>
                <Settings2 aria-hidden />
                Prazos e mensagens
              </Link>
            </Button>
          ) : null
        }
      />

      <FilterNav label="Filtrar avisos">
        <FilterPill href={base} active={!filter.kind && !filter.snoozed} count={open.length}>
          Todos
        </FilterPill>
        {pillKinds.map((kind) => (
          <FilterPill
            key={kind}
            href={`${base}?kind=${kind}`}
            active={filter.kind === kind && !filter.snoozed}
            count={countBy(kind)}
          >
            {ALERT_GROUP_LABELS[kind]}
          </FilterPill>
        ))}
        {snoozed.length > 0 || filter.snoozed ? (
          <FilterPill href={`${base}?show=snoozed`} active={filter.snoozed} count={snoozed.length}>
            Lembrar depois
          </FilterPill>
        ) : null}
      </FilterNav>

      {groups.length === 0 ? (
        filter.kind || filter.snoozed ? (
          <ActionsEmptyState
            title={
              filter.snoozed
                ? "Nenhum aviso para lembrar depois."
                : `Nada em “${ALERT_GROUP_LABELS[filter.kind!]}”.`
            }
            description="Veja os outros avisos ou volte mais tarde."
            action={
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link href={base}>Ver todos os avisos</Link>
              </Button>
            }
          />
        ) : linked ? (
          <ActionsEmptyState description="O app olha a frequência, as mensalidades, os interessados, as graduações e os certificados. Quando algo pedir ação, aparece aqui." />
        ) : (
          <ActionsEmptyState
            title="Falta ligar o seu cadastro de professor"
            description="Depois de ligado, as ausências dos alunos das suas turmas aparecem aqui."
          />
        )
      ) : (
        groups.map((group) => {
          const id = `grupo-${group.kind}`;
          const total = shown.filter((a) => a.kind === group.kind).length;
          // Prontos para avaliação: a Graduação conta à parte quem está na passagem para o adulto.
          const adult =
            group.kind === "graduation_ready"
              ? shown.filter((a) => a.kind === group.kind && a.details.adultTransition).length
              : 0;
          return (
            <section key={group.kind} aria-labelledby={id} className="grid gap-3">
              <h2
                id={id}
                className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
              >
                {ALERT_GROUP_LABELS[group.kind]}
                <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                  {total}
                </span>
              </h2>
              {adult > 0 ? (
                <p className="text-muted-foreground -mt-1 text-sm text-pretty">
                  {adult === 1
                    ? "Inclui 1 aluno na passagem para o adulto: na Graduação, ele aparece em “na passagem para o adulto”, não entre os prontos."
                    : `Inclui ${adult} alunos na passagem para o adulto: na Graduação, eles aparecem em “na passagem para o adulto”, não entre os prontos.`}
                </p>
              ) : null}
              <ul className="grid items-start gap-3 lg:grid-cols-2">
                {group.items.map((alert) => (
                  <AlertCard key={alert.id} item={card(alert)} />
                ))}
              </ul>
              {group.hidden > 0 ? (
                <p className="text-muted-foreground text-sm">
                  E mais {countAlerts(group.hidden)}.{" "}
                  {filter.kind ? null : (
                    <Link
                      href={`${base}?kind=${group.kind}`}
                      className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                    >
                      Ver só este grupo
                    </Link>
                  )}
                </p>
              ) : null}
            </section>
          );
        })
      )}
    </div>
  );
}
