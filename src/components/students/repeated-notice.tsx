import { TriangleAlert } from "lucide-react";

import { CheckboxField } from "@/components/forms/select-field";
import type { RepeatedRecords } from "@/features/students/repeated-records";

/** A ficha parecida. Abre em outra aba, para o formulário não se perder. */
function RecordLink({ student }: { student: RepeatedRecords["students"][number] }) {
  return (
    <a
      href={student.href}
      target="_blank"
      rel="noopener noreferrer"
      className="focus-visible:ring-ring/50 inline-flex min-h-11 flex-wrap items-center gap-x-1.5 rounded-lg font-bold wrap-anywhere underline underline-offset-4 outline-none focus-visible:ring-3"
    >
      {student.name}
      <span className="font-normal">({student.details})</span>
      <span className="sr-only"> (abre em outra aba)</span>
    </a>
  );
}

/**
 * O que a academia já tem parecido com o que foi digitado, e a confirmação para cadastrar mesmo
 * assim.
 */
export function RepeatedNotice({ records }: { records: RepeatedRecords }) {
  const sameName = records.students.filter((s) => !s.sameGuardian && !s.sameContact);
  const otherName = records.students.filter((s) => s.sameGuardian || s.sameContact);
  return (
    <div className="bg-warning-soft grid gap-2 rounded-2xl px-4 py-3 text-sm">
      {sameName.length > 0 ? (
        <div className="flex items-start gap-2.5">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="grid min-w-0 gap-1">
            <p>
              Mesmo nome e mesma data de nascimento. Se for a mesma pessoa, use a ficha que já
              existe:
            </p>
            <ul>
              {sameName.map((student) => (
                <li key={student.href}>
                  <RecordLink student={student} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {otherName.map((student) => (
        <div key={student.href} className="flex items-start gap-2.5">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p>
              Já existe {student.name}, com o mesmo nascimento e{" "}
              {student.sameGuardian
                ? "a mesma pessoa como responsável"
                : "o mesmo telefone ou e-mail"}
              . Se forem gêmeos, confirme.
            </p>
            <RecordLink student={student} />
          </div>
        </div>
      ))}
      {records.guardian ? (
        <div className="flex items-start gap-2.5">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{records.guardian}</p>
        </div>
      ) : null}
      <p>Para cadastrar mesmo assim, marque a caixa e toque em Cadastrar aluno de novo.</p>
      {/* A key desmarca a caixa quando as fichas mudam: a confirmação vale só para as que foram vistas. */}
      <CheckboxField
        key={records.key}
        name="confirmedSame"
        value={records.key}
        label="Já conferi, pode cadastrar"
      />
    </div>
  );
}
