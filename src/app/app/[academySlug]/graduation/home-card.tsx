import { Award, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { StatIcon } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getEligibility } from "@/lib/data/graduation";
import { groupByStudent, listCounts } from "@/lib/graduation/domain";
import { homeGraduationLines } from "@/lib/graduation/list-view";
import { graduationPath } from "@/lib/graduation/paths";
import { loadSection } from "@/lib/sections";

// Card "Graduação" do início (dono, admin e professor). Carrega sozinho (Suspense no início) e
// falha sozinho (loadSection): o resto do início continua aparecendo.

function GraduationCardShell({ children }: { children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex items-center gap-3">
        <StatIcon tone="purple">
          <Award />
        </StatIcon>
        <CardTitle>
          <h2 className="text-lg font-bold">Graduação</h2>
        </CardTitle>
      </CardHeader>
      {children}
    </Card>
  );
}

export async function GraduationHomeCard({ academyId, slug }: { academyId: string; slug: string }) {
  const result = await loadSection(getEligibility(academyId));
  if (!result.ok) {
    return (
      <GraduationCardShell>
        <CardContent className="grid gap-3">
          <p className="text-muted-foreground flex items-start gap-2 text-sm">
            <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Não foi possível carregar a graduação agora. Recarregue a página para tentar de novo.
            </span>
          </p>
          <div>
            <Button asChild variant="outline" className="h-11 px-4">
              <Link href={graduationPath(slug)}>Ver graduação</Link>
            </Button>
          </div>
        </CardContent>
      </GraduationCardShell>
    );
  }

  const lines = homeGraduationLines(listCounts(groupByStudent(result.value)), slug);
  return (
    <GraduationCardShell>
      <CardContent className="grid gap-3">
        <ul className="grid gap-1.5 text-sm">
          {lines.map((line) => (
            <li
              key={line.key}
              className={line.key === "ready" ? "text-base font-semibold" : undefined}
            >
              {line.href ? (
                <Link
                  href={line.href}
                  className="text-primary inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  {line.text}
                </Link>
              ) : (
                line.text
              )}
            </li>
          ))}
        </ul>
        <div>
          <Button asChild variant="outline" className="h-11 px-4">
            <Link href={graduationPath(slug)}>Ver graduação</Link>
          </Button>
        </div>
      </CardContent>
    </GraduationCardShell>
  );
}

/** Enquanto o card carrega (Suspense): o mesmo título, sem números inventados. */
export function GraduationHomeCardLoading() {
  return (
    <GraduationCardShell>
      <CardContent>
        <p className="text-muted-foreground text-sm" role="status">
          Carregando a graduação…
        </p>
      </CardContent>
    </GraduationCardShell>
  );
}
