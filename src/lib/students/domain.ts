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
export const BELTS: {
  value: BeltColor;
  label: string;
  colors: [string, string?];
  kids?: boolean;
}[] = [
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

export const BELT_LABELS = Object.fromEntries(BELTS.map((b) => [b.value, b.label])) as Record<
  BeltColor,
  string
>;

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
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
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
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(iso));
}

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/** Separa o +55 de um número com DDI (12 ou 13 dígitos começando com 55). */
function splitCountryCode(digits: string): { country: boolean; local: string } {
  const country = (digits.length === 12 || digits.length === 13) && digits.startsWith("55");
  return { country, local: country ? digits.slice(2) : digits };
}

/** Formata telefone BR para exibição: (21) 99999-0000, (21) 3333-4444 ou +55 (21) 99999-0000. */
export function formatPhoneBR(value: string | null | undefined): string {
  const d = onlyDigits(value);
  const { country, local } = splitCountryCode(d);
  const prefix = country ? "+55 " : "";
  if (local.length === 11)
    return `${prefix}(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10)
    return `${prefix}(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return d;
}

/**
 * Máscara de telefone enquanto a pessoa digita: (21) 3333-4444 ou (21) 99999-0000.
 * O separador só aparece quando já existe número depois dele, então apagar funciona
 * normalmente. Quem começa com "+" (DDI) ou passa de 11 dígitos digita livre: o
 * servidor normaliza e valida de qualquer forma.
 */
export function maskPhoneBR(value: string): string {
  if (value.trimStart().startsWith("+")) return value;
  const d = onlyDigits(value);
  if (d.length > 11) return d;
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/**
 * Link tel: no formato internacional (+55...), que funciona de qualquer DDD e em
 * qualquer aparelho. Devolve null quando não há número completo para discar.
 */
export function phoneHref(value: string | null | undefined): string | null {
  const { local } = splitCountryCode(onlyDigits(value));
  if (local.length !== 10 && local.length !== 11) return null;
  return `tel:+55${local}`;
}

// UUID estrito (RFC 9562), em minúsculas como o Postgres devolve.
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

/**
 * Caminho de volta seguro (ex.: `?from=` da edição de responsável). Só vale se for
 * exatamente a ficha de um aluno DESTA academia; qualquer outro valor (outra academia,
 * URL externa, `..`, query) devolve null. Usado na página e de novo na Server Action.
 */
export function studentReturnPath(slug: string, from: unknown): string | null {
  const value = Array.isArray(from) ? from[0] : from;
  if (typeof value !== "string") return null;
  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^/app/${escapedSlug}/students/${UUID_PATTERN}$`).test(value) ? value : null;
}

/** Normaliza texto de busca do mesmo jeito do banco (sem acento, minúsculo). */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Responsável oferecido para vínculo: só o id e um rótulo vão para o navegador. */
export type GuardianOption = { id: string; label: string };

/**
 * Rótulo de um responsável na lista "Vincular responsável já cadastrado": nome e telefone, ou o
 * e-mail mascarado quando não há telefone. É tudo o que vai para o navegador (nunca o cadastro
 * inteiro com e-mails), e basta para diferenciar dois responsáveis com o mesmo nome.
 */
export function guardianOptionLabel(guardian: {
  fullName: string;
  phone: string | null;
  email: string | null;
}): string {
  const contact = guardian.phone
    ? formatPhoneBR(guardian.phone)
    : guardian.email
      ? maskEmail(guardian.email)
      : null;
  return contact ? `${guardian.fullName}, ${contact}` : guardian.fullName;
}

/** "ana.souza@exemplo.com" → "a***@exemplo.com": dá uma pista sem expor o endereço. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export type PhotoMimeType = "image/jpeg" | "image/png" | "image/webp";

/** Maior lado, em pixels, da foto gravada: o navegador reduz para isso e o servidor também. */
export const PHOTO_MAX_SIDE = 800;

export const PHOTO_UNREADABLE_MESSAGE =
  "Não foi possível ler esta imagem. Use uma foto JPG, PNG ou WebP.";

/** 921600 → "900 KB"; 2097152 → "2 MB" (KB e MB de 1024, como o limite do bucket). */
export function formatBytesBR(bytes: number): string {
  const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  if (bytes >= 1024 * 1024) return `${number.format(bytes / (1024 * 1024))} MB`;
  return `${number.format(bytes / 1024)} KB`;
}

/** Mensagem de foto grande demais, sempre derivada do limite em vigor (PHOTO_MAX_BYTES). */
export function photoTooLargeMessage(maxBytes: number): string {
  return `A foto ficou grande demais (máximo de ${formatBytesBR(maxBytes)}), mesmo depois de reduzida. Tente outra foto.`;
}

/**
 * Tipo real da imagem pela assinatura dos primeiros bytes (JPEG, PNG ou WebP), sem
 * confiar no tipo informado pelo navegador. Precisa dos 12 primeiros bytes.
 */
export function detectImageType(bytes: Uint8Array): PhotoMimeType | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export function formatRegistration(n: number): string {
  return String(n).padStart(4, "0");
}

/** Texto de ciência de uso dos dados (provisório até a revisão jurídica — D-S2-9). */
export const DATA_NOTICE_VERSION = "2026-12-provisorio";
export const DATA_NOTICE_TEXT =
  "Confirmo que o aluno (ou o responsável, se menor de idade) foi informado de que a academia usará estes dados para matrícula, presença, graduação e cobrança.";
