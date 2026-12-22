import { ArrowLeft, Info, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { translateDbError } from "@/lib/errors";
import { approverProfileHelp } from "@/lib/graduation/approval";
import { APPROVER_WARNING_TEXT, type ApproverWarning } from "@/lib/graduation/domain";
import type { AcademyRole } from "@/lib/permissions/roles";
import { cn } from "@/lib/utils";

// Peças das telas "Aprovar graduação", "Confirmar faixa atual" e "Conferir faixas" (Sprint 04 e 10d;
// visual do design v2).
// Sem estado: servem ao servidor e ao cliente.

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

/**
 * Cabeçalho das telas do aluno na graduação (design v2): o caminho de volta, o título grande da
 * página (h1) e o aluno com as iniciais, o nome em destaque e a matrícula com a idade.
 */
export function StudentPageHeader({
  backHref,
  backLabel = "Ficha do aluno",
  title,
  name,
  meta,
}: {
  backHref: string;
  backLabel?: string;
  title: string;
  name: string;
  meta: string;
}) {
  return (
    <div className="grid gap-3">
      <BackLink href={backHref}>{backLabel}</BackLink>
      <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
        {title}
      </h1>
      <div className="flex min-w-0 items-center gap-3">
        <InitialsAvatar name={name} className="size-11" />
        <div className="grid min-w-0">
          <p className="text-base font-bold break-words">{name}</p>
          <p className="text-muted-foreground text-sm tabular-nums">{meta}</p>
        </div>
      </div>
    </div>
  );
}

/** Aviso com ícone + texto (nunca só cor). */
export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-2xl px-4 py-3 text-sm sm:px-5",
        tone === "info" ? "bg-info-soft" : "bg-warning-soft",
        className,
      )}
    >
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <div className="grid min-w-0 gap-1">{children}</div>
    </div>
  );
}

/** Sem ficha de professor ativa e com faixa, ninguém aprova (D-S4-14): o aviso e o caminho. */
export function ApproverProfileNotice({ slug, role }: { slug: string; role: AcademyRole }) {
  return (
    <>
      <Notice tone="warning">
        <p>{translateDbError({ message: "approver_profile_required" })}</p>
        <p>{approverProfileHelp(role)}</p>
      </Notice>
      <Button asChild variant="outline" className="h-11 w-fit rounded-full px-5">
        <Link href={`/app/${slug}/instructors`}>
          <Users aria-hidden />
          Professores
        </Link>
      </Button>
    </>
  );
}

/** Avisos do aprovador (regra 15): não bloqueiam. */
export function ApproverWarnings({ warnings }: { warnings: readonly ApproverWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <Notice tone="warning">
      {warnings.map((w) => (
        <p key={w}>{APPROVER_WARNING_TEXT[w]}</p>
      ))}
    </Notice>
  );
}
