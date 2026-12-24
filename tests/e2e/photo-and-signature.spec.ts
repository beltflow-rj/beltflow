import { expect, test } from "./fixtures";

import {
  cleanupCertificates,
  type Client,
  expectPdf,
  getWithSession,
  graduatedStudent,
  issueViaApi,
  letterSuffix,
  pdfUrl,
  readPdfPages,
  squash,
  studentUrl,
} from "./certificates-helpers";
import { confirmEmail, PASSWORD, supabaseAnon, supabaseAs, uniqueSuffix } from "./helpers";
import { createPilotAcademy, reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Decisões do fundador de 22/12/2026 (P7 e P3, migration 20270101001300): tirar a foto do aluno com a
// academia suspensa, e o nome atual de quem aprovou no certificado já emitido, inclusive de quem saiu
// da equipe. Academia descartável por teste; dados sintéticos.

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** O corpo do PDF sem espaços: o leitor pode separar as letras de um nome. */
async function pdfText(page: Parameters<typeof getWithSession>[0], href: string) {
  return squash((await readPdfPages(await expectPdf(await getWithSession(page, href)))).join(" "));
}

/** Um professor de verdade na academia, com a ficha e a marca "Aprova graduações". */
async function addApprover(owner: Client, academyId: string, email: string, fullName: string) {
  const invite = await owner.rpc("create_invitation", {
    p_academy_id: academyId,
    p_email: email,
    p_role: "instructor",
  });
  expect(invite.error, invite.error?.message).toBeNull();
  const signUp = await supabaseAnon().auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { full_name: fullName } },
  });
  expect(signUp.error, signUp.error?.message).toBeNull();
  await confirmEmail(email);
  const client = await supabaseAs(email, PASSWORD);
  const accepted = await client.rpc("accept_invitation", { p_token: invite.data as string });
  expect(accepted.error, accepted.error?.message).toBeNull();
  const { data: membership } = await owner
    .from("academy_memberships")
    .select("id")
    .eq("academy_id", academyId)
    .eq("role", "instructor")
    .single();
  const saved = await owner.rpc("save_instructor", {
    p_academy_id: academyId,
    p_instructor_id: null as unknown as string,
    p_full_name: fullName,
    p_belt: "black",
    p_degree: 1,
    p_membership_id: membership!.id,
    p_active: true,
  });
  expect(saved.error, saved.error?.message).toBeNull();
  const marked = await owner.rpc("set_graduation_approver", {
    p_membership_id: membership!.id,
    p_allowed: true,
  });
  expect(marked.error, marked.error?.message).toBeNull();
  return { client, membershipId: membership!.id };
}

test.describe("foto e assinatura", () => {
  test.setTimeout(120_000);
  test.afterEach(cleanupCertificates);

  test("academia suspensa: a equipe tira a foto do aluno, mas não envia outra", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const name = `Aluna Com Foto ${id}`;
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const created = await owner.rpc("create_student", {
      p_academy_id: academy.academyId,
      p_full_name: name,
      p_birth_date: "1990-06-20",
      p_email: null as unknown as string,
      p_phone: null as unknown as string,
      p_status: "active",
      p_enrolled_on: null as unknown as string,
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    });
    expect(created.error, created.error?.message).toBeNull();
    const ficha = studentUrl(created.data as string, academy.slug);
    const photo = page.getByRole("img", { name: `Foto de ${name}` });

    try {
      await loginAs(page, academy.ownerEmail, PASSWORD);
      await page.goto(ficha);
      await page
        .getByLabel("Foto do aluno")
        .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: TINY_PNG });
      await page.getByRole("button", { name: "Enviar foto" }).click();
      await expect(page.getByText("Foto atualizada.")).toBeVisible();
      await expect(photo).toBeVisible();
      const before = await owner
        .from("students")
        .select("photo_path")
        .eq("id", created.data as string)
        .single();
      const path = before.data!.photo_path!;

      // Arquivada (20270101001600): a ficha diz o que falta, sem oferecer o envio; tirar a foto continua lá.
      for (const archived of [true, false]) {
        const { error } = await owner.rpc("set_student_archived", {
          p_student_id: created.data as string,
          p_archived: archived,
        });
        expect(error, error?.message).toBeNull();
        await page.goto(ficha);
        await expect(page.getByText("Aluno arquivado não recebe foto nova.")).toHaveCount(
          archived ? 1 : 0,
        );
        await expect(page.getByRole("button", { name: "Enviar foto" })).toHaveCount(
          archived ? 0 : 1,
        );
        await expect(page.getByRole("button", { name: "Remover foto" })).toBeVisible();
      }

      await suspendAcademy(academy.academyId);
      await page.goto(ficha);
      await expect(photo).toBeVisible();
      await expect(page.getByRole("button", { name: "Enviar foto" })).toHaveCount(0);
      await page.getByRole("button", { name: "Remover foto" }).click();
      await page.getByRole("button", { name: "Confirmar remoção" }).click();
      await expect(page.getByText("Foto removida.")).toBeVisible();
      await expect(photo).toHaveCount(0);

      // Some da ficha e do bucket: não fica um arquivo para trás.
      const after = await owner
        .from("students")
        .select("photo_path")
        .eq("id", created.data as string)
        .single();
      expect(after.data!.photo_path).toBeNull();
      const file = await owner.storage.from("student-photos").download(path);
      expect(file.data).toBeNull();
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });

  test("o dono corrige o nome de quem já saiu da equipe, e o certificado emitido sai com ele", async ({
    page,
  }) => {
    const id = letterSuffix();
    const wrong = `Professora Joana Sliva ${id}`;
    const right = `Professora Joana Silva ${id}`;
    const academy = await createPilotAcademy(id);
    const ownerClient = () => supabaseAs(academy.ownerEmail, PASSWORD);
    const owner = await ownerClient();
    // O dono precisa da ficha dele para confirmar a faixa de partida do aluno.
    const { data: mine } = await owner
      .from("academy_memberships")
      .select("id")
      .eq("academy_id", academy.academyId)
      .eq("role", "owner")
      .single();
    const profile = await owner.rpc("save_instructor", {
      p_academy_id: academy.academyId,
      p_instructor_id: null as unknown as string,
      p_full_name: `Mestre Dono ${id}`,
      p_belt: "black",
      p_degree: 3,
      p_membership_id: mine!.id,
      p_active: true,
    });
    expect(profile.error, profile.error?.message).toBeNull();
    const approver = await addApprover(
      owner,
      academy.academyId,
      `professora-${id}@beltflow.test`,
      wrong,
    );
    const { graduationId } = await graduatedStudent(owner, `Aluno Certificado ${id}`, {
      academyId: academy.academyId,
      approver: approver.client,
      ownerClient,
    });
    const certificateId = await issueViaApi(approver.client, graduationId);
    const removed = await owner.rpc("remove_member", { p_membership_id: approver.membershipId });
    expect(removed.error, removed.error?.message).toBeNull();

    await loginAs(page, academy.ownerEmail, PASSWORD);
    const href = pdfUrl(certificateId, academy.slug);
    expect(await pdfText(page, href)).toContain(squash(wrong));

    await page.goto(`/app/${academy.slug}/instructors`);
    const row = page.getByRole("listitem").filter({ hasText: wrong });
    await expect(row.getByText("Acesso ao painel removido").first()).toBeVisible();
    await row.getByLabel(`Editar ${wrong}`).click();
    // O acesso antigo continua escolhido: é a ligação que leva o nome ao certificado.
    await expect(row.getByLabel("Acesso ao painel")).toHaveValue(approver.membershipId);
    await row.getByLabel("Nome completo").fill(right);
    await row.getByRole("button", { name: "Salvar professor" }).click();
    await expect(page.getByRole("heading", { level: 3, name: right })).toBeVisible();

    const text = await pdfText(page, href);
    expect(text).toContain(squash(right));
    expect(text).not.toContain(squash(wrong));
  });
});
