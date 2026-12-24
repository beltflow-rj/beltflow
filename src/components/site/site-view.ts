import {
  AUDIENCE_LABELS,
  type ClassAudience,
  endTimeHHMM,
  formatAgeRange,
  formatTimeHHMM,
  isWeekday,
  WEEKDAY_LABELS,
  WEEKDAY_SHORT_LABELS,
  type Weekday,
} from "@/lib/classes/domain";
import { onlyDigits } from "@/lib/students/domain";

// Dados e textos de exibição do site público da academia (/a/[slug]). Sem dependência de servidor;
// testado em tests/unit/site-view.test.ts. Nada aqui fala de professor, número de alunos ou preço
// (plano 07, seção 7, regra 6): o tipo nem tem esses campos.

/** Um horário da grade de uma turma publicada. `startsAt` como o Postgres devolve ("19:00:00"). */
export type SiteClassSlot = { weekday: number; startsAt: string; durationMinutes: number };

/** Turma marcada para aparecer no site (`classes.show_on_site`), só com os campos públicos. */
export type SiteClass = {
  id: string;
  name: string;
  audience: ClassAudience;
  minAge: number | null;
  maxAge: number | null;
  slots: SiteClassSlot[];
};

/**
 * O que as telas do site usam. A página monta isto a partir do `PublicSite` da frente APP
 * (`src/lib/public/site.ts`, função `getPublicSite(slug)`, que chama a RPC `public_site`); ver
 * `toSiteView` em `./data.ts`.
 */
export type SiteView = {
  slug: string;
  academyName: string;
  city: string | null;
  state: string | null;
  headline: string | null;
  about: string | null;
  addressLine: string | null;
  /** Só dígitos, com DDI (ex.: "5511912345678"). */
  whatsapp: string | null;
  /** Só o usuário, sem "@". */
  instagram: string | null;
  contactEmail: string | null;
  /** URL pública do logo no bucket `site-assets`. */
  logoUrl: string | null;
  classes: SiteClass[];
};

// ------------------------------------------------------------------ contatos

/**
 * Só os dígitos do WhatsApp guardado, já com o DDI (normalizeWhatsapp); nulo quando não dá um número
 * plausível (10 a 15 dígitos).
 */
export function phoneDigits(raw: string | null | undefined): string | null {
  const digits = onlyDigits(raw);
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** Link do WhatsApp da academia, sem texto pronto: `https://wa.me/<dígitos>`. */
export function whatsappHref(raw: string | null | undefined): string | null {
  const digits = phoneDigits(raw);
  return digits ? `https://wa.me/${digits}` : null;
}

/** "5511912345678" → "+55 (11) 91234-5678"; fora do padrão brasileiro, "+<dígitos>". */
export function formatWhatsapp(raw: string | null | undefined): string | null {
  const digits = phoneDigits(raw);
  if (!digits) return null;
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return br ? `+55 (${br[1]}) ${br[2]}-${br[3]}` : `+${digits}`;
}

/** Usuário do Instagram sem "@" e sem URL; nulo quando não é um usuário válido. */
export function instagramHandle(raw: string | null | undefined): string | null {
  const handle = (raw ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

export function instagramHref(raw: string | null | undefined): string | null {
  const handle = instagramHandle(raw);
  return handle ? `https://www.instagram.com/${handle}/` : null;
}

/** E-mail de contato só quando tem cara de e-mail (vira `mailto:`). */
export function contactEmail(raw: string | null | undefined): string | null {
  const email = (raw ?? "").trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) && email.length <= 254 ? email : null;
}

/** "Campinas/SP", "Campinas" ou nulo. */
export function locationLine(city: string | null, state: string | null): string | null {
  const c = city?.trim();
  const s = state?.trim();
  if (c && s) return `${c}/${s}`;
  return c || null;
}

/** Sem acento e em minúsculas, para comparar textos digitados de jeitos diferentes. */
function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

/**
 * O endereço como aparece no site: o texto da academia e, depois, "Cidade/UF", a não ser que o
 * texto já tenha a cidade ("Rua X, 10, Centro, Rio de Janeiro - RJ" não repete "Rio de Janeiro/RJ").
 */
export function addressText(
  addressLine: string | null,
  city: string | null,
  state: string | null,
): string | null {
  const address = addressLine?.trim() || null;
  const location = locationLine(city, state);
  if (!address) return location;
  const c = city?.trim();
  if (!location || (c && plain(address).includes(plain(c)))) return address;
  return `${address}, ${location}`;
}

/** Palavras que não entram nas iniciais ("Academia de Jiu-Jitsu" → "AJ"). */
const MINOR_WORDS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o"]);

/**
 * Iniciais da academia para a marca no lugar do logo: as duas primeiras palavras que contam
 * ("Academia Demo" → "AD", "Gracie" → "G"). Sem letras, "?".
 */
export function academyInitials(name: string): string {
  const words = name
    .split(/[\s\-–—/]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word && !MINOR_WORDS.has(word.toLocaleLowerCase("pt-BR")));
  const initials = words
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase("pt-BR"))
    .join("");
  return initials || "?";
}

// ------------------------------------------------------------------ horários

/** Ordem da semana no site: de segunda a domingo. */
export const SITE_WEEK_ORDER: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export type SiteScheduleItem = {
  key: string;
  classId: string;
  className: string;
  start: string;
  end: string;
  /** "Kids, 6 a 11 anos", "Adultos, a partir de 16 anos" ou "Todas as idades". */
  audience: string;
};

export type SiteScheduleDay = {
  weekday: Weekday;
  label: string;
  shortLabel: string;
  items: SiteScheduleItem[];
};

function audienceLine(cls: SiteClass): string {
  const label = AUDIENCE_LABELS[cls.audience] ?? "Todas as idades";
  const ages = formatAgeRange(cls.minAge, cls.maxAge);
  if (!ages) return label;
  return `${label}, ${ages.charAt(0).toLocaleLowerCase("pt-BR")}${ages.slice(1)}`;
}

/**
 * A grade das turmas publicadas agrupada por dia (segunda a domingo), só os dias com aula, e os
 * horários de cada dia em ordem. Horário com dia ou hora inválidos é ignorado (não derruba a página).
 */
export function groupSiteSchedule(classes: readonly SiteClass[]): SiteScheduleDay[] {
  const byDay = new Map<Weekday, SiteScheduleItem[]>();
  for (const cls of classes) {
    for (const slot of cls.slots) {
      if (!isWeekday(slot.weekday)) continue;
      if (!Number.isInteger(slot.durationMinutes) || slot.durationMinutes <= 0) continue;
      let start: string;
      let end: string;
      try {
        start = formatTimeHHMM(slot.startsAt);
        end = endTimeHHMM(start, slot.durationMinutes);
      } catch {
        continue;
      }
      const items = byDay.get(slot.weekday) ?? [];
      items.push({
        key: `${cls.id}-${slot.weekday}-${start}`,
        classId: cls.id,
        className: cls.name,
        start,
        end,
        audience: audienceLine(cls),
      });
      byDay.set(slot.weekday, items);
    }
  }
  return SITE_WEEK_ORDER.filter((weekday) => byDay.has(weekday)).map((weekday) => ({
    weekday,
    label: WEEKDAY_LABELS[weekday],
    shortLabel: WEEKDAY_SHORT_LABELS[weekday],
    items: (byDay.get(weekday) ?? []).sort(
      (a, b) => a.start.localeCompare(b.start) || a.className.localeCompare(b.className, "pt-BR"),
    ),
  }));
}

/**
 * O dia que abre no celular: hoje, se tem aula; senão o próximo dia com aula na semana
 * (sábado sem aula leva ao domingo ou à segunda). Sem dias, nulo.
 */
export function pickInitialDay(
  days: readonly Pick<SiteScheduleDay, "weekday">[],
  today: number,
): Weekday | null {
  if (days.length === 0) return null;
  for (let offset = 0; offset < 7; offset += 1) {
    const weekday = (today + offset) % 7;
    if (days.some((day) => day.weekday === weekday)) return weekday as Weekday;
  }
  return days[0]?.weekday ?? null;
}

/** Turmas para o campo "turma de interesse": as publicadas com horário, em ordem alfabética. */
export function classOptions(classes: readonly SiteClass[]): { id: string; label: string }[] {
  return classes
    .filter((cls) => cls.slots.length > 0)
    .map((cls) => ({ id: cls.id, label: `${cls.name} (${audienceLine(cls)})` }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
