import type { GraduationRecord } from "@/lib/data/graduation";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import type { BeltColor, BeltTrack, GraduationKind } from "@/lib/graduation/official-rules";
import { formatDateBR, todayIn } from "@/lib/students/domain";

// Seção "Graduação" da ficha, cabeçalho e edição do aluno (Sprint 04). Funções puras de exibição:
// a faixa atual vem de student_ranks (student_belts), o histórico de graduations.

export const GRADUATION_KIND_LABELS: Record<GraduationKind, string> = {
  starting_point: "Faixa confirmada (ponto de partida)",
  promotion: "Graduação",
  track_change: "Passagem para o adulto",
};

export const TRACK_LABELS: Record<BeltTrack, string> = { kids: "Infantil", adults: "Adulto" };

export const SEAL_TEXT = {
  official: "Fora da regra da IBJJF",
  academy: "Fora do critério da academia",
} as const;

export type SealKey = keyof typeof SEAL_TEXT;

/** O motivo de cada selo, em uma linha (vai ao lado do selo, na prévia e no histórico). */
export const SEAL_REASON: Record<SealKey, string> = {
  official: "idade, tempo ou ordem oficial não cumpridos.",
  academy: "o critério definido pelo dono não estava cumprido.",
};

/** "Fora da regra da IBJJF: idade, tempo ou ordem oficial não cumpridos." */
export const SEAL_EXPLANATION: Record<SealKey, string> = {
  official: `${SEAL_TEXT.official}: ${SEAL_REASON.official}`,
  academy: `${SEAL_TEXT.academy}: ${SEAL_REASON.academy}`,
};

/** Os selos ligados, na ordem: IBJJF, depois academia. */
export function sealKeys(seals: { official: boolean; academy: boolean }): SealKey[] {
  const out: SealKey[] = [];
  if (seals.official) out.push("official");
  if (seals.academy) out.push("academy");
  return out;
}

/** "Sai com o selo: Fora da regra da IBJJF." / "Sai com os selos: … e …." (vazio sem selo). */
export function sealsSentence(seals: { official: boolean; academy: boolean }): string {
  const keys = sealKeys(seals);
  if (keys.length === 0) return "";
  const names = keys.map((k) => SEAL_TEXT[k]);
  return keys.length === 1
    ? `Sai com o selo: ${names[0]}.`
    : `Sai com os selos: ${names.join(" e ")}.`;
}

/** Aviso quando a justificativa obrigatória está vazia ou curta (antes de abrir a confirmação). */
export const JUSTIFICATION_NEEDED_MESSAGE =
  "Escreva a justificativa (de 10 a 500 caracteres). Ela fica no histórico, junto com o selo.";

/**
 * O outro lado: num registro sem selo, o banco descarta a justificativa (approve_graduation e
 * confirm_starting_belt gravam nulo). Vai na dica do campo e na confirmação sempre que a tela não
 * sabe que o selo sai, com o campo que fica guardado de qualquer jeito.
 */
export const JUSTIFICATION_NOT_KEPT =
  "A justificativa só fica no histórico se o registro sair com selo. Para guardar um comentário, use Observação.";

/** Data (no fuso da academia) de um instante timestamptz: "19/12/2026". */
export function instantDateBR(iso: string, timeZone: string): string {
  return formatDateBR(todayIn(timeZone, new Date(iso)));
}

/**
 * Linhas do ponto de partida e da autoria de um registro do histórico:
 * "Na faixa desde 28/04/2025.", "Último grau em 21/08/2026.",
 * "Confirmada em 19/12/2026 por Ana (Preta, 2º grau)." ou, numa graduação,
 * "Aprovada por Ana (Preta, 2º grau), registrada em 19/12/2026."
 */
export function historyLines(
  record: Pick<
    GraduationRecord,
    | "kind"
    | "degree"
    | "graduatedOn"
    | "beltSince"
    | "approvedAt"
    | "approverName"
    | "approverBelt"
    | "approverDegree"
  >,
  timeZone: string,
): string[] {
  const approver = `${record.approverName} (${beltAndDegreeLabel(record.approverBelt, record.approverDegree)})`;
  const registered = instantDateBR(record.approvedAt, timeZone);
  if (record.kind !== "starting_point") {
    return [`Aprovada por ${approver}, registrada em ${registered}.`];
  }
  const out: string[] = [];
  if (record.beltSince) out.push(`Na faixa desde ${formatDateBR(record.beltSince)}.`);
  // No ponto de partida, a data do registro é a do último grau (ou a da faixa, sem grau).
  if (record.degree > 0) out.push(`Último grau em ${formatDateBR(record.graduatedOn)}.`);
  out.push(`Confirmada em ${registered} por ${approver}.`);
  return out;
}

/**
 * A graduação que pode ser anulada: a mais recente ainda ativa (maior data, depois maior
 * approved_at). O histórico já chega nessa ordem (getStudentGraduations), do mais recente ao mais
 * antigo; o banco confere de novo (graduation_not_latest).
 */
export function latestActiveGraduation<T extends Pick<GraduationRecord, "voidedAt">>(
  history: readonly T[],
): T | null {
  return history.find((g) => g.voidedAt === null) ?? null;
}

/**
 * A mensagem do ?graduacao= (graduationDonePath). Só vale se o último registro em vigor é daquele
 * tipo: um endereço guardado ou digitado não diz que aprovou o que não existe.
 */
export function graduationNoticeText(
  done: string | string[] | undefined,
  latest: Pick<GraduationRecord, "kind"> | null,
): string | null {
  if (!latest) return null;
  const startingPoint = latest.kind === "starting_point";
  if (done === "aprovada" && !startingPoint)
    return "Graduação aprovada. Ela já está no histórico, aqui embaixo.";
  if (done === "confirmada" && startingPoint) return "Faixa atual confirmada.";
  return null;
}

/**
 * A faixa que o aluno tinha quando o registro foi aprovado (exceptionLabel precisa dela): a do
 * registro que valia naquela hora, como em refresh_student_rank. Nem sempre é a linha de baixo: um
 * registro anulado depois ainda valia no dia, e um passo refeito com outra data muda de lugar na
 * lista. Null quando não havia faixa confirmada. `history` na ordem de getStudentGraduations.
 */
export function beltBefore(
  record: Pick<GraduationRecord, "approvedAt">,
  history: readonly Pick<GraduationRecord, "belt" | "approvedAt" | "voidedAt">[],
): BeltColor | null {
  const at = Date.parse(record.approvedAt);
  const before = history.find(
    (g) => Date.parse(g.approvedAt) < at && (g.voidedAt === null || Date.parse(g.voidedAt) > at),
  );
  return before?.belt ?? null;
}

/** O certificado de grau vem desligado (D-S6-2), e quem liga é a equipe BeltFlow. */
export const DEGREE_CERTIFICATE_TEXT =
  "Esta academia emite certificado só na troca de faixa. Quem quiser o de grau pede em Fale com a BeltFlow.";

/**
 * O registro é um grau na mesma faixa, e a academia só certifica a troca de faixa? `certifiesDegrees`: a opção da academia
 * (null: não deu para ler, e a tela não afirma nada).
 */
export function isUncertifiedDegree(
  record: Pick<GraduationRecord, "kind" | "belt" | "approvedAt"> | null,
  history: readonly Pick<GraduationRecord, "belt" | "approvedAt" | "voidedAt">[],
  certifiesDegrees: boolean | null,
): boolean {
  return (
    certifiesDegrees === false &&
    record?.kind === "promotion" &&
    beltBefore(record, history) === record.belt
  );
}

/** Meses completos entre duas datas AAAA-MM-DD (como age() do Postgres). */
export function fullMonthsBetween(since: string, until: string): number {
  const [sy, sm, sd] = since.split("-").map(Number) as [number, number, number];
  const [uy, um, ud] = until.split("-").map(Number) as [number, number, number];
  let months = (uy - sy) * 12 + (um - sm);
  if (ud < sd) months -= 1;
  return Math.max(0, months);
}

/** "3 anos e 2 meses", "1 ano", "5 meses", "menos de 1 mês". */
export function durationText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 1 ? "1 ano" : `${years} anos`;
  const m = rest === 1 ? "1 mês" : `${rest} meses`;
  if (years === 0 && rest === 0) return "menos de 1 mês";
  if (years === 0) return m;
  if (rest === 0) return y;
  return `${y} e ${m}`;
}

/**
 * Texto que substitui a faixa declarada na edição quando o aluno já tem histórico (a declarada
 * trava na primeira confirmação e não destrava mais).
 */
export function beltLockText(
  current: { belt: BeltColor; degree: number } | null,
  declared: { belt: BeltColor | null; degree: number | null },
): string {
  if (current) {
    return `Faixa atual: ${beltAndDegreeLabel(current.belt, current.degree)}. Muda só por graduação aprovada.`;
  }
  const label = declared.belt
    ? beltAndDegreeLabel(declared.belt, declared.degree)
    : "não informada";
  return `Faixa a confirmar (declarada: ${label}). A faixa declarada não muda mais depois da primeira confirmação.`;
}

/** Aviso da regra 12 na data de nascimento, quando há histórico. */
export const BIRTH_DATE_HISTORY_HINT =
  "Mudar a data muda a idade usada nos próximos cálculos, não o histórico.";

/** Grau declarado como vai no formulário: o valor gravado, sem trocar 0 por vazio. */
export function exactDegreeValue(degree: number | null): string {
  return degree === null ? "" : String(degree);
}
