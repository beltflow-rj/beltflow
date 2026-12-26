// Sprint 20b — os avisos (contrato docs/sprints/sprint-20/CONTRACT_20B.md). Puro: serve ao envio e às telas. A lista é a de
// private.notice_kinds (um teste compara).

import { overduePath } from "@/lib/finance/paths";

export const NOTICE_KINDS = [
  "staff_overdue",
  "invoice_due_soon",
  "invoice_overdue",
  "no_class",
  "student_message",
  "graduation",
  "announcement",
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** Para a academia, em Configurações: quem recebe e quando. */
export const NOTICE_LABELS: Record<NoticeKind, { label: string; hint: string }> = {
  staff_overdue: {
    label: "Quem atrasou",
    hint: "Para quem dá baixa em pagamentos: dono, financeiro e professor liberado. No máximo um por dia, quando aparece atraso novo.",
  },
  invoice_due_soon: {
    label: "Mensalidade perto de vencer",
    hint: "Para o aluno adulto ou o responsável legal, 2 dias antes do vencimento.",
  },
  invoice_overdue: {
    label: "Mensalidade em atraso",
    hint: "Para o aluno adulto ou o responsável legal, no 3º dia de atraso, uma vez por mensalidade.",
  },
  no_class: { label: "Dia sem aula", hint: "Até 3 dias antes, só para quem teria aula." },
  student_message: {
    label: "Recado para o aluno",
    hint: "Quando a equipe escreve um recado na ficha do aluno.",
  },
  graduation: { label: "Grau ou faixa nova", hint: "Quando a graduação é registrada." },
  announcement: { label: "Recado novo no Mural", hint: "Quando sai um recado para a turma dele." },
};

/** Para a própria pessoa escolher. */
export const MY_NOTICE_LABELS: Record<NoticeKind | "email", { label: string; hint: string }> = {
  staff_overdue: {
    label: "Quem atrasou",
    hint: "No máximo um por dia, quando uma mensalidade passa do vencimento.",
  },
  invoice_due_soon: { label: "Mensalidade perto de vencer", hint: "2 dias antes do vencimento." },
  invoice_overdue: {
    label: "Mensalidade em atraso",
    hint: "Uma vez, no 3º dia depois do vencimento.",
  },
  no_class: { label: "Dia sem aula", hint: "Até 3 dias antes." },
  student_message: {
    label: "Recado para você",
    hint: "Quando um professor ou a academia escreve.",
  },
  graduation: { label: "Grau ou faixa nova", hint: "Quando a academia registra a graduação." },
  announcement: { label: "Recado novo no Mural", hint: "Recados da academia e das turmas." },
  email: {
    label: "Também por e-mail",
    hint: "Mensalidade e dia sem aula, só quando nenhum celular seu está com os avisos ligados.",
  },
};

type Choice = { kind: NoticeKind | "email"; academyOn: boolean; wanted: boolean };
const INVITE_WORDS: Record<Exclude<NoticeKind, "staff_overdue">, string> = {
  invoice_due_soon: "mensalidade perto de vencer",
  invoice_overdue: "mensalidade em atraso",
  no_class: "dia sem aula",
  graduation: "graduação",
  student_message: "recados",
  announcement: "recados",
};

/** O que a pessoa receberia hoje, se ligasse os avisos: só o que a academia usa e ela não desligou. Nada: não convida. */
export function inviteText(choices: readonly Choice[], team: boolean): string | null {
  const on = choices.filter((c) => c.academyOn && c.wanted).map((c) => c.kind);
  if (team)
    return on.includes("staff_overdue")
      ? "Quando uma mensalidade atrasar, você é avisado, e a mensagem do WhatsApp já abre pronta."
      : null;
  const words = [
    ...new Set(
      Object.entries(INVITE_WORDS).flatMap(([kind, word]) =>
        on.includes(kind as NoticeKind) ? [word] : [],
      ),
    ),
  ];
  if (words.length === 0) return null;
  const last = words.pop()!;
  const list = words.length > 0 ? `${words.join(", ")} e ${last}` : last;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}. ${words.length > 0 ? "Você escolhe quais." : "Desligue quando quiser."}`;
}

/** O que ler antes de ligar a cobrança de atraso ao aluno. */
export const OVERDUE_NOTICE_WARNING =
  "Ele sai sozinho no 3º dia de atraso. Ligue só se a baixa dos pagamentos estiver em dia: senão, cobra quem já pagou.";

/** Como cada aviso aparece na tela bloqueada, com um exemplo. */
export function noticeExample(kind: NoticeKind): string {
  const { body, action } = noticeText({
    kind,
    total: kind === "staff_overdue" ? 2 : 1,
    onDate: kind === "no_class" ? "2027-02-15" : "2027-02-03",
    untilDate: kind === "no_class" ? "2027-02-17" : null,
    today: "2027-02-01",
  });
  return `${body} ${action}`;
}

/** Mostrar junto do campo do recado para o aluno. */
export const STUDENT_MESSAGE_WARNING =
  "Não escreva sobre saúde nem fale de outro aluno. O recado não pode ser editado, só retirado.";
export const STUDENT_MESSAGE_MAX = 500;

export type NoticeFacts = {
  kind: NoticeKind;
  /** Quantos avisos iguais viraram este. */
  total: number;
  /** Datas ISO: o vencimento, ou o primeiro e o último dia sem aula. */
  onDate: string | null;
  untilDate: string | null;
  today: string;
};

const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** O texto da tela bloqueada: nunca com nome de pessoa, valor ou o que foi escrito. */
export function noticeText({ kind, total, onDate, untilDate, today }: NoticeFacts): {
  body: string;
  action: string;
} {
  const many = total > 1;
  const see = "Toque para ver.";
  switch (kind) {
    case "staff_overdue":
      return {
        body: many ? `${total} mensalidades atrasaram.` : "Uma mensalidade atrasou.",
        action: see,
      };
    case "invoice_due_soon":
      if (many) return { body: `${total} mensalidades vencem nos próximos dias.`, action: see };
      return {
        body: `Uma mensalidade vence ${onDate && daysBetween(today, onDate) <= 1 ? "amanhã" : "em 2 dias"}.`,
        action: see,
      };
    case "invoice_overdue":
      return {
        body: many ? `${total} mensalidades estão em aberto.` : "Uma mensalidade está em aberto.",
        action: "Já pagou? Fale com a academia.",
      };
    case "no_class":
      if (many || !onDate) return { body: "Há dias sem aula chegando.", action: see };
      return {
        body:
          !untilDate || untilDate === onDate
            ? `Sem aula em ${dayMonth(onDate)}.`
            : `Sem aula de ${dayMonth(onDate)} a ${dayMonth(untilDate)}.`,
        action: see,
      };
    case "student_message":
      return {
        body: many ? `A academia mandou ${total} recados.` : "A academia mandou um recado.",
        action: "Toque para ler.",
      };
    case "graduation":
      return { body: "Tem novidade na graduação.", action: see };
    case "announcement":
      return {
        body: many ? `${total} recados novos no Mural.` : "Recado novo no Mural.",
        action: "Toque para ler.",
      };
  }
}

const PORTAL_PAGE: Record<Exclude<NoticeKind, "staff_overdue">, string> = {
  invoice_due_soon: "mensalidades",
  invoice_overdue: "mensalidades",
  no_class: "horarios",
  student_message: "recados",
  graduation: "graduacao",
  announcement: "recados",
};

/** Para onde o toque leva. O aluno só entra no link quando o aviso é de um só. */
export function noticePath(kind: NoticeKind, slug: string, studentId: string | null): string {
  if (kind === "staff_overdue") return overduePath(slug);
  const student = studentId ? `?aluno=${studentId}` : "";
  return `/portal/${slug}/${PORTAL_PAGE[kind]}${student}${kind === "student_message" ? "#para-voce" : ""}`;
}

/** Onde cada pessoa escolhe os avisos dela. */
export const portalNoticesPath = (slug: string) => `/portal/${slug}/avisos`;
export const teamNoticesPath = (slug: string) => `/app/${slug}/notices`;
/** Onde a academia escolhe os dela. */
export const noticeSettingsPath = (slug: string) => `/app/${slug}/settings/notices`;
