// Sprint 11b — desfazer uma importação: o que a tela diz de cada aluno. Quem decide é o banco.

/** Espelho do prazo de public.undo_student_import (D-S11-5). */
export const IMPORT_UNDO_DAYS = 7;

/** Os ids que a pessoa viu sair, em JSON: o banco não apaga mais ninguém além deles. */
export const UNDO_CONFIRMED_FIELD = "confirmed";

/** Os motivos de um aluno ficar, como public.undo_student_import os devolve. */
export const UNDO_KEEP_REASONS = [
  "attendance",
  "finance",
  "graduation",
  "photo",
  "portal",
  "championship",
  "note",
  "lead",
  "contact",
  "edited",
  "archived",
  "busy",
] as const;
export type UndoKeepReason = (typeof UNDO_KEEP_REASONS)[number];

export const UNDO_KEEP_LABELS: Record<UndoKeepReason, string> = {
  attendance: "Já tem presença ou falta",
  finance: "Já tem mensalidade",
  graduation: "Já tem faixa confirmada",
  photo: "Já tem foto",
  portal: "Já tem convite ou acesso ao portal",
  championship: "Inscrito em campeonato",
  note: "Tem observação na ficha",
  lead: "Veio de um interessado",
  contact: "A equipe já fez contato",
  edited: "A ficha, a turma, o plano ou o responsável mudou depois",
  archived: "Está arquivado",
  busy: "Alguém está usando a ficha agora. Tente de novo em instantes",
};

export type UndoRow = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  /** null: sai. */
  reason: UndoKeepReason | null;
};
