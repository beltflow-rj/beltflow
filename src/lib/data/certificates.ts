import "server-only";

import type { CertificateSnapshot, ExtraSignature, TemplateKey } from "@/lib/certificates/types";
import { isCalendarDate } from "@/lib/classes/domain";
import type { AcademyContext } from "@/lib/data/academies";
import { isUuid } from "@/lib/data/classes";
import { can } from "@/lib/permissions/roles";
import type { BeltColor } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// DAL dos certificados de graduação (Sprint 06a; contrato em docs/sprints/sprint-06/CONTRACT_06A.md).
// Toda função recebe o contexto de requireAcademy(slug): a academia vem da URL, nunca do cliente,
// e o papel do vínculo é conferido AQUI antes de qualquer leitura (quem não pode recebe vazio ou
// null, como se o registro não existisse). Além disso tudo roda com a sessão do usuário: a RLS de
// certificates (can.seeCertificates), de certificate_settings (can.seeCertificateSettings) e do
// bucket academy-assets decide de novo no banco, e as consultas filtram academy_id. A regra de
// "passo certificável" mora só no banco (private.graduation_certifiable): aqui só se lê.

const CANDIDATES_ERROR = "Falha ao carregar os certificados.";
const CERTIFICATE_ERROR = "Falha ao carregar o certificado.";
const SETTINGS_ERROR = "Falha ao carregar o modelo do certificado.";

/** Bucket privado do logo da academia (políticas iguais às de student-photos). */
export const ACADEMY_ASSETS_BUCKET = "academy-assets";

/** Caminho do logo: `<academy_id>/certificate-logo-<uuid>.png|jpg` (o mesmo padrão da policy). */
export function isCertificateLogoPath(academyId: string, path: string): boolean {
  const pattern =
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/certificate-logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/;
  const found = pattern.exec(path);
  return found !== null && found[1] === academyId.toLowerCase();
}

// ------------------------------------------------------------------ candidatos

export type CertificateCandidate = {
  graduationId: string;
  studentId: string;
  studentName: string;
  beltColor: BeltColor;
  degree: number;
  /** Data da graduação, AAAA-MM-DD. */
  graduatedOn: string;
  approverName: string | null;
  /**
   * O certificado da graduação: o ATIVO quando existe (revoked = false); sem ativo, o último
   * cancelado (revoked = true: precisa emitir de novo); null = nunca teve certificado.
   */
  certificateId: string | null;
  certificateNumber: string | null;
  revoked: boolean;
  /** Nome de quem emitiu / cancelou o certificado da linha (null = sem certificado ou sem nome). */
  issuedByName: string | null;
  revokedByName: string | null;
  /**
   * Dá para emitir AGORA (private.graduation_certifiable, na hora da consulta). Falso num passo
   * que só aparece porque já teve certificado: um grau emitido antes de a academia desligar o
   * certificado nos graus continua na lista, para baixar e cancelar, mas não se emite de novo
   * (migration 20261224000300).
   */
  certifiable: boolean;
};

type CandidateDbRow = {
  graduation_id: string;
  student_id: string;
  student_name: string;
  belt_color: BeltColor;
  degree: number;
  graduated_on: string;
  approver_name: string | null;
  certificate_id: string | null;
  certificate_number: string | null;
  revoked: boolean | null;
  /** Desde 20261224000200: nomes de quem emitiu e cancelou o certificado da linha. */
  issued_by_name?: string | null;
  revoked_by_name?: string | null;
  /** Desde 20261224000300: se a graduação é certificável agora. */
  certifiable?: boolean | null;
};

function mapCandidate(r: CandidateDbRow): CertificateCandidate {
  return {
    graduationId: r.graduation_id,
    studentId: r.student_id,
    studentName: r.student_name,
    beltColor: r.belt_color,
    degree: r.degree,
    graduatedOn: r.graduated_on,
    approverName: r.approver_name ?? null,
    certificateId: r.certificate_id ?? null,
    certificateNumber: r.certificate_number ?? null,
    revoked: r.revoked === true,
    issuedByName: r.issued_by_name ?? null,
    revokedByName: r.revoked_by_name ?? null,
    certifiable: r.certifiable === true,
  };
}

/** Maior período de certificate_candidates, em dias entre `from` e `to` (invalid_period). */
export const CERTIFICATE_PERIOD_MAX_DAYS = 366;

/**
 * Graduações do período que são certificáveis ou já tiveram certificado (RPC
 * certificate_candidates), com o certificado (ver CertificateCandidate.revoked e .certifiable).
 * Só dono, admin e professor (can.seeCertificates); para os
 * outros, lista vazia. `from` e `to` são AAAA-MM-DD, inclusive, no máximo
 * CERTIFICATE_PERIOD_MAX_DAYS de distância (período inválido = lista vazia).
 */
export async function listCertificateCandidates(
  ctx: AcademyContext,
  period: { from: string; to: string },
): Promise<CertificateCandidate[]> {
  if (!can.seeCertificates(ctx.membership.role)) return [];
  if (!isCalendarDate(period.from) || !isCalendarDate(period.to) || period.from > period.to)
    return [];
  const days = (Date.parse(period.to) - Date.parse(period.from)) / 86_400_000;
  if (days > CERTIFICATE_PERIOD_MAX_DAYS) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("certificate_candidates", {
    p_academy_id: ctx.academy.id,
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(CANDIDATES_ERROR);
  return (data ?? []).map(mapCandidate);
}

/** Um passo da ficha do aluno com certificado possível ou já emitido: a graduação e todos os certificados dela. */
export type StudentCertificateStep = CertificateCandidate & {
  /** Todos os certificados da graduação (ativo e cancelados), do mais recente ao mais antigo. */
  certificates: CertificateSummary[];
};

/** Período "todo o histórico" (com p_student_id, a RPC não limita a 366 dias). */
const STUDENT_HISTORY_FROM = "1900-01-01";
const STUDENT_HISTORY_TO = "9999-12-31";

/**
 * Passos certificáveis (ou que já tiveram certificado) de UM aluno (a seção "Graduação" da ficha), com os certificados de cada
 * um, sem ler a academia inteira: certificate_candidates com p_student_id e o período aberto
 * (o histórico todo do aluno; migration 20261224000200). Só quem vê certificados; id inválido = lista vazia. Os nomes de quem
 * emitiu e cancelou entram em CertificateSummary quando a RPC/consulta os trouxer.
 */
export async function listStudentCertificateSteps(
  ctx: AcademyContext,
  studentId: string,
): Promise<StudentCertificateStep[]> {
  if (!can.seeCertificates(ctx.membership.role) || !isUuid(studentId)) return [];
  const supabase = await createClient();
  // Variável (e não literal) para compilar antes e depois de os tipos ganharem p_student_id.
  const args = {
    p_academy_id: ctx.academy.id,
    p_student_id: studentId,
    p_from: STUDENT_HISTORY_FROM,
    p_to: STUDENT_HISTORY_TO,
  };
  const { data, error } = await supabase.rpc("certificate_candidates", args);
  if (error) throw new Error(CANDIDATES_ERROR);
  const steps = (data ?? [])
    .filter((r) => r.student_id === studentId)
    .map((r) => ({ ...mapCandidate(r), certificates: [] as CertificateSummary[] }));
  const certificates = await listCertificatesForGraduations(
    ctx,
    steps.map((step) => step.graduationId),
  );
  for (const step of steps) step.certificates = certificates.get(step.graduationId) ?? [];
  return steps;
}

// ------------------------------------------------------------------ certificados

export type CertificateRecord = {
  id: string;
  graduationId: string;
  number: string;
  snapshot: CertificateSnapshot;
  settingsVersion: number;
  renderVersion: number;
  issuedBy: string;
  issuedAt: string;
  revokedBy: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
};

/** Resumo para a ficha do aluno (sem o snapshot). */
export type CertificateSummary = Omit<CertificateRecord, "snapshot" | "settingsVersion"> & {
  revoked: boolean;
  /**
   * Nomes de quem emitiu e de quem cancelou (profiles, pela RLS: só quem divide academia com o
   * usuário). null quando a pessoa não tem perfil visível (saiu da academia) ou não cancelou.
   */
  issuedByName: string | null;
  revokedByName: string | null;
};

const CERTIFICATE_COLUMNS =
  "id, graduation_id, number, snapshot, settings_version, render_version, issued_by, issued_at, revoked_by, revoked_at, revocation_reason";
const SUMMARY_COLUMNS =
  "id, graduation_id, number, render_version, issued_by, issued_at, revoked_by, revoked_at, revocation_reason";

type CertificateDbRow = {
  id: string;
  graduation_id: string;
  number: string;
  snapshot: unknown;
  settings_version: number;
  render_version: number;
  issued_by: string;
  issued_at: string;
  revoked_by: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
};

/**
 * O snapshot gravado pela RPC tem a forma de CertificateSnapshot. Confere o mínimo para o PDF não
 * sair quebrado se o jsonb um dia vier diferente (versão antiga, edição manual): sem isso, erro.
 */
export function toSnapshot(value: unknown): CertificateSnapshot {
  const v = value as Record<string, unknown> | null;
  const isText = (key: string) => typeof v?.[key] === "string";
  if (
    v === null ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    !["student_name", "belt_color", "graduated_on", "academy_name", "template_key", "accent_color"]
      .concat(["title", "body", "number", "issued_on"])
      .every(isText) ||
    typeof v.degree !== "number" ||
    !Array.isArray(v.extra_signatures)
  ) {
    throw new Error(CERTIFICATE_ERROR);
  }
  return v as unknown as CertificateSnapshot;
}

function mapCertificate(r: CertificateDbRow): CertificateRecord {
  return {
    id: r.id,
    graduationId: r.graduation_id,
    number: r.number,
    snapshot: toSnapshot(r.snapshot),
    settingsVersion: r.settings_version,
    renderVersion: r.render_version,
    issuedBy: r.issued_by,
    issuedAt: r.issued_at,
    revokedBy: r.revoked_by,
    revokedAt: r.revoked_at,
    revocationReason: r.revocation_reason,
  };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * O nome atual de quem aprovou, no lugar do nome do dia: corrigir a ficha em Professores conserta os
 * certificados já emitidos. O retrato gravado não muda, e a faixa e o grau continuam os do dia. O
 * banco escolhe a pessoa pela conta de quem aprovou; sem ficha ligada, devolve o nome gravado.
 */
async function withCurrentApproverNames(
  supabase: Supabase,
  academyId: string,
  certificates: CertificateRecord[],
): Promise<CertificateRecord[]> {
  if (certificates.length === 0) return certificates;
  const { data, error } = await supabase.rpc("certificate_approver_names", {
    p_academy_id: academyId,
    p_certificate_ids: certificates.map((c) => c.id),
  });
  if (error) throw new Error(CERTIFICATE_ERROR);
  const names = new Map((data ?? []).map((r) => [r.certificate_id, r.approver_name]));
  return certificates.map((c) => {
    const name = names.get(c.id);
    // Faltou um nome (mais certificados que o limite de linhas da API): erro, e não um PDF com o antigo.
    if (!name) throw new Error(CERTIFICATE_ERROR);
    return { ...c, snapshot: { ...c.snapshot, approver_name: name } };
  });
}

/**
 * Um certificado desta academia (ativo ou cancelado), com o snapshot. null quando o id é
 * inválido, é de outra academia, não existe ou o papel não vê certificados.
 */
export async function getCertificate(
  ctx: AcademyContext,
  certificateId: string,
): Promise<CertificateRecord | null> {
  if (!can.seeCertificates(ctx.membership.role) || !isUuid(certificateId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificates")
    .select(CERTIFICATE_COLUMNS)
    .eq("academy_id", ctx.academy.id)
    .eq("id", certificateId)
    .maybeSingle();
  if (error) throw new Error(CERTIFICATE_ERROR);
  if (!data) return null;
  const [certificate] = await withCurrentApproverNames(supabase, ctx.academy.id, [
    mapCertificate(data),
  ]);
  return certificate ?? null;
}

/**
 * Certificados ATIVOS das graduações de uma data (AAAA-MM-DD), por número: o "Baixar para
 * imprimir" de /graduation/certificates. Vazio para quem não vê certificados.
 */
export async function listActiveCertificatesForDate(
  ctx: AcademyContext,
  date: string,
): Promise<CertificateRecord[]> {
  if (!can.seeCertificates(ctx.membership.role) || !isCalendarDate(date)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificates")
    .select(CERTIFICATE_COLUMNS)
    .eq("academy_id", ctx.academy.id)
    .is("revoked_at", null)
    .eq("snapshot->>graduated_on", date)
    .order("number");
  if (error) throw new Error(CERTIFICATE_ERROR);
  return withCurrentApproverNames(supabase, ctx.academy.id, (data ?? []).map(mapCertificate));
}

/**
 * Nomes de quem emitiu e cancelou (certificates.issued_by e revoked_by). A RLS de profiles só
 * mostra quem divide academia com o usuário: quem saiu fica sem nome (a tela escreve sem ele).
 */
async function profileNames(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null && isUuid(id)))];
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, full_name").in("id", unique);
  if (error) throw new Error(CERTIFICATE_ERROR);
  return new Map((data ?? []).map((p) => [p.id, p.full_name]));
}

/** Maior lista de graduações por consulta (cabe na URL do PostgREST com folga). */
const GRADUATION_IDS_MAX = 200;

/**
 * Certificados (ativos e cancelados) de cada graduação, do mais recente ao mais antigo: a seção
 * "Graduação" da ficha do aluno. Ids inválidos são ignorados. Vazio para quem não vê certificados.
 */
export async function listCertificatesForGraduations(
  ctx: AcademyContext,
  graduationIds: readonly string[],
): Promise<Map<string, CertificateSummary[]>> {
  const byGraduation = new Map<string, CertificateSummary[]>();
  const ids = [...new Set(graduationIds.filter(isUuid))];
  if (!can.seeCertificates(ctx.membership.role) || ids.length === 0) return byGraduation;
  const supabase = await createClient();
  for (let start = 0; start < ids.length; start += GRADUATION_IDS_MAX) {
    const { data, error } = await supabase
      .from("certificates")
      .select(SUMMARY_COLUMNS)
      .eq("academy_id", ctx.academy.id)
      .in("graduation_id", ids.slice(start, start + GRADUATION_IDS_MAX))
      .order("issued_at", { ascending: false });
    if (error) throw new Error(CERTIFICATE_ERROR);
    const names = await profileNames((data ?? []).flatMap((r) => [r.issued_by, r.revoked_by]));
    for (const r of data ?? []) {
      const list = byGraduation.get(r.graduation_id) ?? [];
      list.push({
        id: r.id,
        graduationId: r.graduation_id,
        number: r.number,
        renderVersion: r.render_version,
        issuedBy: r.issued_by,
        issuedAt: r.issued_at,
        revokedBy: r.revoked_by,
        revokedAt: r.revoked_at,
        revocationReason: r.revocation_reason,
        revoked: r.revoked_at !== null,
        issuedByName: names.get(r.issued_by) ?? null,
        revokedByName: r.revoked_by ? (names.get(r.revoked_by) ?? null) : null,
      });
      byGraduation.set(r.graduation_id, list);
    }
  }
  return byGraduation;
}

// ------------------------------------------------------------------ modelo

export type CertificateSettings = {
  version: number;
  templateKey: TemplateKey;
  /** "#RRGGBB" em maiúsculas. */
  accentColor: string;
  title: string;
  body: string;
  lineageLine: string | null;
  extraSignatures: ExtraSignature[];
  logoPath: string | null;
  createdAt: string;
};

const SETTINGS_COLUMNS =
  "version, template_key, accent_color, title, body, lineage_line, extra_signatures, logo_path, created_at";

type SettingsDbRow = {
  version: number;
  template_key: string;
  accent_color: string;
  title: string;
  body: string;
  lineage_line: string | null;
  extra_signatures: unknown;
  logo_path: string | null;
  created_at: string;
};

function toSignatures(value: unknown): ExtraSignature[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const s = item as Record<string, unknown> | null;
    return s && typeof s.name === "string" && typeof s.role === "string"
      ? [{ name: s.name, role: s.role }]
      : [];
  });
}

function mapSettings(r: SettingsDbRow): CertificateSettings {
  return {
    version: r.version,
    templateKey: r.template_key as TemplateKey,
    accentColor: r.accent_color,
    title: r.title,
    body: r.body,
    lineageLine: r.lineage_line,
    extraSignatures: toSignatures(r.extra_signatures),
    logoPath: r.logo_path,
    createdAt: r.created_at,
  };
}

/**
 * Versão em vigor (a maior) do modelo do certificado. Só dono e admin
 * (can.seeCertificateSettings); para os outros, null. Toda academia nasce com a versão 1.
 */
export async function getCurrentCertificateSettings(
  ctx: AcademyContext,
): Promise<CertificateSettings | null> {
  if (!can.seeCertificateSettings(ctx.membership.role)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificate_settings")
    .select(SETTINGS_COLUMNS)
    .eq("academy_id", ctx.academy.id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(SETTINGS_ERROR);
  return data ? mapSettings(data) : null;
}

/** Uma versão salva do modelo (a prévia em PDF). null se não existe ou o papel não vê. */
export async function getCertificateSettingsVersion(
  ctx: AcademyContext,
  version: number,
): Promise<CertificateSettings | null> {
  if (!can.seeCertificateSettings(ctx.membership.role)) return null;
  if (!Number.isSafeInteger(version) || version < 1) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificate_settings")
    .select(SETTINGS_COLUMNS)
    .eq("academy_id", ctx.academy.id)
    .eq("version", version)
    .maybeSingle();
  if (error) throw new Error(SETTINGS_ERROR);
  return data ? mapSettings(data) : null;
}

// ------------------------------------------------------------------ logo

/** Teto do logo lido do Storage (o envio aceita até 1 MB; folga para o que o bucket aceitar). */
const LOGO_READ_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Bytes de um logo, lidos do bucket privado com a sessão de quem pede (a policy decide). Quem chama
 * confere o caminho antes (isCertificateLogoPath). null quando o arquivo não existe, ou a policy
 * não o mostra (a resposta do Storage é a mesma: "404" no corpo), ou passa do teto. Qualquer outra
 * falha lança: com o Storage fora do ar, o certificado sairia sem logo sem ninguém saber.
 */
export async function readCertificateLogo(path: string): Promise<Uint8Array | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(ACADEMY_ASSETS_BUCKET).download(path);
  if (error?.statusCode === "404") return null;
  if (error || !data) throw new Error("Falha ao ler o logo da academia.");
  if (data.size > LOGO_READ_MAX_BYTES) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Logo da academia para a equipe (readCertificateLogo). null também quando não há caminho, o caminho
 * não é desta academia ou o papel não vê certificados nem o modelo: o certificado sai sem logo,
 * nunca com o de outra academia.
 */
export async function getCertificateLogo(
  ctx: AcademyContext,
  path: string | null,
): Promise<Uint8Array | null> {
  const role = ctx.membership.role;
  if (!path || !(can.seeCertificates(role) || can.seeCertificateSettings(role))) return null;
  return isCertificateLogoPath(ctx.academy.id, path) ? readCertificateLogo(path) : null;
}

// ------------------------------------------------------------------ escopo das ações

// Ids que vêm do cliente são conferidos contra a academia da URL ANTES da RPC (como no
// financeiro e na graduação): a RPC autoriza na academia do próprio registro, e sem esta
// conferência quem é de duas academias mexeria na B pela URL da A. null = fora desta academia,
// inexistente ou invisível para quem pergunta.

/** Aluno da graduação, se ela é desta academia; senão null. */
export async function graduationStudentId(
  academyId: string,
  graduationId: string,
): Promise<string | null> {
  if (!isUuid(graduationId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("graduations")
    .select("student_id")
    .eq("academy_id", academyId)
    .eq("id", graduationId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data?.student_id ?? null;
}

/** Número ("AAAA-NNNN") de um certificado desta academia; null se não for dela ou não existir. */
export async function certificateNumber(
  academyId: string,
  certificateId: string,
): Promise<string | null> {
  if (!isUuid(certificateId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("number")
    .eq("academy_id", academyId)
    .eq("id", certificateId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data?.number ?? null;
}

/** Quem emitiu o certificado e o aluno dele, se o certificado é desta academia; senão null. */
export async function certificateScope(
  academyId: string,
  certificateId: string,
): Promise<{ issuedBy: string; studentId: string | null } | null> {
  if (!isUuid(certificateId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("issued_by, graduation_id")
    .eq("academy_id", academyId)
    .eq("id", certificateId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  if (!data) return null;
  return {
    issuedBy: data.issued_by,
    studentId: await graduationStudentId(academyId, data.graduation_id),
  };
}

/** A academia emite certificado também nos graus? Quem liga é a equipe BeltFlow (set_degree_certificates). */
export async function certifiesDegrees(academyId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academies")
    .select("degree_certificates")
    .eq("id", academyId)
    .single();
  if (error) throw new Error(SETTINGS_ERROR);
  return data.degree_certificates;
}
