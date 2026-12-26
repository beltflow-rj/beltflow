import { addDaysIso, WEEKDAY_LABELS, WEEKDAY_SHORT_LABELS } from "@/lib/classes/domain";
import {
  formatCompetence,
  type InvoiceDisplayStatus,
  type InvoiceStatus,
} from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { todayIn } from "@/lib/students/domain";

// Textos e caminhos do portal do aluno e do responsável (Sprint 07a), sem dependência de servidor.
// Testado em tests/unit/portal-view.test.ts. Datas sempre AAAA-MM-DD na data local da academia
// (o banco já devolve assim); nada aqui decide acesso: quem decide é o banco
// (private.portal_can_see_student), e a página responde 404 a qualquer recusa.

/**
 * Abas do portal, na ordem das pílulas do topo (ref-v2-04). `segment` vazio é o Início. Campeonatos
 * entrou na Sprint 08b (D-S8-10).
 */
export const PORTAL_TABS = [
  { segment: "", label: "Início" },
  { segment: "graduacao", label: "Graduação" },
  { segment: "frequencia", label: "Frequência" },
  { segment: "mensalidades", label: "Mensalidades" },
  { segment: "certificados", label: "Certificados" },
  { segment: "campeonatos", label: "Campeonatos" },
  { segment: "horarios", label: "Horários" },
] as const;

export type PortalSegment = (typeof PORTAL_TABS)[number]["segment"];

/** Nome do parâmetro com o filho escolhido pelo responsável (`?aluno=<id>`). */
export const STUDENT_PARAM = "aluno";

/** `?bem-vindo=1`: o portal acabou de ser liberado pelo aceite do convite (aviso de uma vez só). */
export const WELCOME_PARAM = "bem-vindo";

/**
 * Caminho de uma aba do portal, levando o filho escolhido quando há (`?aluno=<id>`). O id só
 * escolhe entre os alunos que o banco já devolveu para a conta; ele é conferido de novo em toda RPC.
 */
export function portalPath(
  slug: string,
  segment: PortalSegment | string = "",
  studentId?: string | null,
): string {
  const base = `/portal/${encodeURIComponent(slug)}${segment ? `/${segment}` : ""}`;
  return studentId ? `${base}?${STUDENT_PARAM}=${encodeURIComponent(studentId)}` : base;
}

/** A aba está aberta? O Início só na rota exata; as outras também nas sub-rotas. */
export function isPortalTabActive(pathname: string, slug: string, segment: string): boolean {
  const base = `/portal/${slug}`;
  const path = pathname.replace(/\/+$/, "") || "/";
  if (!segment) return path === base;
  const tab = `${base}/${segment}`;
  return path === tab || path.startsWith(`${tab}/`);
}

/** Valor bruto do `?aluno=` (pode vir repetido): o primeiro, sem espaços; senão null. */
export function readStudentParam(value: string | string[] | undefined | null): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * O aluno da página: o pedido no `?aluno=`, se ele estiver entre os que a conta vê; sem pedido, o
 * primeiro. Pedido que não está na lista devolve null (a página dá 404, sem dizer se o id existe).
 */
export function pickStudent<T extends { studentId: string }>(
  students: readonly T[],
  requested: string | null,
): T | null {
  if (!requested) return students[0] ?? null;
  return students.find((s) => s.studentId === requested) ?? null;
}

// ---------------------------------------------------------------- textos

/** Primeiro nome (ignora o que não começa com letra, como "(fictício)"); sem nome, "". */
export function firstName(fullName: string): string {
  return fullName.split(/\s+/).find((w) => /^\p{L}/u.test(w)) ?? "";
}

/** "Oss, Rafael!" com o primeiro nome; sem nome, "Oss!". */
export function portalGreeting(fullName: string): string {
  const first = firstName(fullName);
  return first ? `Oss, ${first}!` : "Oss!";
}

/** Meses completos entre duas datas AAAA-MM-DD (o dia do mês ainda não chegou: um a menos). */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(months, 0);
}

const years = (n: number) => (n === 1 ? "1 ano" : `${n} anos`);
const months = (n: number) => (n === 1 ? "1 mês" : `${n} meses`);

/**
 * Tempo na faixa desde a data da faixa atual: "Menos de 1 mês", "4 meses", "1 ano",
 * "1 ano e 4 meses". Sem data (faixa declarada sem histórico), null: a tela não inventa.
 */
export function formatTimeInBelt(since: string | null | undefined, today: string): string | null {
  if (!since) return null;
  const total = monthsBetween(since.slice(0, 10), today);
  if (total < 1) return "Menos de 1 mês";
  const y = Math.floor(total / 12);
  const m = total % 12;
  if (!y) return months(m);
  return m ? `${years(y)} e ${months(m)}` : years(y);
}

/** Percentual de frequência do banco (já arredondado): "92%"; sem aula no período, null. */
export function formatRate(rate: number | null | undefined): string | null {
  return rate === null || rate === undefined ? null : `${Math.round(rate)}%`;
}

/**
 * "Semanas seguidas" só com o número calculado dos dados reais (plano, 8): sem número, ou zero,
 * sem cartão (null). 1 → "1 semana seguida"; 4 → "4 semanas seguidas".
 */
export function formatWeekStreak(weeks: number | null | undefined): string | null {
  if (weeks === null || weeks === undefined || !Number.isFinite(weeks) || weeks < 1) return null;
  const n = Math.floor(weeks);
  return n === 1 ? "1 semana seguida" : `${n} semanas seguidas`;
}

/**
 * Dia de uma aula: "Segunda-feira, 22/12". Com `today` (AAAA-MM-DD, no fuso da academia), "Hoje" e
 * "Amanhã" no lugar do nome do dia. O portal não lê o fuso da academia: sem `today`, sempre a data.
 */
export function formatSessionDay(date: string, today?: string | null): string {
  if (today && date === today) return "Hoje";
  if (today && date === addDaysIso(today, 1)) return "Amanhã";
  const d = new Date(`${date}T00:00:00Z`);
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${WEEKDAY_LABELS[d.getUTCDay()]}, ${day}/${month}`;
}

/**
 * Dia (AAAA-MM-DD) de um instante do banco, como a publicação de um recado. O portal não lê o fuso da
 * academia: vale o padrão do app, e nos outros fusos do Brasil o dia só muda perto da meia-noite.
 */
export function dayOfInstant(iso: string): string {
  return todayIn("America/Sao_Paulo", new Date(iso));
}

/** As turmas de um recado: "Turma: Kids" ou "Turmas: Adultos e Kids"; null para a academia toda. */
export function formatAnnouncementClasses(names: readonly string[] | null): string | null {
  if (!names?.length) return null;
  const list = new Intl.ListFormat("pt-BR").format(names);
  return `${names.length === 1 ? "Turma" : "Turmas"}: ${list}`;
}

/** "19:00:00" ou "19:00" → "19:00". */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}

/** Fim da aula pelo início e a duração: "19:00:00" + 90 → "20:30" (passa da meia-noite: volta a 00). */
export function endTimeOf(start: string, durationMinutes: number): string {
  const [h = 0, m = 0] = start.split(":").map(Number);
  const total = (((h * 60 + m + Math.max(0, Math.round(durationMinutes))) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Situação mostrada da mensalidade: "Vencida" quando o banco diz que está em aberto e venceu. */
export function invoiceDisplayStatus(
  status: InvoiceStatus,
  overdue: boolean,
): InvoiceDisplayStatus {
  return overdue && (status === "open" || status === "partial") ? "overdue" : status;
}

/** Uma linha para quem tem mais de um filho: o total em aberto e quanto dele já venceu. */
export function familyOpenText({
  openCents,
  overdueCents,
}: {
  openCents: number;
  overdueCents: number;
}): { total: string; overdue: string | null } {
  // No celular estreito, o "R$" ficava numa linha e o número na outra.
  const money = (cents: number) => formatBRL(cents).replace(/\s/, "\u00a0");
  if (openCents === 0)
    return { total: "Nenhuma mensalidade em aberto dos seus filhos.", overdue: null };
  return {
    total: `Em aberto dos seus filhos: ${money(openCents)}.`,
    overdue:
      overdueCents === 0
        ? "Nada venceu ainda."
        : overdueCents === openCents
          ? "Tudo isso já venceu."
          : `Já venceu: ${money(overdueCents)}.`,
  };
}

/** O vencimento ao lado da situação: "Vence em 10/12/2026" ou, já vencida, "Venceu em 10/12/2026". */
export function formatDueOn(date: string, overdue: boolean): string {
  return `${overdue ? "Venceu" : "Vence"} em ${date}`;
}

/** Uma linha da grade semanal (turma em que o aluno está matriculado), como o DAL devolve. */
export type ScheduleSlot = {
  weekday: number;
  /** HH:MM:SS. */
  startsAt: string;
  durationMinutes: number;
  className: string;
};

/**
 * Grade agrupada por dia, de segunda a domingo (como a semana de treino é lida), com os horários
 * de cada dia em ordem. Dias sem aula ficam de fora.
 */
export function groupScheduleByWeekday<T extends ScheduleSlot>(
  slots: readonly T[],
): { weekday: number; label: string; short: string; slots: T[] }[] {
  const order = (w: number) => (w + 6) % 7;
  const byDay = new Map<number, T[]>();
  for (const slot of slots) {
    const list = byDay.get(slot.weekday) ?? [];
    list.push(slot);
    byDay.set(slot.weekday, list);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([weekday, list]) => ({
      weekday,
      label: WEEKDAY_LABELS[weekday] ?? String(weekday),
      short: WEEKDAY_SHORT_LABELS[weekday] ?? String(weekday),
      slots: [...list].sort(
        (a, b) => a.startsAt.localeCompare(b.startsAt) || a.className.localeCompare(b.className),
      ),
    }));
}

/** Contagem de aulas para a frase da frequência: "Nenhuma aula", "1 aula", "12 aulas". */
export function formatClassCount(n: number): string {
  if (n === 0) return "Nenhuma aula";
  return n === 1 ? "1 aula" : `${n} aulas`;
}

/** "2026-12" (ou "2026-12-05") → "Dezembro de 2026": título do mês nas listas. */
export function formatMonthHeading(yearMonth: string): string {
  const text = formatCompetence(`${yearMonth.slice(0, 7)}-01`);
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * A conta conectada pode ser a do convite? A prévia do banco (get_portal_invitation_preview) só
 * traz o e-mail mascarado: as 2 primeiras letras, "***@" e o domínio. Se a máscara do e-mail da
 * conta é outra, com certeza não é o mesmo e-mail (false); se é igual, pode ser (true). Quem decide
 * de verdade é o banco, no aceite. Sem e-mail ou sem prévia, não avisa (true).
 */
export function emailMatchesHint(
  email: string | null | undefined,
  hint: string | null | undefined,
): boolean {
  const e = email?.trim().toLocaleLowerCase("en-US");
  const h = hint?.trim().toLocaleLowerCase("en-US");
  if (!e || !h) return true;
  const at = e.lastIndexOf("@");
  if (at <= 0) return true;
  return `${e.slice(0, 2)}***@${e.slice(at + 1)}` === h;
}

/** Papel da conta no portal, embaixo do nome: "Aluno", "Responsável" ou "Aluno e responsável". */
export function portalRoleLabel(relations: readonly ("self" | "guardian")[]): string {
  const self = relations.includes("self");
  const guardian = relations.includes("guardian");
  if (self && guardian) return "Aluno e responsável";
  return guardian ? "Responsável" : "Aluno";
}
