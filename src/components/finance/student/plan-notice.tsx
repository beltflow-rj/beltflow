import Link from "next/link";

import { competenceMonth, formatCompetence } from "@/lib/finance/domain";
import { financePath } from "@/lib/finance/paths";

import type { NoticeText } from "./view";

/** O aviso sobre o plano, com o link para o mês da mensalidade que ele manda cancelar primeiro. */
export function PlanNotice({ slug, text }: { slug: string; text: NoticeText }) {
  return text.map((part) =>
    typeof part === "string" ? (
      part
    ) : (
      <Link
        key={part.month}
        href={financePath(slug, competenceMonth(part.month))}
        // 44 px de toque sem abrir espaço entre as linhas.
        className="-my-3 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
      >
        {formatCompetence(part.month)}
      </Link>
    ),
  );
}
