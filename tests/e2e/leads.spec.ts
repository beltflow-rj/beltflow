import { expect, type Page, test } from "./fixtures";

import {
  DEMO,
  DEMO_PASSWORD,
  expectNotFound,
  formAlert,
  openAppMenu,
  signIn,
  todayInAcademy,
  waitForHydration,
} from "./helpers";
import {
  archiveStudent,
  cleanupLeads,
  clearRateLimits,
  createWalkInLead,
  leadLink,
  expectThanksPage,
  fillLeadForm,
  leadById,
  leadCard,
  leadEvents,
  leadsByContact,
  leadsUrl,
  leadUrl,
  owner,
  psql,
  siteUrl,
  submitLeadForm,
  trackLead,
  uniqueLead,
  waitMinFillTime,
} from "./site-helpers";

// Sprint 07b — CRM de interessados pela tela (plano 07, seção 9: S7, a quarentena de S5 e a matriz
// da seção 6). Roda no projeto "desktop"; a lista no celular fica em site-mobile.spec.ts.
// Re-executável sem `npm run db:reset`: os interessados são criados pelo próprio teste (e-mails e
// telefones únicos) e apagados no fim; o aluno da conversão é arquivado.

const SEED_LEAD = "Paulo Contatado (fictício)";

async function seedLeadId(name: string): Promise<string> {
  const client = await owner();
  const { data, error } = await client.from("leads").select("id").eq("full_name", name).single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

function stagePill(page: Page) {
  // A etapa aparece ao lado do título da ficha.
  return page
    .locator("main")
    .getByText(/^(Novo|Contatado|Aula agendada|Virou aluno|Perdido)$/)
    .first();
}

test.describe("Sprint 07b — Interessados (CRM)", () => {
  test.skip(({ isMobile }) => isMobile, "A lista no celular roda em site-mobile.spec.ts.");

  const studentsToArchive: string[] = [];

  test.afterEach(async () => {
    clearRateLimits();
    await cleanupLeads();
    for (const id of studentsToArchive.splice(0)) await archiveStudent(id);
  });

  test("UX-A1: “Novo interessado” mantém Turma, Período e Como chegou depois de um erro", async ({
    page,
  }) => {
    const leadName = uniqueLead("Seletores").name;
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: `${leadsUrl()}/new` });
    const name = page.getByLabel("Nome de quem procurou a academia");
    await waitForHydration(name);
    await name.fill(leadName);
    await page.getByLabel("Turma de interesse (opcional)").selectOption({
      label: "Adulto — Fundamentos",
    });
    await page.getByLabel("Período preferido (opcional)").selectOption({ label: "Noite" });
    await page.getByLabel("Como chegou").selectOption({ label: "Instagram" });
    // Sem telefone nem e-mail: o servidor recusa e devolve o formulário.
    await page.getByRole("button", { name: "Cadastrar interessado" }).click();
    await expect(formAlert(page)).toBeVisible();
    // Os seletores voltam com o que foi escolhido (o formulário remonta com os valores).
    await expect(
      page.getByLabel("Turma de interesse (opcional)").locator("option:checked"),
    ).toHaveText("Adulto — Fundamentos");
    await expect(page.getByLabel("Período preferido (opcional)")).toHaveValue("evening");
    await expect(page.getByLabel("Como chegou")).toHaveValue("instagram");
    await expect(name).toHaveValue(leadName);
    // Nada foi gravado.
    expect(psql(`select count(*) from public.leads where full_name = '${leadName}'`)).toBe("0");
  });

  test("S7: registrar contato direto da lista em dois toques", async ({ page }) => {
    const lead = uniqueLead("Contato lista");
    const id = await createWalkInLead(lead);
    trackLead(id);

    // Sem filtro ("Em andamento"): com o filtro "Novos", o cartão sairia da lista ao virar
    // "Contatado".
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadsUrl() });
    const card = leadCard(page, lead.name);
    await expect(card).toBeVisible();
    // Toque 1: abre o registro (WhatsApp já marcado). Toque 2: registra.
    const open = card.getByRole("button", { name: `Registrar contato com ${lead.name}` });
    await waitForHydration(open);
    await open.click();
    const form = page.getByRole("form", { name: `Registrar contato com ${lead.name}` });
    await expect(form.getByRole("radio", { name: "WhatsApp" })).toBeChecked();
    await form.getByRole("button", { name: "Registrar" }).click();
    await expect(page.getByText("Contato registrado.")).toBeVisible();

    const row = await leadById(id);
    expect(row?.stage).toBe("contacted");
    const events = await leadEvents(id);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "contact_attempt", channel: "whatsapp" }),
        expect.objectContaining({ kind: "stage_change", from_stage: "new", to_stage: "contacted" }),
      ]),
    );
  });

  test("S7: agendar aula, perder com motivo, reabrir e “Virou aluno” cria o aluno", async ({
    page,
  }) => {
    const lead = uniqueLead("Funil");
    const id = await createWalkInLead(lead, { age: 32 });
    trackLead(id);
    const today = todayInAcademy();

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadUrl(id) });
    await expect(page.getByRole("heading", { level: 1, name: lead.name })).toBeVisible();
    await expect(stagePill(page)).toHaveText("Novo");
    // O telefone aparece formatado; a ação laranja do novo é abrir o WhatsApp; a chegada é o
    // primeiro item da história.
    await expect(page.getByText(lead.phone, { exact: true })).toBeVisible();
    const header = page.locator('[data-slot="page-header"]');
    await expect(header.getByRole("link", { name: /Abrir WhatsApp/ })).toHaveAttribute(
      "href",
      `https://wa.me/55${lead.phoneDigits}`,
    );
    await expect(page.getByText("Cadastrado na recepção")).toBeVisible();

    // Agendar a aula experimental para hoje.
    await page.getByLabel("Data da aula").fill(today);
    // A opção traz também os dias e horários da turma: "Adulto — Fundamentos (Seg, Qua e Sex, …)".
    const classSelect = page.getByLabel("Turma");
    const option = classSelect.locator("option", { hasText: /^Adulto — Fundamentos \(/ });
    await classSelect.selectOption(await option.getAttribute("value"));
    const schedule = page.getByRole("button", { name: "Agendar aula" });
    await waitForHydration(schedule);
    await schedule.click();
    await expect(page.getByText("Aula experimental agendada.")).toBeVisible();
    await expect(stagePill(page)).toHaveText("Aula agendada");
    expect((await leadById(id))?.stage).toBe("trial_scheduled");

    // Aparece em "Aulas experimentais de hoje", no topo da lista.
    await page.goto(leadsUrl());
    const todaySection = page.locator("section, [data-slot='card']").filter({
      has: page.getByRole("heading", { name: "Aulas experimentais de hoje" }),
    });
    await expect(leadLink(todaySection, lead.name)).toBeVisible();

    // Perdido exige o motivo.
    await page.goto(leadUrl(id));
    const lostTrigger = page.getByRole("button", { name: "Marcar como perdido" });
    await waitForHydration(lostTrigger);
    await lostTrigger.click();
    const lostForm = page
      .locator("form")
      .filter({ has: page.getByRole("radio", { name: "Distância" }) });
    await lostForm.getByRole("button", { name: "Marcar como perdido" }).click();
    await expect(formAlert(page).first()).toBeVisible();
    expect((await leadById(id))?.stage).toBe("trial_scheduled");

    await lostForm.getByRole("radio", { name: "Horário" }).check();
    await lostForm.getByRole("button", { name: "Marcar como perdido" }).click();
    await expect(stagePill(page)).toHaveText("Perdido");
    await expect(page.getByText("Motivo da perda")).toBeVisible();
    const lost = await leadById(id);
    expect(lost).toMatchObject({ stage: "lost", lost_reason: "schedule" });

    // Reabrir volta para "Contatado".
    await page.getByRole("button", { name: "Reabrir" }).click();
    await expect(stagePill(page)).toHaveText("Contatado");
    await expect(page.getByText("Reaberto: contatado")).toBeVisible();
    // Contatado: a ação laranja é agendar a aula; "Virou aluno" fica em contorno.
    await expect(header.getByRole("link", { name: "Agendar aula" })).toBeVisible();

    // "Virou aluno": o cadastro já preenchido com o que o interessado deu.
    await page.getByRole("link", { name: "Virou aluno" }).click();
    await page.waitForURL((url) => url.pathname === `${leadUrl(id)}/convert`);
    await expect(page.getByLabel("Nome completo")).toHaveValue(lead.name);
    await expect(page.getByLabel("E-mail (opcional)")).toHaveValue(lead.email);
    await page.getByLabel("Data de nascimento").fill(`${Number(today.slice(0, 4)) - 32}-03-10`);
    await page.getByRole("radio", { name: "Já se matriculou" }).check();
    await page.getByLabel(/Confirmo que o aluno/).check();
    const save = page.getByRole("button", { name: "Cadastrar aluno" });
    await waitForHydration(save);
    await save.click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}\?cadastro=matricula/);
    const studentId = /\/students\/([0-9a-f-]{36})\?/.exec(page.url())![1]!;
    studentsToArchive.push(studentId);
    await expect(page.getByRole("heading", { level: 1, name: lead.name })).toBeVisible();

    // O interessado fica convertido, ligado ao aluno e sem os dados de contato.
    const converted = await leadById(id);
    expect(converted).toMatchObject({
      stage: "converted",
      converted_student_id: studentId,
      full_name: null,
      phone: null,
      email: null,
    });
    await page.goto(leadUrl(id));
    await expect(stagePill(page)).toHaveText("Virou aluno");
    await expect(page.getByRole("link", { name: "Ver a ficha do aluno" })).toBeVisible();
    // Final: nada de mudar etapa nem converter de novo.
    await expect(page.getByRole("link", { name: "Virou aluno" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Marcar como perdido" })).toHaveCount(0);
  });

  test("“Virou aluno” de criança cadastra o responsável com o contato do interessado", async ({
    page,
  }) => {
    const lead = uniqueLead("Mae crianca");
    const id = await createWalkInLead(lead, { age: 8, child: "Theo" });
    trackLead(id);
    const today = todayInAcademy();

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: `${leadUrl(id)}/convert` });
    // O responsável já vem preenchido com o contato do interessado; responsável legal marcado.
    await expect(page.getByLabel("Nome completo do responsável")).toHaveValue(lead.name);
    await expect(page.getByLabel("Telefone do responsável")).toHaveValue(lead.phone);
    await expect(page.getByLabel("E-mail do responsável")).toHaveValue(lead.email);
    await expect(page.getByRole("checkbox", { name: /É o responsável legal/ })).toBeChecked();
    await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue("Theo");

    await page.getByLabel("Nome completo", { exact: true }).fill(`Theo ${lead.name}`);
    await page.getByLabel("Data de nascimento").fill(`${Number(today.slice(0, 4)) - 8}-03-10`);
    await page.getByLabel("Parentesco").selectOption("mother");
    await page.getByRole("radio", { name: "Já se matriculou" }).check();
    await page.getByLabel(/Confirmo que o aluno/).check();
    const save = page.getByRole("button", { name: "Cadastrar aluno" });
    await waitForHydration(save);
    await save.click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}\?cadastro=matricula/);
    const studentId = /\/students\/([0-9a-f-]{36})\?/.exec(page.url())![1]!;
    studentsToArchive.push(studentId);

    // O aluno nasce ativo, com o responsável legal; o lead fica sem contato.
    const rows = psql(
      `select s.status || '|' || g.full_name || '|' || g.phone || '|' || coalesce(g.email, '') || '|' ||
              sg.relationship || '|' || sg.is_legal_guardian
         from public.students s
         join public.student_guardians sg on sg.student_id = s.id
         join public.guardians g on g.id = sg.guardian_id
        where s.id = '${studentId}'`,
    );
    expect(rows.trim()).toBe(`active|${lead.name}|${lead.phoneDigits}|${lead.email}|mother|true`);
    expect(await leadById(id)).toMatchObject({
      stage: "converted",
      full_name: null,
      phone: null,
      email: null,
    });
  });

  test("S7: o dono exclui os dados do interessado", async ({ page }) => {
    const lead = uniqueLead("Excluir");
    const id = await createWalkInLead(lead);
    trackLead(id);
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadUrl(id) });
    const trigger = page.getByRole("button", { name: "Excluir dados deste interessado" });
    await waitForHydration(trigger);
    await trigger.click();
    await page.getByRole("button", { name: "Excluir de vez" }).click();
    await page.waitForURL((url) => url.pathname === leadsUrl());
    expect(await leadById(id)).toBeNull();
    expect(await leadEvents(id)).toEqual([]);
    await page.goto(leadUrl(id));
    await expectNotFound(page);
  });

  test("S5/S7: acima do teto da academia o pedido vai para a quarentena, e o dono libera", async ({
    page,
  }) => {
    clearRateLimits();
    // Teto da academia: mais de 200 envios em 24 h. Preparado direto no contador do banco local
    // (200 envios de verdade esbarrariam no limite por IP); limpo no afterEach.
    psql(
      `insert into public.public_rate_limits (bucket, key_hash, window_start, count)
       values ('lead_academy', 'd0000000-0000-4000-8000-000000000001', date_trunc('hour', now()), 300)
       on conflict (bucket, key_hash, window_start) do update set count = 300`,
    );
    const lead = uniqueLead("Quarentena");
    await page.goto(siteUrl());
    await fillLeadForm(page, lead);
    await waitMinFillTime(page);
    await submitLeadForm(page);
    // Para quem envia, a resposta é a de sempre.
    await expectThanksPage(page, [lead.name, lead.email]);
    clearRateLimits();

    const [row] = await leadsByContact(lead);
    expect(row).toMatchObject({ stage: "new", suspected_spam: true });
    trackLead(row!.id);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadsUrl() });
    // Fora da lista principal, com o aviso.
    await expect(page.getByText("O formulário do site recebeu envios demais.")).toBeVisible();
    await page.goto(`${leadsUrl()}?stage=new`);
    await expect(leadLink(page, lead.name)).toHaveCount(0);

    await page.goto(leadsUrl());
    await page.getByRole("link", { name: "Revisar a quarentena" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Quarentena do formulário" }),
    ).toBeVisible();
    const release = page.getByRole("button", { name: `Liberar o pedido de ${lead.name}` });
    await waitForHydration(release);
    await release.click();
    // Liberado, o pedido sai da quarentena (e o botão, que muda para "Liberando…" no envio).
    await expect(leadLink(page, lead.name)).toHaveCount(0);
    await expect.poll(async () => (await leadById(row!.id))?.suspected_spam).toBe(false);
    expect(await leadById(row!.id)).toMatchObject({ stage: "new" });

    await page.goto(`${leadsUrl()}?stage=new`);
    await expect(leadLink(page, lead.name)).toBeVisible();
  });

  test("Permissões: professor e financeiro não veem Interessados; admin vê, mas não exclui", async ({
    page,
  }) => {
    const anyLead = await seedLeadId(SEED_LEAD);
    const spamFree = uniqueLead("Permissao");
    const id = await createWalkInLead(spamFree);
    trackLead(id);

    for (const email of [DEMO.instructor, DEMO.financial]) {
      await page.context().clearCookies();
      await signIn(page, email, DEMO_PASSWORD, { next: "/app/academia-demo" });
      const menu = await openAppMenu(page);
      await expect(menu.getByRole("link", { name: "Visão geral" })).toBeVisible();
      await expect(menu.getByRole("link", { name: "Interessados" })).toHaveCount(0);
      for (const path of [
        leadsUrl(),
        leadUrl(anyLead),
        `${leadsUrl()}/new`,
        `${leadsUrl()}/quarantine`,
        `${leadUrl(id)}/convert`,
      ]) {
        await page.goto(path);
        await expectNotFound(page);
      }
    }

    // Admin: vê a lista e a ficha, trabalha o interessado, mas não exclui nem vê a quarentena.
    await page.context().clearCookies();
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: "/app/academia-demo" });
    const menu = await openAppMenu(page);
    await menu.getByRole("link", { name: "Interessados" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Interessados" })).toBeVisible();
    await expect(page.getByText("O formulário do site recebeu envios demais.")).toHaveCount(0);
    await page.goto(leadUrl(id));
    await expect(page.getByRole("heading", { level: 1, name: spamFree.name })).toBeVisible();
    await expect(page.getByRole("button", { name: "Marcar como contatado" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Excluir dados deste interessado" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Excluir dados deste interessado" })).toHaveCount(
      0,
    );
    await page.goto(`${leadsUrl()}/quarantine`);
    await expectNotFound(page);

    // Dono: o item no menu e a exclusão.
    await page.context().clearCookies();
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadUrl(id) });
    await expect(
      page.getByRole("button", { name: "Excluir dados deste interessado" }),
    ).toBeVisible();
  });

  test("Interessados: as pílulas mostram o contador de cada etapa do seed", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadsUrl() });
    const filters = page.getByRole("navigation", { name: "Filtrar por etapa" });
    for (const label of [
      "Em andamento",
      "Novos",
      "Contatados",
      "Aula agendada",
      "Viraram alunos",
      "Perdidos",
    ]) {
      await expect(
        filters.getByRole("link", { name: new RegExp(`^${label}\\s*\\d+$`) }),
      ).toBeVisible();
    }
    await filters.getByRole("link", { name: /^Perdidos/ }).click();
    await expect(page).toHaveURL(/stage=lost/);
    await expect(page.getByRole("link", { name: /Lúcia Perdida \(fictício\)/ })).toBeVisible();
  });
});
