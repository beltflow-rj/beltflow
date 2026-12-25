import { randomUUID } from "node:crypto";
import { utimesSync, writeFileSync } from "node:fs";

import { expect, type Locator, type Page, test } from "./fixtures";
import { readOnlyNotice } from "./billing-helpers";
import {
  card,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectNotFound,
  expectWithinScreenWidth,
  formAlert,
  PASSWORD,
  SUPER_ADMIN,
  supabaseAs,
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
import { psql } from "./site-helpers";

// Sprint 10a — pronto para o piloto, no computador: importar alunos por planilha (prévia, menor sem
// responsável, duplicado, erro, confirmar e reimportar), quem não tem acesso, exportar os dados (o
// .zip aberto no teste), os primeiros passos, o "Fale com a BeltFlow" chegando à plataforma e a
// academia suspensa (exporta e manda mensagem, mas não importa). A CSP é conferida em todos os
// testes pelo fixture (tests/e2e/fixtures.ts). Dados sintéticos; academia descartável por teste.
// Sprint 16: o e-mail repetido na planilha, com a ficha gravada igual ao que a prévia mostrou.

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

/** Uma planilha com crianças, responsáveis e adultos. A linha 1 é o cabeçalho. */
const familySheet = (rows: string[][]) =>
  [
    "Nome completo;Data de nascimento;E-mail;Nome do responsável;Parentesco;Telefone do responsável;E-mail do responsável",
    ...rows.map((row) => row.join(";")),
  ].join("\r\n") + "\r\n";
const KID_BIRTH = `15/03/${new Date().getFullYear() - 9}`;

/** "Carla Prado (pai), (20) 99999-0001, familia@exemplo.test": o responsável na linha da prévia. */
async function shownGuardian(row: Locator): Promise<string> {
  const lines = (await row.locator("[data-import-row-details]").innerText()).split("\n");
  return lines.find((line) => line.startsWith("Responsável: "))!.replace("Responsável: ", "");
}

/** O único responsável da ficha do aluno, escrito do jeito da prévia. */
async function savedGuardian(page: Page, studentUrl: string): Promise<string> {
  await page.goto(studentUrl);
  const item = card(page, "Responsáveis").getByRole("listitem");
  await expect(item).toHaveCount(1);
  const relationship = item.getByText(/^(Mãe|Pai|Avó ou avô)$/);
  return [
    `${await item.locator("p").first().innerText()} (${(await relationship.innerText()).toLowerCase()})`,
    ...(await item.locator('a[href^="tel:"], a[href^="mailto:"]').allInnerTexts()),
  ].join(", ");
}

/** Quantos pixels o texto dos detalhes passa da borda direita da linha. */
const textPastEdge = (row: Locator) =>
  row.evaluate((item) => {
    const range = document.createRange();
    range.selectNodeContents(item.querySelector("[data-import-row-details]")!);
    const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
    return Math.max(0, Math.round(right - item.getBoundingClientRect().right));
  });

test.describe("Sprint 16 — e-mail repetido na planilha", () => {
  test.setTimeout(180_000);

  test("a prévia mostra quem fica na ficha de cada criança, e a ficha gravada é igual", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const [family, record, adults] = ["familia", "ficha", "adultos"].map(
      (name) => `${name}-${id}@exemplo.test`,
    ) as [string, string, string];
    // Duas fichas antigas com o mesmo e-mail e a mesma data: o banco fica com a de menor id.
    const [lower, higher] = [randomUUID(), randomUUID()].sort();
    psql(`insert into public.guardians (id, academy_id, full_name, email, phone, created_at) values
      ('${higher}', '${academy.academyId}', 'Ficha Maior', '${record}', '5520911110001', '2026-01-01'),
      ('${lower}', '${academy.academyId}', 'Ficha Menor', '${record}', '5520911110002', '2026-01-01')`);
    const name = (first: string) => `${first} ${id}`;
    // Um espaço de largura zero colado na data da Lia: ninguém vê, e o banco aceita.
    const hidden = `${new Date().getFullYear() - 9}-03-15\u200b`;
    const csv = familySheet([
      [name("Lia"), hidden, "", "Carla Prado", "Mãe", "(20) 99999-0001", family],
      [name("Davi"), KID_BIRTH, "", "Jorge Rocha", "Pai", "(20) 98888-0002", family.toUpperCase()],
      [name("Theo"), KID_BIRTH, "", "CARLA  PRADO", "Mãe", "(20) 97777-0003", family],
      [name("Neto"), KID_BIRTH, "", "Outra Pessoa", "Avó", "(20) 96666-0004", record],
      [name("Ramal"), KID_BIRTH, "", "Rosa Lima", "Mãe", "(20) 3333-4444 ramal 2", ""],
      [name("Rui"), "10/05/1990", adults, "Rosa Lima", "Mãe", "(20) 95555-0005", ""],
      [name("Bia"), "11/06/1991", adults, "", "", "", ""],
      [name("Nina"), KID_BIRTH, "", "Rita Nunes", "Mãe", "(20) 3333-4444 (2)", ""],
      [name("Igor"), KID_BIRTH, "", "Ivo Nunes", "Pai", "(0xx20) 99999-0006", ""],
      [name("Noa"), KID_BIRTH, "", "Ada Nunes", "Mãe", "WhatsApp: +351 912 345 678", ""],
    ]);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, csv);
    const preview = previewSection(page);

    // O aviso é o primeiro da etapa, e ninguém fica impedido de importar.
    const notice = preview.getByRole("note").first();
    await expect(notice).toHaveAttribute("data-import-repeated-emails");
    await expect(notice.getByRole("listitem")).toHaveText([
      `${family}: fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3).`,
      `${record}: fica Ficha Menor (já tem ficha na academia), e não entra Outra Pessoa (linha 5).`,
    ]);
    await expect(notice).toContainText("Se for a mesma pessoa, pode importar.");
    await expect(notice).toContainText(
      `${adults} aparece em 2 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem. Está nas linhas 7 e 8.`,
    );
    const note = (line: number) => importRow(preview, line).locator("[data-import-row-note]");
    await expect(note(2)).toHaveCount(0);
    await expect(note(3)).toHaveText(
      "Jorge Rocha, (20) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 2.",
    );
    await expect(note(4)).toHaveText("O telefone (20) 97777-0003 não entra: vale o da linha 2.");
    await expect(note(5)).toHaveText(
      "Outra Pessoa, (20) 96666-0004, não entra: este e-mail é de Ficha Menor, que já tem ficha na academia.",
    );
    await expect(importRow(preview, 6)).toContainText(
      "Telefone do responsável com ramal ou texto junto: deixe só o número, com DDD.",
    );
    await expect(note(7)).toHaveText([
      "Tem 18 anos ou mais: o responsável da planilha não entra.",
      "Este e-mail também está na linha 8.",
    ]);
    await expect(note(9)).toHaveText(
      "O telefone do responsável, (20) 33334-4442, parece ter dígito a mais ou trocado. Confira.",
    );
    for (const line of [10, 11]) await expect(note(line)).toHaveCount(0);
    const shown = {
      Lia: await shownGuardian(importRow(preview, 2)),
      Davi: await shownGuardian(importRow(preview, 3)),
      Theo: await shownGuardian(importRow(preview, 4)),
      Neto: await shownGuardian(importRow(preview, 5)),
      Nina: await shownGuardian(importRow(preview, 9)),
      Igor: await shownGuardian(importRow(preview, 10)),
    };
    expect(shown.Davi).toBe(`Carla Prado (pai), (20) 99999-0001, ${family}`);
    expect(shown.Neto).toBe(`Ficha Menor (avó ou avô), +55 (20) 91111-0002, ${record}`);
    expect(shown.Igor).toBe("Ivo Nunes (pai), (20) 99999-0006");

    // O arquivo diz o motivo com a linha, e nada do responsável.
    const download = page.waitForEvent("download");
    await preview.getByRole("button", { name: "Baixar a prévia" }).click();
    const file = (await downloadedText(await download)).toString("utf8");
    expect(file).toContain(
      "O e-mail do responsável é o mesmo da linha 2, e vale o responsável da linha 2.",
    );
    expect(file).not.toMatch(/Carla|Jorge|Ficha Menor|Outra Pessoa|exemplo\.test|\d-\d{4}/i);

    await preview.getByRole("button", { name: "Importar 9 alunos" }).click();
    const result = page.locator("[data-import-result]");
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(importRow(result, 3)).toContainText(
      "Jorge Rocha, (20) 98888-0002, não entrou: este e-mail era de Carla Prado, na linha 2.",
    );
    await expect(result.locator("[data-import-next-step]").first()).toContainText(
      `2 alunos ficaram com um responsável de outro nome, porque o e-mail era o mesmo: ${name("Davi")} e ${name("Neto")}.`,
    );

    // A ficha de cada criança é o que a prévia mostrou.
    const { data: students } = await owner
      .from("students")
      .select("id, full_name")
      .eq("academy_id", academy.academyId);
    const url = (first: string) =>
      `/app/${academy.slug}/students/${students!.find((s) => s.full_name === name(first))!.id}`;
    for (const [first, guardian] of Object.entries(shown))
      expect(await savedGuardian(page, url(first)), first).toBe(guardian);
    const { data: guardians } = await owner
      .from("guardians")
      .select("full_name, phone")
      .eq("academy_id", academy.academyId);
    expect(guardians!.map((g) => `${g.full_name}, ${g.phone}`).sort()).toEqual([
      "Ada Nunes, 351912345678",
      "Carla Prado, 20999990001",
      "Ficha Maior, 5520911110001",
      "Ficha Menor, 5520911110002",
      "Ivo Nunes, 20999990006",
      "Rita Nunes, 20333344442",
    ]);

    // O conserto de Próximos passos: cadastrar o certo só com o telefone e desvincular o outro.
    await page.goto(url("Davi"));
    const section = card(page, "Responsáveis");
    const add = section.locator("details").filter({ hasText: "Cadastrar novo responsável" });
    const fullName = add.getByLabel("Nome completo");
    await waitForHydration(fullName);
    await add.locator("summary").click();
    await fullName.fill("Jorge Rocha");
    await add.getByLabel("Telefone").fill("(20) 98888-0002");
    await add.getByLabel("Parentesco").selectOption({ label: "Pai" });
    await add.getByRole("checkbox").check();
    await add.getByRole("button", { name: "Cadastrar e vincular" }).click();
    await expect(section.getByRole("status")).toContainText("Responsável cadastrado e vinculado.");
    await section.getByRole("button", { name: "Desvincular Carla Prado" }).click();
    await section.getByRole("button", { name: "Confirmar desvinculação" }).click();
    await expect(section.getByRole("listitem")).toHaveCount(1);
    await expect(section.getByRole("listitem")).toContainText("Jorge Rocha");
    // A Lia continua com a Carla.
    expect(await savedGuardian(page, url("Lia"))).toBe(shown.Lia);
  });

  test("corrigida por cima do mesmo arquivo, a planilha é escolhida de novo, sem erro de conexão", async ({
    page,
  }, testInfo) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const file = testInfo.outputPath("alunos.csv");
    const email = `familia-${id}@exemplo.test`;
    const save = (davi: string) =>
      writeFileSync(
        file,
        familySheet([
          [`Lia ${id}`, KID_BIRTH, "", "Carla Prado", "Mãe", "(20) 99999-0001", email],
          [`Davi ${id}`, KID_BIRTH, "", "Jorge Rocha", "Pai", "(20) 98888-0002", davi],
        ]),
      );
    save(email);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(importUrl(academy.slug));
    const input = page.getByLabel("Arquivo da planilha (.csv)");
    const submit = page.getByRole("button", { name: "Conferir a planilha" });
    await waitForHydration(submit);
    await input.setInputFiles(file);
    await page.getByRole("checkbox", { name: /Confirmo que o aluno/ }).check();
    // Salva por cima antes de conferir: a tela diz o que houve, e o mesmo arquivo pode ser escolhido de novo.
    const later = new Date(Date.now() + 60_000);
    utimesSync(file, later, later);
    await submit.click();
    await expect(formAlert(page)).toHaveText(
      "A planilha mudou ou saiu do lugar depois de escolhida. Escolha o arquivo de novo.",
    );
    await expect(page.locator("[data-import-file-name]")).toHaveText("Nenhum arquivo escolhido.");
    await input.setInputFiles(file);
    await submit.click();
    const notice = page.locator("[data-import-repeated-emails]");
    await expect(notice).toBeVisible();

    // O navegador recusa enviar um arquivo que mudou no disco depois de escolhido.
    save("");
    await page.getByRole("button", { name: "Trocar a planilha" }).click();
    await submit.click();
    await expect(formAlert(page)).toHaveText("Escolha o arquivo da planilha (.csv).");
    await expect(page.locator("[data-import-file-name]")).toHaveText("Nenhum arquivo escolhido.");
    await input.setInputFiles(file);
    await submit.click();
    await expect(importRow(previewSection(page), 3)).toContainText(
      "Responsável: Jorge Rocha (pai), (20) 98888-0002",
    );
    await expect(notice).toHaveCount(0);
  });

  test("no celular, muita gente com o mesmo e-mail cabe na tela; corrigida a planilha, cada um tem a sua ficha", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    // Sem hífen nem ponto no meio: não há onde quebrar a linha.
    const long = `responsavelcomumenderecodeemailbemcomprido${id}@escolinhadejiujitsu.exemplo.test`;
    const kids = (email: (index: number) => string, others: string[][] = []) =>
      familySheet([
        ...Array.from({ length: 40 }, (_, i) => [
          `Aluno ${String(i + 1).padStart(2, "0")} ${id}`,
          KID_BIRTH,
          "",
          `Responsável Número ${i + 1} de Oliveira Albuquerque`,
          "Mãe",
          `(20) 9${String(80_000_000 + i).slice(0, 4)}-${String(80_000_000 + i).slice(4)}`,
          email(i),
        ]),
        ...others,
      ]);
    const adults = ["Rosa Lima", ""].map((guardian, i) => [
      `Adulto ${i + 1} ${id}`,
      "10/05/1990",
      `mariaaparecidadeoliveira${id}@exemplo.test`,
      ...[guardian, "", "", ""],
    ]);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(
      page,
      kids(() => long, adults),
    );
    const preview = previewSection(page);
    const notice = preview.locator("[data-import-repeated-emails]");
    await expect(notice.getByRole("listitem")).toHaveCount(1);
    await expect(notice).toContainText("e mais 36.");
    await expectNoHorizontalScroll(page);
    await expectWithinScreenWidth(page, notice);
    await expectWithinScreenWidth(page, importRow(preview, 41));
    // O texto, e não só a caixa: o que passa da borda some, porque a página não rola de lado.
    await expect(importRow(preview, 42).locator("[data-import-row-note]")).toHaveText([
      "Tem 18 anos ou mais: o responsável da planilha não entra.",
      "Este e-mail também está na linha 43.",
    ]);
    for (const line of [41, 42, 43]) expect(await textPastEdge(importRow(preview, line))).toBe(0);

    // Só o telefone, sem o e-mail emprestado: o aviso some, e nascem 40 fichas.
    await page.getByRole("button", { name: "Trocar a planilha" }).click();
    await uploadSpreadsheet(
      page,
      kids((i) => (i === 0 ? long : "")),
    );
    await expect(preview.getByRole("button", { name: "Importar 40 alunos" })).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(preview.locator("[data-import-row-note]")).toHaveCount(0);
    await preview.getByRole("button", { name: "Importar 40 alunos" }).click();
    await expect(page.locator("[data-import-result]")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-import-next-step="guardians"]')).toHaveCount(0);
    const { count } = await owner
      .from("guardians")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academy.academyId);
    expect(count).toBe(40);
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
