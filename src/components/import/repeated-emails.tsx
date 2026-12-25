import type { ReactNode } from "react";

import { ImportNote } from "@/components/import/import-parts";
import {
  conflictText,
  type ImportEmails,
  inLinesText,
  sharedPlaces,
  teamOwner,
} from "@/lib/import/guardians";
import { finalDot } from "@/lib/import/students";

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
          nas linhas: veja em Com aviso.
        </li>
      ) : null}
    </ul>
  );
}

const Part = ({ children, ...props }: { children: ReactNode }) => (
  <div className="grid gap-1.5" {...props}>
    {children}
  </div>
);

/** Quem fica com o e-mail também pode estar errado. A planilha não muda quem já tem ficha: esse se corrige na ficha. */
function keptText(conflicts: ImportEmails["conflicts"]): string {
  const registered = conflicts.filter(({ from }) => from === null).length;
  const wrong = "Confira também quem fica: se o e-mail não for dessa pessoa,";
  if (registered === conflicts.length)
    return `${wrong} corrija na ficha dela, em Editar, e não na planilha.`;
  const others =
    registered > 0 ? " Quem já tem ficha se corrige na ficha, em Editar, e não na planilha." : "";
  return `${wrong} apague o dela também.${others}`;
}

const ONE_PERSON = "No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem.";
/** Sem o e-mail, quem já está cadastrado com o nome escrito de outro jeito entraria como mais um aluno. */
const SAME_PERSON =
  "Se for a mesma pessoa, escreva o nome como está na ficha: assim ela não entra outra vez.";

/** O que fazer com o e-mail da equipe, e por quê: com ele, o banco não deixa essa pessoa confirmar a faixa do aluno. */
const TEAM_EMAIL =
  "Se for a mesma pessoa, pode importar. Se não for, apague o e-mail na planilha e envie de novo: com ele, o BeltFlow entende que o aluno é da família dessa pessoa, e só outra pode confirmar a faixa.";

/**
 * O e-mail de outra pessoa, no alto da prévia (Sprint 16): o que a planilha dá a responsáveis de nomes diferentes, o que
 * ela dá a mais de um aluno adulto e o de alguém da equipe, mesmo uma vez só. Avisa e não trava: só quem importa sabe se
 * é a mesma pessoa.
 */
export function RepeatedEmailsNotice({
  emails: { conflicts, shared, team },
  lineOf,
}: {
  emails: ImportEmails;
  lineOf: (rowNumber: number) => number;
}) {
  if (conflicts.length + shared.length + team.length === 0) return null;
  const oneOut = conflicts.flatMap(({ lost }) => lost).length === 1;
  const samePerson = shared.some(({ registered }) => registered.length > 0) ? SAME_PERSON : null;
  const adults = shared.map((repeated) => {
    const places = sharedPlaces(repeated, lineOf);
    const students = repeated.rowNumbers.length + repeated.registered.length;
    return {
      email: repeated.email,
      where: `aparece em ${students.toLocaleString("pt-BR")} alunos`,
      places: `${places}${finalDot(places)}`,
    };
  });
  const members = team.map((member) => ({
    email: member.email,
    text: ` é ${teamOwner(member)}, e está ${inLinesText(member.rowNumbers, lineOf)}.`,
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
              e-mail na planilha, ou apague e deixe só o telefone, e envie de novo.{" "}
              {keptText(conflicts)}
            </p>
          </Part>
        ) : null}
        {adults.length === 1 ? (
          <p>
            <span className="font-bold">{adults[0]!.email}</span> {adults[0]!.where}. {ONE_PERSON}{" "}
            Está {adults[0]!.places} {samePerson}
          </p>
        ) : adults.length > 1 ? (
          <Part>
            <p>{ONE_PERSON}</p>
            <EmailList
              items={adults.map(({ email, where, places }) => ({
                email,
                text: ` ${where}, ${places}`,
              }))}
            />
            {samePerson ? <p>{samePerson}</p> : null}
          </Part>
        ) : null}
        {members.length === 1 ? (
          <p data-import-team-emails>
            <span className="font-bold">{members[0]!.email}</span>
            {members[0]!.text} {TEAM_EMAIL}
          </p>
        ) : members.length > 1 ? (
          <Part data-import-team-emails>
            <p>Estes e-mails são de gente da equipe:</p>
            <EmailList items={members} />
            <p>{TEAM_EMAIL}</p>
          </Part>
        ) : null}
      </div>
    </ImportNote>
  );
}
