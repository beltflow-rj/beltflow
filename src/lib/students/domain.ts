import type { Database } from "@/types/database";

// Rótulos e regras de domínio de alunos (sem dependência de servidor: usado também no cliente).

export type StudentStatus = Database["public"]["Enums"]["student_status"];
export type BeltColor = Database["public"]["Enums"]["belt_color"];
export type GuardianRelationship = Database["public"]["Enums"]["guardian_relationship"];

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  experimental: "Experimental",
  active: "Ativo",
  on_leave: "Afastado",
  inactive: "Inativo",
  cancelled: "Cancelado",
};

export const STUDENT_STATUSES = Object.keys(STUDENT_STATUS_LABELS) as StudentStatus[];

export const RELATIONSHIP_LABELS: Record<GuardianRelationship, string> = {
  mother: "Mãe",
  father: "Pai",
  legal_guardian: "Responsável legal",
  grandparent: "Avó ou avô",
  other: "Outro",
};

/** Faixas na ordem de exibição, com o hex do sistema de graduação (brand/tokens). */
export const BELTS: { value: BeltColor; label: string; colors: [string, string?] ; kids?: boolean }[] = [
  { value: "white", label: "Branca", colors: ["#FFFFFF"] },
  { value: "grey_white", label: "Cinza e branca", colors: ["#9AA3AE", "#FFFFFF"], kids: true },
  { value: "grey", label: "Cinza", colors: ["#9AA3AE"], kids: true },
  { value: "grey_black", label: "Cinza e preta", colors: ["#9AA3AE", "#111111"], kids: true },
  { value: "yellow_white", label: "Amarela e branca", colors: ["#E8C547", "#FFFFFF"], kids: true },
  { value: "yellow", label: "Amarela", colors: ["#E8C547"], kids: true },
  { value: "yellow_black", label: "Amarela e preta", colors: ["#E8C547", "#111111"], kids: true },
  { value: "orange_white", label: "Laranja e branca", colors: ["#E07B39", "#FFFFFF"], kids: true },
  { value: "orange", label: "Laranja", colors: ["#E07B39"], kids: true },
  { value: "orange_black", label: "Laranja e preta", colors: ["#E07B39", "#111111"], kids: true },
  { value: "green_white", label: "Verde e branca", colors: ["#2E8B57", "#FFFFFF"], kids: true },
  { value: "green", label: "Verde", colors: ["#2E8B57"], kids: true },
  { value: "green_black", label: "Verde e preta", colors: ["#2E8B57", "#111111"], kids: true },
  { value: "blue", label: "Azul", colors: ["#1F5FC7"] },
  { value: "purple", label: "Roxa", colors: ["#6B3FB8"] },
  { value: "brown", label: "Marrom", colors: ["#6E4423"] },
  { value: "black", label: "Preta", colors: ["#111111"] },
  { value: "red_black", label: "Coral (vermelha e preta)", colors: ["#C1121F", "#111111"] },
  { value: "red_white", label: "Coral (vermelha e branca)", colors: ["#C1121F", "#FFFFFF"] },
  { value: "red", label: "Vermelha", colors: ["#C1121F"] },
];

export const BELT_LABELS = Object.fromEntries(BELTS.map((b) => [b.value, b.label])) as Record<BeltColor, string>;

/** Grau máximo por faixa: coloridas até 4; preta até 6; coral 7–8; vermelha 9–10. */
export function maxDegree(belt: BeltColor | null | undefined): number {
  if (!belt) return 0;
  if (belt === "black") return 6;
  if (belt === "red_black") return 7;
  if (belt === "red_white") return 8;
  if (belt === "red") return 10;
  return 4;
}

/** Data de hoje (AAAA-MM-DD) no fuso informado. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Idade completa em anos, comparando datas no formato AAAA-MM-DD. */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export function isMinor(birthDate: string, today: string): boolean {
  return ageOn(birthDate, today) < 18;
}

/** "2026-12-18" → "18/12/2026" (data sem fuso: só reordena). */
export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Instante formatado no fuso da academia. */
export function formatDateTimeBR(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(iso));
}

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/** Formata telefone BR para exibição: (21) 99999-0000 / (21) 3333-4444. */
export function formatPhoneBR(value: string | null | undefined): string {
  const d = onlyDigits(value);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

/** Normaliza texto de busca do mesmo jeito do banco (sem acento, minúsculo). */
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function formatRegistration(n: number): string {
  return String(n).padStart(4, "0");
}

/** Texto de ciência de uso dos dados (provisório até a revisão jurídica — D-S2-9). */
export const DATA_NOTICE_VERSION = "2026-12-provisorio";
export const DATA_NOTICE_TEXT =
  "Confirmo que o aluno (ou o responsável, se menor de idade) foi informado de que a academia usará estes dados para matrícula, presença, graduação e cobrança.";
