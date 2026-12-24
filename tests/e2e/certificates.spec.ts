import { expect, type Page, test } from "./fixtures";

import {
  DEMO,
  DEMO_PASSWORD,
  expectNotFound,
  PASSWORD,
  SUPER_ADMIN,
  signIn,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addDays,
  APPROVER,
  certificatesOf,
  certificatesUrl,
  checkPdfFile,
  cleanupCertificates,
  createOtherAcademy,
  currentSettings,
  DEMO_ACADEMY_ID,
  expectPdf,
  formatDateBR,
  getWithSession,
  graduatedStudent,
  graduationSection,
  hrefOf,
  issueViaApi,
  letterSuffix,
  type OtherAcademy,
  pdfUrl,
  previewUrl,
  printUrl,
  readPdfPages,
  RENDER_VERSION,
  settingsUrl,
  squash,
  stepLabel,
  studentUrl,
} from "./certificates-helpers";

/** Confirmação da emissão na ficha: "Certificado nº 2026-0004 emitido.". */
const ISSUED_ONE = /^Certificado nº \d{4}-\d{4} emitido\.$/;

// Sprint 06a — certificados de graduação (plano, seção 7: C1, C4, C5, C6; o C8 está em
// certificates-mobile.spec.ts). Roda no projeto "desktop". Re-executável sem `npm run db:reset`:
// cada teste cria os próprios alunos e graduações, e o afterEach anula as graduações (o que
// cancela os certificados) e arquiva os alunos (ver certificates-helpers.ts). Quem muda o modelo
// do certificado ou o interruptor da plataforma volta ao valor de antes no fim do teste.

test.afterEach(async () => {
  await cleanupCertificates();
});

/** Entra com outra pessoa (sem depender do botão "Sair", que no celular fica no menu). */
async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

/** Um certificado ativo do seed (Academia Demo), para os testes de acesso. */
async function seedActiveCertificate(): Promise<{ id: string; number: string }> {
  const owner = await supabaseAs(DEMO.owner);
  const { data, error } = await owner
    .from("certificates")
    .select("id, number")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .is("revoked_at", null)
    .order("issued_at")
    .limit(1)
    .single();
  expect(error, error?.message).toBeNull();
  return data!;
}

// ======================================================================================
// Emissão, download, idempotência e cancelamento pela ficha
// ======================================================================================

test.describe("Sprint 06a — certificado pela ficha do aluno", () => {
  test("a professora que aprova emite pela ficha e baixa um PDF válido (C1)", async ({
    page,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `Aluna Certificado ${letterSuffix()}`;
    const { studentId, graduationId, graduatedOn } = await graduatedStudent(owner, name);

    await loginAs(page, APPROVER);
    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    const issue = section.getByRole("button", {
      name: `Emitir certificado: ${stepLabel(graduatedOn)}`,
    });
    await waitForHydration(issue);
    await issue.click();
    const confirm = section
      .getByRole("form", { name: `Emitir certificado: ${stepLabel(graduatedOn)}` })
      .getByRole("button", { name: "Confirmar emissão" });
    await expect(confirm).toBeFocused();
    await confirm.click();
    await expect(section.getByRole("status")).toHaveText(ISSUED_ONE);

    const [certificate] = await certificatesOf(owner, graduationId);
    expect(certificate).toBeDefined();
    expect(certificate!.number).toMatch(/^\d{4}-\d{4}$/);
    expect(certificate!.number.slice(0, 4)).toBe(todayInAcademy().slice(0, 4));
    await expect(section).toContainText(`Certificado nº ${certificate!.number}`);
    await expect(section).toContainText("por Professora Convidada (teste)");
    // Depois da emissão, não há outro "Emitir" no passo.
    await expect(section.getByRole("button", { name: /^Emitir certificado/ })).toHaveCount(0);

    const download = section.getByRole("link", {
      name: `Baixar certificado nº ${certificate!.number} (PDF) (abre em nova aba)`,
    });
    await expect(download).toBeVisible();
    const href = await hrefOf(download);
    expect(href).toBe(pdfUrl(certificate!.id));
    const bytes = await expectPdf(await getWithSession(page, href));
    expect((await getWithSession(page, href)).headers()["content-disposition"]).toContain(
      `certificado-${certificate!.number}.pdf`,
    );
    checkPdfFile(bytes, testInfo, "certificado", 1);
    const [text] = await readPdfPages(bytes);
    expect(squash(text!)).toContain(squash(name));
    expect(squash(text!)).toContain("faixaazul");
    expect(squash(text!)).toContain(certificate!.number);
  });

  test("dois toques no 'Confirmar emissão' não criam dois certificados (C4)", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `Aluno Dois Toques ${letterSuffix()}`;
    const { studentId, graduationId, graduatedOn } = await graduatedStudent(owner, name);

    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    const issue = section.getByRole("button", {
      name: `Emitir certificado: ${stepLabel(graduatedOn)}`,
    });
    await waitForHydration(issue);
    await issue.click();
    const confirm = section.getByRole("button", { name: "Confirmar emissão" });
    await expect(confirm).toBeVisible();
    // Dois cliques no mesmo instante (antes de o React travar o botão): o mesmo requestId vai
    // duas vezes, e o banco devolve o mesmo certificado.
    await confirm.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(section.getByRole("status")).toHaveText(ISSUED_ONE);
    await page.reload();
    await expect(graduationSection(page).getByText(/^Certificado nº \d{4}-\d{4}$/)).toHaveCount(1);
    const certificates = await certificatesOf(owner, graduationId);
    expect(certificates).toHaveLength(1);

    // Pela API: o mesmo requestId devolve o mesmo id; outro requestId é recusado.
    const second = await graduatedStudent(owner, `Aluno Reenvio ${letterSuffix()}`);
    const requestId = crypto.randomUUID();
    const first = await issueViaApi(owner, second.graduationId, requestId);
    expect(await issueViaApi(owner, second.graduationId, requestId)).toBe(first);
    const other = await owner.rpc("issue_certificate", {
      p_graduation_id: second.graduationId,
      p_request_id: crypto.randomUUID(),
      p_render_version: RENDER_VERSION,
    });
    expect(other.error?.message).toBe("certificate_already_issued");
    expect(await certificatesOf(owner, second.graduationId)).toHaveLength(1);
  });

  test("cancelar com motivo deixa o certificado riscado e permite emitir outro, com número novo", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const name = `Aluna Cancelamento ${letterSuffix()}`;
    const { studentId, graduationId, graduatedOn } = await graduatedStudent(owner, name);
    const firstId = await issueViaApi(approver, graduationId);
    const [first] = await certificatesOf(owner, graduationId);
    // Outro aluno, certificado emitido pelo dono: a professora não cancela o que não emitiu.
    const ownerIssued = await graduatedStudent(owner, `Aluno Do Dono ${letterSuffix()}`);
    await issueViaApi(owner, ownerIssued.graduationId);

    await loginAs(page, APPROVER);
    await page.goto(studentUrl(ownerIssued.studentId));
    await expect(
      graduationSection(page).getByRole("link", { name: /^Baixar certificado/ }),
    ).toBeVisible();
    await expect(
      graduationSection(page).getByRole("button", { name: /^Cancelar certificado/ }),
    ).toHaveCount(0);

    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    const label = `nº ${first!.number} de ${stepLabel(graduatedOn)}`;
    const cancel = section.getByRole("button", { name: `Cancelar certificado ${label}` });
    await waitForHydration(cancel);
    await cancel.click();
    const form = section.getByRole("form", { name: `Cancelar certificado ${label}` });
    // Motivo curto demais: o banco e o formulário recusam (3 a 300 caracteres).
    await form.getByLabel("Motivo do cancelamento").fill("ab");
    await form.getByRole("button", { name: "Confirmar cancelamento" }).click();
    // A dica do campo já diz "3 a 300 caracteres": só o campo marcado prova que a recusa chegou.
    await expect(form.getByLabel("Motivo do cancelamento")).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByText("(de 3 a 300 caracteres)")).toBeVisible();
    expect((await certificatesOf(owner, graduationId))[0]!.revoked_at).toBeNull();

    const reason = `Nome digitado errado (${letterSuffix()}).`;
    await form.getByLabel("Motivo do cancelamento").fill(reason);
    await form.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(section.getByRole("status")).toHaveText("Certificado cancelado.");

    const revokedList = section.getByRole("list", { name: "Certificados cancelados" });
    await expect(revokedList).toContainText(`Certificado nº ${first!.number}`);
    await expect(revokedList).toContainText(`Motivo: ${reason}`);
    await expect(revokedList).toContainText("Por Professora Convidada (teste)");
    await expect(revokedList.getByText(`Certificado nº ${first!.number}`)).toHaveClass(
      /line-through/,
    );

    // Emite de novo: número novo, o cancelado continua riscado.
    const issue = section.getByRole("button", {
      name: `Emitir certificado: ${stepLabel(graduatedOn)}`,
    });
    await waitForHydration(issue);
    await issue.click();
    await section.getByRole("button", { name: "Confirmar emissão" }).click();
    // Só o aviso da emissão: o do cancelamento anterior sai, para não parecer que é deste.
    await expect(section.getByRole("status")).toHaveText(ISSUED_ONE);
    const all = await certificatesOf(owner, graduationId);
    expect(all).toHaveLength(2);
    expect(all[0]!.id).toBe(firstId);
    expect(all[0]!.revoked_at).not.toBeNull();
    expect(all[0]!.revocation_reason).toBe(reason);
    expect(all[1]!.revoked_at).toBeNull();
    expect(all[1]!.number).not.toBe(first!.number);
    await expect(section).toContainText(`Certificado nº ${all[1]!.number}`);
    await expect(revokedList).toContainText(`Certificado nº ${first!.number}`);
    // O cancelado que não é mais o "da linha" continua com o nome de quem cancelou (M6), e a
    // linha não repete "Cancelado".
    await expect(revokedList).toContainText("Por Professora Convidada (teste), em");
    await expect(revokedList.getByText("Cancelado", { exact: true })).toHaveCount(1);

    // Cancelar de novo o mesmo certificado: recusado.
    const again = await approver.rpc("revoke_certificate", {
      p_certificate_id: firstId,
      p_reason: "Segunda tentativa de cancelamento.",
    });
    expect(again.error?.message).toBe("certificate_already_revoked");
  });

  test("anular a graduação cancela o certificado, com o motivo da anulação", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `Aluno Anulacao ${letterSuffix()}`;
    const { studentId, graduationId, graduatedOn } = await graduatedStudent(owner, name);
    const certificateId = await issueViaApi(owner, graduationId);
    const [certificate] = await certificatesOf(owner, graduationId);

    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    await expect(section).toContainText(`Certificado nº ${certificate!.number}`);
    const voidButton = section.getByRole("button", {
      name: `Anular graduação: ${stepLabel(graduatedOn)}`,
    });
    await waitForHydration(voidButton);
    await voidButton.click();
    const reason = `Faixa lançada no aluno errado (${letterSuffix()}).`;
    await section.getByLabel("Motivo da anulação").fill(reason);
    await section.getByRole("button", { name: "Confirmar anulação" }).click();
    await expect(
      section
        .getByRole("listitem")
        .filter({ hasText: `Motivo: ${reason}` })
        .first(),
    ).toContainText("Anulada");

    const [after] = await certificatesOf(owner, graduationId);
    expect(after!.revoked_at).not.toBeNull();
    expect(after!.revocation_reason).toBe(`Graduação anulada: ${reason}`);

    await page.reload();
    const revoked = graduationSection(page).getByRole("list", { name: "Certificados cancelados" });
    await expect(revoked).toContainText(`Certificado nº ${certificate!.number}`);
    await expect(revoked).toContainText(`Motivo: Graduação anulada: ${reason}`);
    await expect(
      graduationSection(page).getByRole("button", { name: /^Emitir certificado/ }),
    ).toHaveCount(0);
    await expect(
      graduationSection(page).getByRole("link", { name: /^Baixar certificado/ }),
    ).toHaveCount(0);

    // O PDF do cancelado ainda abre, com a marca CANCELADO.
    const bytes = await expectPdf(await getWithSession(page, pdfUrl(certificateId)));
    const [text] = await readPdfPages(bytes);
    expect(squash(text!)).toContain("CANCELADO");
  });
});

// ======================================================================================
// /graduation/certificates: emissão por data e impressão
// ======================================================================================

test.describe("Sprint 06a — tela Certificados", () => {
  test("'Sem certificado' e 'Emitidos'; emitir todos desta data e baixar para imprimir (N páginas)", async ({
    page,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const today = todayInAcademy();
    // Uma data no passado, dentro dos 90 dias do filtro padrão.
    const date = addDays(today, -(10 + Math.floor(Math.random() * 70)));
    const names = [`Aluna Lote ${letterSuffix()}`, `Aluno Lote ${letterSuffix()}`];
    for (const n of names) await graduatedStudent(owner, n, { graduatedOn: date });
    const dateLabel = formatDateBR(date);

    await loginAs(page, DEMO.owner);
    // O link no início da Graduação leva à tela.
    await page.goto("/app/academia-demo/graduation");
    await page
      .getByRole("link", { name: /Certificados/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Certificados" })).toBeVisible();
    await expect(page.getByText("(últimos 90 dias)")).toBeVisible();
    const pendingRegion = page.getByRole("region", { name: /^Sem certificado/ });
    const issuedRegion = page.getByRole("region", { name: /^Emitidos/ });
    await expect(pendingRegion).toBeVisible();
    await expect(issuedRegion).toBeVisible();
    // O seed tem certificados emitidos (Bia e Bruno) dentro dos 90 dias.
    await expect(
      issuedRegion.getByRole("link", { name: /^Baixar certificado/ }).first(),
    ).toBeVisible();

    // Só a data do teste.
    await page.getByLabel("De", { exact: true }).fill(date);
    await page.getByLabel("Até", { exact: true }).fill(date);
    await page.getByRole("button", { name: "Ver período" }).click();
    await page.waitForURL(/from=/);
    for (const n of names) {
      await expect(pendingRegion.getByRole("link", { name: n, exact: true })).toBeVisible();
    }
    const trigger = pendingRegion.getByRole("button", {
      name: `Emitir todos desta data (${dateLabel})`,
    });
    await waitForHydration(trigger);
    await trigger.click();
    const form = pendingRegion.getByRole("form", {
      name: `Emitir todos desta data (${dateLabel})`,
    });
    await form.getByRole("button", { name: "Confirmar emissão" }).click();
    // O grupo da data sai de "Sem certificado"; a confirmação fica na região da página, abaixo
    // do filtro, com o foco (achados A1 e A2 da revisão de UX).
    const flash = page.getByRole("status").filter({ hasText: "em Emitidos, mais abaixo." });
    // Pelo menos os 2 do teste (outro teste pode ter graduado alguém na mesma data).
    await expect(flash).toHaveText(
      new RegExp(
        `^\\d+ certificados de ${dateLabel} emitidos\\. Eles estão em Emitidos, mais abaixo\\.$`,
      ),
    );
    await expect(flash).toBeFocused();
    await expect(pendingRegion.getByRole("link", { name: names[0]!, exact: true })).toHaveCount(0);

    for (const n of names) {
      await expect(issuedRegion.getByRole("link", { name: n, exact: true })).toBeVisible();
      await expect(pendingRegion.getByRole("link", { name: n, exact: true })).toHaveCount(0);
    }

    // O banco diz quantos certificados ativos a data tem (pode haver outros, de outros alunos).
    const { data: candidates, error } = await owner.rpc("certificate_candidates", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_from: date,
      p_to: date,
    });
    expect(error, error?.message).toBeNull();
    const active = (candidates ?? []).filter((c) => c.certificate_id && !c.revoked);
    expect(active.length).toBeGreaterThanOrEqual(names.length);

    const print = issuedRegion.getByRole("link", {
      name: `Baixar para imprimir os certificados de ${dateLabel} (PDF) (abre em nova aba)`,
    });
    const href = await hrefOf(print);
    expect(href).toBe(printUrl(date));
    const bytes = await expectPdf(await getWithSession(page, href));
    checkPdfFile(bytes, testInfo, "impressao", active.length);
    const pages = await readPdfPages(bytes);
    expect(pages).toHaveLength(active.length);
    for (const n of names) {
      expect(pages.filter((p) => squash(p).includes(squash(n)))).toHaveLength(1);
    }

    // Emitir de novo a mesma data não cria nada (idempotente).
    const again = await owner.rpc("issue_certificates_for_date", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_date: date,
      p_render_version: RENDER_VERSION,
    });
    expect(again.error, again.error?.message).toBeNull();
    expect(again.data).toBe(0);
  });

  test("'Emitir certificado' de uma linha: a confirmação, com o número, fica visível depois de a linha ir para 'Emitidos' (A2)", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const today = todayInAcademy();
    const date = addDays(today, -(10 + Math.floor(Math.random() * 70)));
    const name = `Aluna Linha ${letterSuffix()}`;
    const { graduationId } = await graduatedStudent(owner, name, { graduatedOn: date });
    const dateLabel = formatDateBR(date);

    await loginAs(page, DEMO.owner);
    await page.goto(certificatesUrl({ from: date, to: date }));
    const pendingRegion = page.getByRole("region", { name: /^Sem certificado/ });
    const issuedRegion = page.getByRole("region", { name: /^Emitidos/ });
    const issue = pendingRegion.getByRole("button", {
      name: `Emitir certificado: ${name}, Azul em ${dateLabel}`,
    });
    await waitForHydration(issue);
    await issue.click();
    await pendingRegion
      .getByRole("form", { name: `Emitir certificado: ${name}, Azul em ${dateLabel}` })
      .getByRole("button", { name: "Confirmar emissão" })
      .click();

    await expect(issuedRegion.getByRole("link", { name, exact: true })).toBeVisible();
    await expect(pendingRegion.getByRole("link", { name, exact: true })).toHaveCount(0);
    const [certificate] = await certificatesOf(owner, graduationId);
    expect(certificate).toBeDefined();
    const flash = page
      .getByRole("status")
      .filter({ hasText: `Certificado nº ${certificate!.number} de ${name} emitido.` });
    await expect(flash).toHaveText(
      `Certificado nº ${certificate!.number} de ${name} emitido. Ele está em Emitidos.`,
    );
    await expect(flash).toBeVisible();
    await expect(flash).toBeFocused();
  });
});

// ======================================================================================
// Papéis: professor sem a marca, admin e financeiro
// ======================================================================================

test.describe("Sprint 06a — papéis nos certificados (C5)", () => {
  test("o professor sem a marca e o admin veem e baixam, mas não emitem nem cancelam", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const issued = await graduatedStudent(owner, `Aluna Emitida ${letterSuffix()}`);
    await issueViaApi(owner, issued.graduationId);
    const [certificate] = await certificatesOf(owner, issued.graduationId);
    const pending = await graduatedStudent(owner, `Aluno Pendente ${letterSuffix()}`);

    for (const email of [DEMO.instructor, DEMO.admin]) {
      await loginAs(page, email);
      await page.goto(studentUrl(issued.studentId));
      const section = graduationSection(page);
      await expect(section).toContainText(`Certificado nº ${certificate!.number}`);
      const download = section.getByRole("link", {
        name: `Baixar certificado nº ${certificate!.number} (PDF) (abre em nova aba)`,
      });
      await expectPdf(await getWithSession(page, await hrefOf(download)));
      await expect(section.getByRole("button", { name: /^Cancelar certificado/ })).toHaveCount(0);
      await expect(section.getByRole("button", { name: /^Emitir certificado/ })).toHaveCount(0);

      await page.goto(studentUrl(pending.studentId));
      await expect(graduationSection(page)).toContainText("Sem certificado emitido.");
      await expect(
        graduationSection(page).getByRole("button", { name: /^Emitir certificado/ }),
      ).toHaveCount(0);

      await page.goto(certificatesUrl());
      await expect(
        page.getByText(
          "Só o dono e os professores com a marca Aprova graduações emitem. Você pode baixar os emitidos.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /^Emitir/ })).toHaveCount(0);
    }

    // O banco também recusa a emissão do professor sem a marca.
    const instructor = await supabaseAs(DEMO.instructor);
    const refused = await instructor.rpc("issue_certificate", {
      p_graduation_id: pending.graduationId,
      p_request_id: crypto.randomUUID(),
      p_render_version: RENDER_VERSION,
    });
    expect(refused.error?.message).toBe("forbidden");
  });

  test("o financeiro não vê a seção de certificados e recebe 404 nas rotas de PDF", async ({
    page,
  }) => {
    const seed = await seedActiveCertificate();
    const owner = await supabaseAs(DEMO.owner);
    const { data: cert } = await owner
      .from("certificates")
      .select("graduation_id, graduations(student_id, graduated_on)")
      .eq("id", seed.id)
      .single();
    const grad = cert!.graduations as unknown as { student_id: string; graduated_on: string };
    const settings = await currentSettings(owner);

    await loginAs(page, DEMO.financial);
    await page.goto(studentUrl(grad.student_id));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Graduação", exact: true })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("Certificado nº");
    await expect(page.getByRole("link", { name: /^Baixar certificado/ })).toHaveCount(0);

    for (const path of [certificatesUrl(), settingsUrl()]) {
      await page.goto(path);
      await expectNotFound(page);
    }
    for (const href of [
      pdfUrl(seed.id),
      printUrl(grad.graduated_on),
      previewUrl(settings.version),
    ]) {
      const response = await getWithSession(page, href);
      expect(response.status(), href).toBe(404);
      expect(response.headers()["content-type"] ?? "").not.toContain("application/pdf");
    }
    // O banco também não devolve nada.
    const financial = await supabaseAs(DEMO.financial);
    const { data: rows } = await financial.from("certificates").select("id").limit(1);
    expect(rows).toEqual([]);
  });
});

// ======================================================================================
// Modelo do certificado (/settings/certificate)
// ======================================================================================

test.describe("Sprint 06a — modelo do certificado", () => {
  test("o dono edita o modelo (campo desconhecido recusado, assinatura e logo) e a prévia abre; o admin só vê a prévia; professor e financeiro, 404", async ({
    page,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const before = await currentSettings(owner);
    const title = `Certificado E2E ${letterSuffix()}`.slice(0, 60);
    try {
      await loginAs(page, DEMO.owner);
      // O link das Configurações leva ao editor.
      await page.goto("/app/academia-demo/settings");
      await page.getByRole("link", { name: "Editar certificado" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Certificado" })).toBeVisible();
      await expect(page.getByText(`Versão ${before.version} em uso.`)).toBeVisible();
      const form = page.getByRole("form", { name: "Modelo do certificado" });
      await waitForHydration(form.getByRole("button", { name: "Salvar modelo" }));

      await form.locator("label").filter({ hasText: "Minimalista" }).click();
      await expect(form.getByRole("radio", { name: /Minimalista/ })).toBeChecked();
      // Cor: clara demais (abaixo de 3:1) segura o envio; entre 3:1 e 4,5:1, só o aviso (M3).
      const hex = form.getByLabel("Outra cor (código)");
      await hex.fill("#AAAAAA");
      await hex.blur();
      await expect(
        form.getByText(
          "Essa cor fica clara demais no papel branco e o texto não vai aparecer bem. Escolha uma mais escura.",
        ),
      ).toBeVisible();
      await expect(form.getByText("Cor escolhida: personalizada (#AAAAAA)")).toBeVisible();
      await form.getByRole("button", { name: "Salvar modelo" }).click();
      await expect(hex).toBeFocused();
      await expect(hex).toHaveAttribute("aria-invalid", "true");
      await hex.fill("#808080");
      await expect(hex).not.toHaveAttribute("aria-invalid", "true");
      await expect(form.getByText(/^Essa cor fica clara demais/)).toBeVisible();
      await form.getByRole("button", { name: "Roxo da faixa (#6B3FB8)" }).click();
      await expect(hex).toHaveValue("#6B3FB8");
      await expect(form.getByText("Cor escolhida: Roxo da faixa")).toBeVisible();
      await expect(form.getByText(/^Essa cor fica clara demais/)).toHaveCount(0);
      await form.getByLabel("Título", { exact: true }).fill(title);
      const body = form.getByLabel("Texto", { exact: true });
      await body.fill("Certificamos que {nome}, de {idade} anos, recebeu a {faixa} em {data}.");
      // O campo desconhecido aparece no próprio campo, na hora, e segura o envio (M2).
      await expect(
        form.getByText(
          "O campo {idade} não existe. Use {nome}, {faixa}, {data}, {cidade} ou {academia}.",
        ),
      ).toBeVisible();
      await form.getByRole("button", { name: "Salvar modelo" }).click();
      await expect(body).toBeFocused();
      expect((await currentSettings(owner)).version).toBe(before.version);

      await body.fill("Certificamos que {nome} recebeu a ");
      await form.getByRole("button", { name: "Inserir {faixa} (faixa e grau) no texto" }).click();
      await expect(body).toHaveValue("Certificamos que {nome} recebeu a {faixa}");
      await body.press("End");
      await body.pressSequentially(" em {data}, na {academia}.");
      // Prévia ao vivo do texto, com o aluno fictício (M1).
      await expect(
        form.getByText(/^Fica assim: Certificamos que Aluno Exemplo recebeu a faixa azul em \d/),
      ).toBeVisible();
      const signatures = Array.isArray(before.extra_signatures)
        ? before.extra_signatures.length
        : 0;
      await form.getByRole("button", { name: "Adicionar assinatura" }).click();
      const n = signatures + 1;
      await form.locator(`#field-signature${n}Name`).fill("Professora Auxiliar E2E");
      await form.locator(`#field-signature${n}Role`).fill("Professora");
      await form
        .locator('input[type="file"][name="logo"]')
        .setInputFiles("public/brand/beltflow-icone-app-192.png");
      await expect(form.getByRole("img", { name: "Prévia do logo" })).toBeVisible();
      await form.getByRole("button", { name: "Salvar modelo" }).click();
      await expect(form.getByRole("status").filter({ hasText: "Modelo salvo." })).toHaveText(
        "Modelo salvo. Os próximos certificados saem assim; os já emitidos não mudam.",
      );

      const saved = await currentSettings(owner);
      expect(saved.version).toBe(before.version + 1);
      expect(saved.template_key).toBe("minimal");
      expect(saved.accent_color).toBe("#6B3FB8");
      expect(saved.title).toBe(title);
      expect(saved.body).toBe(
        "Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}.",
      );
      expect(saved.extra_signatures).toHaveLength(n);
      expect(saved.logo_path).toMatch(
        new RegExp(`^${DEMO_ACADEMY_ID}/certificate-logo-[0-9a-f-]{36}\\.png$`),
      );
      await expect(page.getByText(`Versão ${saved.version} em uso.`)).toBeVisible();

      const preview = form.getByRole("link", {
        name: `Ver prévia (PDF) do modelo salvo, versão ${saved.version}`,
      });
      const bytes = await expectPdf(await getWithSession(page, await hrefOf(preview)));
      checkPdfFile(bytes, testInfo, "previa-dono", 1);
      const [text] = await readPdfPages(bytes);
      expect(squash(text!)).toContain(squash(title));
      expect(squash(text!)).toContain("AlunoExemplo");
      expect(squash(text!)).toContain(squash("Professora Auxiliar E2E"));

      // Admin: só a prévia.
      await loginAs(page, DEMO.admin);
      await page.goto(settingsUrl());
      await expect(
        page.getByText("Só o dono muda o modelo. Você pode ver a prévia em PDF."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Salvar modelo" })).toHaveCount(0);
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      const adminPreview = page.getByRole("link", {
        name: `Ver prévia (PDF) do modelo salvo, versão ${saved.version}`,
      });
      await expectPdf(await getWithSession(page, await hrefOf(adminPreview)));
      // O banco recusa a gravação do admin.
      const admin = await supabaseAs(DEMO.admin);
      const refused = await admin.rpc("save_certificate_settings", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_template_key: "classic",
        p_accent_color: "#1D4ED8",
        p_title: "Tentativa do admin",
        p_body: "Certificamos que {nome} recebeu a {faixa}.",
        p_lineage_line: null as unknown as string,
        p_extra_signatures: [],
        p_logo_path: null as unknown as string,
      });
      expect(refused.error?.message).toBe("forbidden");

      // Professor e financeiro: a página e a prévia não existem.
      for (const email of [DEMO.instructor, DEMO.financial]) {
        await loginAs(page, email);
        await page.goto(settingsUrl());
        await expectNotFound(page);
        expect((await getWithSession(page, previewUrl(saved.version))).status()).toBe(404);
      }
    } finally {
      // Volta ao modelo de antes (uma versão nova com os mesmos valores).
      const restored = await owner.rpc("save_certificate_settings", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_template_key: before.template_key,
        p_accent_color: before.accent_color,
        p_title: before.title,
        p_body: before.body,
        p_lineage_line: before.lineage_line as string,
        p_extra_signatures: before.extra_signatures,
        p_logo_path: before.logo_path as string,
      });
      expect(restored.error, restored.error?.message).toBeNull();
    }
  });
});

// ======================================================================================
// Plataforma: certificado também nos graus
// ======================================================================================

test.describe("Sprint 06a — certificado nos graus (plataforma)", () => {
  test("o Super Admin liga 'Certificado também nos graus' e um grau passa a ser certificável", async ({
    page,
  }) => {
    const admin = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const setFlag = async (enabled: boolean) => {
      const { error } = await admin.rpc("set_degree_certificates", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_enabled: enabled,
      });
      expect(error, error?.message).toBeNull();
    };
    await setFlag(false);
    try {
      const owner = await supabaseAs(DEMO.owner);
      const { studentId, graduationId, graduatedOn } = await graduatedStudent(
        owner,
        `Aluno Grau ${letterSuffix()}`,
        { to: { belt: "white", degree: 1 } },
      );
      const degreeLabel = stepLabel(graduatedOn, "Branca, 1º grau");
      const candidates = async () => {
        const { data, error } = await owner.rpc("certificate_candidates", {
          p_academy_id: DEMO_ACADEMY_ID,
          p_from: graduatedOn,
          p_to: graduatedOn,
          p_student_id: studentId,
        });
        expect(error, error?.message).toBeNull();
        return (data ?? []).map((c) => c.graduation_id);
      };

      // Desligado: o grau não é certificável (nem na tela, nem no banco).
      expect(await candidates()).toEqual([]);
      await loginAs(page, DEMO.owner);
      await page.goto(studentUrl(studentId));
      await expect(graduationSection(page)).toContainText("Branca, 1º grau");
      await expect(
        graduationSection(page).getByRole("button", { name: /^Emitir certificado/ }),
      ).toHaveCount(0);
      const refused = await owner.rpc("issue_certificate", {
        p_graduation_id: graduationId,
        p_request_id: crypto.randomUUID(),
        p_render_version: RENDER_VERSION,
      });
      expect(refused.error?.message).toBe("certificate_not_eligible");

      // O dono não liga o interruptor (só a equipe BeltFlow).
      const ownerFlag = await owner.rpc("set_degree_certificates", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_enabled: true,
      });
      expect(ownerFlag.error?.message).toBe("forbidden");

      await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
      await page.goto("/platform");
      const toggle = page.getByRole("switch", {
        name: /^Academia Demo: Certificado também nos graus/,
      });
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await waitForHydration(toggle);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await expect(toggle).toHaveAccessibleName(/Ligado$/);

      expect(await candidates()).toEqual([graduationId]);
      await loginAs(page, DEMO.owner);
      await page.goto(studentUrl(studentId));
      const issue = graduationSection(page).getByRole("button", {
        name: `Emitir certificado: ${degreeLabel}`,
      });
      await waitForHydration(issue);
      await issue.click();
      await graduationSection(page).getByRole("button", { name: "Confirmar emissão" }).click();
      await expect(graduationSection(page).getByRole("status")).toHaveText(ISSUED_ONE);
      expect(await certificatesOf(owner, graduationId)).toHaveLength(1);

      // Desliga de novo pela tela.
      await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
      await page.goto("/platform");
      await waitForHydration(toggle);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");
    } finally {
      await setFlag(false);
    }
  });
});

// ======================================================================================
// Isolamento entre academias (C6)
// ======================================================================================

test.describe("Sprint 06a — isolamento dos certificados entre academias (C6)", () => {
  let other: OtherAcademy;

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    other = await createOtherAcademy(uniqueSuffix());
  });

  test("o PDF de outra academia dá 404, pelo slug de cada uma e para cada usuário", async ({
    page,
  }) => {
    const seed = await seedActiveCertificate();
    const today = todayInAcademy();

    // Quem é da Academia Demo (dono e aprovadora) não abre o certificado da outra academia, nem
    // pelo slug da Demo nem pelo da outra.
    for (const email of [DEMO.owner, APPROVER]) {
      await loginAs(page, email);
      for (const href of [
        pdfUrl(other.certificateId),
        pdfUrl(other.certificateId, other.slug),
        printUrl(today, other.slug),
        previewUrl(1, other.slug),
      ]) {
        const response = await getWithSession(page, href);
        expect(response.status(), `${email} ${href}`).toBe(404);
        expect(response.headers()["content-type"] ?? "").not.toContain("application/pdf");
      }
      // Controle positivo: o da própria academia abre.
      await expectPdf(await getWithSession(page, pdfUrl(seed.id)));
    }

    // O dono da outra academia não abre o certificado da Demo, por nenhum dos dois slugs.
    await loginAs(page, other.ownerEmail, PASSWORD);
    for (const href of [pdfUrl(seed.id), pdfUrl(seed.id, other.slug)]) {
      const response = await getWithSession(page, href);
      expect(response.status(), href).toBe(404);
      expect(response.headers()["content-type"] ?? "").not.toContain("application/pdf");
    }
    await expectPdf(await getWithSession(page, pdfUrl(other.certificateId, other.slug)));

    // O banco também isola: a tabela e a RPC não entregam nada da Demo para o outro dono.
    const otherOwner = await other.owner();
    const { data: rows } = await otherOwner
      .from("certificates")
      .select("id")
      .eq("academy_id", DEMO_ACADEMY_ID);
    expect(rows).toEqual([]);
    const revoke = await otherOwner.rpc("revoke_certificate", {
      p_certificate_id: seed.id,
      p_reason: "Tentativa de outra academia.",
    });
    expect(revoke.error).not.toBeNull();
    const owner = await supabaseAs(DEMO.owner);
    const { data: still } = await owner
      .from("certificates")
      .select("revoked_at")
      .eq("id", seed.id)
      .single();
    expect(still!.revoked_at).toBeNull();
  });
});
