import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { receivedPath, receivePath } from "@/lib/finance/paths";
import { cn } from "@/lib/utils";

/** As duas telas de quem recebe: dar baixa e acertar com a academia. */
export function ReceiveNav({ slug, current }: { slug: string; current: "receive" | "received" }) {
  const items = [
    { key: "receive", href: receivePath(slug), label: "Receber" },
    { key: "received", href: receivedPath(slug), label: "Recebi hoje" },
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
