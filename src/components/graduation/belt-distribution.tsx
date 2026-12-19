import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { StudentCard } from "@/lib/graduation/domain";
import { BELTS, type BeltColor } from "@/lib/students/domain";

// "Alunos por faixa" da tela Graduações (design v2, ref-v2-01): quantos alunos das listas (ativos,
// experimentais e afastados, como a elegibilidade devolve) estão em cada faixa CONFIRMADA. Os
// números vêm só do banco; quem ainda não tem faixa confirmada aparece numa linha à parte.

export type BeltCount = { belt: BeltColor; label: string; color: string; count: number };

/** Contagem por faixa confirmada, na ordem do sistema de faixas, só as que têm alunos. */
export function beltDistribution(cards: readonly StudentCard[]): {
  rows: BeltCount[];
  total: number;
  unconfirmed: number;
} {
  const counts = new Map<BeltColor, number>();
  let unconfirmed = 0;
  for (const card of cards) {
    const belt = card.steps.find((s) => s.belt)?.belt ?? null;
    if (belt) counts.set(belt, (counts.get(belt) ?? 0) + 1);
    else unconfirmed += 1;
  }
  const rows = BELTS.filter((b) => (counts.get(b.value) ?? 0) > 0).map((b) => ({
    belt: b.value,
    label: b.label,
    color: b.colors[0],
    count: counts.get(b.value) ?? 0,
  }));
  return { rows, total: cards.length, unconfirmed };
}

function studentsText(n: number): string {
  return n === 1 ? "1 aluno" : `${n} alunos`;
}

export function BeltDistributionCard({
  cards,
  className,
}: {
  cards: readonly StudentCard[];
  className?: string;
}) {
  const { rows, total, unconfirmed } = beltDistribution(cards);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card className={className}>
      <CardHeader className="grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-6 pt-1 sm:px-8 sm:pt-3">
        <CardTitle>
          <h2 className="text-xl font-extrabold tracking-[-0.02em] sm:text-2xl">Alunos por faixa</h2>
        </CardTitle>
        <p className="text-muted-foreground text-sm tabular-nums">{studentsText(total)}</p>
        <CardDescription className="col-span-2">
          Faixa confirmada dos alunos ativos, experimentais e afastados.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-6 pb-2 sm:px-8 sm:pb-4">
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum aluno com faixa confirmada ainda.</p>
        ) : (
          <dl className="grid gap-3.5">
            {rows.map((row) => (
              <div
                key={row.belt}
                className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.5rem] items-center gap-3"
              >
                <dt className="flex min-w-0 items-center gap-2 text-sm">
                  <span
                    aria-hidden
                    className="border-foreground/70 size-2.5 shrink-0 rounded-full border"
                    style={{ background: row.color }}
                  />
                  <span className="truncate" title={row.label}>
                    {row.label}
                  </span>
                </dt>
                <dd className="contents">
                  <span aria-hidden className="bg-muted h-2 overflow-hidden rounded-full">
                    <span
                      className="border-foreground/30 block h-full rounded-full border"
                      style={{
                        width: `${Math.max(4, (row.count / max) * 100)}%`,
                        background: row.color,
                      }}
                    />
                  </span>
                  <span className="text-right text-base font-bold tabular-nums">{row.count}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {unconfirmed > 0 ? (
          <p className="text-muted-foreground mt-4 text-sm">
            {unconfirmed === 1
              ? "1 aluno com faixa a confirmar."
              : `${unconfirmed} alunos com faixa a confirmar.`}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
