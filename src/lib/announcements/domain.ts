import { addDaysIso } from "@/lib/classes/domain";
import { formatDateBR } from "@/lib/students/domain";

// Sprint 14 — o Mural de recados (contrato docs/sprints/sprint-14/CONTRACT.md). Os limites são os dos CHECKs e das
// funções da migration 20270101001900_announcements.sql, que conferem tudo de novo. Sem dependência de servidor:
// vale na tela da equipe, no portal e nos testes. O texto do recado não sai do app: no máximo é copiado. O aviso do celular (Sprint 20b) só diz que há um recado novo.

export const ANNOUNCEMENT_TITLE_MIN = 3;
export const ANNOUNCEMENT_TITLE_MAX = 80;
export const ANNOUNCEMENT_BODY_MAX = 1000;
/** Todo recado tem fim (M3): 7 dias já preenchidos, até 90. */
export const ANNOUNCEMENT_DEFAULT_DAYS = 7;
export const ANNOUNCEMENT_MAX_DAYS = 90;
/** Quantos recados podem valer ao mesmo tempo (o banco responde announcement_limit). */
export const ANNOUNCEMENT_LIVE_MAX = 20;

export const ANNOUNCEMENT_AUDIENCES = ["all", "classes"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all: "Toda a academia",
  classes: "Turmas escolhidas",
};

/** O recado como a equipe vê. */
export type Announcement = {
  id: string;
  title: string;
  /** Texto simples: as quebras de linha contam, e HTML é só texto. */
  body: string;
  audience: AnnouncementAudience;
  /** As turmas escolhidas, por nome; vazio quando é para toda a academia. Na arquivada, ninguém mais o vê. */
  classes: { id: string; name: string; archived: boolean }[];
  /** AAAA-MM-DD: o último dia em que o recado aparece, no fuso da academia. */
  expiresOn: string;
  publishedAt: string;
  editedAt: string | null;
  withdrawnAt: string | null;
  /** Quem publicou; null quando a conta não existe mais ou está sem nome. */
  authorName: string | null;
  /** A versão que a pessoa abriu: volta igual ao banco, que recusa se outra pessoa gravou no meio. */
  updatedAt: string;
};

/** O recado como o aluno e o responsável veem: sem autor e só com as turmas daquele aluno. */
export type PortalAnnouncement = {
  id: string;
  title: string;
  body: string;
  /** As turmas do aluno entre as do recado; null quando é para toda a academia. */
  classNames: string[] | null;
  publishedAt: string;
  editedAt: string | null;
  expiresOn: string;
};

// ---------------------------------------------------------------------------- caminhos
/** ?recado=<id>: o recado que a pessoa acabou de gravar. */
export const ANNOUNCEMENT_DONE_PARAM = "recado";

export const announcementsPath = (slug: string) => `/app/${slug}/announcements`;
export const newAnnouncementPath = (slug: string) => `${announcementsPath(slug)}/new`;
export const editAnnouncementPath = (slug: string, id: string) =>
  `${announcementsPath(slug)}/${id}/edit`;
/** De volta ao Mural, com o aviso do que acabou de ser gravado. */
export const announcementDonePath = (slug: string, id: string) =>
  `${announcementsPath(slug)}?${ANNOUNCEMENT_DONE_PARAM}=${id}`;

// ---------------------------------------------------------------------------- situação e prazo
export type AnnouncementState = "live" | "ended" | "withdrawn";

/** Valendo, terminado (o último dia já passou) ou tirado, com o "hoje" da academia (AAAA-MM-DD). */
export function announcementState(
  a: Pick<Announcement, "expiresOn" | "withdrawnAt">,
  today: string,
): AnnouncementState {
  if (a.withdrawnAt !== null) return "withdrawn";
  return a.expiresOn >= today ? "live" : "ended";
}

/** Só para turmas arquivadas: conta como valendo, mas ninguém o vê no portal. */
export function reachesNobody(a: Pick<Announcement, "audience" | "classes">): boolean {
  return a.audience === "classes" && a.classes.every((c) => c.archived);
}

/** "a turma dele está arquivada" ou "as turmas dele estão arquivadas". */
export function archivedClassesText(a: Pick<Announcement, "classes">): string {
  return a.classes.length === 1 ? "a turma dele está arquivada" : "as turmas dele estão arquivadas";
}

/** O primeiro e o último dia que "Vale até" aceita, e o que já vem preenchido. */
export function expiryRange(today: string): { min: string; max: string; initial: string } {
  return {
    min: today,
    max: addDaysIso(today, ANNOUNCEMENT_MAX_DAYS),
    initial: addDaysIso(today, ANNOUNCEMENT_DEFAULT_DAYS),
  };
}

/** "Vale até hoje", "Vale até amanhã" ou "Vale até 31/12/2026". */
export function expiryText(expiresOn: string, today: string): string {
  if (expiresOn === today) return "Vale até hoje";
  if (expiresOn === addDaysIso(today, 1)) return "Vale até amanhã";
  return `Vale até ${formatDateBR(expiresOn)}`;
}

// ---------------------------------------------------------------------------- texto
/**
 * O que private.has_unsafe_text recusa, fora a quebra de linha: caractere de controle e os que invertem a leitura.
 * Vêm em texto colado (o WhatsApp e a agenda do celular põem) e ninguém os vê: em vez de recusar, o app tira.
 */
const INVISIBLE = /(?!\n)[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;
/** Pelo menos uma letra, número, pontuação ou símbolo: só espaço e caractere invisível não é texto. */
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** Conta como o banco: um emoji é um caractere, e não dois. */
export function characterCount(text: string): number {
  return Array.from(text).length;
}

export function hasVisibleText(text: string): boolean {
  return VISIBLE.test(text);
}

/** O título como vai ao banco: uma linha só, sem espaço nas pontas. */
export function normalizeAnnouncementTitle(title: string): string {
  return title
    .replace(/[\s\u0085]/g, " ")
    .replace(INVISIBLE, "")
    .trim();
}

/**
 * O texto como vai ao banco: as quebras de linha ficam, menos as das pontas. Entram também as de outros programas
 * (a quebra suave de slides e a de página de um PDF): tiradas, grudavam duas palavras.
 */
export function normalizeAnnouncementBody(body: string): string {
  return body
    .replace(/\r\n?|[\u000B\u000C\u0085\u2028\u2029]/g, "\n")
    .replace(/\t/g, " ")
    .replace(INVISIBLE, "")
    .trim();
}

/**
 * O texto para colar no grupo: o título em negrito do WhatsApp e o recado. `classesText` diz de quais turmas ele é
 * ("Turma: Kids"): no grupo da academia inteira, quem lê precisa saber se é com ele.
 */
export function announcementShareText(
  { title, body }: Pick<Announcement, "title" | "body">,
  classesText: string | null,
): string {
  // Um asterisco dentro do título fecharia o negrito no meio.
  const heading = title.includes("*") ? title : `*${title}*`;
  return [classesText ? `${heading}\n${classesText}` : heading, body].join("\n\n");
}
