import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { Button } from "@/components/ui/button";
import { actionsPath } from "@/lib/actions/domain";
import { listOffer } from "@/lib/actions/messages";
import { daysBetween } from "@/lib/billing/domain";
import { NEVER_CAME_DAYS, type NeverCameStudent } from "@/lib/data/never-came";
import type { SectionResult } from "@/lib/sections";
import { formatDateBR } from "@/lib/students/domain";

import { ActionsEmptyState } from "./empty-state";
import { ListContact } from "./list-contact";

/** O nome da lista: na pílula, no título e na tela vazia. */
export const NEVER_CAME_LABEL = "Ainda não vieram";

/** Quantos a vista "Todos" mostra antes do "Ver todos". */
export const NEVER_CAME_PREVIEW = 10;

/** A vista só desta lista. */
export function neverCamePath(slug: string): string {
  return `${actionsPath(slug)}?show=never`;
}

/**
 * "Ainda não vieram" (Sprint 15): quem levou falta e nunca treinou. É uma lista, não um aviso: sem lembrar, sem
 * dispensar e fora da conta de avisos. Só para dono e administrador (a página confere). Na vista "Todos", os
 * NEVER_CAME_PREVIEW primeiros, e nada quando não há ninguém; em `whole`, a lista inteira. Se a leitura falhou, a
 * seção diz isso, e nunca "ninguém".
 */
export function NeverCameSection({
  slug,
  academyId,
  academyName,
  result,
  today,
  whole,
}: {
  slug: string;
  academyId: string;
  academyName: string;
  result: SectionResult<NeverCameStudent[]>;
  today: string;
  whole: boolean;
}) {
  const students = result.ok ? result.value : [];
  if (result.ok && students.length === 0) {
    return whole ? (
      <ActionsEmptyState
        title={`Ninguém em “${NEVER_CAME_LABEL}”.`}
        description={`Aqui aparece o aluno ativo que levou a primeira falta há ${NEVER_CAME_DAYS} dias ou mais e ainda não teve nenhuma presença.`}
        action={
          <Button asChild variant="outline" className="h-11 rounded-full px-5">
            <Link href={actionsPath(slug)}>Ver todos os avisos</Link>
          </Button>
        }
      />
    ) : null;
  }
  const shown = whole ? students : students.slice(0, NEVER_CAME_PREVIEW);
  const hidden = students.length - shown.length;
  return (
    <section aria-labelledby="ainda-nao-vieram" className="grid min-w-0 gap-3">
      <h2
        id="ainda-nao-vieram"
        className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
      >
        {NEVER_CAME_LABEL}
        {result.ok ? (
          <span className="text-muted-foreground text-sm font-semibold tabular-nums">
            {students.length}
          </span>
        ) : null}
      </h2>
      {result.ok ? (
        <>
          <p className="text-muted-foreground -mt-1 max-w-[75ch] text-sm text-pretty">
            Alunos ativos que já levaram falta e ainda não tiveram nenhuma presença.
            {/* Suspensa ou encerrada: o status não muda, e a frase não manda mudar. */}
            <WritableOnly>
              {" "}
              Quem parou de vez, mude o status na ficha; quem vai voltar fica aqui até o primeiro
              treino.
            </WritableOnly>{" "}
            A mensagem abre pronta no WhatsApp: mude o que quiser antes de enviar.
          </p>
          <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 min-w-0 divide-y overflow-hidden rounded-2xl ring-1">
            {/* O canto da primeira linha acompanha o cartão: sem isso, ele cortava o contorno do foco. */}
            {shown.map((s) => (
              <li key={s.id} className="first:[&>a]:rounded-t-2xl">
                <Link
                  href={`/app/${slug}/students/${s.id}`}
                  className="group/row hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-ring/50 grid grid-cols-[2.75rem_minmax(0,1fr)_1.25rem] items-center gap-x-3 gap-y-1 px-4 py-3.5 transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-inset sm:px-5 md:grid-cols-[2.75rem_minmax(0,1fr)_auto_1.25rem] md:gap-x-4"
                >
                  <InitialsAvatar name={s.fullName} className="size-11 max-md:row-span-2" />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-[0.9375rem] leading-snug font-bold wrap-anywhere">
                      {s.fullName}
                    </span>
                    <span className="text-muted-foreground text-sm wrap-anywhere">
                      {s.classes.join(", ")}
                    </span>
                  </span>
                  <span className="text-sm tabular-nums max-md:col-start-2 max-md:row-start-2">
                    {`Primeira falta em ${formatDateBR(s.firstAbsenceOn)}, `}
                    <span className="whitespace-nowrap">
                      {`há ${daysBetween(s.firstAbsenceOn, today)} dias`}
                    </span>
                  </span>
                  <ChevronRight
                    className="text-muted-foreground size-5 transition-transform duration-150 group-hover/row:translate-x-0.5 motion-reduce:transition-none max-md:col-start-3 max-md:row-span-2 max-md:row-start-1"
                    aria-hidden
                  />
                  <LinkPending />
                </Link>
                <ListContact
                  who={s.fullName}
                  mark={{ academyId, id: s.id }}
                  offer={listOffer(s.isNew ? "never_came" : "never_came_veteran", s, academyName)}
                  className="px-4 pb-3.5 pl-[4.5rem] sm:px-5 sm:pl-[4.75rem] md:pl-20"
                />
              </li>
            ))}
          </ul>
          {hidden > 0 ? (
            <p className="text-muted-foreground text-sm">
              {`E mais ${hidden} ${hidden === 1 ? "aluno" : "alunos"}. `}
              <Link
                href={neverCamePath(slug)}
                className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              >
                Ver todos<span className="sr-only"> os que ainda não vieram</span>
                <LinkPending />
              </Link>
            </p>
          ) : null}
        </>
      ) : (
        <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível carregar esta lista agora. Recarregue a página para tentar de novo.
          </span>
        </p>
      )}
    </section>
  );
}
