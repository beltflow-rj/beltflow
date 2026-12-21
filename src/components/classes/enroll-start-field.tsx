"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ENROLLMENT_BACKDATE_DAYS } from "@/lib/classes/domain";

type Props = {
  /** Intervalo aceito (enrollmentStartRange): de hoje menos 30 dias até hoje. */
  min: string;
  max: string;
  /** Campo controlado (busca da turma) ou não (ficha do aluno, que remonta o formulário). */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Sem `name`, o campo só alimenta um estado (a busca manda a data em cada formulário). */
  name?: string;
};

/**
 * "A partir de" da matrícula na turma, só para dono e admin (Sprint 10c, D-10c-1). Começa em hoje;
 * aceita até 30 dias para trás, para lançar aulas que já aconteceram. O banco confere de novo.
 */
export function EnrollStartField({ min, max, value, defaultValue, onChange, name }: Props) {
  const id = useId();
  const hintId = useId();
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
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        aria-describedby={hintId}
        className="h-11 w-full max-w-56"
      />
      <p id={hintId} className="text-muted-foreground text-xs">
        Hoje, ou até {ENROLLMENT_BACKDATE_DAYS} dias atrás para lançar aulas que já aconteceram. Nas
        chamadas já fechadas, o aluno aparece sem marcação.
      </p>
    </div>
  );
}
