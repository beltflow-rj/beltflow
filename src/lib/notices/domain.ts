// Sprint 20b — os avisos (contrato docs/sprints/sprint-20/CONTRACT_20B.md). Puro: serve ao envio e às telas. A lista é a de
// private.notice_kinds (um teste compara).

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

export const NOTICE_LABELS: Record<NoticeKind, { label: string; hint: string }> = {
  staff_overdue: {
    label: "Quem atrasou",
    hint: "Para quem dá baixa: um aviso por dia, quando aparece atraso novo.",
  },
  invoice_due_soon: { label: "Mensalidade perto de vencer", hint: "2 dias antes do vencimento." },
  invoice_overdue: {
    label: "Mensalidade em atraso",
    hint: "No 3º dia de atraso. Ligue só com a baixa dos pagamentos em dia, para não cobrar quem já pagou.",
  },
  no_class: { label: "Dia sem aula", hint: "Até 3 dias antes, para quem teria aula." },
  student_message: { label: "Recado para o aluno", hint: "Quando a equipe manda um recado." },
  graduation: { label: "Grau ou faixa nova", hint: "Quando a graduação é registrada." },
  announcement: { label: "Recado novo no Mural", hint: "Quando sai um recado para a turma." },
};
export const NOTICE_EMAIL_LABEL = {
  label: "E-mail",
  hint: "Mensalidade e dia sem aula por e-mail, quando nenhum celular está com os avisos ligados.",
};

/** Mostrar junto do campo do recado para o aluno. */
export const STUDENT_MESSAGE_WARNING =
  "Não escreva sobre saúde. O recado não pode ser editado, só retirado.";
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
  if (kind === "staff_overdue") return `/app/${slug}/finance/overdue`;
  const student = studentId ? `?aluno=${studentId}` : "";
  return `/portal/${slug}/${PORTAL_PAGE[kind]}${student}${kind === "student_message" ? "#para-voce" : ""}`;
}
