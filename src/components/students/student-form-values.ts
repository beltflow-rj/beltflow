import type { PlanValues } from "@/components/finance/student/plan-fields";
import { ENROLLMENT_FIELDS, type EnrollmentValues } from "@/lib/students/enrollment";

/** O que o React Hook Form guarda do formulário do aluno, com os blocos do cadastro. */
export type StudentFormValues = {
  fullName: string;
  birthDate: string;
  email: string;
  phone: string;
  enrolledOn: string;
  declaredBelt: string;
  declaredDegree: string;
  situation: string;
  // Caixa de marcação: "on" ou false.
  dataNotice: string | boolean;
  guardianMode: string;
  guardianId: string;
  guardianFullName: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianRelationship: string;
  guardianIsLegal: string | boolean;
  classIds: string[];
  classesStartOn: string;
} & PlanValues;

/** Os dados do próprio aluno. No reenvio que só espera o responsável, eles já estão gravados. */
export const STUDENT_DATA = [
  "fullName",
  "birthDate",
  "enrolledOn",
  "phone",
  "email",
  "declaredBelt",
  "declaredDegree",
] as const satisfies readonly (keyof StudentFormValues)[];

/** O que foi digitado, lido de volta do envio. O bloco que não estava na tela não vem. */
export function sentValues(formData: FormData): Partial<StudentFormValues> {
  const text = ENROLLMENT_FIELDS.filter((name) => name !== "classesToday" && formData.has(name));
  return {
    ...Object.fromEntries(text.map((name) => [name, String(formData.get(name))])),
    classIds: formData.getAll("classIds").map(String),
  };
}

/**
 * O que vai valer do que está digitado, como a ação vai ler. O plano escolhido e depois fechado (a pessoa trocou
 * para "Veio experimentar") continua guardado, mas não é enviado.
 */
export function enrollmentValues(
  { dataNotice, guardianIsLegal, ...values }: StudentFormValues,
  today: string,
): EnrollmentValues {
  const checked = (box: string | boolean) => (box === true || box === "on" ? "on" : "");
  return {
    ...values,
    planId: values.situation === "enrolled" ? values.planId : "",
    dataNotice: checked(dataNotice),
    guardianIsLegal: checked(guardianIsLegal),
    classesToday: today,
  };
}
