import type { EligibilityRow, GraduationList, StudentCard } from "@/lib/graduation/domain";
import type { BeltTrack } from "@/lib/graduation/official-rules";
import { graduationPath, graduationRulesPath } from "@/lib/graduation/paths";
import { ageOn, BELTS, formatRegistration, normalizeSearch } from "@/lib/students/domain";

// Tela Graduação e card do início (Sprint 04): filtros, rótulos e frases. Só organiza o que o
// banco já calculou (graduation_eligibility); nada aqui decide elegibilidade.

/** Valores do ?trilha= (em português na URL) e a trilha do banco de cada um. */
export const TRACK_PARAM: Record<string, BeltTrack> = { infantil: "kids", adulto: "adults" };

/** Filtros de trilha da tela, na ordem: Todas, Infantil, Adulto. */
export const TRACK_FILTERS: { label: string; param?: string }[] = [
  { label: "Todas" },
  { label: "Infantil", param: "infantil" },
  { label: "Adulto", param: "adulto" },
];

/** Valor do ?trilha= de cada trilha (o inverso de TRACK_PARAM). */
export const TRACK_TO_PARAM: Record<BeltTrack, string> = { kids: "infantil", adults: "adulto" };

/** Critérios de graduação já na aba da trilha (?trilha=infantil|adulto); sem trilha, a padrão. */
export function rulesPathForTrack(slug: string, track: BeltTrack | null): string {
  const base = graduationRulesPath(slug);
  return track ? `${base}?trilha=${TRACK_TO_PARAM[track]}` : base;
}

/** ?trilha= da URL: "infantil" ou "adulto"; qualquer outra coisa é "Todas" (null). */
export function parseTrackParam(value: string | undefined): BeltTrack | null {
  return value && Object.hasOwn(TRACK_PARAM, value) ? (TRACK_PARAM[value] ?? null) : null;
}

/** Tamanho máximo da busca por nome (?q=). */
export const GRADUATION_SEARCH_MAX = 80;

/**
 * Trilha do cartão para o filtro. Com faixa confirmada, a do banco. "Faixa a confirmar" não tem
 * trilha ainda: vale a da faixa declarada (cinza a verde é infantil; azul em diante, adulto) e,
 * na branca ou sem faixa declarada, a idade no ano (até 15, infantil). Só serve para filtrar.
 */
export function cardTrack(card: Pick<StudentCard, "steps">): BeltTrack | null {
  const first = card.steps[0];
  if (!first) return null;
  const confirmed = card.steps.find((s) => s.track)?.track;
  if (confirmed) return confirmed;
  const declared = first.declaredBelt ? BELTS.find((b) => b.value === first.declaredBelt) : null;
  if (declared && declared.value !== "white") return declared.kids ? "kids" : "adults";
  return first.yearAge <= 15 ? "kids" : "adults";
}

/** Cartões que entram nas listas, filtrados pela trilha e pelo nome (sem acento, minúsculo). */
export function filterCards(
  cards: readonly StudentCard[],
  { track, q }: { track: BeltTrack | null; q: string },
): StudentCard[] {
  const term = normalizeSearch(q);
  return cards.filter(
    (card) =>
      card.list !== null &&
      (!track || cardTrack(card) === track) &&
      (!term || normalizeSearch(card.fullName).includes(term)),
  );
}

/** Cartões de uma lista, na ordem em que chegaram do banco. */
export function cardsInList(cards: readonly StudentCard[], list: GraduationList): StudentCard[] {
  return cards.filter((card) => card.list === list);
}

/** Ordem dos passos no cartão: passagem para o adulto, pronto, próximo e sem critério definido. */
function stepRank(row: Pick<EligibilityRow, "situation" | "stepKind">): number {
  if (row.stepKind === "adult_transition") return 0;
  if (row.situation === "ready") return 1;
  if (row.situation === "near") return 2;
  if (row.situation === "no_criterion") return 3;
  return 4;
}

/**
 * Passos que o cartão da lista mostra: sem "ainda não" (esses ficam na ficha), na ordem da
 * situação. `hidden` diz se algum passo ficou de fora, para o cartão apontar a ficha do aluno.
 */
export function cardSteps(card: Pick<StudentCard, "steps">): {
  steps: EligibilityRow[];
  hidden: boolean;
} {
  const all = card.steps.filter((s) => s.stepKind !== null && s.situation !== "to_confirm");
  const shown = all
    .filter((s) => s.situation !== "not_yet")
    .map((s, i) => ({ s, i }))
    .sort((a, b) => stepRank(a.s) - stepRank(b.s) || a.i - b.i)
    .map(({ s }) => s);
  return { steps: shown, hidden: shown.length < all.length };
}

/** "Matrícula 0006, 12 anos" (sem matrícula, só a idade). */
export function studentMetaLine(
  registration: number | null | undefined,
  birthDate: string,
  today: string,
): string {
  const age = ageOn(birthDate, today);
  const ageText = age === 1 ? "1 ano" : `${age} anos`;
  return registration ? `Matrícula ${formatRegistration(registration)}, ${ageText}` : ageText;
}

/** Passo que o aprovador pode avaliar daqui: pronto, próximo, sem critério ou a passagem. */
export function isEvaluable(row: Pick<EligibilityRow, "situation" | "stepKind">): boolean {
  if (row.stepKind === "registration_only") return false;
  return (
    row.stepKind === "adult_transition" ||
    row.situation === "ready" ||
    row.situation === "near" ||
    row.situation === "no_criterion"
  );
}

/** Ação do aprovador no cartão: confirmar a faixa, avaliar um passo, ou nenhuma. */
export function approverAction(card: Pick<StudentCard, "steps">): "confirm" | "evaluate" | null {
  if (card.steps.some((s) => s.situation === "to_confirm")) return "confirm";
  return card.steps.some(isEvaluable) ? "evaluate" : null;
}

const EMPTY_LIST_TEXT: Record<GraduationList, string> = {
  adult_transition: "Nenhum aluno na passagem para o adulto agora.",
  ready: "Nenhum aluno pronto para avaliação agora.",
  near: "Nenhum aluno perto do próximo passo agora.",
  no_criterion: "Nenhum aluno sem critério definido.",
  to_confirm: "Nenhuma faixa para confirmar.",
  no_step: "Nenhum aluno sem passo à frente.",
};

/**
 * Com filtro ou busca, as listas vazias somem; se todas ficarem vazias, esta frase. A busca só olha
 * as listas desta tela: um aluno ativo que ainda não está perto do próximo passo não aparece nela.
 */
export const FILTERED_EMPTY_TEXT =
  "Nenhum aluno nestas listas. Quem ainda não está perto do próximo passo aparece só na ficha.";

/** Lista vazia: frase curta; com filtro ou busca, diz que é por causa deles. */
export function emptyListText(list: GraduationList, filtered: boolean): string {
  return filtered ? "Nenhum aluno desta lista com esses filtros." : EMPTY_LIST_TEXT[list];
}

/** "1 aluno" / "12 alunos". */
export function studentsCount(n: number): string {
  return n === 1 ? "1 aluno" : `${n} alunos`;
}

/** Uma linha do card "Graduação" do início; `href` = a linha é um link. */
export type HomeGraduationLine = { key: GraduationList; text: string; href?: string };

/**
 * Frases do card do início: prontos (sempre), passagem para o adulto (só acima de zero), sem
 * critério definido (link para os critérios do adulto, onde o padrão vem vazio) e faixa a
 * confirmar (link para essa lista na tela Graduação).
 */
export function homeGraduationLines(
  counts: Record<GraduationList, number>,
  slug: string,
): HomeGraduationLine[] {
  const ready = counts.ready;
  const lines: HomeGraduationLine[] = [
    {
      key: "ready",
      text:
        ready === 0
          ? "Nenhum aluno pronto para avaliação agora."
          : ready === 1
            ? "1 aluno pronto para avaliação."
            : `${ready} alunos prontos para avaliação.`,
    },
  ];
  if (counts.adult_transition > 0) {
    lines.push({
      key: "adult_transition",
      text: `${counts.adult_transition} na passagem para o adulto.`,
    });
  }
  lines.push({
    key: "no_criterion",
    text: `${counts.no_criterion} sem critério definido.`,
    href: rulesPathForTrack(slug, "adults"),
  });
  lines.push({
    key: "to_confirm",
    text: `${counts.to_confirm} com faixa a confirmar.`,
    href: `${graduationPath(slug)}#a-confirmar`,
  });
  return lines;
}
