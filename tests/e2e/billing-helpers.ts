import { expect, type Locator, type Page } from "@playwright/test";

import {
  getConfirmationLink,
  PASSWORD,
  SUPER_ADMIN,
  supabaseAnon,
  supabaseAs,
  todayInAcademy,
} from "./helpers";

// Sprint 09a — apoio dos E2E da assinatura (billing.spec.ts e billing-mobile.spec.ts). Cada teste
// cria a própria academia descartável (create_academy da plataforma: nasce "Em teste", no plano
// Start), com dono e admin de verdade. Assim gerar fatura, pagar, suspender e reativar nunca mexem
// na Academia Demo (que fica "Piloto" no seed) nem nos outros testes rodando ao mesmo tempo, e o
// teste roda de novo no mesmo banco sem limpar nada.

export const PLATFORM_ACADEMIES_URL = "/platform/academies";
export const platformSubscriptionUrl = (slug: string) => `/platform/academies/${slug}/subscription`;
export const subscriptionSettingsUrl = (slug: string) => `/app/${slug}/settings/subscription`;

/** A mensagem de academy_suspended (src/lib/errors.ts). */
export const SUSPENDED_MESSAGE =
  "A academia está suspensa: dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow.";

export type BillingAcademy = {
  academyId: string;
  name: string;
  slug: string;
  ownerEmail: string;
  adminEmail: string;
};

/** Conta nova confirmada pelo Mailpit (senha PASSWORD). */
async function confirmedAccount(email: string, fullName: string) {
  const signUp = await supabaseAnon().auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { full_name: fullName } },
  });
  expect(signUp.error, signUp.error?.message).toBeNull();
  const confirmation = await fetch(await getConfirmationLink(email), { redirect: "manual" });
  expect(confirmation.status).toBeLessThan(400);
}

/**
 * Academia descartável da assinatura: a Super Admin cria (fica "Em teste"), o dono aceita o convite
 * e convida um admin, que aceita também. Tudo pela API, como o app faz.
 */
export async function createBillingAcademy(id: string): Promise<BillingAcademy> {
  const slug = `assinatura-e2e-${id}`;
  const name = `Academia Assinatura E2E ${id}`;
  const ownerEmail = `mestre-assinatura-${id}@beltflow.test`;
  const adminEmail = `admin-assinatura-${id}@beltflow.test`;

  const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
  const created = await platform.rpc("create_academy", {
    p_name: name,
    p_slug: slug,
    p_owner_email: ownerEmail,
  });
  expect(created.error, created.error?.message).toBeNull();
  const academyId = created.data![0]!.academy_id;

  await confirmedAccount(ownerEmail, `Mestre Assinatura ${id}`);
  const owner = await supabaseAs(ownerEmail, PASSWORD);
  const accepted = await owner.rpc("accept_invitation", {
    p_token: created.data![0]!.invitation_token,
  });
  expect(accepted.error, accepted.error?.message).toBeNull();

  const invite = await owner.rpc("create_invitation", {
    p_academy_id: academyId,
    p_email: adminEmail,
    p_role: "admin",
  });
  expect(invite.error, invite.error?.message).toBeNull();
  await confirmedAccount(adminEmail, `Admin Assinatura ${id}`);
  const admin = await supabaseAs(adminEmail, PASSWORD);
  const adminAccepted = await admin.rpc("accept_invitation", { p_token: invite.data as string });
  expect(adminAccepted.error, adminAccepted.error?.message).toBeNull();

  return { academyId, name, slug, ownerEmail, adminEmail };
}

/**
 * Deixa a academia descartável fora de "Suspensa" no fim do teste (mesmo se ele falhar no meio):
 * reativa pela função da plataforma quando ainda estiver suspensa.
 */
export async function reactivateIfSuspended(academyId: string): Promise<void> {
  const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
  const untyped = platform as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ error: { message: string } | null }>;
  };
  // Só falha quando não está suspensa (platform_status_transition_invalid): tudo certo.
  await untyped.rpc("reactivate_academy", {
    p_academy_id: academyId,
    p_reason: "Limpeza do teste E2E",
  });
}

/** O mês seguinte ao de hoje (AAAA-MM): a academia "Em teste" recém-criada já fatura nele. */
export function nextMonth(today = todayInAcademy()): string {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const year = m === 12 ? y + 1 : y;
  const month = m === 12 ? 1 : m + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** O cartão de uma fatura pela competência (AAAA-MM). */
export function invoiceCard(page: Page, month: string): Locator {
  return page.locator(`li[data-invoice-period="${month}"]`);
}

/** A folha aberta (Radix Dialog). */
export function openSheet(page: Page): Locator {
  return page.getByRole("dialog");
}

/** A confirmação da última ação das folhas, no topo da página. */
export function billingFeedback(page: Page): Locator {
  return page.locator("[data-billing-feedback]");
}

/** A pílula de situação no cartão "Plano e situação" da plataforma. */
export function planSection(page: Page): Locator {
  return page.locator("#plano");
}

/** O histórico imutável da assinatura na plataforma. */
export function historySection(page: Page): Locator {
  return page.locator("#historico");
}

/** A faixa de aviso da assinatura no app da academia. */
export function billingBanner(page: Page): Locator {
  return page.getByRole("complementary", { name: "Avisos da assinatura" });
}

/** O aviso de somente leitura no lugar do envio dos formulários (UX-A2). */
export function readOnlyNotice(page: Page): Locator {
  return page.locator("main [data-read-only-notice]");
}

/**
 * "Gerar fatura(s)" pela folha já aberta (UX-M4): escolhe o mês, vê a prévia e confirma. Devolve a
 * folha. `expectRows` é quantas faturas a prévia mostra (0: nada a gerar, sem botão de gerar).
 */
export async function generateWithPreview(
  sheet: Locator,
  month: string,
  expectRows: number,
): Promise<void> {
  await sheet.getByLabel("Mês de competência").fill(month);
  await sheet.getByRole("button", { name: "Ver prévia" }).click();
  const preview = sheet.locator("[data-invoice-preview]");
  await expect(preview).toBeVisible();
  await expect(preview).toBeFocused();
  if (expectRows === 0) {
    await expect(preview).toContainText("Nenhuma fatura a gerar");
    await expect(sheet.getByRole("button", { name: /^Gerar \d+ fatura/ })).toHaveCount(0);
    return;
  }
  await expect(sheet.locator("[data-preview-slug]")).toHaveCount(expectRows);
  await sheet
    .getByRole("button", {
      name: expectRows === 1 ? "Gerar 1 fatura" : `Gerar ${expectRows} faturas`,
    })
    .click();
}

/** "Registrar pagamento" pela folha já aberta (UX-B2): revisa, confere o resumo e confirma. */
export async function confirmPayment(sheet: Locator, academyName: string): Promise<void> {
  await sheet.getByRole("button", { name: "Revisar pagamento" }).click();
  const step = sheet.locator("[data-confirm-step]");
  await expect(step).toContainText(academyName);
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
}
