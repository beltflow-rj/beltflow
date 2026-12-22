"use client";

import { CircleAlert, Columns3, ListChecks, Plus, RefreshCw, Users } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";

import { SectionCard } from "@/components/app/section-card";
import { newPlanPath } from "@/components/finance/plans/plan-view";
import { useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { ImportNote, PendingButton } from "@/components/import/import-parts";
import { Button } from "@/components/ui/button";
import type { ImportPreviewState } from "@/features/students/import-actions";
import { newClassPath } from "@/lib/classes/paths";
import { competenceOf, formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { initialActionState } from "@/lib/forms";
import {
  type ClassOption,
  IMPORT_BILLING,
  IMPORT_MAX_CLASSES,
  type ImportBilling,
  type ImportLinks,
  type LinkAnswer,
  plansStart,
  priceNotice,
  type SheetName,
} from "@/lib/import/links";
import { listText } from "@/lib/import/students";

// Sprint 10d — a etapa "Turmas e planos" da importação (plano, seção 5.2; contrato 10d, seção 5). Um
// item por nome diferente da planilha, com quantos alunos tem: a pessoa responde uma vez por nome, e
// não uma vez por aluno. "Deixar sem" é uma resposta como as outras; nenhum nome fica em branco.

/** O valor de "Deixar sem turma" e "Deixar sem plano" (o vazio é "ainda não respondi"). */
const LEAVE_OUT = "none";

const BILLING_LABELS: Record<ImportBilling, string> = {
  next_month: "A partir do mês que vem",
  this_month: "Já neste mês",
};

const studentsText = (count: number) =>
  count === 1 ? "1 aluno" : `${count.toLocaleString("pt-BR")} alunos`;

/** "Adulto noite (45 alunos)" */
const nameLabel = ({ name, students }: SheetName) =>
  `${name.length > 80 ? `${name.slice(0, 80)}…` : name} (${studentsText(students)})`;

/** O que os seletores de um nome mostram: as escolhas, "Deixar sem" ou o vazio. */
function choicesOf(answers: readonly LinkAnswer[], name: string): string[] {
  const ids = answers.find((answer) => answer.name === name)?.ids;
  if (!ids) return [""];
  return ids.length > 0 ? ids : [LEAVE_OUT];
}

/** A resposta que os seletores de um nome dão; nenhuma quando ele ainda está em branco. */
function answersOf(names: readonly SheetName[], choices: readonly string[][]): LinkAnswer[] {
  return names.flatMap(({ name }, index) => {
    const values = choices[index] ?? [];
    const ids = values.filter((value) => value !== "" && value !== LEAVE_OUT);
    return ids.length > 0 || values[0] === LEAVE_OUT ? [{ name, ids }] : [];
  });
}

export function LinksStep({
  links,
  slug,
  error,
  pending,
  onSubmit,
  onRemap,
}: {
  links: ImportLinks;
  slug: string;
  /** O erro do último envio desta etapa, ou null. */
  error: ImportPreviewState | null;
  pending: boolean;
  /** `done`: a pessoa terminou; sem ele, só as listas são lidas de novo. */
  onSubmit: (links: ImportLinks, done: boolean) => void;
  /** Volta à ligação das colunas, com o que já foi escolhido. */
  onRemap: (links: ImportLinks) => void;
}) {
  const { classes, plans } = links;
  const { message } = useFormError(error ?? initialActionState);
  const formRef = useRef<HTMLFormElement>(null);
  const [classChoices, setClassChoices] = useState(() =>
    (classes?.names ?? []).map(({ name }) => choicesOf(classes?.answers ?? [], name)),
  );
  const [planChoices, setPlanChoices] = useState(() =>
    (plans?.names ?? []).map(({ name }) => choicesOf(plans?.answers ?? [], name)),
  );
  const [billing, setBilling] = useState<ImportBilling>(plans?.billing ?? "next_month");
  // Só depois de tentar seguir: antes disso, um nome em branco não é erro.
  const [showMissing, setShowMissing] = useState(false);

  const answered: ImportLinks = {
    ...links,
    classes: classes && { ...classes, answers: answersOf(classes.names, classChoices) },
    plans: plans && { ...plans, answers: answersOf(plans.names, planChoices), billing },
  };
  const complete = [answered.classes, answered.plans].every(
    (part) => !part || part.options.length === 0 || part.answers.length === part.names.length,
  );
  const somePlan = answered.plans?.answers.some(({ ids }) => ids.length > 0) ?? false;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (complete) return onSubmit(answered, true);
    setShowMissing(true);
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );
  };
  const missing = (choices: readonly string[], text: string) =>
    showMissing && choices.every((value) => value === "") ? [text] : undefined;

  return (
    <SectionCard
      icon={<Users />}
      title="3. Turmas e planos"
      description={
        classes || plans
          ? "Diga o que cada nome da planilha é no BeltFlow. Só vem preenchido o que é igual; o resto é com você."
          : undefined
      }
    >
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-7" data-import-links>
        {message}

        {classes ? (
          <LinksPart
            title="Turmas"
            what="turma"
            part={classes}
            emptyText="Nenhuma turma cadastrada ainda."
            newHref={newClassPath(slug)}
            newLabel="Nova turma"
            data-import-links-classes
          >
            {classes.names.map((entry, index) => (
              <ClassChoice
                key={entry.name}
                index={index}
                entry={entry}
                options={classes.options}
                choices={classChoices[index] ?? [""]}
                errors={missing(classChoices[index] ?? [], "Escolha a turma ou deixe sem.")}
                onChange={(choices) =>
                  setClassChoices((all) => all.map((old, i) => (i === index ? choices : old)))
                }
              />
            ))}
          </LinksPart>
        ) : null}

        {plans ? (
          <LinksPart
            title="Planos"
            what="plano"
            part={plans}
            emptyText="A academia ainda não tem planos ativos."
            newHref={newPlanPath(slug)}
            newLabel="Novo plano"
            data-import-links-plans
          >
            {plans.names.map((entry, index) => {
              const choice = planChoices[index]?.[0] ?? "";
              const notice = priceNotice(
                entry.name,
                plans.options.find((plan) => plan.id === choice),
              );
              return (
                <div key={entry.name} className="grid min-w-0 content-start gap-2">
                  <SelectField
                    name={`plan-${index}`}
                    label={nameLabel(entry)}
                    value={choice}
                    onChange={(event) => {
                      const value = event.target.value;
                      setPlanChoices((all) => all.map((old, i) => (i === index ? [value] : old)));
                    }}
                    errors={missing([choice], "Escolha o plano ou deixe sem.")}
                    data-import-plan-name={entry.name}
                  >
                    <option value="">Escolha o plano</option>
                    <option value={LEAVE_OUT}>Deixar sem plano</option>
                    {plans.options.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {`${plan.name} (${formatBRL(plan.amountCents)})`}
                      </option>
                    ))}
                  </SelectField>
                  <div aria-live="polite">
                    {notice ? (
                      <p
                        data-import-price-notice
                        className="flex items-start gap-1.5 text-xs font-semibold text-pretty"
                      >
                        <CircleAlert className="text-warning mt-px size-3.5 shrink-0" aria-hidden />
                        {notice}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </LinksPart>
        ) : null}

        {plans && somePlan ? (
          <BillingChoice today={plans.today} value={billing} onChange={setBilling} />
        ) : null}

        {links.plansForOwner ? (
          <ImportNote data-import-plans-owner>
            Só o dono liga alunos a planos. Importe sem os planos: depois, o dono envia esta mesma
            planilha e o BeltFlow completa o que falta.
          </ImportNote>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <PendingButton pending={pending} pendingLabel="Conferindo…" className="w-full sm:w-fit">
            <ListChecks aria-hidden />
            Conferir a planilha
          </PendingButton>
          {classes || plans ? (
            <Button
              type="button"
              variant="outline"
              className="bg-card h-11 rounded-full px-5"
              disabled={pending}
              onClick={() => onSubmit(answered, false)}
            >
              <RefreshCw aria-hidden />
              Atualizar as listas
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-full px-4"
            disabled={pending}
            onClick={() => onRemap(answered)}
          >
            <Columns3 aria-hidden />
            Ligar as colunas
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

/** A parte das turmas ou a dos planos: os nomes da planilha, e o caminho para cadastrar o que falta. */
function LinksPart({
  title,
  what,
  part,
  emptyText,
  newHref,
  newLabel,
  children,
  ...props
}: {
  title: string;
  what: "turma" | "plano";
  part: { names: SheetName[]; blank: number; options: ClassOption[] };
  emptyText: string;
  newHref: string;
  newLabel: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const empty = part.options.length === 0;
  const listed = part.names.slice(0, 10).map(nameLabel);
  if (part.names.length > listed.length) listed.push(`mais ${part.names.length - listed.length}`);
  return (
    <section aria-labelledby={titleId} className="grid gap-4" {...props}>
      <h3 id={titleId} className="text-base font-extrabold">
        {title}
      </h3>
      {empty ? (
        <ImportNote tone="warning" data-import-links-empty>
          {emptyText} Cadastre e toque em Atualizar as listas, ou siga sem {what}: a mesma planilha
          completa depois. Na planilha: {listText(listed)}.
        </ImportNote>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      )}
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {empty ? null : <span>Não está na lista? Cadastre e toque em Atualizar as listas.</span>}
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
          <Link href={newHref} target="_blank" rel="noopener noreferrer">
            <Plus aria-hidden />
            {newLabel}
            <span className="sr-only"> (abre em outra aba)</span>
          </Link>
        </Button>
      </div>
      {part.blank > 0 ? (
        <p className="text-muted-foreground text-sm">
          {part.blank === 1
            ? `1 aluno vem sem ${what} na planilha e fica sem ${what}.`
            : `${studentsText(part.blank)} vêm sem ${what} na planilha e ficam sem ${what}.`}
        </p>
      ) : null}
    </section>
  );
}

/** As turmas de um nome da planilha: uma, ou até 5. */
function ClassChoice({
  index,
  entry,
  options,
  choices,
  errors,
  onChange,
}: {
  index: number;
  entry: SheetName;
  options: ClassOption[];
  choices: string[];
  errors: string[] | undefined;
  onChange: (choices: string[]) => void;
}) {
  const set = (at: number, value: string) =>
    onChange(value === LEAVE_OUT ? [LEAVE_OUT] : choices.map((old, i) => (i === at ? value : old)));
  const canAdd =
    choices.length < Math.min(IMPORT_MAX_CLASSES, options.length) &&
    choices.every((value) => value !== "" && value !== LEAVE_OUT);
  return (
    <div className="grid min-w-0 content-start gap-2">
      {choices.map((choice, at) => (
        <SelectField
          key={at}
          name={`class-${index}-${at}`}
          label={at === 0 ? nameLabel(entry) : `Outra turma de ${entry.name.slice(0, 80)}`}
          value={choice}
          onChange={(event) => set(at, event.target.value)}
          errors={at === 0 ? errors : undefined}
          data-import-class-name={entry.name}
        >
          <option value="">{at === 0 ? "Escolha a turma" : "Nenhuma outra"}</option>
          {at === 0 ? <option value={LEAVE_OUT}>Deixar sem turma</option> : null}
          {options
            .filter(({ id }) => id === choice || !choices.includes(id))
            .map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </SelectField>
      ))}
      {canAdd ? (
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-fit rounded-full px-4"
          onClick={() => onChange([...choices, ""])}
        >
          <Plus aria-hidden />
          Adicionar outra turma
          <span className="sr-only"> de {entry.name.slice(0, 80)}</span>
        </Button>
      ) : null}
    </div>
  );
}

/** De quando se cobra (D-10d-3): o mês que vem é o padrão. */
function BillingChoice({
  today,
  value,
  onChange,
}: {
  today: string;
  value: ImportBilling;
  onChange: (value: ImportBilling) => void;
}) {
  const month = (billing: ImportBilling) =>
    formatCompetence(competenceOf(plansStart(billing, today)));
  const hints: Record<ImportBilling, string> = {
    next_month: `A primeira mensalidade é a de ${month("next_month")}. Escolha esta se os alunos já pagaram este mês.`,
    this_month: `A primeira mensalidade é a de ${month("this_month")}. Quem já pagou aparece em aberto até você registrar o pagamento.`,
  };
  return (
    <fieldset className="grid gap-2" data-import-billing>
      <legend className="mb-1.5 text-sm leading-none font-medium">
        A partir de quando o BeltFlow cobra estes alunos?
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {IMPORT_BILLING.map((billing) => (
          <label
            key={billing}
            className="has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors"
          >
            <input
              type="radio"
              name="billing"
              value={billing}
              checked={value === billing}
              onChange={() => onChange(billing)}
              className="accent-primary mt-0.5 size-4 shrink-0"
            />
            <span className="grid gap-0.5">
              <span className="font-medium">{BILLING_LABELS[billing]}</span>
              <span className="text-muted-foreground text-xs text-pretty">{hints[billing]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
