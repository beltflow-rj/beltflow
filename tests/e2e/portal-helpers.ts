import { createHash } from "node:crypto";

import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

import { PORTAL_TERMS_VERSION, PORTAL_TERMS_VERSION_LABEL } from "@/components/portal/terms";

import { type Client, DEMO_ACADEMY_ID, letterSuffix } from "./certificates-helpers";
import {
  card,
  DEMO,
  DEMO_PASSWORD,
  signIn,
  signUpAndConfirm,
  supabaseAs,
  todayInAcademy,
  waitForHydration,
} from "./helpers";

// Sprint 07a — apoio dos specs do portal do aluno e do responsável (portal.spec.ts e
// portal-mobile.spec.ts).
//
// Re-executável sem `npm run db:reset`: as contas do seed (demo.aluno, demo.responsavel e
// demo.naoconferido) só são LIDAS. Tudo o que muda (convite, aceite, conferência do vínculo,
// revogação) acontece com alunos, responsáveis e contas novos, criados pelo próprio teste pela API
// (como o app) e com e-mails únicos @beltflow.test; no fim, os alunos criados são arquivados
// (arquivar também corta o portal na hora).

export { PORTAL_TERMS_VERSION };

export const DEMO_SLUG = "academia-demo";

/** Contas do portal no seed (senha BeltFlow2026). */
export const PORTAL = {
  /** Bia (registro 32), adulta, com conta: vê só a si mesma. */
  student: "demo.aluno@beltflow.test",
  /** Responsável legal CONFERIDO da Lia (9 anos) e do Davi (14). */
  guardian: "demo.responsavel@beltflow.test",
  /** Responsável legal NÃO conferido do Leo (nascido em 29/02): não vê nada. */
  unverified: "demo.naoconferido@beltflow.test",
} as const;

/** Alunos do bloco da 07a no seed (ids fixos). */
export const SEED_STUDENTS = {
  lia: "c7a00000-0000-4000-8000-000000000035",
  davi: "c7a00000-0000-4000-8000-000000000036",
  /** 17 anos e 364 dias, com responsável legal conferido (sem conta). */
  rui: "c7a00000-0000-4000-8000-000000000037",
  /** 18 anos completos hoje, com o mesmo responsável legal conferido. */
  caio: "c7a00000-0000-4000-8000-000000000038",
  /** Filho do responsável NÃO conferido. */
  leo: "c7a00000-0000-4000-8000-000000000039",
} as const;

/** Caminho de uma aba do portal (como portalPath do app), com o `?aluno=` quando vier. */
export function portalUrl(slug: string = DEMO_SLUG, segment = "", studentId?: string): string {
  const base = `/portal/${slug}${segment ? `/${segment}` : ""}`;
  return studentId ? `${base}?aluno=${encodeURIComponent(studentId)}` : base;
}

export const portalPdfUrl = (certificateId: string, slug: string = DEMO_SLUG) =>
  `/portal/${slug}/certificados/${certificateId}/pdf`;
export const teamPdfUrl = (certificateId: string, slug: string = DEMO_SLUG) =>
  `/app/${slug}/certificates/${certificateId}/pdf`;
export const studentFichaUrl = (studentId: string, slug: string = DEMO_SLUG) =>
  `/app/${slug}/students/${studentId}`;
export const guardianEditUrl = (guardianId: string, slug: string = DEMO_SLUG) =>
  `/app/${slug}/guardians/${guardianId}/edit`;

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Entra com uma conta, começando sem sessão. */
export async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

/** Um segundo navegador (outra sessão), com as mesmas opções do projeto (baseURL, celular…). */
export async function otherSession(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  const {
    baseURL,
    locale,
    timezoneId,
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    deviceScaleFactor,
  } = testInfo.project.use;
  return browser.newContext({
    baseURL,
    locale,
    timezoneId,
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    deviceScaleFactor,
  });
}

// ------------------------------------------------------------------------------ dados do seed

/** Id de um aluno da Academia Demo pelo número de registro (o da Bia é gerado no seed). */
export async function studentIdByRegistration(owner: Client, registration: number) {
  const { data, error } = await owner
    .from("students")
    .select("id")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .eq("registration_number", registration)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

export type CertificateInfo = { id: string; number: string; revoked: boolean };

/** Certificados (ativos e cancelados) de um aluno, pelo dono (a equipe lê a tabela). */
export async function certificatesOfStudent(
  owner: Client,
  studentId: string,
): Promise<CertificateInfo[]> {
  const { data, error } = await owner
    .from("certificates")
    .select("id, number, revoked_at, graduations!inner(student_id)")
    .eq("graduations.student_id", studentId)
    .order("issued_at");
  expect(error, error?.message).toBeNull();
  return (data ?? []).map((row) => ({
    id: row.id,
    number: row.number,
    revoked: row.revoked_at !== null,
  }));
}

/** Bia (demo.aluno): o id, o certificado ativo e o cancelado do seed; e o do Bruno (outro aluno). */
export async function seedPortalData() {
  const owner = await supabaseAs(DEMO.owner);
  const bia = await studentIdByRegistration(owner, 32);
  const bruno = await studentIdByRegistration(owner, 3);
  const biaCerts = await certificatesOfStudent(owner, bia);
  const brunoCerts = await certificatesOfStudent(owner, bruno);
  const active = biaCerts.find((c) => !c.revoked);
  const revoked = biaCerts.find((c) => c.revoked);
  const brunoActive = brunoCerts.find((c) => !c.revoked);
  expect(active, "certificado ativo da Bia no seed").toBeTruthy();
  expect(revoked, "certificado cancelado da Bia no seed").toBeTruthy();
  expect(brunoActive, "certificado ativo do Bruno no seed").toBeTruthy();
  return { bia, bruno, biaActive: active!, biaRevoked: revoked!, brunoActive: brunoActive! };
}

// --------------------------------------------------------------------- datas (fuso da academia)

/** Data de nascimento de quem faz `years` anos hoje, mais `plusDays` dias (1 = faz amanhã). */
export function birthDateYearsAgo(years: number, plusDays = 0): string {
  const [y, m, d] = todayInAcademy().split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y - years, m - 1, d));
  // 29/02 num ano sem 29/02: o Date passa para 01/03, como o `interval` do Postgres não faz; os
  // testes rodam em dias comuns, e a conta fica explícita aqui.
  date.setUTCDate(date.getUTCDate() + plusDays);
  return date.toISOString().slice(0, 10);
}

// ----------------------------------------------------------------- alunos e responsáveis (API)

const createdStudents: string[] = [];

/** E-mail único e sintético para uma conta nova. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${letterSuffix()}@beltflow.test`;
}

/** Aluno novo da Academia Demo pelo dono (create_student). Arquivado no fim do teste. */
export async function createStudent(
  owner: Client,
  input: {
    name: string;
    birthDate: string;
    email?: string | null;
    status?: "active" | "experimental";
  },
): Promise<string> {
  const { data, error } = await owner.rpc("create_student", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_full_name: input.name,
    p_birth_date: input.birthDate,
    p_email: (input.email ?? null) as unknown as string,
    p_phone: null as unknown as string,
    p_status: input.status ?? "active",
    p_enrolled_on: todayInAcademy(),
    p_declared_belt: "white",
    p_declared_degree: 0,
    p_notice_version: "e2e-v1",
  });
  expect(error, error?.message).toBeNull();
  createdStudents.push(data as string);
  return data as string;
}

/** Responsável novo da Academia Demo pelo dono (create_guardian), com e-mail no cadastro. */
export async function createGuardian(owner: Client, name: string, email: string): Promise<string> {
  const { data, error } = await owner.rpc("create_guardian", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_full_name: name,
    p_email: email,
    p_phone: null as unknown as string,
  });
  expect(error, error?.message).toBeNull();
  return data as string;
}

/** Vínculo de responsável legal (link_guardian), ainda NÃO conferido. */
export async function linkLegalGuardian(owner: Client, studentId: string, guardianId: string) {
  const { error } = await owner.rpc("link_guardian", {
    p_student_id: studentId,
    p_guardian_id: guardianId,
    p_relationship: "mother",
    p_is_legal: true,
  });
  expect(error, error?.message).toBeNull();
}

/** Limpeza do afterEach: arquiva os alunos criados (o portal deles cai na hora). */
export async function cleanupPortalStudents(): Promise<void> {
  const ids = createdStudents.splice(0);
  if (ids.length === 0) return;
  const owner = await supabaseAs(DEMO.owner);
  for (const id of ids) {
    const { error } = await owner.rpc("set_student_archived", {
      p_student_id: id,
      p_archived: true,
    });
    expect(error, error?.message).toBeNull();
  }
}

// ------------------------------------------------------------------------ telas da equipe

/** A seção "Acesso ao portal" da ficha do aluno ou da edição do responsável. */
export function portalAccessSection(page: Page) {
  return card(page, "Acesso ao portal");
}

/**
 * Na seção "Acesso ao portal" já aberta, toca em "Convidar" e devolve o token do link que aparece
 * uma vez só (o link e a mensagem pronta).
 */
export async function inviteFromSection(page: Page): Promise<string> {
  const section = portalAccessSection(page);
  const invite = section.getByRole("button", { name: "Convidar" });
  await waitForHydration(invite);
  await invite.click();
  const created = section.getByRole("status");
  await expect(created).toContainText("Convite criado. Copie e mande pelo canal que preferir.");
  await expect(created.getByRole("button", { name: "Copiar link" })).toBeVisible();
  await expect(created.getByRole("button", { name: "Copiar mensagem" })).toBeVisible();
  const text = await created.innerText();
  // A mensagem pronta: o nome da academia, o e-mail a usar (mascarado), a validade e o link.
  expect(text).toContain("Academia Demo");
  expect(text).toMatch(/com o e-mail \S\*\*\*@\S+\./);
  expect(text).toMatch(/O link vale até \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}, uma vez só: /);
  const token = /\/invite\/portal\/([A-Za-z0-9_-]{43})/.exec(text)?.[1];
  expect(token, "o link do convite não apareceu").toBeTruthy();
  return token!;
}

/** Toca num botão de duas etapas (ConfirmAction) e na confirmação. */
export async function confirmTwoStep(scope: Locator, trigger: string | RegExp, confirm: string) {
  const button = scope.getByRole("button", { name: trigger });
  await waitForHydration(button);
  await button.click();
  await scope.getByRole("button", { name: confirm }).click();
}

// ------------------------------------------------------------------- aceite (pessoa convidada)

/** Na página do convite, com a conta conectada: marca que leu os termos e aceita. */
export async function acceptInvite(page: Page) {
  const accept = page.getByLabel(
    "Li e aceito os termos de uso e a política de privacidade da BeltFlow.",
  );
  await waitForHydration(accept);
  await accept.check();
  await page.getByRole("button", { name: "Aceitar convite" }).click();
}

/**
 * A pessoa convidada, sem sessão, abre o link, toca em "Criar conta", cria a conta (e-mail
 * confirmado no Mailpit), volta ao convite, vê os termos, aceita e entra no portal da academia.
 */
export async function signUpAndAccept(
  page: Page,
  token: string,
  fullName: string,
  email: string,
  opts: { expectPortalStudent?: boolean } = {},
) {
  const invitePath = `/invite/portal/${token}`;
  await page.context().clearCookies();
  await page.goto(invitePath);
  // Sem sessão, a tela diz qual e-mail usar; "Criar conta" é a ação principal.
  await expect(
    page.getByText("com o mesmo e-mail que a academia tem no seu cadastro"),
  ).toBeVisible();
  const create = page.getByRole("link", { name: "Criar conta" });
  await expect(create).toHaveAttribute("href", `/signup?next=${encodeURIComponent(invitePath)}`);
  await expect(create).toHaveAttribute("data-variant", "action");
  await expect(page.getByRole("link", { name: "Já tenho conta" })).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(invitePath)}`,
  );

  await signUpAndConfirm(page, fullName, email, invitePath);
  await page.waitForURL((url) => url.pathname === invitePath);

  await expect(page.getByRole("heading", { name: "Convite para o portal" })).toBeVisible();
  // A versão técnica não aparece; a versão em palavras, sim (a técnica vai no aceite).
  await expect(page.getByText(PORTAL_TERMS_VERSION_LABEL)).toBeVisible();
  await expect(page.getByText(PORTAL_TERMS_VERSION)).toHaveCount(0);
  await acceptInvite(page);
  if (opts.expectPortalStudent !== false) {
    await page.waitForURL((url) => url.pathname === portalUrl());
  }
}
