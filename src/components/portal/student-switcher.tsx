"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { cn } from "@/lib/utils";

import { portalPillClass, portalPillState } from "./portal-tabs";
import { pickStudent, readStudentParam, STUDENT_PARAM } from "./view";

export type SwitcherStudent = { studentId: string; fullName: string };

/**
 * Seletor dos filhos do responsável, em pílulas acima das abas. Trocar de filho mantém a aba aberta
 * e só muda o `?aluno=`; o banco confere de novo se a conta vê aquele aluno. Só aparece com dois
 * ou mais filhos.
 */
export function StudentSwitcher({ students }: { students: readonly SwitcherStudent[] }) {
  const pathname = usePathname();
  const requested = readStudentParam(useSearchParams().get(STUDENT_PARAM));
  const current = pickStudent(students, requested);
  if (students.length < 2) return null;
  return (
    <nav aria-label="Escolher aluno" className="min-w-0">
      <ul className="flex snap-x [scrollbar-width:none] gap-2 overflow-x-auto overscroll-x-contain py-0.5 [&::-webkit-scrollbar]:hidden">
        {students.map((student) => {
          const active = current?.studentId === student.studentId;
          return (
            <li key={student.studentId} className="shrink-0">
              <Link
                href={`${pathname}?${STUDENT_PARAM}=${encodeURIComponent(student.studentId)}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  portalPillClass,
                  "pl-1.5",
                  active
                    ? portalPillState(true)
                    : "border-border/80 bg-card text-foreground hover:bg-muted border font-semibold",
                )}
              >
                <InitialsAvatar
                  name={student.fullName}
                  tone={active ? "muted" : "brand"}
                  className="size-8 text-xs"
                />
                <span className="max-w-[14rem] truncate">{student.fullName}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
