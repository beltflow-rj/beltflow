"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDaysIso, ENROLLMENT_BACKDATE_DAYS } from "@/lib/classes/domain";
import { formatDateBR } from "@/lib/students/domain";

type Props = {
  /** Intervalo aceito (enrollmentStartRange): de hoje menos 30 dias (ou da matrícula na academia) até hoje. */
  min: string;
  max: string;
  /** Campo controlado (busca da turma) ou não (ficha do aluno, que remonta o formulário). */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Sem `name`, o campo só alimenta um estado (a busca manda a data em cada formulário). */
  name?: string;
  /**
   * Busca da turma: a data vale para todos os "Matricular" da lista. Com uma data anterior a hoje,
   * a tela diz isso e oferece voltar para hoje (revisão de UX da 10c).
   */
  appliesToList?: boolean;
};

/**
 * "A partir de" da matrícula na turma, só para dono e admin (Sprint 10c, D-10c-1). Começa em hoje;
 * aceita até 30 dias para trás, para lançar aulas que já aconteceram. O banco confere de novo.
 */
export function EnrollStartField({
  min,
  max,
  value,
  defaultValue,
  onChange,
  name,
  appliesToList = false,
}: Props) {
  const id = useId();
  const hintId = useId();
  const limitedByStudent = min > addDaysIso(max, -ENROLLMENT_BACKDATE_DAYS);
  const backdated = appliesToList && value !== undefined && value !== "" && value !== max;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>A partir de</Label>
      <Input
        id={id}
        name={name}
        type="date"
        min={min}
        max={max}
        required
        {...(value !== undefined ? { value } : { defaultValue: defaultValue ?? max })}
        // Campo apagado volta para hoje: a matrícula nunca sai sem data à vista.
        onChange={onChange ? (event) => onChange(event.target.value || max) : undefined}
        aria-describedby={hintId}
        className="h-11 w-full max-w-56"
      />
      <p id={hintId} className="text-muted-foreground text-xs">
        {limitedByStudent
          ? `Hoje, ou desde ${formatDateBR(min)}, quando o aluno entrou na academia.`
          : `Hoje, ou até ${ENROLLMENT_BACKDATE_DAYS} dias atrás para lançar aulas que já aconteceram.`}{" "}
        Nas chamadas já fechadas, o aluno aparece sem marcação.
      </p>
      {backdated ? (
        <div
          role="status"
          className="bg-muted flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-1.5 text-sm"
        >
          <span>
            Os próximos alunos entram na turma a partir de{" "}
            <strong className="font-semibold">{formatDateBR(value)}</strong>.
          </span>
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-2 font-semibold"
            onClick={() => onChange?.(max)}
          >
            Voltar para hoje
          </Button>
        </div>
      ) : null}
    </div>
  );
}
