import { ClipboardList, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { Button } from "@/components/ui/button";
import type { SectionResult } from "@/lib/sections";

import { toCompletePath, toCompleteText } from "./to-complete";

/**
 * O aviso da Visão geral (dono e administrador): quantos alunos Ativos estão sem turma ou, só para o dono, sem plano,
 * e quantos menores estão sem responsável legal. Quem o professor matricula fica sem plano até alguém ligar um. Sem ninguém, não aparece; na academia suspensa também
 * não, porque o banco recusa a matrícula. A contagem que falhou diz isso, em vez de virar "falta" ou "ninguém".
 */
export function ToCompleteNotice({
  slug,
  result,
  plan,
}: {
  slug: string;
  /** countToComplete; null para o papel que não vê. */
  result: SectionResult<number> | null;
  /** Quem vê fica sabendo de plano (o dono). */
  plan: boolean;
}) {
  if (!result || (result.ok && result.value === 0)) return null;
  if (!result.ok)
    return (
      <WritableOnly>
        <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível ver agora se há alunos para completar. Recarregue a página para tentar
            de novo.
          </span>
        </p>
      </WritableOnly>
    );
  const one = result.value === 1;
  return (
    <WritableOnly>
      <div
        role="status"
        className="bg-warning-soft/70 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
      >
        <p className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-sm">
          <ClipboardList className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="text-pretty">
            <strong className="font-bold">
              {one ? "1 aluno" : `${result.value} alunos`} para completar:
            </strong>{" "}
            {toCompleteText(plan)}.
          </span>
        </p>
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={toCompletePath(slug)}>{one ? "Ver quem é" : "Ver quem são"}</Link>
        </Button>
      </div>
    </WritableOnly>
  );
}
