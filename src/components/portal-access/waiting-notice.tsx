import { ShieldQuestion, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { Button } from "@/components/ui/button";
import type { SectionResult } from "@/lib/sections";
import { portalInvitesPath } from "@/lib/students/portal-people";

/**
 * O aviso da Visão geral (dono e administrador): quem já entrou no portal e espera a conferência do vínculo. Sem ninguém,
 * não aparece; na academia suspensa também não, porque o banco recusa a conferência. A contagem que falhou diz isso, em
 * vez de parecer que não há ninguém.
 */
export function PortalWaitingNotice({
  slug,
  result,
}: {
  slug: string;
  /** countGuardiansWaiting; null para o papel que não confere. */
  result: SectionResult<number> | null;
}) {
  if (!result || (result.ok && result.value === 0)) return null;
  if (!result.ok)
    return (
      <WritableOnly>
        <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível ver agora se algum responsável espera a conferência do vínculo.
            Recarregue a página para tentar de novo.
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
          <ShieldQuestion className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="text-pretty">
            <strong className="font-bold">
              {one
                ? "1 responsável já entrou no portal"
                : `${result.value} responsáveis já entraram no portal`}
            </strong>{" "}
            e {one ? "espera" : "esperam"} você conferir o vínculo.
          </span>
        </p>
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={portalInvitesPath(slug)}>Conferir agora</Link>
        </Button>
      </div>
    </WritableOnly>
  );
}
