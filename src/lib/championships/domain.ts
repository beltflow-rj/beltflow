import { UNSAFE_CHAR_RANGES } from "@/lib/actions/messages";
import { formatInTimeZone } from "@/lib/classes/domain";

// Sprint 08b — campeonatos (contrato docs/sprints/sprint-08/CONTRACT_08B.md, seções 1 e 2). As
// listas são as mesmas dos CHECK nomeados do banco; os rótulos são os do contrato. Nada aqui busca
// o site do evento (C2): o link oficial só é conferido no formato e aberto pela pessoa, numa aba
// nova. Nada de peso medido (C3, D-S8-10): weight_division é só o NOME da categoria.

// ---------------------------------------------------------------------------- listas
export const ORGANIZERS = ["ibjjf", "cbjj", "cbjje", "ajp", "state_federation", "other"] as const;
export type Organizer = (typeof ORGANIZERS)[number];

export const CHAMPIONSHIP_STATUSES = [
  "announced",
  "registration_open",
  "registration_closed",
  "finished",
  "cancelled",
] as const;
export type ChampionshipStatus = (typeof CHAMPIONSHIP_STATUSES)[number];

export const AGE_DIVISIONS = [
  "kids",
  "infant",
  "juvenile",
  "adult",
  "master_1",
  "master_2",
  "master_3",
  "master_4",
  "master_5",
  "master_6",
  "master_7",
] as const;
export type AgeDivision = (typeof AGE_DIVISIONS)[number];

export const ENTRY_STATUSES = ["interested", "registered", "confirmed", "withdrew"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const PLACEMENTS = [
  "gold",
  "silver",
  "bronze",
  "participated",
  "disqualified",
  "no_show",
] as const;
export type Placement = (typeof PLACEMENTS)[number];

/** As 27 UFs (o banco confere o mesmo formato: duas letras maiúsculas). */
export const BRAZIL_UFS = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
] as const;
export type BrazilUf = (typeof BRAZIL_UFS)[number];

export function isBrazilUf(value: unknown): value is BrazilUf {
  return typeof value === "string" && (BRAZIL_UFS as readonly string[]).includes(value);
}

export function isOrganizer(value: unknown): value is Organizer {
  return typeof value === "string" && (ORGANIZERS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------- limites (os do banco)
export const CHAMPIONSHIP_NAME_MIN = 3;
export const CHAMPIONSHIP_NAME_MAX = 120;
export const CHAMPIONSHIP_CITY_MIN = 2;
export const CHAMPIONSHIP_CITY_MAX = 80;
export const CHAMPIONSHIP_NOTES_MAX = 300;
export const OFFICIAL_URL_MAX = 300;
export const WEIGHT_DIVISION_MAX = 40;
export const RESULT_NOTES_MAX = 300;
/** Conferência mais antiga que isto aparece em destaque (o `stale` do banco usa o mesmo prazo). */
export const STALE_CHECK_DAYS = 30;

// ---------------------------------------------------------------------------- rótulos
export const ORGANIZER_LABELS: Record<Organizer, string> = {
  ibjjf: "IBJJF",
  cbjj: "CBJJ",
  cbjje: "CBJJE",
  ajp: "AJP Tour",
  state_federation: "Federação estadual",
  other: "Outro",
};

/** "Federação estadual (SP)" quando há a UF; os outros, o rótulo da lista. */
export function organizerLabel(organizer: Organizer, organizerState?: string | null): string {
  if (organizer === "state_federation")
    return organizerState
      ? `${ORGANIZER_LABELS.state_federation} (${organizerState})`
      : ORGANIZER_LABELS.state_federation;
  return ORGANIZER_LABELS[organizer];
}

export const CHAMPIONSHIP_STATUS_LABELS: Record<ChampionshipStatus, string> = {
  announced: "Anunciado",
  registration_open: "Inscrições abertas",
  registration_closed: "Inscrições encerradas",
  finished: "Realizado",
  cancelled: "Cancelado",
};

/**
 * Rótulos neutros, sem faixa de idade: cada evento define as idades no regulamento (contrato,
 * seção 1). A tela mostra AGE_DIVISION_NOTE junto do campo.
 */
export const AGE_DIVISION_LABELS: Record<AgeDivision, string> = {
  kids: "Kids",
  infant: "Infantil",
  juvenile: "Juvenil",
  adult: "Adulto",
  master_1: "Master 1",
  master_2: "Master 2",
  master_3: "Master 3",
  master_4: "Master 4",
  master_5: "Master 5",
  master_6: "Master 6",
  master_7: "Master 7",
};
export const AGE_DIVISION_NOTE = "As idades de cada divisão seguem o regulamento do evento.";

export const ENTRY_STATUS_LABELS: Record<EntryStatus, string> = {
  interested: "Interessado",
  registered: "Inscrito",
  confirmed: "Confirmado",
  withdrew: "Desistiu",
};

export const PLACEMENT_LABELS: Record<Placement, string> = {
  gold: "Ouro",
  silver: "Prata",
  bronze: "Bronze",
  participated: "Participou",
  disqualified: "Desclassificado",
  no_show: "Não compareceu",
};

/** As colocações que viram medalha no quadro. */
export const MEDAL_PLACEMENTS = ["gold", "silver", "bronze"] as const;
export type MedalPlacement = (typeof MEDAL_PLACEMENTS)[number];

export function isMedal(placement: Placement | null | undefined): placement is MedalPlacement {
  return placement === "gold" || placement === "silver" || placement === "bronze";
}

/** "Absoluto" ao lado da categoria quando a inscrição é no absoluto. */
export const OPEN_CLASS_LABEL = "Absoluto";

/** Aviso fixo do topo da lista (plano, seção 4.1). */
export const CHAMPIONSHIPS_DISCLAIMER =
  "Datas e regras podem mudar. Confira sempre no site oficial.";

// ---------------------------------------------------------------------------- link oficial (C2)
// Espelho de private.is_safe_official_url (o CHECK do banco): de 12 a 300 caracteres, `https://`
// minúsculo, domínio com rótulos válidos e terminação de letras (nada de IP, localhost nem
// usuário@ embutido: https://site-oficial@outro.site engana quem lê), porta opcional e um caminho
// sem espaço, caractere de controle, aspas, < > \, espaço inquebrável nem caractere invisível.
const OFFICIAL_URL_PATTERN = new RegExp(
  "^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*" +
    "\\.[A-Za-z]{2,63}(:[0-9]{1,5})?" +
    '([/?#][^\\s\\u0000-\\u001f\\u007f-\\u009f"<>\\\\\\u00a0\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]*)?$',
);
export const OFFICIAL_URL_MIN = 12;

export function isSafeOfficialUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < OFFICIAL_URL_MIN || value.length > OFFICIAL_URL_MAX) return false;
  if (!OFFICIAL_URL_PATTERN.test(value)) return false;
  // Segunda trava: o navegador entende o mesmo endereço.
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

/** O domínio do link, para mostrar ao lado do botão ("ibjjf.com"). null se o link não serve. */
export function officialUrlHost(value: string | null | undefined): string | null {
  if (!isSafeOfficialUrl(value)) return null;
  return new URL(value).hostname.replace(/^www\./, "");
}

// ---------------------------------------------------------------------------- caracteres (SEG-B2)
/**
 * A categoria Unicode Cf inteira (formatação: U+00AD, U+200B a U+200F, U+2060 a U+2064, U+FEFF, as
 * de direção invisível, as marcas de idioma...), como o Unicode 17 a define. Faixas [início, fim].
 * O tests/unit/championships-domain.test.ts confere que cobre todo /\p{Cf}/u do Node.
 */
export const FORMAT_CHAR_RANGES: readonly (readonly [number, number])[] = [
  [0x00ad, 0x00ad],
  [0x0600, 0x0605],
  [0x061c, 0x061c],
  [0x06dd, 0x06dd],
  [0x070f, 0x070f],
  [0x0890, 0x0891],
  [0x08e2, 0x08e2],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x206f],
  [0xfeff, 0xfeff],
  [0xfff9, 0xfffb],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0001, 0xe0001],
  [0xe0020, 0xe007f],
];

/** Os dígitos de largura total (０ a ９): parecem números e escapam das regras de peso e data. */
export const FULLWIDTH_DIGIT_RANGE = [0xff10, 0xff19] as const;

/**
 * Os caracteres recusados em TODO texto dos campeonatos (nome, cidade, notas, categoria de peso):
 * os das notas da 08a (UNSAFE_CHAR_RANGES: controle, U+2028/2029, direção invisível), a categoria
 * Cf e os dígitos de largura total. A MESMA lista, na mesma ordem, de
 * private.championship_text_unsafe (tests/unit/db-mirror.test.ts compara).
 */
export const CHAMPIONSHIP_UNSAFE_CHAR_RANGES: readonly (readonly [number, number])[] = [
  ...UNSAFE_CHAR_RANGES,
  ...FORMAT_CHAR_RANGES,
  FULLWIDTH_DIGIT_RANGE,
];

const codePoint = (code: number) => `\\u{${code.toString(16)}}`;
const CHAMPIONSHIP_UNSAFE_CHARS = new RegExp(
  `[${CHAMPIONSHIP_UNSAFE_CHAR_RANGES.map(([from, to]) =>
    from === to ? codePoint(from) : `${codePoint(from)}-${codePoint(to)}`,
  ).join("")}]`,
  "u",
);

/** O texto tem caractere recusado nos campeonatos (fora a quebra de linha)? O banco recusa o mesmo. */
export function hasUnsafeChampionshipChars(text: string): boolean {
  return CHAMPIONSHIP_UNSAFE_CHARS.test(text);
}

// ---------------------------------------------------------------------------- peso (C3)
/**
 * As unidades de peso medido recusadas depois de um dígito ("76kg", "76 KG", "76,5 kg", "70.5 lbs",
 * "154 libras", "80 pounds"). A MESMA lista de private.has_measured_weight (db-mirror compara).
 */
export const MEASURED_WEIGHT_UNITS = ["kg", "quilo", "kilo", "lb", "libra", "pound"] as const;
const MEASURED_WEIGHT = new RegExp(`[0-9][\\s.,]*(${MEASURED_WEIGHT_UNITS.join("|")})`, "i");

/**
 * O nome da categoria de peso traz um peso medido? Normaliza antes (NFKC, como o banco): largura
 * total vira ASCII ("７６ｋｇ") e o símbolo ㎏ vira "kg". O banco recusa o mesmo.
 */
export function hasMeasuredWeight(value: string): boolean {
  return MEASURED_WEIGHT.test(value.normalize("NFKC"));
}

export const MEASURED_WEIGHT_MESSAGE =
  'Escreva só o nome da categoria, como no regulamento ("Leve", "Médio"). Não guardamos o peso.';

// ---------------------------------------------------------------------------- datas
/**
 * As datas do evento são `date` (sem fuso): só reordena. "14/03/2027"; "14 a 15/03/2027";
 * "30/03 a 01/04/2027"; "30/12/2027 a 02/01/2028".
 */
export function formatChampionshipDates(startsOn: string, endsOn: string | null): string {
  const [sy, sm, sd] = startsOn.slice(0, 10).split("-");
  if (!endsOn || endsOn.slice(0, 10) === startsOn.slice(0, 10)) return `${sd}/${sm}/${sy}`;
  const [ey, em, ed] = endsOn.slice(0, 10).split("-");
  if (sy !== ey) return `${sd}/${sm}/${sy} a ${ed}/${em}/${ey}`;
  if (sm !== em) return `${sd}/${sm} a ${ed}/${em}/${ey}`;
  return `${sd} a ${ed}/${em}/${ey}`;
}

/** "Conferido em 18/12/2026": o instante da conferência no fuso da academia. */
export function formatCheckedAt(checkedAt: string, timeZone: string): string {
  return formatInTimeZone(checkedAt, timeZone, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function checkedAtLabel(checkedAt: string, timeZone: string): string {
  return `Conferido em ${formatCheckedAt(checkedAt, timeZone)}`;
}

/**
 * A conferência tem mais de 30 dias? (a lista da academia já traz o `stale` do banco; esta é para
 * a plataforma, que lê a tabela direto).
 */
export function isCheckStale(checkedAt: string | null, now: Date = new Date()): boolean {
  if (!checkedAt) return true;
  const at = new Date(checkedAt).getTime();
  if (Number.isNaN(at)) return true;
  return now.getTime() - at > STALE_CHECK_DAYS * 24 * 60 * 60 * 1000;
}

export type ChampionshipPhase = "upcoming" | "ongoing" | "past";

/** Antes, durante ou depois do evento, com o "hoje" da academia (AAAA-MM-DD). */
export function championshipPhase(
  startsOn: string,
  endsOn: string | null,
  today: string,
): ChampionshipPhase {
  const end = endsOn ?? startsOn;
  if (today < startsOn) return "upcoming";
  if (today > end) return "past";
  return "ongoing";
}

/** O resultado só pode ser lançado a partir do primeiro dia do evento (o banco confere de novo). */
export function canRecordResult(startsOn: string, today: string): boolean {
  return today >= startsOn;
}

/** Primeiro e último dia de um mês "AAAA-MM", para o filtro por mês. null se o mês não serve. */
export function monthRange(month: string): { from: string; to: string } | null {
  const found = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!found) return null;
  const year = Number(found[1]);
  const m = Number(found[2]);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return {
    from: `${found[1]}-${found[2]}-01`,
    to: `${found[1]}-${found[2]}-${String(last).padStart(2, "0")}`,
  };
}

// ---------------------------------------------------------------------------- quadro de medalhas
export type MedalCounts = { gold: number; silver: number; bronze: number; participated: number };

/** O total do ano sai da soma das linhas (contrato: medal_board não traz o total). */
export function medalTotals(rows: readonly MedalCounts[]): MedalCounts & { medals: number } {
  const total = rows.reduce(
    (sum, r) => ({
      gold: sum.gold + r.gold,
      silver: sum.silver + r.silver,
      bronze: sum.bronze + r.bronze,
      participated: sum.participated + r.participated,
    }),
    { gold: 0, silver: 0, bronze: 0, participated: 0 },
  );
  return { ...total, medals: total.gold + total.silver + total.bronze };
}

// ---------------------------------------------------------------------------- caminhos
export function championshipsPath(slug: string): string {
  return `/app/${slug}/championships`;
}
export function championshipPath(slug: string, championshipId: string): string {
  return `/app/${slug}/championships/${championshipId}`;
}
export function championshipMedalsPath(slug: string): string {
  return `/app/${slug}/championships/medals`;
}
export const PLATFORM_CHAMPIONSHIPS_PATH = "/platform/championships";
export function platformChampionshipPath(championshipId: string): string {
  return `${PLATFORM_CHAMPIONSHIPS_PATH}/${championshipId}`;
}
