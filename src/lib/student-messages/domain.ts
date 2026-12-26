// Recado para o aluno (Sprint 20c; contrato docs/sprints/sprint-20/CONTRACT_20B.md). Puro.

/** Quem lê o recado: o próprio aluno adulto ou o responsável legal conferido. */
export type MessageReader = { name: string; relation: "self" | "guardian"; hasApp: boolean };

/** Um recado enviado, como a equipe o vê. */
export type SentMessage = {
  id: string;
  body: string;
  author: string | null;
  createdAt: string;
  withdrawnAt: string | null;
  /** Esta pessoa pode retirar. */
  canWithdraw: boolean;
};

/** Um recado, como a família o lê. */
export type PortalMessage = {
  id: string;
  body: string;
  author: string | null;
  createdAt: string;
};

/** Quantos recados a ficha mostra. */
export const SENT_MESSAGES_SHOWN = 20;
/** Por quantos dias o recado aparece no Início do portal. */
export const HOME_MESSAGE_DAYS = 7;

/** Os que ainda aparecem no Início. */
export function recentMessages<T extends { createdAt: string }>(
  messages: readonly T[],
  now: Date,
): T[] {
  const since = now.getTime() - HOME_MESSAGE_DAYS * 86_400_000;
  return messages.filter((m) => Date.parse(m.createdAt) >= since);
}

/** "Carla Souza (responsável legal)". */
export const readerText = ({ name, relation }: MessageReader): string =>
  relation === "guardian" ? `${name} (responsável legal)` : name;
