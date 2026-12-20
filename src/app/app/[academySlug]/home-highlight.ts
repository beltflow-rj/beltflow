import type { BeltinhoPose } from "@/components/app/beltinho";
import type { DaySlot } from "@/lib/data/attendance";
import { greetingName } from "@/lib/people";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Cartão de destaque da Visão geral (design v2): a saudação e a ação do momento, só com dados reais
// (as aulas de hoje que o DAL já trouxe para o card "Agenda de hoje"). Sem dependência de servidor,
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
};

/**
 * Mensagem do cartão de destaque. Para quem faz a chamada: primeiro uma chamada aberta (continuar),
 * depois a próxima aula de hoje (ou a que está acontecendo) para abrir; sem aula por vir, a
 * frequência do dia; sem aula na grade, as turmas (ou os alunos). O financeiro não faz chamada: o
 * cartão leva às mensalidades.
 */
export function homeHighlight({
  role,
  fullName,
  slots,
  now,
  paths,
}: {
  role: AcademyRole;
  fullName: string;
  slots: readonly DaySlot[];
  now: Date;
  paths: Paths;
}): HomeHighlight {
  const title = homeGreeting(role, fullName);

  if (!can.takeAttendance(role)) {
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

  const open = slots.find((slot) => slot.action === "continue" && slot.session);
  if (open?.session) {
    return {
      title,
      description: `A chamada de ${open.className} das ${open.startTime} está aberta.`,
      action: { kind: "link", href: paths.roll(open.session.id), label: "Continuar chamada" },
      pose: "guarda",
    };
  }

  const nowMs = now.getTime();
  const next = slots.find((slot) => slot.action === "open" && endOf(slot) > nowMs);
  if (next) {
    const started = new Date(next.startsAt).getTime() <= nowMs;
    return {
      title,
      description: started
        ? `${next.className} está acontecendo agora, até as ${next.endTime}.`
        : `${next.className} começa às ${next.startTime}.`,
      action: { kind: "open", slot: next },
      pose: "guarda",
    };
  }

  if (slots.length > 0) {
    return {
      title,
      description:
        slots.length === 1
          ? "A aula de hoje já passou. Confira como ficou a chamada."
          : `As ${slots.length} aulas de hoje já passaram. Confira como ficaram as chamadas.`,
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
