import { expect } from "@playwright/test";

import { type BillingAcademy, confirmedAccount } from "./billing-helpers";
import type { Client } from "./certificates-helpers";
import { addDaysIso, PASSWORD, supabaseAs, todayInAcademy } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";

// Sprint 15 — apoio do E2E de "Ainda não vieram" (never-came.spec.ts). Academia descartável, com tudo feito pela
// API, como o app faz: o dono matricula com data de até 30 dias atrás e registra as aulas que já passaram. A
// Academia Demo fica de fora.

const none = null as unknown as string;
const noNumber = null as unknown as number;

export const actionsUrl = (slug: string) => `/app/${slug}/actions`;
export const neverCameUrl = (slug: string) => `${actionsUrl(slug)}?show=never`;

export type NeverCameAcademy = BillingAcademy & { id: string; owner: Client };
type Role = "admin" | "instructor" | "financial";
type Mark = "present" | "absent" | "excused";
/** Desde quando os alunos do teste estão na turma. O dono matricula com até 30 dias de atraso. */
const ENROLLED_DAYS_AGO = 28;

/** O dado da resposta da API; com erro, o teste para nele. */
function ok<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

/** O dia (AAAA-MM-DD) de `days` dias atrás, no fuso da academia. */
export const daysAgo = (days: number) => addDaysIso(todayInAcademy(), -days);

export async function createNeverCameAcademy(id: string): Promise<NeverCameAcademy> {
  const academy = await createPilotAcademy(id);
  return { ...academy, id, owner: await supabaseAs(academy.ownerEmail, PASSWORD) };
}

/** Põe na equipe: uma conta nova ou, com `email`, a de quem já tem conta. Devolve o e-mail. */
export async function addMember(
  { academyId, id, owner }: NeverCameAcademy,
  role: Role,
  email?: string,
): Promise<string> {
  const member = email ?? `${role}-naovieram-${id}@beltflow.test`;
  const token = ok(
    await owner.rpc("create_invitation", {
      p_academy_id: academyId,
      p_email: member,
      p_role: role,
    }),
  );
  if (!email) await confirmedAccount(member, `Equipe ${role} ${id}`);
  ok(await (await supabaseAs(member, PASSWORD)).rpc("accept_invitation", { p_token: token }));
  return member;
}

/** Turma sem grade (as aulas do teste são extras). Devolve o id. */
export async function addClass(
  { academyId, owner }: NeverCameAcademy,
  name: string,
): Promise<string> {
  return ok(
    await owner.rpc("save_class", {
      p_academy_id: academyId,
      p_class_id: none,
      p_name: name,
      p_audience: "all",
      p_min_age: noNumber,
      p_max_age: noNumber,
      p_default_instructor_id: none,
      p_capacity: noNumber,
      p_schedules: [],
    }),
  );
}

/** Aluno adulto, matriculado nas turmas há ENROLLED_DAYS_AGO dias. Devolve o id. */
export async function addStudent(
  { academyId, owner }: NeverCameAcademy,
  name: string,
  classIds: string[],
  status: "active" | "experimental" = "active",
): Promise<string> {
  const studentId = ok(
    await owner.rpc("create_student", {
      p_academy_id: academyId,
      p_full_name: name,
      p_birth_date: "1995-05-20",
      p_email: none,
      p_phone: none,
      p_status: status,
      p_enrolled_on: daysAgo(ENROLLED_DAYS_AGO),
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    }),
  );
  for (const classId of classIds) {
    ok(
      await owner.rpc("enroll_student", {
        p_class_id: classId,
        p_student_id: studentId,
        p_starts_on: daysAgo(ENROLLED_DAYS_AGO),
      }),
    );
  }
  return studentId;
}

/** A chamada de uma aula extra de `days` dias atrás, com as marcações. Devolve o id da aula. */
export async function addRoll(
  { owner }: NeverCameAcademy,
  classId: string,
  days: number,
  marks: Record<string, Mark>,
): Promise<string> {
  const sessionId = ok(
    await owner.rpc("open_session", {
      p_class_id: classId,
      p_schedule_id: none,
      p_session_date: daysAgo(days),
      p_start_time: "19:00",
      p_duration_minutes: 60,
    }),
  );
  ok(
    await owner.rpc("record_attendance", {
      p_session_id: sessionId,
      p_entries: Object.entries(marks).map(([student_id, status]) => ({ student_id, status })),
    }),
  );
  return sessionId;
}
