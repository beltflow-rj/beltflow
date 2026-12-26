"use client";

import { Archive, TriangleAlert, UserMinus } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";

import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { PlannedAbsenceBadge } from "@/components/days/planned-absence-badge";
import { StudentStatusBadge } from "@/components/students/status-badge";
import { unenrollStudentAction } from "@/features/classes/actions";
import { studentPath } from "@/lib/classes/paths";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { formatDateBR, formatRegistration } from "@/lib/students/domain";

import { ConfirmStep } from "./class-confirm-step";
import { type EnrollListItem, unenrollDescription } from "./class-view";

type Props = {
  slug: string;
  classId: string;
  enrollments: readonly EnrollListItem[];
  /** "Remover da turma" (can.manageEnrollments, turma não arquivada). */
  canRemove: boolean;
  /** Aviso de faixa etária da turma (ageRangeWarning) ou null quando a turma não tem faixa. */
  ageWarning: string | null;
};

/** Selo de aluno arquivado: ícone + texto, no mesmo formato do status. */
function ArchivedBadge() {
  return (
    <span className="bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold">
      <Archive className="size-3.5" aria-hidden />
      <span className="text-foreground">Arquivado</span>
    </span>
  );
}

/**
 * Alunos matriculados na turma. "Remover da turma" encerra a matrícula hoje (o aluno ainda está na
 * chamada de hoje). Um estado só para a lista inteira: a linha some depois da remoção, e a
 * mensagem fica no topo da lista, que recebe o foco para quem usa teclado não se perder.
 */
export function EnrollList({ slug, classId, enrollments, canRemove, ageWarning }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) => {
      const studentId = formData.get("studentId");
      return unenrollStudentAction(
        slug,
        classId,
        typeof studentId === "string" ? studentId : "",
        prev,
      );
    }),
    initialActionState,
  );
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "success") focusReply(messageRef.current);
  }, [state]);

  return (
    <div className="grid gap-4">
      <div ref={messageRef} tabIndex={-1} className="empty:hidden">
        {state.status === "idle" ? null : <FormMessage state={state} />}
      </div>

      {enrollments.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhum aluno matriculado ainda.</p>
      ) : (
        <ul className="grid min-w-0 divide-y">
          {enrollments.map((e) => (
            <li
              key={e.studentId}
              className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
            >
              <Link
                href={studentPath(slug, e.studentId)}
                className="hover:bg-muted/60 focus-visible:bg-muted/60 -mx-2 min-w-0 flex-1 basis-56 rounded-lg px-2 py-1.5"
              >
                <span className="block truncate font-semibold">{e.fullName}</span>
                <span className="text-muted-foreground block text-sm tabular-nums">
                  Matrícula {formatRegistration(e.registrationNumber)},{" "}
                  {e.age === 1 ? "1 ano" : `${e.age} anos`}, desde {formatDateBR(e.startsOn)}
                </span>
                {e.outOfAgeRange && ageWarning ? (
                  <span className="mt-1 flex items-start gap-1.5 text-sm">
                    <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>{ageWarning}</span>
                  </span>
                ) : null}
              </Link>
              <span className="flex flex-wrap items-center gap-2">
                <StudentStatusBadge status={e.studentStatus} />
                {e.archived ? <ArchivedBadge /> : null}
                {e.awayUntil ? <PlannedAbsenceBadge awayUntil={e.awayUntil} /> : null}
              </span>
              {canRemove ? (
                <ConfirmStep
                  // O nome acessível começa pelo texto do botão (WCAG 2.5.3): quem usa comando
                  // de voz diz "Remover da turma".
                  triggerAriaLabel={`Remover da turma: ${e.fullName}`}
                  confirmLabel="Confirmar remoção"
                  pendingLabel="Removendo…"
                  description={unenrollDescription(e.fullName, e.rollMark)}
                  action={formAction}
                  fields={{ studentId: e.studentId }}
                >
                  <UserMinus aria-hidden />
                  Remover da turma
                </ConfirmStep>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
