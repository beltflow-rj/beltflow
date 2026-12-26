import { CalendarOff } from "lucide-react";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { noClassPath } from "@/lib/days/domain";
import { cn } from "@/lib/utils";

/** O caminho para os dias sem aula, em Turmas e em Frequência. O nome diz se quem vê registra ou só consulta. */
export function NoClassLink({
  slug,
  canManage,
  className,
}: {
  slug: string;
  canManage: boolean;
  className?: string;
}) {
  return (
    <Link
      href={noClassPath(slug)}
      className={cn(
        "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center gap-2 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3",
        className,
      )}
    >
      <CalendarOff className="size-4" aria-hidden />
      {canManage ? "Feriado ou recesso? Dias sem aula" : "Dias sem aula"}
      <LinkPending />
    </Link>
  );
}
