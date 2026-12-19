"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { saveInstructorAction } from "@/features/academy/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { BELTS, type BeltColor, maxDegree } from "@/lib/students/domain";

/** Acesso da equipe que pode ser ligado ao cadastro de um professor. */
export type MemberOption = { id: string; label: string };

/** Valores do formulário no formato do FormData (grau "" = sem grau; acesso "" = sem acesso). */
export type InstructorValues = {
  fullName: string;
  belt: string;
  degree: string;
  membershipId: string;
  active: boolean;
};

const EMPTY: InstructorValues = {
  fullName: "",
  belt: "",
  degree: "",
  membershipId: "",
  active: true,
};

function toBelt(value: string): BeltColor | "" {
  return BELTS.some((b) => b.value === value) ? (value as BeltColor) : "";
}

type FieldErrors = ActionState["fieldErrors"];

/**
 * Seletores de faixa, grau e acesso. O grau só libera depois da faixa e vai até o grau
 * máximo dela, por isso a faixa escolhida fica em estado no cliente.
 */
function SelectFields({
  idPrefix,
  defaults,
  members,
  errors,
  teamHref,
}: {
  idPrefix: string;
  defaults: InstructorValues;
  members: MemberOption[];
  errors: FieldErrors;
  teamHref: string;
}) {
  const [belt, setBelt] = useState(() => toBelt(defaults.belt));
  const degrees = Array.from({ length: maxDegree(belt || null) }, (_, i) => i + 1);

  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          id={`${idPrefix}-belt`}
          name="belt"
          label="Faixa"
          defaultValue={defaults.belt}
          onChange={(event) => setBelt(toBelt(event.target.value))}
          errors={errors?.belt}
        >
          <option value="">Não informada</option>
          {BELTS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          id={`${idPrefix}-degree`}
          name="degree"
          label="Grau"
          disabled={!belt}
          defaultValue={defaults.degree}
          errors={errors?.degree}
        >
          <option value="">{belt ? "Sem grau" : "Escolha a faixa primeiro"}</option>
          {degrees.map((d) => (
            <option key={d} value={String(d)}>
              {d}º grau
            </option>
          ))}
        </SelectField>
      </div>

      <SelectField
        id={`${idPrefix}-membershipId`}
        name="membershipId"
        label="Acesso ao painel"
        defaultValue={defaults.membershipId}
        hint={
          members.length === 0 ? (
            <>
              Todos os acessos disponíveis já estão ligados a um professor. Para ligar alguém novo,
              convide a pessoa em{" "}
              <Link
                href={teamHref}
                className="text-primary font-semibold underline-offset-4 hover:underline"
              >
                Equipe
              </Link>
              .
            </>
          ) : undefined
        }
        errors={errors?.membershipId}
      >
        <option value="">Sem acesso ao painel</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </SelectField>
    </>
  );
}

type InstructorFormProps = {
  slug: string;
  instructorId: string | null;
  idPrefix: string;
  initial: InstructorValues;
  members: MemberOption[];
  staleLink?: boolean;
};

function InstructorForm({
  slug,
  instructorId,
  idPrefix,
  initial,
  members,
  staleLink = false,
}: InstructorFormProps) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(saveInstructorAction.bind(null, slug, instructorId), [
      "fullName",
      "belt",
      "degree",
      "membershipId",
      "active",
    ]),
    initialActionState,
  );

  // O React 19 limpa o formulário depois de cada envio e devolve cada campo ao valor padrão.
  // Texto e caixa de marcação acompanham o defaultValue/defaultChecked novo, mas o <select>
  // nativo só lê o padrão ao montar. Por isso os seletores remontam a cada resposta do servidor
  // (e quando o dado salvo muda): mostram o que foi enviado, se deu erro, ou o dado atual.
  const [round, setRound] = useState({ state, count: 0 });
  if (round.state !== state) setRound({ state, count: round.count + 1 });

  const editing = instructorId !== null;
  const sent = state.status === "error" ? state.values : undefined;
  const defaults: InstructorValues = sent
    ? {
        fullName: sent.fullName ?? initial.fullName,
        belt: sent.belt ?? initial.belt,
        degree: sent.degree ?? initial.degree,
        membershipId: sent.membershipId ?? initial.membershipId,
        active: editing ? sent.active === "on" : true,
      }
    : initial;
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <Field
        id={`${idPrefix}-fullName`}
        name="fullName"
        label="Nome completo"
        autoComplete="off"
        required
        defaultValue={defaults.fullName}
        errors={errors?.fullName}
      />

      <SelectFields
        key={[round.count, defaults.belt, defaults.degree, defaults.membershipId].join("|")}
        idPrefix={idPrefix}
        defaults={defaults}
        members={members}
        errors={errors}
        teamHref={`/app/${slug}/team`}
      />

      {staleLink ? (
        <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            O acesso ligado a este professor não pode mais ser escolhido. Ao salvar, o vínculo é
            desfeito.
          </p>
        </div>
      ) : null}

      {editing ? (
        <CheckboxField
          id={`${idPrefix}-active`}
          name="active"
          label="Professor ativo"
          defaultChecked={defaults.active}
          errors={errors?.active}
        />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel={editing ? "Salvando…" : "Cadastrando…"}>
          {editing ? "Salvar professor" : "Cadastrar professor"}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Cadastro de professor. Todo professor novo entra ativo (a ação garante). */
export function CreateInstructorForm({ slug, members }: { slug: string; members: MemberOption[] }) {
  return (
    <InstructorForm
      slug={slug}
      instructorId={null}
      idPrefix="new-instructor"
      initial={EMPTY}
      members={members}
    />
  );
}

/** Edição de um professor; os ids dos campos levam o id do professor para não colidir na página. */
export function EditInstructorForm({
  slug,
  instructorId,
  values,
  members,
  staleLink,
}: {
  slug: string;
  instructorId: string;
  values: InstructorValues;
  members: MemberOption[];
  staleLink: boolean;
}) {
  return (
    <InstructorForm
      slug={slug}
      instructorId={instructorId}
      idPrefix={`instructor-${instructorId}`}
      initial={values}
      members={members}
      staleLink={staleLink}
    />
  );
}
