"use client";

import { Pencil, ShieldCheck, Unlink } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { InitialsAvatar } from "@/components/app/app-shell";
import { LEGAL_GUARDIAN_LABEL, RelationshipOptions } from "@/components/students/guardian-fields";
import { Button } from "@/components/ui/button";
import {
  createAndLinkGuardianAction,
  linkExistingGuardianAction,
  unlinkGuardianAction,
} from "@/features/students/actions";
import type { StudentDetail } from "@/lib/data/students";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { type GuardianOption, RELATIONSHIP_LABELS } from "@/lib/students/domain";

import { ConfirmStep } from "./confirm-step";
import { EmailLink, PhoneLink } from "./contact-links";
import { RelationshipStep } from "./relationship-step";

type LinkedGuardian = StudentDetail["guardians"][number];

type Props = {
  slug: string;
  studentId: string;
  guardians: LinkedGuardian[];
  /**
   * Responsáveis da academia ainda não vinculados a este aluno (vazio para quem não vincula).
   * Só id e rótulo pronto: o cadastro completo, com e-mails, não vem para o navegador.
   */
  options: GuardianOption[];
  canEdit: boolean;
  canLink: boolean;
  /**
   * Aluno menor e ativo: o banco recusa desvincular o último responsável legal ou tirar a marca dele
   * (unlink_guardian e update_guardian_link, minor_requires_guardian). A tela não oferece nenhum dos
   * dois e explica o motivo.
   */
  requiresLegalGuardian: boolean;
  /** Caminho da ficha: a edição do responsável volta para cá. */
  returnTo: string;
};

export function GuardiansSection({
  slug,
  studentId,
  guardians,
  options,
  canEdit,
  canLink,
  requiresLegalGuardian,
  returnTo,
}: Props) {
  // Os três estados ficam aqui (e não em cada item ou formulário) para a mensagem continuar
  // na tela mesmo quando o item some da lista ou o formulário deixa de ter opções.
  const [unlinkState, unlinkAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) =>
      unlinkGuardianAction(slug, studentId, String(formData.get("guardianId") ?? ""), prev),
    ),
    initialActionState,
  );
  const [linkState, linkAction] = useActionState<ActionState, FormData>(
    settledAction(linkExistingGuardianAction.bind(null, slug, studentId), [
      "guardianId",
      "relationship",
      "isLegal",
    ]),
    initialActionState,
  );
  const [createState, createAction] = useActionState<ActionState, FormData>(
    settledAction(createAndLinkGuardianAction.bind(null, slug, studentId), [
      "fullName",
      "phone",
      "email",
      "relationship",
      "isLegal",
    ]),
    initialActionState,
  );
  // Só a mensagem da última ação fica visível: um erro antigo não contradiz um acerto novo.
  const [last, setLast] = useState<"unlink" | "link" | "create" | null>(null);

  // O React reseta o formulário depois de cada envio: em erro, os campos voltam com o que foi
  // enviado (as ações devolvem os valores). <select> nativo só aplica a defaultValue ao montar,
  // por isso as keys abaixo.
  const linkTried = linkState.status === "error" ? linkState.values : undefined;
  const linkGuardianId = options.some((o) => o.id === linkTried?.guardianId)
    ? (linkTried?.guardianId ?? "")
    : "";
  const linkRelationship = linkTried?.relationship ?? "";
  const createTried = createState.status === "error" ? createState.values : undefined;
  const createRelationship = createTried?.relationship ?? "";
  const legalCount = guardians.filter((g) => g.isLegal).length;

  return (
    <div className="grid gap-4">
      {last === "unlink" ? <FormMessage state={unlinkState} /> : null}

      {guardians.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhum responsável vinculado ainda.</p>
      ) : (
        <ul className="grid gap-3">
          {guardians.map((g) => {
            // "Responsável legal" já aparece no selo; não repete como parentesco.
            const relationship =
              g.relationship === "legal_guardian" && g.isLegal
                ? null
                : RELATIONSHIP_LABELS[g.relationship];
            const lastLegal = requiresLegalGuardian && g.isLegal && legalCount === 1;
            return (
              <li
                key={g.id}
                className="border-border/80 grid gap-3 rounded-2xl border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <InitialsAvatar name={g.fullName} className="size-11" />
                  <div className="grid min-w-0 flex-1 gap-1.5 pt-0.5">
                    <p className="text-[0.9375rem] font-bold wrap-anywhere">{g.fullName}</p>
                    {relationship || g.isLegal ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                        {relationship ? (
                          <span className="text-muted-foreground">{relationship}</span>
                        ) : null}
                        {g.isLegal ? (
                          <span className="bg-success-soft inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold">
                            <ShieldCheck className="text-success size-3.5" aria-hidden />
                            Responsável legal
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {g.phone || g.email ? (
                      <div className="flex min-w-0 flex-wrap gap-x-4 text-sm">
                        {g.phone ? <PhoneLink phone={g.phone} /> : null}
                        {g.email ? <EmailLink email={g.email} /> : null}
                      </div>
                    ) : null}
                    {canLink && lastLegal ? (
                      <p className="text-muted-foreground text-sm">
                        Único responsável legal de um aluno menor e ativo. Para desvincular ou tirar
                        essa marca, vincule outro responsável legal antes.
                      </p>
                    ) : null}
                  </div>
                </div>
                {canEdit || (canLink && !lastLegal) ? (
                  <div className="flex flex-wrap items-start gap-2">
                    {canEdit ? (
                      <Button asChild variant="outline" className="h-11 rounded-full px-4">
                        <Link
                          href={`/app/${slug}/guardians/${g.id}/edit?from=${encodeURIComponent(returnTo)}`}
                          aria-label={`Editar ${g.fullName}`}
                        >
                          <Pencil aria-hidden />
                          Editar
                        </Link>
                      </Button>
                    ) : null}
                    {canLink && !lastLegal ? (
                      <ConfirmStep
                        triggerAriaLabel={`Desvincular ${g.fullName}`}
                        confirmLabel="Confirmar desvinculação"
                        pendingLabel="Desvinculando…"
                        description="O cadastro do responsável continua salvo."
                        action={unlinkAction}
                        fields={{ guardianId: g.id }}
                        onSubmit={() => setLast("unlink")}
                        // Pedido de titular: o banco aceita na academia suspensa (09a, BD-B7).
                        allowWhenReadOnly
                      >
                        <Unlink aria-hidden />
                        Desvincular
                      </ConfirmStep>
                    ) : null}
                  </div>
                ) : null}
                {canLink ? (
                  <div className="min-w-0 sm:col-span-2">
                    <RelationshipStep
                      slug={slug}
                      studentId={studentId}
                      guardian={g}
                      keepLegal={lastLegal}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canLink && (options.length > 0 || linkState.status === "success") ? (
        <details className="border-border/80 rounded-2xl border">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">
            Vincular responsável já cadastrado
          </summary>
          <div className="border-border/80 border-t p-4">
            <form
              action={linkAction}
              onSubmit={() => setLast("link")}
              noValidate
              className="grid gap-4"
            >
              {last === "link" ? <FormMessage state={linkState} /> : null}
              {options.length > 0 ? (
                <>
                  <SelectField
                    key={`guardian:${linkGuardianId}`}
                    id="link-guardian"
                    name="guardianId"
                    label="Responsável"
                    defaultValue={linkGuardianId}
                    errors={linkState.fieldErrors?.guardianId}
                  >
                    <option value="">Escolha o responsável</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    key={`relationship:${linkRelationship}`}
                    id="link-relationship"
                    name="relationship"
                    label="Parentesco"
                    defaultValue={linkRelationship}
                    errors={linkState.fieldErrors?.relationship}
                  >
                    <RelationshipOptions />
                  </SelectField>
                  <CheckboxField
                    id="link-is-legal"
                    name="isLegal"
                    label={LEGAL_GUARDIAN_LABEL}
                    defaultChecked={linkTried?.isLegal === "on"}
                  />
                  <SubmitButton pendingLabel="Vinculando…" className="justify-self-start">
                    Vincular responsável
                  </SubmitButton>
                </>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Não há outros responsáveis cadastrados para vincular.
                </p>
              )}
            </form>
          </div>
        </details>
      ) : null}

      {canLink ? (
        <details className="border-border/80 rounded-2xl border">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">
            Cadastrar novo responsável
          </summary>
          <div className="border-border/80 border-t p-4">
            <form
              action={createAction}
              onSubmit={() => setLast("create")}
              noValidate
              className="grid gap-4"
            >
              {last === "create" ? <FormMessage state={createState} /> : null}
              <Field
                id="new-guardian-name"
                name="fullName"
                label="Nome completo"
                autoComplete="off"
                required
                defaultValue={createTried?.fullName}
                errors={createState.fieldErrors?.fullName}
              />
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <PhoneField
                  id="new-guardian-phone"
                  name="phone"
                  label="Telefone"
                  defaultValue={createTried?.phone}
                  errors={createState.fieldErrors?.phone}
                />
                <Field
                  id="new-guardian-email"
                  name="email"
                  label="E-mail"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  defaultValue={createTried?.email}
                  errors={createState.fieldErrors?.email}
                />
              </div>
              <p className="text-muted-foreground text-sm">
                Informe pelo menos telefone ou e-mail.
              </p>
              <SelectField
                key={`relationship:${createRelationship}`}
                id="new-guardian-relationship"
                name="relationship"
                label="Parentesco"
                defaultValue={createRelationship}
                errors={createState.fieldErrors?.relationship}
              >
                <RelationshipOptions />
              </SelectField>
              <CheckboxField
                id="new-guardian-is-legal"
                name="isLegal"
                label={LEGAL_GUARDIAN_LABEL}
                defaultChecked={createTried?.isLegal === "on"}
              />
              <SubmitButton pendingLabel="Cadastrando…" className="justify-self-start">
                Cadastrar e vincular
              </SubmitButton>
            </form>
          </div>
        </details>
      ) : null}
    </div>
  );
}
