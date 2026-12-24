"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { cn } from "@/lib/utils";

import { portalPillClass } from "./portal-tabs";
import { useRevealActive } from "./use-reveal-active";
import { firstName, pickStudent, readStudentParam, STUDENT_PARAM } from "./view";

export type SwitcherStudent = {
  studentId: string;
  fullName: string;
  /** "self": a própria conta; "guardian": um filho. */
  relation: "self" | "guardian";
};

/** Rótulo visível antes do seletor: de quem são os dados das abas. */
const LABEL = "Acompanhando:";

/** Nome curto da pílula: o primeiro nome (o nome inteiro vai no `title` e no nome acessível). */
function shortName(fullName: string): string {
  return firstName(fullName) || fullName;
}

/**
 * Seletor dos filhos do responsável, acima das abas, com o rótulo "Acompanhando:". As pílulas
 * mostram o primeiro nome; o filho escolhido fica em azul bem claro com contorno (diferente da aba
 * aberta, azul-marinho cheio). Trocar de filho mantém a aba aberta e só muda o `?aluno=`; o banco
 * confere de novo se a conta vê aquele aluno. Com um filho só, o rótulo e o nome, sem pílulas; para
 * o próprio aluno, nada.
 */
export function StudentSwitcher({ students }: { students: readonly SwitcherStudent[] }) {
  const pathname = usePathname();
  const requested = readStudentParam(useSearchParams().get(STUDENT_PARAM));
  const current = pickStudent(students, requested);
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  useRevealActive(listRef, activeRef, current?.studentId);

  if (students.length === 0) return null;
  if (students.length === 1) {
    const only = students[0]!;
    if (only.relation !== "guardian") return null;
    return (
      <p className="text-muted-foreground flex min-w-0 items-center gap-2 text-[0.9375rem]">
        <span className="shrink-0 font-semibold">{LABEL}</span>
        <span className="text-foreground truncate font-bold" title={only.fullName}>
          {only.fullName}
        </span>
      </p>
    );
  }

  return (
    <nav aria-label="Escolher aluno" className="flex min-w-0 items-center gap-2">
      <span className="text-muted-foreground shrink-0 text-[0.9375rem] font-semibold" aria-hidden>
        {LABEL}
      </span>
      <ul
        ref={listRef}
        className="relative flex min-w-0 snap-x scroll-px-0.5 [scrollbar-width:none] gap-2 overflow-x-auto overscroll-x-contain px-0.5 py-0.5 [&::-webkit-scrollbar]:hidden"
      >
        {students.map((student) => {
          const active = current?.studentId === student.studentId;
          return (
            <li key={student.studentId} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={`${pathname}?${STUDENT_PARAM}=${encodeURIComponent(student.studentId)}`}
                aria-current={active ? "page" : undefined}
                title={student.fullName}
                className={cn(
                  portalPillClass,
                  "border pl-1.5",
                  active
                    ? "border-sidebar-active-border bg-sidebar-active text-sidebar-active-foreground font-bold"
                    : "border-border/80 bg-card text-foreground hover:bg-muted font-semibold",
                )}
              >
                <InitialsAvatar name={student.fullName} tone="brand" className="size-8 text-xs" />
                <span aria-hidden>{shortName(student.fullName)}</span>
                <span className="sr-only">{student.fullName}</span>
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
