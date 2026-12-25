"use client";

import type { UseFormRegister } from "react-hook-form";

import { Field } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { ChoicePills } from "@/components/leads/choice-pills";
import {
  type GuardianOption,
  type GuardianRelationship,
  RELATIONSHIP_LABELS,
} from "@/lib/students/domain";
import type { LeadKind } from "@/lib/students/enrollment";

import type { StudentFormValues } from "./student-form-values";

const RELATIONSHIPS = Object.keys(RELATIONSHIP_LABELS) as GuardianRelationship[];

/**
 * Responsável legal é quem decide pelo menor (inclusive sobre a foto e o uso dos dados). No vínculo
 * novo a caixa começa desmarcada: é uma afirmação que a equipe faz de propósito, não um padrão.
 */
export const LEGAL_GUARDIAN_LABEL =
  "É responsável legal pelo aluno (pai, mãe ou quem tem a guarda)";

export function RelationshipOptions() {
  return (
    <>
      <option value="">Escolha o parentesco</option>
      {RELATIONSHIPS.map((r) => (
        <option key={r} value={r}>
          {RELATIONSHIP_LABELS[r]}
        </option>
      ))}
    </>
  );
}

/**
 * O bloco Responsável do cadastro do aluno. Um novo ou, se a academia já tem algum, um já cadastrado (a mãe do irmão).
 * Na criança interessada, quem vem é quem pediu a aula, já preenchido, e não há o que escolher.
 */
export function GuardianFields({
  lead,
  options,
  existing,
  optional,
  register,
  err,
}: {
  lead: LeadKind;
  /** null: a lista não carregou. */
  options: readonly GuardianOption[] | null;
  /** "Já cadastrado" está escolhido. */
  existing: boolean;
  /** Quem veio experimentar pode deixar para depois. */
  optional: boolean;
  register: UseFormRegister<StudentFormValues>;
  err: (name: keyof StudentFormValues) => string[] | undefined;
}) {
  const fromLead = lead === "child";
  const canChoose = !fromLead && options !== null && options.length > 0;
  const pickExisting = canChoose && existing;
  return (
    <fieldset className="border-border/70 grid min-w-0 gap-5 border-t pt-6">
      <legend className="font-heading text-lg font-extrabold">Responsável</legend>
      {fromLead ? (
        <p className="text-muted-foreground -mt-2 text-sm">
          Já preenchido com o contato de quem pediu a aula. Confira e escolha o parentesco.
        </p>
      ) : optional ? (
        <p className="text-muted-foreground -mt-2 text-sm">
          Opcional agora. Em branco, cadastre quando ele se matricular.
        </p>
      ) : null}
      {!fromLead && options === null ? (
        <p className="text-muted-foreground -mt-2 text-sm">
          Não foi possível carregar os responsáveis já cadastrados. Recarregue a página para tentar
          de novo.
        </p>
      ) : null}
      {canChoose ? (
        <ChoicePills
          name="guardianMode"
          legend="O responsável já tem cadastro?"
          legendClassName="sr-only"
          options={[
            { value: "new", label: "Responsável novo" },
            { value: "existing", label: "Já cadastrado" },
          ]}
          inputProps={register("guardianMode")}
        />
      ) : null}
      {pickExisting ? (
        <SelectField label="Responsável" errors={err("guardianId")} {...register("guardianId")}>
          <option value="">Escolha o responsável</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </SelectField>
      ) : (
        <>
          <Field
            label="Nome completo do responsável"
            autoComplete="off"
            errors={err("guardianFullName")}
            {...register("guardianFullName")}
          />
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <PhoneField
              label="Telefone do responsável"
              errors={err("guardianPhone")}
              {...register("guardianPhone")}
            />
            <Field
              label="E-mail do responsável"
              type="email"
              inputMode="email"
              autoComplete="off"
              hint="Informe pelo menos telefone ou e-mail."
              errors={err("guardianEmail")}
              {...register("guardianEmail")}
            />
          </div>
        </>
      )}
      <SelectField
        label="Parentesco"
        errors={err("guardianRelationship")}
        {...register("guardianRelationship")}
      >
        <RelationshipOptions />
      </SelectField>
      <CheckboxField
        label={
          fromLead
            ? "É o responsável legal (pode autorizar e assinar pela criança)"
            : LEGAL_GUARDIAN_LABEL
        }
        errors={err("guardianIsLegal")}
        {...register("guardianIsLegal")}
      />
    </fieldset>
  );
}
