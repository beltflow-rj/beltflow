import { alertSummary, alertTitle, countAlerts } from "@/components/actions/view";
import type { BeltinhoPose } from "@/components/app/beltinho";
import type { AlertItem } from "@/lib/actions/domain";
import { doubtAhead, missedDoubt } from "@/lib/classes/format";
import type { DaySlot } from "@/lib/data/attendance";
import { greetingName } from "@/lib/people";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Cartão de destaque da Visão geral (design v2): a saudação e a ação do momento, só com dados reais
// (as aulas de hoje que o DAL já trouxe para o card "Agenda de hoje" e, desde a Sprint 08a, o aviso
// mais urgente das Ações, que o list_alerts já cortou para o papel). Sem dependência de servidor,
// testado em tests/unit/home-highlight.test.ts. O papel só decide o que a tela oferece: cada ação
// leva a uma página ou formulário que confere tudo de novo no servidor.

export type HomeHighlightAction =
  /** "Abrir chamada" (formulário openSessionAction) desta aula. */
  | { kind: "open"; slot: DaySlot }
  /** Link comum (rótulo e destino). */
  | { kind: "link"; href: string; label: string };

export type HomeHighlight = {
  title: string;
  description: string;
  action: HomeHighlightAction | null;
  /**
   * Atalho discreto ao lado da ação principal (nunca laranja): "Ver mensalidades" para o financeiro
   * com um aviso urgente, para registrar um pagamento em 4 toques (Sprint 10c, A6); e o aviso mais
   * urgente, quando as chamadas de outros dias tomam a frente dele.
   */
  secondary?: { href: string; label: string };
  pose: BeltinhoPose;
};

/** "Oss, mestre Rafael!" para dono e professor; "Oss, Ana!" para admin e financeiro. */
export function homeGreeting(role: AcademyRole, fullName: string): string {
  const name = greetingName(fullName);
  if (role === "owner" || role === "instructor")
    return name ? `Oss, mestre ${name}!` : "Oss, mestre!";
  return name ? `Oss, ${name}!` : "Oss!";
}

const endOf = (slot: Pick<DaySlot, "startsAt" | "durationMinutes">) =>
  new Date(slot.startsAt).getTime() + slot.durationMinutes * 60_000;

type Paths = {
  roll: (sessionId: string) => string;
  attendance: string;
  classes: string;
  students: string;
  finance: string;
  /** Página de um aviso (Sprint 08a). */
  alert: (alertId: string) => string;
};

/** O aviso mais urgente que o papel vê (mostUrgent) e quantos estão abertos. */
export type HomeAlerts = { urgent: AlertItem | null; total: number };

/** "1 chamada de outro dia continua aberta. Feche-a…": o que falta e o que acontece ao fechar. */
function openSessionsText(count: number): string {
  return count === 1
    ? "1 chamada de outro dia continua aberta. Feche-a para a aula contar na frequência: quem ficou sem marcação leva falta."
    : `${count} chamadas de outros dias continuam abertas. Feche-as para as aulas contarem na frequência: quem ficou sem marcação leva falta.`;
}

/** Nenhuma chamada por abrir hoje. Só diz que as aulas já passaram quando todas terminaram. */
function dayDoneText(slots: readonly DaySlot[], nowMs: number): string {
  const one = slots.length === 1;
  const held = slots.filter((slot) => slot.session?.status !== "cancelled");
  if (held.length === 0) {
    return one ? "A aula de hoje foi cancelada." : "As aulas de hoje foram canceladas.";
  }
  if (slots.some((slot) => endOf(slot) > nowMs)) {
    return held.length === 1
      ? "A chamada de hoje já foi feita. Confira como ficou."
      : "As chamadas de hoje já foram feitas. Confira como ficaram.";
  }
  return one
    ? "A aula de hoje já passou. Confira como ficou a chamada."
    : `As ${slots.length} aulas de hoje já passaram. Confira como ficaram as chamadas.`;
}

/**
 * Mensagem do cartão de destaque. Para quem faz a chamada: primeiro uma chamada aberta de hoje
 * (continuar, é trabalho começado); para o dono e o administrador, depois as chamadas de outros
 * dias que ninguém fechou (sem fechar, a falta não nasce, e passadas 48 h o professor não fecha
 * mais); depois o aviso mais urgente das Ações (Sprint 08a), para todos os papéis; depois a próxima
 * aula de hoje (ou a que está acontecendo) para abrir, ou para conferir, se a turma já tem uma
 * chamada que pode ser a dela; sem aula por abrir, as que terminaram sem chamada, ou a frequência do
 * dia; sem aula na grade, as turmas (ou os alunos). O financeiro não faz chamada: sem aviso, o cartão
 * leva às mensalidades.
 */
export function homeHighlight({
  role,
  fullName,
  slots: shown,
  now,
  paths,
  alerts = null,
  openSessions = 0,
  readOnly = false,
}: {
  role: AcademyRole;
  fullName: string;
  slots: readonly DaySlot[];
  now: Date;
  paths: Paths;
  /** Os avisos abertos (null: não carregou, e o cartão segue sem eles). */
  alerts?: HomeAlerts | null;
  /** Quantas chamadas de outros dias seguem abertas (as mesmas de "Chamadas em aberto"). */
  openSessions?: number;
  /** Academia somente leitura: ninguém abre chamada, e o texto não pede. */
  readOnly?: boolean;
}): HomeHighlight {
  const title = homeGreeting(role, fullName);
  // A hora nova de uma aula já respondida não é outra aula.
  const slots = shown.filter((slot) => !slot.sameAs);
  const takesAttendance = can.takeAttendance(role);
  // Só o dono e o administrador fecham a chamada de qualquer dia: o aviso é para eles.
  const openBefore = can.manageClasses(role) ? openSessions : 0;

  const open = takesAttendance
    ? slots.find((slot) => slot.action === "continue" && slot.session)
    : undefined;
  if (open?.session) {
    return {
      title,
      description: `A chamada de ${open.className} das ${open.startTime} está aberta.${
        openBefore > 0 ? ` ${openSessionsText(openBefore)}` : ""
      }`,
      action: { kind: "link", href: paths.roll(open.session.id), label: "Continuar chamada" },
      ...(openBefore > 0
        ? { secondary: { href: paths.attendance, label: "Ver as de outros dias" } }
        : {}),
      pose: "guarda",
    };
  }

  const urgent = alerts?.urgent;
  if (openBefore > 0) {
    const waiting = urgent ? ` Há também ${countAlerts(alerts?.total ?? 1)} nas Ações.` : "";
    return {
      title,
      description: `${openSessionsText(openBefore)}${waiting}`,
      action: { kind: "link", href: paths.attendance, label: "Ver as chamadas" },
      ...(urgent
        ? { secondary: { href: paths.alert(urgent.id), label: "Ver o aviso mais urgente" } }
        : {}),
      pose: "guarda",
    };
  }

  if (urgent) {
    const others = Math.max(0, (alerts?.total ?? 1) - 1);
    return {
      title,
      description: `${alertTitle(urgent)}. ${alertSummary(urgent)}${
        others > 0 ? ` E mais ${countAlerts(others)} nas Ações.` : ""
      }`,
      action: { kind: "link", href: paths.alert(urgent.id), label: "Ver o aviso" },
      // O financeiro não faz chamada: com o aviso na frente, as mensalidades ficam a um toque.
      ...(!takesAttendance && can.seeFinance(role)
        ? { secondary: { href: paths.finance, label: "Ver mensalidades" } }
        : {}),
      pose: "guarda",
    };
  }

  if (!takesAttendance) {
    return {
      title,
      description: can.seeFinance(role)
        ? "As mensalidades do mês, o que entrou e o que falta receber estão no Financeiro."
        : "As aulas de hoje e a frequência da academia estão na Frequência.",
      action: can.seeFinance(role)
        ? { kind: "link", href: paths.finance, label: "Ver mensalidades" }
        : { kind: "link", href: paths.attendance, label: "Ver a frequência" },
      pose: "oss",
    };
  }

  const nowMs = now.getTime();
  const next = slots.find((slot) => slot.action === "open" && endOf(slot) > nowMs);
  if (next) {
    const started = new Date(next.startsAt).getTime() <= nowMs;
    const what = started
      ? `${next.className} está acontecendo agora, até as ${next.endTime}`
      : `${next.className} começa às ${next.startTime}`;
    const doubt = doubtAhead(what, [next]);
    if (doubt) {
      return {
        title,
        description: readOnly ? doubt.text : `${doubt.text} Confira${doubt.check} antes de abrir.`,
        action: { kind: "link", href: paths.attendance, label: "Ver a frequência" },
        pose: "guarda",
      };
    }
    return {
      title,
      description: `${what}.`,
      action: { kind: "open", slot: next },
      pose: "guarda",
    };
  }

  // Sem próxima, as que ainda dá para abrir já terminaram: ninguém fez a chamada delas.
  const missed = slots.filter((slot) => slot.action === "open");
  const [firstMissed] = missed;
  if (firstMissed) {
    const one = missed.length === 1;
    const doubt = missedDoubt(missed);
    const what = one
      ? (doubt?.text ??
        `A aula de ${firstMissed.className} das ${firstMissed.startTime} ficou sem chamada.`)
      : `${missed.length} aulas de hoje ficaram sem chamada.${doubt ? ` ${doubt.text}` : ""}`;
    const ask = doubt
      ? `Confira${doubt.check} antes de abrir.`
      : `${one ? "Abra a chamada" : "Abra as chamadas"} para registrar quem treinou.`;
    return {
      title,
      description: readOnly ? what : `${what} ${ask}`,
      action: { kind: "link", href: paths.attendance, label: "Ver a frequência" },
      pose: "guarda",
    };
  }

  if (slots.length > 0) {
    return {
      title,
      description: dayDoneText(slots, nowMs),
      action: { kind: "link", href: paths.attendance, label: "Ver a frequência" },
      pose: "oss",
    };
  }

  return {
    title,
    description: "Nenhuma aula na grade para hoje.",
    action: can.manageClasses(role)
      ? { kind: "link", href: paths.classes, label: "Ver turmas" }
      : { kind: "link", href: paths.students, label: "Ver alunos" },
    pose: "faixa",
  };
}
