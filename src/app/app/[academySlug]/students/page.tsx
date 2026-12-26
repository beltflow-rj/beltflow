import {
  Archive,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Images,
  MailPlus,
  Search,
  TriangleAlert,
} from "lucide-react";
import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { WritableOnly } from "@/components/app/academy-read-only";
import { StudentsEmptyText } from "@/components/import/students-empty-text";
import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import {
  parsePortalFilter,
  PORTAL_FILTER_LABELS,
  PORTAL_FILTERS,
  type PortalFilter,
} from "@/components/portal-access/view";
import { BeltChip } from "@/components/students/belt-chip";
import { StudentsEmptyState } from "@/components/students/empty-state";
import { StudentStatusBadge } from "@/components/students/status-badge";
import { missingText, toCompleteText } from "@/components/students/to-complete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAcademy } from "@/lib/data/academies";
import { getStudentBelts } from "@/lib/data/graduation";
import { getAcademySettings, listStudents, toCompleteOn } from "@/lib/data/students";
import { displayBelt } from "@/lib/graduation/display-belt";
import { guardiansText } from "@/lib/finance/batch-payments";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  adultBornUntil,
  ageOn,
  formatRegistration,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUSES,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";
import { portalInvitesPath } from "@/lib/students/portal-people";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Alunos" };

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/**
 * Colunas da lista (design v2). Celular: avatar, nome e seta na primeira linha; faixa e status na
 * segunda. A partir de 768 px: avatar, nome, idade, faixa, status e seta, como tabela leve.
 */
const ROW_GRID =
  "grid grid-cols-[2.75rem_minmax(0,1fr)_1.25rem] items-center gap-x-3 gap-y-2 md:grid-cols-[2.75rem_minmax(0,1fr)_4.5rem_minmax(0,13rem)_8rem_1.25rem] xl:grid-cols-[2.75rem_minmax(0,1fr)_5rem_minmax(0,16rem)_8.5rem_1.25rem] md:gap-x-4";

/** Teto do ?page= da URL: números absurdos viram uma página alta e caem no redirecionamento. */
const MAX_PAGE = 100_000;

/** Pílula de filtro (status e acesso ao portal): azul-marinho quando escolhida. */
function FilterPill({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3",
        active
          ? "bg-brand text-primary-foreground shadow-[0_6px_16px_-8px_rgb(27_58_107/0.6)]"
          : "bg-card ring-border hover:bg-muted text-foreground ring-1",
      )}
    >
      {children}
      <LinkPending />
    </Link>
  );
}

export default async function StudentsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/students">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const settings = await getAcademySettings(academy.id);

  const q = one(sp.q)?.slice(0, 80) ?? "";
  const archived = one(sp.archived) === "1";
  // "Para completar" (Sprint 18): só dono e administrador; para os outros, o endereço escrito à mão mostra todos.
  const toComplete = can.seeToComplete(membership.role) && !archived && one(sp.missing) === "1";
  const seePlan = can.manageFinance(membership.role);
  const statusParam = one(sp.status);
  const status =
    !toComplete && STUDENT_STATUSES.includes(statusParam as StudentStatus)
      ? (statusParam as StudentStatus)
      : undefined;
  // Filtro "Acesso ao portal" (Sprint 07a): só para quem vê a situação (dono, admin, professor).
  const seePortal = can.seePortalAccess(membership.role);
  const portal = seePortal ? parsePortalFilter(sp.portal) : undefined;
  const page = Math.min(MAX_PAGE, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));

  const base = `/app/${academy.slug}/students`;
  const href = (next: Record<string, string | undefined>) => {
    const usp = new URLSearchParams();
    const merged = {
      q: q || undefined,
      status,
      missing: toComplete ? "1" : undefined,
      portal,
      archived: archived ? "1" : undefined,
      ...next,
    };
    for (const [k, v] of Object.entries(merged)) if (v) usp.set(k, v);
    const s = usp.toString();
    return s ? `${base}?${s}` : base;
  };

  // A faixa atual (student_belts, todos os papéis) falha sozinha: sem ela, a lista mostra a
  // faixa declarada, com o rótulo "declarada" e um aviso.
  const today = todayIn(settings.timezone);
  const [result, belts] = await Promise.all([
    listStudents(academy.id, {
      q,
      status,
      page,
      archived,
      toComplete: toComplete ? toCompleteOn(today, { plan: seePlan }) : undefined,
      portal: portal
        ? { state: portal, now: new Date().toISOString(), adultBornUntil: adultBornUntil(today) }
        : undefined,
    }),
    loadSection(getStudentBelts(academy.id)),
  ]);
  // Página além da última (link antigo, alunos arquivados nesse meio-tempo ou URL digitada):
  // vai para a última página válida, com os mesmos filtros, em vez de uma lista vazia ou de erro.
  if (page > result.pages) {
    redirect(href({ page: result.pages > 1 ? String(result.pages) : undefined }));
  }

  const portalFilters: { label: string; value?: PortalFilter }[] = [
    { label: "Todos" },
    ...PORTAL_FILTERS.map((p) => ({ label: PORTAL_FILTER_LABELS[p], value: p })),
  ];

  const filters: { label: string; value?: StudentStatus }[] = [
    { label: "Todos" },
    ...STUDENT_STATUSES.map((s) => ({ label: STUDENT_STATUS_LABELS[s], value: s })),
  ];

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title={archived ? "Alunos arquivados" : "Alunos"}
        description={
          <>
            {result.total === 1 ? "1 aluno" : `${result.total} alunos`}
            {toComplete ? ` para completar: ${toCompleteText(seePlan)}` : ""}
            {status ? ` com status ${STUDENT_STATUS_LABELS[status].toLowerCase()}` : ""}
            {portal ? `, acesso ao portal: ${PORTAL_FILTER_LABELS[portal].toLowerCase()}` : ""}
            {q ? ` para "${q}"` : ""}
          </>
        }
        action={
          <>
            {/* Importar planilha (Sprint 10a): dono e admin; some na academia suspensa (09a). */}
            {can.importStudents(membership.role) ? (
              <WritableOnly>
                <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                  <Link href={`${base}/import`}>
                    <FileUp aria-hidden />
                    Importar planilha
                  </Link>
                </Button>
              </WritableOnly>
            ) : null}
            {/* Enviar fotos (Sprint 11a): quem troca a foto na ficha. */}
            {can.editStudents(membership.role) ? (
              <WritableOnly>
                <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                  <Link href={`${base}/photos`}>
                    <Images aria-hidden />
                    Enviar fotos
                  </Link>
                </Button>
              </WritableOnly>
            ) : null}
            {can.editStudents(membership.role) ? (
              <ActionLink href={`${base}/new`}>Novo aluno</ActionLink>
            ) : null}
          </>
        }
      />

      <div className="grid min-w-0 gap-4">
        <form role="search" action={base} className="flex min-w-0 gap-2 sm:max-w-xl">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          {toComplete ? <input type="hidden" name="missing" value="1" /> : null}
          {portal ? <input type="hidden" name="portal" value={portal} /> : null}
          {archived ? <input type="hidden" name="archived" value="1" /> : null}
          <label htmlFor="busca" className="sr-only">
            Buscar pelo aluno, pelo responsável, pelo telefone dele ou pela matrícula
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-[1.125rem] -translate-y-1/2"
              aria-hidden
            />
            <Input
              id="busca"
              name="q"
              defaultValue={q}
              placeholder="Aluno, responsável ou telefone"
              className="bg-card h-12 rounded-full pr-4 pl-11 text-base shadow-[0_1px_2px_rgb(14_23_38/0.04)] md:text-sm"
              autoComplete="off"
            />
          </div>
          <Button type="submit" variant="outline" className="bg-card h-12 rounded-full px-5">
            Buscar
          </Button>
        </form>

        {/* Os filtros rolam dentro da própria faixa no celular: a página não rola na horizontal. */}
        <nav
          aria-label="Filtrar por status"
          className="relative -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {filters.map((f) => (
            <Fragment key={f.label}>
              <FilterPill
                href={href({ status: f.value, missing: undefined, page: undefined })}
                active={!toComplete && f.value === status}
              >
                {f.label}
              </FilterPill>
              {/* Logo depois de "Todos": no celular, a escolhida fica à vista. */}
              {f.value === undefined && can.seeToComplete(membership.role) && !archived ? (
                <FilterPill
                  href={href({ status: undefined, missing: "1", page: undefined })}
                  active={toComplete}
                >
                  Para completar
                </FilterPill>
              ) : null}
            </Fragment>
          ))}
        </nav>

        {seePortal ? (
          <nav
            aria-label="Filtrar por acesso ao portal"
            className="relative -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1"
          >
            <span className="text-muted-foreground shrink-0 pr-1 text-sm font-semibold">
              Acesso ao portal
            </span>
            {portalFilters.map((f) => (
              <FilterPill
                key={f.label}
                href={href({ portal: f.value, page: undefined })}
                active={f.value === portal}
              >
                {f.label}
              </FilterPill>
            ))}
          </nav>
        ) : null}
        {portal === "none" ? (
          <p className="text-muted-foreground text-sm">
            Criança não tem conta: quem entra é o responsável.
          </p>
        ) : null}
        {/* Convidar para o portal (Sprint 16): dono e admin; some na academia suspensa (09a). */}
        {can.managePortalAccess(membership.role) ? (
          <WritableOnly>
            <Link
              href={portalInvitesPath(academy.slug)}
              className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-2 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            >
              <MailPlus className="size-4" aria-hidden />
              Convidar para o portal
              <LinkPending />
            </Link>
          </WritableOnly>
        ) : null}
      </div>

      {!belts.ok && result.items.length > 0 ? (
        <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível carregar a faixa atual agora: a lista mostra a faixa declarada no
            cadastro. Recarregue a página para tentar de novo.
          </span>
        </p>
      ) : null}

      {result.items.length === 0 ? (
        <StudentsEmptyState
          title={
            toComplete && !q && !portal
              ? "Nenhum aluno para completar."
              : q || status || portal
                ? "Nenhum aluno encontrado com esses filtros."
                : archived
                  ? "Nenhum aluno arquivado."
                  : "Nenhum aluno cadastrado ainda."
          }
          description={
            toComplete && !q && !portal ? (
              seePlan ? (
                "Todos os alunos Ativos têm turma e plano, e todo menor tem responsável legal."
              ) : (
                "Todos os alunos Ativos têm turma, e todo menor tem responsável legal."
              )
            ) : q || status || portal ? (
              "Confira a busca ou mostre todos os alunos."
            ) : archived ? (
              "Quando um aluno for arquivado, ele aparece aqui."
            ) : can.editStudents(membership.role) ? (
              <StudentsEmptyText canImport={can.importStudents(membership.role)} />
            ) : (
              "Quando a equipe cadastrar alunos, eles aparecem aqui."
            )
          }
          action={
            q || status || portal || toComplete ? (
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link href={archived ? `${base}?archived=1` : base}>Mostrar todos</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        // Celular: um cartão por aluno. A partir de 768 px: uma tabela leve num cartão só, com o
        // cabeçalho das colunas (só visual: cada linha já diz o que é cada coisa).
        // min-w-0: um nome comprido (truncate) não pode alargar a coluna da página no celular.
        <div className="md:bg-card md:shadow-card md:ring-foreground/[0.06] min-w-0 md:overflow-hidden md:rounded-(--radius-card) md:ring-1">
          <div
            aria-hidden
            className={cn(
              ROW_GRID,
              "text-muted-foreground border-border/70 hidden border-b px-6 py-3 text-[0.8125rem] font-semibold md:grid",
            )}
          >
            <span className="col-span-2">Aluno</span>
            <span>Idade</span>
            <span>Faixa</span>
            <span>Status</span>
            <span />
          </div>
          <ul className="md:divide-border/70 grid gap-3 md:gap-0 md:divide-y">
            {result.items.map((s) => {
              const age = ageOn(s.birthDate, today);
              const ageLabel = age === 1 ? "1 ano" : `${age} anos`;
              const shown = displayBelt(
                belts.ok ? belts.value.get(s.id) : undefined,
                s.declaredBelt,
                s.declaredDegree,
              );
              return (
                <li
                  key={s.id}
                  className="bg-card shadow-card ring-foreground/[0.06] rounded-2xl ring-1 md:rounded-none md:bg-transparent md:shadow-none md:ring-0"
                >
                  <Link
                    href={`${base}/${s.id}`}
                    className={cn(
                      ROW_GRID,
                      "group/row hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-ring/50 rounded-2xl px-4 py-3.5 transition-colors duration-150 outline-none focus-visible:ring-3 md:rounded-none md:px-6",
                    )}
                  >
                    <InitialsAvatar
                      name={s.fullName}
                      className="row-span-2 size-11 self-center md:row-span-1"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[0.9375rem] font-bold">
                        {s.fullName}
                      </span>
                      <span className="text-muted-foreground block text-sm tabular-nums">
                        Matrícula {formatRegistration(s.registrationNumber)}
                        <span className="md:hidden">, {ageLabel}</span>
                      </span>
                      {/* Sem isto, a busca pela mãe mostraria a criança sem dizer por quê. */}
                      {s.foundByGuardians ? (
                        <span className="text-muted-foreground block text-sm wrap-anywhere">
                          {guardiansText(s.foundByGuardians)}
                        </span>
                      ) : null}
                      {s.missing ? (
                        <span className="text-action-ink block text-sm font-semibold">
                          {missingText(s.missing)}
                        </span>
                      ) : null}
                    </span>
                    <span className="hidden text-sm tabular-nums md:block">{ageLabel}</span>
                    {/* Celular: faixa e status juntos, na segunda linha. Computador: cada um na sua coluna. */}
                    <span className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 md:contents">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <BeltChip belt={shown.belt} degree={shown.degree} />
                        {shown.declared ? (
                          <span className="text-muted-foreground text-xs">declarada</span>
                        ) : null}
                      </span>
                      <StudentStatusBadge status={s.status} className="justify-self-start" />
                    </span>
                    <ChevronRight
                      className="text-muted-foreground col-start-3 row-start-1 size-5 self-center justify-self-end transition-transform duration-150 group-hover/row:translate-x-0.5 motion-reduce:transition-none md:col-start-auto md:row-start-auto"
                      aria-hidden
                    />
                    <LinkPending />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {result.pages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={href({ page: String(page - 1) })}>
                <ChevronLeft aria-hidden />
                Anterior
                <LinkPending />
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm tabular-nums">
            Página {page} de {result.pages}
          </span>
          {page < result.pages ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={href({ page: String(page + 1) })}>
                Próxima
                <ChevronRight aria-hidden />
                <LinkPending />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      <p className="text-sm">
        <Link
          className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          href={archived ? base : `${base}?archived=1`}
        >
          {archived ? (
            <ArrowLeft className="size-4" aria-hidden />
          ) : (
            <Archive className="size-4" aria-hidden />
          )}
          {archived ? "Voltar para a lista principal" : "Ver alunos arquivados"}
          <LinkPending />
        </Link>
      </p>
    </div>
  );
}
