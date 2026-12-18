import { expect, type Page, test } from "@playwright/test";

import { signIn, signOut, uniqueSuffix } from "./helpers";

// Sprint 02 contra a "Academia Demo" do seed sintético (npm run db:reset).
// Os testes criam registros com sufixo único, então podem rodar várias vezes sem reset.
const BASE = "/app/academia-demo";
const DEMO_PASSWORD = "BeltFlow2026";
const DEMO = {
  owner: "demo.dono@beltflow.test",
  admin: "demo.admin@beltflow.test",
  instructor: "demo.professor@beltflow.test",
  financial: "demo.financeiro@beltflow.test",
};

/** Data AAAA-01-15 de `years` anos atrás, no fuso da academia demo (America/Sao_Paulo). */
function birthDateYearsAgo(years: number): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return `${Number(today.slice(0, 4)) - years}-01-15`;
}

// PNG 1×1 válido: o navegador reduz e reencoda como JPEG antes do envio.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

async function expectNotFound(page: Page) {
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
}

test.describe.serial("Sprint 02 — alunos, responsáveis e permissões", () => {
  const id = uniqueSuffix();
  const studentName = `Aluno E2E ${id}`;
  const guardianName = `Responsável E2E ${id}`;
  const noteText = `Observação E2E ${id}`;
  let studentPath = "";

  test("professor cadastra um menor como experimental e não consegue ativá-lo sem responsável", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${BASE}/students`);
    await page.getByRole("link", { name: "Cadastrar aluno" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}/students/new$`));

    await page.getByLabel("Nome completo").fill(studentName);
    await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(10));
    await expect(page.getByText("Menor de 18 anos.")).toBeVisible();

    // Menor não entra como ativo: o próprio formulário explica.
    await page.getByLabel("Status inicial").selectOption("active");
    await page.getByLabel(/Confirmo que o aluno/).check();
    await page.getByRole("button", { name: "Cadastrar aluno" }).click();
    await expect(page.getByText(/Menor de idade entra como Experimental/)).toBeVisible();

    await page.getByLabel("Status inicial").selectOption("experimental");
    await page.getByRole("button", { name: "Cadastrar aluno" }).click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}$/);
    studentPath = new URL(page.url()).pathname;

    await expect(page.getByRole("heading", { level: 1, name: studentName })).toBeVisible();
    await expect(page.getByText("Cadastro como Experimental")).toBeVisible();

    // Sem responsável legal, "Ativo" aparece desabilitado.
    await expect(page.getByLabel("Novo status").locator('option[value="active"]')).toBeDisabled();

    // Professor não vincula responsável nem arquiva.
    await expect(page.getByText("Cadastrar novo responsável")).toHaveCount(0);
    await expect(page.getByText(/fale com o dono ou um administrador/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Arquivar aluno" })).toHaveCount(0);

    // Professor registra observação privada.
    await page.getByLabel("Nova observação").fill(noteText);
    await page.getByRole("button", { name: "Registrar observação" }).click();
    await expect(page.getByText("Observação registrada.")).toBeVisible();
    await expect(page.getByText(noteText)).toBeVisible();
    await expect(page.getByLabel("Nova observação")).toHaveValue("");
  });

  test("dono cadastra e vincula o responsável, ativa o aluno e envia a foto", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(studentPath);

    const newGuardian = page.locator("details", { hasText: "Cadastrar novo responsável" });
    await newGuardian.locator("summary").click();
    await newGuardian.getByLabel("Nome completo").fill(guardianName);
    await newGuardian.getByLabel("Telefone").fill("21 98888-7777");
    await newGuardian.getByLabel("Parentesco").selectOption("mother");
    await expect(newGuardian.getByLabel("Responsável legal pelo aluno")).toBeChecked();
    await newGuardian.getByRole("button", { name: "Cadastrar e vincular" }).click();
    await expect(page.getByText("Responsável cadastrado e vinculado.")).toBeVisible();
    const guardianItem = page.getByRole("listitem").filter({ hasText: guardianName });
    await expect(guardianItem).toContainText("Responsável legal");
    await expect(guardianItem).toContainText("(21) 98888-7777");

    // Agora o menor pode ficar ativo.
    await page.getByLabel("Novo status").selectOption("active");
    await page.getByLabel("Motivo (opcional)").fill("Responsável vinculado");
    await page.getByRole("button", { name: "Mudar status" }).click();
    await expect(page.getByText("Status atualizado.")).toBeVisible();
    await expect(page.getByText("Experimental para Ativo")).toBeVisible();

    // O único responsável legal de um menor ativo não pode ser desvinculado: a tela não
    // oferece um botão fadado ao erro e explica o motivo (o banco também recusa: pgTAP 08).
    await expect(page.getByRole("button", { name: `Desvincular ${guardianName}` })).toHaveCount(0);
    await expect(guardianItem).toContainText(/único responsável legal/i);

    // Foto: enviada pelo navegador já reduzida.
    await page.getByLabel("Foto do aluno").setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByRole("button", { name: "Enviar foto" }).click();
    await expect(page.getByText("Foto atualizada.")).toBeVisible();
    await expect(page.getByRole("img", { name: `Foto de ${studentName}` })).toBeVisible();
  });

  test("dono edita o responsável e volta para a ficha do aluno", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(studentPath);
    await page.getByRole("link", { name: `Editar ${guardianName}` }).click();
    await expect(page).toHaveURL(/\/guardians\/[0-9a-f-]{36}\/edit\?from=/);
    await expect(page.getByRole("heading", { level: 1, name: "Editar responsável" })).toBeVisible();

    await page.getByLabel("Telefone").fill("(21) 97777-6666");
    await page.getByRole("button", { name: "Salvar responsável" }).click();
    await page.waitForURL((url) => url.pathname === studentPath);
    await expect(page.getByRole("listitem").filter({ hasText: guardianName })).toContainText(
      "(21) 97777-6666",
    );
  });

  test("financeiro vê a ficha sem observações, sem foto e sem ações de edição", async ({
    page,
  }) => {
    await signIn(page, DEMO.financial, DEMO_PASSWORD);
    await page.goto(studentPath);
    await expect(page.getByRole("heading", { level: 1, name: studentName })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Responsáveis" })).toBeVisible();
    await expect(page.getByText(guardianName)).toBeVisible();

    await expect(page.getByRole("heading", { name: "Observações" })).toHaveCount(0);
    await expect(page.getByText(noteText)).toHaveCount(0);
    await expect(page.getByRole("img", { name: `Foto de ${studentName}` })).toHaveCount(0);
    await expect(page.getByLabel("Foto do aluno")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Editar dados" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mudar status" })).toHaveCount(0);

    await page.goto(`${BASE}/students`);
    await expect(page.getByRole("link", { name: "Cadastrar aluno" })).toHaveCount(0);

    for (const path of [`${BASE}/students/new`, `${studentPath}/edit`, `${BASE}/settings`]) {
      await page.goto(path);
      await expectNotFound(page);
    }
  });

  test("dono arquiva e desarquiva o aluno", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(studentPath);
    await page.getByRole("button", { name: "Arquivar aluno" }).click();
    await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
    await expect(page.getByRole("button", { name: "Desarquivar aluno" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mudar status" })).toHaveCount(0);

    await page.goto(`${BASE}/students?q=${encodeURIComponent(studentName)}`);
    await expect(page.getByText("Nenhum aluno encontrado com esses filtros.")).toBeVisible();
    await page.goto(`${BASE}/students?archived=1&q=${encodeURIComponent(studentName)}`);
    await expect(page.getByRole("link", { name: new RegExp(studentName) })).toBeVisible();

    await page.goto(studentPath);
    await page.getByRole("button", { name: "Desarquivar aluno" }).click();
    await expect(page.getByRole("button", { name: "Arquivar aluno" })).toBeVisible();
  });
});

test.describe("Sprint 02 — busca, professores e configurações", () => {
  test("busca ignora acentos e encontra pela matrícula", async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${BASE}/students`);
    const results = page.getByRole("main").getByRole("listitem");

    await page.getByLabel("Buscar por nome ou matrícula").fill("joao");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page).toHaveURL(/q=joao/);
    await expect(results.first()).toContainText("João");
    for (const text of await results.allInnerTexts()) expect(text).toContain("João");

    await page.getByLabel("Buscar por nome ou matrícula").fill("0007");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(results).toHaveCount(1);
    await expect(results.first()).toContainText("Matrícula 0007");
  });

  test("dono cadastra professor; o professor só consulta a lista", async ({ page }) => {
    const name = `Professor E2E ${uniqueSuffix()}`;
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${BASE}/instructors`);
    const form = page.locator("form", {
      has: page.getByRole("button", { name: "Cadastrar professor" }),
    });
    await form.getByLabel("Nome completo").fill(name);
    await form.getByLabel("Faixa").selectOption("blue");
    await form.getByLabel("Grau").selectOption("2");
    await form.getByRole("button", { name: "Cadastrar professor" }).click();
    await expect(page.getByText("Professor cadastrado.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(
      "Azul, 2º grau",
    );
    await signOut(page);

    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${BASE}/instructors`);
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByRole("button", { name: "Cadastrar professor" })).toHaveCount(0);
    await page.goto(`${BASE}/settings`);
    await expectNotFound(page);
  });

  test("dono altera as configurações da academia", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${BASE}/settings`);
    const city = page.getByLabel("Cidade");

    await city.fill("A");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByText("Cidade muito curta.")).toBeVisible();

    await city.fill("Niterói");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByText("Configurações salvas.")).toBeVisible();
    await page.reload();
    await expect(city).toHaveValue("Niterói");

    // Restaura o seed.
    await city.fill("Rio de Janeiro");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByText("Configurações salvas.")).toBeVisible();
  });
});
