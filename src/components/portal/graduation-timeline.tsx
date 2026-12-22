import { Award } from "lucide-react";

import { SectionCard } from "@/components/app/section-card";
import { BeltGraphic, beltLabel } from "@/components/students/belt-chip";
import type { PortalGraduation } from "@/lib/data/portal";
import { formatDateBR } from "@/lib/students/domain";

import { PortalEmptyState } from "./portal-empty";

/**
 * Quem assina a linha. O ponto de partida é a faixa que o aluno já tinha ao entrar: quem confirmou
 * não deu essa faixa, e a linha não pode dizer que deu. Nas outras, a decisão é sempre de um mestre.
 */
function approverText(entry: PortalGraduation): string {
  if (entry.kind === "starting_point")
    return `Faixa que o aluno já tinha, confirmada por ${entry.approverName}`;
  const belt = entry.approverBelt
    ? `, faixa ${beltLabel(entry.approverBelt, entry.approverDegree).toLocaleLowerCase("pt-BR")}`
    : "";
  return `Aprovado por ${entry.approverName}${belt}`;
}

/**
 * Linha do tempo das faixas e graus, do mais recente para o mais antigo. O primeiro passo é a faixa
 * atual.
 */
export function GraduationTimeline({
  entries,
  forGuardian,
}: {
  entries: readonly PortalGraduation[];
  forGuardian: boolean;
}) {
  if (entries.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhuma graduação registrada ainda"
        description={
          forGuardian
            ? "Quando o mestre aprovar uma faixa ou um grau, ele aparece aqui com a data."
            : "Quando o mestre aprovar a sua próxima faixa ou grau, ele aparece aqui com a data."
        }
      />
    );
  }
  const sorted = [...entries].sort((a, b) => b.graduatedOn.localeCompare(a.graduatedOn));
  return (
    <SectionCard
      title="Linha do tempo"
      icon={<Award />}
      description={`${sorted.length} ${sorted.length === 1 ? "registro" : "registros"} de faixa e grau`}
    >
      <ol className="grid">
        {sorted.map((entry, index) => {
          const current = index === 0;
          const last = index === sorted.length - 1;
          return (
            <li key={entry.id} className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-4">
              {/* O traço que liga os passos e o ponto de cada um (decorativos). */}
              <span aria-hidden className="relative flex justify-center">
                {last ? null : <span className="bg-border absolute top-5 bottom-0 w-px" />}
                <span
                  className={
                    current
                      ? "bg-brand ring-brand-soft relative mt-1.5 size-3.5 rounded-full ring-4"
                      : "border-border bg-card relative mt-1.5 size-3.5 rounded-full border-2"
                  }
                />
              </span>
              <div className={`grid min-w-0 gap-2 ${last ? "" : "pb-7"}`}>
                <p className="text-muted-foreground text-sm font-semibold tabular-nums">
                  <time dateTime={entry.graduatedOn}>{formatDateBR(entry.graduatedOn)}</time>
                  {current ? <span className="text-brand"> (faixa atual)</span> : null}
                </p>
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                  <BeltGraphic belt={entry.belt} degree={entry.degree} />
                  <p className="text-lg leading-tight font-extrabold tracking-[-0.01em]">
                    {beltLabel(entry.belt, entry.degree)}
                  </p>
                </div>
                {entry.approverName ? (
                  <p className="text-muted-foreground text-sm text-pretty">{approverText(entry)}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}
