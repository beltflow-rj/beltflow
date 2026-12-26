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
  /** Uma aula acabou sem chamada, e é ela que o cartão pede: também vem antes dos outros avisos. */
  missedRoll?: boolean;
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

/** "Kids das 19:00", ou "Kids das 19:00, com Raul Andrade,": a aula no meio de uma frase. */
function lessonText(slot: DaySlot, instructorId: string | null): string {
  const whose = withWhom(slot, instructorId);
  return `${slot.className} das ${slot.startTime}${whose}${whose && ","}`;
}

/** "A chamada de Kids das 19:00 está aberta." */
const openText = (slot: DaySlot, instructorId: string | null) =>
  `A chamada de ${lessonText(slot, instructorId)} está aberta.`;

/** Uma aula do professor, de outro dia, sem chamada e ainda no prazo dele. As datas já vêm escritas. */
export type MissedBefore = {
  className: string;
  startTime: string;
  /** "sábado, 26/12". */
  day: string;
  /** "segunda-feira, 28 de dezembro às 11:30". */
  until: string;
};

/** As de outros dias, a de prazo mais curto na frente. null: nenhuma. */
function missedBeforeText(missed: readonly MissedBefore[]): string | null {
  const [first] = missed;
  if (!first) return null;
  return missed.length === 1
    ? `A aula de ${first.className} das ${first.startTime} de ${first.day}, ficou sem chamada. Você pode fazer até ${first.until}.`
    : `${missed.length} aulas suas de outros dias ficaram sem chamada. O prazo da primeira acaba ${first.until}.`;
}

/**
 * As aulas de hoje que acabaram sem chamada, com as de quem vê na frente: o que faltou, e o que conferir antes de
 * abrir, quando há dúvida. null: nenhuma.
 */
function missedToday(
  missed: readonly DaySlot[],
  instructorId: string | null,
): { what: string; ask: string; only: DaySlot | null } | null {
  const own = missed.filter((slot) => isMine(slot, instructorId));
  const named = own.length > 0 ? own : missed;
  const [first] = named;
  if (!first) return null;
  const doubt = missedDoubt(named);
  const others = missed.length - named.length;
  const whose = withWhom(first, instructorId);
  const what = [
    named.length > 1
      ? `${named.length} aulas ${others > 0 ? "suas " : ""}de hoje ficaram sem chamada.`
      : null,
    doubt?.text ??
      (named.length === 1
        ? `A aula de ${first.className} das ${first.startTime}${whose}${whose && ","} ficou sem chamada.`
        : null),
    others > 0
      ? others === 1
        ? "Mais 1 aula de hoje também ficou sem chamada."
        : `Mais ${others} aulas de hoje também ficaram sem chamada.`
      : null,
  ];
  return {
    // Uma só, sem dúvida: o botão abre a chamada dela, sem a pessoa ter de achá-la na lista do dia.
    only: named.length === 1 && !doubt ? first : null,
    what: what.filter(Boolean).join(" "),
    ask: doubt
      ? `Confira${doubt.check} antes de abrir.`
      : `${missed.length === 1 ? "Abra a chamada" : "Abra as chamadas"} para registrar quem treinou.`,
  };
}

type Paths = {
  roll: (sessionId: string) => string;
  attendance: string;
  /** "Aulas sem chamada", na tela Frequência. */
  missedRolls: string;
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

/** As frases que ficam embaixo do botão; undefined quando não há nenhuma. */
const note = (parts: readonly (string | null | undefined)[]) => {
  const text = parts.filter(Boolean).join(" ");
  return text ? { note: text } : undefined;
};

/** A lista do dia ou, com uma aula só, a chamada dela, se ela tem e quem vê pode abri-la. */
function seeDay(slots: readonly DaySlot[], paths: Paths): HomeHighlightAction {
  const [first] = slots;
  return slots.length === 1 && first?.session && first.action !== "none"
    ? { kind: "link", href: paths.roll(first.session.id), label: "Ver a chamada" }
    : { kind: "link", href: paths.attendance, label: "Ver a frequência" };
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
 * aviso das Ações vira o link ao lado. Fora dela, primeiro uma chamada aberta de hoje (continuar, é trabalho começado);
 * depois a aula de hoje que acabou sem chamada (para o professor, só as dele, e também as de outro dia ainda no prazo
 * dele); para o dono e o administrador, depois as chamadas de outros
 * dias que ninguém fechou (sem fechar, a falta não nasce, e passadas 72 h o professor não fecha
 * mais); depois o aviso mais urgente das Ações (Sprint 08a), para todos os papéis; depois a próxima
 * aula de hoje (ou a que está acontecendo) para abrir, ou para conferir, se a turma já tem uma
 * chamada que pode ser a dela; sem aula por abrir, a frequência do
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
  missedBefore = [],
  offToday = null,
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
  /** Só para o professor: as aulas dele de outros dias, sem chamada, que ele ainda pode fazer (a de prazo mais curto antes). */
  missedBefore?: readonly MissedBefore[];
  /** Hoje é dia sem aula (Sprint 19b), já em palavras; null: não é. */
  offToday?: string | null;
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
  // Sem a ficha ligada, não se sabe quais são as dele: valem todas, como na hora da aula.
  const missed = missedToday(
    takesAttendance
      ? slots.filter(
          (slot) =>
            slot.action === "open" &&
            endOf(slot) <= nowMs &&
            (role !== "instructor" || !instructorId || isMine(slot, instructorId)),
        )
      : [],
    instructorId,
  );
  const before = readOnly ? null : missedBeforeText(missedBefore);
  const seeUrgent = urgent
    ? { href: paths.alert(urgent.id), label: "Ver o aviso mais urgente" }
    : null;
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
          ? `A de ${lessonText(other, instructorId)} está na Agenda de hoje.`
          : `Mais ${others.length} aulas deste horário estão na Agenda de hoje.`,
      );
    // A chamada da aula que acabou agora há pouco: ninguém pode esquecer de fechar.
    const left = slots.find(
      (slot) => slot.action === "continue" && endOf(slot) <= nowMs && notOthers(slot),
    );
    if (left) text.push(`A chamada de ${lessonText(left, instructorId)} continua aberta.`);
    if (missed) text.push(missed.what);
    if (before) text.push(before);
    // A de ontem que ainda acontece já é a do cartão.
    const waiting = Math.max(0, openBefore - (going && !slots.includes(current) ? 1 : 0));
    if (waiting > 0)
      text.push(
        waiting === 1
          ? "1 chamada de outro dia continua aberta."
          : `${waiting} chamadas de outros dias continuam abertas.`,
      );
    const secondary = seeUrgent
      ? seeUrgent
      : left?.session
        ? { href: paths.roll(left.session.id), label: `Continuar a das ${left.startTime}` }
        : waiting > 0
          ? { href: paths.attendance, label: "Ver as de outros dias" }
          : null;
    return {
      title,
      description: main,
      ...note(text),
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

  // A chamada aberta de um colega não passa à frente do que é do professor.
  const nothingOwn = !urgent && !missed && !before;
  const open = takesAttendance
    ? slots.find(
        (slot) => slot.action === "continue" && slot.session && (nothingOwn || notOthers(slot)),
      )
    : undefined;
  if (open?.session) {
    return {
      title,
      description: `${openText(open, instructorId)}${
        openBefore > 0 ? ` ${openSessionsText(openBefore)}` : ""
      }`,
      action: { kind: "link", href: paths.roll(open.session.id), label: "Continuar chamada" },
      ...note([missed?.what, before]),
      ...(openBefore > 0
        ? { secondary: { href: paths.attendance, label: "Ver as de outros dias" } }
        : {}),
      pose: "guarda",
    };
  }

  if (missed && !readOnly) {
    return {
      title,
      description: `${missed.what} ${missed.ask}`,
      ...note([before, openBefore > 0 ? openSessionsText(openBefore) : null]),
      action: missed.only
        ? { kind: "open", slot: missed.only }
        : { kind: "link", href: paths.attendance, label: "Ver a frequência" },
      ...(seeUrgent ? { secondary: seeUrgent } : {}),
      missedRoll: true,
      pose: "guarda",
    };
  }

  if (before) {
    const one = missedBefore.length === 1;
    return {
      title,
      description: before,
      action: { kind: "link", href: paths.missedRolls, label: one ? "Ver a aula" : "Ver as aulas" },
      ...(seeUrgent ? { secondary: seeUrgent } : {}),
      missedRoll: true,
      pose: "guarda",
    };
  }

  if (openBefore > 0) {
    const waiting = urgent ? ` Há também ${countAlerts(alerts?.total ?? 1)} nas Ações.` : "";
    return {
      title,
      description: `${openSessionsText(openBefore)}${waiting}`,
      action: { kind: "link", href: paths.attendance, label: "Ver as chamadas" },
      ...(seeUrgent ? { secondary: seeUrgent } : {}),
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

  // Só chega aqui na academia somente leitura: ninguém abre, e o texto não pede.
  if (missed) {
    return {
      title,
      description: missed.what,
      action: { kind: "link", href: paths.attendance, label: "Ver a frequência" },
      pose: "guarda",
    };
  }

  if (slots.length > 0) {
    return {
      title,
      // As que sobraram sem chamada são de outro professor.
      description: slots.some((slot) => slot.action === "open")
        ? "Nenhuma chamada sua por fazer hoje."
        : dayDoneText(slots, nowMs),
      action: seeDay(slots, paths),
      pose: "oss",
    };
  }

  return {
    title,
    description: offToday ?? "Nenhuma aula na grade para hoje.",
    action: can.manageClasses(role)
      ? { kind: "link", href: paths.classes, label: "Ver turmas" }
      : { kind: "link", href: paths.students, label: "Ver alunos" },
    pose: "faixa",
  };
}
