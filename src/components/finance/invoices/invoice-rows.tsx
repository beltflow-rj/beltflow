"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { RowResults } from "@/components/app/row-results";
import { Button } from "@/components/ui/button";
import type { CancelResult } from "@/lib/finance/form-data";
import { stopChargingPath } from "@/lib/finance/paths";
import type { ActionState } from "@/lib/forms";

/** Depois de cancelar a mensalidade de quem parou: a ficha dele, no plano que ainda cobra. */
export function StopChargingLink({
  slug,
  state,
}: {
  slug: string;
  state: ActionState<CancelResult>;
}) {
  const studentId = state.data?.stopStudentId;
  if (!studentId) return null;
  return (
    <Button
      asChild
      variant="outline"
      className="mt-2 h-auto min-h-11 rounded-full px-5 py-2 whitespace-normal"
    >
      <Link href={stopChargingPath(slug, studentId)}>
        Parar as próximas mensalidades
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

/** As linhas da lista, com a resposta da que saiu dela (cancelada em "A receber"). */
export function InvoiceRows({
  slug,
  present,
  children,
}: {
  slug: string;
  present: readonly string[];
  children: ReactNode;
}) {
  return (
    <RowResults
      present={present}
      className="mx-4 mb-4 sm:mx-6"
      after={(state) => <StopChargingLink slug={slug} state={state as ActionState<CancelResult>} />}
    >
      {children}
    </RowResults>
  );
}
