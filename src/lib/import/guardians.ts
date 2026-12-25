import {
  DUPLICATE_IN_FILE,
  type ImportPreviewRow,
  type ImportRow,
  isOddPhone,
  listText,
  normalizeLabel,
  studentKey,
} from "@/lib/import/students";
import {
  formatPhoneBR,
  isMinor,
  nameKey,
  onlyDigits,
  phoneHref,
  todayIn,
} from "@/lib/students/domain";

// Sprint 16, parte B — e-mail repetido na planilha (contrato em docs/sprints/sprint-16/CONTRACT.md). No BeltFlow, o
// mesmo e-mail é a mesma pessoa (R10): o segundo responsável com ele não ganha ficha, e o banco não diz quem ficou.
// Aqui a prévia faz a mesma conta de public.import_students e mostra quem vai para a ficha de cada aluno e o que a
// planilha traz e se perde. É espelho: se a regra do banco mudar, esta muda junto (parte L do teste
// supabase/tests/database/61_import_classes_plans.sql).

/** A ficha que a academia já tem com um e-mail da planilha: o banco a reaproveita, sem mudar nada nela. */
export type KnownGuardian = { email: string; fullName: string; phone: string | null };

/** Quem fica como responsável na ficha do aluno de uma linha, e o que a linha traz e não entra. */
export type RowGuardian = {
  fullName: string;
  phone: string | null;
  email: string | null;
  /** O rowNumber da linha que cria a ficha dele; null quando a academia já a tem. */
  from: number | null;
  /** O nome da linha, quando é de outra pessoa. */
  lostName: string | null;
  /** O telefone da linha, quando não é o da ficha. */
  lostPhone: string | null;
};

/** Um e-mail que a planilha dá a responsáveis de nomes diferentes: quem fica e quem não entra. */
export type EmailConflict = {
  email: string;
  keptName: string;
  from: number | null;
  lost: { name: string; rowNumbers: number[] }[];
};

/** Um e-mail que a planilha dá a mais de um aluno adulto, com uma linha de cada um. */
export type SharedEmail = { email: string; rowNumbers: number[] };

export type ImportEmails = {
  /** Por rowNumber, só dos menores que entram com responsável. */
  guardians: ReadonlyMap<number, RowGuardian>;
  /** Na ordem da planilha. */
  conflicts: EmailConflict[];
  shared: SharedEmail[];
};

type Rows = readonly ImportRow[];
type Results = readonly (Pick<ImportPreviewRow, "rowNumber" | "outcome"> &
  Partial<Pick<ImportPreviewRow, "errorKey">>)[];
/** A linha da planilha, como o Excel numera, de cada rowNumber. */
type LineOf = (rowNumber: number) => number;

const cell = (value: string | number | undefined) => String(value ?? "").trim();
/** O e-mail como o banco compara: minúsculo e sem o caractere invisível que vem colado. */
const emailKey = (value: string | number | undefined) => nameKey(cell(value));
/** O mesmo número com e sem o +55. */
const samePhone = (a: string, b: string | null) =>
  b !== null && (phoneHref(a) ?? onlyDigits(a)) === (phoneHref(b) ?? onlyDigits(b));

/**
 * Menor de 18 no dia da academia, como o banco conta; null quando o nascimento não é uma data. Sem esse dia (a
 * leitura falhou), vale o de Brasília: só erraria quem faz 18 anos hoje.
 */
export function rowIsMinor(row: ImportRow, today: string | null): boolean | null {
  const birth = cell(row.birth_date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  return isMinor(birth, today ?? todayIn("America/Sao_Paulo"));
}

/** As linhas que criam um aluno. Com erro, repetida ou de quem já está cadastrado, não grava responsável nenhum. */
const entering = (rows: Rows, results: Results) =>
  results.flatMap(({ rowNumber, outcome }) =>
    outcome === "create" || outcome === "create_inactive_minor"
      ? [{ rowNumber, row: rows[rowNumber - 1] ?? {} }]
      : [],
  );

/** Os e-mails de responsável que a planilha grava: é deles que a prévia precisa saber se já têm ficha. */
export function guardianEmails(rows: Rows, results: Results, today: string | null): Set<string> {
  return new Set(
    entering(rows, results)
      .filter(({ row }) => rowIsMinor(row, today) !== false)
      .map(({ row }) => emailKey(row.guardian_email))
      .filter((email) => email !== ""),
  );
}

/** Os e-mails em que alguém de outro nome fica de fora, na ordem da planilha e com um item por nome. */
function emailConflicts(guardians: ReadonlyMap<number, RowGuardian>): EmailConflict[] {
  const conflicts = new Map<string, EmailConflict>();
  const names = new Map<string, EmailConflict["lost"][number]>();
  for (const [rowNumber, { email, fullName, from, lostName }] of guardians) {
    if (email === null || lostName === null) continue;
    const conflict = conflicts.get(email) ?? { email, keptName: fullName, from, lost: [] };
    conflicts.set(email, conflict);
    const key = `${email}|${nameKey(lostName)}`;
    const seen = names.get(key);
    if (seen) seen.rowNumbers.push(rowNumber);
    else {
      const first = { name: lostName, rowNumbers: [rowNumber] };
      names.set(key, first);
      conflict.lost.push(first);
    }
  }
  return [...conflicts.values()];
}

/**
 * Os e-mails de mais de um aluno adulto, quando algum deles entra agora. Quem já está cadastrado conta: a tela manda
 * importar três alunos e só depois a planilha inteira. Ele pode estar em mais de uma linha, e é uma pessoa só.
 */
function sharedEmails(rows: Rows, results: Results, today: string | null): SharedEmail[] {
  const byEmail = new Map<string, Map<string, Results[number]>>();
  for (const result of results) {
    const row = rows[result.rowNumber - 1] ?? {};
    const email = emailKey(row.email);
    if (email === "" || rowIsMinor(row, today) !== false) continue;
    if (result.outcome === "error" || result.errorKey === DUPLICATE_IN_FILE) continue;
    const students = byEmail.get(email) ?? new Map<string, Results[number]>();
    byEmail.set(email, students);
    const student = studentKey(row);
    if (!students.has(student)) students.set(student, result);
  }
  return [...byEmail]
    .map(([email, students]) => ({ email, lines: [...students.values()] }))
    .filter(({ lines }) => lines.length > 1 && lines.some(({ outcome }) => outcome === "create"))
    .map(({ email, lines }) => ({ email, rowNumbers: lines.map(({ rowNumber }) => rowNumber) }));
}

/**
 * De quem é cada e-mail da planilha. `known`: as fichas da academia, uma por e-mail (listKnownGuardians). `today`: o
 * dia da academia (AAAA-MM-DD).
 */
export function importEmails(
  rows: Rows,
  results: Results,
  known: readonly KnownGuardian[],
  today: string | null,
): ImportEmails {
  // Quem fica, por e-mail: a ficha que a academia já tem ou, sem ela, a primeira linha.
  const kept = new Map<string, Omit<RowGuardian, "lostName" | "lostPhone">>(
    known.map((guardian) => [guardian.email, { ...guardian, from: null }]),
  );
  const guardians = new Map<number, RowGuardian>();
  for (const { rowNumber, row } of entering(rows, results)) {
    // O banco ignora o responsável do adulto. Nascimento que daqui não se lê não faz de ninguém um adulto.
    if (rowIsMinor(row, today) === false) continue;
    const fullName = cell(row.guardian_full_name);
    if (fullName === "") continue;
    const phone = cell(row.guardian_phone) || null;
    const email = emailKey(row.guardian_email) || null;
    // Sem e-mail, irmãos com o mesmo nome e telefone dividem a ficha, só dentro da planilha.
    const key = email ?? `${nameKey(fullName)}|${onlyDigits(phone)}`;
    const owner = kept.get(key) ?? { fullName, phone, email, from: rowNumber };
    kept.set(key, owner);
    guardians.set(rowNumber, {
      ...owner,
      lostName: nameKey(fullName) === nameKey(owner.fullName) ? null : fullName,
      lostPhone: phone === null || samePhone(phone, owner.phone) ? null : phone,
    });
  }
  return {
    guardians,
    conflicts: emailConflicts(guardians),
    shared: sharedEmails(rows, results, today),
  };
}

/** A linha com quem fica na ficha no lugar de quem está na planilha. O parentesco é o da linha. */
export const withKeptGuardian = (row: ImportRow, kept: RowGuardian): ImportRow => ({
  ...row,
  guardian_full_name: kept.fullName,
  guardian_phone: kept.phone ?? "",
  guardian_email: kept.email ?? "",
});

// ---------------------------------------------------------------------------- frases
/** Quantos nomes e quantas linhas cada frase cita: um e-mail pode estar em 40 crianças. */
const CITED = 3;

/** "linha 57", "linhas 57 e 58" ou "linhas 57, 58, 59 e outras 4": "e mais 4" pareceria a linha 4. */
export function linesText(rowNumbers: readonly number[], lineOf: LineOf): string {
  const lines = rowNumbers.map((rowNumber) => String(lineOf(rowNumber)));
  const rest = lines.length - CITED;
  const listed = rest > 1 ? [...lines.slice(0, CITED), `outras ${rest}`] : lines;
  return `${lines.length === 1 ? "linha" : "linhas"} ${listText(listed)}`;
}

/**
 * "fica Carla Prado (linha 12), e não entra Jorge Rocha (linha 57).", com três nomes e "mais 36" quando são muitos. A
 * tela põe o e-mail antes.
 */
export function conflictText({ keptName, from, lost }: EmailConflict, lineOf: LineOf): string {
  const where = from === null ? "já tem ficha na academia" : linesText([from], lineOf);
  const names = lost
    .slice(0, CITED)
    .map(({ name, rowNumbers }) => `${name} (${linesText(rowNumbers, lineOf)})`);
  if (lost.length > CITED) names.push(`mais ${lost.length - CITED}`);
  return `fica ${keptName} (${where}), e não ${lost.length === 1 ? "entra" : "entram"} ${listText(names)}.`;
}

/** `done`: depois de gravar, no passado. */
type NoteOptions = { done: boolean; lineOf: LineOf };

/** "Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 12." */
function lostText(kept: RowGuardian, { done, lineOf }: NoteOptions): string | null {
  const phone = kept.lostPhone && formatPhoneBR(kept.lostPhone);
  const out = `não ${done ? "entrou" : "entra"}`;
  const line = kept.from === null ? null : `linha ${lineOf(kept.from)}`;
  if (kept.lostName) {
    const who = phone ? `${kept.lostName}, ${phone},` : kept.lostName;
    const where = line ? `na ${line}` : `que já ${done ? "tinha" : "tem"} ficha na academia`;
    return `${who} ${out}: este e-mail ${done ? "era" : "é"} de ${kept.fullName}, ${where}.`;
  }
  if (!phone) return null;
  const stays = done ? "ficou" : "fica";
  if (!line)
    return `O telefone ${phone} ${out}: a ficha de ${kept.fullName} ${stays} como ${done ? "estava" : "está"}.`;
  return kept.phone
    ? `O telefone ${phone} ${out}: ${done ? "valeu" : "vale"} o da ${line}.`
    : `O telefone ${phone} ${out}: ${kept.fullName} ${stays} como está na ${line}, sem telefone.`;
}

/**
 * O mesmo motivo para os arquivos baixados, sem nome, e-mail nem telefone de responsável: o arquivo sai do app, e o
 * inventário de dados não os lista nele.
 */
function lostReason(kept: RowGuardian, { done, lineOf }: NoteOptions): string | null {
  const line = kept.from === null ? null : `linha ${lineOf(kept.from)}`;
  if (kept.lostName)
    return line
      ? `O e-mail do responsável é o mesmo da ${line}, e vale o responsável da ${line}.`
      : "O e-mail do responsável já é de outra ficha da academia, e vale essa ficha.";
  if (!kept.lostPhone) return null;
  const out = `O telefone do responsável não ${done ? "entrou" : "entra"}`;
  if (!line) return `${out}: vale a ficha que a academia já tem.`;
  return kept.phone
    ? `${out}: vale o da ${line}.`
    : `${out}: vale o responsável da ${line}, sem telefone.`;
}

/** O que se escreve na coluna do responsável quando não há um. */
const NOBODY = /^(x+|n ?a|(nenhum|sem|nao (tem|ha|possui|se aplica))( responsavel)?)$/;

/** A linha traz um responsável? Um "-" ou um "não tem" preenche a célula e não é ninguém, nem o parentesco sozinho. */
function hasGuardian(row: ImportRow): boolean {
  const name = cell(row.guardian_full_name);
  return (
    cell(row.guardian_email).includes("@") ||
    /\d/.test(cell(row.guardian_phone)) ||
    (/\p{L}.*\p{L}/su.test(name) && !NOBODY.test(normalizeLabel(name)))
  );
}

/** "O telefone do aluno, (21) 33334-4442, parece ter dígito a mais ou trocado. Confira." */
function oddPhoneText(
  value: ImportRow["phone"],
  whose: "aluno" | "responsável",
  personal: boolean,
): string | null {
  const phone = cell(value);
  if (!isOddPhone(phone)) return null;
  return `O telefone do ${whose}${personal ? `, ${formatPhoneBR(phone)},` : ""} parece ter dígito a mais ou trocado. Confira.`;
}

/**
 * O que uma linha perde, repete ou pede para conferir, em frases. `personal: false` nos arquivos baixados. No aluno de
 * 18 anos ou mais, o banco ignora o responsável da planilha sem dizer nada, e o ano de nascimento pode estar errado.
 */
export function rowNotes(
  { guardians, shared }: ImportEmails,
  row: ImportRow,
  { rowNumber, outcome }: Results[number],
  options: NoteOptions & { today: string | null; personal?: boolean },
): string[] {
  // A ficha de quem já está cadastrado não muda com nada disto.
  if (outcome === "duplicate" || outcome === "completed") return [];
  const { done, lineOf, today, personal = true } = options;
  const notes: (string | null)[] = [];
  const kept = guardians.get(rowNumber);
  if (kept) notes.push((personal ? lostText : lostReason)(kept, options));
  const adult = rowIsMinor(row, today) === false;
  if (adult && hasGuardian(row))
    notes.push(`Tem 18 anos ou mais: o responsável da planilha não ${done ? "entrou" : "entra"}.`);
  const others = shared
    .find(({ rowNumbers }) => rowNumbers.includes(rowNumber))
    ?.rowNumbers.filter((other) => other !== rowNumber);
  if (others)
    notes.push(
      `${personal ? "Este e-mail" : "O e-mail do aluno"} também está ${others.length === 1 ? "na" : "nas"} ${linesText(others, lineOf)}.`,
    );
  notes.push(oddPhoneText(row.phone, "aluno", personal));
  // O do responsável, só quando é esta linha que cria a ficha dele, ou criaria sem o erro.
  if (kept ? kept.from === rowNumber : outcome === "error" && !adult)
    notes.push(oddPhoneText(row.guardian_phone, "responsável", personal));
  return notes.filter((note) => note !== null);
}
