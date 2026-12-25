import { addMonths, competenceOf } from "@/lib/finance/domain";
import { formatBRL, parseBRLToCents } from "@/lib/finance/money";
import {
  IMPORT_FIELD_LABELS,
  type ImportLinkNames,
  type ImportRow,
  type ImportRowNames,
  NO_LINK_NAMES,
  normalizeLabel,
} from "@/lib/import/students";

// Sprint 10d — a etapa "Turmas e planos" da importação (plano, seção 5.2; contrato 10d, seção 5), sem
// dependência de servidor. Na planilha, a turma e o plano são nomes escritos de qualquer jeito: a
// pessoa diz uma vez, por nome, a qual turma e a qual plano do BeltFlow ele corresponde. O app só
// preenche sozinho o nome igual (ou, no plano, o valor igual ao de um único plano), nunca o parecido:
// um palpite errado coloca o aluno na turma ou na cobrança errada.

/** Mais nomes diferentes que isto numa coluna: quase sempre é a coluna errada. */
export const IMPORT_MAX_NAMES = 60;
/** Em quantas turmas um nome pode colocar o aluno (o limite de public.import_students). */
export const IMPORT_MAX_CLASSES = 5;

/** Um nome diferente da coluna e quantos alunos têm ele. */
export type SheetName = { name: string; students: number };
export type SheetNames = {
  names: SheetName[];
  /** Quantos alunos vêm com a célula vazia. */
  blank: number;
};

export type ClassOption = { id: string; name: string };
export type PlanOption = ClassOption & { amountCents: number };

/** A resposta de um nome: as turmas (até 5) ou o plano (um). Vazia é "Deixar sem". */
export type LinkAnswer = { name: string; ids: string[] };

/** Quando a cobrança começa para os alunos da planilha (D-10d-3). O mês que vem é o padrão. */
export const IMPORT_BILLING = ["next_month", "this_month"] as const;
export type ImportBilling = (typeof IMPORT_BILLING)[number];

/** O que a etapa mostra e as respostas dela. */
export type ImportLinks = {
  /** Null: a planilha não traz turma. */
  classes: (SheetNames & { options: ClassOption[]; answers: LinkAnswer[] }) | null;
  /** Null: a planilha não traz plano, ou quem importa não liga planos (`plansForOwner`). */
  plans:
    | (SheetNames & {
        options: PlanOption[];
        answers: LinkAnswer[];
        billing: ImportBilling;
        /** Hoje na academia (AAAA-MM-DD): os meses das duas respostas da cobrança saem dele. */
        today: string;
        defaultDueDay: number;
      })
    | null;
  /** A planilha traz plano, mas só o dono liga: a lista de planos nem foi lida. */
  plansForOwner: boolean;
};

/** Igual é sem acento, maiúscula nem espaço extra. O resto conta: "Kids 1" não é "Kids-1". */
const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Os nomes diferentes de uma coluna, do que tem mais alunos para o que tem menos. */
export function sheetNames(values: readonly string[]): SheetNames {
  const byKey = new Map<string, SheetName>();
  let blank = 0;
  for (const value of values) {
    const key = nameKey(value);
    const seen = byKey.get(key);
    if (key === "") blank += 1;
    else if (seen) seen.students += 1;
    else byKey.set(key, { name: value.trim(), students: 1 });
  }
  const names = [...byKey.values()].sort(
    (a, b) => b.students - a.students || a.name.localeCompare(b.name, "pt-BR"),
  );
  return { names, blank };
}

/** A volta à ligação quando a coluna tem nomes demais para ser de turma ou de plano. */
export function tooManyNamesMessage(
  field: "class_name" | "plan_name",
  header: string,
  count: number,
): string {
  const column = header.trim() ? `A coluna "${header.trim().slice(0, 60)}"` : "A coluna";
  return `${column} tem ${count.toLocaleString("pt-BR")} nomes diferentes: provavelmente não é a de ${IMPORT_FIELD_LABELS[field].toLowerCase()}. Ligue outra coluna ou escolha "Não usar".`;
}

const onlyMatch = <T extends ClassOption>(
  options: readonly T[],
  matches: (option: T) => boolean,
): string | null => {
  const found = options.filter(matches);
  return found.length === 1 ? found[0]!.id : null;
};

/** A turma de nome igual, se for uma só. */
export function suggestClass(name: string, classes: readonly ClassOption[]): string | null {
  return onlyMatch(classes, (c) => nameKey(c.name) === nameKey(name));
}

/** O valor escrito na coluna do plano, em centavos; null quando é um nome. */
function sheetCents(name: string): number | null {
  const value = name.trim().toUpperCase();
  // "150.00", das planilhas em inglês. "1.500" continua sendo mil e quinhentos.
  return parseBRLToCents(/^(R\$)?\s*\d+\.\d{2}$/.test(value) ? value.replace(".", ",") : value);
}

/** O plano de nome igual, se for um só; sem ele, o único plano com o valor da planilha. */
export function suggestPlan(name: string, plans: readonly PlanOption[]): string | null {
  const cents = sheetCents(name);
  return (
    onlyMatch(plans, (p) => nameKey(p.name) === nameKey(name)) ??
    (cents === null ? null : onlyMatch(plans, (p) => p.amountCents === cents))
  );
}

/** A pessoa não paga: "BOLSA", "Isento", "Gratuito", "Cortesia", "Permuta", "Não paga", "Sem mensalidade". */
const FREE =
  /\b(bolsas?|bolsistas?|isent[oa]s?|isencao|gratuit[oa]s?|gratuidade|gratis|cortesias?|permutas?|(nao|n) (paga|pagante|cobrar)|sem (mensalidade|cobranca|custo))\b/;
/** Paga uma parte: "Meia bolsa", "Bolsa parcial" e, com um número junto, "Bolsa 50%" ou "Bolsa R$ 90". */
const PARTIAL = /\b(mei[ao]|metade|parcial)\b|\d/;
const FULL_DISCOUNT = /\b100\s*%/g;
/** Aqui "100%" é quanto a pessoa paga: "Paga 100%", "Integral (100% do valor)". Com "desconto" junto, é o desconto. */
const PAYS_IN_FULL = /^(?!.*\bdesconto).*\b(paga|pagante|integral)\b/;
/** O texto para as regras acima. Quem está "sem bolsa" ou "não tem bolsa" paga inteiro. */
const planLabel = (name: string) =>
  normalizeLabel(name).replace(/\b(sem|nao tem|n tem) bolsas?\b/g, "integral");

/**
 * O que a coluna do plano diz e o plano escolhido não traz: outro valor (`price`), que a pessoa paga só uma parte
 * (`partial`) ou que ela não paga (`free`). Um nome diferente, sozinho, não diz nada disso.
 */
export type SheetDiscount = "price" | "partial" | "free";

export function sheetDiscount(name: string, plan: PlanOption | undefined): SheetDiscount | null {
  const cents = sheetCents(name);
  if (!plan || cents === plan.amountCents) return null;
  if (cents !== null) return cents === 0 ? "free" : "price";
  // O plano pode ser o da bolsa, com o preço dela.
  if (nameKey(name) === nameKey(plan.name) || FREE.test(planLabel(plan.name))) return null;
  const rest = name.replace(FULL_DISCOUNT, " ");
  const label = planLabel(rest);
  const fullDiscount = rest !== name && !PAYS_IN_FULL.test(label);
  if (fullDiscount || FREE.test(label)) return PARTIAL.test(label) ? "partial" : "free";
  return /\d\s*%/.test(rest) ? "partial" : null;
}

/** "A planilha diz “BOLSA”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha" (sem o ponto). */
const noDiscountText = (name: string, discount: SheetDiscount, done: boolean) =>
  `A planilha diz “${name.trim().slice(0, 60)}”, e o plano ${done ? "ligou" : "liga"} sem desconto. Antes de gerar, dê o desconto${discount === "free" ? " Bolsa" : ""} na ficha`;

/** O aviso embaixo de um nome da planilha, na etapa dos planos, com o caminho do desconto. */
export function priceNotice(name: string, plan: PlanOption | undefined): string | null {
  const discount = sheetDiscount(name, plan);
  if (!plan || !discount) return null;
  return discount === "price"
    ? `Na planilha está ${formatBRL(sheetCents(name) ?? 0)} e o plano custa ${formatBRL(plan.amountCents)}. Se há desconto, depois de importar e antes de gerar as mensalidades, anule a ligação na ficha do aluno e ligue de novo com o desconto.`
    : `${noDiscountText(name, discount, false)}: anule a ligação e ligue de novo com ele.`;
}

/** Uma linha que recebe um plano que cobra diferente do que a planilha diz. */
export type DiscountRow = { discount: SheetDiscount; name: string; plan: PlanOption };

/** O mesmo aviso na linha do aluno. `done`: depois de gravar. */
export function discountNote({ discount, name, plan }: DiscountRow, done: boolean): string {
  return discount === "price"
    ? `Na planilha está ${formatBRL(sheetCents(name) ?? 0)}, e o plano custa ${formatBRL(plan.amountCents)}. Se há desconto, dê na ficha antes de gerar as mensalidades.`
    : `${noDiscountText(name, discount, done)}.`;
}

/**
 * Por rowNumber, as linhas que recebem um plano que cobra diferente do que a planilha diz: a primeira
 * mensalidade sai cheia se o desconto não entrar antes de gerar. `names[i]`: os nomes de rows[i].
 */
export function discountRows(
  plans: ImportLinks["plans"],
  names: readonly ImportRowNames[],
  results: readonly { rowNumber: number; planLinked: boolean }[],
): Map<number, DiscountRow> {
  const found = new Map<number, DiscountRow>();
  if (!plans) return found;
  const planOf = new Map(
    plans.answers.map(({ name, ids }) => [
      nameKey(name),
      plans.options.find((plan) => plan.id === ids[0]),
    ]),
  );
  for (const { rowNumber, planLinked } of results) {
    const name = names[rowNumber - 1]?.planName ?? "";
    const plan = planOf.get(nameKey(name));
    const discount = planLinked ? sheetDiscount(name, plan) : null;
    if (plan && discount) found.set(rowNumber, { discount, name, plan });
  }
  return found;
}

/**
 * A resposta de cada nome: a que a pessoa já deu, sem o que deixou de existir, ou a sugestão. O nome
 * que não aparece na lista ainda espera resposta.
 */
export function linkAnswers<T extends ClassOption>(
  names: readonly SheetName[],
  given: readonly LinkAnswer[],
  options: readonly T[],
  suggest: (name: string, options: readonly T[]) => string | null,
): LinkAnswer[] {
  const known = new Set(options.map((option) => option.id));
  const byKey = new Map(given.map((answer) => [nameKey(answer.name), answer.ids]));
  return names.flatMap(({ name }) => {
    const before = byKey.get(nameKey(name));
    const ids = before?.filter((id) => known.has(id));
    if (before && ids && (ids.length > 0 || before.length === 0)) return [{ name, ids }];
    const suggested = suggest(name, options);
    return suggested ? [{ name, ids: [suggested] }] : [];
  });
}

/** Alguma turma ou plano escolhido não está mais na lista (arquivado nesse meio tempo)? */
export function hasUnknownLinks(
  given: readonly LinkAnswer[],
  options: readonly ClassOption[],
): boolean {
  const known = new Set(options.map((option) => option.id));
  return given.some((answer) => answer.ids.some((id) => !known.has(id)));
}

/**
 * As linhas com as turmas e o plano escolhidos para o nome de cada uma. O vencimento só vale com
 * plano: sem ele, não vai ao banco.
 */
export function applyLinks(
  rows: readonly ImportRow[],
  names: readonly ImportRowNames[],
  classes: readonly LinkAnswer[],
  plans: readonly LinkAnswer[],
): ImportRow[] {
  const classIds = new Map(classes.map((answer) => [nameKey(answer.name), answer.ids]));
  const planIds = new Map(plans.map((answer) => [nameKey(answer.name), answer.ids[0]]));
  return rows.map(({ due_day, ...row }, index) => {
    const ids = classIds.get(nameKey(names[index]?.className ?? "")) ?? [];
    const planId = planIds.get(nameKey(names[index]?.planName ?? ""));
    return {
      ...row,
      ...(ids.length > 0 ? { class_ids: ids } : {}),
      ...(planId ? { plan_id: planId } : {}),
      ...(planId && due_day !== undefined ? { due_day } : {}),
    };
  });
}

/** O primeiro dia da cobrança: hoje, ou o dia 1º do mês que vem (p_plans_from). */
export function plansStart(billing: ImportBilling, today: string): string {
  return billing === "this_month" ? today : addMonths(competenceOf(today), 1);
}

/** Os nomes das turmas e dos planos por id, para a prévia, o resultado e o CSV. */
export function linkNames(links: ImportLinks | null): ImportLinkNames {
  if (!links) return NO_LINK_NAMES;
  const byId = (options: readonly ClassOption[] = []) =>
    Object.fromEntries(options.map((option) => [option.id, option.name]));
  return {
    classes: byId(links.classes?.options),
    plans: byId(links.plans?.options),
    defaultDueDay: links.plans?.defaultDueDay ?? null,
  };
}
