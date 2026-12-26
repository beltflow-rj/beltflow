import { HandCoins } from "lucide-react";
import Link from "next/link";

import { StatIcon } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { receivedPath, receivePath } from "@/lib/finance/paths";

/** O atalho da Visão geral para o professor que registra pagamentos. Sem valor nenhum. */
export function ReceiveShortcut({ slug }: { slug: string }) {
  return (
    <section
      aria-labelledby="receive-shortcut"
      className="bg-card shadow-card ring-foreground/[0.06] flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-(--radius-card) p-4 ring-1 sm:px-6"
    >
      <StatIcon tone="orange">
        <HandCoins />
      </StatIcon>
      <h2 id="receive-shortcut" className="min-w-0 flex-1 text-lg leading-tight font-bold">
        Alguém pagou a mensalidade?
      </h2>
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
        <Button asChild className="h-12 rounded-full px-5">
          <Link href={receivePath(slug)}>
            <HandCoins aria-hidden />
            Receber
          </Link>
        </Button>
        <Button asChild variant="ghost" className="h-12 rounded-full px-4">
          <Link href={receivedPath(slug)}>Recebi hoje</Link>
        </Button>
      </div>
    </section>
  );
}
