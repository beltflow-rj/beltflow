import type { z } from "zod";

import { enrollmentStartRange, isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import type { ActionState } from "@/lib/forms";
import { isMinor } from "@/lib/students/domain";
import { type SubscriptionInput, subscriptionSchema } from "@/lib/validations/finance";
import {
  createStudentSchema,
  ENROLLED_IN_FUTURE_MESSAGE,
  GUARDIAN_CONTACT_MESSAGE,
  guardianLinkSchema,
  newGuardianSchema,
  SITUATION_REQUIRED_MESSAGE,
  type Situation,
  SITUATIONS,
} from "@/lib/validations/students";

// Aluno novo num formulário só (Sprint 17, parte A): o que cada papel vê e o que o formulário aceita. A tela e a ação
// usam a mesma conta (checkEnrollment), e o banco confere tudo de novo.

/** O que o papel preenche além dos dados do aluno. O bloco que ele não vê a ação recusa. */
export type EnrollmentAccess = {
  guardian: boolean;
  /** "A partir de": data anterior a hoje para as turmas. */
  backdate: boolean;
  plan: boolean;
};

export function enrollmentAccess(role: AcademyRole): EnrollmentAccess {
  return {
    guardian: can.linkGuardians(role),
    backdate: can.backdateEnrollments(role),
    plan: can.manageFinance(role),
  };
}

/** De quem é o interessado que virou aluno. null: é o cadastro de "Novo aluno". */
export type LeadKind = "child" | "adult" | null;

/** O plano, sem as observações: elas são só da ficha. */
export const PLAN_FIELDS = [
  "planId",
  "startsOn",
  "discountKind",
  "discountPercent",
  "discountAmount",
  "dueDay",
] as const;
export const GUARDIAN_FIELDS = [
  "guardianMode",
  "guardianId",
  "guardianFullName",
  "guardianPhone",
  "guardianEmail",
  "guardianRelationship",
  "guardianIsLegal",
] as const;
/** Os campos de texto do formulário. As turmas (`classIds`) vêm à parte, uma por caixa marcada. */
export const ENROLLMENT_FIELDS = [
  "fullName",
  "birthDate",
  "email",
  "phone",
  "enrolledOn",
  "situation",
  "declaredBelt",
  "declaredDegree",
  "dataNotice",
  ...GUARDIAN_FIELDS,
  "classesStartOn",
  "classesToday",
  ...PLAN_FIELDS,
] as const;
export type EnrollmentField = (typeof ENROLLMENT_FIELDS)[number];
/** O que foi preenchido. Campo que não veio vale vazio. */
export type EnrollmentValues = Partial<Record<EnrollmentField, string>> & {
  classIds: readonly string[];
};

export const LEGAL_GUARDIAN_REQUIRED =
  "Criança só entra como matriculada com o responsável legal. Preencha e marque a caixa, ou escolha “Veio experimentar”.";
/** O professor não cadastra o responsável, então a criança dele entra como experimental. */
export const CHILD_NEEDS_MANAGER =
  "Criança só fica Ativa com o responsável legal, e quem cadastra é o dono ou um administrador. Escolha “Veio experimentar”: a ficha diz quem completa.";
export const TRIAL_WITHOUT_PLAN = "Quem veio experimentar não entra com plano.";

type GuardianLink = Pick<z.output<typeof guardianLinkSchema>, "relationship" | "isLegal">;
export type EnrollmentGuardian = GuardianLink &
  ({ id: string } | { id: null; fullName: string; email: string; phone: string });

export type Enrollment = {
  student: z.output<typeof createStudentSchema>;
  situation: Situation;
  minor: boolean;
  guardian: EnrollmentGuardian | null;
  classIds: string[];
  /** Só a data que a pessoa mudou. null: hoje, e quem diz que dia é hoje é o banco. */
  classesStartOn: string | null;
  plan: SubscriptionInput | null;
};

type FieldErrors = Record<string, string[]>;
export type EnrollmentCheck =
  | { ok: true; data: Enrollment }
  /** `message`: a recusa que não é de um campo da tela. */
  | { ok: false; fieldErrors: FieldErrors; message?: string };

const isFilled = (value: string | undefined) => (value ?? "").trim() !== "";

/** O bloco Responsável está aberto? A criança interessada o traz sempre, porque o banco o exige. */
export function asksGuardian(access: EnrollmentAccess, lead: LeadKind, minor: boolean): boolean {
  return lead === "child" || (access.guardian && minor);
}

/** O papel mandou um campo que ele não vê? */
export function hasForbiddenField(values: EnrollmentValues, access: EnrollmentAccess): boolean {
  const sent = (fields: readonly EnrollmentField[]) =>
    fields.some((name) => isFilled(values[name]));
  return (
    (!access.guardian && sent(GUARDIAN_FIELDS)) ||
    (!access.plan && sent(PLAN_FIELDS)) ||
    (!access.backdate && sent(["classesStartOn"]))
  );
}

function collect(
  errors: FieldErrors,
  error: z.ZodError | undefined,
  rename = (key: string) => key,
) {
  for (const issue of error?.issues ?? []) {
    const messages = (errors[rename(String(issue.path[0] ?? "form"))] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
}

/** O responsável já cadastrado: a ficha dele e o vínculo. */
function existingGuardian(
  values: EnrollmentValues,
  errors: FieldErrors,
): EnrollmentGuardian | null {
  const id = values.guardianId ?? "";
  if (id === "") errors.guardianId = ["Escolha o responsável."];
  const link = guardianLinkSchema.safeParse({
    relationship: values.guardianRelationship,
    isLegal: values.guardianIsLegal ?? "",
  });
  collect(errors, link.error, (key) =>
    key === "isLegal" ? "guardianIsLegal" : "guardianRelationship",
  );
  return id !== "" && link.success ? { id, ...link.data } : null;
}

function newGuardian(values: EnrollmentValues, errors: FieldErrors): EnrollmentGuardian | null {
  const parsed = newGuardianSchema.safeParse({
    guardianFullName: values.guardianFullName ?? "",
    guardianEmail: values.guardianEmail ?? "",
    guardianPhone: values.guardianPhone ?? "",
    guardianRelationship: values.guardianRelationship,
    guardianIsLegal: values.guardianIsLegal ?? "",
  });
  collect(errors, parsed.error);
  if (!isFilled(values.guardianPhone) && !isFilled(values.guardianEmail)) {
    errors.guardianPhone = [GUARDIAN_CONTACT_MESSAGE];
    return null;
  }
  if (!parsed.success) return null;
  const g = parsed.data;
  return {
    id: null,
    fullName: g.guardianFullName,
    email: g.guardianEmail,
    phone: g.guardianPhone,
    relationship: g.guardianRelationship,
    isLegal: g.guardianIsLegal,
  };
}

function checkGuardian(
  values: EnrollmentValues,
  { lead, mustBeLegal }: { lead: LeadKind; mustBeLegal: boolean },
  errors: FieldErrors,
): EnrollmentGuardian | null {
  // Na criança interessada, o responsável é quem pediu a aula: não há o que escolher.
  const existing = lead !== "child" && values.guardianMode === "existing";
  const filled = [
    ...(existing
      ? (["guardianId"] as const)
      : (["guardianFullName", "guardianPhone", "guardianEmail"] as const)),
    "guardianRelationship" as const,
    "guardianIsLegal" as const,
  ].some((name) => isFilled(values[name]));
  if (!filled && !mustBeLegal && lead !== "child") return null;
  const guardian = (existing ? existingGuardian : newGuardian)(values, errors);
  if (mustBeLegal && values.guardianIsLegal !== "on")
    errors.guardianIsLegal = [LEGAL_GUARDIAN_REQUIRED];
  return guardian;
}

/** "A partir de", com os limites e as mensagens da ficha. */
function checkClassesStart(values: EnrollmentValues, today: string, errors: FieldErrors) {
  const start = values.classesStartOn ?? "";
  // Não mudada, vale hoje de verdade, mesmo com a tela aberta desde antes da meia-noite.
  if (start === "" || start === values.classesToday) return null;
  if (!isCalendarDate(start)) {
    errors.classesStartOn = ["Data inválida."];
    return null;
  }
  const { min, max } = enrollmentStartRange(today);
  const enrolledOn = isCalendarDate(values.enrolledOn ?? "") ? values.enrolledOn! : today;
  if (start < min || start > max)
    errors.classesStartOn = [translateDbError({ message: "enrollment_start_out_of_range" })];
  else if (start < enrolledOn && start !== today)
    errors.classesStartOn = [translateDbError({ message: "enrollment_before_student" })];
  return start === today ? null : start;
}

/**
 * Tudo o que dá para saber antes de gravar, sem ir ao banco. A idade, a situação e o papel dizem o que vale: o bloco
 * que não estava aberto é ignorado, menos o plano de quem veio experimentar, que é recusado.
 */
export function checkEnrollment(
  values: EnrollmentValues,
  { today, access, lead }: { today: string; access: EnrollmentAccess; lead: LeadKind },
): EnrollmentCheck {
  const errors: FieldErrors = {};
  const situation = SITUATIONS.find((s) => s === values.situation);
  const enrolled = situation === "enrolled";
  const minor = isCalendarDate(values.birthDate ?? "") && isMinor(values.birthDate!, today);

  const student = createStudentSchema.safeParse({
    fullName: values.fullName,
    birthDate: values.birthDate,
    email: values.email ?? "",
    phone: values.phone ?? "",
    enrolledOn: values.enrolledOn ?? "",
    declaredBelt: values.declaredBelt ?? "",
    declaredDegree: values.declaredDegree ?? "",
    // O banco não aceita criança Ativa sem responsável legal: ela nasce Experimental e muda depois dele.
    status: enrolled && !minor ? "active" : "experimental",
    dataNotice: values.dataNotice,
  });
  collect(errors, student.error);
  const enrolledOn = values.enrolledOn ?? "";
  if (isCalendarDate(enrolledOn) && enrolledOn > today && !errors.enrolledOn)
    errors.enrolledOn = [ENROLLED_IN_FUTURE_MESSAGE];
  if (!situation) errors.situation = [SITUATION_REQUIRED_MESSAGE];

  let guardian: EnrollmentGuardian | null = null;
  if (asksGuardian(access, lead, minor))
    guardian = checkGuardian(values, { lead, mustBeLegal: enrolled && minor }, errors);
  else if (enrolled && minor) errors.situation = [CHILD_NEEDS_MANAGER];

  const classIds = [...new Set(values.classIds)];
  const classesStartOn =
    access.backdate && classIds.length > 0 ? checkClassesStart(values, today, errors) : null;

  let plan: SubscriptionInput | null = null;
  const withPlan = access.plan && isFilled(values.planId);
  if (withPlan && enrolled) {
    const parsed = subscriptionSchema.safeParse({
      planId: values.planId,
      // Vazia, ela é recusada: valendo hoje, cobraria este mês sem ninguém escolher.
      startsOn: values.startsOn ?? "",
      discountKind: values.discountKind,
      discountPercent: values.discountPercent ?? "",
      discountAmount: values.discountAmount ?? "",
      dueDay: values.dueDay ?? "",
    });
    collect(errors, parsed.error);
    if (parsed.success) plan = parsed.data;
  }

  const refused = withPlan && situation === "trial";
  if (!student.success || !situation || refused || Object.keys(errors).length > 0)
    return { ok: false, fieldErrors: errors, ...(refused ? { message: TRIAL_WITHOUT_PLAN } : {}) };
  return {
    ok: true,
    data: { student: student.data, situation, minor, guardian, classIds, classesStartOn, plan },
  };
}

export const ENROLLMENT_UNANSWERED =
  "Não recebemos a resposta do servidor. Para não cadastrar duas vezes, os campos ficam parados. Confira a conexão e toque em Cadastrar aluno de novo: se ele já entrou, abrimos a ficha. O que precisar mudar, mude nela.";

/** O mesmo, ao lado de uma falha que não conta o que houve com o envio de antes. */
const FIELDS_STOPPED =
  "Para não cadastrar duas vezes, os campos ficam parados. Toque em Cadastrar aluno de novo.";

/**
 * A resposta do cadastro, contando com o envio anterior. Sem resposta (`unanswered`), o aluno pode ter entrado: a tela
 * segura os campos e só manda o mesmo envio. Isso só acaba quando o servidor diz que nada foi gravado: um campo a
 * corrigir ou uma ficha a conferir. Uma falha de leitura no segundo toque não conta o que houve com o primeiro.
 */
export function afterAttempt<T>(prev: ActionState<T>, answer: ActionState<T>): ActionState<T> {
  if (answer.unanswered) return { ...answer, message: ENROLLMENT_UNANSWERED };
  const nothingSaved = answer.fieldErrors !== undefined || answer.data !== undefined;
  return prev.unanswered && answer.status === "error" && !nothingSaved
    ? {
        ...answer,
        message: [answer.message, FIELDS_STOPPED].filter(Boolean).join(" "),
        unanswered: true,
      }
    : answer;
}

/** Uma parte pedida. "kept": no reenvio, a ficha já tinha outra, e foi a dela que ficou. */
export type RequestedPart = boolean | "kept";

/** O que foi pedido no cadastro: a ficha confere com o que entrou. Vai no endereço, sem nome nem valor. */
export type EnrollmentRequested = {
  situation: Situation;
  classes: number;
  guardian: RequestedPart;
  plan: RequestedPart;
};

const SITUATION_PARAM: Record<Situation, string> = {
  enrolled: "matricula",
  trial: "experimental",
};

const partParam = (part: RequestedPart) => (part === "kept" ? "mantido" : "1");
const readPart = (value: string | string[] | undefined): RequestedPart =>
  value === "mantido" ? "kept" : value === "1";

/** O endereço da ficha logo depois do cadastro: `?cadastro=matricula&turmas=2&responsavel=1&plano=1`. */
export function enrollmentQuery(asked: EnrollmentRequested): string {
  const query = new URLSearchParams({ cadastro: SITUATION_PARAM[asked.situation] });
  if (asked.classes > 0) query.set("turmas", String(asked.classes));
  if (asked.guardian) query.set("responsavel", partParam(asked.guardian));
  if (asked.plan) query.set("plano", partParam(asked.plan));
  return query.toString();
}

/** Lê o endereço de volta. Qualquer outro valor, escrito à mão, não vale. */
export function readEnrollmentQuery(
  params: Record<string, string | string[] | undefined>,
): EnrollmentRequested | null {
  const situation = SITUATIONS.find((s) => SITUATION_PARAM[s] === params.cadastro);
  if (!situation) return null;
  const classes = typeof params.turmas === "string" ? params.turmas : "";
  return {
    situation,
    classes: /^[1-9]\d{0,2}$/.test(classes) ? Number(classes) : 0,
    guardian: readPart(params.responsavel),
    // Quem veio experimentar não entra com plano.
    plan: situation === "enrolled" && readPart(params.plano),
  };
}
