import { expect, type Page, test } from "./fixtures";

import {
  addDaysIso,
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  openAppMenu,
  PASSWORD,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  createMuralAcademy,
  muralUrl,
  publishAnnouncement,
  withdrawAnnouncement,
} from "./mural-helpers";
import { reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs, portalUrl } from "./portal-helpers";

// Sprint 14 — o Mural de recados: o dono escreve, corrige, copia e tira; o professor só lê; no portal, cada aluno vê
// os da academia toda e os das turmas dele. Academia descartável por teste; dados sintéticos.

const recadoCard = (page: Page, title: string) =>
  page.locator("[data-announcement-id]").filter({ hasText: title });

test.describe("Mural: a equipe", () => {
  test.skip(({ isMobile }) => isMobile, "A equipe roda no desktop; o portal, também no celular.");
  test.setTimeout(120_000);

  test("o dono publica para uma turma, copia, corrige e tira do mural", async ({
    page,
    context,
  }) => {
    const academy = await createMuralAcademy(uniqueSuffix());
    const mural = muralUrl(academy.slug);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const menu = await openAppMenu(page);
    await menu.getByRole("link", { name: "Mural", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mural" })).toBeVisible();
    await expect(page.getByText("Nenhum recado valendo agora.")).toBeVisible();

    // Escrever: a prévia e o contador acompanham; o erro mostra o campo e não perde nada.
    await page.getByRole("link", { name: "Novo recado" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Novo recado" })).toBeVisible();
    const title = page.getByLabel("Título");
    await waitForHydration(title);
    await expect(page.getByLabel("Vale até")).toHaveValue(addDaysIso(todayInAcademy(), 7));
    const body = "Começa às <b>7h</b>.\nTragam água.";
    await page.getByLabel("Recado", { exact: true }).fill(body);
    await page.getByRole("radio", { name: "Turmas escolhidas" }).check();
    await page.getByRole("button", { name: "Publicar recado" }).click();
    await expect(page.getByText("Escreva um título, com pelo menos 3 caracteres.")).toBeVisible();
    await expect(page.getByText("Escolha pelo menos uma turma.")).toBeVisible();
    await expect(page.getByLabel("Recado", { exact: true })).toHaveValue(body);
    await expect(page.getByRole("radio", { name: "Turmas escolhidas" })).toBeChecked();

    await title.fill("Treino de competição");
    await page.getByRole("checkbox", { name: "Competição" }).check();
    const preview = page.getByRole("region", { name: "Como o aluno vê" });
    await expect(preview).toContainText("Treino de competição");
    await expect(preview).toContainText("Turma: Competição");
    await expect(preview).toContainText("Começa às <b>7h</b>.");
    await expect(page.getByText("20 de 80 caracteres")).toBeVisible();
    await page.getByRole("button", { name: "Publicar recado" }).click();

    // De volta ao mural, com o aviso, que não volta ao recarregar.
    await expect(page.getByText("Recado no ar. O portal já mostra esta versão.")).toBeVisible();
    await expect(page).toHaveURL(mural);
    await page.reload();
    await expect(page.getByText("Recado no ar.")).toHaveCount(0);
    const card = recadoCard(page, "Treino de competição");
    await expect(card).toContainText("Turma: Competição");
    await expect(card).toContainText("Mestre Assinatura");
    const id = await card.getAttribute("data-announcement-id");

    // Copiar: nada é enviado, o texto vai para a área de transferência.
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const copy = card.getByRole("button", { name: /^Copiar para o WhatsApp/ });
    await waitForHydration(copy);
    await copy.click();
    await expect(card.getByRole("button", { name: "Copiado" })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll("\r\n", "\n")).toBe(
      `*Treino de competição*\nTurma: Competição\n\n${body}`,
    );

    // Corrigir.
    await card.getByRole("link", { name: /^Editar/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Editar recado" })).toBeVisible();
    await waitForHydration(title);
    await expect(title).toHaveValue("Treino de competição");
    await expect(page.getByRole("checkbox", { name: "Competição" })).toBeChecked();
    await title.fill("Treino de sábado");
    await page.getByRole("button", { name: "Salvar recado" }).click();
    await expect(page.getByText("Recado no ar. O portal já mostra esta versão.")).toBeVisible();
    await expect(recadoCard(page, "Treino de sábado")).toContainText("Editado em");

    // Outra pessoa muda o recado enquanto o formulário está aberto: ninguém grava por cima.
    await page.goto(`${mural}/${id}/edit`);
    await waitForHydration(title);
    const { data: seen } = await academy.owner
      .from("announcements")
      .select("updated_at")
      .eq("id", id!)
      .single();
    const changed = await academy.owner.rpc("save_announcement", {
      p_academy_id: academy.academyId,
      p_id: id!,
      p_title: "Treino de domingo",
      p_body: "Mudou.",
      p_expires_on: todayInAcademy(),
      p_seen_at: seen!.updated_at,
    });
    expect(changed.error, changed.error?.message).toBeNull();
    await title.fill("Por cima");
    await page.getByRole("button", { name: "Salvar recado" }).click();
    await expect(
      page.getByText("Este recado mudou em outra aba ou por outra pessoa."),
    ).toBeVisible();
    await expect(title).toHaveValue("Por cima");

    // Tirar do mural, em dois passos: some na hora e fica guardado entre os antigos.
    await page.goto(mural);
    const sunday = recadoCard(page, "Treino de domingo");
    await expect(sunday).toContainText("Toda a academia");
    await expect(sunday).toContainText("Vale até hoje");
    const withdraw = sunday.getByRole("button", { name: "Tirar do mural: Treino de domingo" });
    await waitForHydration(withdraw);
    await withdraw.click();
    const confirm = sunday.getByRole("button", { name: "Tirar do mural", exact: true });
    await expect(confirm).toBeFocused();
    await confirm.click();
    await expect(page.getByText("Recado tirado do mural.")).toBeVisible();
    await expect(page.getByText("Nenhum recado valendo agora.")).toBeVisible();
    await expect(sunday).toBeHidden();
    await page.getByText("Já terminados ou tirados (1)").click();
    await expect(sunday).toContainText("Tirado em");
    await expect(sunday.getByRole("button")).toHaveCount(0);
    // O tirado não se edita.
    await page.goto(`${mural}/${id}/edit`);
    await expectNotFound(page);
  });

  test("o aviso de publicado não volta: nem tirando outro recado, nem no Voltar", async ({
    page,
  }) => {
    const academy = await createMuralAcademy(uniqueSuffix());
    const mural = muralUrl(academy.slug);
    await publishAnnouncement(academy, {
      title: "Recado antigo",
      body: "Já passou.",
      expiresOn: addDaysIso(todayInAcademy(), 7),
    });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`${mural}/new`);
    const title = page.getByLabel("Título");
    await waitForHydration(title);
    await title.fill("Recado novo");
    await page.getByLabel("Recado", { exact: true }).fill("Começa às 7h.");
    await page.getByRole("button", { name: "Publicar recado" }).click();
    const published = page.getByText("Recado no ar. O portal já mostra esta versão.");
    await expect(published).toBeVisible();
    await expect(page).toHaveURL(mural);

    const old = recadoCard(page, "Recado antigo");
    await old.getByRole("button", { name: "Tirar do mural: Recado antigo" }).click();
    await old.getByRole("button", { name: "Tirar do mural", exact: true }).click();
    await expect(page.getByText("Recado tirado do mural.")).toBeVisible();
    await expect(published).toHaveCount(0);
    await expect(page).toHaveURL(mural);

    // Corrige, vê o aviso, abre outra tela e volta: a página guardada tinha o aviso dentro.
    await recadoCard(page, "Recado novo")
      .getByRole("link", { name: /^Editar/ })
      .click();
    await waitForHydration(title);
    await title.fill("Recado novinho");
    await page.getByRole("button", { name: "Salvar recado" }).click();
    await expect(published).toBeVisible();
    await expect(page).toHaveURL(mural);
    await recadoCard(page, "Recado novinho")
      .getByRole("link", { name: /^Editar/ })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Editar recado" })).toBeVisible();
    await page.goBack();
    await expect(recadoCard(page, "Recado novinho")).toBeVisible();
    await expect(published).toHaveCount(0);
  });

  test("o professor lê e copia, sem escrever; a academia suspensa também", async ({ page }) => {
    const academy = await createMuralAcademy(uniqueSuffix());
    const mural = muralUrl(academy.slug);
    const id = await publishAnnouncement(academy, {
      title: "Sábado não tem treino",
      body: "Voltamos na segunda.",
      expiresOn: addDaysIso(todayInAcademy(), 7),
    });
    const card = recadoCard(page, "Sábado não tem treino");
    const readsOnly = async () => {
      await page.goto(mural);
      await expect(card).toContainText("Voltamos na segunda.");
      await expect(card.getByRole("button", { name: /^Copiar para o WhatsApp/ })).toBeVisible();
      await expect(page.getByRole("link", { name: "Novo recado" })).toHaveCount(0);
      await expect(card.getByRole("link", { name: /^Editar/ })).toHaveCount(0);
      await expect(card.getByRole("button", { name: /^Tirar do mural/ })).toHaveCount(0);
    };

    await loginAs(page, academy.instructorEmail, PASSWORD);
    await readsOnly();
    await expect(page.getByText("Só o dono e os administradores escrevem no mural.")).toBeVisible();
    // 404 de verdade: o layout decide antes de a página começar a chegar.
    for (const path of ["new", `${id}/edit`]) {
      expect((await page.goto(`${mural}/${path}`))?.status()).toBe(404);
      await expectNotFound(page);
    }

    await loginAs(page, academy.ownerEmail, PASSWORD);
    try {
      await suspendAcademy(academy.academyId);
      await readsOnly();
      await page.goto(`${mural}/new`);
      await expect(page.locator("main form [data-read-only-notice]")).toBeVisible();
      await expect(page.getByRole("button", { name: "Publicar recado" })).toHaveCount(0);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});

test("portal: cada aluno vê os da academia toda e os da turma dele, até serem tirados", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const academy = await createMuralAcademy(uniqueSuffix());
  const week = addDaysIso(todayInAcademy(), 7);
  const all = await publishAnnouncement(academy, {
    title: "Sábado não tem treino",
    body: "Voltamos na <b>segunda</b>.\nBom descanso!",
    expiresOn: week,
  });
  const forClass = await publishAnnouncement(academy, {
    title: "Treino de competição",
    body: `Inscrição em https://exemplo.test/${"a".repeat(120)}`,
    classIds: [academy.classes.competition],
    expiresOn: todayInAcademy(),
  });
  const home = portalUrl(academy.slug);
  const board = portalUrl(academy.slug, "recados");
  const main = page.getByRole("main");

  // Quem treina na turma: os dois, no Início e na página.
  await loginAs(page, academy.students.competition.email, PASSWORD);
  await page.goto(home);
  await expect(main.getByRole("heading", { name: "Recados da academia" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Treino de competição" })).toBeVisible();
  await expect(main.getByText("Voltamos na <b>segunda</b>.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  const more = main.getByRole("link", { name: "Ver todos" });
  await expectTapTarget(more);
  await more.click();
  await expect(main.getByRole("heading", { level: 1, name: "Recados" })).toBeVisible();
  await expect(main.getByText("Turma: Competição")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Sábado não tem treino" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Quem treina em outra: só o da academia toda, nas duas telas.
  await loginAs(page, academy.students.adults.email, PASSWORD);
  for (const path of [home, board]) {
    await page.goto(path);
    await expect(main.getByRole("heading", { name: "Sábado não tem treino" })).toBeVisible();
    await expect(main.getByText("Treino de competição")).toHaveCount(0);
  }

  // O comprido: só o começo no Início, e o link leva a ele inteiro.
  const lines = Array.from({ length: 12 }, (_, n) => `Linha ${n + 1} do recado comprido.`);
  const long = await publishAnnouncement(academy, {
    title: "Exame de faixa",
    body: lines.join("\n"),
    expiresOn: week,
  });
  await page.goto(home);
  const full = main.getByRole("link", { name: /^Ler o recado inteiro.*Exame de faixa$/ });
  await expectTapTarget(full);
  const shown = main.getByText(lines[0]!);
  expect((await shown.boundingBox())!.height).toBeLessThan(140);
  await full.click();
  await expect(page).toHaveURL(new RegExp(`/recados#recado-${long}$`));
  await expect(main.getByText(lines.at(-1)!)).toBeInViewport();

  // Tirados, somem na hora; sem recado, o Início fica sem o bloco.
  for (const id of [all, forClass, long]) await withdrawAnnouncement(academy, id);
  await page.goto(home);
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByText("Recados da academia")).toHaveCount(0);
});
