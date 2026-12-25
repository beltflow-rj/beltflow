import { expect } from "@playwright/test";

import { type BillingAcademy, confirmedAccount } from "./billing-helpers";
import type { Client } from "./certificates-helpers";
import { PASSWORD, supabaseAs, todayInAcademy } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";
import { PORTAL_TERMS_VERSION } from "./portal-helpers";

// Sprint 14 — apoio do E2E do Mural (mural.spec.ts). Academia descartável, com tudo feito pela API, como o app faz:
// duas turmas, um professor e um aluno adulto em cada turma, com a conta do portal ligada. A Academia Demo fica de
// fora: um recado valendo nela desceria a mensalidade no Início do portal, que outros specs medem.

const none = null as unknown as string;
const noNumber = null as unknown as number;

export const muralUrl = (slug: string) => `/app/${slug}/announcements`;

type PortalStudent = { id: string; name: string; email: string };
export type MuralAcademy = BillingAcademy & {
  owner: Client;
  instructorEmail: string;
  /** O id das turmas "Adultos" e "Competição". */
  classes: { adults: string; competition: string };
  /** Quem treina em cada uma. */
  students: { adults: PortalStudent; competition: PortalStudent };
};

/** O dado da resposta da API; com erro, o teste para nele. */
function ok<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

export async function createMuralAcademy(id: string): Promise<MuralAcademy> {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);

  const saveClass = async (name: string) =>
    ok(
      await owner.rpc("save_class", {
        p_academy_id: academy.academyId,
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
  const classes = {
    adults: await saveClass("Adultos"),
    competition: await saveClass("Competição"),
  };

  const instructorEmail = `professor-mural-${id}@beltflow.test`;
  const invite = ok(
    await owner.rpc("create_invitation", {
      p_academy_id: academy.academyId,
      p_email: instructorEmail,
      p_role: "instructor",
    }),
  );
  await confirmedAccount(instructorEmail, `Professor Mural ${id}`);
  const instructor = await supabaseAs(instructorEmail, PASSWORD);
  ok(await instructor.rpc("accept_invitation", { p_token: invite }));

  const portalStudent = async (first: string, classId: string): Promise<PortalStudent> => {
    const name = `${first} Mural ${id}`;
    const email = `${first.toLowerCase()}-mural-${id}@beltflow.test`;
    const studentId = ok(
      await owner.rpc("create_student", {
        p_academy_id: academy.academyId,
        p_full_name: name,
        p_birth_date: "1995-05-20",
        p_email: email,
        p_phone: none,
        p_status: "active",
        p_enrolled_on: todayInAcademy(),
        p_declared_belt: "white",
        p_declared_degree: 0,
        p_notice_version: "e2e-v1",
      }),
    );
    ok(await owner.rpc("enroll_student", { p_class_id: classId, p_student_id: studentId }));
    const [portal] = ok(
      await owner.rpc("create_portal_invitation", {
        p_academy_id: academy.academyId,
        p_kind: "student",
        p_target_id: studentId,
      }),
    );
    await confirmedAccount(email, name);
    const account = await supabaseAs(email, PASSWORD);
    ok(
      await account.rpc("accept_portal_invitation", {
        p_token: portal!.token,
        p_terms_version: PORTAL_TERMS_VERSION,
      }),
    );
    return { id: studentId, name, email };
  };
  const students = {
    adults: await portalStudent("Alice", classes.adults),
    competition: await portalStudent("Caio", classes.competition),
  };
  return { ...academy, owner, instructorEmail, classes, students };
}

/** Tira pela API, como o dono, na versão de agora. */
export async function withdrawAnnouncement({ owner, academyId }: MuralAcademy, id: string) {
  const { updated_at } = ok(
    await owner.from("announcements").select("updated_at").eq("id", id).single(),
  );
  const { error } = await owner.rpc("withdraw_announcement", {
    p_academy_id: academyId,
    p_id: id,
    p_seen_at: updated_at,
  });
  expect(error, error?.message).toBeNull();
}

/** Publica pela API, como o dono. Devolve o id do recado. */
export async function publishAnnouncement(
  { owner, academyId }: MuralAcademy,
  recado: { title: string; body: string; classIds?: string[]; expiresOn: string },
): Promise<string> {
  return ok(
    await owner.rpc("save_announcement", {
      p_academy_id: academyId,
      p_title: recado.title,
      p_body: recado.body,
      p_class_ids: recado.classIds ?? [],
      p_expires_on: recado.expiresOn,
    }),
  );
}
