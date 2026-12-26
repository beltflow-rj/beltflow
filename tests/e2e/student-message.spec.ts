import { expect, test } from "./fixtures";
import {
  DEMO,
  DEMO_PASSWORD,
  expectTapTarget,
  signIn,
  supabaseAs,
  waitForHydration,
} from "./helpers";
import { look } from "./notices-helpers";
import {
  loginAs,
  otherSession,
  PORTAL,
  portalUrl,
  SEED_STUDENTS,
  studentFichaUrl,
} from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 20c — o recado para o aluno, da ficha ao portal, e separado das observações da equipe.

const reset = () => psql("delete from public.student_messages");
test.beforeEach(reset);
test.afterAll(reset);

const section = (page: import("@playwright/test").Page) => page.locator("#recado");

test("o professor vê quem vai ler, manda, a família lê, e retirado some", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const text = `Parabéns pelo treino ${Date.now()}`;
  await signIn(page, DEMO.instructor, DEMO_PASSWORD, { next: studentFichaUrl(SEED_STUDENTS.lia) });
  const box = section(page);
  await expect(box.getByText("Quem vai ler")).toBeVisible();
  await expect(box.getByText(/responsável legal/).first()).toBeVisible();
  await expect(box.getByText("Sem avisos no celular: lê quando abrir o portal.")).toBeVisible();
  await expect(box.getByText("Não escreva sobre saúde nem fale de outro aluno.")).toBeVisible();
  // Em outro bloco, e com outra frase.
  await expect(page.locator("#observacoes")).toContainText("O aluno nunca vê.");
  await expect(box.locator("#note-body")).toHaveCount(0);

  const field = box.getByLabel("Recado");
  const send = box.getByRole("button", { name: "Enviar recado" });
  await waitForHydration(send);
  await expectTapTarget(send);
  await field.fill("a".repeat(501));
  await send.click();
  await expect(box.getByText("até 500 letras.").last()).toBeVisible();
  await expect(field).toHaveValue("a".repeat(501));
  await field.fill(text);
  await send.click();
  await expect(box.getByText("Recado enviado. Já aparece no portal.")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(box.getByRole("listitem").filter({ hasText: text })).toBeVisible();
  await look(page, "ficha-recado");

  // Uma observação da equipe, para provar que não atravessa.
  const secret = `Observação interna ${Date.now()}`;
  const note = page.locator("#observacoes");
  await note.getByLabel("Nova observação").fill(secret);
  await note.getByRole("button", { name: "Registrar observação" }).click();
  await expect(note.getByText(secret)).toBeVisible();

  const family = await otherSession(browser, testInfo);
  const portal = await family.newPage();
  await signIn(portal, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  const home = portal
    .locator('[data-slot="card"]')
    .filter({ has: portal.getByRole("heading", { name: "Recado para Lia" }) });
  await expect(home).toContainText(text);
  await expect(home.getByText("Novo", { exact: true })).toBeVisible();
  await look(portal, "portal-inicio-recado");
  await home.getByRole("link", { name: /Ver os recados/ }).click();
  await expect(portal).toHaveURL(new RegExp(`aluno=${SEED_STUDENTS.lia}#para-voce$`));
  await expect(portal.locator("#para-voce")).toContainText(text);
  await expect(portal.locator("#para-voce").getByText("Novo", { exact: true })).toBeVisible();
  await expect(box.getByText(/quem ganhar acesso ao portal depois/i)).toBeVisible();
  await look(portal, "portal-recados");
  expect(await portal.content()).not.toContain(secret);
  // Lido: a marca sai do Início. O do outro filho não tem recado.
  await portal.goto(portalUrl());
  await expect(home).toContainText(text);
  await expect(home.getByText("Novo", { exact: true })).toHaveCount(0);
  await expect(portal.getByRole("heading", { name: "Recado para Davi" })).toHaveCount(0);

  const item = box.getByRole("listitem").filter({ hasText: text });
  await item.getByRole("button", { name: "Retirar" }).click();
  await item.getByRole("button", { name: "Retirar o recado" }).click();
  await expect(box.getByText("Recado retirado. Ele não aparece mais no portal.")).toBeVisible();
  await expect(item).toContainText("Retirado em");
  await portal.goto(portalUrl(undefined, "recados", SEED_STUDENTS.lia));
  await expect(portal.getByText("Nenhum recado para Lia.")).toBeVisible();
  expect(await portal.content()).not.toContain(text);
  await family.close();
});

test("ninguém para ler: diz antes, e não oferece o campo", async ({ page }) => {
  await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: studentFichaUrl(SEED_STUDENTS.leo) });
  await expect(section(page).getByText("Ninguém leria agora")).toBeVisible();
  await expect(section(page).getByLabel("Recado")).toHaveCount(0);
});

test("o financeiro não vê a seção nem os recados; o professor não retira o do dono", async ({
  page,
}) => {
  const owner = await supabaseAs(DEMO.owner);
  const text = `Do dono ${Date.now()}`;
  const { error } = await owner.rpc("send_student_message", {
    p_student_id: SEED_STUDENTS.lia,
    p_body: text,
  });
  expect(error).toBeNull();
  await loginAs(page, DEMO.financial);
  await page.goto(studentFichaUrl(SEED_STUDENTS.lia));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(section(page)).toHaveCount(0);
  expect(await page.content()).not.toContain(text);

  await loginAs(page, DEMO.instructor);
  await page.goto(studentFichaUrl(SEED_STUDENTS.lia));
  await expect(section(page).getByText(text)).toBeVisible();
  await expect(section(page).getByRole("button", { name: "Retirar" })).toHaveCount(0);
});
