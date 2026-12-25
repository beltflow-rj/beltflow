"use client";

import { TriangleAlert } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { PlanNotice } from "@/components/finance/student/plan-notice";
import type { NoticeText } from "@/components/finance/student/view";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { changeStatusAction } from "@/features/students/actions";
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";
import { STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";

type Props = {
  slug: string;
  studentId: string;
  current: StudentStatus;
  /** Destinos permitidos ao papel (allowedStatusTargets). */
  targets: StudentStatus[];
  /** Menor sem responsável legal: "Ativo" aparece, mas desabilitado e explicado. */
  activeBlocked: boolean;
  /** O que dizer do plano a quem escolhe cada situação; null: não há o que avisar. */
  planNotices: Partial<Record<StudentStatus, NoticeText | null>>;
};

/** O seletor e, com uma situação de quem parou de treinar escolhida, o aviso sobre o plano. */
function StatusSelect({
  slug,
  selected,
  targets,
  isBlocked,
  planNotices,
  errors,
}: Pick<Props, "slug" | "targets" | "planNotices"> & {
  selected: StudentStatus | "";
  isBlocked: (status: StudentStatus) => boolean;
  errors?: string[];
}) {
  const [chosen, setChosen] = useState<string>(selected);
  const ref = useRef<HTMLSelectElement>(null);
  // Em celular lento, o campo responde antes de o JavaScript chegar, e a escolha feita ali não passa pelo
  // onChange.
  useEffect(() => {
    if (ref.current) setChosen(ref.current.value);
  }, []);
  const readOnly = useAcademyReadOnly();
  const notice = readOnly ? null : planNotices[chosen as StudentStatus];
  return (
    <div>
      <SelectField
        ref={ref}
        id="status-to"
        name="status"
        label="Novo status"
        defaultValue={selected}
        onChange={(e) => setChosen(e.target.value)}
        errors={errors}
      >
        <option value="" disabled>
          Escolha o novo status
        </option>
        {targets.map((t) => (
          <option key={t} value={t} disabled={isBlocked(t)}>
            {isBlocked(t) ? "Ativo (vincule um responsável legal antes)" : STUDENT_STATUS_LABELS[t]}
          </option>
        ))}
      </SelectField>
      {/* Sempre na tela, mesmo vazio: o leitor de tela só anuncia o que muda dentro dele. */}
      <div aria-live="polite">
        {notice ? (
          <p className="bg-warning-soft mt-2 flex items-start gap-2 rounded-lg p-3 text-sm">
            <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 wrap-anywhere">
              <PlanNotice slug={slug} text={notice} />
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function StatusForm({
  slug,
  studentId,
  current,
  targets,
  activeBlocked,
  planNotices,
}: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(changeStatusAction.bind(null, slug, studentId), ["status", "reason"]),
    initialActionState,
  );
  const isBlocked = (status: StudentStatus) => status === "active" && activeBlocked;
  const enabled = targets.filter((t) => !isBlocked(t));
  const tried = state.status === "error" ? state.values?.status : undefined;
  // Sem pré-seleção: um clique distraído em "Mudar status" não pode gravar um evento
  // permanente no histórico. Depois de um erro, a escolha feita volta.
  const selected = enabled.find((t) => t === tried) ?? "";

  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      {/*
        <select> nativo não aplica uma nova defaultValue depois de montado, e o React reseta o
        formulário após cada envio. A key remonta o campo quando o status muda e a cada resposta: volta
        a escolha feita, e o aviso acompanha o que o campo mostra.
      */}
      <StatusSelect
        key={`${current}:${formKey(state)}`}
        slug={slug}
        selected={selected}
        targets={targets}
        isBlocked={isBlocked}
        planNotices={planNotices}
        errors={state.fieldErrors?.status}
      />
      <TextareaField
        id="status-reason"
        name="reason"
        label="Motivo (opcional)"
        hint="Fica no histórico e não pode ser apagado. Não registre dados de saúde."
        maxLength={280}
        rows={2}
        defaultValue={state.status === "error" ? (state.values?.reason ?? "") : ""}
        errors={state.fieldErrors?.reason}
      />
      <SubmitButton pendingLabel="Salvando…" className="justify-self-start">
        Mudar status
      </SubmitButton>
    </form>
  );
}
