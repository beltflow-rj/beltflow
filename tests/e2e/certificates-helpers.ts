import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type APIResponse, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

import { RENDER_VERSION } from "@/lib/certificates/types";
import type { Database } from "@/types/database";

import {
  card,
  DEMO,
  DEMO_PASSWORD,
  getConfirmationLink,
  PASSWORD,
  SUPER_ADMIN,
  supabaseAnon,
  supabaseAs,
  todayInAcademy,
} from "./helpers";

// Sprint 06a — apoio dos specs de certificados (certificates.spec.ts e certificates-mobile.spec.ts).
//
// Re-executável sem `npm run db:reset`: cada teste cria os PRÓPRIOS alunos e graduações pela API
// (como o app). O `cleanupCertificates` (afterEach) anula as graduações criadas (a anulação cancela
// o certificado ativo na mesma transação) e arquiva os alunos: graduação anulada sai das listas de
// /graduation/certificates. Certificados nunca se apagam (é a regra do produto): ficam cancelados.

export type Client = SupabaseClient<Database>;
type BeltColor = Database["public"]["Enums"]["belt_color"];
type BeltTrack = Database["public"]["Enums"]["belt_track"];

/** Academia Demo do seed. */
export const DEMO_ACADEMY_ID = "d0000000-0000-4000-8000-000000000001";
/** Professora com a marca "Aprova graduações" no seed ("Professora Convidada (teste)"). */
export const APPROVER = "demo.aprovador@beltflow.test";
export const OWNER_NAME = "Mestre Demo (teste)";
export { RENDER_VERSION };

// ------------------------------------------------------------------------------------- datas

/** Soma dias a uma data AAAA-MM-DD. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-19" → "19/12/2026". */
export function formatDateBR(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Sufixo único só com letras (o nome do aluno vai no PDF e na busca; dígitos poderiam casar com
 * o número de um certificado).
 */
export function letterSuffix(): string {
  const raw = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  return raw.replace(/\d/g, (d) => "abcdefghij"[Number(d)] ?? "x");
}

// ------------------------------------------------------------------- alunos e graduações (API)

const createdStudents: { academyId: string; id: string; owner: () => Promise<Client> }[] = [];

/** Id da faixa (belt_levels) de uma trilha na academia. */
export async function levelId(
  client: Client,
  academyId: string,
  track: BeltTrack,
  belt: BeltColor,
): Promise<string> {
  const { data: system, error: systemError } = await client
    .from("belt_systems")
    .select("id")
    .eq("academy_id", academyId)
    .eq("track", track)
    .single();
  expect(systemError, systemError?.message).toBeNull();
  const { data, error } = await client
    .from("belt_levels")
    .select("id")
    .eq("system_id", system!.id)
    .eq("belt", belt)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

/**
 * Aluno adulto novo, na branca sem grau desde 3 anos antes de `graduatedOn` (faixa confirmada
 * pelo dono), promovido por `approver` (padrão: o dono) em `graduatedOn` (padrão: hoje) para
 * `to` (padrão: faixa azul). Com `to.belt = "white"` e `degree = 1`, é um grau (não certificável
 * por padrão). Devolve os ids do aluno e da graduação.
 */
export async function graduatedStudent(
  owner: Client,
  name: string,
  opts: {
    approver?: Client;
    academyId?: string;
    graduatedOn?: string;
    to?: { belt: BeltColor; degree: number };
    ownerClient?: () => Promise<Client>;
  } = {},
): Promise<{ studentId: string; graduationId: string; graduatedOn: string }> {
  const academyId = opts.academyId ?? DEMO_ACADEMY_ID;
  const graduatedOn = opts.graduatedOn ?? todayInAcademy();
  const to = opts.to ?? { belt: "blue", degree: 0 };
  const created = await owner.rpc("create_student", {
    p_academy_id: academyId,
    p_full_name: name,
    p_birth_date: "1990-06-20",
    p_email: null as unknown as string,
    p_phone: null as unknown as string,
    p_status: "active",
    p_enrolled_on: addDays(graduatedOn, -3 * 365),
    p_declared_belt: "white",
    p_declared_degree: 0,
    p_notice_version: "e2e-v1",
  });
  expect(created.error, created.error?.message).toBeNull();
  const studentId = created.data as string;
  createdStudents.push({
    academyId,
    id: studentId,
    owner: opts.ownerClient ?? (() => supabaseAs(DEMO.owner)),
  });

  const white = await levelId(owner, academyId, "adults", "white");
  const confirmed = await owner.rpc("confirm_starting_belt", {
    p_student_id: studentId,
    p_level_id: white,
    p_degree: 0,
    p_belt_since: addDays(graduatedOn, -3 * 365),
    p_degree_since: null as unknown as string,
    p_prior_kids_belt: null as unknown as BeltColor,
    p_notes: null as unknown as string,
    p_justification: null as unknown as string,
  });
  expect(confirmed.error, confirmed.error?.message).toBeNull();

  const target = await levelId(owner, academyId, "adults", to.belt);
  const approved = await (opts.approver ?? owner).rpc("approve_graduation", {
    p_student_id: studentId,
    p_level_id: target,
    p_degree: to.degree,
    p_graduated_on: graduatedOn,
    p_official_exceptions: [],
    p_notes: null as unknown as string,
    p_justification: "Graduação de teste do E2E de certificados (dados fictícios).",
  });
  expect(approved.error, approved.error?.message).toBeNull();
  return { studentId, graduationId: approved.data as string, graduatedOn };
}

/** Emite o certificado pela RPC (como o app) e devolve o id. */
export async function issueViaApi(
  client: Client,
  graduationId: string,
  requestId: string = crypto.randomUUID(),
): Promise<string> {
  const { data, error } = await client.rpc("issue_certificate", {
    p_graduation_id: graduationId,
    p_request_id: requestId,
    p_render_version: RENDER_VERSION,
  });
  expect(error, error?.message).toBeNull();
  return data as string;
}

export type CertificateRow = {
  id: string;
  number: string;
  revoked_at: string | null;
  revocation_reason: string | null;
  issued_by: string;
};

/** Certificados de uma graduação (ativos e cancelados), do mais antigo ao mais novo. */
export async function certificatesOf(
  client: Client,
  graduationId: string,
): Promise<CertificateRow[]> {
  const { data, error } = await client
    .from("certificates")
    .select("id, number, revoked_at, revocation_reason, issued_by")
    .eq("graduation_id", graduationId)
    .order("issued_at");
  expect(error, error?.message).toBeNull();
  return (data ?? []) as CertificateRow[];
}

/**
 * Limpeza do afterEach: anula a graduação ativa mais recente de cada aluno criado (repetindo até
 * não sobrar nenhuma fora o ponto de partida; a anulação cancela o certificado ativo) e arquiva o
 * aluno. Falha alto se algo não sair.
 */
export async function cleanupCertificates(): Promise<void> {
  for (const { id, owner: ownerClient } of createdStudents.splice(0)) {
    const owner = await ownerClient();
    for (let i = 0; i < 5; i++) {
      const { data: grads, error } = await owner
        .from("graduations")
        .select("id, kind")
        .eq("student_id", id)
        .is("voided_at", null)
        .neq("kind", "starting_point")
        .order("graduated_on", { ascending: false })
        .order("approved_at", { ascending: false })
        .limit(1);
      expect(error, error?.message).toBeNull();
      const latest = grads?.[0];
      if (!latest) break;
      const voided = await owner.rpc("void_graduation", {
        p_graduation_id: latest.id,
        p_reason: "Limpeza do E2E de certificados.",
      });
      expect(voided.error, voided.error?.message).toBeNull();
    }
    const archived = await owner.rpc("set_student_archived", {
      p_student_id: id,
      p_archived: true,
    });
    expect(archived.error, archived.error?.message).toBeNull();
  }
}

// ------------------------------------------------------------------------------ outra academia

export type OtherAcademy = {
  academyId: string;
  slug: string;
  ownerEmail: string;
  owner: () => Promise<Client>;
  certificateId: string;
};

/**
 * Academia nova (Super Admin), com dono de verdade (cadastro + e-mail confirmado no Mailpit +
 * convite aceito), ficha de professor para o dono, um aluno promovido e um certificado emitido.
 * Para os testes de isolamento: o certificado dela nunca aparece para quem é da Academia Demo.
 */
export async function createOtherAcademy(id: string): Promise<OtherAcademy> {
  const slug = `cert-e2e-${id}`;
  const ownerEmail = `mestre-cert-${id}@beltflow.test`;
  const admin = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
  const created = await admin.rpc("create_academy", {
    p_name: `Academia Certificados E2E ${id}`,
    p_slug: slug,
    p_owner_email: ownerEmail,
  });
  expect(created.error, created.error?.message).toBeNull();
  const academyId = created.data![0]!.academy_id;
  const token = created.data![0]!.invitation_token;

  const signUp = await supabaseAnon().auth.signUp({
    email: ownerEmail,
    password: PASSWORD,
    options: { data: { full_name: `Mestre Certificados ${id}` } },
  });
  expect(signUp.error, signUp.error?.message).toBeNull();
  const confirmation = await fetch(await getConfirmationLink(ownerEmail), { redirect: "manual" });
  expect(confirmation.status).toBeLessThan(400);

  const ownerClient = () => supabaseAs(ownerEmail, PASSWORD);
  const owner = await ownerClient();
  const accepted = await owner.rpc("accept_invitation", { p_token: token });
  expect(accepted.error, accepted.error?.message).toBeNull();
  const { data: membership } = await owner
    .from("academy_memberships")
    .select("id")
    .eq("academy_id", academyId)
    .eq("role", "owner")
    .single();
  const instructor = await owner.rpc("save_instructor", {
    p_academy_id: academyId,
    p_instructor_id: null as unknown as string,
    p_full_name: `Mestre Certificados ${id}`,
    p_belt: "black",
    p_degree: 3,
    p_membership_id: membership!.id,
    p_active: true,
  });
  expect(instructor.error, instructor.error?.message).toBeNull();

  const { graduationId } = await graduatedStudent(owner, `Aluna Outra Academia ${letterSuffix()}`, {
    academyId,
    ownerClient,
  });
  // O aluno desta academia não entra na limpeza (é a academia do teste, descartável): sai da
  // lista para o afterEach não tentar anular com o dono da Academia Demo.
  createdStudents.splice(
    createdStudents.findIndex((s) => s.academyId === academyId),
    1,
  );
  const certificateId = await issueViaApi(owner, graduationId);
  return { academyId, slug, ownerEmail, owner: ownerClient, certificateId };
}

// --------------------------------------------------------------------------------------- PDF

/** GET de uma rota de PDF com a sessão da página (os cookies do navegador). */
export async function getWithSession(page: Page, href: string): Promise<APIResponse> {
  return page.request.get(href, { failOnStatusCode: false, maxRedirects: 0 });
}

/** href de um link (os links de PDF são <a> comuns). */
export async function hrefOf(link: Locator): Promise<string> {
  const href = await link.getAttribute("href");
  expect(href, "link sem href").toBeTruthy();
  return href!;
}

/**
 * Confere a resposta de uma rota de PDF (200, application/pdf, no-store, começa com %PDF) e
 * devolve os bytes.
 */
export async function expectPdf(response: APIResponse): Promise<Buffer> {
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-type"]).toBe("application/pdf");
  expect(headers["cache-control"]).toBe("no-store");
  const bytes = await response.body();
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  return bytes;
}

/** Lê o PDF com o pdfjs (como um leitor de verdade): o texto de cada página. */
export async function readPdfPages(bytes: Uint8Array): Promise<string[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " "),
    );
  }
  await task.destroy();
  return pages;
}

/** Texto sem espaços: o leitor pode separar trechos de uma mesma linha. */
export const squash = (text: string) => text.replace(/\s+/g, "");

/**
 * Grava o PDF na pasta do teste e roda o `docs/sprints/sprint-06/check-pdf.mjs` nele (fontes
 * embutidas, A4 deitado, número de páginas). Falha com a saída do script se algo não passar.
 */
export function checkPdfFile(bytes: Buffer, testInfo: TestInfo, name: string, pages: number) {
  const file = testInfo.outputPath(`${name}.pdf`);
  writeFileSync(file, bytes);
  const script = path.join(process.cwd(), "docs", "sprints", "sprint-06", "check-pdf.mjs");
  let output = "";
  try {
    output = execFileSync(process.execPath, [script, file, "--pages", String(pages)], {
      encoding: "utf8",
    });
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string };
    throw new Error(`check-pdf.mjs falhou:\n${e.stdout ?? ""}${e.stderr ?? ""}`);
  }
  expect(output).toContain("PDF conferido.");
  expect(output).toContain(`número de páginas = ${pages}`);
}

// ------------------------------------------------------------------------------------- telas

export const studentUrl = (id: string, slug = "academia-demo") => `/app/${slug}/students/${id}`;
export const certificatesUrl = (params: Record<string, string> = {}, slug = "academia-demo") => {
  const usp = new URLSearchParams(params).toString();
  return `/app/${slug}/graduation/certificates${usp ? `?${usp}` : ""}`;
};
export const settingsUrl = (slug = "academia-demo") => `/app/${slug}/settings/certificate`;
export const pdfUrl = (certificateId: string, slug = "academia-demo") =>
  `/app/${slug}/certificates/${certificateId}/pdf`;
export const previewUrl = (version: number, slug = "academia-demo") =>
  `/app/${slug}/settings/certificate/preview?version=${version}`;
export const printUrl = (date: string, slug = "academia-demo") =>
  `/app/${slug}/certificates/print?date=${date}`;

/** Seção "Graduação" da ficha do aluno. */
export function graduationSection(page: Page) {
  return card(page, "Graduação");
}

/** Rótulo do passo nos botões da ficha: "19/12/2026, Azul". */
export function stepLabel(graduatedOn: string, beltLabel = "Azul") {
  return `${formatDateBR(graduatedOn)}, ${beltLabel}`;
}

/** A versão atual do modelo do certificado da Academia Demo (linha inteira). */
export async function currentSettings(client: Client) {
  const { data, error } = await client
    .from("certificate_settings")
    .select("*")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .order("version", { ascending: false })
    .limit(1)
    .single();
  expect(error, error?.message).toBeNull();
  return data!;
}

export { DEMO, DEMO_PASSWORD };
