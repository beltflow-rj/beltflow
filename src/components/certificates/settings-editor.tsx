"use client";

import {
  Check,
  CircleAlert,
  TriangleAlert,
  FileText,
  ImageUp,
  LoaderCircle,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState, startTransition } from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { leavingTo } from "@/components/classes/leave-guard";
import { Field, FormMessage, focusReply, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { saveCertificateSettingsAction } from "@/features/certificates/actions";
import {
  ACCENT_CONTRAST_MIN,
  ACCENT_CONTRAST_WARN,
  ACCENT_TOO_LIGHT_WARNING,
  contrastWithWhite,
  unknownBodyFields,
  unknownBodyFieldsMessage,
} from "@/lib/certificates/settings-schema";
import { fillBody } from "@/lib/certificates/text";
import { PREVIEW_STUDENT_NAME } from "@/lib/certificates/preview";
import type { ExtraSignature, TemplateKey } from "@/lib/certificates/types";
import { formatBytesBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { TemplateThumbnail } from "./template-thumbnail";
import {
  ACCENT_PALETTE,
  BODY_FIELDS,
  CERTIFICATE_LIMITS as L,
  certificatePreviewPath,
  chosenColorText,
  LOGO_TYPES,
  normalizeHex,
  TEMPLATE_OPTIONS,
} from "./view";

export type CertificateSettingsDefaults = {
  version: number;
  templateKey: TemplateKey;
  accentColor: string;
  title: string;
  body: string;
  lineageLine: string | null;
  extraSignatures: ExtraSignature[];
  /** O logo salvo, como data URL (lido do Storage no servidor), ou null. */
  logoDataUrl: string | null;
};

/** Dados fictícios da linha "Fica assim:" (a academia é a de verdade; o aluno, não). */
export type BodyPreviewAcademy = {
  name: string;
  city: string | null;
  /** Hoje no fuso da academia (AAAA-MM-DD), calculado no servidor. */
  today: string;
};

type Signature = ExtraSignature & { key: number };

const LEAVE_QUESTION = "Há alterações ainda não salvas. Sair desta tela?";

/** "Fica assim: Certificamos que Aluno Exemplo recebeu a faixa azul em …". */
function bodyPreview(body: string, academy: BodyPreviewAcademy): string {
  try {
    return fillBody(body, {
      student_name: PREVIEW_STUDENT_NAME,
      belt_color: "blue",
      degree: 0,
      graduated_on: academy.today,
      academy_city: academy.city,
      academy_name: academy.name,
    });
  } catch {
    return body;
  }
}

/**
 * Editor do modelo do certificado (só o dono). Cada gravação cria uma versão nova; os
 * certificados já emitidos não mudam (guardam o modelo da emissão). Todos os campos são
 * controlados e o envio não limpa o formulário: depois de um erro, o que a pessoa escolheu, até o
 * logo, continua na tela. Na academia suspensa ou encerrada, o aviso de somente leitura fica no
 * lugar de "Salvar modelo"; a prévia em PDF continua.
 */
export function CertificateSettingsEditor({
  slug,
  defaults,
  previewAcademy,
}: {
  slug: string;
  defaults: CertificateSettingsDefaults;
  previewAcademy: BodyPreviewAcademy;
}) {
  const [state, formAction, pending] = useAttemptAction(
    saveCertificateSettingsAction.bind(null, slug),
    [],
  );
  const readOnly = useAcademyReadOnly();
  const formRef = useRef<HTMLFormElement>(null);
  const { message } = useFormError(state, () => {
    const field = Object.keys(state.fieldErrors ?? {})[0];
    return field
      ? (formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`) ?? null)
      : null;
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "success") focusReply(successRef.current);
  }, [state]);

  const [template, setTemplate] = useState<TemplateKey>(defaults.templateKey);
  const [color, setColor] = useState(defaults.accentColor);
  const [hex, setHex] = useState(defaults.accentColor);
  const [title, setTitle] = useState(defaults.title);
  const [body, setBody] = useState(defaults.body);
  const [lineage, setLineage] = useState(defaults.lineageLine ?? "");
  const nextKey = useRef(defaults.extraSignatures.length);
  const [signatures, setSignatures] = useState<Signature[]>(
    defaults.extraSignatures.map((s, i) => ({ ...s, key: i })),
  );
  // Mudou algo que ainda não foi salvo? `editedAt` guarda o número da última resposta que não conta com a edição: a que
  // está na tela ou, com o envio no ar, a que vai chegar, porque ele saiu sem o que foi escrito depois.
  const uncounted = pending ? state.attempt + 1 : state.attempt;
  const [editedAt, setEditedAt] = useState<number | null>(null);
  const touch = () => setEditedAt(uncounted);
  const dirty = editedAt !== null && !(state.status === "success" && state.attempt > editedAt);
  // O campo do logo recomeça na gravação que levou o arquivo dele. O escolhido com o envio no ar fica para a próxima.
  const [logo, setLogo] = useState({ savedAt: 0, editedAt: -1 });
  if (state.status === "success" && state.attempt > logo.savedAt && state.attempt > logo.editedAt)
    setLogo({ ...logo, savedAt: state.attempt });

  // Sair perde o que não foi salvo: a tela pergunta antes, como a das fotos (photo-batch.tsx).
  const unsaved = dirty && !readOnly;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // Os links do app não passam pelo beforeunload. Captura na janela: roda antes do <Link> do Next.
    const guardLinks = (event: MouseEvent) => {
      if (!leavingTo(event) || window.confirm(LEAVE_QUESTION)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", guardLinks, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", guardLinks, true);
    };
  }, [unsaved]);

  // Conferências no cliente, as mesmas do servidor (settings-schema): campo desconhecido no texto
  // e cor clara demais (abaixo de 3:1 no branco) seguram o envio; entre 3:1 e 4,5:1, só o aviso.
  const unknownFields = unknownBodyFields(body);
  const bodyClientError = unknownFields.length > 0 ? unknownBodyFieldsMessage(unknownFields) : null;
  const chosenHex = normalizeHex(hex);
  const contrast = chosenHex ? contrastWithWhite(chosenHex) : Number.NaN;
  const colorTooLight = chosenHex !== null && contrast < ACCENT_CONTRAST_MIN;
  const colorWeak = chosenHex !== null && !colorTooLight && contrast < ACCENT_CONTRAST_WARN;
  const [hexChecked, setHexChecked] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bodyClientError) {
      bodyRef.current?.focus();
      return;
    }
    if (colorTooLight || (hex.trim() !== "" && chosenHex === null)) {
      setHexChecked(true);
      document.getElementById(hexId)?.focus();
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  function insertField(token: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    if (next.length > L.bodyMax) return;
    setBody(next);
    touch();
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const hexId = useId();
  // O formato só se cobra ao sair do campo (blur), para não acusar erro no meio da digitação.
  const hexFormatError = hexChecked && hex.trim() !== "" && chosenHex === null;
  const hexErrors = hexFormatError
    ? ["Use 6 dígitos depois do #, por exemplo #1B3A6B."]
    : colorTooLight
      ? [ACCENT_TOO_LIGHT_WARNING]
      : errors?.accentColor;
  const colorWarningId = `${hexId}-warning`;

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="grid gap-6"
      aria-label="Modelo do certificado"
    >
      {message}
      <div ref={successRef} tabIndex={-1} className="rounded-2xl empty:hidden">
        {state.status === "success" && !dirty ? <FormMessage state={state} /> : null}
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Modelo</legend>
        <div className="grid grid-cols-3 items-start gap-2 sm:gap-3">
          {TEMPLATE_OPTIONS.map((t) => {
            const checked = template === t.key;
            return (
              <label
                key={t.key}
                className={cn(
                  "has-focus-visible:ring-ring/50 grid min-w-0 cursor-pointer content-start gap-2 rounded-lg border p-2 has-focus-visible:ring-3 sm:p-3",
                  checked ? "border-primary bg-primary/5 ring-primary ring-1" : "hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name="templateKey"
                  value={t.key}
                  checked={checked}
                  onChange={() => {
                    setTemplate(t.key);
                    touch();
                  }}
                  className="sr-only"
                />
                <TemplateThumbnail template={t.key} color={normalizeHex(color) ?? "#1B3A6B"} />
                <span className="flex min-h-6 min-w-0 items-center justify-between gap-1 text-sm font-semibold wrap-anywhere sm:text-base">
                  {t.label}
                  {checked ? <Check className="text-primary size-4 shrink-0" aria-hidden /> : null}
                </span>
                {/* No celular, a descrição só no escolhido (os cartões ficam lado a lado). */}
                <span
                  className={cn(
                    "text-muted-foreground text-xs",
                    checked ? "col-span-full" : "hidden sm:block",
                  )}
                >
                  {t.description}
                </span>
              </label>
            );
          })}
        </div>
        {errors?.templateKey ? (
          <p className="text-destructive text-xs">{errors.templateKey.join(" ")}</p>
        ) : null}
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Cor de destaque</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Cores sugeridas">
          {ACCENT_PALETTE.map((c) => {
            const selected = normalizeHex(color) === c.hex;
            return (
              <button
                key={c.hex}
                type="button"
                aria-pressed={selected}
                aria-label={`${c.label} (${c.hex})`}
                title={c.label}
                onClick={() => {
                  setColor(c.hex);
                  setHex(c.hex);
                  touch();
                }}
                className={cn(
                  "focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-full border-2 outline-none focus-visible:ring-3",
                  selected ? "border-foreground" : "border-transparent",
                )}
              >
                <span
                  className="ring-foreground/25 flex size-8 items-center justify-center rounded-full ring-1"
                  style={{ backgroundColor: c.hex }}
                >
                  {selected ? <Check className="size-4 text-white" aria-hidden /> : null}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-sm" aria-live="polite">
          {chosenColorText(chosenHex)}
        </p>
        <div className="flex items-start gap-3">
          <Field
            id={hexId}
            name="accentColor"
            label="Outra cor (código)"
            value={hex}
            maxLength={7}
            autoComplete="off"
            spellCheck={false}
            className="max-w-xs min-w-0 flex-1"
            hint="Se a academia tem uma cor própria, cole o código dela. Exemplo: #1B3A6B."
            errors={hexErrors}
            aria-describedby={[
              `${hexId}-hint`,
              hexErrors?.length ? `${hexId}-error` : null,
              colorWeak ? colorWarningId : null,
            ]
              .filter(Boolean)
              .join(" ")}
            onChange={(e) => {
              setHex(e.target.value);
              setHexChecked(false);
              const n = normalizeHex(e.target.value);
              if (n) setColor(n);
              touch();
            }}
            onBlur={() => setHexChecked(true)}
          />
          {/* Seletor do sistema, ao lado do código: escolhe a cor sem digitar. */}
          <input
            type="color"
            aria-label="Escolher a cor no seletor"
            value={(normalizeHex(color) ?? "#1B3A6B").toLowerCase()}
            onChange={(e) => {
              const n = normalizeHex(e.target.value);
              if (!n) return;
              setColor(n);
              setHex(n);
              setHexChecked(true);
              touch();
            }}
            className="focus-visible:ring-ring/50 mt-6 h-11 w-14 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1 outline-none focus-visible:ring-3"
          />
        </div>
        {colorWeak ? (
          <p id={colorWarningId} className="text-warning flex items-start gap-1.5 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {ACCENT_TOO_LIGHT_WARNING}
          </p>
        ) : null}
      </fieldset>

      <Field
        name="title"
        label="Título"
        value={title}
        minLength={L.titleMin}
        maxLength={L.titleMax}
        required
        hint={`De ${L.titleMin} a ${L.titleMax} caracteres.`}
        errors={errors?.title}
        onChange={(e) => {
          setTitle(e.target.value);
          touch();
        }}
      />

      <div className="grid gap-3">
        <TextareaField
          ref={bodyRef}
          id="field-body"
          name="body"
          label="Texto"
          value={body}
          rows={4}
          minLength={L.bodyMin}
          maxLength={L.bodyMax}
          required
          hint={`De ${L.bodyMin} a ${L.bodyMax} caracteres (${body.length} agora). Os campos entre chaves viram os dados de cada aluno.`}
          errors={bodyClientError ? [bodyClientError] : errors?.body}
          onChange={(e) => {
            setBody(e.target.value);
            touch();
          }}
        />
        {/* Prévia ao vivo, com um aluno fictício e a academia de verdade. */}
        <p className="bg-muted rounded-2xl p-4 text-sm wrap-anywhere">
          <span className="font-semibold">Fica assim:</span> {bodyPreview(body, previewAcademy)}
        </p>
        <div className="grid gap-2">
          <p className="text-sm font-medium" id="body-fields-title">
            Campos do texto
          </p>
          <ul className="grid gap-1" aria-labelledby="body-fields-title">
            {BODY_FIELDS.map((f) => (
              <li
                key={f.token}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3"
              >
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-w-28 justify-start px-3 font-mono"
                  aria-label={`Inserir ${f.token} (${f.meaning}) no texto`}
                  onClick={() => insertField(f.token)}
                >
                  <Plus aria-hidden />
                  {f.token}
                </Button>
                <span className="text-muted-foreground text-sm">{f.meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Field
        name="lineageLine"
        label="Linhagem (opcional)"
        value={lineage}
        maxLength={L.lineageMax}
        hint={`Até ${L.lineageMax} caracteres. Ex.: a linha de mestres da academia.`}
        errors={errors?.lineageLine}
        onChange={(e) => {
          setLineage(e.target.value);
          touch();
        }}
      />

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">Assinaturas extras</legend>
        <p className="text-muted-foreground text-sm">
          A assinatura principal é sempre de quem aprovou a graduação. Dá para somar até{" "}
          {L.signaturesMax} (por exemplo, o mestre da equipe).
        </p>
        {signatures.length === 0 ? (
          <p className="text-sm">Nenhuma assinatura extra.</p>
        ) : (
          <ol className="grid gap-3">
            {signatures.map((s, i) => {
              const n = i + 1;
              return (
                <li key={s.key} className="grid gap-3 rounded-2xl border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">Assinatura extra {n}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11 px-3"
                      aria-label={`Remover assinatura extra ${n}`}
                      onClick={() => {
                        setSignatures((list) => list.filter((x) => x.key !== s.key));
                        touch();
                        requestAnimationFrame(() =>
                          document.getElementById("add-signature")?.focus(),
                        );
                      }}
                    >
                      <X aria-hidden />
                      Remover
                    </Button>
                  </div>
                  <Field
                    id={`field-signature${n}Name`}
                    name={`signature${n}Name`}
                    label="Nome"
                    value={s.name}
                    maxLength={L.signatureNameMax}
                    autoComplete="off"
                    errors={errors?.[`signature${n}Name`]}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSignatures((list) =>
                        list.map((x) => (x.key === s.key ? { ...x, name: v } : x)),
                      );
                      touch();
                    }}
                  />
                  <Field
                    id={`field-signature${n}Role`}
                    name={`signature${n}Role`}
                    label="Cargo"
                    value={s.role}
                    maxLength={L.signatureRoleMax}
                    autoComplete="off"
                    hint="Ex.: Mestre, Professor responsável."
                    errors={errors?.[`signature${n}Role`]}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSignatures((list) =>
                        list.map((x) => (x.key === s.key ? { ...x, role: v } : x)),
                      );
                      touch();
                    }}
                  />
                </li>
              );
            })}
          </ol>
        )}
        {signatures.length < L.signaturesMax ? (
          <Button
            id="add-signature"
            type="button"
            variant="outline"
            className="h-11 w-fit px-4"
            onClick={() => {
              const key = nextKey.current++;
              setSignatures((list) => [...list, { key, name: "", role: "" }]);
              touch();
              const n = signatures.length + 1;
              requestAnimationFrame(() =>
                document.getElementById(`field-signature${n}Name`)?.focus(),
              );
            }}
          >
            <Plus aria-hidden />
            Adicionar assinatura
          </Button>
        ) : null}
      </fieldset>

      <LogoField
        key={logo.savedAt}
        savedDataUrl={defaults.logoDataUrl}
        errors={errors?.logo}
        onChange={() => {
          touch();
          setLogo((current) => ({ ...current, editedAt: uncounted }));
        }}
      />

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        {readOnly ? (
          <ReadOnlyNotice />
        ) : (
          <Button type="submit" disabled={pending} aria-disabled={pending} className="h-11 px-4">
            {pending ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden />
                Salvando…
              </>
            ) : (
              <>
                <Save aria-hidden />
                Salvar modelo
              </>
            )}
          </Button>
        )}
        <PreviewLink slug={slug} version={defaults.version} />
      </div>
      {unsaved ? (
        <p className="text-muted-foreground -mt-3 text-sm">
          Há alterações ainda não salvas. A prévia mostra o modelo salvo. Salve para ver as
          mudanças.
        </p>
      ) : null}
    </form>
  );
}

/** "Ver prévia (PDF)": a versão salva, com um aluno fictício. Também usado pelo admin. */
export function PreviewLink({ slug, version }: { slug: string; version: number }) {
  return (
    <Button asChild variant="outline" className="h-11 px-4">
      <a
        href={certificatePreviewPath(slug, version)}
        aria-label={`Ver prévia (PDF) do modelo salvo, versão ${version}`}
        rel="nofollow"
        // Sai da página do app: com algo não salvo, quem pergunta é o navegador, e uma vez só.
        data-leave-guard="skip"
      >
        <FileText aria-hidden />
        Ver prévia (PDF)
      </a>
    </Button>
  );
}

/**
 * Logo da academia (PNG ou JPEG até 1 MB). Remonta (key) na gravação que levou o arquivo escolhido:
 * ele já virou o logo salvo. Ao escolher um arquivo, a prévia aparece na hora, só
 * no aparelho; o envio acontece ao salvar. "Remover logo" tira o logo salvo (campo removeLogo).
 */
function LogoField({
  savedDataUrl,
  errors,
  onChange,
}: {
  savedDataUrl: string | null;
  errors?: string[];
  onChange: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  useEffect(
    () => () => {
      if (localUrl) URL.revokeObjectURL(localUrl);
    },
    [localUrl],
  );

  const shown = localUrl ?? (removed ? null : savedDataUrl);
  const allErrors = [localError, ...(errors ?? [])].filter((e): e is string => Boolean(e));

  function clearFile() {
    if (inputRef.current) inputRef.current.value = "";
    setLocalUrl(null);
  }

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-medium">Logo da academia (opcional)</legend>
      <input type="hidden" name="removeLogo" value={removed && !localUrl ? "on" : ""} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="bg-muted flex h-20 w-40 items-center justify-center overflow-hidden rounded-lg border">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) ou data URL
            <img
              src={shown}
              alt="Prévia do logo"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <span className="text-muted-foreground px-2 text-center text-xs">Sem logo</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Label
            htmlFor={inputId}
            className="border-border bg-background hover:bg-muted has-focus-visible:ring-ring/50 inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-4 font-medium has-focus-visible:ring-3"
          >
            <ImageUp className="size-4" aria-hidden />
            {shown ? "Trocar logo" : "Escolher logo"}
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              name="logo"
              accept={LOGO_TYPES.join(",")}
              className="sr-only"
              aria-describedby={[hintId, allErrors.length ? errorId : null]
                .filter(Boolean)
                .join(" ")}
              aria-invalid={allErrors.length ? true : undefined}
              onChange={(e) => {
                const file = e.target.files?.[0];
                setLocalError(null);
                if (!file) return;
                if (!(LOGO_TYPES as readonly string[]).includes(file.type)) {
                  setLocalError("Use uma imagem PNG ou JPEG.");
                  clearFile();
                  return;
                }
                if (file.size > L.logoMaxBytes) {
                  setLocalError(
                    `O arquivo tem ${formatBytesBR(file.size)}. O limite é ${formatBytesBR(L.logoMaxBytes)}.`,
                  );
                  clearFile();
                  return;
                }
                setLocalUrl(URL.createObjectURL(file));
                setRemoved(false);
                onChange();
              }}
            />
          </Label>
          {shown ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-3"
              onClick={() => {
                if (localUrl) clearFile();
                else setRemoved(true);
                onChange();
                inputRef.current?.focus();
              }}
            >
              <Trash2 aria-hidden />
              {localUrl ? "Tirar este arquivo" : "Remover logo"}
            </Button>
          ) : null}
        </div>
      </div>
      <p id={hintId} className="text-muted-foreground text-xs">
        PNG ou JPEG, até {formatBytesBR(L.logoMaxBytes)}. Fundo transparente fica melhor.
        {removed && !localUrl ? " O logo sai ao salvar." : ""}
      </p>
      {allErrors.length ? (
        <p id={errorId} className="text-destructive flex items-start gap-1.5 text-xs">
          <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          {allErrors.join(" ")}
        </p>
      ) : null}
    </fieldset>
  );
}
