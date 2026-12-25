import type { ReactNode } from "react";

import { ImportNote } from "@/components/import/import-parts";
import { conflictText, type ImportEmails, linesText } from "@/lib/import/guardians";

/** Quantos e-mails cada lista cita. Os outros têm o aviso na linha deles. */
const LISTED = 5;

function EmailList({ items }: { items: { email: string; text: string }[] }) {
  const rest = items.length - LISTED;
  return (
    <ul className="grid list-disc gap-1 pl-5">
      {items.slice(0, LISTED).map(({ email, text }) => (
        <li key={email}>
          <span className="font-bold">{email}</span>
          {text}
        </li>
      ))}
      {rest > 0 ? (
        <li>
          E mais{" "}
          {rest === 1 ? "1 e-mail, marcado" : `${rest.toLocaleString("pt-BR")} e-mails, marcados`}{" "}
          nas linhas.
        </li>
      ) : null}
    </ul>
  );
}

const Part = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-1.5">{children}</div>
);

const ONE_PERSON = "No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem.";

/**
 * O e-mail repetido, no alto da prévia (Sprint 16): o que a planilha dá a responsáveis de nomes diferentes, e o que
 * ela dá a mais de um aluno adulto. Avisa e não trava: só quem importa sabe se é a mesma pessoa.
 */
export function RepeatedEmailsNotice({
  emails: { conflicts, shared },
  lineOf,
}: {
  emails: ImportEmails;
  lineOf: (rowNumber: number) => number;
}) {
  if (conflicts.length + shared.length === 0) return null;
  const oneOut = conflicts.flatMap(({ lost }) => lost).length === 1;
  const adults = shared.map(({ email, rowNumbers }) => ({
    email,
    where: `aparece em ${rowNumbers.length.toLocaleString("pt-BR")} alunos`,
    lines: linesText(rowNumbers, lineOf),
  }));
  return (
    <ImportNote as="div" tone="warning" data-import-repeated-emails>
      {/* wrap-anywhere: um e-mail comprido e sem hífen alargava a grade, e a página rolava de lado no celular. */}
      <div className="grid gap-4 wrap-anywhere">
        {conflicts.length > 0 ? (
          <Part>
            <p>
              No BeltFlow, o mesmo e-mail é a mesma pessoa.{" "}
              {oneOut
                ? "Este responsável da planilha usa o e-mail de outro e não entra:"
                : "Estes responsáveis da planilha usam o e-mail de outro e não entram:"}
            </p>
            <EmailList
              items={conflicts.map((conflict) => ({
                email: conflict.email,
                text: `: ${conflictText(conflict, lineOf)}`,
              }))}
            />
            <p>
              Se for a mesma pessoa, pode importar. Se não for, corrija antes de importar: troque o
              e-mail na planilha, ou apague e deixe só o telefone, e envie de novo.
            </p>
          </Part>
        ) : null}
        {adults.length === 1 ? (
          <p>
            <span className="font-bold">{adults[0]!.email}</span> {adults[0]!.where}. {ONE_PERSON}{" "}
            Está nas {adults[0]!.lines}.
          </p>
        ) : adults.length > 1 ? (
          <Part>
            <p>{ONE_PERSON}</p>
            <EmailList
              items={adults.map(({ email, where, lines }) => ({
                email,
                text: ` ${where} (${lines}).`,
              }))}
            />
          </Part>
        ) : null}
      </div>
    </ImportNote>
  );
}
