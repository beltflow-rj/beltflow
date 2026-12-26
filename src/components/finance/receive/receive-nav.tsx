import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { overduePath, receivedPath, receivePath } from "@/lib/finance/paths";
import { cn } from "@/lib/utils";

/** As telas de quem recebe: dar baixa, acertar com a academia e ver quem atrasou. */
export function ReceiveNav({
  slug,
  current,
}: {
  slug: string;
  current: "receive" | "received" | "overdue";
}) {
  const items = [
    { key: "receive", href: receivePath(slug), label: "Receber" },
    { key: "received", href: receivedPath(slug), label: "Recebi hoje" },
    { key: "overdue", href: overduePath(slug), label: "Quem atrasou" },
  ] as const;
  return (
    <nav aria-label="Receber pagamentos" className="flex flex-wrap gap-2">
      {items.map(({ key, href, label }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-150",
            key === current
              ? "bg-brand text-primary-foreground"
              : "bg-muted/70 text-foreground hover:bg-brand-soft",
          )}
        >
          {label}
          <LinkPending />
        </Link>
      ))}
    </nav>
  );
}
