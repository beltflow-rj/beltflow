import type { Page } from "@playwright/test";

import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";

import { expect, test } from "./fixtures";
import {
  addDaysIso,
  card,
  expectNotFound,
  PASSWORD,
  signUpAndConfirm,
  SUPER_ADMIN,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  weekdayOfIso,
} from "./helpers";
import {
  createPilotAcademy,
  importRow,
  importUrl,
  previewSection,
  uploadSpreadsheet,
} from "./pilot-helpers";
import { loginAs, otherSession } from "./portal-helpers";
import { platformSiteUrl, siteSettingsUrl, siteUrl } from "./site-helpers";

// Cadastro feito pela BeltFlow (docs/ASSISTED_SETUP.md), na mesma ordem do roteiro e pelas telas: o
// mestre convida, a BeltFlow cadastra como administradora, o mestre fecha o que só ele pode e tira o
// acesso. Se um passo daqui mudar, o roteiro muda junto. Academia descartável, dados sintéticos.

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const br = (iso: string) => iso.split("-").reverse().join("/");

const HEADER =
  "Nome completo;Data de nascimento;Situação;Faixa;Grau;Turma;Plano;Vencimento;Na faixa desde;Nome do responsável;Parentesco;Telefone do responsável";

function sheetFor(id: string) {
  const month = competenceOf(todayInAcademy());
  const since = br(addMonths(month, -14));
  const name = (first: string) => `Aa Implantação ${first} ${id}`;
  const adult = (first: string, birth: string, belt: string, plan: string) =>
    [name(first), birth, "Ativo", belt, "0", "Adulto Noite", plan, "10", since, "", "", ""].join(
      ";",
    );
  const rows = [
    adult("Ana", "10/05/1990", "Azul", "Adulto mensal"),
    adult("Bruno", "11/06/1991", "Branca", "Adulto mensal"),
    [
      name("Clara"),
      `14/09/${Number(month.slice(0, 4)) - 9}`,
      "Ativo",
      "Cinza",
      "0",
      "Kids Tarde",
      "Kids mensal",
      "10",
      since,
      `Mãe Implantação ${id}`,
      "Mãe",
      "(21) 99999-0001",
    ].join(";"),
    // Paga menos do que o plano, e não paga nada: é quem o roteiro manda acertar antes das mensalidades.
    adult("Diego", "12/07/1992", "Roxa", "150,00"),
    adult("Elisa", "13/08/1993", "Azul", "BOLSA"),
  ];
  const csv = (lines: string[]) => "\uFEFF" + [HEADER, ...lines].join("\r\n") + "\r\n";
  return { name, firstThree: csv(rows.slice(0, 3)), full: csv(rows), total: rows.length };
}

async function createClass(page: Page, slug: string, name: string, time: string, teacher: string) {
  await page.goto(`/app/${slug}/classes/new`);
  const field = page.getByLabel("Nome da turma");
  await waitForHydration(field);
  await field.fill(name);
  await page.getByLabel("Professor padrão").selectOption({ label: teacher });
  const slot = page.getByRole("group", { name: "Horário 1", exact: true });
  await slot
    .getByLabel("Dia", { exact: true })
    .selectOption(String(weekdayOfIso(addDaysIso(todayInAcademy(), 1))));
  await slot.getByLabel("Início", { exact: true }).fill(time);
  await page.getByRole("button", { name: "Cadastrar turma" }).click();
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
}

async function createPlan(page: Page, slug: string, name: string, amount: string) {
  await page.goto(`/app/${slug}/finance/plans/new`);
  const value = page.getByLabel("Valor mensal (R$)");
  await waitForHydration(value);
  await page.getByLabel("Nome do plano").fill(name);
  await value.fill(amount);
  await page.getByRole("button", { name: "Criar plano" }).click();
  await expect(page).toHaveURL(/\/finance\/plans$/);
}

test("cadastro feito pela BeltFlow: do convite à remoção do acesso", async ({
  page: master,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const { slug, academyId } = academy;
  const base = `/app/${slug}`;
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const sheet = sheetFor(id);
  const helperEmail = `implantacao-${id}@beltflow.test`;
  const helperName = `Implantação BeltFlow ${id}`;
  // A ficha entra com a grafia que veio do mestre; ele corrige na conferência.
  const wrongName = `Mestre Jose ${id}`;
  const rightName = `Mestre José ${id}`;
  const next = addMonths(competenceOf(todayInAcademy()), 1);

  const context = await otherSession(browser, testInfo);
  const helper = await context.newPage();
  try {
    await test.step("2.1 o mestre convida a BeltFlow como Administrador", async () => {
      await loginAs(master, academy.ownerEmail, PASSWORD);
      await master.goto(`${base}/team`);
      const email = master.getByLabel("E-mail da pessoa");
      await waitForHydration(email);
      await email.fill(helperEmail);
      await master.locator("#convidar").getByRole("combobox").click();
      await master.getByRole("option", { name: "Administrador" }).click();
      await master.getByRole("button", { name: "Gerar convite" }).click();
      const link = master.getByLabel("Link de convite");
      await expect(link).toHaveValue(/\/invite\//);
      const invitePath = new URL(await link.inputValue()).pathname;
      await signUpAndConfirm(helper, helperName, helperEmail, invitePath);
      await helper.getByRole("button", { name: "Aceitar convite" }).click();
      await expect(helper).toHaveURL(new RegExp(`${base}$`));
    });

    await test.step("2.2 configurações", async () => {
      await helper.goto(`${base}/settings`);
      const city = helper.getByLabel("Cidade (opcional)");
      await waitForHydration(city);
      await helper.getByLabel("Telefone (opcional)").fill("(21) 3333-0000");
      await city.fill("Niterói");
      await helper.getByLabel("UF").selectOption("RJ");
      await helper.getByRole("button", { name: "Salvar configurações" }).click();
      await expect(helper.getByRole("status").filter({ hasText: /salv/i })).toBeVisible();
    });

    await test.step("2.3 a ficha do mestre, sem acesso ao painel", async () => {
      await helper.goto(`${base}/instructors`);
      const form = helper.locator("#cadastrar-professor");
      const belt = form.getByLabel("Faixa", { exact: true });
      await waitForHydration(belt);
      await form.getByLabel("Nome completo").fill(wrongName);
      await belt.selectOption("black");
      await form.getByLabel("Grau", { exact: true }).selectOption("3");
      await expect(form.getByLabel("Acesso ao painel")).toHaveValue("");
      await form.getByRole("button", { name: "Cadastrar professor" }).click();
      await expect(helper.getByLabel(`Editar ${wrongName}`)).toBeVisible();
    });

    await test.step("2.4 turmas e horários", async () => {
      await createClass(helper, slug, "Adulto Noite", "19:00", wrongName);
      await createClass(helper, slug, "Kids Tarde", "17:00", wrongName);
    });

    await test.step("2.5 três alunos primeiro, depois a planilha inteira", async () => {
      await helper.goto(importUrl(slug));
      await uploadSpreadsheet(helper, sheet.firstThree);
      const links = helper.locator("[data-import-links]");
      await expect(links.locator("[data-import-plans-owner]")).toBeVisible();
      await links.getByRole("button", { name: "Conferir a planilha" }).click();
      await previewSection(helper, 4).getByRole("button", { name: "Importar 3 alunos" }).click();
      await expect(helper.getByRole("region", { name: "Resultado da importação" })).toBeVisible({
        timeout: 30_000,
      });

      await helper.goto(importUrl(slug));
      await uploadSpreadsheet(helper, sheet.full);
      await links.getByRole("button", { name: "Conferir a planilha" }).click();
      const preview = previewSection(helper, 4);
      await preview.getByRole("button", { name: "Importar 2 alunos" }).click();
      const result = helper.getByRole("region", { name: "Resultado da importação" });
      await expect(result).toBeVisible({ timeout: 30_000 });
      await expect(result).toContainText("só o dono liga alunos a planos");
    });

    const { data: students } = await owner
      .from("students")
      .select("id, full_name")
      .eq("academy_id", academyId);
    expect(students).toHaveLength(sheet.total);
    const idOf = (first: string) => students!.find((s) => s.full_name === sheet.name(first))!.id;

    await test.step("2.6 foto de adulto e de menor com responsável", async () => {
      for (const first of ["Ana", "Clara"]) {
        await helper.goto(`${base}/students/${idOf(first)}`);
        const input = helper.getByLabel("Foto do aluno");
        await waitForHydration(input);
        await input.setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: TINY_PNG });
        await helper.getByRole("button", { name: "Enviar foto" }).click();
        await expect(helper.getByText("Foto atualizada.")).toBeVisible();
      }
    });

    await test.step("2.7 página: conteúdo pela Plataforma, turmas pelo administrador", async () => {
      const platformContext = await otherSession(browser, testInfo);
      try {
        const platform = await platformContext.newPage();
        await loginAs(platform, SUPER_ADMIN.email, SUPER_ADMIN.password);
        await platform.goto(platformSiteUrl(slug));
        const headline = platform.getByLabel("Chamada");
        await waitForHydration(headline);
        await headline.fill("Jiu-Jitsu para toda a família");
        await platform.getByLabel("Sobre a academia").fill("Texto fictício do ensaio.");
        await platform.getByLabel("WhatsApp da academia").fill("5521999990000");
        await platform
          .getByLabel("Logo", { exact: true })
          .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
        await platform.getByRole("button", { name: "Salvar o conteúdo do site" }).click();
        await expect(platform.getByRole("img", { name: "Logo atual" })).toBeVisible();
      } finally {
        await platformContext.close();
      }

      await helper.goto(siteSettingsUrl(slug));
      const toggle = helper.getByRole("switch", { name: /Adulto Noite/ });
      await waitForHydration(toggle);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await expect(helper.getByText("Só o dono publica e tira o site do ar.")).toBeVisible();
    });

    await test.step("a BeltFlow não alcança o que é só do mestre", async () => {
      await helper.goto(`${base}/finance/plans/new`);
      await expectNotFound(helper);
      await helper.goto(`${base}/graduation/rules`);
      await expect(helper.getByText("Só o dono muda os critérios.")).toBeVisible();
      await helper.goto(`${base}/graduation/confirm`);
      await expect(helper.getByRole("button", { name: "Confirmar marcados" })).toHaveCount(0);
    });

    await test.step("3.1 o mestre confere a própria ficha e liga ao acesso", async () => {
      await master.goto(`${base}/instructors`);
      const summary = master.getByLabel(`Editar ${wrongName}`);
      await summary.click();
      const row = master.getByRole("listitem").filter({ has: summary });
      const access = row.getByLabel("Acesso ao painel");
      await waitForHydration(access);
      await row.getByLabel("Nome completo").fill(rightName);
      const own = await access.locator("option", { hasText: "(você)" }).getAttribute("value");
      await access.selectOption(own!);
      await row.getByRole("button", { name: "Salvar professor" }).click();
      await expect(master.getByText(/^Acesso ao painel: .*\(você\)$/)).toBeVisible();
    });

    await test.step("3.2 critérios", async () => {
      await master.goto(`${base}/graduation/rules`);
      for (const track of ["Adulto", "Infantil"]) {
        await master.getByRole("tab", { name: track }).click();
        const save = master
          .getByRole("tabpanel", { name: track })
          .getByRole("button", { name: "Salvar critérios" });
        await waitForHydration(save);
        await save.click();
        await expect
          .poll(async () => {
            const { data } = await owner
              .from("belt_systems")
              .select("reviewed_at")
              .eq("academy_id", academyId)
              .not("reviewed_at", "is", null);
            return data?.length;
          })
          .toBe(track === "Adulto" ? 1 : 2);
      }
    });

    await test.step("3.3 planos", async () => {
      await createPlan(master, slug, "Adulto mensal", "180,00");
      await createPlan(master, slug, "Kids mensal", "140,00");
    });

    await test.step("3.4 a mesma planilha, agora pelo mestre, só completa os planos", async () => {
      await master.goto(importUrl(slug));
      await uploadSpreadsheet(master, sheet.full);
      const links = master.locator("[data-import-links]");
      for (const name of [/^150,00 \(/, /^BOLSA \(/])
        await links
          .getByLabel(name)
          .selectOption({ label: await planOption(links.getByLabel(name), "Adulto mensal") });
      await expect(links.locator("[data-import-price-notice]")).toHaveText([
        /^Na planilha está R\$ 150,00 e o plano custa R\$ 180,00\./,
        "A planilha diz “BOLSA”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha: anule a ligação e ligue de novo com ele.",
      ]);
      await links.getByRole("button", { name: "Conferir a planilha" }).click();
      const preview = previewSection(master, 4);
      await expect(importRow(preview, 5)).toContainText("Adulto mensal");
      await preview.getByRole("button", { name: `Completar ${sheet.total} alunos` }).click();
      const result = master.getByRole("region", { name: "Resultado da importação" });
      await expect(result).toBeVisible({ timeout: 30_000 });
      // A tela diz quem paga diferente do plano e quem não paga.
      const step = (key: string) => result.locator(`[data-import-next-step="${key}"]`);
      await expect(step("discounts")).toContainText(
        `1 aluno tem na planilha um valor diferente do preço do plano: ${sheet.name("Diego")}.`,
      );
      await expect(step("scholarships")).toContainText(
        `A planilha diz “BOLSA”, e o plano ligou sem desconto: ${sheet.name("Elisa")}. Antes de gerar, dê o desconto Bolsa na ficha dele`,
      );
      await result.getByRole("button", { name: "Com aviso 2" }).click();
      await expect(result.locator("[data-import-row]")).toHaveCount(2);
      const { count } = await owner
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("academy_id", academyId);
      expect(count).toBe(sheet.total);
    });

    await test.step("3.5 desconto e bolsa: anular e ligar de novo na mesma data", async () => {
      const label = "Anular ligação: Adulto mensal";
      for (const [first, discount, price] of [
        ["Diego", "fixed", "R$ 150,00"],
        ["Elisa", "scholarship", "R$ 0,00"],
      ] as const) {
        await master.goto(`${base}/students/${idOf(first)}`);
        const section = card(master, "Mensalidades");
        const undo = section.getByRole("button", { name: label });
        await waitForHydration(undo);
        await undo.click();
        const undoForm = section.getByRole("form", { name: label });
        await undoForm.getByLabel("Motivo da anulação").fill("Faltou o desconto");
        await undoForm.getByRole("button", { name: "Confirmar anulação" }).click();
        await expect(section.getByRole("status")).toHaveText("Ligação anulada.");
        await section.getByRole("button", { name: "Ligar a um plano" }).click();
        // Só falta o desconto: o plano, a data e o vencimento vieram da ligação anulada.
        const link = section.getByRole("form", { name: "Ligar a um plano" });
        await expect(
          link.getByLabel("Plano", { exact: true }).locator("option:checked"),
        ).toHaveText("Adulto mensal (R$ 180,00)");
        await expect(link.getByLabel("Começa em")).toHaveValue(next);
        await expect(link.getByLabel("Dia de vencimento (opcional)")).toHaveValue("10");
        await link.getByLabel("Desconto", { exact: true }).selectOption(discount);
        if (discount === "fixed") await link.getByLabel("Desconto em reais").fill("30,00");
        await expect(link).toContainText(`Valor previsto da mensalidade: ${price}`);
        await link.getByRole("button", { name: "Ligar ao plano" }).click();
        await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
      }
    });

    await test.step("3.6 só o mestre confirma as faixas", async () => {
      await master.goto(`${base}/graduation/confirm`);
      for (const first of ["Ana", "Bruno", "Clara", "Diego", "Elisa"]) {
        const box = master.locator(`li[data-student-id="${idOf(first)}"]`).getByRole("checkbox");
        await waitForHydration(box);
        await box.click();
      }
      await master.getByRole("button", { name: "Confirmar marcados" }).click();
      await master.getByRole("button", { name: `Confirmar ${sheet.total} faixas` }).click();
      await expect(
        master.getByRole("status").filter({ hasText: `${sheet.total} faixas confirmadas.` }),
      ).toBeVisible({ timeout: 20_000 });
    });

    await test.step("3.8 o mestre publica a página", async () => {
      await master.goto(siteSettingsUrl(slug));
      const publish = master.getByRole("button", { name: "Publicar o site" });
      await waitForHydration(publish);
      await publish.click();
      await expect(master.getByRole("button", { name: "Tirar o site do ar" })).toBeVisible();
      await master.goto(siteUrl(slug));
      await expect(master.getByText("Jiu-Jitsu para toda a família").first()).toBeVisible();
      await expect(master.getByText("Adulto Noite").first()).toBeVisible();
      // A turma que ninguém ligou fica fora.
      await expect(master.getByText("Kids Tarde")).toHaveCount(0);
    });

    await test.step("mensalidades do mês que vem, com o desconto certo", async () => {
      await master.goto(`${base}/finance?month=${next.slice(0, 7)}`);
      const label = `Gerar mensalidades de ${formatCompetence(next)}`;
      const region = master.getByRole("region", { name: label });
      const trigger = region.getByRole("button", { name: label });
      await waitForHydration(trigger);
      await trigger.click();
      await region.getByRole("button", { name: "Confirmar geração" }).click();
      // A bolsa não gera mensalidade.
      await expect(region.getByRole("status")).toContainText(
        `${sheet.total - 1} mensalidades geradas`,
      );
      const { data: invoices } = await owner
        .from("invoices")
        .select("student_id, amount_cents")
        .eq("academy_id", academyId);
      const cents = (first: string) =>
        invoices!.find((i) => i.student_id === idOf(first))?.amount_cents;
      expect(["Ana", "Bruno", "Clara", "Diego", "Elisa"].map(cents)).toEqual([
        18000,
        18000,
        14000,
        15000,
        undefined,
      ]);
    });

    await test.step("4 o mestre remove o acesso, e a BeltFlow não abre mais nada", async () => {
      await master.goto(`${base}/team`);
      const remove = master.getByRole("button", { name: `Remover ${helperName}` });
      await waitForHydration(remove);
      await remove.click();
      await master.getByRole("button", { name: "Confirmar remoção" }).click();
      // "Remover" some já no passo de confirmar: só a resposta diz que o acesso acabou.
      await expect(master.getByText("O acesso foi encerrado imediatamente.")).toBeVisible();
      await expect(remove).toHaveCount(0);
      for (const path of ["", "/students", `/students/${idOf("Ana")}`]) {
        await helper.goto(`${base}${path}`);
        await expectNotFound(helper);
      }
      const removed = await supabaseAs(helperEmail, PASSWORD);
      const { data } = await removed.from("students").select("id").eq("academy_id", academyId);
      expect(data).toEqual([]);
    });
  } finally {
    await context.close();
  }
});

/** O texto da opção do plano na etapa de ligar (traz o preço junto). */
async function planOption(select: ReturnType<Page["getByLabel"]>, plan: string) {
  return (await select.locator("option", { hasText: plan }).textContent())!;
}
