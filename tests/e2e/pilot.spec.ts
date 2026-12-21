import { expect, test } from "./fixtures";
import { readOnlyNotice } from "./billing-helpers";
import {
  card,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  PASSWORD,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  createPilotAcademy,
  DEMO_STUDENT_NAME,
  downloadedText,
  EXPORT_FILE_NAMES,
  exportUrl,
  importRow,
  importUrl,
  openSupportSheet,
  pilotCsv,
  PLATFORM_MESSAGES_URL,
  previewSection,
  reactivateIfSuspended,
  readStoredZip,
  sendSupportMessage,
  suspendAcademy,
  uploadSpreadsheet,
} from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 10a — pronto para o piloto, no computador: importar alunos por planilha (prévia, menor sem
// responsável, duplicado, erro, confirmar e reimportar), quem não tem acesso, exportar os dados (o
// .zip aberto no teste), os primeiros passos, o "Fale com a BeltFlow" chegando à plataforma e a
// academia suspensa (exporta e manda mensagem, mas não importa). A CSP é conferida em todos os
// testes pelo fixture (tests/e2e/fixtures.ts). Dados sintéticos; academia descartável por teste.

test.describe("Sprint 10a — importar alunos", () => {
  test.setTimeout(180_000);

  test("dono importa a planilha: prévia, confirmação, alunos na lista e reimportação toda pulada", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const { csv, names } = pilotCsv(id);
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Entrada: o botão secundário na lista de alunos.
    await page.goto(`/app/${academy.slug}/students`);
    await page.getByRole("link", { name: "Importar planilha" }).click();
    await expect(page).toHaveURL(new RegExp(`${importUrl(academy.slug)}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Importar planilha" })).toBeVisible();

    // O modelo para baixar: CSV com ";" e os rótulos em português.
    const templateDownload = page.waitForEvent("download");
    await page.getByRole("link", { name: "Baixar o modelo" }).click();
    const template = await templateDownload;
    expect(template.suggestedFilename()).toBe("modelo-importacao-alunos.csv");
    const templateText = (await downloadedText(template)).toString("utf8");
    expect(templateText.replace(/^\uFEFF/, "")).toMatch(/^Nome completo;Data de nascimento;/);

    // Sem a ciência dos dados, nada acontece.
    await page
      .getByLabel("Arquivo da planilha (.csv)")
      .setInputFiles({ name: "alunos.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const submit = page.getByRole("button", { name: "Conferir a planilha" });
    await waitForHydration(submit);
    await submit.click();
    await expect(page.getByRole("alert").filter({ hasText: "avisou os alunos" })).toBeVisible();
    // O arquivo escolhido continua lá depois do aviso (UX-A1).
    await expect(page.locator("[data-import-file-name]")).toContainText("alunos.csv");

    // O modelo enviado sem mudar: a linha de exemplo é ignorada e nada entra (UX-A2).
    await uploadSpreadsheet(page, templateText, "modelo.csv");
    const onlyExample = previewSection(page);
    await expect(onlyExample.locator("[data-import-example-skipped]")).toContainText(
      "A linha de exemplo do modelo (linha 2) foi ignorada.",
    );
    await expect(onlyExample.locator("[data-import-nothing]")).toBeVisible();
    // A etapa 1 virou um resumo de uma linha; "Trocar a planilha" volta a ela.
    await expect(page.locator("[data-import-file-summary]")).toContainText("modelo.csv");
    await page.getByRole("button", { name: "Trocar a planilha" }).click();

    // A prévia: contagem, motivo de cada linha e nada gravado.
    await uploadSpreadsheet(page, csv);
    const preview = previewSection(page);
    await expect(preview).toBeVisible();
    await expect(preview.locator("[data-import-summary]")).toContainText(
      "3 serão criados, 1 menor entra como inativo, 1 repetido na planilha e 1 com erro.",
    );
    await expect(preview.locator("[data-import-summary]")).toContainText("Nada foi gravado ainda");
    // "Linha N" é a linha do Excel: o cabeçalho é a 1, o primeiro aluno, a 2 (UX-M2).
    await expect(importRow(preview, 2)).toContainText("Será criado");
    // A prévia mostra faixa, grau e situação (UX-A3) e o responsável do menor.
    await expect(importRow(preview, 2)).toContainText("Azul, 2º grau");
    await expect(importRow(preview, 3)).toContainText(`Responsável: ${names.guardian} (mãe)`);
    await expect(importRow(preview, 4)).toContainText("Menor sem responsável legal: entra inativo");
    await expect(importRow(preview, 5)).toContainText("Data de nascimento inválida");
    // Repetido no próprio arquivo não é "já cadastrado" (UX-M1).
    await expect(importRow(preview, 6)).toContainText(
      "Repetido na planilha, igual à linha 2 (pulado)",
    );
    // O filtro mostra só as linhas com erro.
    await preview.getByRole("button", { name: /^Com erro/ }).click();
    await expect(preview.locator("[data-import-row]")).toHaveCount(1);
    await preview.getByRole("button", { name: /^Todas/ }).click();
    await expect(preview.locator("[data-import-row]")).toHaveCount(6);

    // Nada foi gravado: o aluno ainda não está na lista.
    const studentsPage = await page.context().newPage();
    await studentsPage.goto(`/app/${academy.slug}/students?q=${encodeURIComponent(names.adult)}`);
    // O título repete a busca ("0 alunos para ..."): conta o link do aluno, não o texto solto.
    await expect(studentsPage.getByText(`0 alunos para "${names.adult}"`)).toBeVisible();
    await expect(studentsPage.getByRole("link", { name: new RegExp(names.adult) })).toHaveCount(0);
    await studentsPage.close();

    // Uma ação laranja só: "Importar 4 alunos".
    const confirm = preview.getByRole("button", { name: "Importar 4 alunos" });
    await expect(confirm).toBeVisible();
    await confirm.click();
    const result = page.locator("[data-import-result]");
    await expect(result.getByRole("heading", { name: "4 alunos importados" })).toBeVisible();
    await expect(result).toContainText("1 repetido na planilha");

    // "Baixar o resultado": CSV com o que aconteceu em cada linha.
    const resultDownload = page.waitForEvent("download");
    await result.getByRole("button", { name: "Baixar o resultado" }).click();
    const resultFile = await resultDownload;
    expect(resultFile.suggestedFilename()).toBe("resultado-importacao-alunos.csv");
    const resultText = (await downloadedText(resultFile)).toString("utf8");
    expect(resultText).toContain("Criado inativo (menor sem responsável legal)");
    expect(resultText).toContain("Não importado (erro)");

    // Os alunos estão na lista; o menor sem responsável entrou inativo.
    await result.getByRole("link", { name: "Ver os alunos" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${academy.slug}/students$`));
    await expect(page.getByRole("link", { name: new RegExp(names.adult) })).toBeVisible();
    await expect(
      page.getByRole("link", { name: new RegExp(names.minorWithGuardian) }),
    ).toBeVisible();
    await page.goto(`/app/${academy.slug}/students?q=${encodeURIComponent(names.minorAlone)}`);
    await expect(page.getByRole("link", { name: new RegExp(names.minorAlone) })).toContainText(
      "Inativo",
    );

    // Reimportar o mesmo arquivo: tudo pulado, nada para importar.
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, csv);
    const again = previewSection(page);
    await expect(again.locator("[data-import-summary]")).toContainText(
      "5 já cadastrados e 1 com erro.",
    );
    await expect(again.locator("[data-import-nothing]")).toBeVisible();
    await expect(again.getByRole("button", { name: /^Importar \d/ })).toHaveCount(0);
  });

  test("colunas com outros nomes: a tela pede a ligação e a prévia sai com a coluna escolhida", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    await loginAs(page, academy.adminEmail, PASSWORD);
    const csv = `\uFEFFAluno;Nascido em\r\nAluno Ligado ${id};12/12/1992\r\n`;

    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, csv, "outra-planilha.csv");
    const mapping = card(page, "2. Ligar as colunas");
    await expect(mapping).toContainText("Data de nascimento");
    // O nome foi reconhecido ("Aluno" é apelido); a data, não.
    await expect(mapping.getByLabel("Nome completo (obrigatório)")).toHaveValue("0");
    await mapping.getByLabel("Data de nascimento (obrigatório)").selectOption("1");
    await mapping.getByRole("button", { name: "Conferir a planilha" }).click();

    const preview = previewSection(page);
    await expect(preview.locator("[data-import-summary]")).toContainText("1 será criado.");
    await expect(preview.getByRole("button", { name: "Importar 1 aluno" })).toBeVisible();
  });

  test("professor e financeiro não importam nem exportam; o admin importa, mas não exporta", async ({
    page,
  }) => {
    for (const email of [DEMO.instructor, DEMO.financial]) {
      await loginAs(page, email, DEMO_PASSWORD);
      await page.goto(`${DEMO_BASE}/students`);
      await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Importar planilha" })).toHaveCount(0);
      await page.goto(`${DEMO_BASE}/students/import`);
      await expectNotFound(page);
      await page.goto(`${DEMO_BASE}/settings/export`);
      await expectNotFound(page);
    }

    await loginAs(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students`);
    await expect(page.getByRole("link", { name: "Importar planilha" })).toBeVisible();
    await page.goto(`${DEMO_BASE}/settings`);
    await expect(page.getByRole("link", { name: /Exportar dados/ })).toHaveCount(0);
    await page.goto(`${DEMO_BASE}/settings/export`);
    await expectNotFound(page);
    // A rota do download também recusa (volta à página com o erro, sem arquivo).
    const response = await page.request.post(`${DEMO_BASE}/settings/export/download`, {
      headers: { Origin: new URL(page.url()).origin },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toContain("erro=forbidden");
  });
});

test.describe("Sprint 10a — exportar os dados", () => {
  test.setTimeout(180_000);

  test("o dono baixa o .zip: os arquivos certos, só a própria academia e fórmula como texto", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const { csv, names } = pilotCsv(id);
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Alunos para exportar, pela própria importação.
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, csv);
    await previewSection(page).getByRole("button", { name: "Importar 4 alunos" }).click();
    await expect(page.locator("[data-import-result]")).toBeVisible();

    // A entrada nas Configurações (só o dono).
    await page.goto(`/app/${academy.slug}/settings`);
    await page.getByRole("link", { name: /Exportar dados/ }).click();
    await expect(page).toHaveURL(new RegExp(`${exportUrl(academy.slug)}$`));
    await expect(page.locator("[data-last-export]")).toContainText(
      "Os dados ainda não foram exportados.",
    );
    await expect(page.locator("[data-export-included]")).toContainText("alunos.csv");

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar os dados" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      new RegExp(`^beltflow-${academy.slug}-\\d{4}-\\d{2}-\\d{2}\\.zip$`),
    );
    const zip = readStoredZip(await downloadedText(file));
    expect([...zip.keys()].sort()).toEqual([...EXPORT_FILE_NAMES].sort());

    const students = zip.get("alunos.csv")!;
    expect(students).toContain(names.adult);
    expect(students).toContain(names.minorAlone);
    expect(students).not.toContain(names.badDate);
    // Nenhum aluno de outra academia.
    expect(students).not.toContain(DEMO_STUDENT_NAME);
    for (const content of zip.values()) expect(content).not.toContain(DEMO_STUDENT_NAME);
    // Injeção de fórmula: a célula sai com o apóstrofo na frente (texto, não fórmula).
    expect(students).toContain("'=HYPERLINK(");
    expect(students).not.toMatch(/(^|;|")=HYPERLINK\(/m);
    expect(zip.get("responsaveis.csv")).toContain(names.guardian);
    expect(zip.get("LEIAME.txt")).toContain(academy.name);

    // A última exportação aparece com a data e quem fez.
    await page.reload();
    await expect(page.locator("[data-last-export]")).toContainText("Última exportação em");
    await expect(page.locator("[data-last-export]")).toContainText(`Mestre Assinatura ${id}`);
  });
});

test.describe("Sprint 10a — primeiros passos", () => {
  test.setTimeout(180_000);

  test("academia nova: os passos são marcados pelo dado real e o cartão pode ser escondido", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);

    const steps = page.getByRole("region", { name: "Primeiros passos" });
    await expect(steps).toBeVisible();
    // Com o admin aceito, "Convidar a equipe" já está feito; o resto, não.
    await expect(steps.locator("[data-onboarding-count]")).toHaveText("1 de 6");
    await expect(steps.locator('[data-onboarding-step="team_member"]')).toHaveAttribute(
      "data-done",
      "true",
    );
    await expect(steps.locator('[data-onboarding-step="class_schedule"]')).toHaveAttribute(
      "data-done",
      "false",
    );

    // Criar uma turma com horário marca o passo sozinho.
    await steps.getByRole("link", { name: /Criar uma turma com horário/ }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${academy.slug}/classes/new$`));
    const name = page.getByLabel("Nome da turma");
    await waitForHydration(name);
    await name.fill(`Turma Primeiros Passos ${id}`);
    const first = page.getByRole("group", { name: "Horário 1", exact: true });
    await first.getByLabel("Dia", { exact: true }).selectOption("2");
    await first.getByLabel("Início", { exact: true }).fill("19:00");
    await expect(page.getByText("Resumo:")).toBeVisible();
    await page.getByRole("button", { name: "Cadastrar turma" }).click();
    await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);

    await page.goto(`/app/${academy.slug}`);
    await expect(steps.locator("[data-onboarding-count]")).toHaveText("2 de 6");
    await expect(steps.locator('[data-onboarding-step="class_schedule"]')).toHaveAttribute(
      "data-done",
      "true",
    );

    // "Não mostrar mais": some, e continua escondido depois de recarregar.
    const hide = steps.getByRole("button", { name: "Não mostrar mais" });
    await waitForHydration(hide);
    await hide.click();
    await expect(steps).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Visão geral" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Primeiros passos" })).toHaveCount(0);
  });

  test("a Academia Começo do seed mostra os 6 passos por fazer; a Demo, com tudo feito, não mostra", async ({
    page,
  }) => {
    await loginAs(page, "nova.dono@beltflow.test", DEMO_PASSWORD);
    await page.goto("/app/academia-comeco");
    const steps = page.getByRole("region", { name: "Primeiros passos" });
    await expect(steps).toBeVisible();
    await expect(steps.locator("[data-onboarding-step]")).toHaveCount(6);
    await expect(steps.locator('[data-done="true"]')).toHaveCount(0);
    await expect(steps.locator("[data-onboarding-count]")).toHaveText("0 de 6");

    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { level: 1, name: "Visão geral" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Primeiros passos" })).toHaveCount(0);

    // O professor não vê os primeiros passos.
    await loginAs(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { level: 1, name: "Visão geral" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Primeiros passos" })).toHaveCount(0);
  });
});

test.describe("Sprint 10a — Fale com a BeltFlow", () => {
  test.setTimeout(120_000);

  test("o professor manda uma mensagem; a plataforma vê, com a página de origem, e resolve", async ({
    page,
  }) => {
    const body = `Sugestão de teste E2E ${uniqueSuffix()}: mostrar a turma do dia no topo.`;
    await loginAs(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students`);
    const sheet = await openSupportSheet(page);
    await expect(sheet).toContainText("Não escreva dados de alunos aqui.");
    await sendSupportMessage(sheet, "Problema", body);
    const mine = sheet.locator("[data-support-message]").filter({ hasText: body });
    await expect(mine).toBeVisible();
    await expect(mine).toContainText("Problema");
    // Para quem mandou, "Enviada" (UX-M7); a plataforma vê "Nova".
    await expect(mine).toContainText("Enviada");

    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    const nav = page.getByRole("navigation", { name: "Menu principal" });
    await nav.getByRole("link", { name: /^Mensagens/ }).click();
    await expect(page).toHaveURL(new RegExp(`${PLATFORM_MESSAGES_URL}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Mensagens" })).toBeVisible();

    const item = () => page.locator("[data-support-message]").filter({ hasText: body });
    await expect(item()).toContainText("Academia Demo");
    await expect(item()).toContainText(`${DEMO_BASE}/students`);
    await expect(item()).toContainText("Nova");

    // Filtro por tipo e academia (formulário GET).
    await page.getByLabel("Tipo").selectOption("problem");
    await page.getByLabel("Academia").selectOption("academia-demo");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/tipo=problem/);
    await expect(item()).toBeVisible();

    const seen = item().getByRole("button", { name: /^Marcar como vista/ });
    await waitForHydration(seen);
    await seen.click();
    await expect(item()).toHaveAttribute("data-status", "seen");
    const resolve = item().getByRole("button", { name: /^Marcar como resolvida/ });
    await waitForHydration(resolve);
    await resolve.click();
    await expect(item()).toHaveAttribute("data-status", "resolved");

    // A pessoa da academia vê a situação nova.
    await loginAs(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    const again = await openSupportSheet(page);
    await expect(again.locator("[data-support-message]").filter({ hasText: body })).toContainText(
      "Resolvida",
    );
  });
});

test.describe("Sprint 10a — academia suspensa", () => {
  test.setTimeout(180_000);

  test("exporta e manda mensagem, mas não importa", async ({ page }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    try {
      await suspendAcademy(academy.academyId);
      await loginAs(page, academy.ownerEmail, PASSWORD);

      // Importar não aparece; a página direta mostra só o aviso.
      await page.goto(`/app/${academy.slug}/students`);
      await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Importar planilha" })).toHaveCount(0);
      await page.goto(importUrl(academy.slug));
      await expect(readOnlyNotice(page)).toBeVisible();
      await expect(page.getByRole("button", { name: "Conferir a planilha" })).toHaveCount(0);

      // Exportar funciona: o dado é da academia.
      await page.goto(exportUrl(academy.slug));
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Baixar os dados" }).click();
      const zip = readStoredZip(await downloadedText(await download));
      expect(zip.has("alunos.csv")).toBe(true);

      // Mandar mensagem também.
      const sheet = await openSupportSheet(page);
      await sendSupportMessage(sheet, "Dúvida", `Academia suspensa, teste E2E ${id}.`);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});
