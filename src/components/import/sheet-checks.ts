import type { ImportPreviewData } from "@/features/students/import-actions";
import {
  type ImportEmails,
  importEmails,
  moveChildEmails,
  movedEmailNote,
  rowNotes,
} from "@/lib/import/guardians";
import { discountNote, discountRows } from "@/lib/import/links";
import {
  degreeWarning,
  type ImportPreviewRow,
  type ImportRow,
  prepareImportRows,
} from "@/lib/import/students";

// O que cada linha pede para conferir (Sprint 16). Uma conta só para o ícone de aviso na linha, para o filtro "Com
// aviso" e para a coluna Motivo dos dois arquivos: um aviso que só existisse num lugar deixaria a pessoa sem achá-lo.

/** As linhas e o que o banco respondeu de cada uma: na prévia ou na gravação. */
export type SheetRows = { rows: readonly ImportRow[]; preview: readonly ImportPreviewRow[] };

/** A linha da planilha, como o Excel numera, de cada linha da prévia. */
export const lineIn = (data: ImportPreviewData) => (rowNumber: number) =>
  data.lines[rowNumber - 1] ?? rowNumber + 1;

/**
 * `people`: do e-mail, do telefone e do responsável. `record`: da faixa e do plano. `info`: só conta o que mudou, sem pedir
 * nada, e por isso sem o ícone e fora do "Com aviso".
 */
export type RowChecks = { people: string[]; record: string[]; info: string[] };

export type SheetChecks = {
  /** De quem é cada e-mail da planilha. */
  emails: ImportEmails;
  /** Por rowNumber. */
  rows: ReadonlyMap<number, RowChecks>;
  /**
   * As linhas do filtro "Com aviso": as que gravam alguma coisa e pedem algo da pessoa. A com erro tem o filtro dela, e o
   * que só explica (quem fica sem plano por estar afastado, a matrícula de hoje) não conta.
   */
  flagged: ReadonlySet<number>;
};

/** `personal: false` nos arquivos baixados, sem dado de responsável. `done`: depois de gravar. */
export function sheetChecks(
  data: ImportPreviewData,
  sheet: SheetRows,
  { done, personal = true }: { done: boolean; personal?: boolean },
): SheetChecks {
  const { today } = data;
  const { rows: sheetRows, names } = prepareImportRows(data.table, data.mapping);
  const emails = importEmails(sheet.rows, sheet.preview, data.knownGuardians, today, {
    students: data.knownStudents,
    team: data.team,
    child: data.childEmailsMoved ? moveChildEmails(sheetRows, today) : null,
  });
  const discounts = discountRows(data.links?.plans ?? null, names, sheet.preview);
  const options = { done, personal, lineOf: lineIn(data), today };
  const rows = new Map<number, RowChecks>();
  const flagged = new Set<number>();
  for (const result of sheet.preview) {
    if (result.outcome === "duplicate") continue;
    const row = sheet.rows[result.rowNumber - 1] ?? {};
    const moved = movedEmailNote(emails, row, result, options);
    const people = [
      ...rowNotes(emails, row, result, options),
      ...(moved?.check ? [moved.text] : []),
    ];
    const info = moved && !moved.check ? [moved.text] : [];
    // De quem já está cadastrado, só a faixa que ele ganha.
    const degree =
      result.outcome !== "completed" || result.beltFilled
        ? degreeWarning(row, data.maxDegrees)
        : null;
    const discount = discounts.get(result.rowNumber);
    const record = [
      ...(degree ? [degree] : []),
      ...(discount ? [discountNote(discount, done)] : []),
    ];
    rows.set(result.rowNumber, { people, record, info });
    if (result.outcome !== "error" && people.length + record.length > 0)
      flagged.add(result.rowNumber);
  }
  return { emails, rows, flagged };
}
