import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import type { UntypedClient, DbResult } from "@/lib/actions/db";
import {
  AGE_DIVISIONS,
  type AgeDivision,
  CHAMPIONSHIP_STATUSES,
  type ChampionshipStatus,
  ENTRY_STATUSES,
  type EntryStatus,
  isBrazilUf,
  isCheckStale,
  isOrganizer,
  isSafeOfficialUrl,
  monthRange,
  ORGANIZERS,
  type Organizer,
  PLACEMENTS,
  type Placement,
} from "@/lib/championships/domain";
import { isCalendarDate } from "@/lib/classes/domain";
import { isUuid } from "@/lib/data/classes";
import { BELT_LABELS, type BeltColor } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// Sprint 08b — o DAL dos campeonatos (contrato, seção 2). A academia vem SEMPRE de
// requireAcademy(slug) (a URL); nada aqui aceita academy_id de formulário. Inscrições e resultados
// só pelas funções do banco (competition_entries e competition_results não têm SELECT direto,
// por causa do filtro do professor). O catálogo da plataforma é lido direto da tabela (SELECT do
// catálogo para `authenticated`, só as colunas públicas). Enquanto src/types/database.ts não tiver
// as funções novas, o cliente vai sem tipo (untyped) e TODO retorno passa por Zod: formato
// inesperado vira erro genérico, nunca dado torto na tela. O link oficial que não passa em
// isSafeOfficialUrl vira null (a tela nunca monta um link que o app não conferiu).

const CHAMPIONSHIPS_ERROR = "Falha ao carregar os campeonatos.";
const ENTRIES_ERROR = "Falha ao carregar os atletas do campeonato.";
const MEDALS_ERROR = "Falha ao carregar o quadro de medalhas.";

// ---------------------------------------------------------------------------- tipos exportados
export type Championship = {
  id: string;
  name: string;
  organizer: Organizer;
  /** UF da federação estadual (só com organizer = state_federation). */
  organizerState: string | null;
  city: string | null;
  state: string | null;
  /** AAAA-MM-DD. */
  startsOn: string;
  endsOn: string;
  registrationDeadline: string | null;
  /** Só um link que passou em isSafeOfficialUrl; senão null. */
  officialUrl: string | null;
  status: ChampionshipStatus;
  /** Instante da última conferência (timestamptz). */
  checkedAt: string | null;
  notes: string | null;
  /** true: evento local da academia; false: catálogo BeltFlow. */
  isAcademyEvent: boolean;
  /** Atletas da academia marcados no evento. */
  athletesCount: number;
  /** Conferência há mais de 30 dias (do banco). */
  stale: boolean;
  /** Só get_championship traz o arquivado (a ficha do aluno e o quadro apontam para ele). */
  archivedAt: string | null;
};

export type CompetitionResult = {
  placement: Placement;
  notes: string | null;
  recordedAt: string | null;
};

export type CompetitionEntry = {
  id: string;
  championshipId: string;
  studentId: string;
  studentName: string;
  belt: BeltColor;
  ageDivision: AgeDivision;
  weightDivision: string;
  isOpenClass: boolean;
  status: EntryStatus;
  result: CompetitionResult | null;
  /** Quem chama pode mexer nesta inscrição (o professor, só nos alunos das turmas dele). */
  canManage: boolean;
};

export type StudentCompetition = {
  entryId: string;
  championshipId: string;
  championshipName: string;
  organizer: Organizer | null;
  championshipStatus: ChampionshipStatus | null;
  startsOn: string;
  endsOn: string;
  city: string | null;
  state: string | null;
  officialUrl: string | null;
  isAcademyEvent: boolean;
  belt: BeltColor;
  ageDivision: AgeDivision;
  weightDivision: string;
  isOpenClass: boolean;
  status: EntryStatus;
  placement: Placement | null;
  resultNotes: string | null;
  canManage: boolean;
};

export type MedalBoardRow = {
  championshipId: string;
  name: string;
  startsOn: string;
  gold: number;
  silver: number;
  bronze: number;
  participated: number;
};

/** O evento do catálogo como o editor da plataforma vê (inclui os arquivados). */
export type PlatformChampionship = Omit<Championship, "isAcademyEvent" | "athletesCount"> & {
  updatedAt: string | null;
};

// ---------------------------------------------------------------------------- formatos do banco
const beltSchema = z.custom<BeltColor>(
  (v) => typeof v === "string" && Object.hasOwn(BELT_LABELS, v),
);
const text = z
  .string()
  .nullish()
  .transform((v) => (v === undefined || v === null || v === "" ? null : v));
const nullableDate = dbDate.nullish().transform((v) => v ?? null);
const count = dbNumeric
  .nullish()
  .transform((v) => (v === null || v === undefined ? 0 : Math.max(0, Math.trunc(v))));
const safeUrl = z
  .string()
  .nullish()
  .transform((v) => (isSafeOfficialUrl(v) ? v : null));

const championshipBase = {
  id: dbUuid,
  name: z.string().min(1),
  organizer: z.enum(ORGANIZERS),
  organizer_state: text,
  city: text,
  state: text,
  starts_on: dbDate,
  ends_on: nullableDate,
  registration_deadline: nullableDate,
  official_url: safeUrl,
  status: z.enum(CHAMPIONSHIP_STATUSES),
  checked_at: dbTimestamp.nullish(),
  notes: text,
};

const championshipRowSchema = z
  .object({
    ...championshipBase,
    is_academy_event: z.boolean().nullish(),
    athletes_count: count,
    stale: z.boolean().nullish(),
    archived_at: dbTimestamp.nullish(),
  })
  .transform((r): Championship => ({
    id: r.id,
    name: r.name,
    organizer: r.organizer,
    organizerState: r.organizer_state,
    city: r.city,
    state: r.state,
    startsOn: r.starts_on,
    endsOn: r.ends_on ?? r.starts_on,
    registrationDeadline: r.registration_deadline,
    officialUrl: r.official_url,
    status: r.status,
    checkedAt: r.checked_at ?? null,
    notes: r.notes,
    isAcademyEvent: r.is_academy_event === true,
    athletesCount: r.athletes_count,
    // Sem a marca do banco, vale a conta local (a opção que mais avisa).
    stale: r.stale ?? isCheckStale(r.checked_at ?? null),
    archivedAt: r.archived_at ?? null,
  }));

const platformRowSchema = z
  .object({
    ...championshipBase,
    archived_at: dbTimestamp.nullish(),
    updated_at: dbTimestamp.nullish(),
  })
  .transform((r): PlatformChampionship => ({
    id: r.id,
    name: r.name,
    organizer: r.organizer,
    organizerState: r.organizer_state,
    city: r.city,
    state: r.state,
    startsOn: r.starts_on,
    endsOn: r.ends_on ?? r.starts_on,
    registrationDeadline: r.registration_deadline,
    officialUrl: r.official_url,
    status: r.status,
    checkedAt: r.checked_at ?? null,
    notes: r.notes,
    stale: isCheckStale(r.checked_at ?? null),
    archivedAt: r.archived_at ?? null,
    updatedAt: r.updated_at ?? null,
  }));

// As colunas de list_competition_entries (migration 20261229000100): entry_id, o nome do aluno, o
// resultado (placement, result_notes, recorded_at) e can_manage. `id` também é aceito.
const entryRowSchema = z
  .object({
    id: dbUuid.nullish(),
    entry_id: dbUuid.nullish(),
    championship_id: dbUuid,
    student_id: dbUuid,
    student_name: z.string().nullish(),
    student_full_name: z.string().nullish(),
    belt: beltSchema,
    age_division: z.enum(AGE_DIVISIONS),
    weight_division: z.string().nullish(),
    is_open_class: z.boolean().nullish(),
    status: z.enum(ENTRY_STATUSES),
    placement: z.enum(PLACEMENTS).nullish(),
    result_notes: text,
    notes: text,
    recorded_at: dbTimestamp.nullish(),
    can_manage: z.boolean().nullish(),
  })
  .refine((r) => Boolean(r.id ?? r.entry_id))
  .transform((r): CompetitionEntry => ({
    id: (r.id ?? r.entry_id) as string,
    championshipId: r.championship_id,
    studentId: r.student_id,
    studentName: r.student_name ?? r.student_full_name ?? "",
    belt: r.belt,
    ageDivision: r.age_division,
    weightDivision: r.weight_division ?? "",
    isOpenClass: r.is_open_class === true,
    status: r.status,
    result: r.placement
      ? {
          placement: r.placement,
          notes: r.result_notes ?? r.notes,
          recordedAt: r.recorded_at ?? null,
        }
      : null,
    // Sem a marca explícita, não oferece (a opção mais segura; o banco decide de novo).
    canManage: r.can_manage === true,
  }));

const studentCompetitionRowSchema = z
  .object({
    entry_id: dbUuid.nullish(),
    id: dbUuid.nullish(),
    championship_id: dbUuid,
    championship_name: z.string().nullish(),
    name: z.string().nullish(),
    organizer: z.enum(ORGANIZERS).nullish(),
    championship_status: z.enum(CHAMPIONSHIP_STATUSES).nullish(),
    starts_on: dbDate,
    ends_on: nullableDate,
    city: text,
    state: text,
    official_url: safeUrl,
    is_academy_event: z.boolean().nullish(),
    belt: beltSchema,
    age_division: z.enum(AGE_DIVISIONS),
    weight_division: z.string().nullish(),
    is_open_class: z.boolean().nullish(),
    status: z.enum(ENTRY_STATUSES),
    placement: z.enum(PLACEMENTS).nullish(),
    result_notes: text,
    can_manage: z.boolean().nullish(),
  })
  .refine((r) => Boolean(r.entry_id ?? r.id) && Boolean(r.championship_name ?? r.name))
  .transform((r): StudentCompetition => ({
    entryId: (r.entry_id ?? r.id) as string,
    championshipId: r.championship_id,
    championshipName: (r.championship_name ?? r.name) as string,
    organizer: r.organizer ?? null,
    championshipStatus: r.championship_status ?? null,
    startsOn: r.starts_on,
    endsOn: r.ends_on ?? r.starts_on,
    city: r.city,
    state: r.state,
    officialUrl: r.official_url,
    isAcademyEvent: r.is_academy_event === true,
    belt: r.belt,
    ageDivision: r.age_division,
    weightDivision: r.weight_division ?? "",
    isOpenClass: r.is_open_class === true,
    status: r.status,
    placement: r.placement ?? null,
    resultNotes: r.result_notes,
    canManage: r.can_manage === true,
  }));

const medalRowSchema = z
  .object({
    championship_id: dbUuid,
    name: z.string(),
    starts_on: dbDate,
    gold: count,
    silver: count,
    bronze: count,
    participated: count,
  })
  .transform((r): MedalBoardRow => ({
    championshipId: r.championship_id,
    name: r.name,
    startsOn: r.starts_on,
    gold: r.gold,
    silver: r.silver,
    bronze: r.bronze,
    participated: r.participated,
  }));

/** As colunas públicas do catálogo (o SELECT direto da plataforma). */
export const PLATFORM_CHAMPIONSHIP_COLUMNS =
  "id, name, organizer, organizer_state, city, state, starts_on, ends_on, registration_deadline, official_url, status, checked_at, notes, archived_at, updated_at";

/** Recusa nossa de "não existe" (inclusive o evento de outra academia). */
function isNotFound(error: { message?: string } | null): boolean {
  return error?.message === "not_found" || error?.message === "championship_not_found";
}

// ---------------------------------------------------------------------------- leitura da academia
export type ListChampionshipsOptions = {
  /** A partir de (AAAA-MM-DD). */
  from?: string;
  /** UF do evento. */
  state?: string;
  organizer?: string;
  /** Inclui os que já acabaram ("Passados"). */
  includePast?: boolean;
  /** Só os eventos que tocam o mês "AAAA-MM" (inclui os passados desse mês). */
  month?: string;
};

/**
 * Catálogo BeltFlow + eventos da academia (list_championships), sem arquivados, próximos
 * primeiro. Filtro fora do formato (UF, organizador, data ou mês) não vai ao banco: lista vazia.
 */
export async function listChampionships(
  academyId: string,
  options: ListChampionshipsOptions = {},
): Promise<Championship[]> {
  if (!isUuid(academyId)) return [];
  if (options.from !== undefined && !isCalendarDate(options.from)) return [];
  if (options.state !== undefined && !isBrazilUf(options.state)) return [];
  if (options.organizer !== undefined && !isOrganizer(options.organizer)) return [];
  let range: { from: string; to: string } | null = null;
  if (options.month !== undefined) {
    range = monthRange(options.month);
    if (!range) return [];
  }
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("list_championships", {
    p_academy_id: academyId,
    p_from: range ? range.from : (options.from ?? null),
    p_state: options.state ?? null,
    p_organizer: options.organizer ?? null,
    p_include_past: range ? true : options.includePast === true,
  });
  if (error) throw new Error(CHAMPIONSHIPS_ERROR);
  const rows = parseRows(championshipRowSchema, data, CHAMPIONSHIPS_ERROR);
  if (!range) return rows;
  const { from, to } = range;
  return rows.filter((c) => c.startsOn <= to && c.endsOn >= from);
}

/**
 * Um evento (get_championship), também o arquivado (archivedAt preenchido: a ficha do aluno e o
 * quadro de medalhas apontam para ele). null: id inválido, de outra academia ou inexistente.
 */
export async function getChampionship(
  academyId: string,
  championshipId: string,
): Promise<Championship | null> {
  if (!isUuid(academyId) || !isUuid(championshipId)) return null;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("get_championship", {
    p_academy_id: academyId,
    p_championship_id: championshipId,
  });
  if (error) {
    if (isNotFound(error)) return null;
    throw new Error(CHAMPIONSHIPS_ERROR);
  }
  const [row] = parseRows(championshipRowSchema, data, CHAMPIONSHIPS_ERROR);
  return row ?? null;
}

/**
 * Os atletas da academia no evento, com o resultado (list_competition_entries). O professor recebe
 * o que o banco deixa (o filtro das turmas é do banco). Evento de outra academia: lista vazia.
 */
export async function listCompetitionEntries(
  academyId: string,
  championshipId: string,
): Promise<CompetitionEntry[]> {
  if (!isUuid(academyId) || !isUuid(championshipId)) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("list_competition_entries", {
    p_academy_id: academyId,
    p_championship_id: championshipId,
  });
  if (error) {
    if (isNotFound(error)) return [];
    throw new Error(ENTRIES_ERROR);
  }
  return parseRows(entryRowSchema, data, ENTRIES_ERROR);
}

/** O histórico de campeonatos do aluno, para a ficha (student_competitions). */
export async function studentCompetitions(
  academyId: string,
  studentId: string,
): Promise<StudentCompetition[]> {
  if (!isUuid(academyId) || !isUuid(studentId)) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("student_competitions", {
    p_academy_id: academyId,
    p_student_id: studentId,
  });
  if (error) {
    if (isNotFound(error)) return [];
    throw new Error(ENTRIES_ERROR);
  }
  return parseRows(studentCompetitionRowSchema, data, ENTRIES_ERROR);
}

export const MEDAL_BOARD_MIN_YEAR = 2000;
export const MEDAL_BOARD_MAX_YEAR = 2100;

/** Quadro de medalhas do ano, por evento (medal_board). O total sai de medalTotals (domain). */
export async function medalBoard(academyId: string, year: number): Promise<MedalBoardRow[]> {
  if (!isUuid(academyId)) return [];
  if (!Number.isInteger(year) || year < MEDAL_BOARD_MIN_YEAR || year > MEDAL_BOARD_MAX_YEAR)
    return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("medal_board", {
    p_academy_id: academyId,
    p_year: year,
  });
  if (error) throw new Error(MEDALS_ERROR);
  return parseRows(medalRowSchema, data, MEDALS_ERROR);
}

// ---------------------------------------------------------------------------- candidatos
/** Um aluno que quem chama pode inscrever no evento (o seletor de "Inscrever aluno"). */
export type CompetitionCandidate = {
  id: string;
  fullName: string;
  registrationNumber: number;
  /** A faixa da graduação atual ou, sem ela, a declarada; null se não há nenhuma. */
  belt: BeltColor | null;
  degree: number | null;
  isMinor: boolean;
};

const candidateRowSchema = z
  .object({
    student_id: dbUuid,
    full_name: z.string().min(1),
    registration_number: dbNumeric,
    belt: beltSchema.nullish(),
    degree: dbNumeric.nullish(),
    is_minor: z.boolean().nullish(),
  })
  .refine((r) => Number.isInteger(r.registration_number) && r.registration_number > 0)
  .transform((r): CompetitionCandidate => ({
    id: r.student_id,
    fullName: r.full_name,
    registrationNumber: r.registration_number,
    belt: r.belt ?? null,
    degree: r.degree === null || r.degree === undefined ? null : Math.trunc(r.degree),
    isMinor: r.is_minor === true,
  }));

const CANDIDATES_ERROR = "Falha ao carregar os alunos.";
const CANDIDATES_PAGE = 1000;

/**
 * Os alunos que quem chama pode inscrever no evento (list_competition_candidates, revisão SEG-B4):
 * a regra é a do banco (a mesma de save_competition_entry): da academia, não arquivados,
 * experimentais, ativos ou afastados e, para o professor, só os das turmas dele. Por nome. Evento de
 * outra academia ou id inválido: lista vazia; arquivado ou cancelado: o banco devolve vazio.
 */
export async function listCompetitionCandidates(
  academyId: string,
  championshipId: string,
): Promise<CompetitionCandidate[]> {
  if (!isUuid(academyId) || !isUuid(championshipId)) return [];
  const supabase = untyped(await createClient());
  const rows: CompetitionCandidate[] = [];
  // A API devolve no máximo uma página por chamada: pede até vir uma página incompleta.
  for (let from = 0; ; from += CANDIDATES_PAGE) {
    const query = supabase.rpc("list_competition_candidates", {
      p_academy_id: academyId,
      p_championship_id: championshipId,
    }) as unknown as { range(from: number, to: number): PromiseLike<DbResult> };
    const { data, error } = await query.range(from, from + CANDIDATES_PAGE - 1);
    if (error) {
      if (isNotFound(error)) return [];
      throw new Error(CANDIDATES_ERROR);
    }
    const page = parseRows(candidateRowSchema, data, CANDIDATES_ERROR);
    rows.push(...page);
    if (page.length < CANDIDATES_PAGE) return rows;
  }
}

// ---------------------------------------------------------------------------- plataforma
// O filtro `is` (academy_id nulo) não está no recorte do construtor de db.ts: um tipo local.
type CatalogQuery = {
  select(columns: string): CatalogQuery;
  eq(column: string, value: unknown): CatalogQuery;
  is(column: string, value: null): CatalogQuery;
  order(column: string, options?: { ascending?: boolean }): CatalogQuery;
  maybeSingle(): CatalogQuery;
} & PromiseLike<DbResult>;

function catalog(client: UntypedClient): CatalogQuery {
  return client.from("championships") as unknown as CatalogQuery;
}

/**
 * O catálogo BeltFlow para o editor da plataforma (/platform/championships), arquivados inclusive,
 * do mais novo ao mais antigo. A página confere isPlatformAdmin antes; a escrita é só pelas RPCs
 * platform_* (que conferem platform_admins de novo).
 */
export async function listPlatformChampionships(): Promise<PlatformChampionship[]> {
  const supabase = untyped(await createClient());
  const { data, error } = await catalog(supabase)
    .select(PLATFORM_CHAMPIONSHIP_COLUMNS)
    .is("academy_id", null)
    .order("starts_on", { ascending: false });
  if (error) throw new Error(CHAMPIONSHIPS_ERROR);
  return parseRows(platformRowSchema, data, CHAMPIONSHIPS_ERROR);
}

/** Um evento do catálogo para o formulário de edição da plataforma; null se não existe. */
export async function getPlatformChampionship(
  championshipId: string,
): Promise<PlatformChampionship | null> {
  if (!isUuid(championshipId)) return null;
  const supabase = untyped(await createClient());
  const { data, error } = await catalog(supabase)
    .select(PLATFORM_CHAMPIONSHIP_COLUMNS)
    .eq("id", championshipId)
    .is("academy_id", null)
    .maybeSingle();
  if (error) throw new Error(CHAMPIONSHIPS_ERROR);
  if (!data) return null;
  const [row] = parseRows(platformRowSchema, [data], CHAMPIONSHIPS_ERROR);
  return row ?? null;
}
