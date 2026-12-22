import { expect, type Page, test } from "./fixtures";

import {
  athleteRow,
  championshipIdByName,
  CHAMPIONSHIPS_URL,
  championshipUrl,
  eventCard,
  letterSuffix,
  MEDALS_URL,
  medalTotal,
  pastEventYear,
  PLATFORM_CHAMPIONSHIPS_URL,
  SEED_EVENTS,
  studentName,
} from "./championships-helpers";
import {
  addDaysIso,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  openAppMenu,
  signIn,
  SUPER_ADMIN,
  todayInAcademy,
  waitForHydration,
} from "./helpers";
import { loginAs, PORTAL, portalUrl, SEED_STUDENTS } from "./portal-helpers";

// Sprint 08b — Campeonatos pela tela (plano 08, seção 9: C1 a C5 no que vale na tela). Roda no
// projeto "desktop"; o celular (375 px) fica em championships-mobile.spec.ts. Os eventos do seed são
// fictícios (championships-helpers.ts); o que o teste cria tem nome único e sai no fim.

/** O link oficial: aba nova, `noopener noreferrer` e https (C2). */
async function expectSafeOfficialLink(page: Page, scope: ReturnType<Page["locator"]>) {
  const link = scope.locator("a[data-official-link]").first();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("href", /^https:\/\//);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Topo (y) de um elemento na página. */
async function topOf(locator: ReturnType<Page["locator"]>): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, "o elemento não está na tela").not.toBeNull();
  return box!.y;
}

/** Abre o <details> de um controle da linha do atleta ("Registrar resultado", "Editar inscrição"). */
async function openDisclosure(row: ReturnType<Page["locator"]>, label: RegExp) {
  const summary = row.locator("summary").filter({ hasText: label });
  await summary.click();
  await expect(summary.locator("xpath=..")).toHaveAttribute("open", "");
}

test.describe("Sprint 08b — Campeonatos", () => {
  test.skip(({ isMobile }) => isMobile, "O celular roda em championships-mobile.spec.ts.");

  test("lista: menu, aviso, próximos primeiro, conferência antiga em destaque, filtros e link oficial", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: DEMO_BASE });
    const nav = await openAppMenu(page);
    await nav.getByRole("link", { name: "Campeonatos" }).click();
    await page.waitForURL((url) => url.pathname === CHAMPIONSHIPS_URL);
    await expect(page.getByRole("heading", { name: "Campeonatos", level: 1 })).toBeVisible();
    await expect(
      page.getByText("Datas e regras podem mudar. Confira sempre no site oficial."),
    ).toBeVisible();
    // Só o dono e o admin cadastram evento da academia.
    await expect(page.getByRole("link", { name: /Novo evento da academia/ })).toBeVisible();

    // Os próximos, do mais perto ao mais longe; o realizado não aparece sem "Passados".
    const upcoming = page.getByRole("region", { name: /^Próximos/ });
    const names = await upcoming.locator("li[data-championship-id]").allInnerTexts();
    const order = [SEED_EVENTS.local, SEED_EVENTS.next, SEED_EVENTS.state, SEED_EVENTS.stale].map(
      (n) => names.findIndex((t) => t.includes(n)),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    await expect(eventCard(page, SEED_EVENTS.past)).toHaveCount(0);
    await expect(eventCard(page, SEED_EVENTS.local)).toContainText("Evento da academia");

    // Conferência há mais de 30 dias: "Conferido em" em destaque; a recente, não.
    await expect(eventCard(page, SEED_EVENTS.stale).locator('[data-stale="true"]')).toContainText(
      /Conferido em \d{2}\/\d{2}\/\d{4}/,
    );
    await expect(eventCard(page, SEED_EVENTS.next).locator('[data-stale="true"]')).toHaveCount(0);
    await expect(eventCard(page, SEED_EVENTS.next)).toContainText(
      /Conferido em \d{2}\/\d{2}\/\d{4}/,
    );

    // C2: o link oficial abre numa aba nova, sem o app buscar nada.
    await expectSafeOfficialLink(page, eventCard(page, SEED_EVENTS.next));

    // Filtro por UF: só o do Paraná.
    const filters = page.getByRole("search", { name: "Filtrar campeonatos" });
    await filters.getByLabel("UF").selectOption("PR");
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/uf=PR/);
    await expect(eventCard(page, SEED_EVENTS.stale)).toHaveCount(1);
    await expect(eventCard(page, SEED_EVENTS.next)).toHaveCount(0);
    await expect(page.getByText("Filtro: PR.")).toBeVisible();

    // Por organizador (CBJJ) e limpar.
    await page.getByRole("link", { name: "Limpar filtros" }).first().click();
    await page.waitForURL((url) => url.pathname === CHAMPIONSHIPS_URL && url.search === "");
    await filters.getByLabel("Organizador").selectOption({ label: "CBJJ" });
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/organizador=cbjj/);
    await expect(eventCard(page, SEED_EVENTS.next)).toHaveCount(1);
    await expect(eventCard(page, SEED_EVENTS.stale)).toHaveCount(0);

    // Por mês: o mês do Aberto (hoje + 30).
    const month = addDaysIso(todayInAcademy(), 30).slice(0, 7);
    await page.goto(`${CHAMPIONSHIPS_URL}?mes=${month}`);
    await expect(eventCard(page, SEED_EVENTS.next)).toHaveCount(1);
    await expect(eventCard(page, SEED_EVENTS.stale)).toHaveCount(0);

    // "Passados": o realizado aparece numa seção à parte.
    await page.goto(CHAMPIONSHIPS_URL);
    await filters.getByLabel("Mostrar os passados").check();
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/passados=1/);
    const past = page.getByRole("region", { name: /^Passados/ });
    await expect(
      past.locator("li[data-championship-id]").filter({ hasText: SEED_EVENTS.past }),
    ).toHaveCount(1);
  });

  test("ficha do evento: inscrever, resultado só depois do início, quadro e ficha do aluno batem (C3, C4)", async ({
    page,
  }) => {
    const pastId = championshipIdByName(SEED_EVENTS.past);
    const nextId = championshipIdByName(SEED_EVENTS.next);
    const caio = { id: SEED_STUDENTS.caio, fullName: studentName(SEED_STUDENTS.caio) };
    const category = `Médio ${letterSuffix()}`;
    const year = pastEventYear();

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: `${MEDALS_URL}?ano=${year}` });
    await expect(page.getByRole("heading", { name: "Quadro de medalhas", level: 1 })).toBeVisible();
    const goldBefore = await medalTotal(page, "Ouro");
    // UX-M4: um rótulo só ("Participou") no total e na tabela.
    expect(await medalTotal(page, "Participou")).toBeGreaterThanOrEqual(0);
    await expect(page.getByRole("columnheader", { name: "Participou" })).toBeVisible();

    // Antes do evento, os resultados não entram.
    await page.goto(championshipUrl(nextId));
    await expect(page.getByRole("heading", { name: SEED_EVENTS.next, level: 1 })).toBeVisible();
    await expect(
      page.getByText("Os resultados entram a partir do primeiro dia do evento."),
    ).toBeVisible();
    await expect(page.locator("summary").filter({ hasText: /Registrar resultado/ })).toHaveCount(0);
    await expectSafeOfficialLink(page, page.locator("main"));
    // UX-M2: antes do evento, a inscrição vem antes dos atletas, com o envio laranja.
    const upcomingEnroll = page.locator("#inscrever:not(details)");
    await expect(upcomingEnroll).toBeVisible();
    expect(await topOf(upcomingEnroll)).toBeLessThan(
      await topOf(page.getByRole("heading", { name: /^Atletas da academia/ })),
    );

    // No realizado: atletas e resultados primeiro, a inscrição recolhida depois (UX-M2).
    await page.goto(championshipUrl(pastId));
    await expect(page.getByRole("heading", { name: SEED_EVENTS.past, level: 1 })).toBeVisible();
    // UX-B5: o subtítulo é uma frase.
    await expect(page.getByText("Evento de outro organizador, que já aconteceu.")).toBeVisible();
    const enroll = page.locator("details#inscrever");
    await expect(enroll).not.toHaveAttribute("open", "");
    expect(await topOf(page.getByRole("heading", { name: /^Atletas da academia/ }))).toBeLessThan(
      await topOf(enroll),
    );
    await enroll.locator("summary").click();
    await expect(enroll).toHaveAttribute("open", "");
    const form = enroll.locator("form");
    await waitForHydration(form.getByLabel("Aluno"));
    // UX-M1: sem aluno, a mensagem diz o que fazer.
    await form.getByRole("button", { name: "Inscrever aluno" }).click();
    await expect(form.getByText("Escolha o aluno.")).toBeVisible();
    await expect(form.getByText("Identificador inválido.")).toHaveCount(0);
    // UX-M6: a opção traz a faixa e a matrícula ao lado do nome.
    await expect(form.getByLabel("Aluno").locator(`option[value="${caio.id}"]`)).toHaveText(
      new RegExp(`^${escapeRegExp(caio.fullName)}, .*matrícula \\d{4}$`),
    );
    await form.getByLabel("Aluno").selectOption(caio.id);
    await form.getByLabel("Faixa").selectOption({ label: "Azul" });
    await form.getByLabel("Divisão de idade").selectOption({ label: "Adulto" });
    // C3: peso medido é recusado; só o nome da categoria.
    await form.getByLabel("Categoria de peso").fill("76 kg");
    await form.getByLabel("Situação").selectOption({ label: "Confirmado" });
    await form.getByRole("button", { name: "Inscrever aluno" }).click();
    await expect(form.getByText(/Não guardamos o peso/)).toBeVisible();
    await form.getByLabel("Categoria de peso").fill(category);
    await form.getByRole("button", { name: "Inscrever aluno" }).click();
    const row = athleteRow(page, caio.fullName, category);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Confirmado");
    await expect(row).toContainText(`Adulto, ${category}`);

    // C3: a mesma categoria de novo é recusada (uma inscrição por evento, aluno e categoria).
    await form.getByLabel("Aluno").selectOption(caio.id);
    await form.getByLabel("Faixa").selectOption({ label: "Azul" });
    await form.getByLabel("Divisão de idade").selectOption({ label: "Adulto" });
    await form.getByLabel("Categoria de peso").fill(category);
    await form.getByRole("button", { name: "Inscrever aluno" }).click();
    await expect(form.getByRole("alert")).toBeVisible();
    await expect(athleteRow(page, caio.fullName, category)).toHaveCount(1);

    // Resultado: ouro.
    await openDisclosure(row, /Registrar resultado/);
    await row.getByLabel(`Resultado de ${caio.fullName}`).selectOption({ label: "Ouro" });
    await row.getByRole("button", { name: "Salvar resultado" }).click();
    await expect(row.locator('[data-slot="placement-pill"]')).toContainText("Ouro");

    // C4: o quadro de medalhas soma um ouro; a ficha do aluno mostra o evento com o ouro.
    await page.goto(`${MEDALS_URL}?ano=${year}`);
    await expect.poll(() => medalTotal(page, "Ouro")).toBe(goldBefore + 1);
    await expect(page.getByRole("link", { name: SEED_EVENTS.past }).first()).toBeVisible();

    await page.goto(`${DEMO_BASE}/students/${caio.id}`);
    const section = page.locator("#campeonatos");
    await expect(section.getByRole("heading", { name: "Campeonatos" })).toBeVisible();
    await expect(section).toContainText(category);
    await expect(section.locator('[data-slot="placement-pill"]')).toContainText("Ouro");
    // UX-B4: o nome do evento leva à ficha dele.
    await expect(section.getByRole("link", { name: SEED_EVENTS.past })).toHaveAttribute(
      "href",
      championshipUrl(pastId),
    );

    // Limpeza pela tela: apaga o resultado e remove a inscrição (só sem resultado).
    await page.goto(championshipUrl(pastId));
    const again = athleteRow(page, caio.fullName, category);
    await openDisclosure(again, /Mudar resultado/);
    await again.getByRole("button", { name: `Apagar resultado de ${caio.fullName}` }).click();
    await expect(again.getByText(/A observação some junto\.$/)).toBeVisible();
    await again.getByRole("button", { name: "Confirmar e apagar" }).click();
    await expect(again.locator('[data-slot="placement-pill"]')).toHaveCount(0);
    await waitForHydration(again.getByRole("button", { name: /^Remover/ }));
    await again.getByRole("button", { name: /^Remover/ }).click();
    await again.getByRole("button", { name: "Remover", exact: true }).click();
    await expect(athleteRow(page, caio.fullName, category)).toHaveCount(0);

    await page.goto(`${MEDALS_URL}?ano=${year}`);
    await expect.poll(() => medalTotal(page, "Ouro")).toBe(goldBefore);
  });

  test("evento da academia: link só https, editar e arquivar (dono)", async ({ page }) => {
    const name = `Copa Interna E2E ${letterSuffix(6)}`;
    const renamed = `${name} editada`;
    const day = addDaysIso(todayInAcademy(), 40);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: CHAMPIONSHIPS_URL });
    await page.getByRole("link", { name: /Novo evento da academia/ }).click();
    await expect(
      page.getByRole("heading", { name: "Novo evento da academia", level: 1 }),
    ).toBeVisible();
    await waitForHydration(page.getByLabel("Organizador"));
    await page.getByLabel("Nome do evento").fill(name);
    await page.getByLabel("Organizador").selectOption({ label: "Outro" });
    await page.getByLabel("Cidade").fill("Niterói");
    await page.getByLabel("UF", { exact: true }).selectOption("RJ");
    await page.getByLabel("Início").fill(day);
    // C2: sem https, recusado.
    await page.getByLabel("Link do site oficial").fill("http://copa-interna.beltflow.test");
    await page.getByRole("button", { name: "Cadastrar evento" }).click();
    await expect(page.getByText(/começando com https:\/\//).first()).toBeVisible();
    await page.getByLabel("Link do site oficial").fill("https://copa-interna.beltflow.test/e2e");
    await page.getByRole("button", { name: "Cadastrar evento" }).click();

    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText(/Evento da academia\./)).toBeVisible();
    await expectSafeOfficialLink(page, page.locator("main"));
    const eventPath = new URL(page.url()).pathname;

    await page.getByRole("link", { name: "Editar evento" }).click();
    await expect(page.getByRole("heading", { name: "Editar evento", level: 1 })).toBeVisible();
    await waitForHydration(page.getByLabel("Nome do evento"));
    await page.getByLabel("Nome do evento").fill(renamed);
    await page.getByRole("button", { name: "Salvar evento" }).click();
    await expect(page.getByRole("heading", { name: renamed, level: 1 })).toBeVisible();

    await page.goto(CHAMPIONSHIPS_URL);
    await expect(eventCard(page, renamed)).toHaveCount(1);
    await eventCard(page, renamed).getByRole("link", { name: renamed }).first().click();
    await waitForHydration(page.getByRole("button", { name: "Arquivar evento" }));
    await page.getByRole("button", { name: "Arquivar evento" }).click();
    await page.getByRole("button", { name: "Arquivar", exact: true }).click();
    await page.waitForURL((url) => url.pathname === CHAMPIONSHIPS_URL);
    await expect(eventCard(page, renamed)).toHaveCount(0);

    // SEG-M1: o arquivado continua legível, mas sem o link oficial.
    await page.goto(eventPath);
    await expect(page.getByRole("heading", { name: renamed, level: 1 })).toBeVisible();
    await expect(page.getByText("Evento arquivado.")).toBeVisible();
    await expect(page.locator("main a[data-official-link]")).toHaveCount(0);
  });

  test("C1: o catálogo só pela plataforma, visto por todas as academias", async ({ page }) => {
    const name = `Open Fictício E2E ${letterSuffix(6)}`;
    const day = addDaysIso(todayInAcademy(), 50);

    // O dono não entra no editor do catálogo.
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: CHAMPIONSHIPS_URL });
    expect((await page.goto(PLATFORM_CHAMPIONSHIPS_URL))?.status()).toBe(404);
    await expectNotFound(page);
    // Nem edita evento do catálogo pela academia.
    const nextId = championshipIdByName(SEED_EVENTS.next);
    await page.goto(championshipUrl(nextId));
    await expect(page.getByRole("link", { name: "Editar evento" })).toHaveCount(0);
    // (O layout não sabe se o evento é do catálogo: a página responde "não encontrada".)
    await page.goto(`${championshipUrl(nextId)}/edit`);
    await expectNotFound(page);

    await page.context().clearCookies();
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password, {
      next: PLATFORM_CHAMPIONSHIPS_URL,
    });
    await expect(
      page.getByRole("heading", { name: "Catálogo de campeonatos", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(SEED_EVENTS.next).first()).toBeVisible();
    // O evento local da academia não aparece no catálogo.
    await expect(page.getByText(SEED_EVENTS.local)).toHaveCount(0);

    await page.getByRole("link", { name: /Novo evento/ }).click();
    await waitForHydration(page.getByLabel("Organizador"));
    await page.getByLabel("Nome do evento").fill(name);
    await page.getByLabel("Organizador").selectOption({ label: "Federação estadual" });
    await page.getByLabel("UF da federação").selectOption("SP");
    await page.getByLabel("Cidade").fill("Campinas");
    await page.getByLabel("UF", { exact: true }).selectOption("SP");
    await page.getByLabel("Início").fill(day);
    await page
      .getByLabel("Link do site oficial")
      .fill("https://campeonatos.beltflow.test/e2e-open");
    await page.getByLabel("Situação").selectOption({ label: "Inscrições abertas" });
    await page.getByRole("button", { name: "Cadastrar evento" }).click();
    await page.waitForURL((url) => url.pathname === PLATFORM_CHAMPIONSHIPS_URL);
    await expect(page.getByText(name)).toBeVisible();

    // A academia vê o evento novo do catálogo.
    await page.context().clearCookies();
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: CHAMPIONSHIPS_URL });
    await expect(eventCard(page, name)).toHaveCount(1);
    await expect(eventCard(page, name)).toContainText("Federação estadual (SP)");

    // Arquivar (plataforma): some da academia.
    await page.context().clearCookies();
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password, {
      next: PLATFORM_CHAMPIONSHIPS_URL,
    });
    await page.getByRole("link", { name: new RegExp(`${name}\\s*: editar`) }).click();
    await waitForHydration(page.getByRole("button", { name: "Arquivar evento" }));
    await page.getByRole("button", { name: "Arquivar evento" }).click();
    await page.getByRole("button", { name: "Arquivar", exact: true }).click();
    await page.waitForURL((url) => url.pathname === PLATFORM_CHAMPIONSHIPS_URL);
    await expect(page.getByRole("region", { name: /^Arquivados/ })).toContainText(name);

    await page.context().clearCookies();
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: CHAMPIONSHIPS_URL });
    await expect(eventCard(page, name)).toHaveCount(0);
  });

  test("C5: professor marca só os alunos das turmas dele; o financeiro não vê", async ({
    page,
  }) => {
    const nextId = championshipIdByName(SEED_EVENTS.next);
    const lia = studentName(SEED_STUDENTS.lia);

    await signIn(page, DEMO.instructor, DEMO_PASSWORD, { next: DEMO_BASE });
    const nav = await openAppMenu(page);
    await expect(nav.getByRole("link", { name: "Campeonatos" })).toBeVisible();
    await page.goto(CHAMPIONSHIPS_URL);
    await expect(page.getByRole("link", { name: /Novo evento da academia/ })).toHaveCount(0);
    expect((await page.goto(`${CHAMPIONSHIPS_URL}/new`))?.status()).toBe(404);

    await page.goto(championshipUrl(nextId));
    // A Lia é da turma dele (o professor a inscreveu no seed): ele mexe na inscrição.
    const liaRow = athleteRow(page, lia);
    await expect(liaRow).toHaveCount(1);
    await expect(liaRow).toContainText("Confirmado");
    await expect(liaRow.locator("summary").filter({ hasText: /Editar inscrição/ })).toHaveCount(1);
    // UX-M3: a linha que ele não pode mudar diz por quê; a que ele pode, não.
    await expect(liaRow.locator("[data-entry-readonly]")).toHaveCount(0);
    const rows = page.locator("li[data-entry-id]");
    const total = await rows.count();
    for (let i = 0; i < total; i++) {
      const row = rows.nth(i);
      const editable = await row
        .locator("summary")
        .filter({ hasText: /Editar inscrição/ })
        .count();
      await expect(row.locator("[data-entry-readonly]")).toHaveCount(editable ? 0 : 1);
      if (!editable) {
        await expect(row).toContainText("Aluno de outra turma: só a equipe dele muda.");
      }
    }
    // O seletor da inscrição só traz alunos das turmas dele (com a faixa e a matrícula ao lado).
    const options = await page
      .locator("#inscrever")
      .getByLabel("Aluno")
      .locator("option")
      .allInnerTexts();
    expect(options.some((o) => o.startsWith(`${lia}, `))).toBe(true);

    await page.context().clearCookies();
    await signIn(page, DEMO.financial, DEMO_PASSWORD, { next: DEMO_BASE });
    const navFinancial = await openAppMenu(page);
    await expect(navFinancial.getByRole("link", { name: "Campeonatos" })).toHaveCount(0);
    expect((await page.goto(CHAMPIONSHIPS_URL))?.status()).toBe(404);
    await expectNotFound(page);
    expect((await page.goto(championshipUrl(nextId)))?.status()).toBe(404);
    expect((await page.goto(MEDALS_URL))?.status()).toBe(404);
    await page.goto(`${DEMO_BASE}/students/${SEED_STUDENTS.lia}`);
    await expect(page.locator("#campeonatos")).toHaveCount(0);
  });

  test("C4: o portal mostra só os resultados e os confirmados do próprio aluno", async ({
    page,
  }) => {
    // A Bia (adulta): ouro e bronze no realizado; a inscrição só "inscrita" no Aberto não aparece.
    await loginAs(page, PORTAL.student);
    await page.goto(portalUrl());
    await page
      .getByRole("navigation", { name: "Portal" })
      .getByRole("link", { name: "Campeonatos" })
      .click();
    await page.waitForURL((url) => url.pathname === portalUrl(undefined, "campeonatos"));
    await expect(page.getByRole("heading", { name: "Campeonatos", level: 1 })).toBeVisible();
    // UX-B3: as duas inscrições do mesmo evento (peso e absoluto) num cartão só.
    const cards = page.getByRole("heading", { name: SEED_EVENTS.past, level: 2 });
    await expect(cards).toHaveCount(1);
    const card = page.locator('[data-slot="card"]').filter({ has: cards });
    await expect(card.getByText("Ouro", { exact: true })).toBeVisible();
    await expect(card.getByText("Bronze", { exact: true })).toBeVisible();
    await expect(card.locator("a[data-official-link]")).toHaveCount(1);
    await expect(page.getByText(SEED_EVENTS.next)).toHaveCount(0);
    // Nada de nota interna da equipe.
    await expect(page.getByText("Resultado fictício do seed.")).toHaveCount(0);
    await expectSafeOfficialLink(page, page.locator("main"));

    // O responsável conferido: o Davi (prata) e a Lia (confirmada no Aberto, sem resultado ainda).
    await loginAs(page, PORTAL.guardian);
    await page.goto(portalUrl(undefined, "campeonatos", SEED_STUDENTS.davi));
    await expect(page.getByRole("heading", { name: SEED_EVENTS.past, level: 2 })).toBeVisible();
    await expect(page.getByText("Prata", { exact: true })).toBeVisible();
    await expect(page.getByText("Ouro", { exact: true })).toHaveCount(0);
    await page.goto(portalUrl(undefined, "campeonatos", SEED_STUDENTS.lia));
    await expect(page.getByRole("heading", { name: SEED_EVENTS.next, level: 2 })).toBeVisible();
    await expect(page.getByText("Inscrição confirmada")).toBeVisible();
    // Um aluno que ele não acompanha (o Caio, adulto): 404.
    await page.goto(portalUrl(undefined, "campeonatos", SEED_STUDENTS.caio));
    await expectNotFound(page);
  });
});
