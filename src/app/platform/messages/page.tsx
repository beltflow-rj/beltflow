import { ArrowLeft, Inbox, Mail, SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { Field } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { formatSupportDate, SUPPORT_STATUS_TONES } from "@/components/support/labels";
import { FiltersDisclosure } from "@/components/support/filters-disclosure";
import { SupportStatusForms } from "@/components/support/status-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { setSupportMessageStatusAction } from "@/features/support/actions";
import {
  filterSupportMessages,
  SUPPORT_KIND_LABELS,
  SUPPORT_KINDS,
  SUPPORT_STATUS_LABELS,
  SUPPORT_STATUSES,
  type SupportFilters,
  type SupportKind,
  type SupportStatus,
} from "@/features/support/schemas";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { SUBSCRIPTION_STATUS_LABELS, type SubscriptionStatus } from "@/lib/billing/domain";
import { platformAcademiesOverview } from "@/lib/data/platform-billing";
import { type PlatformSupportMessage, platformSupportMessages } from "@/lib/data/support";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Mensagens" };

const PATH = "/platform/messages";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function first(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  return (v ?? "").slice(0, 200);
}

/** As pílulas e o título no plural. */
const STATUS_PLURAL: Record<SupportStatus, string> = {
  new: "Novas",
  seen: "Vistas",
  resolved: "Resolvidas",
};

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** A URL da lista com os filtros (os vazios ficam de fora). */
function listHref(filters: SupportFilters): string {
  const usp = new URLSearchParams();
  const keys: [keyof SupportFilters, string][] = [
    ["status", "situacao"],
    ["academy", "academia"],
    ["author", "autor"],
    ["kind", "tipo"],
    ["page", "pagina"],
    ["from", "de"],
    ["to", "ate"],
  ];
  for (const [key, param] of keys) {
    const v = filters[key];
    if (v) usp.set(param, v);
  }
  const s = usp.toString();
  return s ? `${PATH}?${s}` : PATH;
}

/** O tom da pílula da situação da academia (UX-B7): suspensa e encerrada chamam a atenção. */
const ACADEMY_STATUS_TONES: Record<SubscriptionStatus, StatusTone> = {
  pilot: "info",
  trial: "info",
  active: "active",
  past_due: "paused",
  suspended: "danger",
  cancelled: "danger",
};

/** "mailto:" com o assunto, para responder fora do app (UX-M7). */
function replyHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(
    "Sua mensagem para a BeltFlow",
  )}`;
}

function MessageItem({
  m,
  academyStatus,
}: {
  m: PlatformSupportMessage;
  academyStatus: SubscriptionStatus | null;
}) {
  const when = formatSupportDate(m.createdAt);
  return (
    <li
      data-support-message
      data-status={m.status}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="bg-brand-soft text-brand rounded-full px-2.5 py-1 text-xs font-bold">
          {SUPPORT_KIND_LABELS[m.kind]}
        </span>
        <StatusPill tone={SUPPORT_STATUS_TONES[m.status]}>
          {SUPPORT_STATUS_LABELS[m.status]}
        </StatusPill>
        <span className="text-muted-foreground ml-auto text-xs">{when}</span>
      </div>
      <dl className="grid gap-1 text-sm sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-4">
        <dt className="text-muted-foreground">Academia</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-2 font-semibold break-words">
          {m.academyName}
          {academyStatus ? (
            <StatusPill tone={ACADEMY_STATUS_TONES[academyStatus]}>
              {SUBSCRIPTION_STATUS_LABELS[academyStatus]}
            </StatusPill>
          ) : null}
        </dd>
        <dt className="text-muted-foreground">Quem mandou</dt>
        <dd className="min-w-0 font-semibold break-words">{m.authorName}</dd>
        <dt className="text-muted-foreground">E-mail</dt>
        <dd className="min-w-0 break-all" data-author-email>
          {m.authorEmail ?? <span className="text-muted-foreground">Não disponível</span>}
        </dd>
        <dt className="text-muted-foreground">Página</dt>
        <dd className="min-w-0 font-mono text-xs break-all">{m.pagePath}</dd>
      </dl>
      <p className="bg-muted/60 rounded-2xl px-4 py-3 text-sm break-words whitespace-pre-line">
        {m.body}
      </p>
      {m.statusChangedAt && m.status !== "new" ? (
        <p className="text-muted-foreground text-xs">
          {SUPPORT_STATUS_LABELS[m.status]} em {formatSupportDate(m.statusChangedAt)}.
        </p>
      ) : null}
      <SupportStatusForms
        action={setSupportMessageStatusAction.bind(null, m.id)}
        current={m.status}
        context={`de ${m.authorName}, ${when}`}
        reply={
          m.authorEmail ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
              <a
                href={replyHref(m.authorEmail)}
                aria-label={`Responder por e-mail a ${m.authorName}`}
              >
                <Mail aria-hidden />
                Responder por e-mail
              </a>
            </Button>
          ) : null
        }
      />
    </li>
  );
}

/**
 * Plataforma → Mensagens (Sprint 10a, plano seção 6): o que as academias mandaram pelo "Fale com a
 * BeltFlow". Filtro por situação (pílulas, o banco filtra) e, num formulário GET comum, por
 * academia, autor, tipo, página de origem e data. Cada mensagem muda para "Vista" ou "Resolvida".
 * Só a equipe BeltFlow; o banco confere de novo (platform_admins).
 *
 * Rodada de correções (UX-M7, UX-B7): o e-mail de acesso de quem mandou, com "Responder por e-mail";
 * a pílula "Todas"; a situação da academia ao lado do nome; no celular, os filtros recolhidos.
 */
export default async function PlatformMessagesPage({ searchParams }: Props) {
  await requireUser(PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const sp = await searchParams;
  const rawStatus = first(sp.situacao);
  const rawKind = first(sp.tipo);
  const status = (SUPPORT_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as SupportStatus)
    : "";
  const kind = (SUPPORT_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as SupportKind)
    : "";
  const filters: SupportFilters = {
    status,
    kind,
    academy: first(sp.academia),
    author: first(sp.autor).slice(0, 80),
    page: first(sp.pagina),
    from: isDay(first(sp.de)) ? first(sp.de) : "",
    to: isDay(first(sp.ate)) ? first(sp.ate) : "",
  };

  // Todas as mensagens (para as contagens das pílulas e a lista de academias); o resto filtra aqui.
  // A situação de cada academia (UX-B7) falha sozinha: sem ela, a lista sai sem a pílula.
  const [all, overview] = await Promise.all([
    loadSection(platformSupportMessages(null)),
    loadSection(platformAcademiesOverview()),
  ]);
  const academyStatus = new Map<string, SubscriptionStatus>(
    overview.ok ? overview.value.map((a) => [a.academyId, a.effectiveStatus]) : [],
  );
  const messages = all.ok ? all.value : [];
  const shown = filterSupportMessages(messages, filters);
  const counts = Object.fromEntries(
    SUPPORT_STATUSES.map((s) => [s, messages.filter((m) => m.status === s).length]),
  ) as Record<SupportStatus, number>;
  const academies = [...new Map(messages.map((m) => [m.academySlug, m.academyName])).entries()]
    .map(([slug, name]) => ({ slug, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const filtered = Object.entries(filters).some(([k, v]) => k !== "status" && Boolean(v));

  return (
    <AuthedShell nextPath={PATH}>
      <div className="grid gap-6 lg:gap-8">
        <Link
          href="/platform"
          className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Plataforma
        </Link>

        <PageHeader
          title="Mensagens"
          description="O que as academias mandaram pelo Fale com a BeltFlow. Datas no horário de Brasília."
        />

        <nav aria-label="Mensagens por situação" className="min-w-0">
          <ul className="flex flex-wrap gap-2">
            <li>
              <Link
                href={listHref({ ...filters, status: "" })}
                aria-current={status === "" ? "true" : undefined}
                className={cn(
                  "focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 outline-none focus-visible:ring-3",
                  status === ""
                    ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                    : "bg-card ring-border hover:bg-muted",
                )}
              >
                Todas
                <span className="tabular-nums">{messages.length}</span>
              </Link>
            </li>
            {SUPPORT_STATUSES.map((s) => {
              const active = status === s;
              return (
                <li key={s}>
                  <Link
                    href={listHref({ ...filters, status: s })}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 outline-none focus-visible:ring-3",
                      active
                        ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                        : "bg-card ring-border hover:bg-muted",
                    )}
                  >
                    {STATUS_PLURAL[s]}
                    <span className="tabular-nums">{counts[s]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <FiltersDisclosure defaultOpen={filtered}>
          <form
            method="get"
            action={PATH}
            role="search"
            aria-label="Filtrar mensagens"
            className="bg-card shadow-card ring-foreground/[0.06] grid gap-3 rounded-2xl p-4 ring-1 sm:grid-cols-2 sm:p-5 xl:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,0.8fr)_minmax(0,0.8fr)]"
          >
            {status ? <input type="hidden" name="situacao" value={status} /> : null}
            <SelectField
              name="academia"
              id="filtro-academia"
              label="Academia"
              defaultValue={filters.academy}
              className="min-w-0"
            >
              <option value="">Todas</option>
              {academies.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="tipo"
              id="filtro-tipo"
              label="Tipo"
              defaultValue={kind}
              className="min-w-0"
            >
              <option value="">Todos</option>
              {SUPPORT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {SUPPORT_KIND_LABELS[k]}
                </option>
              ))}
            </SelectField>
            <Field
              name="autor"
              id="filtro-autor"
              label="Quem mandou"
              defaultValue={filters.author}
              autoComplete="off"
              className="min-w-0"
            />
            <Field
              name="de"
              id="filtro-de"
              label="De"
              type="date"
              defaultValue={filters.from}
              className="min-w-0"
            />
            <Field
              name="ate"
              id="filtro-ate"
              label="Até"
              type="date"
              defaultValue={filters.to}
              className="min-w-0"
            />
            <Field
              name="pagina"
              id="filtro-pagina"
              label="Página de origem"
              hint="O começo do caminho, como /app/academia-demo/students."
              defaultValue={filters.page}
              autoComplete="off"
              className="min-w-0 sm:col-span-2 xl:col-span-3"
            />
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
              <Button type="submit" className="h-11 rounded-full px-5">
                <SlidersHorizontal aria-hidden />
                Filtrar
              </Button>
              {filtered ? (
                <Button asChild variant="ghost" className="h-11 rounded-full px-4">
                  <Link href={listHref({ status })}>Limpar filtros</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </FiltersDisclosure>

        <section aria-labelledby="lista-mensagens" className="grid gap-3">
          <h2
            id="lista-mensagens"
            className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
          >
            {status ? `Mensagens ${STATUS_PLURAL[status].toLowerCase()}` : "Todas as mensagens"}
            <span className="text-muted-foreground text-sm font-semibold tabular-nums">
              {shown.length}
            </span>
          </h2>
          {!all.ok ? (
            <Card className="px-6 py-8 text-center">
              <p className="text-muted-foreground text-sm">
                Não foi possível carregar as mensagens agora. Atualize a página.
              </p>
            </Card>
          ) : shown.length === 0 ? (
            <Card className="grid justify-items-center gap-3 px-6 py-8 text-center">
              <Inbox className="text-muted-foreground size-8" aria-hidden />
              <p className="text-muted-foreground text-sm">
                {filtered || status
                  ? "Nenhuma mensagem com esses filtros."
                  : "Nenhuma mensagem ainda. Quando uma academia escrever, ela aparece aqui."}
              </p>
            </Card>
          ) : (
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {shown.map((m) => (
                <MessageItem
                  key={m.id}
                  m={m}
                  academyStatus={academyStatus.get(m.academyId) ?? null}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </AuthedShell>
  );
}
