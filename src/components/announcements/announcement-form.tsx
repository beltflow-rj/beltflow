"use client";

import Link from "next/link";
import { type ReactNode, useActionState, useCallback, useId, useRef, useState } from "react";

import { Field, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { AnnouncementItem } from "@/components/portal/announcement-list";
import { Button } from "@/components/ui/button";
import { type AnnouncementValues, announcementValues } from "@/features/announcements/form-values";
import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_MAX_DAYS,
  ANNOUNCEMENT_TITLE_MAX,
  characterCount,
  normalizeAnnouncementBody,
  normalizeAnnouncementTitle,
} from "@/lib/announcements/domain";
import { type ActionState, formKey, initialActionState, settleFormAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

const optionClass =
  "has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors has-[:disabled]:cursor-default has-[:disabled]:opacity-60 has-[[aria-invalid=true]]:border-destructive";

const NUMBER = new Intl.NumberFormat("pt-BR");

/** "120 de 1.000 caracteres". Passou do limite, diz quanto tirar: o texto colado nunca é cortado sozinho. */
function CharacterCounter({ text, max }: { text: string; max: number }) {
  const count = characterCount(text);
  return (
    <span className={cn("tabular-nums", count > max && "text-destructive font-semibold")}>
      {NUMBER.format(count)} de {NUMBER.format(max)} caracteres
      {count > max ? `: tire ${NUMBER.format(count - max)}.` : null}
    </span>
  );
}

function OptionGroup({
  legend,
  errorId,
  errors,
  children,
}: {
  legend: string;
  errorId: string;
  errors?: string[];
  children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1.5 text-sm leading-none font-medium">{legend}</legend>
      {/* Antes das opções: com muitas turmas no celular, depois delas o erro ficava fora da tela. */}
      {errors?.length ? (
        <p id={errorId} className="text-destructive text-xs">
          {errors.join(" ")}
        </p>
      ) : null}
      {children}
    </fieldset>
  );
}

/**
 * Escrever e editar um recado do Mural, com a prévia ao lado: o mesmo desenho do portal. `defaults` são os valores em
 * texto, como o formulário os manda. `seenAt` é a versão do recado que a pessoa abriu.
 */
export function AnnouncementForm({
  action,
  defaults,
  seenAt = "",
  classes,
  expiry,
  published,
  submitLabel,
  pendingLabel,
  cancelHref,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  defaults: AnnouncementValues;
  seenAt?: string;
  /** As turmas da academia e, na edição, as arquivadas que já estavam no recado. */
  classes: { id: string; name: string; archived?: boolean }[];
  expiry: { min: string; max: string };
  /** As datas que a prévia mostra. */
  published: { publishedAt: string; editedAt: string | null };
  submitLabel: string;
  pendingLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    (prev, formData) =>
      settleFormAction(() => action(prev, formData), announcementValues(formData)),
    initialActionState,
  );
  // A versão de quando o formulário abriu: a página pode se refazer embaixo dele e trazer o recado já mudado por
  // outra pessoa, mas os campos continuam os da abertura.
  const [seen] = useState(seenAt);
  const [draft, setDraft] = useState(defaults);
  // Também quando o formulário monta (e remonta, depois de um erro): o que a pessoa marcou antes de a página
  // carregar inteira, ou digitou durante o envio, não dispara onChange.
  const form = useRef<HTMLFormElement | null>(null);
  const mounted = useCallback((node: HTMLFormElement | null) => {
    form.current = node;
    if (node) setDraft(announcementValues(new FormData(node)));
  }, []);
  // O formulário remonta a cada erro, e o foco se perderia: vai para o primeiro campo com erro, ou para a mensagem.
  const { message } = useFormError(
    state,
    () => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null,
  );
  const values = state.status === "error" ? { ...defaults, ...state.values } : defaults;
  const errors = state.fieldErrors ?? {};
  const marked = (ids: string) => ids.split(",");
  const chosen = classes.filter((c) => marked(draft.classIds).includes(c.id));
  const forClasses = draft.audience === "classes";
  const previewId = useId();

  return (
    <form
      key={formKey(state)}
      ref={mounted}
      action={formAction}
      onChange={(event) => setDraft(announcementValues(new FormData(event.currentTarget)))}
      noValidate
      className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:grid-rows-[auto_1fr] xl:gap-x-10"
    >
      <input type="hidden" name="seenAt" value={seen} />
      <div className="grid min-w-0 content-start gap-5">
        {message}
        <Field
          name="title"
          label="Título"
          autoComplete="off"
          required
          defaultValue={values.title}
          errors={errors.title}
          hint={
            <CharacterCounter
              text={normalizeAnnouncementTitle(draft.title)}
              max={ANNOUNCEMENT_TITLE_MAX}
            />
          }
        />
        <TextareaField
          name="body"
          label="Recado"
          rows={5}
          required
          defaultValue={values.body}
          errors={errors.body}
          hint={
            <>
              <span className="text-foreground mb-1 block text-sm">
                Os alunos e os responsáveis leem: não escreva nome, dinheiro nem saúde de ninguém.
              </span>
              <CharacterCounter
                text={normalizeAnnouncementBody(draft.body)}
                max={ANNOUNCEMENT_BODY_MAX}
              />
            </>
          }
        />

        <OptionGroup legend="Para quem" errorId="audience-error" errors={errors.audience}>
          <div className="grid gap-2 sm:grid-cols-2">
            {ANNOUNCEMENT_AUDIENCES.map((audience) => (
              <label key={audience} className={optionClass}>
                <input
                  type="radio"
                  name="audience"
                  value={audience}
                  defaultChecked={values.audience === audience}
                  disabled={audience === "classes" && classes.length === 0}
                  aria-describedby={errors.audience ? "audience-error" : undefined}
                  className="accent-primary size-4 shrink-0"
                />
                {ANNOUNCEMENT_AUDIENCE_LABELS[audience]}
              </label>
            ))}
          </div>
          {classes.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              A academia ainda não tem turma: o recado vai para todos.
            </p>
          ) : null}
        </OptionGroup>
        {/* Escondida, e não tirada: quem troca de ideia encontra as turmas como deixou. */}
        <div hidden={!forClasses}>
          <OptionGroup legend="Turmas" errorId="classes-error" errors={errors.classIds}>
            <div className="grid gap-2 sm:grid-cols-2">
              {classes.map((c) => (
                <label key={c.id} className={optionClass}>
                  <input
                    type="checkbox"
                    name="classIds"
                    value={c.id}
                    defaultChecked={marked(values.classIds).includes(c.id)}
                    aria-invalid={errors.classIds ? true : undefined}
                    aria-describedby={errors.classIds ? "classes-error" : undefined}
                    // A tela rola até a primeira turma: sobra lugar para o nome do grupo e para o erro.
                    className="accent-primary size-4 shrink-0 aria-invalid:scroll-mt-20"
                  />
                  <span className="min-w-0 wrap-anywhere">
                    {c.name}
                    {c.archived ? " (arquivada: ninguém vê)" : null}
                  </span>
                </label>
              ))}
            </div>
          </OptionGroup>
        </div>

        <Field
          name="expiresOn"
          label="Vale até"
          type="date"
          required
          min={expiry.min}
          max={expiry.max}
          defaultValue={values.expiresOn}
          errors={errors.expiresOn}
          hint={`Some do portal no fim deste dia. No máximo, ${ANNOUNCEMENT_MAX_DAYS} dias à frente.`}
          className="sm:max-w-xs"
        />
      </div>

      <section
        aria-labelledby={previewId}
        className="bg-muted/50 grid content-start gap-3 self-start rounded-2xl p-4 xl:sticky xl:top-6 xl:row-span-2"
      >
        <p id={previewId} className="text-sm font-bold">
          Como o aluno vê
        </p>
        <div className="bg-card ring-foreground/[0.06] rounded-2xl p-5 ring-1">
          <AnnouncementItem
            headingLevel={3}
            announcement={{
              id: "previa",
              title: normalizeAnnouncementTitle(draft.title) || "Título do recado",
              body: normalizeAnnouncementBody(draft.body) || "O recado aparece aqui.",
              classNames: forClasses ? chosen.map((c) => c.name) : null,
              expiresOn: draft.expiresOn,
              ...published,
            }}
          />
        </div>
        {forClasses && chosen.length > 0 && chosen.every((c) => c.archived) ? (
          <p className="text-xs font-semibold">
            Assim ninguém vê: só há turma arquivada escolhida.
          </p>
        ) : null}
        {forClasses && chosen.length > 1 ? (
          <p className="text-muted-foreground text-xs">Cada aluno vê só o nome das turmas dele.</p>
        ) : null}
      </section>

      <div className="flex flex-wrap gap-3 self-start">
        <SubmitButton variant="action" pendingLabel={pendingLabel}>
          {submitLabel}
        </SubmitButton>
        <Button asChild variant="ghost" className="h-12 px-5">
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
