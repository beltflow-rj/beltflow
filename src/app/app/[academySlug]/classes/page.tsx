import { CalendarDays, ChevronRight, Clock, User, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Beltinho } from "@/components/app/beltinho";
import { LinkPending } from "@/components/app/link-pending";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import {
  formatClassCount,
  formatEnrollmentCount,
  instructorName,
} from "@/components/classes/class-view";
import { NoClassLink } from "@/components/days/no-class-link";
import { ScheduleSummary } from "@/components/classes/time-range";
import { formatClassAudience } from "@/lib/classes/format";
import { classesPath, classPath, newClassPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { listClasses } from "@/lib/data/classes";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Turmas" };

export default async function ClassesPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/classes">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Todos os papéis consultam as turmas; só dono e administrador cadastram (save_class confere).
  const canManage = can.manageClasses(membership.role);
  const archivedParam = Array.isArray(sp.archived) ? sp.archived[0] : sp.archived;
  const archived = archivedParam === "1";

  const classes = await listClasses(academy.id, { archived });
  const base = classesPath(academy.slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title={archived ? "Turmas arquivadas" : "Turmas"}
        description={formatClassCount(classes.length)}
        action={
          canManage ? <ActionLink href={newClassPath(academy.slug)}>Nova turma</ActionLink> : null
        }
      />

      {archived || classes.length === 0 ? null : (
        <NoClassLink
          slug={academy.slug}
          canManage={can.manageNoClassDays(membership.role)}
          className="-mt-3"
        />
      )}

      {classes.length === 0 ? (
        <div className="bg-card shadow-card ring-foreground/[0.06] grid justify-items-center gap-1 rounded-(--radius-card) p-8 text-center ring-1">
          <Beltinho pose="duvida" decorative small className="[--beltinho-size:7.5rem]" />
          <p className="mt-2 font-bold">
            {archived ? "Nenhuma turma arquivada." : "Nenhuma turma cadastrada ainda."}
          </p>
          <p className="text-muted-foreground max-w-[50ch] text-sm text-pretty">
            {archived
              ? "Quando uma turma for arquivada, ela aparece aqui."
              : canManage
                ? "Cadastre a primeira turma com a grade da semana. Os horários aparecem na Frequência."
                : "Quando o dono ou um administrador cadastrar turmas, elas aparecem aqui."}
          </p>
        </div>
      ) : (
        // min-w-0: um nome comprido (truncate) não pode alargar a coluna da página no celular.
        <ul className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {classes.map((c) => {
            const instructor = instructorName(c.defaultInstructor);
            return (
              <li key={c.id} className="min-w-0">
                <Link
                  href={classPath(academy.slug, c.id)}
                  className="group bg-card shadow-card ring-foreground/[0.06] focus-visible:ring-ring/50 ease-brand hover:shadow-raised grid h-full min-w-0 content-start gap-4 rounded-(--radius-card) p-5 ring-1 transition-[box-shadow,transform] duration-150 outline-none focus-visible:ring-3 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 sm:p-6"
                >
                  <span className="flex min-w-0 items-start gap-3">
                    <StatIcon tone="navy">
                      <CalendarDays />
                    </StatIcon>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate text-lg leading-7 font-bold tracking-[-0.01em]">
                        {c.name}
                      </span>
                      <span className="text-muted-foreground text-sm">
                        {formatClassAudience(c.audience, c.minAge, c.maxAge)}
                      </span>
                    </span>
                    <ChevronRight
                      className="text-muted-foreground ease-brand mt-1 size-5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </span>
                  <span className="flex items-start gap-2 text-sm">
                    <Clock className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 tabular-nums">
                      <ScheduleSummary schedules={c.schedules} />
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="bg-brand-soft text-brand inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums">
                      <Users className="size-3.5 shrink-0" aria-hidden />
                      {formatEnrollmentCount(c.enrolledCount, c.capacity)}
                    </span>
                    <span className="text-muted-foreground inline-flex min-w-0 items-center gap-1.5 text-sm">
                      <User className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 break-words">
                        {instructor ? `Professor: ${instructor}` : "Sem professor padrão"}
                      </span>
                    </span>
                  </span>
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-sm">
        <Link
          className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
          href={archived ? base : `${base}?archived=1`}
        >
          {archived ? "Voltar para a lista principal" : "Ver turmas arquivadas"}
        </Link>
      </p>
    </div>
  );
}
