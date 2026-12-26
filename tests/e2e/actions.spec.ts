import { addMonths, competenceOf } from "@/lib/finance/domain";

import { expect, test } from "./fixtures";

import {
  ACTION_SETTINGS_URL,
  ACTIONS_URL,
  alertCard,
  alertEventCount,
  alertStatus,
  alertUrl,
  chooseFromMore,
  clickOpenWhatsApp,
  closeTestAlerts,
  holdRefresh,
  lastAction,
  legalGuardianOf,
  openAbsenceAlert,
  RESULTS_URL,
  seedStudent,
  setOptOut,
} from "./actions-helpers";
import { DEMO_ACADEMY_ID } from "./certificates-helpers";
import {
  card as cardByTitle,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  openAppMenu,
  signIn,
  supabaseAs,
  todayInAcademy,
  waitForHydration,
} from "./helpers";

// Sprint 08a — Ações e Resultados pela tela (plano 08, seção 9: A4, A5, A6 e A7 na tela; A8 na
// lista de prova). Roda no projeto "desktop"; o celular (375 px) fica em actions-mobile.spec.ts.
// Os avisos são criados no banco local para alunos do seed (actions-helpers.ts) e fechados no fim.

test.describe("Sprint 08a — Ações", () => {
  test.skip(({ isMobile }) => isMobile, "O celular roda em actions-mobile.spec.ts.");

  const optOutsToRestore: { table: "students" | "guardians"; id: string }[] = [];

  test.beforeEach(() => {
    holdRefresh();
  });

  test.afterEach(() => {
    closeTestAlerts();
    for (const { table, id } of optOutsToRestore.splice(0)) setOptOut(table, id, false);
  });

  test("menu: 'Ações' com o contador para todos; 'Resultados' só para dono e admin", async ({
    page,
  }) => {
    const student = seedStudent("adult");
    openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: DEMO_BASE });
    const nav = await openAppMenu(page);
    const actions = nav.getByRole("link", { name: /^Ações/ });
    await expect(actions).toBeVisible();
    // O contador entra no nome acessível ("Ações, 3 avisos em aberto").
    await expect(actions).toHaveAccessibleName(/Ações, \d+ avisos? em aberto/);
    await expect(nav.getByRole("link", { name: "Resultados" })).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, DEMO.instructor, DEMO_PASSWORD, { next: DEMO_BASE });
    const navInstructor = await openAppMenu(page);
    await expect(navInstructor.getByRole("link", { name: /^Ações/ })).toBeVisible();
    await expect(navInstructor.getByRole("link", { name: "Resultados" })).toHaveCount(0);
    // Quem não vê os Resultados recebe 404 de verdade (o layout decide antes do streaming).
    const response = await page.goto(RESULTS_URL);
    expect(response?.status()).toBe(404);
    await expectNotFound(page);
    expect((await page.goto(`${RESULTS_URL}/attendance_rate`))?.status()).toBe(404);
  });

  test("cada papel lê o que vê, e 'Todos' é a primeira pílula", async ({ page }) => {
    await signIn(page, DEMO.financial, DEMO_PASSWORD, { next: ACTIONS_URL });
    await expect(page.getByText("Você vê as mensalidades vencidas.")).toBeVisible();
    const pills = page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link");
    await expect(pills.first()).toHaveAccessibleName(/^Todos/);
    await expect(pills.first()).toHaveAttribute("aria-current", "page");

    await page.context().clearCookies();
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: ACTIONS_URL });
    await expect(
      page.getByText(
        "Você vê tudo, menos quem está pronto para avaliação (só o mestre e os aprovadores).",
      ),
    ).toBeVisible();
  });

  test("A7: 'Abrir WhatsApp' só conta depois do 'Sim, mandei'", async ({ page }) => {
    const student = seedStudent("adult");
    setOptOut("students", student.id, false);
    const id = openAbsenceAlert(student, { days: 9 });

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    await expect(page.getByRole("heading", { name: "Ações", level: 1 })).toBeVisible();
    const card = alertCard(page, id);
    await expect(card).toContainText(student.fullName);
    await expect(card).toContainText(/Não treina há \d+ dias\./);

    // Abriu e não mandou: nada registrado.
    await waitForHydration(card.getByRole("link", { name: /Abrir WhatsApp/ }));
    const url = await clickOpenWhatsApp(page, card);
    expect(url).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    // A mensagem pronta usa só o primeiro nome (minimização).
    const firstName = student.fullName.split(/\s+/)[0]!;
    expect(decodeURIComponent(url)).toContain(firstName);
    await expect(card.getByText("Mandou a mensagem?")).toBeVisible();
    // A pergunta volta se a aba recarregar antes da resposta (sessionStorage).
    await page.reload();
    await expect(alertCard(page, id).getByText("Mandou a mensagem?")).toBeVisible();
    await alertCard(page, id).getByRole("button", { name: "Não mandei" }).click();
    await expect(card.getByText("Mandou a mensagem?")).toHaveCount(0);
    expect(alertEventCount(id)).toBe(0);
    await page.reload();
    await expect(alertCard(page, id).getByText("Mandou a mensagem?")).toHaveCount(0);

    // Abriu e mandou: uma ação, por WhatsApp, com o resultado "Mensagem enviada".
    await waitForHydration(alertCard(page, id).getByRole("link", { name: /Abrir WhatsApp/ }));
    await clickOpenWhatsApp(page, alertCard(page, id));
    await alertCard(page, id).getByRole("button", { name: "Sim, mandei" }).click();
    // O contato não fecha o aviso: ele descansa 3 dias em "Lembrar depois", e a resposta fica à vista (Sprint 18).
    const reply = page.getByRole("region", { name: `Resposta do aviso: ${student.fullName}` });
    await expect(reply).toContainText(
      /Contato registrado\. O aviso volta em \d\d\/\d\d se nada mudar\./,
    );
    await expect(alertCard(page, id)).toHaveCount(0);
    await expect.poll(() => alertEventCount(id)).toBe(1);
    expect(lastAction(id)).toMatchObject({ channel: "whatsapp", outcome: "message_sent" });
    expect(alertStatus(id)).toBe("snoozed");

    // O cartão mostra o último contato, e o histórico diz o que aconteceu.
    await page.goto(`${ACTIONS_URL}?show=snoozed`);
    await expect(alertCard(page, id)).toContainText(/Último contato: hoje, WhatsApp/);
    await page.goto(alertUrl(id));
    await expect(cardByTitle(page, "Histórico")).toContainText("Mensagem enviada pelo WhatsApp.");
  });

  test("A5: registrar contato com canal, resultado e nota, e ver no histórico", async ({
    page,
  }) => {
    const student = seedStudent("adult");
    const id = openAbsenceAlert(student, { kind: "absence_long", days: 16 });

    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: ACTIONS_URL });
    const card = alertCard(page, id);
    await expect(card).toContainText("Pode estar deixando a academia");
    const open = card.getByRole("button", { name: `Registrar contato com ${student.fullName}` });
    await waitForHydration(open);
    await open.click();
    const form = card.getByRole("form", { name: `Registrar contato com ${student.fullName}` });
    await form.getByRole("radio", { name: "Telefone" }).check();
    await form.getByRole("radio", { name: "Não atendeu" }).check();
    await form.getByLabel("Nota curta (opcional)").fill("Liguei duas vezes à tarde.");
    await form.getByRole("button", { name: "Registrar contato" }).click();
    await expect.poll(() => alertEventCount(id)).toBe(1);
    expect(lastAction(id)).toEqual({
      channel: "phone",
      outcome: "no_answer",
      note: "Liguei duas vezes à tarde.",
    });

    // Registrado, o aviso sai da lista: um segundo toque não grava outro contato.
    const reply = page.getByRole("region", { name: `Resposta do aviso: ${student.fullName}` });
    await expect(reply).toContainText("Contato registrado.");
    await expect(card).toHaveCount(0);

    await page.goto(alertUrl(id));
    const history = cardByTitle(page, "Histórico");
    await expect(history).toContainText("Contato por Telefone: Não atendeu.");
    await expect(history).toContainText("Liguei duas vezes à tarde.");
  });

  test("A4: lembrar depois some da lista e aparece em 'Lembrar depois'", async ({ page }) => {
    const student = seedStudent("adult");
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    const card = alertCard(page, id);
    // À mostra, só o botão principal e "Registrar contato"; o resto fica no "Mais".
    await expect(card.getByRole("button", { name: /^Lembrar depois/ })).toHaveCount(0);
    await chooseFromMore(page, card, "Lembrar depois");
    const form = card.getByRole("form", { name: `Lembrar depois: ${student.fullName}` });
    await form.getByRole("radio", { name: /^Em 3 dias/ }).check();
    await form.getByRole("button", { name: "Lembrar depois" }).click();
    await expect(alertCard(page, id)).toHaveCount(0);
    expect(alertStatus(id)).toBe("snoozed");

    await page.getByRole("link", { name: /^Lembrar depois/ }).click();
    await expect(alertCard(page, id)).toContainText(/Lembrar em \d{2}\/\d{2}\/\d{4}/);
  });

  test("A4: dispensar pede o motivo, e 'Outro' pede a nota", async ({ page }) => {
    const student = seedStudent("adult");
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    const card = alertCard(page, id);
    await chooseFromMore(page, card, "Dispensar");
    const form = card.getByRole("form", { name: `Dispensar o aviso de ${student.fullName}` });

    // Sem motivo: não dispensa.
    await form.getByRole("button", { name: "Dispensar" }).click();
    await expect(form.getByText("Escolha o motivo.")).toBeVisible();
    // "Outro" sem nota: não dispensa.
    await form.getByRole("radio", { name: "Outro" }).check();
    await form.getByRole("button", { name: "Dispensar" }).click();
    await expect(form.getByText('Escreva o motivo em "Outro".')).toBeVisible();
    expect(alertStatus(id)).toBe("open");

    await form.getByRole("radio", { name: "Aluno avisou" }).check();
    await form.getByRole("button", { name: "Dispensar" }).click();
    await expect(alertCard(page, id)).toHaveCount(0);
    expect(alertStatus(id)).toBe("dismissed");
  });

  test("A7: 'Não contatar pelo app' na ficha tira o WhatsApp e o 'Ligar' do aviso", async ({
    page,
  }) => {
    const student = seedStudent("adult");
    setOptOut("students", student.id, false);
    optOutsToRestore.push({ table: "students", id: student.id });
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: `${DEMO_BASE}/students/${student.id}` });
    // O aviso aparece no topo da ficha.
    await expect(cardByTitle(page, "Avisos")).toContainText("Sem treinar");
    const box = page.getByRole("checkbox", { name: /Não contatar pelo app/ });
    await waitForHydration(box);
    await expect(box).not.toBeChecked();
    await box.check();
    await expect(page.getByText("Fale pessoalmente.")).toBeVisible();
    // A caixa muda na hora (otimista): espera o servidor confirmar antes de recarregar (sem isso, o
    // recarregar às vezes chegava antes da gravação; achado na verificação da 10c).
    await expect(page.getByText("Marcado: não quer receber mensagens.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("checkbox", { name: /Não contatar pelo app/ })).toBeChecked();

    await page.goto(ACTIONS_URL);
    const card = alertCard(page, id);
    await expect(card).toContainText("Pediu para não receber mensagens");
    await expect(card.getByRole("link", { name: /Abrir WhatsApp/ })).toHaveCount(0);
    await expect(card.getByRole("link", { name: /^Ligar/ })).toHaveCount(0);
    // Registrar o contato pessoalmente continua possível.
    await expect(
      card.getByRole("button", { name: `Registrar contato com ${student.fullName}` }),
    ).toBeVisible();
  });

  test("A7: aluno menor, a mensagem vai ao responsável legal", async ({ page }) => {
    const student = seedStudent("minor");
    const guardian = legalGuardianOf(student.id);
    setOptOut("students", student.id, false);
    setOptOut("guardians", guardian.id, false);
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    const card = alertCard(page, id);
    await expect(card).toContainText(
      `A mensagem vai para ${guardian.fullName}, responsável legal.`,
    );
    await expect(card.getByRole("link", { name: /Abrir WhatsApp/ })).toBeVisible();
    // O texto padrão fala com o responsável, sobre o aluno (UX-8).
    const href = (await card.getByRole("link", { name: /Abrir WhatsApp/ }).getAttribute("href"))!;
    const text = decodeURIComponent(new URL(href).searchParams.get("text") ?? "");
    expect(text).toContain(`Oi, ${guardian.fullName.split(/\s+/)[0]}!`);
    expect(text).toContain(`Sentimos falta de ${student.fullName.split(/\s+/)[0]} no treino`);

    // Responsável com "Não quer mensagens": sem WhatsApp, nem para o aluno.
    setOptOut("guardians", guardian.id, true);
    optOutsToRestore.push({ table: "guardians", id: guardian.id });
    await page.reload();
    await expect(alertCard(page, id).getByRole("link", { name: /Abrir WhatsApp/ })).toHaveCount(0);
  });

  test("A6: o financeiro não vê aviso de ausência (nem pelo endereço)", async ({ page }) => {
    const student = seedStudent("adult");
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.financial, DEMO_PASSWORD, { next: ACTIONS_URL });
    await expect(page.getByRole("heading", { name: "Ações", level: 1 })).toBeVisible();
    await expect(alertCard(page, id)).toHaveCount(0);
    await page.goto(alertUrl(id));
    await expectNotFound(page);
  });

  test("Configurações → Ações: o dono muda o prazo; o admin só lê", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTION_SETTINGS_URL });
    const field = page.getByLabel("Dias sem treinar", { exact: true }).first();
    await waitForHydration(field);
    const before = await field.inputValue();
    const next = before === "8" ? "7" : "8";
    await field.fill(next);
    await page.getByRole("button", { name: "Salvar prazos" }).click();
    await expect(page.getByText("Configuração salva.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Dias sem treinar", { exact: true }).first()).toHaveValue(next);
    // Devolve o prazo de antes.
    await page.getByLabel("Dias sem treinar", { exact: true }).first().fill(before);
    await page.getByRole("button", { name: "Salvar prazos" }).click();
    await expect(page.getByText("Configuração salva.")).toBeVisible();

    // A prévia da mensagem muda enquanto o dono digita, com dados de exemplo.
    const message = page.getByRole("form", { name: "Mensagem: Sem treinar" });
    await message
      .getByLabel("Texto da mensagem")
      .fill("Oi, {nome}! Sentimos sua falta na {academia}.");
    await expect(page.getByText("Oi, Bruno! Sentimos sua falta na Academia Demo.")).toBeVisible();
    // Campo que o modelo não aceita: aviso na hora, sem salvar.
    await message.getByLabel("Texto da mensagem").fill("Oi, {cpf}!");
    await expect(message.getByText(/Campo desconhecido: \{cpf\}/)).toBeVisible();
    await expect(message.getByRole("button", { name: "Salvar mensagem" })).toBeDisabled();

    await page.context().clearCookies();
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: ACTION_SETTINGS_URL });
    await expect(page.getByRole("heading", { name: "Ações: prazos e mensagens" })).toBeVisible();
    await expect(page.getByText("Só o dono muda.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar prazos" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Salvar mensagem" })).toHaveCount(0);
  });
});

test.describe("Sprint 08a — Resultados", () => {
  test.skip(({ isMobile }) => isMobile, "O celular roda em actions-mobile.spec.ts.");

  test("A8: cada número com definição e período, e a lista de prova que bate com ele", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: RESULTS_URL });
    await expect(page.getByRole("heading", { name: "Resultados", level: 1 })).toBeVisible();
    const attendance = page.getByRole("region", { name: "Frequência" });
    await expect(attendance).toContainText("Como é calculado");
    await expect(attendance).toContainText("Período");
    await expect(attendance).toContainText("Fonte");
    // Reengajamento e recebido após lembrete dizem que é observação, não causa.
    await expect(page.getByRole("region", { name: "Reengajamento" })).toContainText(
      "Observação, não causa",
    );
    // Uma vez só por cartão (e nenhuma solta no pé da página).
    await expect(page.locator("main").getByText(/^Observação, não causa/)).toHaveCount(2);
    // O mês de hoje está em andamento.
    await expect(
      page.getByText("Mês em andamento: os números mudam até o último dia."),
    ).toBeVisible();
    // Nenhuma menção a "piloto".
    await expect(page.locator("main")).not.toContainText(/piloto/i);

    await attendance.getByRole("link", { name: "Ver os registros de Frequência" }).click();
    await expect(page.getByRole("heading", { name: "Frequência", level: 1 })).toBeVisible();
    const rows = cardByTitle(page, "Os registros");
    await expect(rows).toBeVisible();
    // A contagem da lista é o denominador do cartão ("12 presenças de 30 presenças e faltas"). O
    // texto vem do cabeçalho, que existe com e sem registro no mês (no dia 1º ainda não houve aula).
    const detail = (await page.locator('[data-slot="page-header"]').textContent()) ?? "";
    const denominator = /de ([\d.]+) (?:presenças e faltas|presença ou falta)/.exec(detail)?.[1];
    if (denominator) {
      await expect(rows).toContainText(
        `${denominator} ${denominator === "1" ? "registro" : "registros"}`,
      );
    } else {
      await expect(rows).toContainText("Nenhum registro no mês.");
    }
  });

  test("lista de prova longa abre em páginas, e a conta continua sendo a do mês inteiro", async ({
    page,
  }) => {
    // A chamada da demonstração cobre as últimas semanas: perto do dia 1º, a maior parte está no
    // mês passado. Vale o mês com mais registros.
    const owner = await supabaseAs(DEMO.owner);
    const current = competenceOf(todayInAcademy());
    const months = await Promise.all(
      [current, addMonths(current, -1)].map(async (month) => {
        const { count, error } = await owner.rpc(
          "academy_results_rows",
          { p_academy_id: DEMO_ACADEMY_ID, p_month: month, p_metric: "attendance_rate" },
          { count: "exact", head: true },
        );
        expect(error, error?.message).toBeNull();
        return { month: month.slice(0, 7), records: count ?? 0 };
      }),
    );
    const { month, records } = months.sort((a, b) => b.records - a.records)[0]!;
    expect(records).toBeGreaterThan(50);
    const lastPage = Math.ceil(records / 50);
    const url = `${RESULTS_URL}/attendance_rate?month=${month}`;
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: url });
    const rows = cardByTitle(page, "Os registros");
    const pager = page.getByRole("navigation", { name: "Paginação" });
    const position = (n: number) => pager.getByText(`Página ${n} de ${lastPage}`, { exact: true });
    await expect(position(1)).toBeVisible();
    await expect(pager.getByRole("link", { name: "Anterior" })).toHaveCount(0);
    const summary = `${records.toLocaleString("pt-BR")} registros, `;
    await expect(rows).toContainText(summary);

    await pager.getByRole("link", { name: "Próxima" }).click();
    await expect(position(2)).toBeVisible();
    await expect(page).toHaveURL(/[?&]page=2/);
    // A frase do alto soma o mês inteiro, e não a página.
    await expect(rows).toContainText(summary);

    // Página que não existe (link antigo): a última que existe.
    await page.goto(`${url}&page=999`);
    await expect(position(lastPage)).toBeVisible();
    await expect(pager.getByRole("link", { name: "Próxima" })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`[?&]page=${lastPage}$`));
  });

  test("mês: anterior e seguinte, sem futuro", async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: RESULTS_URL });
    const nav = page.getByRole("navigation", { name: "Escolher o mês" });
    // No mês de hoje só há o anterior (o futuro não tem número).
    await expect(nav.getByRole("link")).toHaveCount(1);
    await nav.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/results\?month=\d{4}-\d{2}/);
    await expect(nav.getByRole("link")).toHaveCount(2);
  });
});
