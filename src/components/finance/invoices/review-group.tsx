import { ChevronDown, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { studentPath } from "@/lib/classes/paths";
import type { GenerationStudent } from "@/lib/finance/domain";
import { cn } from "@/lib/utils";

import type { ReviewGroupText } from "./view";

/** Quantos nomes aparecem de saída; os demais abrem no toque. */
const NAMES_SHOWN = 10;

const TONES = {
  warning: { box: "bg-warning-soft", icon: "text-warning" },
  info: { box: "bg-info-soft", icon: "text-info" },
} as const;

/** Um link de 44 px por aluno, para as mensalidades na ficha: aqui a pessoa abre um por um. */
function Names({ slug, students }: { slug: string; students: readonly GenerationStudent[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5">
      {students.map((s) => (
        <li key={s.id} className="min-w-0">
          <Link
            href={`${studentPath(slug, s.id)}#mensalidades`}
            className="inline-flex min-h-11 items-center py-1.5 font-semibold wrap-anywhere underline underline-offset-4"
          >
            {s.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Um grupo de alunos para conferir antes de gerar as mensalidades: quem é, por quê e o que fazer. Sem
 * ninguém, não aparece. Na academia suspensa ou encerrada, só o porquê: ninguém muda plano nela.
 */
export function ReviewGroup({
  slug,
  title,
  icon: Icon,
  tone,
  text,
  students,
}: {
  slug: string;
  title: string;
  icon: LucideIcon;
  tone: keyof typeof TONES;
  text: ReviewGroupText;
  /** Por nome. */
  students: readonly GenerationStudent[];
}) {
  const titleId = useId();
  if (students.length === 0) return null;
  const rest = students.slice(NAMES_SHOWN);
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
        <Names slug={slug} students={students.slice(0, NAMES_SHOWN)} />
        {rest.length > 0 ? (
          <details className="group/rest">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 font-semibold [&::-webkit-details-marker]:hidden">
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/rest:rotate-180 motion-reduce:transition-none"
              />
              {rest.length === 1 ? "Mais 1 aluno" : `Mais ${rest.length} alunos`}
            </summary>
            <Names slug={slug} students={rest} />
          </details>
        ) : null}
      </div>
    </div>
  );
}
