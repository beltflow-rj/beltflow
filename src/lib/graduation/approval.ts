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
import { SEAL_TEXT, sealKeys } from "@/lib/graduation/student-view";
import type { AcademyRole } from "@/lib/permissions/roles";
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
  /** Selos do pulo de faixa (skippedBeltSeals); null quando não há faixa no caminho. */
  skip: Seals | null;
  label: string;
};

/** A lista de destinos de uma data, com o que vem escolhido nela. */
export type Destinations = { options: DestinationOption[]; defaultDestination: string };

/**
 * A faixa atual, pelas linhas da elegibilidade (a mesma em qualquer data). Null quando o banco não
 * devolveu passo nenhum (fim da trilha infantil antes dos 16): aí ela vem de student_belts.
 */
export function currentRank(rows: readonly EligibilityRow[]): CurrentRank | null {
  const first = rows[0];
  return first?.track && first.belt
    ? { track: first.track, belt: first.belt, degree: first.degree ?? 0 }
    : null;
}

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
  /** As faixas entre a atual e o destino, em uso ou não. */
  const between = (to: BeltLevel): BeltLevel[] =>
    system && currentLevel
      ? system.levels.filter((l) => l.position > currentLevel.position && l.position < to.position)
      : [];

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
      skip: row.stepKind === "belt" ? skippedBeltSeals(current.track, between(found.level)) : null,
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
      skip: null,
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
      skip: skippedBeltSeals(system.track, between(level)),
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

/** O que a tela usa de cada data: a situação dos passos e os destinos nela. */
export type DateSteps = { steps: StepInfo[] } & Destinations;

/** Passos e destinos de uma data, pelas linhas da elegibilidade nessa data. */
export function stepsOnDate(
  rows: readonly EligibilityRow[],
  systems: readonly BeltSystem[],
  current: CurrentRank,
): DateSteps {
  const steps = stepInfos(rows);
  const options = destinationOptions(rows, systems, current);
  return { steps, options, defaultDestination: defaultDestinationFor(options, steps) };
}

/**
 * O destino na lista de outra data. A lista muda com a data: quem faz 16 anos no ano só tem a
 * passagem hoje, e ainda tem o passo infantil numa data de antes da virada. O destino escolhido
 * continua (`same`) se a faixa e o tipo do passo existirem na lista nova (as chaves são posicionais
 * e não servem para casar), com o grau escolhido, se couber; senão, vale o destino inicial da data.
 */
export function destinationAtDate(
  chosen: Pick<DestinationOption, "levelId" | "stepKind"> | null,
  degree: number,
  { options, defaultDestination }: Destinations,
): { option: DestinationOption; degree: number; same: boolean } | null {
  const same = options.find(
    (o) => o.levelId === chosen?.levelId && o.stepKind === chosen?.stepKind,
  );
  if (same) {
    const fits = degree >= same.minDegree && degree <= same.maxDegree;
    return { option: same, degree: fits ? degree : same.degree, same: true };
  }
  const first = options.find((o) => o.key === defaultDestination) ?? options[0];
  return first ? { option: first, degree: first.degree, same: false } : null;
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
  /**
   * O passo sai de um ou dos dois: os selos que vão sair. `skip`: há faixa pulada fora da ordem.
   * `declared`: a exceção oficial marcada já tirou o selo da IBJJF desta prévia.
   */
  | ({ kind: "outside"; skip: boolean; declared?: boolean } & Seals)
  /**
   * Só faltava a regra da IBJJF, e há exceção oficial marcada: sem selo na prévia e com a
   * justificativa opcional. Quem decide é o banco, que pede a justificativa se ela não bastar.
   */
  | { kind: "declared" }
  /** Grau diferente do sugerido (ou a data mudou o passo): o banco decide os selos. */
  | { kind: "unplanned" };

/**
 * Selos do pulo de faixa, iguais aos que private.step_criteria grava (regra 8), pelas faixas entre
 * a atual e o destino. Sem faixa no caminho não há pulo: da preta em diante o banco não calcula o
 * próximo passo, mas a vermelha e preta é a seguinte da preta. No adulto, pular qualquer faixa sai
 * da regra da IBJJF (a ordem e os mínimos são oficiais), em uso na academia ou não; no infantil,
 * que não tem mínimo, não sai. Do critério da academia só sai quem pula faixa em uso.
 */
export function skippedBeltSeals(
  track: BeltTrack,
  between: readonly Pick<BeltLevel, "active">[],
): Seals | null {
  const official = track === "adults" && between.length > 0;
  const academy = between.some((level) => level.active);
  return official || academy ? { official, academy } : null;
}

/** Idade do ano fora da oficial para a faixa (F2.2, F3.1), a mesma conta do banco. */
function outsideOfficialAge(track: BeltTrack, belt: BeltColor, age: number): boolean {
  const rule = OFFICIAL_BELT_RULES.find((r) => r.track === track && r.belt === belt);
  return rule ? age < rule.minAge || (rule.maxAge !== null && age > rule.maxAge) : false;
}

/**
 * Prévia dos selos do passo escolhido na data escolhida, pela linha da elegibilidade nessa data
 * (`steps`). Faixa pulada sai com os selos da regra 8, e com o da IBJJF também se faltar idade
 * (`age`, a do ano da data); grau diferente do sugerido, ou passo que o banco não calculou nessa
 * data, é "unplanned". `declared`: há exceção oficial marcada que vale para o passo. Ela reduz o
 * tempo (e, na preta, a idade), nunca a ordem das faixas: no pulo o selo da IBJJF fica.
 */
export function sealPreview(
  option: Pick<DestinationOption, "levelId"> &
    Partial<Pick<DestinationOption, "track" | "belt" | "skip">>,
  degree: number,
  steps: readonly StepInfo[],
  { age, declared = false }: { age?: number; declared?: boolean } = {},
): SealPreview {
  const step = steps.find((s) => s.levelId === option.levelId && s.degree === degree);
  if (!step) {
    if (!option.skip) return { kind: "unplanned" };
    const young =
      age !== undefined &&
      option.track !== undefined &&
      option.belt !== undefined &&
      outsideOfficialAge(option.track, option.belt, age);
    return {
      kind: "outside",
      skip: true,
      official: option.skip.official || young,
      // Chegar à faixa já com grau também não é o próximo passo da academia.
      academy: option.skip.academy || degree > 0,
    };
  }
  const official = step.withinOfficial === false;
  const academy = step.withinAcademy === false;
  if (!official && !academy) return { kind: "within" };
  const skip = Boolean(option.skip?.official);
  if (official && declared && !skip) {
    return academy
      ? { kind: "outside", skip, declared, official: false, academy }
      : { kind: "declared" };
  }
  return { kind: "outside", skip, official, academy };
}

/**
 * O aviso do pulo de faixa, com os selos que vão sair: "Pular faixa no adulto sai com os selos Fora
 * da regra da IBJJF e Fora do critério da academia. Escreva a justificativa."
 */
export function skipNoticeText(track: BeltTrack, seals: Seals): string {
  const names = sealKeys(seals).map((key) => SEAL_TEXT[key]);
  const what =
    track === "adults"
      ? "Pular faixa no adulto"
      : seals.official
        ? "Pular faixa no infantil, sem a idade mínima da faixa,"
        : "Pular faixa no infantil";
  return `${what} sai com ${names.length === 1 ? "o selo" : "os selos"} ${names.join(" e ")}. Escreva a justificativa.`;
}

/**
 * O aviso com exceção oficial marcada: a situação da tela é calculada sem ela, e quem confere se a
 * redução basta é o banco, no envio. `academy`: o passo já sai com o selo da academia.
 */
export function declaredNoticeText(academy: boolean): string {
  const start =
    "Os critérios acima não contam a exceção marcada: ela é conferida ao enviar. Se cobrir o que falta,";
  const seal = SEAL_TEXT.official;
  return academy
    ? `${start} o selo ${seal} não sai.`
    : `${start} o passo sai sem o selo ${seal}. Se não cobrir, a justificativa passa a ser obrigatória.`;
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

/**
 * O passo que falta para quem ainda não tem a ficha de professor que a aprovação pede (vai depois de
 * approver_profile_required). O dono resolve sozinho; o professor não edita a própria ficha.
 */
export function approverProfileHelp(role: AcademyRole): string {
  return role === "owner"
    ? "Em Professores, abra a sua ficha (ou cadastre uma), preencha a faixa e escolha o seu nome em Acesso ao painel."
    : "Peça ao dono para revisar a sua ficha em Professores.";
}

/**
 * O que fazer antes de gravar se o nome de quem assina estiver errado: o registro guarda a cópia do
 * dia (S4-SEC-01), e corrigir a ficha depois muda só o nome no certificado, não o histórico.
 */
export function signerHelp(role: AcademyRole): string {
  return role === "owner"
    ? "Se estiver errado, corrija antes a sua ficha em Professores."
    : "Se estiver errado, peça antes ao dono para corrigir a sua ficha em Professores.";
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
