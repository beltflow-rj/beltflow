import {
  type ChampionshipPhase,
  championshipsPath,
  isBrazilUf,
  isOrganizer,
  ORGANIZER_LABELS,
  type BrazilUf,
  type Organizer,
} from "@/lib/championships/domain";

// Apresentação dos Campeonatos (Sprint 08b): filtros da lista, meses e contagens. Só texto e regra
// de tela: quem decide é o banco (as RPCs do contrato, docs/sprints/sprint-08/CONTRACT_08B.md). As
// listas, os rótulos, as datas e os caminhos ficam em src/lib/championships/domain.ts.

/** Texto para leitor de tela nos links que abrem outra aba. */
export const NEW_TAB_TEXT = " (abre em outra aba)";

const MONTHS_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** "2027-04" → "Abril de 2027". */
export function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split("-").map(Number) as [number, number];
  const name = MONTHS_LONG[m - 1] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}

/** "AAAA-MM" válido (2000–2100), ou null. */
export function parseMonth(value: string | undefined): string | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const year = Number(value.slice(0, 4));
  return year >= 2000 && year <= 2100 ? value : null;
}

/** Ano do quadro de medalhas (2000–2100), ou o padrão. */
export function parseYear(value: string | string[] | undefined, fallback: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{4}$/.test(raw)) return fallback;
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? year : fallback;
}

/** Os `count` meses a partir do mês de `today` (AAAA-MM), para o filtro "Mês". */
export function nextMonths(today: string, count = 12): string[] {
  let [y, m] = today.split("-").map(Number) as [number, number];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Filtros da lista, lidos da URL (`?uf=`, `?organizador=`, `?mes=`, `?passados=1`). */
export type ChampionshipFilters = {
  state: BrazilUf | null;
  organizer: Organizer | null;
  month: string | null;
  past: boolean;
};

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseFilters(
  sp: Record<string, string | string[] | undefined>,
): ChampionshipFilters {
  const uf = one(sp.uf)?.toUpperCase();
  const organizer = one(sp.organizador);
  return {
    state: isBrazilUf(uf) ? uf : null,
    organizer: isOrganizer(organizer) ? organizer : null,
    month: parseMonth(one(sp.mes)),
    past: one(sp.passados) === "1",
  };
}

/** A URL da lista com os filtros (só os que têm valor). */
export function filtersHref(slug: string, f: Partial<ChampionshipFilters>): string {
  const usp = new URLSearchParams();
  if (f.state) usp.set("uf", f.state);
  if (f.organizer) usp.set("organizador", f.organizer);
  if (f.month) usp.set("mes", f.month);
  if (f.past) usp.set("passados", "1");
  const s = usp.toString();
  return s ? `${championshipsPath(slug)}?${s}` : championshipsPath(slug);
}

export function hasFilters(f: ChampionshipFilters): boolean {
  return Boolean(f.state || f.organizer || f.month || f.past);
}

/** Quantos filtros estão ativos (o "Filtrar (n)" do celular). */
export function activeFilterCount(f: ChampionshipFilters): number {
  return [f.state, f.organizer, f.month, f.past].filter(Boolean).length;
}

/** "1 evento", "3 eventos". */
export function countEvents(n: number): string {
  return `${n} ${n === 1 ? "evento" : "eventos"}`;
}

/** "1 atleta", "3 atletas". */
export function countAthletes(n: number): string {
  return `${n} ${n === 1 ? "atleta" : "atletas"}`;
}

/** Cidade/UF, ou só um dos dois, ou null. */
export function placeText(
  city: string | null | undefined,
  state: string | null | undefined,
): string | null {
  const c = city?.trim();
  const s = state?.trim();
  if (c && s) return `${c}/${s}`;
  return c || s || null;
}

/** Medalhas por extenso, para leitor de tela e cartão: "2 ouros". */
export function countLabel(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Quem organiza, numa frase: "da IBJJF", "da federação estadual (SP)", "de outro organizador". */
function organizerPhrase(organizer: Organizer, organizerState: string | null): string {
  switch (organizer) {
    case "other":
      return "de outro organizador";
    case "state_federation":
      return organizerState ? `da federação estadual (${organizerState})` : "da federação estadual";
    default:
      return `da ${ORGANIZER_LABELS[organizer]}`;
  }
}

/**
 * O subtítulo da ficha do evento, em frase natural (UX-B5): "Evento da IBJJF.", "Evento da
 * academia, acontecendo agora.", "Evento de outro organizador, que já aconteceu.".
 */
export function eventSubtitle(
  c: { isAcademyEvent: boolean; organizer: Organizer; organizerState: string | null },
  phase: ChampionshipPhase,
): string {
  const who = c.isAcademyEvent
    ? "Evento da academia"
    : `Evento ${organizerPhrase(c.organizer, c.organizerState)}`;
  if (phase === "ongoing") return `${who}, acontecendo agora.`;
  if (phase === "past") return `${who}, que já aconteceu.`;
  return `${who}.`;
}
