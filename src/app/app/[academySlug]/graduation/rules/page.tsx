import { ArrowLeft, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAcademy } from "@/lib/data/academies";
import { type BeltSystem, getBeltSystems } from "@/lib/data/graduation";
import type { BeltTrack } from "@/lib/graduation/official-rules";
import { parseTrackParam } from "@/lib/graduation/list-view";
import { graduationPath } from "@/lib/graduation/paths";
import { levelsToRows } from "@/lib/graduation/rules-form";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

import { BeltSystemForm } from "./belt-system-form";
import { BeltSystemReadOnly } from "./rules-read-only";
import { BeltFlowChoice, NotReviewedNotice, TRACK_INTRO, TRACK_LABELS } from "./rules-parts";
import { RulesTabs } from "./rules-tabs";

export const metadata: Metadata = { title: "Critérios de graduação" };

function Unavailable({ children }: { children: string }) {
  return (
    <p className="text-muted-foreground flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export default async function GraduationRulesPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/graduation/rules">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Financeiro não vê nada da graduação além da faixa atual.
  if (!can.seeGraduation(membership.role)) notFound();
  const canEdit = can.manageGraduationRules(membership.role);

  // Falha sozinha: o cabeçalho e o caminho de volta continuam na tela.
  const systems = await loadSection(getBeltSystems(academy.id));
  const trilha = Array.isArray(sp.trilha) ? sp.trilha[0] : sp.trilha;
  // ?trilha=infantil|adulto abre a aba da trilha (links do início, da lista e dos passos).
  const initial: BeltTrack = parseTrackParam(trilha) ?? "kids";

  function panel(track: BeltTrack, system: BeltSystem | undefined) {
    if (!system) {
      return <Unavailable>Esta trilha ainda não tem faixas cadastradas.</Unavailable>;
    }
    return (
      <section aria-labelledby={`heading-${track}`} className="grid gap-4">
        <div className="grid gap-1">
          <h2
            id={`heading-${track}`}
            className="text-xl font-extrabold tracking-[-0.02em] sm:text-2xl"
          >
            Trilha {TRACK_LABELS[track].toLowerCase()}
          </h2>
          <p className="text-muted-foreground text-sm">{TRACK_INTRO[track]}</p>
        </div>
        {system.reviewedAt === null ? <NotReviewedNotice canEdit={canEdit} /> : null}
        {canEdit ? (
          <BeltSystemForm
            slug={academy.slug}
            systemId={system.id}
            track={track}
            defaults={{ levels: levelsToRows(system.levels) }}
          />
        ) : (
          <BeltSystemReadOnly track={track} levels={system.levels} />
        )}
      </section>
    );
  }

  return (
    <div className="grid gap-6 lg:gap-8">
      <div className="grid gap-2">
        <Link
          href={graduationPath(academy.slug)}
          className="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Graduações
        </Link>
        <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
          Critérios de graduação
        </h1>
        <p className="text-muted-foreground max-w-[65ch] text-base text-pretty">
          Cada faixa mostra a regra da IBJJF, que não muda, e o critério da academia, que diz quando
          um aluno fica pronto para avaliação. A graduação é sempre aprovada pelo mestre.
          {canEdit ? null : " Só o dono muda os critérios."}
        </p>
        <p className="text-muted-foreground max-w-prose text-sm">
          O tempo conta a partir da graduação registrada na academia. <BeltFlowChoice />
        </p>
      </div>

      {systems.ok ? (
        <RulesTabs
          key={initial}
          initial={initial}
          panels={{
            kids: panel(
              "kids",
              systems.value.find((s) => s.track === "kids"),
            ),
            adults: panel(
              "adults",
              systems.value.find((s) => s.track === "adults"),
            ),
          }}
        />
      ) : (
        <Unavailable>
          Não foi possível carregar os critérios de graduação agora. Recarregue a página para tentar
          de novo.
        </Unavailable>
      )}
    </div>
  );
}
