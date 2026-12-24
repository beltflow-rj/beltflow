"use client";

import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import type { FormAction } from "@/components/leads/types";
import { Label } from "@/components/ui/label";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { LOGO_ACCEPT, LOGO_MAX_BYTES, SITE_LIMITS } from "./view";

const FIELDS = [
  "headline",
  "about",
  "addressLine",
  "whatsapp",
  "instagram",
  "contactEmail",
] as const;

export type SiteContentValues = {
  headline: string;
  about: string;
  addressLine: string;
  whatsapp: string;
  instagram: string;
  contactEmail: string;
};

/** Contador "12 de 80" ao lado do campo (lido pelo leitor de tela só quando muda de faixa). */
function Remaining({ value, max }: { value: string; max: number }) {
  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      {value.length} de {max}
    </span>
  );
}

/**
 * Editor do conteúdo do site de uma academia (equipe BeltFlow, D-S7-6): chamada, sobre, endereço,
 * WhatsApp (só dígitos com DDI), Instagram (só o usuário), e-mail de contato e logo (PNG ou JPEG
 * até 1 MB). O servidor confere tudo de novo (o tipo do logo pelo conteúdo) e regrava a imagem.
 */
export function SiteContentForm({
  action,
  defaults,
  logoUrl,
}: {
  action: FormAction;
  defaults: SiteContentValues;
  /** URL pública do logo atual (bucket site-assets), ou null. */
  logoUrl: string | null;
}) {
  const hasLogo = Boolean(logoUrl);
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, [...FIELDS]),
    initialActionState,
  );
  const values = state.status === "error" ? { ...defaults, ...state.values } : defaults;
  const [headline, setHeadline] = useState(values.headline);
  const [about, setAbout] = useState(values.about);
  const [logoError, setLogoError] = useState<string | null>(null);
  const err = (k: string) => state.fieldErrors?.[k];
  const logoErrors = [logoError, ...(err("logo") ?? [])].filter((x): x is string => Boolean(x));

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <div className="grid gap-1.5">
        <Field
          name="headline"
          label="Chamada"
          maxLength={SITE_LIMITS.headline}
          value={headline}
          onChange={(e) => setHeadline(e.currentTarget.value)}
          hint="Uma frase curta no topo do site. Ex.: Jiu-Jitsu para toda a família."
          errors={err("headline")}
        />
        <Remaining value={headline} max={SITE_LIMITS.headline} />
      </div>

      <div className="grid gap-1.5">
        <TextareaField
          name="about"
          label="Sobre a academia"
          maxLength={SITE_LIMITS.about}
          rows={6}
          value={about}
          onChange={(e) => setAbout(e.currentTarget.value)}
          hint="Sem nome de aluno, de professor ou da equipe: o site é público."
          errors={err("about")}
        />
        <Remaining value={about} max={SITE_LIMITS.about} />
      </div>

      <Field
        name="addressLine"
        label="Endereço"
        maxLength={SITE_LIMITS.addressLine}
        defaultValue={values.addressLine}
        hint="Rua, número e bairro. A cidade e o estado vêm das configurações da academia."
        errors={err("addressLine")}
      />

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <Field
          name="whatsapp"
          label="WhatsApp da academia"
          type="tel"
          inputMode="numeric"
          maxLength={20}
          defaultValue={values.whatsapp}
          hint="Com o DDD. Ex.: 21999990000. O 55 do Brasil entra sozinho."
          errors={err("whatsapp")}
        />
        <Field
          name="instagram"
          label="Instagram"
          maxLength={SITE_LIMITS.instagram}
          defaultValue={values.instagram}
          hint="Só o usuário, sem o @. Ex.: academiademo"
          errors={err("instagram")}
        />
      </div>

      <Field
        name="contactEmail"
        label="E-mail de contato"
        type="email"
        inputMode="email"
        maxLength={SITE_LIMITS.contactEmail}
        defaultValue={values.contactEmail}
        errors={err("contactEmail")}
        className="sm:max-w-md"
      />

      <div className="grid gap-1.5">
        <Label htmlFor="field-logo">{hasLogo ? "Trocar o logo" : "Logo"}</Label>
        {logoUrl ? (
          // Logo público (o mesmo do site): só para conferir o atual.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt="Logo atual"
            className="ring-border size-20 rounded-xl bg-white object-contain p-1 ring-1"
          />
        ) : null}
        <input
          id="field-logo"
          name="logo"
          type="file"
          accept={LOGO_ACCEPT}
          aria-invalid={logoErrors.length ? true : undefined}
          aria-describedby={["field-logo-hint", logoErrors.length ? "field-logo-error" : ""]
            .filter(Boolean)
            .join(" ")}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file && file.size > LOGO_MAX_BYTES) {
              setLogoError("O logo passa de 1 MB. Escolha um arquivo menor.");
              e.currentTarget.value = "";
            } else if (file && !["image/png", "image/jpeg"].includes(file.type)) {
              setLogoError("Use um arquivo PNG ou JPEG.");
              e.currentTarget.value = "";
            } else setLogoError(null);
          }}
          className="file:bg-muted file:text-foreground text-sm file:mr-3 file:h-11 file:rounded-full file:border-0 file:px-4 file:font-semibold"
        />
        <p id="field-logo-hint" className="text-muted-foreground text-xs">
          PNG ou JPEG até 1 MB. {hasLogo ? "O logo atual é apagado ao trocar. " : ""}Deixe em branco
          para manter {hasLogo ? "o atual" : "sem logo"}.
        </p>
        {logoErrors.length ? (
          <p id="field-logo-error" className="text-destructive text-xs">
            {logoErrors.join(" ")}
          </p>
        ) : null}
      </div>

      <SubmitButton pendingLabel="Salvando…" className="justify-self-start">
        Salvar o conteúdo do site
      </SubmitButton>
    </form>
  );
}
