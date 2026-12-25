import { spawn } from "node:child_process";

import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";

import { confirmedAccount } from "./billing-helpers";
import { type Client, createStudent, formatDateBR, loginAs } from "./finance-helpers";
import { expect, type Locator, type Page, test } from "./fixtures";
import {
  addDaysIso,
  card,
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  PASSWORD,
  supabaseAs,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  weekdayOfIso,
} from "./helpers";
import { addMember } from "./missed-rolls-helpers";
import { createPilotAcademy, reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";

// Sprint 17b — vários pagamentos de uma vez: o financeiro marca quem pagou num dia, confere a frase com o extrato e
// grava. Quem confere aqui é o banco: o total da tela é a soma do que entrou, e nada entra em dobro. Academia
// descartável por teste, com dados sintéticos. O fluxo e a tela rodam no computador e no celular; as regras, só no
// computador.

const none = null as unknown as string;
const TODAY = todayInAcademy();
const THIS_MONTH = competenceOf(TODAY);
const LAST_MONTH = addMonths(THIS_MONTH, -1);
const MONTH = formatCompetence(THIS_MONTH);

type Answer<T> = { data: T; error: { message: string } | null };
function ok<T>({ data, error }: Answer<T>): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

/** Roda `run` em todos, dez de cada vez. */
async function inTens<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let at = 0; at < items.length; at += 10)
    out.push(...(await Promise.all(items.slice(at, at + 10).map(run))));
  return out;
}

/** Atalhos para uma academia, pela API, como o dono. */
function academyTools(owner: Client, academyId: string) {
  let plan: string | null = null;
  const planId = async () =>
    (plan ??= ok(
      await owner.rpc("save_membership_plan", {
        p_academy_id: academyId,
        p_plan_id: none,
        p_name: "Mensal",
        p_amount_cents: 15000,
        p_description: none,
      }),
    ));
  return {
    /** Aluno com plano de R$ 150,00 desde `startsOn`; `off` é o desconto em centavos. */
    async add(name: string, { startsOn = THIS_MONTH, off = 0 } = {}): Promise<string> {
      const { id } = await createStudent(owner, name, { academyId, track: false });
      const subscribed = await owner.rpc("subscribe_student", {
        p_student_id: id,
        p_plan_id: await planId(),
        p_starts_on: startsOn,
        p_discount_kind: off ? "fixed" : "none",
        p_discount_value: (off || null) as number,
        p_due_day: null as unknown as number,
        p_notes: none,
      });
      expect(subscribed.error, subscribed.error?.message).toBeNull();
      return id;
    },
    async guardian(studentId: string, name: string, relationship: "mother" | "father") {
      const { error } = await owner.rpc("create_and_link_guardian", {
        p_student_id: studentId,
        p_full_name: name,
        p_email: `${relationship}-${studentId}@beltflow.test`,
        p_phone: none,
        p_relationship: relationship,
        p_is_legal: relationship === "mother",
      });
      expect(error, error?.message).toBeNull();
    },
    async generate(...months: string[]) {
      for (const p_competence of months)
        ok(await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence }));
    },
    async invoices() {
      return ok(
        await owner
          .from("invoices")
          .select("id, student_id, competence, amount_cents, paid_cents, status")
          .eq("academy_id", academyId),
      );
    },
    async payments() {
      return ok(
        await owner
          .from("payments")
          .select("invoice_id, amount_cents, paid_on, method, reversed_at")
          .eq("academy_id", academyId),
      );
    },
  };
}

async function financeAcademy(id: string) {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  return { ...academy, owner, ...academyTools(owner, academy.academyId) };
}

const url = (slug: string) => `/app/${slug}/finance/payments`;

function batchPage(page: Page) {
  const list = page.getByRole("region", { name: "Mensalidades a receber" });
  const sheet = page.getByRole("dialog");
  const review = page.getByRole("button", { name: "Conferir" });
  return {
    list,
    sheet,
    review,
    rows: list.getByRole("listitem"),
    boxes: list.getByRole("checkbox"),
    date: page.getByLabel("Data do pagamento"),
    method: page.getByLabel("Forma de pagamento"),
    search: page.getByRole("searchbox"),
    row: (text: string | RegExp) => list.getByRole("listitem").filter({ hasText: text }),
    confirm: sheet.getByRole("button", { name: /^Registrar \d+ pagamento/ }),
    result: page.getByRole("status").filter({ hasText: /registrado/ }),
    async open(slug: string) {
      await page.goto(url(slug));
      await waitForHydration(review);
    },
  };
}
const mark = (row: Locator) => row.getByRole("checkbox").check();

/** Segura a linha da mensalidade no banco local por alguns segundos, como outra gravação lenta faria. */
function holdInvoice(invoiceId: string, seconds: number) {
  if (!/^[0-9a-f-]{36}$/.test(invoiceId)) throw new Error("id inválido");
  const sql = `begin; select 'presa' from public.invoices where id = '${invoiceId}' for update; select pg_sleep(${seconds}); rollback;`;
  const psql = spawn("docker", [
    ...[
      "exec",
      process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_beltflow",
      "psql",
      "-U",
      "postgres",
      "-At",
    ],
    ...sql.split("; ").flatMap((command) => ["-c", command.replace(";", "")]),
  ]);
  const ended = new Promise<void>((done) => void psql.on("close", () => done()));
  const started = new Promise<void>((done, fail) => {
    psql.stdout.on("data", (out) => String(out).includes("presa") && done());
    psql.on("error", fail);
    psql.on("close", () => fail(new Error("o banco não segurou a linha")));
  });
  return { started, ended };
}

/** O último sábado (6) ou domingo (0) que já passou, ou hoje. */
function lastWeekday(weekday: number): string {
  let day = TODAY;
  while (weekdayOfIso(day) !== weekday) day = addDaysIso(day, -1);
  return day;
}

test("do extrato à ficha: acha pelo pai e pela mãe, confere a frase e grava só o que ela diz", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 });
  const id = uniqueSuffix();
  const { add, guardian, generate, payments, ...academy } = await financeAcademy(id);
  const theo = await add(`Theo Martins ${id}`, { startsOn: LAST_MONTH });
  await guardian(theo, `Ana Lima ${id}`, "mother");
  await guardian(theo, `Beto Conceição ${id}`, "father");
  await add(`Bia Souza ${id}`, { off: 2659 });
  await add(`Caio Reis ${id}`);
  // Dois alunos com o mesmo nome.
  await add(`Duda Alves ${id}`);
  await add(`Duda Alves ${id}`);
  await generate(LAST_MONTH, THIS_MONTH);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/finance`);
  const entry = page.getByRole("link", { name: "Registrar vários pagamentos" });
  await expectTapTarget(entry);
  await entry.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Registrar vários pagamentos" }),
  ).toBeVisible();
  const screen = batchPage(page);
  await waitForHydration(screen.review);

  // Os dois meses do Theo, o mais antigo primeiro, com os responsáveis.
  await expect(screen.rows).toHaveCount(6);
  const months = screen.row(`Theo Martins ${id}`);
  await expect(months).toHaveCount(2);
  await expect(months.nth(0)).toContainText(formatCompetence(LAST_MONTH));
  await expect(months.nth(1)).toContainText(MONTH);
  await expect(months.nth(0)).toContainText(`Responsáveis: Ana Lima ${id} e Beto Conceição ${id}`);

  // A busca acha pelos dois, sem nenhum pedido ao servidor e sem nome no endereço.
  const requests: string[] = [];
  // O Next adianta as páginas do menu quando quer: isso não vem da busca.
  const note = (request: { url: () => string; headers: () => Record<string, string> }) => {
    if (!request.headers()["next-router-prefetch"]) requests.push(request.url());
  };
  page.on("request", note);
  for (const query of [`ana lima ${id}`, `CONCEICAO beto`, `theo`]) {
    await screen.search.fill(query);
    await expect(screen.rows).toHaveCount(2);
  }
  await months.nth(0).click();
  await months.nth(1).click();
  await screen.search.fill("bia");
  await expect(screen.rows).toHaveCount(1);
  await expect(page.getByText("2 marcadas, 2 fora da busca")).toBeVisible();
  // A linha inteira é o alvo.
  await screen
    .row(`Bia Souza ${id}`)
    .getByText(/^Vence/)
    .click();
  await screen.search.fill("duda");
  await mark(screen.rows.nth(1));
  await expect(page.getByText("4 marcadas, 3 fora da busca")).toBeVisible();
  page.off("request", note);
  expect(requests).toEqual([]);
  expect(new URL(page.url()).search).toBe("");

  // Sem a data, não confere.
  await screen.review.click();
  await expect(page.getByText("Escolha a data do pagamento.")).toBeVisible();
  await expect(screen.date).toBeFocused();
  const saturday = lastWeekday(6);
  await screen.date.fill(saturday);
  await screen.review.click();
  const cents = 15000 * 3 + 12341;
  await expect(screen.sheet).toContainText(
    `Registrar 4 pagamentos por Pix, recebidos no sábado, ${formatDateBR(saturday)}, no total de ${formatBRL(cents)}?`,
  );
  await expect(screen.sheet.getByRole("listitem")).toHaveText([
    `Bia Souza ${id}, ${MONTH}, R$ 123,41`,
    new RegExp(`^Duda Alves ${id}, matrícula \\d{4}, ${MONTH}, R\\$ 150,00$`),
    // O extrato traz o nome dos pais.
    `Theo Martins ${id}, ${formatCompetence(LAST_MONTH)}, R$ 150,00Responsáveis: Ana Lima ${id} e Beto Conceição ${id}`,
    `Theo Martins ${id}, ${MONTH}, R$ 150,00Responsáveis: Ana Lima ${id} e Beto Conceição ${id}`,
  ]);
  await screen.confirm.click();

  await expect(screen.result).toContainText(
    `4 pagamentos registrados, no total de ${formatBRL(cents)}.`,
  );
  await expect(screen.result.locator("..")).toBeFocused();
  await expect(screen.result).toBeInViewport();
  // A busca continua valendo; sem ela, sobram as duas que ninguém marcou.
  await screen.search.fill("");
  await expect(screen.rows).toHaveCount(2);
  const saved = await payments();
  expect(saved.reduce((sum, p) => sum + p.amount_cents, 0)).toBe(cents);
  expect(saved.map((p) => [p.paid_on, p.method])).toEqual(Array(4).fill([saturday, "pix"]));

  // Um só, no domingo, em dinheiro.
  await mark(screen.row(`Caio Reis ${id}`));
  const sunday = lastWeekday(0);
  await screen.date.fill(sunday);
  await screen.method.selectOption({ label: "Dinheiro" });
  await screen.review.click();
  await expect(screen.sheet).toContainText(
    `Registrar 1 pagamento em dinheiro, recebido no domingo, ${formatDateBR(sunday)}, de R$ 150,00?`,
  );
  await screen.confirm.click();
  await expect(screen.result).toContainText("1 pagamento registrado, de R$ 150,00.");
  expect(await payments()).toHaveLength(5);

  // Na lista do mês, o dia de cada um.
  await page.goto(`/app/${academy.slug}/finance?status=paid`);
  await expect(page.getByRole("listitem").filter({ hasText: `Caio Reis ${id}` })).toContainText(
    `Paga em ${formatDateBR(sunday)}`,
  );
  await expectNoHorizontalScroll(page);

  // Na ficha: quem registrou, e o estorno de um só.
  await page.goto(`/app/${academy.slug}/students/${theo}`);
  const section = card(page, "Mensalidades");
  await expect(section.getByText(`Mestre Assinatura ${id}`).first()).toBeVisible();
  const reverse = section.getByRole("button", { name: /^Estornar/ });
  await expect(reverse).toHaveCount(2);
  await waitForHydration(reverse.first());
  await reverse.first().click();
  await section.getByLabel(/Motivo/).fill("Data errada no extrato");
  await section.getByRole("button", { name: "Confirmar estorno" }).click();
  await expect(section.getByText("Pagamento estornado.")).toBeVisible();
  expect((await payments()).filter((p) => p.reversed_at)).toHaveLength(1);
  // A estornada volta para a lista.
  await screen.open(academy.slug);
  await expect(screen.row(`Theo Martins ${id}`)).toHaveCount(1);
});

test("a resposta se perde depois de gravar: tentar de novo não repete nada", async ({ page }) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, generate, payments, ...academy } = await financeAcademy(id);
  for (const first of ["Ana", "Bia", "Caio"]) await add(`${first} Perdida ${id}`);
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await screen.date.fill(TODAY);
  for (const row of await screen.rows.all()) await mark(row);
  await page.route(`**${url(academy.slug)}`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    return route.abort();
  });
  await screen.review.click();
  await screen.confirm.click();
  const lost = page.getByRole("alert").filter({ hasText: "Não recebemos a resposta" });
  await expect(lost).toHaveText(
    "Não recebemos a resposta do servidor. Toque de novo em Registrar 3 pagamentos: o que já entrou não entra em dobro.",
  );
  await expect(screen.sheet).toBeVisible();
  expect(await payments()).toHaveLength(3);

  // Fechando e abrindo, também.
  await page.unroute(`**${url(academy.slug)}`);
  await screen.sheet.getByRole("button", { name: "Voltar" }).click();
  await expect(screen.sheet).toBeHidden();
  await expect(screen.review).toBeFocused();
  await expect(lost).toHaveText(
    "Não recebemos a resposta do servidor. Até ele responder, as marcas, a data e a forma ficam paradas. Toque em Conferir e repita o mesmo envio: o que já entrou não entra em dobro.",
  );
  // Desmarcar a Bia agora esconderia o pagamento dela, que já entrou. Buscar continua livre.
  for (const stopped of [screen.date, screen.method, ...(await screen.boxes.all())])
    await expect(stopped).toBeDisabled();
  await screen.search.fill("bia");
  await expect(screen.rows).toHaveCount(1);
  await expect(screen.boxes).toBeChecked();
  await expect(
    page.getByText("Envio sem resposta: toque em Conferir para repetir o mesmo."),
  ).toBeVisible();
  await screen.review.click();
  await expect(screen.sheet.getByRole("listitem")).toHaveCount(3);
  // Toque duplo.
  await expect(screen.confirm).toBeEnabled();
  await screen.confirm.dblclick();
  await expect(screen.result).toContainText("3 pagamentos registrados, no total de R$ 450,00.");
  await expect(page.getByText("Nenhuma mensalidade a receber.")).toBeVisible();
  expect(await payments()).toHaveLength(3);
});

test("o mesmo Pix, com dois meses em aberto: avisa na linha e na folha, também o que um colega registrou agora", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const id = uniqueSuffix();
  const { add, generate, invoices, payments, owner, ...academy } = await financeAcademy(id);
  const theo = await add(`Theo Repetido ${id}`, { startsOn: LAST_MONTH });
  const ana = await add(`Ana Repetida ${id}`, { startsOn: LAST_MONTH });
  await generate(LAST_MONTH, THIS_MONTH);
  const all = await invoices();
  const pay = async (studentId: string, cents: number) =>
    ok(
      await owner.rpc("record_payment", {
        p_invoice_id: all.find((i) => i.student_id === studentId && i.competence === LAST_MONTH)!
          .id,
        p_amount_cents: cents,
        p_paid_on: TODAY,
        p_method: "pix",
        p_reference: none,
      }),
    );
  await pay(theo, 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await expect(screen.rows).toHaveCount(3);
  const already = `Já tem R$ 150,00 por Pix em ${formatDateBR(TODAY)}.`;
  const second = screen.row(`Theo Repetido ${id}`);
  await screen.date.fill(addDaysIso(TODAY, -1));
  await expect(page.getByText(already)).toHaveCount(0);
  await screen.date.fill(TODAY);
  await expect(second).toContainText(already);
  await expectNoHorizontalScroll(page);
  await mark(second);
  const next = screen.row(`Ana Repetida ${id}`).filter({ hasText: MONTH });
  await mark(next);

  // Com a lista aberta, um colega registra o Pix da Ana no mês anterior.
  const paymentId = await pay(ana, 15000);
  await screen.review.click();
  await expect(screen.sheet.getByRole("listitem").filter({ hasText: "Theo" })).toContainText(
    already,
  );
  await expect(screen.sheet.getByRole("listitem").filter({ hasText: "Ana" })).not.toContainText(
    "Já tem",
  );
  await screen.confirm.click();
  await expect(screen.result).toContainText("1 pagamento registrado, de R$ 150,00.");
  await expect(screen.result).toContainText(
    `${MONTH}: já tem R$ 150,00 por Pix em ${formatDateBR(TODAY)}: continua marcada, confira com o extrato`,
  );
  expect(await payments()).toHaveLength(3);
  // Continua marcada, com a data e, agora, com o aviso. Eram mesmo dois meses: entra.
  await expect(next.getByRole("checkbox")).toBeChecked();
  await expect(screen.date).toHaveValue(TODAY);
  await expect(next).toContainText(already);
  await screen.review.click();
  await expect(screen.sheet).toContainText(already);
  await screen.confirm.click();
  await expect(page.getByText("Nenhuma mensalidade a receber.")).toBeVisible();
  expect(await payments()).toHaveLength(4);

  // Estornado não conta: a do mês anterior volta, e o aviso cita só o pagamento deste mês.
  const reversed = await owner.rpc("reverse_payment", {
    p_payment_id: paymentId,
    p_reason: "Pix repetido no extrato",
  });
  expect(reversed.error, reversed.error?.message).toBeNull();
  await screen.open(academy.slug);
  await expect(screen.date).toHaveValue("");
  await screen.date.fill(TODAY);
  await expect(screen.rows).toHaveCount(1);
  await expect(screen.rows).toContainText(already);
});

test("sair da tela e voltar: as marcas continuam, sem o que mudou no banco, e o “Sair” apaga", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const id = uniqueSuffix();
  const { add, generate, invoices, owner, ...academy } = await financeAcademy(id);
  const ana = await add(`Ana Volta ${id}`);
  for (const first of ["Bia", "Caio"]) await add(`${first} Volta ${id}`);
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await expect(page.getByText("Suas marcas de antes")).toHaveCount(0);
  await screen.date.fill(LAST_MONTH);
  await screen.method.selectOption({ label: "Dinheiro" });
  await mark(screen.rows.nth(0));
  await mark(screen.rows.nth(1));
  const back = page.getByText("Suas marcas de antes continuam aqui.");
  const kept = async (count: number) => {
    await expect(back).toBeVisible();
    await expect(screen.date).toHaveValue(LAST_MONTH);
    await expect(screen.method).toHaveValue("cash");
    await expect(screen.list.getByRole("checkbox", { checked: true })).toHaveCount(count);
  };
  await page.reload();
  await kept(2);
  // Pelo link do app, e Voltar do navegador.
  await page.getByRole("link", { name: "Financeiro" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
  await page.goBack();
  await kept(2);
  // Com metade já paga em outro computador, a Ana sai das marcas.
  ok(
    await owner.rpc("record_payment", {
      p_invoice_id: (await invoices()).find((i) => i.student_id === ana)!.id,
      p_amount_cents: 5000,
      p_paid_on: TODAY,
      p_method: "cash",
      p_reference: none,
    }),
  );
  await page.goto(`/app/${academy.slug}/students/${ana}`);
  await screen.open(academy.slug);
  await kept(1);
  await expect(screen.row(`Ana Volta ${id}`).getByRole("checkbox")).not.toBeChecked();
  const stored = () =>
    page.evaluate(() =>
      Object.entries(sessionStorage).filter(([key]) => key.startsWith("beltflow.batch-payments.")),
    );
  const [entry] = await stored();
  expect(entry![1]).not.toMatch(/Volta|15000|10000/);

  await page.evaluate(() =>
    document.querySelector<HTMLFormElement>('form[action*="sign-out"]')!.requestSubmit(),
  );
  await expect(page).toHaveURL(/\/login/);
  expect(await stored()).toEqual([]);
});

test("a página recarrega sem a resposta: o envio volta travado, e repetir diz o que entrou", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const id = uniqueSuffix();
  const { add, generate, payments, ...academy } = await financeAcademy(id);
  for (const first of ["Ana", "Bia", "Caio"]) await add(`${first} Recarrega ${id}`);
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await screen.date.fill(TODAY);
  await mark(screen.rows.nth(0));
  await mark(screen.rows.nth(1));
  // Grava, e a resposta nunca chega.
  let recorded = () => {};
  const arrived = new Promise<void>((done) => (recorded = done));
  await page.route(`**${url(academy.slug)}`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    recorded();
  });
  await screen.review.click();
  await screen.confirm.click();
  await arrived;
  expect(await payments()).toHaveLength(2);
  await page.unroute(`**${url(academy.slug)}`);
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "Não recebemos a resposta" })).toHaveText(
    "Não recebemos a resposta do servidor. Até ele responder, as marcas, a data e a forma ficam paradas. Toque em Conferir e repita o mesmo envio: o que já entrou não entra em dobro.",
  );
  await expect(screen.rows).toHaveCount(1);
  await expect(screen.date).toBeDisabled();
  await expect(screen.date).toHaveValue(TODAY);
  await expect(screen.boxes).toBeDisabled();
  await screen.review.click();
  await expect(screen.sheet.getByRole("listitem")).toHaveText([
    `Ana Recarrega ${id}, ${MONTH}, R$ 150,00`,
    `Bia Recarrega ${id}, ${MONTH}, R$ 150,00`,
  ]);
  await expect(screen.sheet).not.toContainText("Já tem");
  await screen.confirm.click();
  await expect(screen.result).toContainText("2 pagamentos registrados, no total de R$ 300,00.");
  expect(await payments()).toHaveLength(2);
  await expect(screen.date).toBeEnabled();
  await expect(screen.date).toHaveValue("");
  await page.reload();
  await waitForHydration(screen.review);
  await expect(screen.date).toBeEnabled();
  await expect(page.getByRole("alert").filter({ hasText: "Não recebemos" })).toHaveCount(0);
});

test("fechar a folha devolve o foco ao Conferir, dos três jeitos", async ({ page }) => {
  test.setTimeout(120_000);
  const id = uniqueSuffix();
  const { add, generate, ...academy } = await financeAcademy(id);
  await add(`Ana Foco ${id}`);
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await screen.date.fill(TODAY);
  await mark(screen.rows);
  for (const how of ["Voltar", "Fechar", "Esc"]) {
    await screen.review.click();
    await expect(screen.confirm).toBeEnabled();
    if (how === "Esc") await page.keyboard.press("Escape");
    else await screen.sheet.getByRole("button", { name: how }).click();
    await expect(screen.sheet).toBeHidden();
    await expect(screen.review, how).toBeFocused();
  }
});

test("cinquenta de uma vez em menos de 10 segundos, e a 51ª para", async ({ page }) => {
  test.setTimeout(240_000);
  const id = uniqueSuffix();
  const { add, generate, payments, ...academy } = await financeAcademy(id);
  await add(`Aluno 00 ${id}`);
  await inTens(
    Array.from({ length: 51 }, (_, i) => i + 1),
    (n) => add(`Aluno ${String(n).padStart(2, "0")} ${id}`),
  );
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await expect(screen.rows).toHaveCount(52);
  await screen.date.fill(TODAY);
  for (let i = 0; i < 50; i += 1) await screen.boxes.nth(i).check();
  await expect(
    page.getByText("50 marcadas, o máximo por vez. Registre estas e continue."),
  ).toBeVisible();
  await expect(screen.boxes.nth(50)).toBeDisabled();
  await expect(screen.boxes.nth(51)).toBeDisabled();
  await screen.review.click();
  await expect(screen.confirm).toBeEnabled();
  const start = Date.now();
  await screen.confirm.click();
  await expect(screen.result).toContainText("50 pagamentos registrados, no total de R$ 7.500,00.");
  const ms = Date.now() - start;
  test.info().annotations.push({ type: "50 pagamentos", description: `${ms} ms` });
  expect(ms).toBeLessThan(10_000);
  await expect(screen.rows).toHaveCount(2);
  expect(await payments()).toHaveLength(50);
});

test("duzentas em 320 px: a busca e a barra presas, dois terços livres, e o foco nunca atrás delas", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const id = uniqueSuffix();
  const { add, generate, ...academy } = await financeAcademy(id);
  await add(`Aluno 000 ${id}`);
  await inTens(
    Array.from({ length: 199 }, (_, i) => i + 1),
    (n) =>
      add(
        n === 100
          ? `Nome${"semespaco".repeat(6)} ${id}`
          : `Aluno ${String(n).padStart(3, "0")} de Albuquerque ${id}`,
      ),
  );
  await generate(THIS_MONTH);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.setViewportSize({ width: 320, height: 640 });
  const screen = batchPage(page);
  await screen.open(academy.slug);
  await expect(screen.rows).toHaveCount(200);
  await expectNoHorizontalScroll(page);
  await screen.boxes.nth(99).scrollIntoViewIfNeeded();
  await screen.boxes.nth(99).check();

  // Do cabeçalho do app à busca, e da barra ao fim da tela.
  const bars = async () => {
    const search = (await screen.search.locator("xpath=../..").boundingBox())!;
    const bar = (await screen.review.locator("xpath=../..").boundingBox())!;
    return { top: search.y + search.height, bottom: bar.y, end: bar.y + bar.height };
  };
  const { top, bottom, end } = await bars();
  expect(end).toBeLessThanOrEqual(640.5);
  expect((bottom - top) / 640).toBeGreaterThanOrEqual(2 / 3 - 0.001);

  // De linha em linha pelo teclado, para baixo e para cima: a caixinha com o foco está sempre à vista.
  for (const key of ["Tab", "Shift+Tab"]) {
    await screen.boxes.nth(99).focus();
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(key);
      // Numa máquina lenta, o Safari termina de rolar depois da tecla: vale onde a linha para.
      await expect(async () => {
        const box = await page.evaluate(() => {
          const { y, height } = document.activeElement!.closest("li")!.getBoundingClientRect();
          return { y, end: y + height };
        });
        expect(box.y, key).toBeGreaterThanOrEqual(top - 1);
        expect(box.end, key).toBeLessThanOrEqual(bottom + 1);
      }).toPass({ timeout: 2_000 });
    }
  }
  const other = screen.rows.nth(98).getByRole("link", { name: /^Pagou outro valor/ });
  await expect(other).toHaveAttribute("href", /\/students\/[0-9a-f-]+#mensalidades$/);
  await expect(other).toHaveAttribute("target", "_blank");
  for (const target of [screen.search, screen.review, screen.rows.nth(99).locator("label"), other])
    await expectTapTarget(target);

  // Buscar com a lista rolada: o primeiro achado aparece logo abaixo da busca, e o foco continua nela.
  for (const query of ["aluno 1", "albuquerque", ""]) {
    await screen.boxes.nth(40).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 1500));
    // Ninguém digita 30 ms depois de rolar.
    await page.waitForTimeout(300);
    await screen.search.fill(query);
    await expect
      .poll(async () => {
        const bar = (await screen.search.locator("xpath=../..").boundingBox())!;
        return Math.abs((await screen.rows.first().boundingBox())!.y - bar.y - bar.height);
      }, query)
      .toBeLessThanOrEqual(1.5);
    await expect(screen.search).toBeFocused();
  }

  // A busca responde na hora, e a folha com quem ela escondeu cabe na tela.
  await screen.search.fill("aluno 007");
  await expect(screen.rows).toHaveCount(1);
  await mark(screen.rows);
  await expect(page.getByText("2 marcadas, 1 fora da busca")).toBeVisible();
  // Com a data de há mais de dois meses, a folha destaca.
  await screen.date.fill(addDaysIso(TODAY, -61));
  await screen.review.click();
  await expect(screen.sheet).toContainText("Esta data é de há mais de dois meses. Confira o ano.");
  await expect(screen.sheet.getByRole("listitem")).toHaveCount(2);
  await expectNoHorizontalScroll(page);
  expect(await screen.sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
    0,
  );
});

test.describe("as regras", () => {
  test.skip(({ isMobile }) => isMobile, "Regra do servidor: basta no computador.");

  test("paga, parcial e cancelada com a tela aberta ficam de fora, com o motivo, e as outras entram", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, generate, invoices, payments, owner, ...academy } = await financeAcademy(id);
    const ids: Record<string, string> = {};
    for (const first of ["Ana", "Bia", "Caio", "Duda"]) ids[first] = await add(`${first} ${id}`);
    await generate(THIS_MONTH);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const screen = batchPage(page);
    await screen.open(academy.slug);
    await screen.date.fill(TODAY);
    for (const row of await screen.rows.all()) await mark(row);

    // Em outro computador.
    const invoiceOf = Object.fromEntries((await invoices()).map((i) => [i.student_id, i.id]));
    const pay = async (first: string, cents: number) =>
      ok(
        await owner.rpc("record_payment", {
          p_invoice_id: invoiceOf[ids[first]!]!,
          p_amount_cents: cents,
          p_paid_on: TODAY,
          p_method: "cash",
          p_reference: none,
        }),
      );
    await pay("Ana", 15000);
    await pay("Bia", 10000);
    const cancelled = await owner.rpc("cancel_invoice", {
      p_invoice_id: invoiceOf[ids.Caio!]!,
      p_reason: "Teste",
    });
    expect(cancelled.error).toBeNull();

    await screen.review.click();
    await screen.confirm.click();
    await expect(screen.result).toContainText("1 pagamento registrado, de R$ 150,00.");
    await expect(screen.result).toContainText("Ficaram de fora (3):");
    await expect(screen.result).toContainText(
      `Ana ${id} (abre em outra aba), ${MONTH}: já estava paga`,
    );
    await expect(screen.result).toContainText(
      `Bia ${id} (abre em outra aba), ${MONTH}: o que falta mudou para R$ 50,00: confira e marque de novo`,
    );
    await expect(screen.result).toContainText(
      `Caio ${id} (abre em outra aba), ${MONTH}: foi cancelada`,
    );
    // A primeira linha de cada um não se afasta das outras, e o nome continua um alvo de 44 px.
    await page.setViewportSize({ width: 375, height: 812 });
    const bia = screen.result.getByRole("listitem").filter({ hasText: `Bia ${id}` });
    const { height, lines } = await bia.evaluate((li) => {
      const style = getComputedStyle(li);
      const range = document.createRange();
      range.selectNodeContents(li);
      const tops = [...range.getClientRects()].map((r) => Math.round(r.bottom / 4));
      return {
        height: li.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
        lines: { of: parseFloat(style.lineHeight), some: new Set(tops).size },
      };
    });
    expect(lines.some).toBeGreaterThan(1);
    expect(height % lines.of).toBeLessThan(0.5);
    await expectTapTarget(bia.getByRole("link"));
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(screen.result.getByRole("link", { name: `Ana ${id}` })).toHaveAttribute(
      "href",
      `/app/${academy.slug}/students/${ids.Ana}#mensalidades`,
    );
    // Só a parcial sobra, com o valor novo e sem marca.
    await expect(screen.rows).toHaveCount(1);
    await expect(screen.rows).toContainText("R$ 50,00");
    await expect(screen.boxes).not.toBeChecked();
    // A ficha abre em outra aba, e as marcas de agora continuam nesta.
    await mark(screen.rows);
    const [record] = await Promise.all([
      page.waitForEvent("popup"),
      screen.result.getByRole("link", { name: `Bia ${id}` }).click(),
    ]);
    await expect(record).toHaveURL(new RegExp(`/students/${ids.Bia}#mensalidades$`));
    await record.close();
    await expect(screen.boxes).toBeChecked();
    expect(await payments()).toHaveLength(3);
  });

  test("o banco não responde por uma: ela continua na lista e marcada, e repetir resolve", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, generate, invoices, payments, ...academy } = await financeAcademy(id);
    const ana = await add(`Ana Dúvida ${id}`);
    await add(`Bia Dúvida ${id}`);
    await generate(THIS_MONTH);
    const { id: invoiceId } = (await invoices()).find((i) => i.student_id === ana)!;
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const screen = batchPage(page);
    await screen.open(academy.slug);
    await screen.date.fill(TODAY);
    for (const row of await screen.rows.all()) await mark(row);
    // Outra gravação segura a linha dela por mais tempo do que o banco espera.
    const held = holdInvoice(invoiceId, 14);
    await held.started;
    await screen.review.click();
    await screen.confirm.click();
    await expect(screen.result).toContainText("1 pagamento registrado", { timeout: 30_000 });
    await expect(screen.result).toContainText("não deu para confirmar: continua marcada");
    await expect(screen.rows).toHaveCount(1);
    await expect(screen.rows).toContainText(`Ana Dúvida ${id}`);
    await expect(screen.boxes).toBeChecked();
    await held.ended;
    await screen.review.click();
    await screen.confirm.click();
    await expect(page.getByText("Nenhuma mensalidade a receber.")).toBeVisible();
    expect(await payments()).toHaveLength(2);
  });

  test("cada papel e cada academia: só dono e financeiro abrem, e cada lista é só dela", async ({
    page,
  }) => {
    test.setTimeout(200_000);
    const id = uniqueSuffix();
    const { add, generate, owner, ...academy } = await financeAcademy(id);
    await add(`Ana Aqui ${id}`);
    await generate(THIS_MONTH);
    const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const slug = `pagamentos-e2e-${id}`;
    const other = ok(
      await platform.rpc("create_academy", {
        p_name: `Academia Vizinha ${id}`,
        p_slug: slug,
        p_owner_email: academy.ownerEmail,
      }),
    )[0]!;
    const accepted = await owner.rpc("accept_invitation", { p_token: other.invitation_token });
    expect(accepted.error).toBeNull();
    const there = academyTools(owner, other.academy_id);
    await there.add(`Bia Vizinha ${id}`);
    await there.generate(THIS_MONTH);
    const invite = async (role: "instructor" | "financial") => {
      const email = `${role}-pagamentos-${id}@beltflow.test`;
      const token = ok(
        await owner.rpc("create_invitation", {
          p_academy_id: academy.academyId,
          p_email: email,
          p_role: role,
        }),
      );
      await confirmedAccount(email, `Pessoa ${role} ${id}`);
      const member = await supabaseAs(email, PASSWORD);
      expect((await member.rpc("accept_invitation", { p_token: token })).error).toBeNull();
      return email;
    };
    const financial = await invite("financial");
    const instructor = await invite("instructor");
    const screen = batchPage(page);

    // O dono é das duas: quem separa é o filtro da leitura.
    await loginAs(page, academy.ownerEmail, PASSWORD);
    for (const [base, name] of [
      [academy.slug, `Ana Aqui ${id}`],
      [slug, `Bia Vizinha ${id}`],
    ] as const) {
      await screen.open(base);
      await expect(screen.rows).toHaveCount(1);
      await expect(screen.rows).toContainText(name);
    }

    await loginAs(page, financial, PASSWORD);
    await screen.open(academy.slug);
    await screen.date.fill(TODAY);
    await mark(screen.rows);
    await screen.review.click();
    await screen.confirm.click();
    await expect(screen.result).toContainText("1 pagamento registrado");

    for (const email of [academy.adminEmail, instructor]) {
      await loginAs(page, email, PASSWORD);
      // Antes do streaming: 404 de verdade.
      expect((await page.goto(url(academy.slug)))?.status()).toBe(404);
      await expectNotFound(page);
    }
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/finance`);
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Registrar vários pagamentos" })).toHaveCount(0);
  });

  test("academia suspensa, com a tela aberta e depois: nada entra, e as marcas ficam", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, generate, payments, ...academy } = await financeAcademy(id);
    for (const first of ["Ana", "Bia"]) await add(`${first} Suspensa ${id}`);
    await generate(THIS_MONTH);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const screen = batchPage(page);
    await screen.open(academy.slug);
    await screen.date.fill(TODAY);
    for (const row of await screen.rows.all()) await mark(row);
    try {
      await suspendAcademy(academy.academyId);
      await screen.review.click();
      await screen.confirm.click();
      const refusal = page.getByRole("alert").filter({ hasText: "A academia está suspensa" });
      await expect(refusal).toHaveCount(1);
      await expect(screen.sheet).toBeHidden();
      await expect(page.getByText("Ficaram de fora")).toHaveCount(0);
      await expect(screen.boxes.nth(0)).toBeChecked();
      await expect(screen.boxes.nth(1)).toBeChecked();
      expect(await payments()).toEqual([]);

      await page.goto(url(academy.slug));
      await expect(screen.rows).toHaveCount(2);
      await expect(page.locator("main [data-read-only-notice]")).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      await expect(screen.review).toHaveCount(0);
      await expect(page.getByRole("main")).not.toContainText(/Marque|registre um por um/);
      await page.goto(`/app/${academy.slug}/finance`);
      await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Registrar vários pagamentos" })).toHaveCount(0);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });

  test("a sessão acaba com a tela aberta: uma frase, as marcas ficam, e entrar em outra aba resolve", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, generate, payments, ...academy } = await financeAcademy(id);
    await add(`Ana Sessão ${id}`);
    await generate(THIS_MONTH);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const screen = batchPage(page);
    await screen.open(academy.slug);
    await screen.date.fill(TODAY);
    await mark(screen.rows);
    const cookies = await page.context().cookies();
    await page.context().clearCookies();
    await screen.review.click();
    await screen.confirm.click();
    await expect(page.getByRole("alert").filter({ hasText: "Sua sessão terminou" })).toHaveText(
      "Sua sessão terminou. Entre de novo em outra aba e volte aqui: as marcações continuam nesta tela.",
    );
    await expect(page).toHaveURL(new RegExp(`${url(academy.slug)}$`));
    await expect(screen.boxes).toBeChecked();
    expect(await payments()).toEqual([]);
    // Em outra aba entrou uma conta de outra academia: a tela diz que é outra conta, no lugar de "Página não
    // encontrada", e leva para entrar de novo.
    const other = await createPilotAcademy(uniqueSuffix());
    const tab = await page.context().newPage();
    await loginAs(tab, other.ownerEmail, PASSWORD);
    await screen.review.click();
    const answered = page.waitForResponse((r) => r.request().method() === "POST");
    await screen.confirm.click();
    await answered;
    await expect(screen.sheet).toBeHidden();
    const refused = page.getByRole("alert").filter({ hasText: "Outra conta entrou" });
    await expect(refused).toContainText(
      "Outra conta entrou neste aparelho, e os pagamentos não foram registrados. Toque em Entrar de novo para voltar à sua conta.",
    );
    await expect(refused.getByRole("link", { name: "Entrar de novo" })).toBeVisible();
    await expect(page.getByText("Sua sessão terminou")).toHaveCount(0);
    await expect(screen.boxes).toBeChecked();
    expect(await payments()).toEqual([]);
    // Entrou de novo em outra aba: os cookies são os mesmos das duas.
    await page.context().clearCookies();
    await page.context().addCookies(cookies);
    await screen.review.click();
    await screen.confirm.click();
    await expect(screen.result).toContainText("1 pagamento registrado");
    expect(await payments()).toHaveLength(1);
  });
});

test("“Pagou outro valor” abre a ficha já em Mensalidades, para o dono e para o financeiro", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, generate, ...academy } = await financeAcademy(id);
  await add(`Ana ${id}`);
  await generate(THIS_MONTH);
  const financial = await addMember(academy, "financial");
  const screen = batchPage(page);
  for (const [who, email] of [
    ["dono", academy.ownerEmail],
    ["financeiro", financial],
  ] as const) {
    await loginAs(page, email, PASSWORD);
    await screen.open(academy.slug);
    // Várias vezes: a ficha do dono chega em pedaços, e o defeito não aparecia sempre.
    for (let turn = 1; turn <= 4; turn += 1) {
      const [record] = await Promise.all([
        page.waitForEvent("popup"),
        screen.rows
          .first()
          .getByRole("link", { name: /^Pagou outro valor/ })
          .click(),
      ]);
      const section = record.locator("#mensalidades");
      await expect(section).toBeVisible();
      await expect(section.getByRole("heading", { level: 2 }), `${who}, ${turn}`).toBeInViewport({
        ratio: 1,
      });
      // Quem subiu na ficha fica onde está.
      if (turn === 1) {
        await waitForHydration(section.getByRole("button").first());
        await record.evaluate(() => window.scrollTo(0, 0));
        await record.waitForTimeout(500);
        expect(await record.evaluate(() => window.scrollY)).toBe(0);
      }
      await record.close();
    }
  }
});
