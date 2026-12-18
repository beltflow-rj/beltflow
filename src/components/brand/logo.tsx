import Link from "next/link";

import { cn } from "@/lib/utils";

/** Wordmark conceitual (BELT / FLOW). Não é o logo final — ver docs/DESIGN_SYSTEM.md. */
export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("font-heading text-xl font-bold tracking-tight", className)}
      aria-label="BeltFlow — página inicial"
    >
      <span className="text-foreground">BELT</span>
      <span className="text-brand">FLOW</span>
    </Link>
  );
}
