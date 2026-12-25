import type { PlanValues } from "@/components/finance/student/plan-fields";
import type { EnrollmentValues } from "@/lib/students/enrollment";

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
