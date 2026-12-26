"use client";

import { createContext, use } from "react";

import type { AlertReply } from "@/lib/actions/domain";
import type { ActionState } from "@/lib/forms";

import type { AlertActionsProps } from "./alert-actions";

/** A resposta de um aviso, com o que falta para escolher outro prazo depois que o cartão saiu da tela. */
export type AlertReport = Pick<
  AlertActionsProps,
  "who" | "snooze" | "snoozeOptions" | "snoozeRange"
> & {
  id: string;
  state: ActionState<AlertReply>;
};

export const AlertReportContext = createContext<(report: AlertReport) => void>(() => {});

/** Guarda a resposta de um aviso no AlertReplies da tela, para ela não sumir junto com o cartão. */
export const useReportAlert = () => use(AlertReportContext);
