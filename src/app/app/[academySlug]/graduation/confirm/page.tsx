import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { Button } from "@/components/ui/button";
import { confirmStartingBeltsAction } from "@/features/graduation/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getApproverProfile, getStartingBeltQueue } from "@/lib/data/graduation";
import { getAcademySettings } from "@/lib/data/students";
import { graduationPath, startingBeltsPath } from "@/lib/graduation/paths";
import { pageParam, startingBeltsPage } from "@/lib/graduation/starting-belts";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

import { ApproverProfileNotice, BackLink } from "../[studentId]/parts";
import { StartingBeltList } from "./starting-belt-list";

export const metadata: Metadata = { title: "Conferir faixas" };

export default async function StartingBeltsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/graduation/confirm">) {
  const { academySlug } = await params;
  const requested = pageParam((await searchParams).pagina) ?? 1;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só o aprovador (dono, ou professor com a marca) vê esta página; os outros recebem 404.
  if (!canApproveGraduation(membership.role, membership.permissions)) notFound();

  const [queue, settings, profile] = await Promise.all([
    getStartingBeltQueue(academy.id),
    getAcademySettings(academy.id),
    getApproverProfile(academy.id, membership.id),
  ]);
  const { page, pages, rows } = startingBeltsPage(queue, requested);
  const approver =
    profile?.active && profile.belt ? { belt: profile.belt, degree: profile.degree } : null;

  return (
    <div className="grid gap-6 lg:gap-8">
      <div className="grid gap-2">
        <BackLink href={graduationPath(academy.slug)}>Graduações</BackLink>
        <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
          Conferir faixas
        </h1>
        <p className="text-muted-foreground max-w-[65ch] text-base text-pretty">
          Não é uma graduação: registra a faixa que cada aluno já tem hoje, a partir da qual o
          BeltFlow passa a contar o tempo.
        </p>
      </div>

      {approver || queue.length === 0 ? null : (
        <div className="grid max-w-2xl gap-4">
          <ApproverProfileNotice slug={academy.slug} role={membership.role} />
        </div>
      )}

      <StartingBeltList
        action={confirmStartingBeltsAction.bind(null, academy.slug)}
        slug={academy.slug}
        membershipId={membership.id}
        rows={rows}
        total={queue.length}
        requested={requested}
        page={page}
        pages={pages}
        today={todayIn(settings.timezone)}
        approver={approver}
        empty={
          <HighlightCard
            title="Nenhuma faixa para confirmar"
            description="Aluno novo e confirmação anulada aparecem aqui. Quem está inativo ou cancelado aparece quando voltar."
            action={
              <HighlightLink href={graduationPath(academy.slug)}>Ver graduações</HighlightLink>
            }
            beltinho={{ pose: "oss", decorative: true }}
          />
        }
      />

      {pages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={startingBeltsPath(academy.slug, page - 1)}>
                <ChevronLeft aria-hidden />
                Anterior
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm tabular-nums">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={startingBeltsPath(academy.slug, page + 1)}>
                Próxima
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
