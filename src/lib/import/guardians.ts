import {
  DUPLICATE_IN_FILE,
  finalDot,
  GUARDIAN_EXISTING,
  GUARDIAN_NOT_LEGAL,
  type ImportPreviewRow,
  type ImportRow,
  isEmail,
  isOddPhone,
  listText,
  normalizeLabel,
  studentKey,
} from "@/lib/import/students";
import {
  ageOn,
  formatPhoneBR,
  type GuardianRelationship,
  isMinor,
  nameKey,
  onlyDigits,
  phoneHref,
  RELATIONSHIP_LABELS,
  todayIn,
} from "@/lib/students/domain";

// Sprint 16, parte B — e-mail repetido na planilha (contrato em docs/sprints/sprint-16/CONTRACT.md). No BeltFlow, o
// mesmo e-mail é a mesma pessoa (R10): o segundo responsável com ele não ganha ficha, e o banco não diz quem ficou.
// Aqui a prévia faz a mesma conta de public.import_students e mostra quem vai para a ficha de cada aluno e o que a
// planilha traz e se perde. É espelho: se a regra do banco mudar, esta muda junto (parte L do teste
// supabase/tests/database/61_import_classes_plans.sql).
//
// O e-mail também diz de quem é a conta. O adulto que repete o de um aluno já cadastrado não entra no portal, e o aluno
// com o de alguém da equipe conta como da família dela (private.acts_on_own_student): ela não confirma a faixa dele.

/** A ficha que a academia já tem com um e-mail da planilha: o banco a reaproveita, sem mudar nada nela. */
export type KnownGuardian = { email: string; fullName: string; phone: string | null };

/** O aluno adulto que já usa um e-mail da planilha, e que ela não traz com ele (studentsOutsideSheet). */
export type KnownStudent = { email: string; fullName: string };

/** De quem é, na equipe, um e-mail da planilha. `you`: quem está importando. */
export type TeamEmail = { email: string; name: string; you: boolean };

/** Quem fica como responsável na ficha do aluno de uma linha, e o que a linha traz e não entra. */
export type RowGuardian = {
  /** Vazio: o banco diz que ele já estava cadastrado, e não deu para ler quem é. */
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

/** Um e-mail de mais de um aluno adulto: uma linha de cada um que está na planilha, e o nome dos que só têm ficha. */
export type SharedEmail = { email: string; rowNumbers: number[]; registered: string[] };

/** O que a caixa do e-mail da criança mudou, por rowNumber (moveChildEmails). */
export type MovedEmails = {
  /** As crianças de onde o e-mail saiu. */
  moved: ReadonlySet<number>;
  /**
   * As linhas de quem ficaria com mais de um e-mail: nenhum mudou de lugar. `count`: quantos são. `own`: um deles está
   * na coluna do próprio responsável.
   */
  unsure: ReadonlyMap<number, { count: number; own: boolean }>;
};

export type ImportEmails = {
  /** Por rowNumber, só dos menores que entram com responsável. */
  guardians: ReadonlyMap<number, RowGuardian>;
  /** Na ordem da planilha. */
  conflicts: EmailConflict[];
  /** Sem os da equipe: o aviso deles já diz de quem é e que não é dos outros. */
  shared: SharedEmail[];
  /** Os da equipe, com as linhas em que aparecem, no aluno ou no responsável. */
  team: (TeamEmail & { rowNumbers: number[] })[];
  /** Null: a caixa do e-mail da criança está desmarcada. */
  child: MovedEmails | null;
};

type Rows = readonly ImportRow[];
type Results = readonly (Pick<ImportPreviewRow, "rowNumber" | "outcome"> &
  Partial<Pick<ImportPreviewRow, "errorKey">>)[];
/** A linha da planilha, como o Excel numera, de cada rowNumber. */
type LineOf = (rowNumber: number) => number;

const cell = (value: string | number | undefined) => String(value ?? "").trim();
/** O e-mail como o banco compara: minúsculo e sem o caractere invisível que vem colado. */
export const emailKey = (value: string | number | undefined) => nameKey(cell(value));
/** O mesmo número com e sem o +55. */
const samePhone = (a: string, b: string | null) =>
  b !== null && (phoneHref(a) ?? onlyDigits(a)) === (phoneHref(b) ?? onlyDigits(b));

/** Sem o dia da academia (a leitura falhou), vale o de Brasília: só erraria quem faz aniversário hoje. */
const academyDay = (today: string | null) => today ?? todayIn("America/Sao_Paulo");

/** Menor de 18 no dia da academia, como o banco conta; null quando o nascimento não é uma data. */
export function rowIsMinor(row: ImportRow, today: string | null): boolean | null {
  const birth = cell(row.birth_date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  return isMinor(birth, academyDay(today));
}

/** As linhas que criam um aluno. Com erro, repetida ou de quem já está cadastrado, não grava responsável nenhum. */
const entering = (rows: Rows, results: Results) =>
  results.flatMap(({ rowNumber, outcome }) =>
    outcome === "create" || outcome === "create_inactive_minor"
      ? [{ rowNumber, row: rows[rowNumber - 1] ?? {} }]
      : [],
  );

/** Já cadastrada ou repetida: a ficha que existe não muda com o que a linha traz. */
const skipped = ({ outcome }: Results[number]) =>
  outcome === "duplicate" || outcome === "completed";

/** O e-mail do aluno e o do responsável de uma linha. O do responsável de um adulto o banco ignora. */
const rowEmails = (row: ImportRow, today: string | null) => ({
  own: emailKey(row.email),
  guardian: rowIsMinor(row, today) === false ? "" : emailKey(row.guardian_email),
});

/**
 * Os e-mails da planilha de que a prévia precisa saber se já são de alguém: os dos responsáveis e os dos alunos adultos
 * que ela grava, e todos os que ela traz, inclusive o da criança e o da linha com erro, que a pessoa corrige e manda de
 * novo.
 */
export function sheetEmails(rows: Rows, results: Results, today: string | null) {
  const found = { guardians: new Set<string>(), adults: new Set<string>(), all: new Set<string>() };
  for (const result of results) {
    if (skipped(result)) continue;
    const row = rows[result.rowNumber - 1] ?? {};
    const { own, guardian } = rowEmails(row, today);
    found.all.add(own).add(guardian);
    if (result.outcome === "error") continue;
    found.guardians.add(guardian);
    if (rowIsMinor(row, today) === false) found.adults.add(own);
  }
  for (const emails of Object.values(found)) emails.delete("");
  return found;
}

/**
 * Dos alunos já cadastrados com um e-mail da planilha, os adultos que ela não traz com o mesmo e-mail: quem ela traz já
 * conta pela linha dele. O e-mail do menor não é o de nenhuma conta.
 */
export function studentsOutsideSheet(
  registered: readonly (KnownStudent & { birthDate: string })[],
  rows: Rows,
  results: Results,
  today: string | null,
): KnownStudent[] {
  const key = (row: ImportRow) => `${studentKey(row)}|${emailKey(row.email)}`;
  const inSheet = new Set(
    results
      .filter(({ outcome }) => outcome !== "error")
      .map(({ rowNumber }) => key(rows[rowNumber - 1] ?? {})),
  );
  return registered.flatMap(({ email, fullName, birthDate }) => {
    const row = { full_name: fullName, birth_date: birthDate, email };
    return rowIsMinor(row, today) === false && !inSheet.has(key(row)) ? [{ email, fullName }] : [];
  });
}

// ---------------------------------------------------------------------------- o e-mail na linha da criança
/**
 * Uma criança com e-mail e o responsável sem. Criança não tem conta: em planilha com uma coluna só de e-mail, o da linha
 * dela costuma ser o da mãe, e na ficha da criança ele não convida ninguém.
 */
export const childHoldsEmail = (row: ImportRow, today: string | null): boolean =>
  rowIsMinor(row, today) === true &&
  cell(row.email) !== "" &&
  cell(row.guardian_full_name) !== "" &&
  cell(row.guardian_email) === "";

/** O mesmo responsável sem e-mail, com a chave do banco: o nome e os dígitos do telefone. */
const siblingsKey = (row: ImportRow) =>
  `${nameKey(cell(row.guardian_full_name))}|${onlyDigits(cell(row.guardian_phone))}`;

/**
 * As linhas com o e-mail da criança na ficha do responsável, quando a pessoa diz que ele é o dono. Vale em todas as do
 * mesmo responsável (siblingsKey): só na de um dos irmãos, a mesma mãe virava duas fichas. Dois e-mails para a mesma
 * pessoa são sinal de que algum é da criança, e nenhum muda de lugar. Sem telefone, o nome sozinho não junta ninguém; e o
 * e-mail que o banco recusa não passa para a linha de um irmão, que estava certa.
 */
export function moveChildEmails(
  rows: Rows,
  today: string | null,
): MovedEmails & { rows: ImportRow[] } {
  /** `own`: a coluna dele está preenchida em alguma linha. `asked`: em alguma, o e-mail está com a criança. */
  type Family = { emails: Map<string, string>; own: boolean; asked: boolean };
  const families = new Map<string, Family>();
  const familyOf = rows.map((row, index) => {
    if (rowIsMinor(row, today) !== true || cell(row.guardian_full_name) === "") return null;
    const key = onlyDigits(cell(row.guardian_phone)) === "" ? String(index) : siblingsKey(row);
    const family = families.get(key) ?? { emails: new Map(), own: false, asked: false };
    families.set(key, family);
    const own = cell(row.guardian_email);
    if (own !== "") family.own = true;
    if (childHoldsEmail(row, today)) family.asked = true;
    const email = own || cell(row.email);
    if (isEmail(email) && !family.emails.has(emailKey(email)))
      family.emails.set(emailKey(email), email);
    return family;
  });
  const moved = new Set<number>();
  const unsure = new Map<number, { count: number; own: boolean }>();
  const changed = rows.map((row, index) => {
    const family = familyOf[index];
    if (!family?.asked) return row;
    const [email] = family.emails.values();
    if (family.emails.size > 1) {
      unsure.set(index + 1, { count: family.emails.size, own: family.own });
      return row;
    }
    if (childHoldsEmail(row, today)) {
      moved.add(index + 1);
      const { email: childEmail, ...rest } = row;
      return { ...rest, guardian_email: childEmail };
    }
    return email && cell(row.guardian_email) === "" ? { ...row, guardian_email: email } : row;
  });
  return { rows: changed, moved, unsure };
}

/** Quantas crianças estão com o e-mail que a caixa pergunta de quem é. Quem já está cadastrado não conta. */
export const childEmailCount = (rows: Rows, results: Results, today: string | null): number =>
  results.filter(
    (result) => !skipped(result) && childHoldsEmail(rows[result.rowNumber - 1] ?? {}, today),
  ).length;

// ---------------------------------------------------------------------------- de quem é cada e-mail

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
 * Os e-mails de mais de um aluno adulto, quando algum deles entra agora. Quem já está cadastrado conta, na planilha ou
 * fora dela: a tela manda importar três alunos e só depois a planilha inteira, e mais tarde vem outra só com gente nova.
 * Ele pode estar em mais de uma linha, e é uma pessoa só.
 */
function sharedEmails(
  rows: Rows,
  results: Results,
  known: readonly KnownStudent[],
  today: string | null,
): SharedEmail[] {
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
  return [...byEmail].flatMap(([email, inSheet]) => {
    const lines = [...inSheet.values()];
    const registered = known.filter((s) => s.email === email).map((s) => s.fullName);
    return lines.length + registered.length > 1 && lines.some(({ outcome }) => outcome === "create")
      ? [{ email, rowNumbers: lines.map(({ rowNumber }) => rowNumber), registered }]
      : [];
  });
}

/** As linhas de cada e-mail da equipe. A com erro entra: a pessoa já vai mexer nela. */
const teamEmails = (
  rows: Rows,
  results: Results,
  team: readonly TeamEmail[],
  today: string | null,
): ImportEmails["team"] =>
  team
    .map((member) => ({
      ...member,
      rowNumbers: results.flatMap((result) => {
        const { own, guardian } = rowEmails(rows[result.rowNumber - 1] ?? {}, today);
        const used = own === member.email || guardian === member.email;
        return used && !skipped(result) ? [result.rowNumber] : [];
      }),
    }))
    .filter(({ rowNumbers }) => rowNumbers.length > 0);

/** Os e-mails dos responsáveis das linhas em que o banco disse uma destas coisas. */
function guardianEmails(rows: Rows, results: Results, keys: readonly string[]): Set<string> {
  const said = results.filter(({ errorKey }) => errorKey && keys.includes(errorKey));
  const emails = said.map(({ rowNumber }) => emailKey(rows[rowNumber - 1]?.guardian_email));
  return new Set(emails.filter((email) => email !== ""));
}
/** Os de quem já estava cadastrado: o banco não diz de quem é a ficha. */
const existingEmails = (rows: Rows, results: Results) =>
  guardianEmails(rows, results, [GUARDIAN_EXISTING]);
/** Os que se leem depois de gravar: esses e os de quem não é responsável legal, em que o banco só diz isso. */
export const emailsToReread = (rows: Rows, results: Results) =>
  guardianEmails(rows, results, [GUARDIAN_EXISTING, GUARDIAN_NOT_LEGAL]);

/**
 * De quem é cada e-mail da planilha. `known`: as fichas de responsável da academia, uma por e-mail
 * (listKnownGuardians). `students` e `team`: quem mais já usa um deles. `child`: o que a caixa do e-mail da criança
 * mudou. `today`: o dia da academia (AAAA-MM-DD).
 */
export function importEmails(
  rows: Rows,
  results: Results,
  known: readonly KnownGuardian[],
  today: string | null,
  {
    students = [],
    team = [],
    child = null,
  }: {
    students?: readonly KnownStudent[];
    team?: readonly TeamEmail[];
    child?: MovedEmails | null;
  } = {},
): ImportEmails {
  // Quem fica, por e-mail: a ficha que a academia já tem ou, sem ela, a primeira linha.
  const kept = new Map<string, Omit<RowGuardian, "lostName" | "lostPhone">>(
    known.map((guardian) => [guardian.email, { ...guardian, from: null }]),
  );
  // Já cadastrado, e a leitura de quem é falhou: nenhum nome no lugar, porque o da planilha seria o errado.
  for (const email of existingEmails(rows, results))
    if (!kept.has(email)) kept.set(email, { fullName: "", phone: null, email, from: null });
  const guardians = new Map<number, RowGuardian>();
  for (const { rowNumber, row } of entering(rows, results)) {
    // O banco ignora o responsável do adulto. Nascimento que daqui não se lê não faz de ninguém um adulto.
    if (rowIsMinor(row, today) === false) continue;
    const fullName = cell(row.guardian_full_name);
    if (fullName === "") continue;
    const phone = cell(row.guardian_phone) || null;
    const email = emailKey(row.guardian_email) || null;
    // Sem e-mail, irmãos com o mesmo nome e telefone dividem a ficha, só dentro da planilha.
    const key = email ?? siblingsKey(row);
    const owner = kept.get(key) ?? { fullName, phone, email, from: rowNumber };
    kept.set(key, owner);
    // De quem não se sabe o nome, não dá para dizer que é outra pessoa.
    const same = owner.fullName === "" || nameKey(fullName) === nameKey(owner.fullName);
    guardians.set(rowNumber, {
      ...owner,
      lostName: same ? null : fullName,
      lostPhone: phone === null || samePhone(phone, owner.phone) ? null : phone,
    });
  }
  return {
    guardians,
    conflicts: emailConflicts(guardians),
    shared: sharedEmails(rows, results, students, today).filter(
      ({ email }) => !team.some((member) => member.email === email),
    ),
    team: teamEmails(rows, results, team, today),
    child,
  };
}

/**
 * Dos responsáveis lidos depois de gravar (emailsToReread), os que já tinham ficha antes. Quem é igual ao da primeira
 * linha com o e-mail nasceu dela, a não ser que o banco diga que já existia: esse, na conta sem ninguém cadastrado, não
 * tem nome.
 */
export function registeredBefore(
  read: readonly KnownGuardian[],
  rows: Rows,
  results: Results,
  today: string | null,
): KnownGuardian[] {
  const { guardians } = importEmails(rows, results, [], today);
  const inSheet = new Map([...guardians.values()].map((guardian) => [guardian.email, guardian]));
  return read.filter(({ email, fullName, phone }) => {
    const first = inSheet.get(email);
    return (
      first === undefined ||
      nameKey(first.fullName) !== nameKey(fullName) ||
      onlyDigits(first.phone) !== onlyDigits(phone)
    );
  });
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

/** "na linha 57", "nas linhas 57 e 58". */
export const inLinesText = (rowNumbers: readonly number[], lineOf: LineOf) =>
  `${rowNumbers.length === 1 ? "na" : "nas"} ${linesText(rowNumbers, lineOf)}`;

/** "Carla, Jorge, Ana e mais 36". */
function citedText(names: readonly string[]): string {
  const rest = names.length - CITED;
  return listText(rest > 0 ? [...names.slice(0, CITED), `mais ${rest}`] : names);
}

/**
 * "fica Carla Prado (linha 12), e não entra Jorge Rocha (linha 57).", com três nomes e "mais 36" quando são muitos. A
 * tela põe o e-mail antes.
 */
export function conflictText({ keptName, from, lost }: EmailConflict, lineOf: LineOf): string {
  const where = from === null ? "já tem ficha na academia" : linesText([from], lineOf);
  const names = lost.map(({ name, rowNumbers }) => `${name} (${linesText(rowNumbers, lineOf)})`);
  return `fica ${keptName} (${where}), e não ${lost.length === 1 ? "entra" : "entram"} ${citedText(names)}.`;
}

/** Onde está o e-mail de mais de um aluno: "nas linhas 3 e 4", "na linha 3 e na ficha de Bruno Lima". Pode acabar num nome. */
export function sharedPlaces(
  { rowNumbers, registered }: Pick<SharedEmail, "rowNumbers" | "registered">,
  lineOf: LineOf,
  personal = true,
): string {
  const others = registered.length === 1 ? "outro aluno" : `outros ${registered.length} alunos`;
  return listText([
    ...(rowNumbers.length > 0 ? [inLinesText(rowNumbers, lineOf)] : []),
    ...(registered.length > 0 ? [`na ficha de ${personal ? citedText(registered) : others}`] : []),
  ]);
}

/** "de Raul Fontes, da equipe", com "(você)" quando é quem importa. A conta pode estar sem nome. */
export function teamOwner({ name, you }: Pick<TeamEmail, "name" | "you">): string {
  if (name === "") return you ? "seu" : "de alguém da equipe";
  return `de ${name}${you ? " (você)" : ""}, da equipe`;
}

/** `done`: depois de gravar, no passado. */
type NoteOptions = { done: boolean; lineOf: LineOf };

/**
 * "Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 12. O parentesco que fica, pai, é o de
 * Jorge Rocha: confira o de Carla Prado." O banco grava o parentesco da linha, que é o de quem não entrou. `ofTeam`: o e-mail é de alguém
 * da equipe, e então não dá para dizer que é de quem fica.
 */
function lostText(
  row: ImportRow,
  kept: RowGuardian,
  { done, lineOf }: NoteOptions,
  ofTeam: boolean,
): string | null {
  const phone = kept.lostPhone && formatPhoneBR(kept.lostPhone);
  const out = `não ${done ? "entrou" : "entra"}`;
  const line = kept.from === null ? null : `linha ${lineOf(kept.from)}`;
  if (kept.lostName) {
    const who = phone ? `${kept.lostName}, ${phone},` : kept.lostName;
    const where = line ? `na ${line}` : `que já ${done ? "tinha" : "tem"} ficha na academia`;
    const owner = ofTeam ? `já ${done ? "estava" : "está"} com` : `${done ? "era" : "é"} de`;
    const relationship =
      RELATIONSHIP_LABELS[cell(row.guardian_relationship) as GuardianRelationship];
    const check = relationship
      ? ` O parentesco que ${done ? "ficou" : "fica"}, ${relationship.toLowerCase()}, é o de ${kept.lostName}: confira o de ${kept.fullName}${finalDot(kept.fullName)}`
      : "";
    return `${who} ${out}: este e-mail ${owner} ${kept.fullName}, ${where}.${check}`;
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

/** O responsável que o banco já tinha, quando não deu para ler quem é. */
const unreadText = (done: boolean): string =>
  done
    ? "A ficha ficou com o responsável que já estava cadastrado com o mesmo e-mail. Confira quem é na ficha do aluno."
    : "A ficha fica com o responsável que já está cadastrado com o mesmo e-mail.";

/**
 * A linha traz um responsável? O parentesco sozinho não é ninguém, nem um "?" ou uma letra solta. O traço e o "não tem"
 * já não chegam aqui (buildImportRows).
 */
const hasGuardian = (row: ImportRow): boolean =>
  cell(row.guardian_email).includes("@") ||
  /\d/.test(cell(row.guardian_phone)) ||
  /\p{L}.*\p{L}/su.test(cell(row.guardian_full_name));

/** "O próprio", "A própria", "Ele mesmo", "Ela mesma". */
const ONESELF = /^(([oa] )?propri[oa]|el[ea] mesm[oa])$/;
/** O responsável é o próprio aluno, sem contato que a ficha dele não tenha: não se perde nada. */
function isOwnGuardian(row: ImportRow): boolean {
  const name = cell(row.guardian_full_name);
  const phone = cell(row.guardian_phone);
  const email = emailKey(row.guardian_email);
  return (
    (nameKey(name) === nameKey(cell(row.full_name)) || ONESELF.test(normalizeLabel(name))) &&
    (phone === "" || samePhone(phone, cell(row.phone) || null)) &&
    (email === "" || email === emailKey(row.email))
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

/** "A coluna do aluno tem dois e-mails para Rosa Reis: confira de quem é cada um." */
const unsureText = (count: number, own: boolean, guardian: string): string =>
  `${own ? "A planilha" : "A coluna do aluno"} tem ${count === 2 ? "dois" : count} e-mails para ${guardian}: confira de quem é cada um.`;

/** O e-mail que veio na linha da criança e ficou nela. Na prévia, o conserto é a caixa do alto; depois, a ficha. */
function childEmailText(done: boolean, personal: boolean): string {
  if (done)
    return "O e-mail ficou na ficha da criança. Para convidar o responsável para o portal, preencha o e-mail na ficha dele.";
  const text =
    "O e-mail fica na ficha da criança, e o responsável não poderá ser convidado para o portal.";
  return personal ? `${text} Se é dele, marque a caixa no alto.` : text;
}

/**
 * O que uma linha perde, repete ou pede para conferir, em frases. `personal: false` nos arquivos baixados. No aluno de
 * 18 anos ou mais, o banco ignora o responsável da planilha sem dizer nada, e o ano de nascimento pode estar errado.
 */
export function rowNotes(
  { guardians, shared, team, child }: ImportEmails,
  row: ImportRow,
  result: Results[number],
  options: NoteOptions & { today: string | null; personal?: boolean },
): string[] {
  // A ficha de quem já está cadastrado não muda com nada disto.
  if (skipped(result)) return [];
  const { rowNumber, outcome } = result;
  const { done, lineOf, today, personal = true } = options;
  // A linha com erro não gravou nada: o conserto dela continua na planilha.
  const recorded = done && outcome !== "error";
  const notes: (string | null)[] = [];
  const memberWith = (email: string) => team.find((member) => member.email === email);
  const emails = rowEmails(row, today);
  const kept = guardians.get(rowNumber);
  if (kept?.fullName === "") notes.push(unreadText(done));
  else if (kept)
    notes.push(
      personal
        ? lostText(row, kept, options, memberWith(emails.guardian) !== undefined)
        : lostReason(kept, options),
    );
  if (!done || recorded) {
    const unsure = child?.unsure.get(rowNumber);
    if (unsure) {
      const guardian = personal ? cell(row.guardian_full_name) : "o mesmo responsável";
      notes.push(unsureText(unsure.count, unsure.own, guardian));
    }
    // Aqui a caixa já está marcada, e a frase da prévia manda marcar.
    if (childHoldsEmail(row, today) && (done || !unsure))
      notes.push(childEmailText(done, personal));
  }
  for (const [whose, email] of [
    ["aluno", emails.own],
    ["responsável", emails.guardian],
  ] as const) {
    const member = memberWith(email);
    if (member)
      notes.push(
        `O e-mail do ${whose} é ${personal ? teamOwner(member) : "de alguém da equipe"}. Se for outra pessoa, ${recorded ? "corrija o e-mail na ficha" : "apague o e-mail na planilha"}.`,
      );
  }
  const adult = rowIsMinor(row, today) === false;
  if (adult && hasGuardian(row) && !isOwnGuardian(row))
    notes.push(`Tem 18 anos ou mais: o responsável da planilha não ${done ? "entrou" : "entra"}.`);
  const repeated = shared.find(({ rowNumbers }) => rowNumbers.includes(rowNumber));
  if (repeated) {
    const others = repeated.rowNumbers.filter((other) => other !== rowNumber);
    const places = sharedPlaces({ ...repeated, rowNumbers: others }, lineOf, personal);
    notes.push(
      `${personal ? "Este e-mail" : "O e-mail do aluno"} também está ${places}${finalDot(places)}`,
    );
  }
  notes.push(oddPhoneText(row.phone, "aluno", personal));
  // O do responsável, só quando é esta linha que cria a ficha dele, ou criaria sem o erro.
  if (kept ? kept.from === rowNumber : outcome === "error" && !adult)
    notes.push(oddPhoneText(row.guardian_phone, "responsável", personal));
  return notes.filter((note) => note !== null);
}

/** A partir desta idade, o e-mail na coluna do aluno pode ser dele mesmo. */
const OWN_EMAIL_AGE = 13;

/**
 * A linha de onde a caixa tirou o e-mail: "O e-mail saiu da ficha de Bruna e foi para Sandra Lima." `check`: pela idade, ele
 * pode ser do próprio aluno, e a frase pede para conferir (sem "da própria Bruna": o app não sabe se é aluno ou aluna).
 */
export function movedEmailNote(
  { guardians, child }: ImportEmails,
  row: ImportRow,
  result: Results[number],
  { done, today, personal = true }: { done: boolean; today: string | null; personal?: boolean },
): { text: string; check: boolean } | null {
  const { rowNumber, outcome } = result;
  if (!child?.moved.has(rowNumber) || skipped(result) || (done && outcome === "error")) return null;
  const first = cell(row.full_name).split(" ")[0];
  const student = personal && first ? `de ${first}` : "do aluno";
  // Com o e-mail repetido, a ficha é a de quem fica com ele, e não a de quem está na linha.
  const kept = guardians.get(rowNumber);
  const guardian =
    (personal && (kept ? kept.fullName : cell(row.guardian_full_name))) || "a do responsável";
  const check = ageOn(cell(row.birth_date), academyDay(today)) >= OWN_EMAIL_AGE;
  const text = `O e-mail saiu da ficha ${student} e foi para ${guardian}${finalDot(guardian)}`;
  return {
    text: check ? `${text} Confira se não é ${student}${finalDot(student)}` : text,
    check,
  };
}
