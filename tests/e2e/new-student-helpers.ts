import { expect, type Locator } from "@playwright/test";

import { type BillingAcademy, confirmedAccount } from "./billing-helpers";
import type { Client } from "./finance-helpers";
import { addDaysIso, PASSWORD, supabaseAs, todayInAcademy } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";

// Sprint 17, parte A — apoio do E2E do aluno novo num formulário só (new-student.spec.ts). Academia descartável por
// teste, com dados inventados: a Academia Demo fica de fora.

const none = null as unknown as string;
const noNumber = null as unknown as number;

export type EnrollAcademy = BillingAcademy & { id: string; owner: Client };
type Role = "admin" | "instructor" | "financial";

/** O dado da resposta da API; com erro, o teste para nele. */
export function ok<T>({
  data,
  error,
}: {
  data: T;
  error: { message: string } | null;
}): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

export async function createEnrollAcademy(id: string): Promise<EnrollAcademy> {
  const academy = await createPilotAcademy(id);
  return { ...academy, id, owner: await supabaseAs(academy.ownerEmail, PASSWORD) };
}

/** Uma conta nova na equipe. Devolve o e-mail. */
export async function addMember(
  { academyId, id, owner }: EnrollAcademy,
  role: Role,
): Promise<string> {
  const email = `${role}-matricula-${id}@beltflow.test`;
  const token = ok(
    await owner.rpc("create_invitation", {
      p_academy_id: academyId,
      p_email: email,
      p_role: role,
    }),
  );
  await confirmedAccount(email, `Equipe ${role} ${id}`);
  ok(await (await supabaseAs(email, PASSWORD)).rpc("accept_invitation", { p_token: token }));
  return email;
}

/** Turma com aula todos os dias, às 19:00: a chamada de hoje sempre existe. Devolve o id. */
export async function addClass(
  { academyId, owner }: EnrollAcademy,
  name: string,
  ages: { min?: number; max?: number } = {},
): Promise<string> {
  return ok(
    await owner.rpc("save_class", {
      p_academy_id: academyId,
      p_class_id: none,
      p_name: name,
      p_audience: "all",
      p_min_age: ages.min ?? noNumber,
      p_max_age: ages.max ?? noNumber,
      p_default_instructor_id: none,
      p_capacity: noNumber,
      p_schedules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        starts_at: "19:00",
        duration_minutes: 60,
      })),
    }),
  );
}

/** Plano de mensalidade. Devolve o id. */
export async function addPlan(
  { academyId, owner }: EnrollAcademy,
  name: string,
  cents: number,
): Promise<string> {
  return ok(
    await owner.rpc("save_membership_plan", {
      p_academy_id: academyId,
      p_plan_id: none,
      p_name: name,
      p_amount_cents: cents,
      p_description: none,
    }),
  );
}

/** Interessado cadastrado na recepção: para si ou, com `child`, para o filho; `classId`: a turma pedida. Devolve o id. */
export async function addLead(
  { academyId, owner }: EnrollAcademy,
  { name, child, classId }: { name: string; child?: string; classId?: string },
): Promise<string> {
  return ok(
    await owner.rpc("create_lead", {
      p_academy_id: academyId,
      p_source: "walk_in",
      p_full_name: name,
      p_phone: "20977776666",
      p_email: "",
      p_for_minor: child !== undefined,
      p_participant_first_name: child ?? "",
      p_participant_age: child ? 8 : 30,
      p_class_id: classId ?? none,
      p_preferred_period: none,
      p_message: none,
    }),
  );
}

/** O que ficou gravado do aluno: situação, responsáveis, turmas abertas e planos. */
export async function enrolled({ owner }: EnrollAcademy, studentId: string) {
  const [student, guardians, classes, plans] = await Promise.all([
    owner.from("students").select("status").eq("id", studentId).single(),
    owner
      .from("student_guardians")
      .select("relationship, is_legal_guardian")
      .eq("student_id", studentId),
    owner
      .from("class_enrollments")
      .select("class_id, starts_on")
      .eq("student_id", studentId)
      .is("ends_on", null),
    owner
      .from("student_subscriptions")
      .select("discount_kind, discount_value, starts_on")
      .eq("student_id", studentId),
  ]);
  return {
    status: ok(student).status,
    guardians: ok(guardians),
    classes: ok(classes),
    plans: ok(plans),
  };
}

/** O dia (AAAA-MM-DD) de `days` dias atrás, no fuso da academia. */
export const daysAgo = (days: number) => addDaysIso(todayInAcademy(), -days);

/**
 * Conta os toques de quem cadastra: um por campo, botão, caixa ou link, e dois por lista de escolha (abrir e
 * escolher). Rolar e digitar não contam. O mesmo contador mede o caminho antigo e o novo.
 */
export class Taps {
  count = 0;
  /** Campo, botão, caixa ou link. */
  async press(target: Locator) {
    this.count += 1;
    await target.click();
  }
  async fill(field: Locator, value: string) {
    this.count += 1;
    await field.fill(value);
  }
  async check(box: Locator) {
    this.count += 1;
    await box.check();
  }
  async choose(list: Locator, option: string | { label: string }) {
    this.count += 2;
    await list.selectOption(option);
  }
}
