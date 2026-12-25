"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  childEmailsMoved,
  csvErrorMessage,
  IMPORT_CLASS_INVALID,
  IMPORT_FILE_AND_NOTICE_REQUIRED,
  IMPORT_FILE_EMPTY,
  IMPORT_FILE_FIELD,
  IMPORT_FILE_NAME_FIELD,
  IMPORT_FILE_REQUIRED,
  IMPORT_FILE_TOO_LARGE,
  IMPORT_FILE_TYPE,
  IMPORT_FORBIDDEN,
  IMPORT_INVALID,
  IMPORT_LINKS_REQUIRED,
  IMPORT_LINKS_UNAVAILABLE,
  IMPORT_MAPPING_DUPLICATED,
  IMPORT_MAPPING_REQUIRED,
  IMPORT_NOTICE_REQUIRED,
  IMPORT_PEOPLE_UNAVAILABLE,
  IMPORT_PLAN_FORBIDDEN,
  IMPORT_PLAN_INVALID,
  IMPORT_ROWS_FIELD,
  IMPORT_TABLE_FIELD,
  type ImportTable,
  importTableSchema,
  isCsvFile,
  linksDone,
  longCellsMessage,
  noticeConfirmed,
  parseBilling,
  parseImportRows,
  parseJsonField,
  parseLinkAnswers,
  parseMapping,
  parsePlansFrom,
} from "@/features/students/import-schemas";
import { attendancePath, classesPath, homePath, ROUTE_FILES } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions } from "@/lib/data/classes";
import { getFinanceSettings, listPlans } from "@/lib/data/finance";
import { getBeltSystems } from "@/lib/data/graduation";
import {
  commitStudentImport,
  listKnownGuardians,
  listKnownStudents,
  listTeamEmails,
  previewStudentImport,
} from "@/lib/data/student-import";
import { undoStudentImport } from "@/lib/data/student-import-undo";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR } from "@/lib/errors";
import { financePath, financePlansPath } from "@/lib/finance/paths";
import { type ActionState } from "@/lib/forms";
import { graduationPath, startingBeltsPath } from "@/lib/graduation/paths";
import { CSV_MAX_BYTES, CsvError, decodeCsvBytes, parseCsv } from "@/lib/import/csv";
import {
  emailKey,
  emailsToReread,
  type KnownGuardian,
  type KnownStudent,
  moveChildEmails,
  sheetEmails,
  studentsOutsideSheet,
  type TeamEmail,
} from "@/lib/import/guardians";
import {
  applyLinks,
  hasUnknownLinks,
  IMPORT_MAX_NAMES,
  type ImportLinks,
  linkAnswers,
  plansStart,
  sheetNames,
  suggestClass,
  suggestPlan,
  tooManyNamesMessage,
} from "@/lib/import/links";
import {
  annotateDuplicates,
  autoMapColumns,
  type BeltMaxDegrees,
  type ColumnMapping,
  duplicatedColumns,
  type ImportCounts,
  importCounts,
  importedText,
  type ImportFieldKey,
  type ImportPreviewRow,
  type ImportRow,
  missingRequiredFields,
  prepareImportRows,
  unusedColumns,
} from "@/lib/import/students";
import { UNDO_CONFIRMED_FIELD } from "@/lib/import/undo";
import { uuidSchema } from "@/lib/validations/schemas";
import { can } from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";
import { DATA_NOTICE_VERSION, todayIn } from "@/lib/students/domain";

// Sprint 10a — Server Actions da importação de alunos (plano, seção 3; contrato 10a, seção 2).
// Regra de todas: a academia vem de requireAcademy(slug) (o slug da URL, pelo bind); NENHUM campo
// do formulário ou do arquivo escolhe a academia. Só dono e admin (can.importStudents, e o banco
// confere de novo, inclusive a academia suspensa e o limite de tentativas). O arquivo é lido aqui
// (tipo e tamanho no servidor) e não é guardado em lugar nenhum. A ciência dos dados é a mesma
// versão do cadastro (DATA_NOTICE_VERSION), mandada pelo servidor.
//
// Sprint 10d (contrato 10d, seção 5): a planilha também traz turma e plano, pelo nome. As listas da
// academia são lidas aqui, a de planos só para quem liga alunos a planos (can.manageFinance): para o
// administrador ela nem é lida, e um plano mandado à força é recusado aqui e no banco.
//
// Sprint 16: a prévia também lê quem na academia já usa um e-mail da planilha (responsável, aluno adulto
// e equipe). Sem essa leitura não há prévia: ela mostraria um responsável que não vai para a ficha. E, quando
// a pessoa diz que o e-mail na linha da criança é do responsável, as linhas são refeitas aqui, antes do banco.
// Depois de gravar, os responsáveis que o banco pode ter reaproveitado são lidos de novo: com a prévia aberta, alguém
// pode ter cadastrado um deles ou corrigido a ficha de outro, e o resultado mostraria quem não ficou na ficha.
//
// API para a frente TELAS (useActionState, depois do bind do slug):
//   previewStudentImportAction(slug)  1ª vez: IMPORT_FILE_FIELD + IMPORT_NOTICE_FIELD. Colunas
//                                     reconhecidas → data.step = "preview". Faltou nome ou data de
//                                     nascimento → data.step = "mapping" (a tela mostra os seletores
//                                     mappingFieldName(k) com data.table.headers e manda de novo com
//                                     IMPORT_TABLE_FIELD = JSON.stringify(data.table), sem o arquivo).
//                                     Turma ou plano na planilha → data.step = "links": a tela manda
//                                     tudo de novo com IMPORT_LINKS_FIELD, IMPORT_BILLING_FIELD e
//                                     IMPORT_LINKS_DONE_FIELD, e só então vem a prévia.
//                                     A caixa da prévia (IMPORT_CHILD_EMAILS_FIELD) manda tudo de novo
//                                     também, com a ligação e as respostas que estavam na tela.
//   commitStudentImportAction(slug)   IMPORT_ROWS_FIELD = JSON.stringify(data.rows) da prévia +
//                                     IMPORT_PLANS_FROM_FIELD (data.plansFrom, se houver) +
//                                     IMPORT_NOTICE_FIELD. data.preview traz o resultado gravado.
// Estado inicial: initialActionState (src/lib/forms.ts).

export type ImportStep = "mapping" | "links" | "preview";

export type ImportPreviewData = {
  step: ImportStep;
  /** O nome do arquivo enviado (só para mostrar). */
  fileName: string;
  /** A planilha lida, para religar as colunas sem mandar o arquivo de novo. */
  table: ImportTable;
  /** A ligação usada (automática ou a escolhida). */
  mapping: ColumnMapping;
  /** Campos obrigatórios sem coluna (na etapa "mapping"). */
  missing: ImportFieldKey[];
  /** As linhas normalizadas que vão para a confirmação (vazio na etapa "mapping"). */
  rows: ImportRow[];
  /** A linha da planilha de cada uma (como o Excel numera; UX-M2). */
  lines: number[];
  /** A linha de exemplo do modelo, ignorada (UX-A2); null quando não havia. */
  exampleLine: number | null;
  /** O grau máximo de cada faixa na regra da academia, para o aviso da prévia (UX-A3). */
  maxDegrees: BeltMaxDegrees;
  /** O dia de hoje na academia (AAAA-MM-DD), para as mensagens de cada linha; null se não deu para ler. */
  today: string | null;
  /** As turmas e os planos da planilha, com as respostas; null quando ela não traz nenhum nome. */
  links: ImportLinks | null;
  /** De quando se cobra (AAAA-MM-DD); null quando nenhuma linha recebe plano. */
  plansFrom: string | null;
  /** As colunas da planilha que não entram em lugar nenhum (na prévia). */
  unused: string[];
  /** O e-mail na linha da criança é do responsável, e as linhas já o trazem na ficha dele. */
  childEmailsMoved: boolean;
  // Quem na academia já usa um e-mail da planilha (importEmails): os responsáveis, os alunos adultos que
  // ela não traz e a equipe.
  knownGuardians: KnownGuardian[];
  knownStudents: KnownStudent[];
  team: TeamEmail[];
  preview: ImportPreviewRow[];
  counts: ImportCounts;
};
export type ImportPreviewState = ActionState<ImportPreviewData>;

export type ImportCommitData = {
  rows: ImportRow[];
  preview: ImportPreviewRow[];
  counts: ImportCounts;
  /** Quem tem os e-mails que o banco pode ter reaproveitado (emailsToReread), depois de gravar. Null: não deu para ler. */
  knownGuardians: KnownGuardian[] | null;
};
export type ImportCommitState = ActionState<ImportCommitData>;

/** As telas que mostram o que a planilha grava: alunos, turmas, planos e faixas. */
function revalidateImported(slug: string) {
  for (const path of [
    `/app/${slug}/students`,
    homePath(slug),
    classesPath(slug),
    attendancePath(slug),
    financePath(slug),
    financePlansPath(slug),
    graduationPath(slug),
    startingBeltsPath(slug),
  ])
    revalidatePath(path);
  for (const page of Object.values(ROUTE_FILES)) revalidatePath(page, "page");
}

type TableRead =
  | { ok: true; table: ImportTable; fileName: string; fromFile: boolean }
  | { ok: false; message: string };

/** A planilha: do arquivo (1ª prévia) ou do JSON que voltou da tela (religar colunas). */
async function readTable(formData: FormData): Promise<TableRead> {
  const file = formData.get(IMPORT_FILE_FIELD);
  if (file instanceof File && file.size > 0) {
    if (!isCsvFile(file)) return { ok: false, message: IMPORT_FILE_TYPE };
    if (file.size > CSV_MAX_BYTES) return { ok: false, message: IMPORT_FILE_TOO_LARGE };
    try {
      const { headers, rows, lines } = parseCsv(
        decodeCsvBytes(new Uint8Array(await file.arrayBuffer())),
      );
      const table = { headers, rows, lines };
      return { ok: true, table, fileName: file.name.slice(0, 200), fromFile: true };
    } catch (error) {
      if (error instanceof CsvError) return { ok: false, message: csvErrorMessage(error) };
      throw error;
    }
  }
  const table = parseJsonField(formData.get(IMPORT_TABLE_FIELD), importTableSchema);
  if (table) {
    const name = formData.get(IMPORT_FILE_NAME_FIELD);
    return {
      ok: true,
      table,
      fileName: typeof name === "string" ? name.slice(0, 200) : "",
      fromFile: false,
    };
  }
  // O campo sem arquivo também chega com 0 bytes, mas sem um nome de planilha.
  if (file instanceof File && isCsvFile(file)) return { ok: false, message: IMPORT_FILE_EMPTY };
  return {
    ok: false,
    message: formData.has(IMPORT_TABLE_FIELD) ? IMPORT_INVALID : IMPORT_FILE_REQUIRED,
  };
}

export async function previewStudentImportAction(
  slug: string,
  _prev: ImportPreviewState,
  formData: FormData,
): Promise<ImportPreviewState> {
  const { academy, membership, user } = await requireAcademy(slug);
  if (!can.importStudents(membership.role)) return { status: "error", message: IMPORT_FORBIDDEN };
  if (!noticeConfirmed(formData)) {
    // Os dois avisos juntos quando faltam o arquivo e a ciência (UX-B3).
    const file = formData.get(IMPORT_FILE_FIELD);
    const noFile =
      !(file instanceof File && (file.size > 0 || isCsvFile(file))) &&
      !formData.has(IMPORT_TABLE_FIELD);
    return {
      status: "error",
      message: noFile ? IMPORT_FILE_AND_NOTICE_REQUIRED : IMPORT_NOTICE_REQUIRED,
    };
  }

  const read = await readTable(formData);
  if (!read.ok) return { status: "error", message: read.message };
  const { table, fileName } = read;

  const mapping = read.fromFile
    ? autoMapColumns(table.headers)
    : parseMapping(formData, table.headers.length);
  if (!mapping) return { status: "error", message: IMPORT_INVALID };

  const base = {
    fileName,
    table,
    mapping,
    rows: [] as ImportRow[],
    lines: [] as number[],
    exampleLine: null as number | null,
    maxDegrees: {} as BeltMaxDegrees,
    today: null as string | null,
    links: null as ImportLinks | null,
    plansFrom: null as string | null,
    unused: [] as string[],
    // A resposta é da planilha que estava na tela: um arquivo novo começa sem ela.
    childEmailsMoved: !read.fromFile && childEmailsMoved(formData),
    knownGuardians: [] as KnownGuardian[],
    knownStudents: [] as KnownStudent[],
    team: [] as TeamEmail[],
    preview: [] as ImportPreviewRow[],
    counts: importCounts([]),
  };
  const missing = missingRequiredFields(mapping);
  if (missing.length > 0) {
    // Da 1ª vez (o arquivo), é só a próxima etapa; depois da ligação manual, é um erro dela.
    const data = { ...base, step: "mapping" as const, missing };
    return read.fromFile
      ? { status: "success", data }
      : { status: "error", message: IMPORT_MAPPING_REQUIRED, data };
  }
  if (duplicatedColumns(mapping).length > 0)
    return {
      status: "error",
      message: IMPORT_MAPPING_DUPLICATED,
      data: { ...base, step: "mapping", missing: [] },
    };
  const longCells = longCellsMessage(table, mapping);
  if (longCells)
    return {
      status: "error",
      message: longCells,
      data: { ...base, step: "mapping", missing: [] },
    };

  const { rows: sheetRows, names, lines, exampleLine } = prepareImportRows(table, mapping);

  // As turmas e os planos da planilha (Sprint 10d). O administrador não liga planos.
  const linksPlans = can.manageFinance(membership.role);
  const sheetClasses = sheetNames(names.map((name) => name.className));
  const sheetPlans = sheetNames(names.map((name) => name.planName));
  const wrongColumns = [
    { field: "class_name" as const, count: sheetClasses.names.length },
    { field: "plan_name" as const, count: linksPlans ? sheetPlans.names.length : 0 },
  ].filter(({ count }) => count > IMPORT_MAX_NAMES);
  if (wrongColumns.length > 0)
    return {
      status: "error",
      message: wrongColumns
        .map(({ field, count }) =>
          tooManyNamesMessage(field, table.headers[mapping[field] ?? -1] ?? "", count),
        )
        .join(" "),
      data: { ...base, step: "mapping", missing: [] },
    };

  let links: ImportLinks | null = null;
  if (sheetClasses.names.length > 0 || sheetPlans.names.length > 0) {
    const given = parseLinkAnswers(formData);
    if (!given) return { status: "error", message: IMPORT_INVALID };
    const lists = await academyLists(academy.id, {
      classes: sheetClasses.names.length > 0,
      plans: sheetPlans.names.length > 0 && linksPlans,
    });
    if (!lists) return { status: "error", message: IMPORT_LINKS_UNAVAILABLE };
    links = {
      classes: lists.classes && {
        ...sheetClasses,
        options: lists.classes,
        answers: linkAnswers(sheetClasses.names, given.classes, lists.classes, suggestClass),
      },
      plans: lists.plans && {
        ...sheetPlans,
        ...lists.plans,
        answers: linkAnswers(sheetPlans.names, given.plans, lists.plans.options, suggestPlan),
        billing: parseBilling(formData),
      },
      plansForOwner: sheetPlans.names.length > 0 && !linksPlans,
    };
    const data = { ...base, step: "links" as const, missing: [], links };
    if (!linksDone(formData)) return { status: "success", data };
    // Arquivada enquanto a pessoa escolhia: a resposta saiu, e ela confere o que ficou.
    if (links.classes && hasUnknownLinks(given.classes, links.classes.options))
      return { status: "error", message: IMPORT_CLASS_INVALID, data };
    if (links.plans && hasUnknownLinks(given.plans, links.plans.options))
      return { status: "error", message: IMPORT_PLAN_INVALID, data };
    // Sem nada cadastrado não há o que escolher: segue sem.
    const unanswered = [links.classes, links.plans].some(
      (part) => part && part.options.length > 0 && part.answers.length < part.names.length,
    );
    if (unanswered) return { status: "error", message: IMPORT_LINKS_REQUIRED, data };
  }
  const linkedRows = applyLinks(
    sheetRows,
    names,
    links?.classes?.answers ?? [],
    links?.plans?.answers ?? [],
  );
  const plansFrom =
    links?.plans && linkedRows.some((row) => row.plan_id)
      ? plansStart(links.plans.billing, links.plans.today)
      : null;
  // Sem plano, o vencimento não vai para lugar nenhum; do administrador, nem o plano vai.
  const ignored: ImportFieldKey[] = plansFrom
    ? []
    : linksPlans
      ? ["due_day"]
      : ["plan_name", "due_day"];
  const unused = unusedColumns(table, mapping, ignored);

  const [maxDegrees, today] = await Promise.all([
    academyMaxDegrees(academy.id),
    academyToday(academy.id),
  ]);
  const rows = base.childEmailsMoved ? moveChildEmails(linkedRows, today).rows : linkedRows;
  if (rows.length === 0) {
    // Só a linha de exemplo do modelo: nada para o banco conferir (UX-A2).
    return {
      status: "success",
      data: { ...base, step: "preview", missing: [], exampleLine, maxDegrees, today },
    };
  }
  const result = await previewStudentImport(academy.id, rows, DATA_NOTICE_VERSION, plansFrom);
  if (!result.ok) return { status: "error", message: result.message };
  const preview = annotateDuplicates(rows, result.rows);
  // O mesmo e-mail é a mesma pessoa: sem saber quem já tem ficha, a prévia mostraria o responsável errado.
  const known = await loadSection(peopleWithEmails(academy.id, user, rows, preview, today));
  if (!known.ok) return { status: "error", message: IMPORT_PEOPLE_UNAVAILABLE };
  return {
    status: "success",
    data: {
      ...base,
      step: "preview",
      missing: [],
      rows,
      lines,
      exampleLine,
      maxDegrees,
      today,
      links,
      plansFrom,
      unused,
      ...known.value,
      preview,
      counts: importCounts(preview),
    },
  };
}

/** Quem na academia já usa um e-mail da planilha. Sem e-mail nenhum, não há o que ler. */
async function peopleWithEmails(
  academyId: string,
  user: { email: string; fullName: string },
  rows: readonly ImportRow[],
  preview: readonly ImportPreviewRow[],
  today: string | null,
): Promise<Pick<ImportPreviewData, "knownGuardians" | "knownStudents" | "team">> {
  const { guardians, adults, all } = sheetEmails(rows, preview, today);
  const [knownGuardians, students, team] = await Promise.all([
    guardians.size > 0 ? listKnownGuardians(academyId, guardians) : [],
    adults.size > 0 ? listKnownStudents(academyId, adults) : [],
    all.size > 0 ? listTeamEmails(academyId, all) : [],
  ]);
  // O de quem importa vem da sessão: ele pode estar na equipe sem ter passado por um convite.
  const own = emailKey(user.email);
  return {
    knownGuardians,
    knownStudents: studentsOutsideSheet(students, rows, preview, today),
    team: [
      ...(all.has(own) ? [{ email: own, name: user.fullName, you: true }] : []),
      ...team.filter(({ email }) => email !== own).map((member) => ({ ...member, you: false })),
    ],
  };
}

/**
 * As turmas e os planos ativos da academia para a etapa "Turmas e planos", só o que a planilha pede.
 * Null quando não deu para ler: sem a lista, a pessoa não tem o que escolher.
 */
async function academyLists(academyId: string, wanted: { classes: boolean; plans: boolean }) {
  try {
    const [classes, plans, settings] = await Promise.all([
      wanted.classes ? listClassOptions(academyId) : null,
      wanted.plans ? listPlans(academyId) : null,
      wanted.plans ? getFinanceSettings(academyId) : null,
    ]);
    return {
      classes,
      plans:
        plans && settings
          ? {
              options: plans.active.map(({ id, name, amountCents }) => ({ id, name, amountCents })),
              today: settings.today,
              defaultDueDay: settings.defaultDueDay,
            }
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * O grau máximo de cada faixa na regra de graduação da academia (o maior entre as trilhas). Só
 * para o aviso da prévia: sem a regra (falha ao ler), a prévia mostra o grau sem aviso.
 */
async function academyMaxDegrees(academyId: string): Promise<BeltMaxDegrees> {
  try {
    const out: BeltMaxDegrees = {};
    for (const system of await getBeltSystems(academyId))
      for (const level of system.levels)
        if (level.active) out[level.belt] = Math.max(out[level.belt] ?? 0, level.maxDegrees);
    return out;
  } catch {
    return {};
  }
}

/**
 * O dia de hoje no fuso da academia, para a prévia acusar a matrícula no futuro junto com os outros
 * problemas da linha. Quem recusa é o banco: sem o fuso (falha ao ler), fica só a mensagem dele.
 */
async function academyToday(academyId: string): Promise<string | null> {
  try {
    return todayIn((await getAcademySettings(academyId)).timezone);
  } catch {
    return null;
  }
}

export async function commitStudentImportAction(
  slug: string,
  _prev: ImportCommitState,
  formData: FormData,
): Promise<ImportCommitState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.importStudents(membership.role)) return { status: "error", message: IMPORT_FORBIDDEN };
  if (!noticeConfirmed(formData)) return { status: "error", message: IMPORT_NOTICE_REQUIRED };
  const rows = parseImportRows(formData.get(IMPORT_ROWS_FIELD));
  if (!rows) return { status: "error", message: IMPORT_INVALID };
  const withPlans = rows.some((row) => row.plan_id);
  if (withPlans && !can.manageFinance(membership.role))
    return { status: "error", message: IMPORT_PLAN_FORBIDDEN };

  const result = await commitStudentImport(
    academy.id,
    rows,
    DATA_NOTICE_VERSION,
    withPlans ? parsePlansFrom(formData) : null,
  );
  if (!result.ok) return { status: "error", message: result.message };
  revalidateImported(slug);
  const preview = annotateDuplicates(rows, result.rows);
  const counts = importCounts(preview);
  const emails = emailsToReread(rows, preview);
  // Já está gravado: a falha desta leitura não é um erro da importação.
  const known = await (emails.size > 0
    ? loadSection(listKnownGuardians(academy.id, emails))
    : emptySection<KnownGuardian[]>([]));
  return {
    status: "success",
    message: `${importedText(counts)}.`,
    data: { rows, preview, counts, knownGuardians: known.ok ? known.value : null },
  };
}

const undoConfirmedSchema = z.array(uuidSchema).min(1).max(1000);

/**
 * Desfaz uma importação (Sprint 11b): o banco confere o papel, o prazo de 7 dias e, aluno por aluno, se
 * alguém já o usou. O que volta é o que ele apagou de fato, e não o que a prévia da tela dizia.
 */
export async function undoStudentImportAction(
  slug: string,
  importId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.importStudents(membership.role)) return { status: "error", message: IMPORT_FORBIDDEN };
  const confirmed = parseJsonField(formData.get(UNDO_CONFIRMED_FIELD), undoConfirmedSchema);
  if (!confirmed) return { status: "error", message: GENERIC_ERROR };
  const result = await undoStudentImport(academy.id, importId, confirmed);
  // Também na recusa: a lista da tela pode ter ficado velha, e a frase manda olhar de novo.
  revalidatePath(`/app/${slug}/students/import/undo`, "layout");
  if (!result.ok) return { status: "error", message: result.message };
  const removed = result.rows.filter((row) => row.reason === null).length;
  if (removed === 0)
    return {
      status: "error",
      message: "Nenhum aluno foi apagado. Veja abaixo por que cada um fica.",
    };
  revalidateImported(slug);
  return {
    status: "success",
    message: `${removed === 1 ? "1 aluno apagado" : `${removed} alunos apagados`}. Você pode importar a planilha corrigida.`,
  };
}
