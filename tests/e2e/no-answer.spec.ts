import { psql } from "./site-helpers";
import { createStudent, loginAs, studentUrl } from "./finance-helpers";
import { expect, type Page, type Route, test } from "./fixtures";
import {
  addDaysIso,
  openAppMenu,
  PASSWORD,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";

// Sprint 18a — tela que não prende. O envio fica sem resposta, como no Wi-Fi sem internet: aos 30 segundos o formulário
// volta, o menu funciona e um envio novo sai, com o Next de verdade, que manda as ações uma por vez. E o que ficou preso
// e chega depois não entra em dobro. Academias descartáveis, com dados sintéticos.

const UNANSWERED =
  "Não recebemos a resposta do servidor. Confira a conexão e veja se já foi salvo antes de tentar de novo.";
const alert = (page: Page) => page.locator("main [role=alert]").filter({ hasText: UNANSWERED });
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const isAction = (route: Route) =>
  route.request().method() === "POST" && Boolean(route.request().headers()["next-action"]);

test.setTimeout(180_000);

/** Segura os próximos `count` envios. `release` manda os presos ao servidor, como quando a internet volta. */
async function holdNext(page: Page, count = 1) {
  const held: Route[] = [];
  let left = count;
  await page.route("**/*", (route) => {
    if (left === 0 || !isAction(route)) return route.fallback();
    left -= 1;
    held.push(route);
  });
  return {
    held,
    async release() {
      for (const route of held.splice(0)) {
        const arrived = page.waitForResponse((r) => r.request() === route.request());
        await route.continue();
        await arrived;
      }
    },
  };
}

/**
 * Turmas não chega ao navegador antes da hora. O Next busca adiantado o começo de cada página do menu (o esqueleto,
 * loading.tsx): se ele chega antes de a internet cair, o toque no menu já troca de página, e não há ida presa.
 */
async function holdClasses(page: Page) {
  const pages: Route[] = [];
  let held = true;
  await page.route(/\/classes(\?|$)/, (route) =>
    held ? void pages.push(route) : route.fallback(),
  );
  return async () => {
    held = false;
    for (const route of pages.splice(0)) await route.continue();
  };
}

async function openSettings(page: Page) {
  const academy = await createPilotAcademy(uniqueSuffix());
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/settings`);
  const save = page.getByRole("button", { name: "Salvar configurações" });
  await waitForHydration(save);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const city = async () =>
    (
      await owner
        .from("academy_settings")
        .select("city")
        .eq("academy_id", academy.academyId)
        .single()
    ).data!.city;
  return { ...academy, save, city, field: page.getByLabel("Cidade (opcional)") };
}

test("sem resposta por 30 segundos, com o relógio de verdade: o formulário volta, o envio novo sai e o menu abre", async ({
  page,
}) => {
  const { save, city, field, slug } = await openSettings(page);
  const { held } = await holdNext(page);
  await field.fill("Niterói");
  await save.click();
  const sentAt = Date.now();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  await expect(alert(page)).toBeVisible({ timeout: 35_000 });
  expect(Date.now() - sentAt).toBeGreaterThan(28_000);
  expect(Date.now() - sentAt).toBeLessThan(33_000);
  await expect(field).toHaveValue("Niterói");
  expect(held).toHaveLength(1);
  expect(await city()).toBeNull();

  // Antes, este envio esperava atrás do preso.
  await save.click();
  await expect(page.getByRole("status").filter({ hasText: "Configurações salvas." })).toBeVisible();
  expect(await city()).toBe("Niterói");

  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Alunos" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/students$`));
  await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
});

test("logo depois do limite, sem enviar de novo, o menu já abre a outra página", async ({
  page,
}) => {
  await page.clock.install();
  const { save, slug } = await openSettings(page);
  await holdNext(page);
  await save.click();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  await page.clock.fastForward(30_000);
  await expect(alert(page)).toBeVisible();
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Alunos" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/students$`));
  await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
});

test("o menu tocado durante a espera: no limite, a pessoa vai para a página que pediu, e fica nela", async ({
  page,
}) => {
  await page.clock.install();
  const { save, slug } = await openSettings(page);
  const { release } = await holdNext(page);
  await save.click();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Alunos" }).click();
  await page.clock.fastForward(30_000);
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/students$`));
  await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
  // O preso chega agora: a tela não muda de lugar.
  await release();
  await page.clock.fastForward(5_000);
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/students$`));
});

test("sem internet nenhuma: a página pedida não chega, e o envio seguinte sai assim que ela volta", async ({
  page,
}) => {
  await page.clock.install();
  const arrive = await holdClasses(page);
  const { save, city, field, slug } = await openSettings(page);
  let dead = true;
  // Nada responde e nada falha.
  await page.route("**/*", (route) => (dead ? undefined : route.continue()));
  await field.fill("Santos");
  await save.click();
  await page.clock.fastForward(30_000);
  await expect(alert(page)).toBeVisible();
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Turmas" }).click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/settings$`));
  if (await page.getByRole("dialog").isVisible()) await page.keyboard.press("Escape");

  // A internet volta: a página pedida antes ainda chega, junto do envio novo, e não leva a pessoa embora.
  dead = false;
  await save.click();
  await arrive();
  await expect(page.getByRole("status").filter({ hasText: "Configurações salvas." })).toBeVisible();
  expect(await city()).toBe("Santos");
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/settings$`));
});

test("sem internet nenhuma, e o menu tocado durante a espera: a tela volta com o digitado, e o menu abre quando ela volta", async ({
  page,
}) => {
  await page.clock.install();
  await holdClasses(page);
  const { save, city, field, slug } = await openSettings(page);
  let dead = true;
  await page.route("**/*", (route) => (dead ? undefined : route.continue()));
  await field.fill("Santos");
  await save.click();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Turmas" }).click();
  await page.clock.fastForward(45_000);
  await expect(alert(page)).toBeVisible();
  await expect(save).toBeEnabled();
  await expect(field).toHaveValue("Santos");
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/settings$`));

  // A internet volta: a mesma página do menu abre, e o que ficou preso não foi gravado por fora.
  dead = false;
  if (await page.getByRole("dialog").isVisible()) await page.keyboard.press("Escape");
  await (await openAppMenu(page)).getByRole("link", { name: "Turmas" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/classes$`));
  await expect(page.getByRole("heading", { level: 1, name: "Turmas" })).toBeVisible();
  expect(await city()).toBeNull();
});

test("a página pedida demora, e chega depois do limite do envio: a ida vale", async ({ page }) => {
  await page.clock.install();
  const arrive = await holdClasses(page);
  const { save, slug } = await openSettings(page);
  await holdNext(page);
  await save.click();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  await page.clock.fastForward(20_000);
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Turmas" }).click();
  await page.clock.fastForward(20_000);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/settings$`));
  await arrive();
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/classes$`));
  await page.clock.fastForward(60_000);
  await expect(page).toHaveURL(new RegExp(`/app/${slug}/classes$`));
  await expect(page.getByRole("heading", { level: 1, name: "Turmas" })).toBeVisible();
});

test("o envio preso de uma página deixada para trás não atrapalha o da página nova", async ({
  page,
}) => {
  await page.clock.install();
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  await createStudent(owner, `Theo ${id}`, { academyId: academy.academyId, track: false });
  const leads = () =>
    psql(`select count(*) from public.leads where academy_id = '${academy.academyId}'`);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/students/photos`);
  const input = page.locator('main input[type="file"]');
  await waitForHydration(input);
  await input.setInputFiles({ name: `Theo ${id}.png`, mimeType: "image/png", buffer: PNG });
  const { held } = await holdNext(page, 2);
  await page.getByRole("button", { name: /^Enviar \d* ?foto/ }).click();
  await expect.poll(() => held.length).toBe(1);

  // Deixa a foto para trás e cadastra um interessado. O prazo da foto (60 segundos) vence com o cadastro no ar.
  page.on("dialog", (dialog) => void dialog.accept());
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Interessados" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  await page.locator('a[href$="/leads/new"]').first().click();
  await expect(page).toHaveURL(/\/leads\/new$/);
  await page.clock.fastForward(45_000);
  const name = page.getByLabel("Nome de quem procurou a academia");
  const notified = page.getByLabel("Avisei a pessoa sobre o uso dos dados.");
  const send = page.getByRole("button", { name: "Cadastrar interessado" });
  await name.fill(`Bia ${id}`);
  await page.getByLabel("Telefone (WhatsApp)").fill("(21) 99999-0000");
  await notified.check();
  await send.click();
  await expect.poll(() => held.length).toBe(2);
  await page.clock.fastForward(20_000);
  await held[1]!.continue();
  await expect(page).toHaveURL(/\/leads\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: `Bia ${id}` })).toBeVisible();
  expect(leads()).toBe("1");
});

test("o envio da página nova espera só o próprio prazo, e não o da página deixada para trás", async ({
  page,
}) => {
  await page.clock.install();
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  await createStudent(owner, `Theo ${id}`, { academyId: academy.academyId, track: false });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/students/photos`);
  const input = page.locator('main input[type="file"]');
  await waitForHydration(input);
  await input.setInputFiles({ name: `Theo ${id}.png`, mimeType: "image/png", buffer: PNG });
  const { held } = await holdNext(page, 2);
  await page.getByRole("button", { name: /^Enviar \d* ?foto/ }).click();
  await expect.poll(() => held.length).toBe(1);
  page.on("dialog", (dialog) => void dialog.accept());
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Configurações" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByLabel("Cidade (opcional)").fill("Niterói");
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expect.poll(() => held.length).toBe(2);
  await page.clock.fastForward(31_000);
  await expect(alert(page)).toBeVisible();
  await expect(page.getByLabel("Cidade (opcional)")).toHaveValue("Niterói");
});

test("anular um plano sem resposta, e ele tinha sido anulado: ao fechar, o foco vai para Plano atual", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const { id: student } = await createStudent(owner, `Theo ${id}`, {
    academyId: academy.academyId,
    track: false,
  });
  const plan = await owner.rpc("save_membership_plan", {
    ...{ p_academy_id: academy.academyId, p_plan_id: null as never, p_name: "Mensal" },
    ...{ p_amount_cents: 15000, p_description: null as never },
  });
  await owner.rpc("subscribe_student", {
    ...{ p_student_id: student, p_plan_id: plan.data!, p_starts_on: todayInAcademy() },
    ...{ p_discount_kind: "none" as const, p_discount_value: null as never },
    ...{ p_due_day: null as never, p_notes: null as never },
  });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(studentUrl(student, `/app/${academy.slug}`));
  const undo = page.getByRole("button", { name: "Anular ligação: Mensal" });
  await waitForHydration(undo);
  await undo.click();
  const form = page.getByRole("form", { name: "Anular ligação: Mensal" });
  await form.getByLabel("Motivo da anulação").fill("Ligado no aluno errado");
  // Grava, e a resposta se perde.
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || !isAction(route)) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await form.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(alert(page)).toBeVisible();
  await form.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Plano atual" })).toBeFocused();
});

test("o cadastro que ficou preso e chega depois do repetido não entra em dobro", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A regra é do servidor: basta no computador.");
  await page.clock.install();
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const { id: student } = await createStudent(owner, `Theo ${id}`, {
    academyId: academy.academyId,
    track: false,
  });
  const base = `/app/${academy.slug}`;
  const count = (table: string, where = "true") =>
    Number(
      psql(
        `select count(*) from public.${table} where academy_id = '${academy.academyId}' and ${where}`,
      ),
    );
  await loginAs(page, academy.ownerEmail, PASSWORD);

  const cases: {
    name: string;
    path: string;
    button: string;
    fill: () => Promise<void>;
    /** O que a pessoa precisa marcar de novo depois da recusa. */
    again?: () => Promise<void>;
    done: () => Promise<void>;
    saved: () => number;
  }[] = [
    {
      name: "professor",
      path: `${base}/instructors`,
      button: "Cadastrar professor",
      async fill() {
        await page.getByLabel("Nome completo").fill(`Rita ${id}`);
        await page.getByLabel("Faixa").selectOption("black");
      },
      done: () => expect(page.getByText("Professor cadastrado.")).toBeVisible(),
      saved: () => count("instructors", `full_name = 'Rita ${id}'`),
    },
    {
      name: "observação",
      path: studentUrl(student, base),
      button: "Registrar observação",
      fill: () => page.getByLabel("Nova observação").fill("Chegou atrasado."),
      done: () => expect(page.getByText("Observação registrada.")).toBeVisible(),
      saved: () => count("student_notes"),
    },
    {
      name: "interessado",
      path: `${base}/leads/new`,
      button: "Cadastrar interessado",
      async fill() {
        await page.getByLabel("Nome de quem procurou a academia").fill(`Bia ${id}`);
        await page.getByLabel("Telefone (WhatsApp)").fill("(21) 99999-0000");
        await page.getByLabel("Avisei a pessoa sobre o uso dos dados.").check();
      },
      again: () => page.getByLabel("Avisei a pessoa sobre o uso dos dados.").check(),
      done: () => expect(page).toHaveURL(/\/leads\/[0-9a-f-]{36}$/),
      saved: () => count("leads"),
    },
    {
      name: "recado",
      path: `${base}/announcements/new`,
      button: "Publicar recado",
      async fill() {
        await page.getByLabel("Título").fill("Sábado sem treino");
        await page.getByLabel("Recado", { exact: true }).fill("Feriado.\nVoltamos na segunda.");
      },
      done: () => expect(page).toHaveURL(/\/announcements$/),
      saved: () => count("announcements"),
    },
    {
      name: "campeonato",
      path: `${base}/championships/new`,
      button: "Cadastrar evento",
      async fill() {
        await page.getByLabel("Nome do evento").fill(`Copa ${id}`);
        await page.getByLabel("Organizador").selectOption("other");
        await page.getByLabel("Cidade").fill("Niterói");
        await page.getByLabel("UF", { exact: true }).selectOption("RJ");
        await page.getByLabel("Início").fill(addDaysIso(todayInAcademy(), 60));
        await page.getByLabel("Link do site oficial").fill("https://exemplo.com.br/copa");
      },
      done: () => expect(page).toHaveURL(/\/championships\/[0-9a-f-]{36}$/),
      saved: () => count("championships"),
    },
  ];
  for (const { name, path, button, fill, again, done, saved } of cases) {
    await test.step(name, async () => {
      await page.goto(path);
      const send = page.getByRole("button", { name: button });
      await waitForHydration(send);
      await fill();
      const { release } = await holdNext(page);
      await send.click();
      await page.clock.fastForward(30_000);
      await expect(alert(page)).toBeVisible();
      expect(saved()).toBe(0);
      await again?.();
      await send.click();
      await done();
      expect(saved()).toBe(1);
      await release();
      expect(saved()).toBe(1);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });
  }
});
