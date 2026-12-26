import {
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  RotateCcw,
} from "lucide-react";
import type { ReactNode } from "react";

import { formatDateBR, formatDateTimeBR } from "@/lib/students/domain";

import {
  ALERT_CHANNEL_LABELS,
  ALERT_OUTCOME_LABELS,
  type AlertEventKind,
  type AlertHistoryEntry,
  DISMISS_REASON_LABELS,
} from "@/lib/actions/domain";

/** Um rótulo da lista, ou o valor como veio (gravado por outra via). */
function labelOf(labels: Record<string, string>, value: string | null): string | null {
  if (!value) return null;
  return labels[value] ?? value;
}

const ICONS: Record<AlertEventKind, ReactNode> = {
  opened: <BellRing />,
  action: <MessageSquare />,
  snooze: <CalendarClock />,
  dismiss: <BellOff />,
  auto_close: <CheckCircle2 />,
  reopen: <RotateCcw />,
};

/** A prova do fechamento automático, em palavras (o tipo que o banco gravou). */
export function evidenceText(evidence: AlertHistoryEntry["evidence"]): string {
  switch (evidence?.type) {
    case "attendance":
      return "veio uma presença na chamada";
    case "payment":
      return "a mensalidade foi paga";
    case "invoice":
      return "a mensalidade mudou de situação";
    case "certificate":
      return "o certificado foi emitido";
    case "graduation":
      return "a graduação mudou";
    case "lead":
    case "lead_event":
      return "o interessado saiu de novo";
    case "student":
    case "student_status":
      return "a situação do aluno mudou";
    case "class":
      return "a frequência da turma voltou ao limite";
    default:
      return "a situação mudou";
  }
}

/** O motivo do fechamento automático em palavras (close_reason), quando diz mais que a prova. */
const CLOSE_REASON_TEXT: Record<string, string> = {
  attendance: "veio uma presença na chamada",
  attendance_corrected: "a chamada foi corrigida",
  student_status: "a situação do aluno mudou",
  payment: "a mensalidade foi paga",
  invoice_cancelled: "a mensalidade foi cancelada",
  lead_stage: "o interessado foi atendido",
  lead_removed: "o interessado saiu da lista",
  graduated: "o aluno foi graduado",
  not_eligible: "o aluno deixou de cumprir os critérios",
  certificate_issued: "o certificado foi emitido",
  graduation_voided: "a graduação foi anulada",
  not_certifiable: "a graduação não pede certificado",
  class_recovered: "a frequência da turma voltou ao limite",
  class_archived: "a turma foi arquivada",
  planned_absence: "a ausência foi combinada",
  no_class_days: "não houve aula nesses dias",
};

/** A frase de cada evento, sem repetir o nome de quem fez (vai na linha de baixo). */
export function eventText(event: AlertHistoryEntry): string {
  switch (event.kind) {
    case "opened":
      return "Aviso aberto pelo app.";
    case "action": {
      const channel = labelOf(ALERT_CHANNEL_LABELS, event.channel);
      // "Sim, mandei" depois de abrir o WhatsApp (revisão da 08a, UX-12).
      if ((event.outcome as string | null) === "message_sent") {
        return channel ? `Mensagem enviada pelo ${channel}.` : "Mensagem enviada.";
      }
      const outcome = labelOf(ALERT_OUTCOME_LABELS, event.outcome);
      return [channel ? `Contato por ${channel}` : "Contato registrado", outcome]
        .filter(Boolean)
        .join(": ")
        .concat(".");
    }
    case "snooze":
      return event.snoozedUntil
        ? `Lembrar em ${formatDateBR(event.snoozedUntil)}.`
        : "Lembrar depois.";
    case "dismiss": {
      const reason = labelOf(DISMISS_REASON_LABELS, event.reason);
      return reason ? `Dispensado: ${reason}.` : "Dispensado.";
    }
    case "auto_close": {
      const reason =
        event.closeReason && Object.hasOwn(CLOSE_REASON_TEXT, event.closeReason)
          ? CLOSE_REASON_TEXT[event.closeReason]
          : undefined;
      return `Fechou sozinho: ${reason ?? evidenceText(event.evidence)}.`;
    }
    case "reopen":
      return "Voltou para a lista.";
    default:
      return "Registro do aviso.";
  }
}

/**
 * Histórico do aviso (plano, seção 3.5): quem abriu, cada ação, silêncio e fechamento, do mais
 * antigo ao mais novo. "O app" quando foi o sistema (actor nulo).
 */
export function AlertHistory({
  events,
  timeZone,
}: {
  events: readonly AlertHistoryEntry[];
  timeZone: string;
}) {
  if (events.length === 0) {
    return <p className="text-muted-foreground text-sm">Nada registrado ainda.</p>;
  }
  return (
    <ol className="grid gap-0">
      {events.map((event, i) => (
        <li key={event.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3">
          <div className="flex flex-col items-center">
            <span className="bg-brand-soft text-brand grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4">
              {ICONS[event.kind] ?? <MessageSquare />}
            </span>
            {i < events.length - 1 ? <span className="bg-border w-px flex-1" aria-hidden /> : null}
          </div>
          <div className="grid gap-0.5 pb-5">
            <p className="text-sm font-semibold">{eventText(event)}</p>
            {event.note ? <p className="text-sm text-pretty break-words">“{event.note}”</p> : null}
            <p className="text-muted-foreground text-xs">
              {event.actorName ?? "O app"}, {formatDateTimeBR(event.createdAt, timeZone)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
