"use client";

import { CircleCheck, Info, TriangleAlert, UserCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import type {
  ActiveSummary,
  EnrollmentSummary,
  ExperimentalSummary,
  SummaryLine,
  SummaryText,
} from "@/lib/students/enrollment-summary";
import { cn } from "@/lib/utils";

// Os cartões do alto da ficha. As frases vêm prontas do servidor (enrollment-summary.ts). Na academia suspensa
// ficam só os fatos: nenhum passo que mande usar um botão que não está lá.

/** 44 px de toque sem abrir espaço entre as linhas. `<a>`, e não Link: para um ponto da mesma tela, ele leva o foco. */
const LINK =
  "-my-3 inline-flex min-h-11 items-center rounded font-bold underline underline-offset-4 focus-visible:ring-ring/50 outline-none focus-visible:ring-3";

function Text({ parts }: { parts: SummaryText }) {
  return parts.map((part, i) =>
    typeof part === "string" ? (
      part
    ) : (
      <a key={i} href={part.href} className={LINK}>
        {part.label}
      </a>
    ),
  );
}

function Lines({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <div className="grid gap-1.5">
      <h3 className="text-sm font-bold">{title}</h3>
      <ul className="grid gap-2 text-sm">
        {children.map((line, i) => (
          <li key={i} className="flex min-w-0 items-start gap-2">
            {icon}
            <p className="min-w-0 wrap-anywhere">{line}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** As linhas que valem agora: na academia suspensa, só o fato, sem o passo. */
function useLines() {
  const readOnly = useAcademyReadOnly();
  return (lines: SummaryLine[]): ReactNode[] =>
    readOnly
      ? lines.flatMap((line) => (line.fact ? [line.fact] : []))
      : lines.map((line, i) => <Text key={i} parts={line.text} />);
}

/** "Aluno cadastrado", no dia do cadastro: o que entrou e só o que falta. Recebe o foco quando a página abre. */
export function EnrollmentReceipt({ summary }: { summary: EnrollmentSummary }) {
  const readOnly = useAcademyReadOnly();
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const lines = useLines();
  useEffect(() => focusReply(ref.current), []);
  const warning = <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />;
  // Com algo que não entrou, o verde diria que deu tudo certo.
  const lost = summary.failed.length > 0;
  const closing = [
    ...(summary.complete ? ["Não falta nada."] : []),
    ...lines([...summary.notes, ...(summary.next ? [summary.next] : [])]),
  ];
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      data-enrollment-receipt
      className={cn(
        "grid gap-4 rounded-2xl px-4 py-4 sm:px-5",
        lost ? "bg-warning-soft" : "bg-success-soft",
      )}
    >
      <h2 id={titleId} className="flex items-center gap-2 text-lg font-extrabold">
        <UserCheck
          className={cn("size-5 shrink-0", lost ? "text-warning" : "text-success")}
          aria-hidden
        />
        Aluno cadastrado
      </h2>
      <Lines
        title="Entrou"
        icon={<CircleCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />}
      >
        {summary.entered}
      </Lines>
      <Lines title="Não entrou" icon={warning}>
        {lines(summary.failed)}
      </Lines>
      <Lines title="Falta" icon={warning}>
        {lines(summary.missing)}
      </Lines>
      {closing.length > 0 ? (
        <div className="grid gap-2 text-sm">
          {closing.map((line, i) => (
            <p key={i} className="wrap-anywhere">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {readOnly ? null : (
        <Button asChild variant="outline" className="h-11 w-fit rounded-full px-4">
          <Link href={summary.another}>
            <UserPlus aria-hidden />
            Cadastrar outro aluno
          </Link>
        </Button>
      )}
    </section>
  );
}

/** O Ativo a quem falta turma ou plano, até alguém resolver. */
export function ActiveNotice({ summary }: { summary: ActiveSummary }) {
  const readOnly = useAcademyReadOnly();
  const lines = useLines();
  return (
    <section
      aria-label="O que falta ao aluno"
      data-active-notice
      className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
    >
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="grid min-w-0 gap-2">
        <p className="font-bold">{readOnly ? "Está como Ativo." : "Está como Ativo, mas falta:"}</p>
        <ul className="grid list-disc gap-2 pl-5">
          {lines(summary.missing).map((line, i) => (
            <li key={i} className="wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
        {lines(summary.notes).map((note, i) => (
          <p key={i}>{note}</p>
        ))}
      </div>
    </section>
  );
}

/** "Está como Experimental": o que fazer se ele já se matriculou, para quem está lendo. */
export function ExperimentalNotice({ summary }: { summary: ExperimentalSummary }) {
  const readOnly = useAcademyReadOnly();
  const notes = useLines()(summary.notes);
  return (
    <section
      aria-label="Aluno Experimental"
      data-experimental-notice
      className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
    >
      <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="grid min-w-0 gap-2">
        <p className="font-bold">{summary.fact}</p>
        {readOnly ? null : summary.ask ? (
          <p className="wrap-anywhere">
            Já se matriculou? <Text parts={summary.ask} />
          </p>
        ) : (
          <div>
            <p>Já se matriculou? Falta:</p>
            <ul className="list-disc pl-5">
              {summary.steps.map((s) => (
                <li key={s.href}>
                  <a
                    href={s.href}
                    className="focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
                  >
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notes.map((note, i) => (
          <p key={i}>{note}</p>
        ))}
      </div>
    </section>
  );
}
