import { expect, test } from "./fixtures";
import {
  ACADEMY_TZ,
  card,
  DEMO,
  DEMO_BASE,
  formAlert,
  PASSWORD,
  signIn,
  signOut,
  signUpAndConfirm,
  SUPER_ADMIN,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  birthDateYearsAgo,
  cleanupPortalStudents,
  createStudent,
  loginAs,
  studentFichaUrl,
  uniqueEmail,
} from "./portal-helpers";
import { DEMO_ACADEMY_ID } from "./finance-helpers";

// Revisão antes do piloto (22/12/2026): cadastro repetido, o mesmo responsável em dois filhos,
// parentesco corrigível, duas pessoas na mesma ficha, a foto só para quem pode, e o convite do dono
// que se perdeu. Dados sintéticos com sufixo único; os alunos são arquivados no fim.

const none = null as unknown as string;
const COMMON_BIRTH = "1990-05-10";

test.afterEach(cleanupPortalStudents);

test.describe("Cadastros sem repetição e sem perda", () => {
  test("aluno repetido avisa antes de gravar, e só grava com a confirmação", async ({ page }) => {
    const id = uniqueSuffix();
    const name = `Joao Repetido ${id}`;
    const owner = await supabaseAs(DEMO.owner);
    const first = await createStudent(owner, { name, birthDate: COMMON_BIRTH });
    const count = async () =>
      (
        await owner
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("academy_id", DEMO_ACADEMY_ID)
          .ilike("full_name", `%repetido ${id}`)
      ).count;

    await loginAs(page, DEMO.owner);
    await page.goto(`${DEMO_BASE}/students/new`);
    const submit = page.getByRole("button", { name: "Cadastrar aluno" });
    await waitForHydration(submit);
    // Acento, maiúscula e espaço a mais não escondem que é a mesma pessoa.
    await page.getByLabel("Nome completo").fill(`JOÃO  repetido ${id}`);
    await page.getByLabel("Data de nascimento").fill(COMMON_BIRTH);
    await page.getByRole("radio", { name: "Já se matriculou" }).check();
    await page.getByLabel(/Confirmo que o aluno/).check();
    await submit.click();
    await expect(formAlert(page)).toContainText("Este aluno parece já ter cadastro.");
    const existing = page.getByRole("link", { name: new RegExp(name) });
    await expect(existing).toHaveAttribute("href", studentFichaUrl(first));
    await expect(existing).toHaveAttribute("target", "_blank");
    expect(await count()).toBe(1);

    // Irmão gêmeo com o nome igual existe: a pessoa confere e confirma.
    await page.getByLabel("Já conferi, pode cadastrar").check();
    await submit.click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}\?cadastro=matricula$/);
    expect(new URL(page.url()).pathname).not.toBe(studentFichaUrl(first));
    expect(await count()).toBe(2);
    const second = new URL(page.url()).pathname.split("/").pop()!;
    await owner.rpc("set_student_archived", { p_student_id: second, p_archived: true });
  });

  test("segundo filho com o mesmo e-mail usa a ficha que já existe, e o parentesco se corrige", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const email = uniqueEmail("mae-dois-filhos");
    const motherName = `Mãe Dois Filhos ${id}`;
    const owner = await supabaseAs(DEMO.owner);
    const [older, younger] = await Promise.all([
      createStudent(owner, {
        name: `Filho Um ${id}`,
        birthDate: birthDateYearsAgo(12),
        status: "experimental",
      }),
      createStudent(owner, {
        name: `Filho Dois ${id}`,
        birthDate: birthDateYearsAgo(8),
        status: "experimental",
      }),
    ]);
    const linked = await owner.rpc("create_and_link_guardian", {
      p_student_id: older,
      p_full_name: motherName,
      p_email: email,
      p_phone: none,
      p_relationship: "mother",
      p_is_legal: true,
    });
    expect(linked.error, linked.error?.message).toBeNull();

    await loginAs(page, DEMO.owner);
    await page.goto(studentFichaUrl(younger));
    const form = page.locator("details", { hasText: "Cadastrar novo responsável" });
    await form.locator("summary").click();
    await form.getByLabel("Nome completo").fill(`Mae da Bia ${id}`);
    await form.getByLabel("E-mail").fill(email.toUpperCase());
    await form.getByLabel("Parentesco").selectOption("other");
    await form.getByLabel(/É responsável legal pelo aluno/).check();
    await form.getByRole("button", { name: "Cadastrar e vincular" }).click();
    // A tela diz de quem era o e-mail e o que não foi salvo.
    await expect(
      page.getByText(
        `Este e-mail já era de ${motherName}: vinculamos essa ficha, sem criar outra.`,
      ),
    ).toBeVisible();
    await expect(page.getByText("O nome digitado não foi salvo.")).toBeVisible();
    const guardians = await owner
      .from("guardians")
      .select("id, full_name")
      .eq("academy_id", DEMO_ACADEMY_ID)
      .eq("email", email);
    expect(guardians.data).toHaveLength(1);
    expect(guardians.data![0]!.full_name).toBe(motherName);

    // O parentesco saiu errado: corrige no lugar, sem desvincular.
    const item = page.getByRole("listitem").filter({ hasText: motherName });
    await item.getByRole("button", { name: `Mudar parentesco de ${motherName}` }).click();
    await item.getByLabel("Parentesco").selectOption("mother");
    await item.getByRole("button", { name: "Salvar parentesco" }).click();
    await expect(
      item.getByRole("button", { name: `Mudar parentesco de ${motherName}` }),
    ).toBeVisible();
    await expect(item).toContainText("Mãe");
    const link = await owner
      .from("student_guardians")
      .select("relationship, is_legal_guardian")
      .eq("student_id", younger)
      .single();
    expect(link.data).toEqual({ relationship: "mother", is_legal_guardian: true });
  });

  test("duas pessoas na mesma ficha: a tela velha é recusada e não grava por cima", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const owner = await supabaseAs(DEMO.owner);
    const studentId = await createStudent(owner, {
      name: `Ficha Disputada ${id}`,
      birthDate: COMMON_BIRTH,
    });
    const editUrl = `${studentFichaUrl(studentId)}/edit`;

    await loginAs(page, DEMO.admin);
    const other = await page.context().newPage();
    await page.goto(editUrl);
    await other.goto(editUrl);
    const save = "Salvar aluno";
    await waitForHydration(page.getByRole("button", { name: save }));
    await waitForHydration(other.getByRole("button", { name: save }));

    await other.getByLabel("Telefone").fill("(20) 98888-1111");
    await other.getByRole("button", { name: save }).click();
    await other.waitForURL((url) => url.pathname === studentFichaUrl(studentId));
    await other.close();

    await page.getByLabel("E-mail").fill(`tela.velha.${id}@exemplo.test`);
    await page.getByRole("button", { name: save }).click();
    await expect(formAlert(page)).toContainText("Este cadastro mudou depois que você abriu a tela");
    // O que foi digitado continua na tela, e o banco ficou com a mudança da outra pessoa.
    await expect(page.getByLabel("E-mail")).toHaveValue(`tela.velha.${id}@exemplo.test`);
    const row = await owner.from("students").select("phone, email").eq("id", studentId).single();
    expect(row.data).toEqual({ phone: "20988881111", email: null });
  });
});

test.describe("A foto do aluno", () => {
  test("abre para o professor, sem ficar guardada; não abre para o financeiro nem sem login", async ({
    page,
    browser,
    baseURL,
  }) => {
    const id = uniqueSuffix();
    const owner = await supabaseAs(DEMO.owner);
    const studentId = await createStudent(owner, {
      name: `Aluno Com Foto ${id}`,
      birthDate: COMMON_BIRTH,
    });
    const photoUrl = `${studentFichaUrl(studentId)}/photo`;

    await loginAs(page, DEMO.instructor);
    // Sem foto, o endereço não existe.
    expect((await page.request.get(photoUrl)).status()).toBe(404);
    await page.goto(studentFichaUrl(studentId));
    await waitForHydration(page.getByRole("button", { name: "Enviar foto" }));
    await page.getByLabel("Foto do aluno").setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      // PNG 1×1 válido: o navegador reduz e reencoda como JPEG antes do envio.
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await page.getByRole("button", { name: "Enviar foto" }).click();
    await expect(page.getByText("Foto atualizada.")).toBeVisible();
    // O navegador abriu a imagem de verdade, e o endereço é o do app, não um link do Storage.
    const image = page.getByRole("img", { name: `Foto de Aluno Com Foto ${id}` });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
    expect(new URL((await image.getAttribute("src"))!, baseURL).pathname).toBe(photoUrl);
    const seen = await page.request.get(photoUrl);
    expect(seen.status()).toBe(200);
    expect(seen.headers()["cache-control"]).toContain("no-store");
    expect(seen.headers()["content-type"]).toBe("image/jpeg");

    for (const email of [DEMO.financial, null]) {
      const context = await browser.newContext({ baseURL });
      try {
        const visitor = await context.newPage();
        if (email) await loginAs(visitor, email);
        const denied = await visitor.request.get(photoUrl, { maxRedirects: 0 });
        expect([302, 303, 307, 404], `${email ?? "sem login"}: ${denied.status()}`).toContain(
          denied.status(),
        );
        expect(denied.headers()["content-type"] ?? "").not.toContain("image/");
      } finally {
        await context.close();
      }
    }
  });
});

test.describe("O convite do dono que se perdeu", () => {
  test("a plataforma gera outro com o e-mail certo; o antigo cai, e o dono sai logo depois de entrar", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const id = uniqueSuffix();
    const name = `Academia Convite ${id}`;
    const wrongEmail = `mestre-errado-${id}@beltflow.test`;
    const rightEmail = `mestre-certo-${id}@beltflow.test`;

    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    await page.getByLabel("Nome da academia").fill(name);
    await page.getByLabel("E-mail do dono (mestre)").fill(wrongEmail);
    await page.getByRole("button", { name: "Criar academia" }).click();
    const lost = new URL(await page.getByLabel(/Convite de dono/).inputValue()).pathname;

    const row = card(page, "Donos que ainda não entraram")
      .getByRole("listitem")
      .filter({ hasText: name });
    await expect(row).toContainText(wrongEmail);
    await row.getByRole("button", { name: `Gerar novo convite para o dono de ${name}` }).click();
    await row.getByLabel("E-mail do dono").fill(rightEmail);
    await row.getByRole("button", { name: "Gerar novo convite" }).click();
    const field = row.getByLabel(`Link do convite para ${rightEmail}`);
    await expect(field).toHaveValue(/\/invite\//);
    const fresh = new URL(await field.inputValue()).pathname;
    expect(fresh).not.toBe(lost);
    const until = new Intl.DateTimeFormat("pt-BR", { timeZone: ACADEMY_TZ, year: "numeric" });
    await expect(row).toContainText(until.format(new Date(Date.now() + 7 * 86_400_000)));

    // O fundador abre o link no computador dele, ainda conectado como BeltFlow: a tela avisa e
    // deixa trocar de conta, voltando ao convite.
    await page.goto(fresh);
    await expect(page.getByText(/^Este convite é para outro e-mail\./)).toBeVisible();
    await expect(page.getByRole("button", { name: "Aceitar convite" })).toHaveCount(0);
    await page.getByRole("button", { name: "Sair e entrar com o e-mail do convite" }).click();
    await page.waitForURL(`**/login?next=${encodeURIComponent(fresh)}`);

    await signUpAndConfirm(page, "Mestre Certo", rightEmail, fresh);
    await page.getByRole("button", { name: "Aceitar convite" }).click();
    await page.waitForURL(/\/app\/academia-convite-/);
    // Sair logo depois do aceite, sem abrir outra página: antes, dava "Pedido recusado".
    await signOut(page);

    // Quem ficou com o link antigo lê que ele não vale mais.
    await signIn(page, rightEmail, PASSWORD, { next: lost });
    await expect(page.getByText(/^Este convite foi cancelado\./)).toBeVisible();
    await page.getByRole("link", { name: "Ir para o painel" }).click();
    await page.waitForURL(/\/app\/academia-convite-/);
    await signOut(page);

    // Com o dono dentro, a academia sai da lista de quem ainda não entrou.
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    await expect(
      page.getByRole("button", { name: `Gerar novo convite para o dono de ${name}` }),
    ).toHaveCount(0);
  });
});
