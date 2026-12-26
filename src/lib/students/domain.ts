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

/** Só mãe, pai e responsável legal contam como responsável legal (decisão da rodada de correções). */
export const LEGAL_RELATIONSHIPS: readonly string[] = ["mother", "father", "legal_guardian"];

/**
 * A caixa "É responsável legal" depois de escolher o parentesco, com a mesma conta da planilha. Quando a pessoa já
 * marcou ou desmarcou por conta própria (`chosen`), fica como ela deixou.
 */
export const legalMark = (
  relationship: string,
  { marked, chosen }: { marked: boolean; chosen: boolean },
): boolean => (chosen ? marked : LEGAL_RELATIONSHIPS.includes(relationship));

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

const KIDS_BELTS = new Set<BeltColor>(BELTS.filter((b) => b.kids).map((b) => b.value));

/**
 * Grau máximo por faixa: azul, roxa e marrom até 4; preta até 6; coral 7–8; vermelha 9–10. Na branca
 * e nas infantis, quantos graus valem é regra de cada academia (o modelo do app já dá 5), então o
 * limite é o do banco.
 */
export function maxDegree(belt: BeltColor | null | undefined): number {
  if (!belt) return 0;
  if (belt === "white" || KIDS_BELTS.has(belt)) return 10;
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

/**
 * A data de nascimento mais recente de quem já tem 18 anos em `today`: a mesma linha de corte de isMinor, para a consulta
 * filtrar no banco. No dia 29/02, há 18 anos o mês acabou no dia 28.
 */
export function adultBornUntil(today: string): string {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y - 18, m, 0)).getUTCDate();
  return new Date(Date.UTC(y - 18, m - 1, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/**
 * Menor que entrou inativo (a planilha traz assim quem ainda não tem responsável legal), nunca mudou
 * de status e agora já tem um: pode ficar ativo, e ninguém muda isso por ele.
 */
export function minorCanActivate(
  student: {
    status: StudentStatus;
    birthDate: string;
    archived: boolean;
    /** Quantos eventos de status a ficha tem: o primeiro é o do cadastro. */
    statusEvents: number;
    hasLegalGuardian: boolean;
  },
  today: string,
): boolean {
  return (
    student.status === "inactive" &&
    student.statusEvents === 1 &&
    student.hasLegalGuardian &&
    !student.archived &&
    isMinor(student.birthDate, today)
  );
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

/**
 * Os dígitos de um telefone como o app guarda e disca: sem o zero de discagem antes do DDD
 * ("021 98888-7777" vira 21988887777). Nenhum DDD começa com zero. A regra é uma só para o
 * cadastro, a planilha, o site e os links.
 */
export function phoneDigits(value: string | null | undefined): string {
  return onlyDigits(value).replace(/^0(?=\d{10,11}$)/, "");
}

/**
 * Completa o 55 num número brasileiro escrito só com o DDD (fixo, ou celular com o 9). O que já tem
 * DDI, inclusive de outro país, fica como está; começar com "+" diz que o DDI está lá (+56 9 1234 5678
 * tem os mesmos 11 dígitos de um celular brasileiro). Só ao salvar: o guardado já é o número inteiro.
 */
export function withBrazilCode(value: string | null | undefined): string {
  if (value?.trim().startsWith("+")) return onlyDigits(value);
  return phoneDigits(value).replace(/^(?=[1-9]{2}(?:9\d{8}|\d{8})$)/, "55");
}

/** Separa o +55 de um número com DDI (12 ou 13 dígitos começando com 55). */
function splitCountryCode(digits: string): { country: boolean; local: string } {
  const country = (digits.length === 12 || digits.length === 13) && digits.startsWith("55");
  return { country, local: country ? digits.slice(2) : digits };
}

/** Telefone BR para exibição, com ou sem o 55 gravado: (21) 99999-0000 ou (21) 3333-4444. */
export function formatPhoneBR(value: string | null | undefined): string {
  const d = phoneDigits(value);
  const { local } = splitCountryCode(d);
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return d;
}

/**
 * O número a gravar por uma tela que mostrou o que já existe: o mesmo número continua como está gravado, com o 55 que
 * a tela não mostra (formatPhoneBR). Outro número vai como foi digitado.
 */
export function keepBrazilCode(typed: string, stored: string | null | undefined): string {
  const { country, local } = splitCountryCode(stored ?? "");
  return stored && country && local === typed ? stored : typed;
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
 * A máscara com o cursor no lugar: ele fica depois do mesmo número em que estava. Sem isto, corrigir
 * um número do meio jogava o cursor para o fim, e o próximo número digitado trocava outro telefone.
 */
export function maskPhoneEdit(value: string, caret: number): { value: string; caret: number } {
  const masked = maskPhoneBR(value);
  if (masked === value) return { value, caret };
  if (caret >= value.length) return { value: masked, caret: masked.length };
  const before = onlyDigits(value.slice(0, caret)).length;
  let position = 0;
  for (let seen = 0; seen < before; position++) if (/\d/.test(masked[position]!)) seen++;
  return { value: masked, caret: position };
}

/**
 * Link tel: no formato internacional (+55...), que funciona de qualquer DDD e em
 * qualquer aparelho. Devolve null quando não há número completo para discar.
 */
export function phoneHref(value: string | null | undefined): string | null {
  const { local } = splitCountryCode(phoneDigits(value));
  if (local.length !== 10 && local.length !== 11) return null;
  return `tel:+55${local}`;
}

/** DDD que existe no Brasil: um celular de fora também pode ter 11 dígitos com o 9 no lugar. */
const BRAZIL_MOBILE =
  /^(?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8}$/;

/** O número é um celular daqui (DDD de verdade e o 9), e por isso pode ter WhatsApp? Fixo e número de fora: não. */
export function isBrazilMobile(value: string | null | undefined): boolean {
  return BRAZIL_MOBILE.test(splitCountryCode(phoneDigits(value)).local);
}

// UUID estrito (RFC 9562), em minúsculas como o Postgres devolve.
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

// Convidar para o portal (portalInvitesPath), com a turma em que a pessoa estava.
const PORTAL_INVITES_PATTERN = `portal(?:\\?class=(?:none|${UUID_PATTERN}))?`;

/**
 * Caminho de volta seguro (ex.: `?from=` da edição de responsável). Só vale se for exatamente a
 * ficha de um aluno DESTA academia ou a tela Convidar para o portal dela; qualquer outro valor
 * (outra academia, URL externa, `..`, outra query) devolve null. Usado na página e de novo na
 * Server Action.
 */
export function studentReturnPath(slug: string, from: unknown): string | null {
  const value = Array.isArray(from) ? from[0] : from;
  if (typeof value !== "string") return null;
  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const page = `(?:${UUID_PATTERN}|${PORTAL_INVITES_PATTERN})`;
  return new RegExp(`^/app/${escapedSlug}/students/${page}$`).test(value) ? value : null;
}

/** Letras que o unaccent do banco troca e o NFD não separa em letra e acento. */
const PLAIN_LETTERS: Record<string, string> = {
  æ: "ae",
  œ: "oe",
  ß: "ss",
  þ: "th",
  ĳ: "ij",
  ŉ: "'n",
  ø: "o",
  ł: "l",
  ŀ: "l",
  đ: "d",
  ð: "d",
  ħ: "h",
  ı: "i",
  ĸ: "q",
  ŋ: "n",
  ſ: "s",
  ŧ: "t",
};
const SPECIAL_LETTERS = new RegExp(`[${Object.keys(PLAIN_LETTERS).join("")}]`, "g");

/**
 * Normaliza texto de busca do mesmo jeito do banco (private.normalize_search): sem acento, minúsculo e
 * com apóstrofo, aspas e traço comuns, porque o celular troca o ' de D'Ávila por um curvo. O caractere
 * invisível que vem colado com o texto também sai: ninguém veria por que a busca não acha.
 */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g, "")
    .toLowerCase()
    .replace(SPECIAL_LETTERS, (letter) => PLAIN_LETTERS[letter]!)
    .replace(/[\u2018\u2019\u201b\u2032\u02b9\u02bb-\u02bd\u02c8]/g, "'")
    .replace(/[\u201c\u201d\u201f\u2033\u02ba]/g, '"')
    .replace(/[\u00ad\u2010-\u2015\u2212\u02d7]/g, "-")
    .trim();
}

/** O mesmo nome sem contar acento, maiúscula nem espaço a mais (private.import_name_key no banco). */
export function nameKey(name: string): string {
  return normalizeSearch(name)
    .replace(/[\s\u0001-\u001f\u007f-\u009f]+/g, " ")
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

/**
 * O que a edição do responsável grava, num texto para comparar. O formulário devolve o texto da ficha
 * que mostrou, e updateGuardianAction não grava por cima quando ela já mudou. A data da ficha não
 * serve: "Não quer mensagens" e o acesso ao portal, na mesma tela, também a mudam.
 */
export function guardianVersion(guardian: {
  fullName: string;
  phone: string | null;
  email: string | null;
}): string {
  return JSON.stringify([guardian.fullName, guardian.phone || null, guardian.email || null]);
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

/**
 * Textos de ciência de uso dos dados, da versão mais nova para a mais antiga (provisórios até a revisão
 * jurídica, D-S2-9). Texto publicado não muda: mudou uma palavra, entra versão nova, e a antiga fica aqui,
 * porque é a que alguém confirmou (tests/unit/legal-texts.test.ts guarda o resumo de cada uma).
 */
export const DATA_NOTICES = {
  "2026-12-provisorio-2":
    "Confirmo que o aluno (ou o responsável, se menor de idade) foi informado de que a academia usará estes dados para matrícula, presença, graduação, certificados, campeonatos, cobrança e contato.",
  "2026-12-provisorio":
    "Confirmo que o aluno (ou o responsável, se menor de idade) foi informado de que a academia usará estes dados para matrícula, presença, graduação e cobrança.",
} as const;
/** A versão em vigor: a que o cadastro mostra e grava. */
export const DATA_NOTICE_VERSION = "2026-12-provisorio-2" satisfies keyof typeof DATA_NOTICES;
export const DATA_NOTICE_TEXT = DATA_NOTICES[DATA_NOTICE_VERSION];

/** O texto da versão gravada no aluno; null para uma versão que o app não conhece. */
export function dataNoticeText(version: string): string | null {
  return Object.hasOwn(DATA_NOTICES, version)
    ? DATA_NOTICES[version as keyof typeof DATA_NOTICES]
    : null;
}
