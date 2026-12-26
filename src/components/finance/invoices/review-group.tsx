import { ChevronDown, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { studentPath } from "@/lib/classes/paths";
import type { GenerationStudent } from "@/lib/finance/domain";
import { cn } from "@/lib/utils";

import { NAMES_LISTED, type ReviewGroupText } from "./view";

const TONES = {
  warning: { box: "bg-warning-soft", icon: "text-warning" },
  info: { box: "bg-info-soft", icon: "text-info" },
} as const;

type NamesProps<T extends GenerationStudent> = {
  slug: string;
  students: readonly T[];
  /** O que vem depois do nome: "entrou há 14 dias". */
  note?: (student: T) => string;
  /** O lugar da ficha que o link abre. */
  section?: "mensalidades" | "top";
};

/** Um link de 44 px por aluno, para a ficha: aqui a pessoa abre um por um. */
export function Names<T extends GenerationStudent>({
  slug,
  students,
  note,
  section = "mensalidades",
}: NamesProps<T>) {
  const anchor = section === "top" ? "" : `#${section}`;
  return (
    <ul className="flex flex-wrap gap-x-5">
      {students.map((s) => (
        <li key={s.id} className="min-w-0">
          <Link
            href={`${studentPath(slug, s.id)}${anchor}`}
            className="inline-flex min-h-11 items-center py-1.5 font-semibold wrap-anywhere underline underline-offset-4"
          >
            {s.name}
          </Link>
          {note ? (
            <>
              {" "}
              <span className="inline-block max-w-full">{note(s)}</span>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Os nomes que só abrem no toque. */
export function MoreNames({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group/rest">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 font-semibold [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/rest:rotate-180 motion-reduce:transition-none"
        />
        {label}
      </summary>
      {children}
    </details>
  );
}

/**
 * Um grupo de alunos para conferir antes de gerar as mensalidades: quem é, por quê e o que fazer. Sem
 * ninguém, não aparece. Na academia suspensa ou encerrada, só o porquê: ninguém muda plano nela.
 */
export function ReviewGroup<T extends GenerationStudent>({
  slug,
  title,
  icon: Icon,
  tone,
  text,
  students,
  note,
  section,
}: NamesProps<T> & {
  title: string;
  icon: LucideIcon;
  tone: keyof typeof TONES;
  text: ReviewGroupText;
}) {
  const titleId = useId();
  if (students.length === 0) return null;
  const rest = students.slice(NAMES_LISTED);
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className={cn("flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm", TONES[tone].box)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", TONES[tone].icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        <h3 id={titleId} className="font-bold">
          {title} ({students.length})
        </h3>
        <p className="mt-0.5 text-pretty">
          {text.reason}
          <WritableOnly> {text.next}</WritableOnly>
        </p>
        <Names
          slug={slug}
          students={students.slice(0, NAMES_LISTED)}
          note={note}
          section={section}
        />
        {rest.length > 0 ? (
          <MoreNames label={rest.length === 1 ? "Mais 1 aluno" : `Mais ${rest.length} alunos`}>
            <Names slug={slug} students={rest} note={note} section={section} />
          </MoreNames>
        ) : null}
      </div>
    </div>
  );
}
