import { isCalendarDate } from "@/lib/classes/domain";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import { CONFIRM_REASON_TEXT, type ConfirmReason } from "@/lib/graduation/approval";
import { studentsCount } from "@/lib/graduation/list-view";
import type { BeltColor } from "@/lib/graduation/official-rules";
import { formatDateBR } from "@/lib/students/domain";
import type { StartingBeltRowInput } from "@/lib/validations/graduation";

// Tela "Conferir faixas" (Sprint 10d): o ponto de partida de muitos alunos de uma vez. Funções puras,
// para o servidor e para o cliente. A faixa sugerida, quem pode ser marcado e os motivos vêm prontos
// do banco (starting_belt_queue). A conferência daqui só avisa antes de enviar: a RPC
// (confirm_starting_belts) confere tudo de novo.

/** Alunos por página (o teto de uma confirmação é GRADUATION_LIMITS.startingBeltsMax). */
export const STARTING_BELTS_PER_PAGE = 20;

/** Por que o aluno não pode ser marcado na lista (blocked_by da fila). */
export type StartingBeltBlock = "own_record" | "level" | "justification";

/** Um aluno da fila, com a faixa sugerida e as datas que vieram da planilha. */
export type StartingBeltRow = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  birthDate: string;
  /** A ficha informa a faixa? Sem ela, a sugestão é a branca, sem grau. */
  declared: boolean;
  /** Nulo quando a faixa não existe ou está desligada nos critérios. */
  levelId: string | null;
  belt: BeltColor;
  degree: number;
  beltSince: string | null;
  degreeSince: string | null;
  /** Nulo = pode ser marcado. */
  blockedBy: StartingBeltBlock | null;
  reasons: ConfirmReason[];
};

/** Resposta de confirmStartingBeltsAction. */
export type StartingBeltsResult = {
  /** Motivo (chave de erro nossa) de cada aluno recusado que continua na lista, por student_id. */
  errors?: Record<string, string>;
  /** Quem saiu da lista: confirmado agora, ou recusado porque já não estava na fila. */
  left?: string[];
  /** Do que foi enviado não sobrou ninguém na lista: nada a corrigir nem a confirmar de novo. */
  finished?: boolean;
};

// ---------------------------------------------------------------- páginas

/** ?pagina= e ?lista= (também o campo `lista` do formulário): um número de página, ou nulo. */
export function pageParam(value: unknown): number | null {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" && /^[1-9]\d{0,4}$/.test(text) ? Number(text) : null;
}

/** A página pedida da fila. Depois do fim (a última foi confirmada inteira), mostra a última. */
export function startingBeltsPage(queue: readonly StartingBeltRow[], requested: number) {
  const pages = Math.max(1, Math.ceil(queue.length / STARTING_BELTS_PER_PAGE));
  const page = Math.min(requested, pages);
  const from = (page - 1) * STARTING_BELTS_PER_PAGE;
  return { page, pages, rows: queue.slice(from, from + STARTING_BELTS_PER_PAGE) };
}

// ---------------------------------------------------------------- o que o mestre marcou e digitou

export type StartingBeltEdit = {
  /** O que a linha mostrava quando o mestre mexeu nela (rowVersion). */
  seen: string;
  marked: boolean;
  beltSince: string;
  degreeSince: string;
};

/** Por student_id. */
export type StartingBeltEdits = Readonly<Record<string, StartingBeltEdit>>;

/** A faixa e as datas que a fila mostra: mudou, a linha é outra. */
function rowVersion(row: StartingBeltRow): string {
  return JSON.stringify([row.levelId, row.degree, row.beltSince, row.degreeSince]);
}

/**
 * O que está marcado e digitado na linha. Sem edição, nada marcado e as datas da planilha. A edição
 * só vale para o que o mestre viu: se a faixa ou as datas da ficha mudaram, a linha recomeça.
 */
export function rowValues(
  row: StartingBeltRow,
  edit: StartingBeltEdit | undefined,
): StartingBeltEdit {
  const seen = rowVersion(row);
  if (edit?.seen === seen) return edit;
  return {
    seen,
    marked: false,
    beltSince: row.beltSince ?? "",
    degreeSince: row.degreeSince ?? "",
  };
}

/** A linha pode ser marcada: só ela tem caixa e campos de data. */
export function isMarkable(row: StartingBeltRow): row is StartingBeltRow & { levelId: string } {
  return row.blockedBy === null && row.levelId !== null;
}

export type MarkedRow = { row: StartingBeltRow; levelId: string; values: StartingBeltEdit };

/** As linhas marcadas que podem ser confirmadas. Linha bloqueada nunca entra. */
export function markedRows(
  rows: readonly StartingBeltRow[],
  edits: StartingBeltEdits,
): MarkedRow[] {
  return rows.filter(isMarkable).flatMap((row) => {
    const values = rowValues(row, edits[row.studentId]);
    return values.marked ? [{ row, levelId: row.levelId, values }] : [];
  });
}

/** O que vai para confirm_starting_belts: a faixa que o mestre viu e as datas da tela. */
export function startingBeltRows(marked: readonly MarkedRow[]): StartingBeltRowInput[] {
  return marked.map(({ row, levelId, values }) => ({
    student_id: row.studentId,
    level_id: levelId,
    degree: row.degree,
    belt_since: values.beltSince,
    degree_since: row.degree > 0 && values.degreeSince ? values.degreeSince : null,
  }));
}

// ---------------------------------------------------------------- datas

/** Data real, entre o nascimento e hoje; nulo quando está certa. */
function dateProblem(value: string, birthDate: string, today: string): string | null {
  if (!isCalendarDate(value)) return "Data inválida.";
  if (value > today) return "A data não pode ser no futuro.";
  if (value < birthDate)
    return `A data não pode ser antes do nascimento (${formatDateBR(birthDate)}).`;
  return null;
}

export type DateField = "beltSince" | "degreeSince";
export type DateProblems = Partial<Record<DateField, string>>;

/** Dia e mês sem o ano: o navegador entrega o campo vazio, e ele não pode passar por "sem data". */
export const INCOMPLETE_DATE = "Data incompleta: complete ou apague.";

/** O que falta ou está errado nas datas de uma linha marcada. O último grau é opcional. */
export function dateProblems(
  row: Pick<StartingBeltRow, "birthDate" | "degree">,
  values: Pick<StartingBeltEdit, "beltSince" | "degreeSince">,
  today: string,
): DateProblems {
  const out: DateProblems = {};
  const { beltSince, degreeSince } = values;
  const belt = beltSince
    ? dateProblem(beltSince, row.birthDate, today)
    : "Informe desde quando o aluno está nesta faixa.";
  if (belt) out.beltSince = belt;
  if (row.degree > 0 && degreeSince) {
    const degree =
      dateProblem(degreeSince, row.birthDate, today) ??
      (beltSince && degreeSince < beltSince
        ? "O último grau não pode ser antes da entrada na faixa."
        : null);
    if (degree) out.degreeSince = degree;
  }
  return out;
}

/** As datas da planilha nos campos da página individual ("" sem data). */
export type SheetDates = Record<DateField, string>;

/** Datas da planilha para a página individual. A que hoje não valeria fica de fora, como na fila. */
export function usableSheetDates(
  dates: { beltSince: string | null; degreeSince: string | null } | null,
  birthDate: string,
  today: string,
): SheetDates {
  const usable = (value: string | null | undefined) =>
    value && dateProblem(value, birthDate, today) === null ? value : "";
  return { beltSince: usable(dates?.beltSince), degreeSince: usable(dates?.degreeSince) };
}

/**
 * As datas da planilha que valem para a faixa e o grau escolhidos. Elas são da faixa e do grau
 * declarados: com outra faixa não vale nenhuma; com outro grau, só a da faixa (D-10d-9).
 */
export function sheetDatesFor(
  dates: SheetDates,
  declared: { belt: BeltColor | null; degree: number | null },
  chosen: { belt: BeltColor | undefined; degree: number },
): SheetDates {
  const sameBelt = chosen.belt === (declared.belt ?? "white");
  const sameDegree = chosen.degree > 0 && chosen.degree === declared.degree;
  return {
    beltSince: sameBelt ? dates.beltSince : "",
    degreeSince: sameBelt && sameDegree ? dates.degreeSince : "",
  };
}

// ---------------------------------------------------------------- textos

/** Aviso de uma linha: os motivos e, quando há saída, o nome do link para a página do aluno. */
export type RowNote = { texts: string[]; link: string | null };

/** Por que a linha não tem caixa de marcar; nulo quando ela pode ser marcada. */
export function blockedNote(
  row: Pick<StartingBeltRow, "blockedBy" | "levelId" | "reasons">,
): RowNote | null {
  switch (row.blockedBy) {
    case null:
      return null;
    case "own_record":
      return {
        texts: ["É o seu registro ou o de um filho. Outra pessoa autorizada confirma."],
        link: null,
      };
    case "level":
      return {
        texts: [
          translateDbError({
            message: row.levelId ? "degree_out_of_range" : "belt_level_inactive",
          }),
        ],
        link: "Escolher a faixa",
      };
    default:
      return {
        texts: row.reasons.map((r) => CONFIRM_REASON_TEXT[r]),
        link: "Confirmar com justificativa",
      };
  }
}

/** O que está errado numa linha marcada: em cada data, ou no aluno (a nota). */
export type RowProblem = DateProblems & { note?: RowNote };

/**
 * Os motivos que o banco devolveu (StartingBeltsResult.errors), por student_id. A data vai para o
 * campo; o resto, para a linha. `justification_required` aqui quer dizer que a ficha não é mais a
 * que o mestre viu. A lista chega atualizada junto com a resposta: se a faixa de agora serve, a linha
 * recomeça sem marca; se ela pede justificativa, quem fala é o bloqueio da linha (blockedNote).
 */
export function serverProblems(errors: Record<string, string>): Record<string, RowProblem> {
  const problem = (key: string): RowProblem => {
    const text = translateDbError({ message: key });
    if (key === "graduation_date_invalid") return { beltSince: text };
    if (key !== "justification_required") return { note: { texts: [text], link: null } };
    return {
      note: {
        texts: ["A ficha deste aluno mudou. Confira a faixa e marque de novo."],
        link: null,
      },
    };
  };
  return Object.fromEntries(Object.entries(errors).map(([id, key]) => [id, problem(key)]));
}

/**
 * Recusas de quem já não está na fila: a lista atualizada vem sem ele, então quem conta é a mensagem.
 * Nas outras, o aluno continua na lista e o motivo aparece na linha dele.
 */
const LEFT_THE_LIST: Record<string, (n: number) => string> = {
  // Outra pessoa confirmou antes, ou foi esta mesma e a resposta se perdeu no caminho.
  belt_already_confirmed: (n) =>
    n === 1
      ? "1 aluno já estava confirmado e saiu da lista."
      : `${n} alunos já estavam confirmados e saíram da lista.`,
  student_not_graduable: (n) =>
    n === 1
      ? "1 aluno está arquivado, inativo ou cancelado e saiu da lista."
      : `${n} alunos estão arquivados, inativos ou cancelados e saíram da lista.`,
};

/** A resposta quando o banco recusa alguém. É tudo ou nada: com uma recusa, nenhuma faixa é gravada. */
export function refusedBelts(
  results: readonly { student_id: string; error_key: string | null }[],
): { message: string; data: StartingBeltsResult } {
  const errors: Record<string, string> = {};
  const leftBy: Record<string, string[]> = {};
  for (const { student_id: id, error_key: key } of results) {
    if (key === null) continue;
    if (Object.hasOwn(LEFT_THE_LIST, key)) (leftBy[key] ??= []).push(id);
    else errors[id] = dbErrorKey({ message: key }) ?? ""; // só chave nossa vai ao navegador
  }
  const left = Object.values(leftBy).flat();
  const finished = left.length === results.length;
  const message = [
    left.length > 0 ? "Nada foi gravado agora." : "Nada foi gravado.",
    ...Object.entries(leftBy).map(([key, ids]) => LEFT_THE_LIST[key]?.(ids.length)),
    Object.keys(errors).length > 0
      ? "Confira os alunos com aviso e confirme de novo."
      : finished
        ? null
        : "Confirme de novo quem continua marcado.",
  ];
  return { message: message.filter(Boolean).join(" "), data: { errors, left, finished } };
}

const beltsCount = (n: number) => (n === 1 ? "1 faixa" : `${n} faixas`);

/** "Falta 1 aluno" / "Faltam 120 alunos". */
export const remainingText = (total: number) =>
  `${total === 1 ? "Falta" : "Faltam"} ${studentsCount(total)}`;
/** "Nenhum aluno marcado" / "1 aluno marcado" / "12 alunos marcados". */
export const markedText = (n: number) =>
  n === 0 ? "Nenhum aluno marcado" : `${studentsCount(n)} ${n === 1 ? "marcado" : "marcados"}`;
/** Frase final, antes de gravar. */
export const confirmBeltsSentence = (n: number) =>
  `Você vai confirmar a faixa atual de ${studentsCount(n)}.`;
/** Botão que grava. */
export const confirmBeltsLabel = (n: number) => `Confirmar ${beltsCount(n)}`;
/** Depois de gravar. */
export const beltsConfirmedText = (n: number) =>
  `${beltsCount(n)} ${n === 1 ? "confirmada" : "confirmadas"}.`;
