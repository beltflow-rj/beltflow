import type { BrowserContext, Page } from "@playwright/test";

import { competenceOf } from "@/lib/finance/domain";

import { createStudent, loginAs, studentUrl } from "./finance-helpers";
import { expect, test } from "./fixtures";
import {
  card,
  PASSWORD,
  signIn,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addMember,
  attendanceUrl,
  createRollAcademy,
  daysAgo,
  gridClass,
  type RollAcademy,
  sessionsOn,
  startedLongAgo,
} from "./missed-rolls-helpers";

// Sprint 18a — cada um com a sua conta. O aparelho fica na recepção: o dono abre a tela, outra pessoa entra com a conta
// dela noutra aba, e o dono volta à primeira. Nada pode sair no nome da outra. Quem confere é o banco. Academias
// descartáveis, com dados sintéticos; no computador, no celular e no Safari.

const none = null as unknown as string;
const noNumber = null as unknown as number;
const refusal = (undone: string) =>
  `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`;

test.setTimeout(180_000);

/** Outra pessoa entra com a própria conta, noutra aba deste aparelho. */
async function enterElsewhere(context: BrowserContext, email: string) {
  await context.clearCookies();
  const other = await context.newPage();
  await signIn(other, email, PASSWORD);
  await other.close();
}

/** "Entrar de novo" com a conta do dono: a página volta para onde estava. */
async function signInAgain(page: Page, email: string) {
  const { pathname, search } = new URL(page.url());
  await page.getByRole("link", { name: "Entrar de novo" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL((url) => url.pathname === pathname && url.search === search);
}

const idOf = async (email: string) =>
  (await (await supabaseAs(email, PASSWORD)).auth.getUser()).data.user!.id;

/** Alunos com plano e a mensalidade deste mês. */
async function charged({ owner, academyId }: RollAcademy, names: string[]) {
  const plan = await owner.rpc("save_membership_plan", {
    ...{ p_academy_id: academyId, p_plan_id: none, p_name: "Mensal" },
    ...{ p_amount_cents: 15000, p_description: none },
  });
  const ids: string[] = [];
  for (const name of names) {
    const { id } = await createStudent(owner, name, { academyId, track: false });
    const { error } = await owner.rpc("subscribe_student", {
      ...{ p_student_id: id, p_plan_id: plan.data!, p_starts_on: competenceOf(todayInAcademy()) },
      ...{ p_discount_kind: "none" as const, p_discount_value: noNumber, p_due_day: noNumber },
      p_notes: none,
    });
    expect(error, error?.message).toBeNull();
    ids.push(id);
  }
  const { error } = await owner.rpc("generate_invoices", {
    p_academy_id: academyId,
    p_competence: competenceOf(todayInAcademy()),
  });
  expect(error, error?.message).toBeNull();
  return ids;
}

test("dinheiro: registrar, estornar, cancelar e vários pagamentos nunca saem no nome de quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  const [theo] = await charged(academy, [`Theo ${id}`, `Bia ${id}`]);
  const ownerId = await idOf(academy.ownerEmail);
  const payments = async () =>
    (
      await academy.owner
        .from("payments")
        .select("recorded_by, reversed_by, reference")
        .eq("academy_id", academy.academyId)
    ).data!;
  const cancelled = async () =>
    (
      await academy.owner
        .from("invoices")
        .select("id")
        .eq("academy_id", academy.academyId)
        .eq("status", "cancelled")
    ).data!;

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(studentUrl(theo!, `/app/${academy.slug}`));
  const open = page.getByRole("button", { name: /^Registrar pagamento de/ });
  await waitForHydration(open);
  await open.click();
  const form = page.getByRole("form", { name: /^Registrar pagamento de/ });
  await form.getByLabel("Referência (opcional)").fill("Recibo 3");

  await enterElsewhere(context, financial);
  const send = form.getByRole("button", { name: "Registrar pagamento" });
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  await expect(form.getByLabel("Referência (opcional)")).toHaveValue("Recibo 3");
  // Fechar atualiza a página com a sessão da outra conta: a aba continua sendo de quem a abriu.
  await form.getByRole("button", { name: "Voltar" }).click();
  await expect(page.locator("body")).toContainText("Equipe financial");
  await open.click();
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  expect(await payments()).toEqual([]);

  await signInAgain(page, academy.ownerEmail);
  await waitForHydration(open);
  await open.click();
  await form.getByLabel("Referência (opcional)").fill("Recibo 3");
  await send.click();
  await expect(page.getByText("Pagamento registrado.")).toBeVisible();
  const paid = { recorded_by: ownerId, reversed_by: null, reference: "Recibo 3" };
  expect(await payments()).toEqual([paid]);

  // Estornar.
  await page.getByRole("button", { name: /^Estornar pagamento de/ }).click();
  const reversal = page.getByRole("form", { name: /^Estornar pagamento de/ });
  await reversal.getByLabel("Motivo do estorno").fill("Lançado duas vezes");
  await enterElsewhere(context, financial);
  await reversal.getByRole("button", { name: "Confirmar estorno" }).click();
  await expect(reversal.getByText(refusal("o pagamento não foi estornado"))).toBeVisible();
  await expect(reversal.getByLabel("Motivo do estorno")).toHaveValue("Lançado duas vezes");
  expect(await payments()).toEqual([paid]);
  await signInAgain(page, academy.ownerEmail);

  // Cancelar mensalidade, na lista do mês.
  await page.goto(`/app/${academy.slug}/finance?status=pending&q=bia`);
  const cancel = page.getByRole("button", {
    name: new RegExp(`^Cancelar mensalidade.*Bia ${id}`),
  });
  await waitForHydration(cancel);
  await cancel.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Motivo").fill("Trancou a matrícula");
  await enterElsewhere(context, financial);
  await sheet.getByRole("button", { name: "Cancelar mensalidade" }).click();
  await expect(sheet.getByText(refusal("a mensalidade não foi cancelada"))).toBeVisible();
  expect(await cancelled()).toEqual([]);
  // Volta com a busca e o filtro de antes.
  await signInAgain(page, academy.ownerEmail);
  await expect(page.getByLabel(/^Buscar pelo aluno/)).toHaveValue("bia");

  // Vários de uma vez: as marcas continuam depois de entrar de novo.
  await page.goto(`/app/${academy.slug}/finance/payments`);
  const review = page.getByRole("button", { name: "Conferir" });
  await waitForHydration(review);
  await page.getByRole("checkbox", { name: new RegExp(`Bia ${id}`) }).check();
  await page.getByLabel("Data do pagamento").fill(todayInAcademy());
  await enterElsewhere(context, financial);
  await review.click();
  await sheet.getByRole("button", { name: "Registrar 1 pagamento" }).click();
  await expect(page.getByText(refusal("os pagamentos não foram registrados"))).toBeVisible();
  expect(await payments()).toEqual([paid]);
  await signInAgain(page, academy.ownerEmail);
  await expect(page.getByText("Suas marcas de antes continuam aqui.")).toBeVisible();
  await review.click();
  await sheet.getByRole("button", { name: "Registrar 1 pagamento" }).click();
  await expect(page.getByText(/^1 pagamento registrado/)).toBeVisible();
  expect((await payments()).map((p) => p.recorded_by)).toEqual([ownerId, ownerId]);
});

test("chamada: abrir, aula extra e Não houve aula nunca saem no nome de quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const instructor = await addMember(academy, "instructor");
  const other = await createRollAcademy(`${id}b`);
  const kids = await gridClass(academy, `Infantil ${id}`, { 0: "00:10", 1: "07:00" });
  await startedLongAgo(academy, kids);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const missed = page
    .getByRole("region", { name: "Aulas sem chamada" })
    .getByRole("listitem")
    .filter({ has: page.locator(`[name="sessionDate"][value="${daysAgo(1)}"]`) });
  const skip = missed.getByRole("button", { name: /^Não houve aula/ });
  await waitForHydration(skip);
  await skip.click();
  await missed.getByLabel("Motivo").fill("Chuva forte");
  await enterElsewhere(context, instructor);
  await missed.getByRole("button", { name: "Confirmar que não houve" }).click();
  await expect(missed.getByText(refusal("nada foi registrado"))).toBeVisible();
  await expect(missed.getByLabel("Motivo")).toHaveValue("Chuva forte");
  await missed.getByRole("button", { name: "Voltar" }).click();
  await missed.getByRole("button", { name: /^Abrir chamada/ }).click();
  await expect(missed.getByText(refusal("a chamada não foi aberta"))).toBeVisible();
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([]);

  // Aula extra, agora com a sessão de quem é de outra academia: a tela não some.
  await enterElsewhere(context, other.ownerEmail);
  const extra = card(page, "Aula extra");
  await extra.getByLabel("Turma").selectOption({ label: `Infantil ${id}` });
  await extra.getByLabel("Horário").fill("00:05");
  await extra.getByRole("button", { name: "Abrir aula extra" }).click();
  await expect(extra.getByText(refusal("a chamada não foi aberta"))).toBeVisible();
  await expect(extra.getByLabel("Horário")).toHaveValue("00:05");
  expect(await sessionsOn(academy.owner, kids, 0)).toEqual([]);

  // Quem abriu entra de novo, e a chamada abre no nome dele.
  await extra.getByRole("link", { name: "Entrar de novo" }).click();
  await page.getByLabel("E-mail").fill(academy.ownerEmail);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(`${attendanceUrl(academy.slug)}$`));
  await missed.getByRole("button", { name: /^Abrir chamada/ }).click();
  await expect(page).toHaveURL(/\/attendance\/[0-9a-f-]{36}/);
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "open", cancel_reason: null },
  ]);
});

test("quem entrou depois e quer usar o aparelho também sai por Entrar de novo", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  const [theo] = await charged(academy, [`Theo ${id}`]);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(studentUrl(theo!, `/app/${academy.slug}`));
  const open = page.getByRole("button", { name: /^Registrar pagamento de/ });
  await waitForHydration(open);
  await enterElsewhere(context, financial);
  await open.click();
  const form = page.getByRole("form", { name: /^Registrar pagamento de/ });
  const send = form.getByRole("button", { name: "Registrar pagamento" });
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  await signInAgain(page, financial);
  await waitForHydration(open);
  await open.click();
  await send.click();
  await expect(page.getByText("Pagamento registrado.")).toBeVisible();
  const { data } = await academy.owner
    .from("payments")
    .select("recorded_by")
    .eq("academy_id", academy.academyId);
  expect(data).toEqual([{ recorded_by: await idOf(financial) }]);
});
