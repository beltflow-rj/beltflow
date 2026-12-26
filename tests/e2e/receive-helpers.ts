import { addMonths, competenceOf } from "@/lib/finance/domain";

import { expect } from "./fixtures";
import { localSupabaseEnv, PASSWORD, supabaseAs, todayInAcademy, uniqueSuffix } from "./helpers";
import { addMember, addPlan, createEnrollAcademy, type EnrollAcademy } from "./new-student-helpers";
import { ok } from "./portal-invites-helpers";

// Sprint 19c: apoio dos E2E do professor que registra pagamentos (receive-payments.spec.ts e receive-rules.spec.ts). Cada
// cenário é uma academia nova, com dados sintéticos.

export const none = null as unknown as string;
export const noNumber = null as unknown as number;
export const today = todayInAcademy();
export const month = competenceOf(today);
export const lastMonth = addMonths(month, -1);
export type Scene = {
  academy: EnrollAcademy;
  teacher: string;
  membershipId: string;
  ana: { id: string; name: string };
  bruno: { id: string; name: string };
  guardian: string;
};

/** Uma academia com um professor, a Ana (adulta, dois meses em aberto) e o Bruno (menor, com responsável). */
export async function scene(allowed: boolean): Promise<Scene> {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const { owner, academyId } = academy;
  const teacher = await addMember(academy, "instructor");
  const plan = await addPlan(academy, `Plano secreto ${id}`, 12000);
  const student = async (name: string, birthDate: string, phone: string) => {
    const studentId = ok(
      await owner.rpc("create_student", {
        ...{ p_academy_id: academyId, p_full_name: name, p_birth_date: birthDate },
        ...{ p_email: none, p_phone: phone, p_status: "experimental" as const },
        ...{ p_enrolled_on: lastMonth, p_declared_belt: "white" as const },
        ...{ p_declared_degree: 0, p_notice_version: "e2e-v1" },
      }),
    );
    ok(
      await owner.rpc("subscribe_student", {
        ...{ p_student_id: studentId, p_plan_id: plan, p_starts_on: lastMonth },
        ...{ p_discount_kind: "fixed" as const, p_discount_value: 1000 },
        ...{ p_due_day: noNumber, p_notes: none },
      }),
    );
    return { id: studentId, name };
  };
  const ana = await student(`Anabela Souza ${id}`, "1992-08-14", "21977776666");
  const bruno = await student(`Bruno Lima ${id}`, "2016-08-14", none);
  const guardian = `Carla Responsavel ${id}`;
  const guardianId = ok(
    await owner.rpc("create_guardian", {
      ...{ p_academy_id: academyId, p_full_name: guardian, p_email: none },
      p_phone: "21966665555",
    }),
  );
  const { error } = await owner.rpc("link_guardian", {
    ...{ p_student_id: bruno.id, p_guardian_id: guardianId },
    ...{ p_relationship: "mother" as const, p_is_legal: true },
  });
  expect(error, error?.message).toBeNull();
  for (const competence of [lastMonth, month])
    ok(await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence: competence }));
  const membershipId = ok(
    await owner
      .from("academy_memberships")
      .select("id")
      .eq("academy_id", academyId)
      .eq("role", "instructor")
      .single(),
  ).id;
  const made = { academy, teacher, membershipId, ana, bruno, guardian };
  if (allowed) await setMark(made, true);
  return made;
}

export async function setMark({ academy, membershipId }: Scene, allowed: boolean) {
  const { error } = await academy.owner.rpc("set_payment_recorder", {
    p_membership_id: membershipId,
    p_allowed: allowed,
  });
  expect(error, error?.message).toBeNull();
}

export const payments = async ({ academy }: Scene) =>
  ok(
    await academy.owner
      .from("payments")
      .select("id, amount_cents, method, paid_on, recorded_by")
      .eq("academy_id", academy.academyId)
      .order("recorded_at"),
  );
export const invoiceOf = async ({ academy }: Scene, studentId: string, competence: string) =>
  ok(
    await academy.owner
      .from("invoices")
      .select("id")
      .eq("student_id", studentId)
      .eq("competence", competence)
      .single(),
  ).id;

/** A API como o professor (ou quem tentar passar por ela) a usa, com o endereço e os cabeçalhos que quiser. */
export async function rawApi(email: string) {
  const { url, key } = localSupabaseEnv();
  const { data } = await (await supabaseAs(email, PASSWORD)).auth.getSession();
  return async (
    fn: string,
    body: Record<string, unknown>,
    query = "",
    headers: Record<string, string> = {},
  ) => {
    const reply = await fetch(`${url}/rest/v1/rpc/${fn}${query}`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${data.session!.access_token}`,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
    });
    return { status: reply.status, text: await reply.text() };
  };
}
