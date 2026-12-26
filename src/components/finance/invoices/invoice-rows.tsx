"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { ReportRowProvider, useRowResult } from "@/components/app/row-results";
import { FormMessage } from "@/components/forms/form-parts";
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

/**
 * As linhas da lista. Paga em "A receber" ou cancelada, a linha sai com a resposta: ela fica no lugar da linha, onde a
 * pessoa estava olhando, e recebe o foco. Sem mais nenhuma linha, em cima do aviso de lista vazia.
 */
export function InvoiceRows({
  slug,
  rows,
  empty,
}: {
  slug: string;
  rows: readonly { id: string; node: ReactNode }[];
  /** O que aparece sem nenhuma linha. */
  empty: ReactNode;
}) {
  const { report, shown, index, ref } = useRowResult(rows.map((row) => row.id));
  const reply = shown ? (
    <div ref={ref} tabIndex={-1} className="rounded-lg">
      <FormMessage state={shown} />
      <StopChargingLink slug={slug} state={shown as ActionState<CancelResult>} />
    </div>
  ) : null;
  const items: ReactNode[] = rows.map(({ id, node }) => <Fragment key={id}>{node}</Fragment>);
  if (reply)
    items.splice(
      index,
      0,
      <li key="reply" className="px-4 py-4 sm:px-6">
        {reply}
      </li>,
    );
  return (
    <ReportRowProvider value={report}>
      {rows.length > 0 ? (
        <ul data-list-result className="grid min-w-0 divide-y border-t">
          {items}
        </ul>
      ) : (
        <>
          {reply ? <div className="mx-4 mb-4 sm:mx-6">{reply}</div> : null}
          {empty}
        </>
      )}
    </ReportRowProvider>
  );
}
