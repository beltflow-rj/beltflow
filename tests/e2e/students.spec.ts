import { expect, type Page, test } from "./fixtures";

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

const LEGAL_GUARDIAN_LABEL = "É responsável legal pelo aluno (pai, mãe ou quem tem a guarda)";
const MINOR_PHOTO_HINT = "Para guardar a foto de um menor, vincule antes um responsável legal.";

async function expectNotFound(page: Page) {
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
}

test.describe.serial("Sprint 02 — alunos, responsáveis e permissões", () => {
  const id = uniqueSuffix();
  const studentName = `Aluno E2E ${id}`;
  const guardianName = `Responsável E2E ${id}`;
  const guardianEmail = `responsavel.e2e.${id}@exemplo.test`;
  const noteText = `Observação E2E ${id}`;
  // A parte "ref <id>" é só ASCII e única: serve para procurar o motivo no HTML bruto.
  const statusReasonRef = `ref ${id}`;
  const statusReason = `Responsável vinculado (${statusReasonRef})`;
  let studentPath = "";

  test("professor cadastra um menor como experimental e não consegue ativá-lo sem responsável", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${BASE}/students`);
    await page.getByRole("link", { name: "Novo aluno" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}/students/new$`));

    await page.getByLabel("Nome completo").fill(studentName);
    await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(10));
    await expect(page.getByText("Menor de 18 anos.")).toBeVisible();

    // Do professor, criança não entra como matriculada: o próprio formulário explica.
    await page.getByRole("radio", { name: "Já se matriculou" }).check();
    await page.getByLabel(/Confirmo que o aluno/).check();
    await page.getByRole("button", { name: "Cadastrar aluno" }).click();
    await expect(page.getByText(/^Criança só fica Ativa com o responsável legal/)).toBeVisible();

    await page.getByRole("radio", { name: "Veio experimentar" }).check();
    await page.getByRole("button", { name: "Cadastrar aluno" }).click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}\?cadastro=experimental$/);
    studentPath = new URL(page.url()).pathname;

    await expect(page.getByRole("heading", { level: 1, name: studentName })).toBeVisible();
    await expect(page.getByText("Cadastro como Experimental")).toBeVisible();

    // Sem responsável legal, "Ativo" aparece desabilitado.
    await expect(page.getByLabel("Novo status").locator('option[value="active"]')).toBeDisabled();

    // Nem foto: o banco recusa a de um menor sem responsável legal, então a ficha não oferece
    // o envio e explica o que falta.
    await expect(page.getByText(MINOR_PHOTO_HINT)).toBeVisible();
    await expect(page.getByLabel("Foto do aluno")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Enviar foto" })).toHaveCount(0);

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
    // DDD 20 não existe no Brasil: o telefone sintético nunca é o de alguém de verdade.
    await newGuardian.getByLabel("Telefone").fill("20 98888-7777");
    await newGuardian.getByLabel("E-mail").fill(guardianEmail);
    // Com Mãe ou Pai, a caixa vem marcada, e com outro parentesco, não.
    const legalBox = newGuardian.getByLabel(LEGAL_GUARDIAN_LABEL);
    const relationship = newGuardian.getByLabel("Parentesco");
    await expect(legalBox).not.toBeChecked();
    await relationship.selectOption("mother");
    await expect(legalBox).toBeChecked();
    await relationship.selectOption("other");
    await expect(legalBox).not.toBeChecked();
    // O que a pessoa escolheu não muda mais.
    await relationship.selectOption("mother");
    await legalBox.uncheck();
    await relationship.selectOption("father");
    await expect(legalBox).not.toBeChecked();
    await relationship.selectOption("mother");
    await newGuardian.getByRole("button", { name: "Cadastrar e vincular" }).click();
    await expect(page.getByText("Responsável cadastrado e vinculado.")).toBeVisible();
    const guardianItem = page.getByRole("listitem").filter({ hasText: guardianName });
    await expect(guardianItem).toContainText("(20) 98888-7777");

    // Ligada sem a marca: o aviso diz quem é, e o caminho dele resolve.
    const minorNotice = page.getByText(
      `Menor de 18 anos: ${guardianName} já está na ficha, mas sem a marca de responsável legal.`,
    );
    await expect(minorNotice).toBeVisible();
    await guardianItem.getByRole("button", { name: `Mudar parentesco de ${guardianName}` }).click();
    await guardianItem.getByLabel(LEGAL_GUARDIAN_LABEL).check();
    await guardianItem.getByRole("button", { name: "Salvar parentesco" }).click();
    await expect(minorNotice).toHaveCount(0);
    await expect(guardianItem).toContainText("Responsável legal");

    // Agora o menor pode ficar ativo.
    await page.getByLabel("Novo status").selectOption("active");
    await page.getByLabel("Motivo (opcional)").fill(statusReason);
    await expect(
      page.getByText("Fica no histórico e não pode ser apagado. Não registre dados de saúde."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Mudar status" }).click();
    await expect(page.getByText("Status atualizado.")).toBeVisible();
    await expect(page.getByText("Experimental para Ativo")).toBeVisible();
    // Dono, admin e professor veem o motivo (lido pela RPC student_status_reasons).
    await expect(page.getByText(`Motivo: ${statusReason}`)).toBeVisible();

    // O único responsável legal de um menor ativo não pode ser desvinculado: a tela não
    // oferece um botão fadado ao erro e explica o motivo (o banco também recusa: pgTAP 08).
    await expect(page.getByRole("button", { name: `Desvincular ${guardianName}` })).toHaveCount(0);
    await expect(guardianItem).toContainText(/único responsável legal/i);

    // Foto: com o responsável legal vinculado, o envio aparece. O navegador reduz a foto e o
    // servidor a regrava como JPEG.
    await expect(page.getByText(MINOR_PHOTO_HINT)).toHaveCount(0);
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

    await page.getByLabel("Telefone").fill("(20) 97777-6666");
    await page.getByRole("button", { name: "Salvar responsável" }).click();
    await page.waitForURL((url) => url.pathname === studentPath);
    await expect(page.getByRole("listitem").filter({ hasText: guardianName })).toContainText(
      "(20) 97777-6666",
    );
  });

  test("na ficha de outro aluno, o responsável aparece só pelo rótulo, sem o e-mail", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    // Outro aluno do seed: o responsável E2E não está vinculado a ele.
    await page.goto(`${BASE}/students?q=eduarda`);
    const otherHref = await page
      .getByRole("main")
      .getByRole("listitem")
      .first()
      .getByRole("link")
      .getAttribute("href");
    expect(otherHref).toMatch(/\/students\/[0-9a-f-]{36}$/);
    expect(otherHref).not.toBe(studentPath);
    await page.goto(otherHref!);

    const linkForm = page.locator("details", { hasText: "Vincular responsável já cadastrado" });
    await linkForm.locator("summary").click();
    await expect(
      linkForm
        .getByLabel("Responsável", { exact: true })
        .locator("option", { hasText: guardianName }),
    ).toHaveText(`${guardianName}, (20) 97777-6666`);
    // Nem o HTML nem os dados da página (payload do React) levam o e-mail de quem não está
    // vinculado a este aluno: a lista vai para o navegador só com id e rótulo.
    expect(await page.content()).not.toContain(guardianEmail);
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
    // O histórico de status aparece, mas o motivo não: nem na tela, nem nos dados da página.
    await expect(page.getByText("Experimental para Ativo")).toBeVisible();
    await expect(page.getByText(statusReason)).toHaveCount(0);
    expect(await page.content()).not.toContain(statusReasonRef);
    await expect(page.getByRole("img", { name: `Foto de ${studentName}` })).toHaveCount(0);
    await expect(page.getByLabel("Foto do aluno")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Editar dados" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mudar status" })).toHaveCount(0);

    await page.goto(`${BASE}/students`);
    await expect(page.getByRole("link", { name: "Novo aluno" })).toHaveCount(0);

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

  test("página além da última volta para a última página válida, sem erro", async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO_PASSWORD);
    // O PostgREST responde 416 para um deslocamento além do total: a lista redireciona.
    await page.goto(`${BASE}/students?page=999`);
    await page.waitForURL((url) => url.searchParams.get("page") !== "999");
    const last = new URL(page.url()).searchParams.get("page");
    // O seed tem 30 alunos e a lista mostra 20 por página: a última é a 2 ou depois.
    expect(Number(last)).toBeGreaterThanOrEqual(2);
    await expect(page.getByText(`Página ${last} de ${last}`)).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem").first()).toBeVisible();

    // Sem resultado, vai para a primeira página (sem ?page) e mantém a busca.
    await page.goto(`${BASE}/students?q=zzzz-sem-aluno&page=3`);
    await page.waitForURL((url) => !url.searchParams.has("page"));
    expect(new URL(page.url()).searchParams.get("q")).toBe("zzzz-sem-aluno");
    await expect(page.getByText("Nenhum aluno encontrado com esses filtros.")).toBeVisible();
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

  test("sessão encerrada no meio do cadastro: o login avisa e volta ao cadastro", async ({
    page,
    context,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${BASE}/students/new`);
    await page.getByLabel("Nome completo").fill(`Aluno Sem Sessão ${uniqueSuffix()}`);
    await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(30));
    await page.getByRole("radio", { name: "Já se matriculou" }).check();
    await page.getByLabel(/Confirmo que o aluno/).check();
    await context.clearCookies();
    await page.getByRole("button", { name: "Cadastrar aluno" }).click();

    await expect(page.getByText(/^Sua sessão terminou\./)).toBeVisible();
    await page.getByLabel("E-mail").fill(DEMO.owner);
    await page.getByLabel("Senha").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}/students/new$`));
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
