"use client";

import { TriangleAlert } from "lucide-react";
import { useId } from "react";

import { EnrollStartField } from "@/components/classes/enroll-start-field";
import { CheckboxField } from "@/components/forms/select-field";
import { enrollmentStartRange, isOutsideAgeRange } from "@/lib/classes/domain";
import type { EnrollmentClass } from "@/lib/data/classes";
import { ageRangeWarning } from "@/lib/students/age-range";

/** O bloco Turma do cadastro do aluno: uma caixa por turma e, para dono e administrador, desde quando. */
export function ClassFields({
  classes,
  requested,
  chosen,
  onChosen,
  birthDate,
  today,
  enrolledOn,
  backdate,
  startsOn,
  onStartsOn,
  startsOnErrors,
}: {
  /** null: a lista não carregou. */
  classes: readonly EnrollmentClass[] | null;
  /** A turma que o interessado pediu. */
  requested?: string | null;
  chosen: readonly string[];
  onChosen: (classIds: string[]) => void;
  /** Vazia enquanto a data não estiver completa. */
  birthDate: string;
  today: string;
  /** A data de matrícula digitada, ou hoje. */
  enrolledOn: string;
  /** Dono e administrador escolhem a data; o professor matricula a partir de hoje. */
  backdate: boolean;
  startsOn: string;
  onStartsOn: (date: string) => void;
  startsOnErrors?: string[];
}) {
  const errorId = useId();
  const range = enrollmentStartRange(today, enrolledOn);
  return (
    <fieldset className="border-border/70 grid min-w-0 gap-3 border-t pt-6">
      <legend className="font-heading text-lg font-extrabold">Turma</legend>
      {classes === null ? (
        <p className="text-muted-foreground -mt-1 text-sm">
          Não foi possível carregar as turmas agora. Cadastre assim mesmo e matricule na ficha.
        </p>
      ) : classes.length === 0 ? (
        <p className="text-muted-foreground -mt-1 text-sm">
          A academia ainda não tem turma. Depois de criar, matricule na ficha.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground -mt-1 text-sm">Marque uma ou mais.</p>
          {requested ? (
            <p className="text-sm font-semibold wrap-anywhere">Pediu: {requested}</p>
          ) : null}
          <div className="grid gap-x-5 sm:grid-cols-2">
            {classes.map((c) => {
              const checked = chosen.includes(c.id);
              const warning =
                checked &&
                birthDate !== "" &&
                isOutsideAgeRange(birthDate, today, c.minAge, c.maxAge)
                  ? ageRangeWarning(c.minAge, c.maxAge)
                  : null;
              return (
                <div key={c.id} className="min-w-0">
                  <CheckboxField
                    id={`class-${c.id}`}
                    name="classIds"
                    value={c.id}
                    label={<span className="wrap-anywhere">{c.name}</span>}
                    checked={checked}
                    onChange={(event) =>
                      onChosen(
                        event.target.checked
                          ? [...chosen, c.id]
                          : chosen.filter((id) => id !== c.id),
                      )
                    }
                  />
                  {/* Sempre na tela, mesmo vazio: o leitor de tela só anuncia o que muda dentro dele. */}
                  <div aria-live="polite">
                    {warning ? (
                      <p className="bg-muted mb-2 flex items-start gap-2 rounded-lg p-3 text-sm">
                        <TriangleAlert
                          className="text-warning mt-0.5 size-4 shrink-0"
                          aria-hidden
                        />
                        <span>{warning}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          {!backdate ? (
            <p className="text-muted-foreground text-sm">Vale a partir de hoje.</p>
          ) : chosen.length > 0 ? (
            // O campo da ficha não mostra erro: quem o mostra é o grupo, que também recebe o foco.
            <fieldset
              tabIndex={-1}
              aria-invalid={startsOnErrors?.length ? true : undefined}
              aria-describedby={startsOnErrors?.length ? errorId : undefined}
              className="grid min-w-0 gap-1.5 rounded-lg outline-none"
            >
              <input type="hidden" readOnly name="classesToday" value={today} />
              <EnrollStartField
                name="classesStartOn"
                min={range.min}
                max={range.max}
                value={startsOn}
                onChange={onStartsOn}
              />
              {startsOnErrors?.length ? (
                <p id={errorId} className="text-destructive text-xs">
                  {startsOnErrors.join(" ")}
                </p>
              ) : null}
            </fieldset>
          ) : null}
        </>
      )}
    </fieldset>
  );
}
