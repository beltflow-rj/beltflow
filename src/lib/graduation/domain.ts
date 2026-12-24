import type { BeltColor, BeltTrack, OfficialException } from "@/lib/graduation/official-rules";
import { BELT_LABELS, maxDegree } from "@/lib/students/domain";

// Graduação (Sprint 04): tipos e textos do que o banco calcula. O TypeScript NUNCA recalcula a
// elegibilidade (o cálculo mora em private.step_criteria): aqui só se traduz, agrupa e escreve.

export type StepKind = "degree" | "belt" | "adult_transition" | "registration_only";

export type Situation =
  | "ready"
  | "near"
  | "no_criterion"
  | "not_yet"
  | "registration_only"
  /** Faixa confirmada, sem passo à frente na trilha (o fim da infantil antes dos 16). */
  | "no_step"
  | "to_confirm"
  | "not_graduable";

export type CriterionKey =
  | "age"
  | "age_transition"
  | "destination"
  | "next_step"
  | "time_in_belt"
  | "time_since_degree"
  | "classes_in_belt"
  | "classes_since_degree"
  | "all_degrees";

/** Um critério de um passo, como private.step_criteria devolve. */
export type Criterion = {
  key: CriterionKey;
  source: "ibjjf" | "academy";
  required: number | string | null;
  achieved: number | string | null;
  /** null = não conta (dados parciais, ou sem critério definido). */
  met: boolean | null;
  partial: boolean;
  maximum?: number | null;
};

export type Reduction = { item: string; source: "history" | "declared" };

export type EligibilityWarning = "on_leave" | "partial_data" | "official_reduction";

/** Uma linha de graduation_eligibility (um passo de um aluno, ou o aluno sem passo). */
export type EligibilityRow = {
  studentId: string;
  fullName: string;
  status: string;
  birthDate: string;
  declaredBelt: BeltColor | null;
  declaredDegree: number | null;
  track: BeltTrack | null;
  belt: BeltColor | null;
  degree: number | null;
  beltSince: string | null;
  lastGraduatedOn: string | null;
  stepKind: StepKind | null;
  targetLevelId: string | null;
  targetBelt: BeltColor | null;
  targetDegree: number | null;
  situation: Situation;
  withinOfficial: boolean | null;
  withinAcademy: boolean | null;
  criteria: Criterion[];
  reductions: Reduction[];
  warnings: EligibilityWarning[];
  yearAge: number;
};

/** As listas da tela Graduação, na ordem em que aparecem ("sem passo à frente" só com alunos). */
export const GRADUATION_LISTS = [
  "adult_transition",
  "ready",
  "near",
  "no_criterion",
  "to_confirm",
  "no_step",
] as const;
export type GraduationList = (typeof GRADUATION_LISTS)[number];

export const GRADUATION_LIST_LABELS: Record<GraduationList, string> = {
  adult_transition: "Passagem para o adulto",
  ready: "Prontos para avaliação",
  near: "Próximos",
  no_criterion: "Sem critério definido",
  to_confirm: "Faixa a confirmar",
  no_step: "Sem passo à frente",
};

/** Um cartão por aluno, com todos os passos dele (regra 3). */
export type StudentCard = {
  studentId: string;
  fullName: string;
  list: GraduationList | null;
  steps: EligibilityRow[];
};

/**
 * Lista do aluno pelo MELHOR estado entre os passos: passagem para o adulto, pronto, próximo e
 * sem critério definido, nessa ordem; "a confirmar" quando não há faixa e "sem passo à frente" no
 * fim da trilha infantil. "Ainda não", só registro
 * e fora das listas não entram em nenhuma (aparecem só na ficha).
 */
export function studentList(steps: readonly EligibilityRow[]): GraduationList | null {
  if (steps.some((s) => s.situation === "to_confirm")) return "to_confirm";
  if (steps.some((s) => s.stepKind === "adult_transition" && s.situation === "ready")) {
    return "adult_transition";
  }
  for (const list of ["ready", "near", "no_criterion", "no_step"] as const) {
    if (steps.some((s) => s.situation === list)) return list;
  }
  return null;
}

/** Agrupa as linhas por aluno (na ordem em que chegam) e calcula a lista de cada um. */
export function groupByStudent(rows: readonly EligibilityRow[]): StudentCard[] {
  const byId = new Map<string, StudentCard>();
  for (const row of rows) {
    let card = byId.get(row.studentId);
    if (!card) {
      card = { studentId: row.studentId, fullName: row.fullName, list: null, steps: [] };
      byId.set(row.studentId, card);
    }
    card.steps.push(row);
  }
  for (const card of byId.values()) card.list = studentList(card.steps);
  return [...byId.values()];
}

/** Quantos ALUNOS em cada lista (as contagens da tela e do início são de alunos). */
export function listCounts(cards: readonly StudentCard[]): Record<GraduationList, number> {
  const counts = Object.fromEntries(GRADUATION_LISTS.map((l) => [l, 0])) as Record<
    GraduationList,
    number
  >;
  for (const card of cards) if (card.list) counts[card.list] += 1;
  return counts;
}

// ---------------------------------------------------------------- textos

const SOURCE_LABEL = { ibjjf: "IBJJF", academy: "academia" } as const;

export function beltAndDegreeLabel(belt: BeltColor, degree: number | null | undefined): string {
  const name = BELT_LABELS[belt] ?? belt;
  return degree ? `${name}, ${degree}º grau` : name;
}

/** Nome do passo: "1º grau na roxa", "Faixa roxa", "Passagem para o adulto: faixa azul". */
export function stepLabel(
  row: Pick<EligibilityRow, "stepKind" | "targetBelt" | "targetDegree">,
): string {
  const belt = row.targetBelt ? (BELT_LABELS[row.targetBelt] ?? row.targetBelt).toLowerCase() : "";
  switch (row.stepKind) {
    case "degree":
      return belt ? `${row.targetDegree}º grau na ${belt}` : `${row.targetDegree}º grau`;
    case "belt":
      return `Faixa ${belt}`;
    case "adult_transition":
      return `Passagem para o adulto: faixa ${belt}`;
    case "registration_only":
      return "Só registro";
    default:
      return "";
  }
}

/** Situação de cada passo, numa fonte só (lista, ficha e aprovação). */
export const SITUATION_LABELS: Record<Situation, string> = {
  ready: "Pronto para avaliação",
  near: "Próximo",
  no_criterion: "Sem critério definido",
  not_yet: "Ainda não",
  registration_only: "Só registro",
  no_step: "Sem passo à frente",
  to_confirm: "Faixa a confirmar",
  not_graduable: "Fora das listas",
};

/** Dica do passo "sem critério definido" (o dono define em Critérios de graduação). */
export const NO_CRITERION_HINT = "A academia ainda não definiu tempo nem aulas para este passo.";

/**
 * Por que não há passo à frente. No infantil, a passagem para o adulto abre no ano em que o aluno faz
 * 16 (regra 5): "Não há mais passo na trilha infantil. A passagem para o adulto abre em 2027, o ano em
 * que o aluno faz 16." É só a explicação: quem calcula é o banco.
 */
export function noStepText(track: BeltTrack | null, birthDate: string): string {
  if (track !== "kids") return "Não há passo à frente para registrar nesta trilha.";
  const year = Number(birthDate.slice(0, 4)) + 16;
  return `Não há mais passo na trilha infantil. A passagem para o adulto abre em ${year}, o ano em que o aluno faz 16.`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Texto de um critério, com o valor do aluno primeiro e a origem no fim:
 * "Tempo nesta faixa: 14 meses, mínimo 12 (IBJJF)", "Aulas nesta faixa: 31, mínimo 40 (academia)",
 * "Idade no ano: 17, mínimo 16 (IBJJF)", "Idade no ano: 12, até 15 (IBJJF)",
 * "Aulas nesta faixa: 9, dados parciais".
 */
export function criterionText(c: Criterion): string {
  const src = SOURCE_LABEL[c.source];
  const n = (v: Criterion["achieved"]) => (typeof v === "number" ? v : 0);
  switch (c.key) {
    case "age": {
      const min = n(c.required);
      const max = c.maximum ? `até ${c.maximum}` : "";
      if (min === 0 && max) return `Idade no ano: ${n(c.achieved)}, ${max} (${src})`;
      return `Idade no ano: ${n(c.achieved)}, mínimo ${min}${max ? `, ${max}` : ""} (${src})`;
    }
    case "age_transition":
      return `Idade no ano: ${n(c.achieved)}, passagem a partir dos 16 (${src})`;
    case "destination":
      return c.met ? "Destino da tabela oficial (IBJJF)" : "Destino fora da tabela oficial (IBJJF)";
    case "next_step":
      return `Pula um passo (${src})`;
    case "time_in_belt":
      return `Tempo nesta faixa: ${plural(n(c.achieved), "mês", "meses")}, mínimo ${n(c.required)} (${src})`;
    case "time_since_degree":
      return `Tempo desde o último grau: ${plural(n(c.achieved), "mês", "meses")}, mínimo ${n(c.required)} (${src})`;
    case "classes_in_belt":
    case "classes_since_degree": {
      const label = c.key === "classes_in_belt" ? "Aulas nesta faixa" : "Aulas desde o último grau";
      if (c.partial) return `${label}: ${n(c.achieved)}, dados parciais`;
      if (c.required === null) return `${label}: ${n(c.achieved)}, sem critério`;
      return `${label}: ${n(c.achieved)}, mínimo ${n(c.required)} (${src})`;
    }
    case "all_degrees":
      return `Graus nesta faixa: ${n(c.achieved)} de ${n(c.required)} (${src})`;
    default:
      return "";
  }
}

const REDUCTION_LABELS: Record<string, string> = {
  juvenile_exemption: "isenção do juvenil (16 e 17 anos)",
  art_3_1_3_II_b: "art. 3.1.3 II b (ex-cinza, amarela ou laranja)",
  art_3_1_3_II_c: "art. 3.1.3 II c (ex-verde)",
  art_3_1_3_II_d: "art. 3.1.3 II d (azul juvenil)",
  art_3_1_3_II_e: "art. 3.1.3 II e (campeão mundial adulto)",
  art_3_1_3_III_b: "art. 3.1.3 III b (azul juvenil)",
  art_3_1_3_III_c: "art. 3.1.3 III c (ex-laranja ou verde e azul juvenil)",
  art_3_1_3_III_d: "art. 3.1.3 III d (roxa juvenil)",
  art_3_1_3_III_e: "art. 3.1.3 III e (campeão mundial adulto)",
  art_3_1_3_IV_b: "art. 3.1.3 IV b (campeão mundial adulto)",
  art_2_1_2: "art. 2.1.2 (preta aos 18 para campeão mundial adulto na marrom)",
};

/** "Redução oficial aplicada: art. 3.1.3 III b (azul juvenil), conforme o histórico do BeltFlow." */
export function reductionText(r: Reduction): string {
  const label = REDUCTION_LABELS[r.item] ?? r.item;
  const origin = r.source === "declared" ? "exceção declarada" : "conforme o histórico do BeltFlow";
  return `Redução oficial aplicada: ${label}, ${origin}.`;
}

export const WARNING_TEXT: Record<EligibilityWarning, string> = {
  on_leave: "Afastado: o tempo continua contando.",
  partial_data:
    "Dados parciais: parte do período é anterior à primeira chamada registrada; as aulas não contam.",
  official_reduction: "Redução oficial aplicada.",
};

/** Nota única por página quando alguma contagem de aulas sai com "dados parciais" (regra 6). */
export const PARTIAL_DATA_FOOTNOTE =
  "Dados parciais: antes da primeira chamada registrada, as aulas não contam.";

/** O passo tem alguma contagem de aulas com "dados parciais" (no texto ou no aviso). */
export function hasPartialData(row: Pick<EligibilityRow, "criteria" | "warnings">): boolean {
  return row.warnings.includes("partial_data") || row.criteria.some((c) => c.partial);
}

/**
 * Avisos a mostrar em um passo, sem repetir o que já está nas linhas: a redução oficial genérica
 * sai quando o banco detalhou a redução (com o artigo), e "dados parciais" sai quando a linha de
 * aulas já diz isso (a explicação vai uma vez só, em PARTIAL_DATA_FOOTNOTE).
 */
export function stepWarnings(
  row: Pick<EligibilityRow, "criteria" | "reductions" | "warnings">,
): EligibilityWarning[] {
  return row.warnings.filter((w) => {
    if (w === "official_reduction") return row.reductions.length === 0;
    if (w === "partial_data") return !row.criteria.some((c) => c.partial);
    return true;
  });
}

export const OFFICIAL_EXCEPTION_LABELS: Record<OfficialException, string> = {
  world_champion: "Campeão mundial adulto na faixa atual",
  prior_kids_grey_yellow_orange: "Foi faixa cinza, amarela ou laranja no infantil (antes do app)",
  prior_kids_green: "Foi faixa verde no infantil (antes do app)",
  juvenile_blue: "Recebeu a azul com 16 ou 17 anos (antes do app)",
  juvenile_purple: "Recebeu a roxa com 16 ou 17 anos (antes do app)",
};

/**
 * O nome da caixa na aprovação. Na roxa, a infantil anterior só conta para quem foi laranja (art.
 * 3.1.3 III c): cinza e amarela só reduzem o tempo da azul (II b). O valor enviado é o mesmo.
 */
export function exceptionLabel(
  exception: OfficialException,
  currentBelt: BeltColor | null,
): string {
  return exception === "prior_kids_grey_yellow_orange" && currentBelt === "purple"
    ? "Foi faixa laranja no infantil (antes do app)"
    : OFFICIAL_EXCEPTION_LABELS[exception];
}

/** Exceções oficiais que valem para o passo (o banco confere de novo: invalid_official_exception). */
export function applicableExceptions(
  currentTrack: BeltTrack | null,
  currentBelt: BeltColor | null,
  stepKind: StepKind | null,
): OfficialException[] {
  if (currentTrack !== "adults" || stepKind !== "belt" || !currentBelt) return [];
  const out: OfficialException[] = [];
  if (["blue", "purple", "brown"].includes(currentBelt)) out.push("world_champion");
  if (["blue", "purple"].includes(currentBelt)) {
    out.push("prior_kids_grey_yellow_orange", "prior_kids_green", "juvenile_blue");
  }
  if (currentBelt === "purple") out.push("juvenile_purple");
  return out;
}

// ---------------------------------------------------------------- faixas depois da preta

/** Graus da preta que cada faixa depois dela já representa (F1.2, art. 4.1.2 III a V). */
const REPRESENTED_DEGREES: Partial<Record<BeltColor, readonly number[]>> = {
  red_black: [7],
  red_white: [8],
  red: [9, 10],
};

/** Vermelha e preta: [7]. Vazio nas outras faixas. Não são graus dentro da faixa. */
export function representedDegrees(belt: BeltColor | null | undefined): readonly number[] {
  return (belt && REPRESENTED_DEGREES[belt]) || [];
}

/** Graus que uma ficha pode informar: os da faixa ou, depois da preta, só os que ela representa. */
export function declarableDegrees(belt: BeltColor | null | undefined): readonly number[] {
  const represented = representedDegrees(belt);
  return represented.length > 0
    ? represented
    : Array.from({ length: maxDegree(belt) }, (_, i) => i + 1);
}

// ---------------------------------------------------------------- avisos do aprovador (regra 15)

export type ApproverWarning = "approver_below_black" | "black_needs_two_degrees";

/** Graus de preta contando vermelha e preta, vermelha e branca e vermelha como 7º, 8º e 9º. */
function blackDegrees(belt: BeltColor, degree: number | null): number | null {
  if (belt === "black") return degree ?? 0;
  return representedDegrees(belt)[0] ?? null;
}

/**
 * Avisos que NÃO bloqueiam (F6.1, F6.2): aprovador abaixo da preta; promoção à preta por quem tem
 * menos de 2 graus registrados. O texto diz "registrado no BeltFlow", nunca "certificado".
 */
export function approverWarnings(
  approver: { belt: BeltColor; degree: number | null },
  targetBelt: BeltColor | null,
): ApproverWarning[] {
  const deg = blackDegrees(approver.belt, approver.degree);
  const out: ApproverWarning[] = [];
  if (deg === null) out.push("approver_below_black");
  else if (targetBelt === "black" && deg < 2) out.push("black_needs_two_degrees");
  return out;
}

export const APPROVER_WARNING_TEXT: Record<ApproverWarning, string> = {
  approver_below_black:
    "A IBJJF pede faixa preta filiado para aprovar a filiação. Sua faixa registrada no BeltFlow está abaixo da preta.",
  black_needs_two_degrees:
    "A IBJJF pede pelo menos 2 graus na preta para promover à faixa preta. Você tem menos de 2 graus registrados no BeltFlow.",
};
