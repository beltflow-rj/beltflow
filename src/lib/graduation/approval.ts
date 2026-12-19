import type { BeltLevel, BeltSystem } from "@/lib/data/graduation";
import {
  beltAndDegreeLabel,
  type Criterion,
  type EligibilityRow,
  type EligibilityWarning,
  type Reduction,
  type Situation,
  SITUATION_LABELS,
  type StepKind,
  stepLabel,
  stepWarnings,
} from "@/lib/graduation/domain";
import {
  type BeltColor,
  type BeltTrack,
  OFFICIAL_BELT_RULES,
} from "@/lib/graduation/official-rules";
import { BELT_LABELS, formatDateBR } from "@/lib/students/domain";

// Telas "Aprovar graduação" e "Confirmar faixa atual" (Sprint 04). Funções puras que montam as
// opções do formulário e os textos a partir do que o banco devolveu. Nada aqui decide se o passo
// está dentro da regra: isso é do banco (graduation_eligibility e as RPCs). Os avisos de
// justificativa são só uma prévia; quem manda é a resposta da RPC (justification_required).

export type CurrentRank = { track: BeltTrack; belt: BeltColor; degree: number };

/** O que o formulário precisa saber de um passo calculado pelo banco (linha da elegibilidade). */
export type StepInfo = {
  levelId: string;
  degree: number;
  stepKind: StepKind;
  situation: Situation;
  withinOfficial: boolean | null;
  withinAcademy: boolean | null;
  /** Critérios como o banco devolveu (a tela mostra cumprido, não cumprido ou não conta). */
  criteria: Criterion[];
  reductions: Reduction[];
  /** Avisos sem repetir o que as linhas já dizem (stepWarnings). */
  warnings: EligibilityWarning[];
};

const STEP_KINDS: readonly StepKind[] = ["degree", "belt", "adult_transition"];

/** Linhas da elegibilidade que são passos com destino (grau, faixa ou passagem para o adulto). */
export function stepInfos(rows: readonly EligibilityRow[]): StepInfo[] {
  const out: StepInfo[] = [];
  for (const r of rows) {
    if (!r.stepKind || !STEP_KINDS.includes(r.stepKind) || !r.targetLevelId) continue;
    out.push({
      levelId: r.targetLevelId,
      degree: r.targetDegree ?? 0,
      stepKind: r.stepKind,
      situation: r.situation,
      withinOfficial: r.withinOfficial,
      withinAcademy: r.withinAcademy,
      criteria: r.criteria,
      reductions: r.reductions,
      warnings: stepWarnings(r),
    });
  }
  return out;
}

export type DestinationOption = {
  /** Valor do <option>: "s0", "s1"… (passos calculados) ou "o:<levelId>" (outro passo à frente). */
  key: string;
  levelId: string;
  track: BeltTrack;
  belt: BeltColor;
  /** Grau sugerido ao escolher a opção. */
  degree: number;
  minDegree: number;
  maxDegree: number;
  stepKind: StepKind;
  /** Passo calculado pelo banco (aparece primeiro). */
  computed: boolean;
  label: string;
};

function findLevel(systems: readonly BeltSystem[], levelId: string) {
  for (const system of systems) {
    const level = system.levels.find((l) => l.id === levelId);
    if (level) return { system, level };
  }
  return null;
}

/**
 * Destinos do formulário de aprovação: primeiro os passos calculados pelo banco (na ordem dele;
 * na passagem do grupo verde, azul e roxa), depois "Outro passo à frente": mais graus na faixa
 * atual e cada faixa ativa seguinte da mesma trilha. O grau de cada opção é editável dentro de
 * [minDegree, maxDegree]; na faixa atual, só acima do grau atual. Com a passagem para o adulto
 * calculada, ela é o único passo (regra 5): nada de faixas infantis à frente.
 */
export function destinationOptions(
  steps: readonly EligibilityRow[],
  systems: readonly BeltSystem[],
  current: CurrentRank,
): DestinationOption[] {
  const system = systems.find((s) => s.track === current.track);
  const currentLevel: BeltLevel | undefined = system?.levels.find((l) => l.belt === current.belt);
  const out: DestinationOption[] = [];

  steps.forEach((row) => {
    if (!row.stepKind || !STEP_KINDS.includes(row.stepKind) || !row.targetLevelId) return;
    const found = findLevel(systems, row.targetLevelId);
    if (!found) return;
    const sameLevel = found.level.id === currentLevel?.id;
    out.push({
      key: `s${out.length}`,
      levelId: found.level.id,
      track: found.system.track,
      belt: found.level.belt,
      degree: row.targetDegree ?? 0,
      minDegree: sameLevel ? current.degree + 1 : 0,
      maxDegree: found.level.maxDegrees,
      stepKind: row.stepKind,
      computed: true,
      label: `${stepLabel(row)} (${SITUATION_LABELS[row.situation].toLowerCase()})`,
    });
  });

  if (!system || !currentLevel) return out;
  if (out.some((o) => o.stepKind === "adult_transition")) return out;
  const taken = new Set(out.map((o) => o.levelId));
  if (
    currentLevel.active &&
    current.degree < currentLevel.maxDegrees &&
    !taken.has(currentLevel.id)
  ) {
    out.push({
      key: `o:${currentLevel.id}`,
      levelId: currentLevel.id,
      track: system.track,
      belt: currentLevel.belt,
      degree: current.degree + 1,
      minDegree: current.degree + 1,
      maxDegree: currentLevel.maxDegrees,
      stepKind: "degree",
      computed: false,
      label: `Outro grau na faixa ${BELT_LABELS[currentLevel.belt].toLowerCase()}`,
    });
  }
  for (const level of system.levels) {
    if (!level.active || level.position <= currentLevel.position || taken.has(level.id)) continue;
    out.push({
      key: `o:${level.id}`,
      levelId: level.id,
      track: system.track,
      belt: level.belt,
      degree: 0,
      minDegree: 0,
      maxDegree: level.maxDegrees,
      stepKind: "belt",
      computed: false,
      label: `Faixa ${BELT_LABELS[level.belt].toLowerCase()}`,
    });
  }
  return out;
}

/** Destino inicial: o primeiro passo pronto; senão o primeiro calculado; senão o primeiro. */
export function defaultDestination(options: readonly DestinationOption[]): string {
  const computed = options.filter((o) => o.computed);
  return (computed[0] ?? options[0])?.key ?? "";
}

/** O passo pronto vem antes, se houver. Usado com a situação de cada passo calculado. */
export function defaultDestinationFor(
  options: readonly DestinationOption[],
  steps: readonly StepInfo[],
): string {
  const ready = options.find(
    (o) =>
      o.computed &&
      steps.some(
        (s) => s.levelId === o.levelId && s.degree === o.degree && s.situation === "ready",
      ),
  );
  return ready?.key ?? defaultDestination(options);
}

export function degreeChoices(option: Pick<DestinationOption, "minDegree" | "maxDegree">) {
  const out: number[] = [];
  for (let d = option.minDegree; d <= option.maxDegree; d += 1) out.push(d);
  return out;
}

/** Os selos que um registro pode levar (cada um aparece separado). */
export type Seals = { official: boolean; academy: boolean };

export type SealPreview =
  /** O passo calculado cabe na regra e no critério: não pede justificativa. */
  | { kind: "within" }
  /** O passo sai de um ou dos dois (calculado pelo banco, ou faixa pulada): os selos que vão sair. */
  | ({ kind: "outside"; skip: boolean } & Seals)
  /** Grau diferente do sugerido (ou a data mudou o passo): o banco decide os selos. */
  | { kind: "unplanned" };

/**
 * Faixa pulada: opção "Outro passo à frente" que é uma faixa (o banco sempre calcula a próxima
 * faixa; qualquer outra à frente pula uma). Pular faixa no adulto sai fora da regra da IBJJF (a
 * ordem e os mínimos são oficiais); no infantil, que não tem mínimo, fora do critério da academia
 * (regra 8). É só a prévia: o banco confere de novo.
 */
export function skippedBeltSeals(
  option: Pick<DestinationOption, "computed" | "stepKind" | "track">,
): Seals | null {
  if (option.computed || option.stepKind !== "belt") return null;
  return option.track === "adults"
    ? { official: true, academy: false }
    : { official: false, academy: true };
}

/**
 * Prévia dos selos do passo escolhido na data escolhida, pela linha da elegibilidade nessa data
 * (`steps`). Faixa pulada sai com o selo da regra 8; grau diferente do sugerido, ou passo que o
 * banco não calculou nessa data, é "unplanned".
 */
export function sealPreview(
  option: Pick<DestinationOption, "levelId"> &
    Partial<Pick<DestinationOption, "computed" | "stepKind" | "track">>,
  degree: number,
  steps: readonly StepInfo[],
): SealPreview {
  const skip =
    option.computed !== undefined && option.stepKind && option.track
      ? skippedBeltSeals({
          computed: option.computed,
          stepKind: option.stepKind,
          track: option.track,
        })
      : null;
  if (skip) return { kind: "outside", skip: true, ...skip };
  const step = steps.find((s) => s.levelId === option.levelId && s.degree === degree);
  if (!step) return { kind: "unplanned" };
  const official = step.withinOfficial === false;
  const academy = step.withinAcademy === false;
  if (!official && !academy) return { kind: "within" };
  return { kind: "outside", skip: false, official, academy };
}

/** Selos que a confirmação da faixa atual vai levar, pelos motivos da prévia. */
export function confirmSeals(reasons: readonly ConfirmReason[]): Seals {
  return {
    official: reasons.includes("age"),
    academy: reasons.includes("above_declared") || reasons.includes("reconfirmation"),
  };
}

/** Aulas do resumo da aprovação: rótulo e valor, sem repetir "Aulas" no valor. */
export type ClassSummaryItem = { label: string; value: string };

const CLASS_SUMMARY_LABELS = {
  classes_in_belt: "Aulas nesta faixa",
  classes_since_degree: "Aulas desde o último grau",
} as const;

/**
 * Aulas da faixa e desde o último grau, como o banco contou (uma vez cada, do primeiro passo que
 * traz a contagem): "31", ou "9, dados parciais".
 */
export function classSummaryItems(
  rows: readonly Pick<EligibilityRow, "criteria">[],
): ClassSummaryItem[] {
  const out = new Map<string, ClassSummaryItem>();
  for (const row of rows) {
    for (const c of row.criteria) {
      if (c.key !== "classes_in_belt" && c.key !== "classes_since_degree") continue;
      if (out.has(c.key)) continue;
      const n = typeof c.achieved === "number" ? c.achieved : 0;
      out.set(c.key, {
        label: CLASS_SUMMARY_LABELS[c.key],
        value: c.partial ? `${n}, dados parciais` : String(n),
      });
    }
  }
  return [...out.values()];
}

const TRACK_SUFFIX: Record<BeltTrack, string> = { kids: "infantil", adults: "adulto" };

function rankLabel(rank: CurrentRank, withTrack: boolean): string {
  const name = BELT_LABELS[rank.belt] ?? rank.belt;
  const track = withTrack ? ` (${TRACK_SUFFIX[rank.track]})` : "";
  return rank.degree ? `${name}${track}, ${rank.degree}º grau` : `${name}${track}`;
}

/**
 * Frase da confirmação: "Ana passa de Azul, 4º grau, para Roxa em 18/12/2026." A trilha só
 * aparece quando muda (passagem para o adulto): "Branca (infantil), 2º grau, para Branca (adulto)".
 */
export function promotionSentence(
  name: string,
  from: CurrentRank,
  to: CurrentRank,
  date: string,
): string {
  const withTrack = from.track !== to.track;
  const fromLabel = rankLabel(from, withTrack);
  const sep = from.degree ? "," : "";
  return `${name} passa de ${fromLabel}${sep} para ${rankLabel(to, withTrack)} em ${formatDateBR(date)}.`;
}

/** "Ana: Azul, 2º grau, desde 01/03/2024." (confirmação da faixa atual). */
export function confirmSentence(
  name: string,
  belt: BeltColor,
  degree: number,
  beltSince: string,
): string {
  const label = beltAndDegreeLabel(belt, degree);
  const sep = degree ? "," : "";
  return `${name}: faixa atual ${label}${sep} desde ${formatDateBR(beltSince)}.`;
}

// ---------------------------------------------------------------- confirmar faixa

/** Faixas das crianças (qualquer uma, menos a branca, que existe nas duas trilhas). */
export function isKidsOnlyBelt(belt: BeltColor): boolean {
  return OFFICIAL_BELT_RULES.some((r) => r.track === "kids" && r.belt === belt && r.position > 1);
}

/** Idade do ano (F3.3): ano da data menos ano de nascimento. */
export function yearAge(birthDate: string, on: string): number {
  return Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4));
}

/** Trilha sugerida para a confirmação, pela faixa declarada e pela idade do ano. */
export function suggestedTrack(declaredBelt: BeltColor | null, age: number): BeltTrack {
  if (declaredBelt && isKidsOnlyBelt(declaredBelt)) return "kids";
  if (declaredBelt && declaredBelt !== "white") return "adults";
  return age >= 16 ? "adults" : "kids";
}

export type ConfirmReason = "age" | "above_declared" | "reconfirmation";

export const CONFIRM_REASON_TEXT: Record<ConfirmReason, string> = {
  age: "Fora da regra da IBJJF: a idade do aluno no ano está abaixo da mínima para esta faixa.",
  above_declared: "Fora do critério da academia: a faixa ou o grau ficam acima da declarada.",
  reconfirmation:
    "Fora do critério da academia: o aluno já teve histórico, e esta é uma nova confirmação.",
};

/**
 * Prévia de quando a confirmação vai pedir justificativa (espelho de confirm_starting_belt, só
 * para avisar antes; o banco confere de novo e responde justification_required).
 */
export function confirmJustificationReasons(input: {
  track: BeltTrack;
  belt: BeltColor;
  degree: number;
  declaredBelt: BeltColor | null;
  declaredDegree: number | null;
  hasHistory: boolean;
  age: number;
}): ConfirmReason[] {
  const out: ConfirmReason[] = [];
  const rule = OFFICIAL_BELT_RULES.find((r) => r.track === input.track && r.belt === input.belt);
  if (rule && input.age < rule.minAge) out.push("age");
  if (input.declaredBelt) {
    const declared = OFFICIAL_BELT_RULES.find(
      (r) => r.track === input.track && r.belt === input.declaredBelt,
    );
    if (
      rule &&
      declared &&
      (rule.position > declared.position ||
        (rule.position === declared.position && input.degree > (input.declaredDegree ?? 0)))
    ) {
      out.push("above_declared");
    }
  } else if ((rule && rule.position > 1) || input.degree > 0) {
    out.push("above_declared");
  }
  if (input.hasHistory) out.push("reconfirmation");
  return out;
}
