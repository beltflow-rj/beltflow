"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { certificateSettingsPath, certificatesPath } from "@/components/certificates/view";
import {
  REVOKE_REASON_MAX,
  certificateDateSchema,
  issuedForDateMessage,
  revokeCertificateSchema,
} from "@/features/certificates/form-data";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  CERTIFICATE_LOGO_MAX_BYTES,
  CERTIFICATE_LOGO_TYPES,
  CERTIFICATE_SETTINGS_FIELDS,
  certificateSettingsSchema,
} from "@/lib/certificates/settings-schema";
import {
  CERTIFICATE_LOGO_MAX_SIDE,
  isSafeLogoImage,
  readLogoImageInfo,
} from "@/lib/certificates/logo-image";
import { RENDER_VERSION } from "@/lib/certificates/types";
import { studentPath, ROUTE_FILES } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import {
  ACADEMY_ASSETS_BUCKET,
  certificateNumber,
  certificateScope,
  getCurrentCertificateSettings,
  graduationStudentId,
} from "@/lib/data/certificates";
import { storageUploadErrorMessage } from "@/lib/data/subscription";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { settingsPath } from "@/lib/finance/paths";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { graduationPath } from "@/lib/graduation/paths";
import { can, canIssueCertificate, canRevokeCertificate } from "@/lib/permissions/roles";
import { detectImageType } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Certificados de graduação (Sprint 06a). Regra de todas as ações, como nas do financeiro: o slug
// vem da URL e a academia é resolvida no servidor (requireAcademy); academy_id nunca vem do
// formulário. As checagens de papel (canIssueCertificate, canRevokeCertificate,
// can.editCertificateSettings) só evitam trabalho e dão a mensagem certa: a autorização final é
// das RPCs e da RLS. Todo id que vem do cliente passa pelo Zod e é conferido contra a academia da
// URL antes da RPC; um id de outra academia dá "Registro não encontrado.". A regra do passo
// certificável é só do banco (certificate_not_eligible).

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
const REVOKE_NOT_OWN = translateDbError({ message: "certificate_revoke_not_own" });
/** Rota (arquivo em src/app) da lista de certificados, para revalidar todas as academias. */
const CERTIFICATES_ROUTE_FILE = "/app/[academySlug]/graduation/certificates";

/** Tudo que mostra certificados: a lista, a Graduação, a ficha do aluno (se conhecida). */
function revalidateCertificateViews(slug: string, studentId?: string | null) {
  revalidatePath(certificatesPath(slug));
  revalidatePath(graduationPath(slug));
  if (studentId) revalidatePath(studentPath(slug, studentId));
}

/** Roda a conferência de escopo; erro de leitura vira a mensagem genérica. */
async function scoped<T>(check: Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await check };
  } catch {
    return { ok: false };
  }
}

/** O que "Emitir certificado" devolve: o id e o número do certificado. */
export type IssuedCertificate = { certificateId: string; number: string | null };

/**
 * Emite o certificado de uma graduação (issue_certificate). Bind: (slug, graduationId). Campo:
 * requestId (UUID novo a cada tentativa, em campo escondido): o reenvio do mesmo pedido devolve
 * o certificado já emitido, sem outro número. Sucesso: `data.certificateId` e `data.number`
 * ("AAAA-NNNN"; null se a leitura do número falhar, o que não desfaz a emissão).
 */
export async function issueCertificateAction(
  slug: string,
  graduationId: string,
  _prev: ActionState<IssuedCertificate>,
  formData: FormData,
): Promise<ActionState<IssuedCertificate>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canIssueCertificate(membership.role, membership.permissions))
    return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(graduationId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  // Sem requestId válido não há idempotência: a ação não segue (a tela sempre manda um).
  const requestId = uuidSchema.safeParse(formData.get("requestId"));
  if (!requestId.success) return { status: "error", message: GENERIC_ERROR };
  const owner = await scoped(graduationStudentId(academy.id, id.data));
  if (!owner.ok) return { status: "error", message: GENERIC_ERROR };
  if (!owner.value) return { status: "error", message: NOT_FOUND };

  const supabase = await createClient();
  const { data: certificateId, error } = await supabase.rpc("issue_certificate", {
    p_graduation_id: id.data,
    p_request_id: requestId.data,
    p_render_version: RENDER_VERSION,
  });
  if (error || !certificateId) return { status: "error", message: translateDbError(error) };
  revalidateCertificateViews(academy.slug, owner.value);
  // O número sai na confirmação; uma falha aqui não desfaz a emissão (a mensagem fica sem ele).
  const found = await scoped(certificateNumber(academy.id, certificateId));
  const number = found.ok ? found.value : null;
  return {
    status: "success",
    message: number ? `Certificado nº ${number} emitido.` : "Certificado emitido.",
    data: { certificateId, number },
  };
}

/**
 * Emite os certificados que faltam das graduações certificáveis de uma data
 * (issue_certificates_for_date). Bind: (slug, date AAAA-MM-DD). Idempotente: pula as que já têm
 * certificado ativo. Sucesso: `data.issued` (quantos saíram agora).
 */
export async function issueCertificatesForDateAction(
  slug: string,
  date: string,
  _prev: ActionState<{ issued: number }>,
  _formData: FormData,
): Promise<ActionState<{ issued: number }>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canIssueCertificate(membership.role, membership.permissions))
    return { status: "error", message: FORBIDDEN };
  const day = certificateDateSchema.safeParse(date);
  if (!day.success)
    return { status: "error", message: translateDbError({ message: "invalid_certificate_input" }) };

  const supabase = await createClient();
  const { data: issued, error } = await supabase.rpc("issue_certificates_for_date", {
    p_academy_id: academy.id,
    p_date: day.data,
    p_render_version: RENDER_VERSION,
  });
  if (error || typeof issued !== "number") {
    return { status: "error", message: translateDbError(error) };
  }
  revalidateCertificateViews(academy.slug);
  // A ação não sabe de quais alunos eram as graduações: invalida todas as fichas.
  if (issued > 0) revalidatePath(ROUTE_FILES.studentPage, "page");
  return { status: "success", message: issuedForDateMessage(issued), data: { issued } };
}

/**
 * Cancela um certificado (revoke_certificate), com motivo. Bind: (slug, certificateId). Campo:
 * reason (3 a 300). O dono cancela qualquer um; o professor com a marca só os que emitiu.
 */
export async function revokeCertificateAction(
  slug: string,
  certificateId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership, user } = await requireAcademy(slug);
  if (!canIssueCertificate(membership.role, membership.permissions))
    return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(certificateId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, ["reason"]);
  const parsed = revokeCertificateSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const scope = await scoped(certificateScope(academy.id, id.data));
  if (!scope.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!scope.value) return { status: "error", message: NOT_FOUND, values };
  if (!canRevokeCertificate(membership.role, membership.permissions, scope.value.issuedBy, user.id))
    return { status: "error", message: REVOKE_NOT_OWN, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_certificate", {
    p_certificate_id: id.data,
    p_reason: parsed.data.reason.slice(0, REVOKE_REASON_MAX),
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidateCertificateViews(academy.slug, scope.value.studentId);
  return { status: "success", message: "Certificado cancelado." };
}

type LogoChoice =
  { ok: true; path: string | null; uploaded: boolean } | { ok: false; message: string };

/** Mensagens do envio do logo. */
const LOGO_MESSAGES = {
  tooLarge: `O logo pode ter até ${CERTIFICATE_LOGO_MAX_BYTES / (1024 * 1024)} MB.`,
  wrongType: "Use um logo PNG ou JPG.",
  tooManyPixels: `O logo pode ter até ${CERTIFICATE_LOGO_MAX_SIDE} × ${CERTIFICATE_LOGO_MAX_SIDE} pixels, sem entrelaçamento. Reduza a imagem e envie de novo.`,
  uploadFailed: "Não foi possível enviar o logo. Tente de novo.",
} as const;

/** Extensão do arquivo no Storage para cada tipo aceito. */
const LOGO_EXTENSIONS: Record<(typeof CERTIFICATE_LOGO_TYPES)[number], "png" | "jpg"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
};

/**
 * Logo da nova versão: o arquivo enviado (conferido e gravado com nome novo), nenhum (removeLogo)
 * ou o da versão em vigor. O tipo vem dos bytes (assinatura PNG ou JPEG); o tipo que o navegador
 * informa, quando há, precisa bater com eles.
 */
async function chooseLogo(
  academyId: string,
  formData: FormData,
  currentPath: string | null,
): Promise<LogoChoice> {
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) {
    if (file.size > CERTIFICATE_LOGO_MAX_BYTES)
      return { ok: false, message: LOGO_MESSAGES.tooLarge };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > CERTIFICATE_LOGO_MAX_BYTES)
      return { ok: false, message: LOGO_MESSAGES.tooLarge };
    const detected = detectImageType(bytes.subarray(0, 12));
    const type = CERTIFICATE_LOGO_TYPES.find((t) => t === detected);
    if (!type || (file.type !== "" && file.type !== type))
      return { ok: false, message: LOGO_MESSAGES.wrongType };
    // Teto de pixels pelo cabeçalho: um PNG pequeno em bytes pode virar gigabytes ao ser
    // decodificado na geração do PDF.
    const info = readLogoImageInfo(bytes);
    if (!info || info.type !== type) return { ok: false, message: LOGO_MESSAGES.wrongType };
    if (!isSafeLogoImage(info)) return { ok: false, message: LOGO_MESSAGES.tooManyPixels };
    // Nome novo a cada envio (sem upsert): as versões antigas e os certificados já emitidos
    // continuam apontando para o arquivo delas.
    const path = `${academyId}/certificate-logo-${randomUUID()}.${LOGO_EXTENSIONS[type]}`;
    const supabase = await createClient();
    const upload = await supabase.storage
      .from(ACADEMY_ASSETS_BUCKET)
      .upload(path, bytes, { contentType: type, upsert: false });
    if (upload.error)
      return {
        ok: false,
        message: await storageUploadErrorMessage(
          academyId,
          upload.error,
          LOGO_MESSAGES.uploadFailed,
        ),
      };
    return { ok: true, path, uploaded: true };
  }
  if (formData.get("removeLogo") === "on") return { ok: true, path: null, uploaded: false };
  return { ok: true, path: currentPath, uploaded: false };
}

/**
 * Salva o modelo do certificado (save_certificate_settings): cada gravação cria a versão seguinte.
 * Bind: (slug). Campos: CERTIFICATE_SETTINGS_FIELDS; arquivo opcional `logo` (PNG ou JPEG até
 * 1 MB); `removeLogo` = "on" tira o logo. Sem logo novo nem removeLogo, a versão nova mantém o
 * logo da atual. Só o dono. Sucesso: `data.version`.
 */
export async function saveCertificateSettingsAction(
  slug: string,
  _prev: ActionState<{ version: number }>,
  formData: FormData,
): Promise<ActionState<{ version: number }>> {
  const ctx = await requireAcademy(slug);
  const { academy, membership } = ctx;
  if (!can.editCertificateSettings(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, [...CERTIFICATE_SETTINGS_FIELDS]);
  const parsed = certificateSettingsSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const current = await scoped(getCurrentCertificateSettings(ctx));
  if (!current.ok) return { status: "error", message: GENERIC_ERROR, values };
  const logo = await chooseLogo(academy.id, formData, current.value?.logoPath ?? null);
  if (!logo.ok)
    return {
      status: "error",
      message: logo.message,
      fieldErrors: { logo: [logo.message] },
      values,
    };

  const supabase = await createClient();
  const { data: version, error } = await supabase.rpc("save_certificate_settings", {
    p_academy_id: academy.id,
    p_template_key: parsed.data.templateKey,
    p_accent_color: parsed.data.accentColor,
    p_title: parsed.data.title,
    p_body: parsed.data.body,
    p_lineage_line: sqlNullable(parsed.data.lineageLine),
    p_extra_signatures: parsed.data.extraSignatures,
    p_logo_path: sqlNullable(logo.path),
  });
  if (error || typeof version !== "number") {
    // O arquivo novo não ficou ligado a versão nenhuma: sai do bucket (melhor esforço).
    if (logo.uploaded && logo.path) await removeLogoFile(logo.path);
    return { status: "error", message: translateDbError(error), values };
  }
  revalidatePath(certificateSettingsPath(academy.slug));
  revalidatePath(settingsPath(academy.slug));
  return {
    status: "success",
    message: "Modelo salvo. Os próximos certificados saem assim; os já emitidos não mudam.",
    data: { version },
  };
}

/**
 * Apaga um logo recém-enviado que não entrou em versão nenhuma. A falha (a policy pode não deixar
 * apagar) vai para o log do servidor só com o caminho (UUIDs, sem dado pessoal).
 */
async function removeLogoFile(path: string): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(ACADEMY_ASSETS_BUCKET).remove([path]);
  if (error || !data?.some((file) => file.name === path)) {
    console.error(`[academy-assets] Logo não apagado do Storage: ${path}`);
  }
}

/**
 * Liga ou desliga o certificado também nos graus de uma academia (set_degree_certificates). Só a
 * equipe BeltFlow (Super Admin), na /platform; o banco confere de novo. Bind: (academyId, enabled).
 */
export async function setDegreeCertificatesAction(
  academyId: string,
  enabled: boolean,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  await requireUser("/platform");
  // Verificação de UX; o banco revalida (set_degree_certificates exige Super Admin).
  if (!(await checkPlatformAdmin())) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(academyId);
  const flag = z.boolean().safeParse(enabled);
  if (!id.success || !flag.success) return { status: "error", message: NOT_FOUND };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_degree_certificates", {
    p_academy_id: id.data,
    p_enabled: flag.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath("/platform");
  // Muda quais passos geram certificado: a lista de certificados de qualquer academia.
  revalidatePath(CERTIFICATES_ROUTE_FILE, "page");
  return {
    status: "success",
    message: flag.data ? "Certificado nos graus ligado." : "Certificado nos graus desligado.",
  };
}
