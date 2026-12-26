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
   * urgente, quando a chamada, ou as de outros dias, tomam a frente dele.
   */
  secondary?: { href: string; label: string };
  /** O que mais a hora da aula pede, embaixo do botão: a outra aula do mesmo horário e as chamadas que ficaram abertas. */
  note?: string;
  /** É hora de uma aula sem chamada fechada: a página põe o cartão antes dos outros avisos. */
  classTime?: boolean;
  pose: BeltinhoPose;
};

/** "Oss, mestre Rafael!" só para o dono; "Oss, Caio!" para os outros: professor nem sempre é mestre no Jiu-Jitsu. */
export function homeGreeting(role: AcademyRole, fullName: string): string {
  const name = greetingName(fullName);
  if (role === "owner") return name ? `Oss, mestre ${name}!` : "Oss, mestre!";
  return name ? `Oss, ${name}!` : "Oss!";
}

const endOf = (slot: Pick<DaySlot, "startsAt" | "durationMinutes">) =>
  new Date(slot.startsAt).getTime() + slot.durationMinutes * 60_000;

/** A aula é de quem vê, pela ficha de professor dele. Na aula aberta, o professor é quem a deu, também o substituto. */
const isMine = (slot: DaySlot, instructorId: string | null) =>
  instructorId !== null && slot.instructor?.id === instructorId;

/** Quanto antes do começo da aula a chamada já vem na frente (Sprint 18, S2). */
const BEFORE_CLASS_MS = 30 * 60_000;

/**
 * As aulas de agora sem chamada fechada que quem vê pode abrir ou continuar: de 30 minutos antes do começo até o fim. A
 * que já começou vem antes da próxima; entre as duas ao mesmo tempo, a que já tem a chamada aberta. Para quem tem ficha
 * de professor, o dono também, as dele antes das outras.
 */
function classTimeSlots(
  slots: readonly DaySlot[],
  nowMs: number,
  instructorId: string | null,
): DaySlot[] {
  const starts = (slot: DaySlot) => new Date(slot.startsAt).getTime();
  const rank = (slot: DaySlot) =>
    (isMine(slot, instructorId) ? 0 : 4) + (starts(slot) <= nowMs ? 0 : 2) + (slot.session ? 0 : 1);
  return slots
    .filter(
      (slot) =>
        (slot.action === "open" || (slot.action === "continue" && slot.session)) &&
        starts(slot) - BEFORE_CLASS_MS <= nowMs &&
        nowMs < endOf(slot),
    )
    .sort((a, b) => rank(a) - rank(b));
}

/** ", com Raul Andrade": de quem é a aula, quando é de outro professor (ou quando quem vê não tem ficha). */
const withWhom = (slot: DaySlot, instructorId: string | null): string =>
  slot.instructor && !isMine(slot, instructorId) ? `, com ${slot.instructor.fullName}` : "";

/** "Adulto está acontecendo agora, até as 20:30", ou "Adulto, com Raul Andrade, começa às 19:00". Sem o ponto. */
function whenText(slot: DaySlot, nowMs: number, instructorId: string | null): string {
  const whose = withWhom(slot, instructorId);
  const lesson = `${slot.className}${whose}${whose && ","}`;
  return new Date(slot.startsAt).getTime() <= nowMs
    ? `${lesson} está acontecendo agora, até as ${slot.endTime}`
    : `${lesson} começa às ${slot.startTime}`;
}

/** "A chamada de Kids das 19:00 está aberta." */
function openText(slot: DaySlot, instructorId: string | null): string {
  const whose = withWhom(slot, instructorId);
  return `A chamada de ${slot.className} das ${slot.startTime}${whose}${whose && ","} está aberta.`;
}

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
 * Mensagem do cartão de destaque. Para quem faz a chamada: na hora da aula (Sprint 18, S2), a chamada dela, e o
 * aviso das Ações vira o link ao lado. Fora dela, primeiro uma chamada aberta de hoje (continuar, é trabalho começado); para o dono e o administrador, depois as chamadas de outros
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
  overnight = [],
  now,
  paths,
  alerts = null,
  openSessions = 0,
  readOnly = false,
  instructorId = null,
}: {
  role: AcademyRole;
  fullName: string;
  slots: readonly DaySlot[];
  /** As aulas de ontem, na madrugada: a que passou da meia-noite ainda pode estar acontecendo. */
  overnight?: readonly DaySlot[];
  now: Date;
  paths: Paths;
  /** Os avisos abertos (null: não carregou, e o cartão segue sem eles). */
  alerts?: HomeAlerts | null;
  /** Quantas chamadas de outros dias seguem abertas (as mesmas de "Chamadas em aberto"). */
  openSessions?: number;
  /** Academia somente leitura: ninguém abre chamada, e o texto não pede. */
  readOnly?: boolean;
  /**
   * A ficha de professor de quem vê, também a do dono que dá aula: as dele vêm primeiro. Para o professor, a aula de
   * outro nunca passa à frente do aviso.
   */
  instructorId?: string | null;
}): HomeHighlight {
  const title = homeGreeting(role, fullName);
  // A hora nova de uma aula já respondida não é outra aula.
  const listed = shown.filter((slot) => !slot.sameAs);
  // As de quem vê primeiro, na ordem do dia; depois, as outras.
  const slots = [
    ...listed.filter((slot) => isMine(slot, instructorId)),
    ...listed.filter((slot) => !isMine(slot, instructorId)),
  ];
  const takesAttendance = can.takeAttendance(role);
  // Só o dono e o administrador fecham a chamada de qualquer dia: o aviso é para eles.
  const openBefore = can.manageClasses(role) ? openSessions : 0;

  const nowMs = now.getTime();
  const urgent = alerts?.urgent;
  // Só o professor deixa de lado as dos colegas: o dono e o administrador cuidam de todas.
  const notOthers = (slot: DaySlot) =>
    role !== "instructor" || !instructorId || !slot.instructor || isMine(slot, instructorId);
  const [current, ...alsoNow] =
    takesAttendance && !readOnly
      ? classTimeSlots(
          [...overnight.filter((slot) => !slot.sameAs), ...slots].filter(notOthers),
          nowMs,
          instructorId,
        )
      : [];
  if (current) {
    const going = current.action === "continue" ? current.session : null;
    const doubt = going ? null : doubtAhead(whenText(current, nowMs, instructorId), [current]);
    const main = going
      ? openText(current, instructorId)
      : doubt
        ? `${doubt.text} Confira${doubt.check} antes de abrir.`
        : `${whenText(current, nowMs, instructorId)}.`;
    // O resto vai embaixo do botão: no celular pequeno, ele tem de caber na primeira tela.
    const text: string[] = [];
    const others = alsoNow.filter((slot) => slots.includes(slot));
    const [other] = others;
    if (other)
      text.push(
        others.length === 1
          ? `A de ${other.className} das ${other.startTime} está na Agenda de hoje.`
          : `Mais ${others.length} aulas deste horário estão na Agenda de hoje.`,
      );
    // A chamada da aula que acabou agora há pouco: ninguém pode esquecer de fechar.
    const left = slots.find(
      (slot) => slot.action === "continue" && endOf(slot) <= nowMs && notOthers(slot),
    );
    if (left) text.push(`A chamada de ${left.className} das ${left.startTime} continua aberta.`);
    // A de ontem que ainda acontece já é a do cartão.
    const before = Math.max(0, openBefore - (going && !slots.includes(current) ? 1 : 0));
    if (before > 0)
      text.push(
        before === 1
          ? "1 chamada de outro dia continua aberta."
          : `${before} chamadas de outros dias continuam abertas.`,
      );
    const secondary = urgent
      ? { href: paths.alert(urgent.id), label: "Ver o aviso mais urgente" }
      : left?.session
        ? { href: paths.roll(left.session.id), label: `Continuar a das ${left.startTime}` }
        : before > 0
          ? { href: paths.attendance, label: "Ver as de outros dias" }
          : null;
    return {
      title,
      description: main,
      ...(text.length > 0 ? { note: text.join(" ") } : {}),
      action: going
        ? { kind: "link", href: paths.roll(going.id), label: "Continuar chamada" }
        : doubt
          ? {
              kind: "link",
              // A de ontem se confere na tela de ontem.
              href: slots.includes(current)
                ? paths.attendance
                : `${paths.attendance}?date=${current.date}`,
              label: "Ver a frequência",
            }
          : { kind: "open", slot: current },
      ...(secondary ? { secondary } : {}),
      classTime: true,
      pose: "guarda",
    };
  }

  const open = takesAttendance
    ? slots.find(
        (slot) => slot.action === "continue" && slot.session && (!urgent || notOthers(slot)),
      )
    : undefined;
  if (open?.session) {
    return {
      title,
      description: `${openText(open, instructorId)}${
        openBefore > 0 ? ` ${openSessionsText(openBefore)}` : ""
      }`,
      action: { kind: "link", href: paths.roll(open.session.id), label: "Continuar chamada" },
      ...(openBefore > 0
        ? { secondary: { href: paths.attendance, label: "Ver as de outros dias" } }
        : {}),
      pose: "guarda",
    };
  }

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

  const next = slots.find((slot) => slot.action === "open" && endOf(slot) > nowMs);
  if (next) {
    const what = whenText(next, nowMs, instructorId);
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
