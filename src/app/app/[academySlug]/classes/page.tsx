import { CalendarDays, Plus, User, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  formatClassCount,
  formatEnrollmentCount,
  instructorName,
} from "@/components/classes/class-view";
import { ScheduleSummary } from "@/components/classes/time-range";
import { Button } from "@/components/ui/button";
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
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">{archived ? "Turmas arquivadas" : "Turmas"}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{formatClassCount(classes.length)}</p>
        </div>
        {canManage ? (
          <Button asChild className="h-11 px-4">
            <Link href={newClassPath(academy.slug)}>
              <Plus aria-hidden />
              Nova turma
            </Link>
          </Button>
        ) : null}
      </div>

      {classes.length === 0 ? (
        <div className="bg-card rounded-xl border p-8 text-center">
          <p className="font-semibold">
            {archived ? "Nenhuma turma arquivada." : "Nenhuma turma cadastrada ainda."}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            {archived
              ? "Quando uma turma for arquivada, ela aparece aqui."
              : canManage
                ? "Cadastre a primeira turma com a grade da semana. Os horários aparecem na Chamada."
                : "Quando o dono ou um administrador cadastrar turmas, elas aparecem aqui."}
          </p>
        </div>
      ) : (
        // min-w-0: um nome comprido (truncate) não pode alargar a coluna da página no celular.
        <ul className="bg-card min-w-0 divide-y rounded-xl border">
          {classes.map((c) => {
            const instructor = instructorName(c.defaultInstructor);
            return (
              <li key={c.id}>
                <Link
                  href={classPath(academy.slug, c.id)}
                  className="hover:bg-muted/60 focus-visible:bg-muted/60 grid gap-1.5 px-4 py-3.5"
                >
                  <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="min-w-0 flex-1 basis-48 truncate font-semibold">{c.name}</span>
                    <span className="flex items-center gap-1.5 text-sm tabular-nums">
                      <Users className="text-muted-foreground size-4 shrink-0" aria-hidden />
                      {formatEnrollmentCount(c.enrolledCount, c.capacity)}
                    </span>
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {formatClassAudience(c.audience, c.minAge, c.maxAge)}
                  </span>
                  <span className="flex items-start gap-1.5 text-sm">
                    <CalendarDays
                      className="text-muted-foreground mt-0.5 size-4 shrink-0"
                      aria-hidden
                    />
                    <span className="min-w-0 tabular-nums">
                      <ScheduleSummary schedules={c.schedules} />
                    </span>
                  </span>
                  <span className="text-muted-foreground flex items-start gap-1.5 text-sm">
                    <User className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 break-words">
                      {instructor ? `Professor: ${instructor}` : "Sem professor padrão"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-sm">
        <Link
          className="text-primary inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          href={archived ? base : `${base}?archived=1`}
        >
          {archived ? "Voltar para a lista principal" : "Ver turmas arquivadas"}
        </Link>
      </p>
    </div>
  );
}
