"use client";

import { useRef } from "react";
import type { UseFormRegister } from "react-hook-form";

import { Field } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { ChoicePills } from "@/components/leads/choice-pills";
import {
  type GuardianOption,
  type GuardianRelationship,
  legalMark,
  RELATIONSHIP_LABELS,
} from "@/lib/students/domain";
import type { LeadKind } from "@/lib/students/enrollment";

import type { StudentFormValues } from "./student-form-values";

const RELATIONSHIPS = Object.keys(RELATIONSHIP_LABELS) as GuardianRelationship[];

/**
 * Responsável legal é quem decide pelo menor (inclusive sobre a foto e o uso dos dados). A caixa vem marcada com Mãe,
 * Pai ou Responsável legal (legalMark), sempre à vista e com a última palavra de quem preenche.
 */
export const LEGAL_GUARDIAN_LABEL =
  "É responsável legal pelo aluno (pai, mãe ou quem tem a guarda)";

function RelationshipOptions() {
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

/** O parentesco e a caixa de responsável legal, na ficha do aluno. Quem chama remonta (key) a cada erro. */
export function RelationshipFields({
  answer,
  selectId,
  checkboxId,
  relationship,
  isLegal,
  recorded = false,
  keepLegal = false,
  errors,
}: {
  /** A última resposta da ação deste formulário. */
  answer: object;
  selectId: string;
  checkboxId: string;
  relationship: string;
  isLegal: boolean;
  /** É o que está gravado: a marca que já existe não sai sozinha. */
  recorded?: boolean;
  /** A marca não pode sair, e a caixa não aparece. */
  keepLegal?: boolean;
  errors?: string[];
}) {
  const boxRef = useRef<HTMLInputElement>(null);
  /** A resposta em que a pessoa mexeu na caixa: a seguinte limpa o formulário, e a escolha não vale mais. */
  const chosenIn = useRef<object | null>(null);
  // O que veio diferente do padrão também foi escolha de alguém.
  const choseBefore =
    (recorded && isLegal) ||
    isLegal !== legalMark(relationship, { marked: isLegal, chosen: false });
  return (
    <>
      <SelectField
        id={selectId}
        name="relationship"
        label="Parentesco"
        defaultValue={relationship}
        onChange={(event) => {
          const box = boxRef.current;
          if (box)
            box.checked = legalMark(event.target.value, {
              marked: box.checked,
              chosen: choseBefore || chosenIn.current === answer,
            });
        }}
        errors={errors}
      >
        <RelationshipOptions />
      </SelectField>
      {keepLegal ? (
        <input type="hidden" name="isLegal" value="on" />
      ) : (
        <CheckboxField
          ref={boxRef}
          id={checkboxId}
          name="isLegal"
          label={LEGAL_GUARDIAN_LABEL}
          defaultChecked={isLegal}
          onChange={() => {
            chosenIn.current = answer;
          }}
        />
      )}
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
  onRelationship,
  onLegalChosen,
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
  /** Escolheu o parentesco: a caixa de responsável legal o acompanha. */
  onRelationship: (relationship: string) => void;
  /** Marcou ou desmarcou a caixa por conta própria. */
  onLegalChosen: () => void;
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
        {...register("guardianRelationship", {
          onChange: (event: { target: { value: string } }) => onRelationship(event.target.value),
        })}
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
        {...register("guardianIsLegal", { onChange: onLegalChosen })}
      />
    </fieldset>
  );
}
