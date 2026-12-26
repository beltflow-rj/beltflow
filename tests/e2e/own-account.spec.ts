import type { BrowserContext, Locator, Page } from "@playwright/test";

import { competenceOf } from "@/lib/finance/domain";

import { createStudent, loginAs, studentUrl } from "./finance-helpers";
import { expect, test } from "./fixtures";
import {
  card,
  PASSWORD,
  signIn,
  signOut,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addMember,
  attendanceUrl,
  createRollAcademy,
  daysAgo,
  gridClass,
  type RollAcademy,
  sessionsOn,
  startedLongAgo,
} from "./missed-rolls-helpers";
import {
  createRollAcademy as createClassAcademy,
  markButton,
  openRollToday,
  recordedMarks,
  rollNetwork,
  rollRow,
} from "./roll-helpers";

// Sprint 18a — cada um com a sua conta. O aparelho fica na recepção: o dono abre a tela, outra pessoa entra com a conta
// dela noutra aba, e o dono volta à primeira. Nada pode sair no nome da outra. Quem confere é o banco. Academias
// descartáveis, com dados sintéticos; no computador, no celular e no Safari.

const none = null as unknown as string;
const noNumber = null as unknown as number;
const refusal = (undone: string) =>
  `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`;

test.setTimeout(180_000);

/** Outra pessoa entra com a própria conta, noutra aba deste aparelho. */
async function enterElsewhere(context: BrowserContext, email: string) {
  await context.clearCookies();
  const other = await context.newPage();
  await signIn(other, email, PASSWORD);
  await other.close();
}

/** "Entrar de novo" com a conta do dono: a página volta para onde estava. */
async function signInAgain(page: Page, email: string) {
  const { pathname, search } = new URL(page.url());
  await page.getByRole("link", { name: "Entrar de novo" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL((url) => url.pathname === pathname && url.search === search);
}

const idOf = async (email: string) =>
  (await (await supabaseAs(email, PASSWORD)).auth.getUser()).data.user!.id;

/** Alunos com plano e a mensalidade deste mês. */
async function charged({ owner, academyId }: RollAcademy, names: string[]) {
  const plan = await owner.rpc("save_membership_plan", {
    ...{ p_academy_id: academyId, p_plan_id: none, p_name: "Mensal" },
    ...{ p_amount_cents: 15000, p_description: none },
  });
  const ids: string[] = [];
  for (const name of names) {
    const { id } = await createStudent(owner, name, { academyId, track: false });
    const { error } = await owner.rpc("subscribe_student", {
      ...{ p_student_id: id, p_plan_id: plan.data!, p_starts_on: competenceOf(todayInAcademy()) },
      ...{ p_discount_kind: "none" as const, p_discount_value: noNumber, p_due_day: noNumber },
      p_notes: none,
    });
    expect(error, error?.message).toBeNull();
    ids.push(id);
  }
  const { error } = await owner.rpc("generate_invoices", {
    p_academy_id: academyId,
    p_competence: competenceOf(todayInAcademy()),
  });
  expect(error, error?.message).toBeNull();
  return ids;
}

test("dinheiro: registrar, estornar, cancelar e vários pagamentos nunca saem no nome de quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  const [theo] = await charged(academy, [`Theo ${id}`, `Bia ${id}`]);
  const ownerId = await idOf(academy.ownerEmail);
  const payments = async () =>
    (
      await academy.owner
        .from("payments")
        .select("recorded_by, reversed_by, reference")
        .eq("academy_id", academy.academyId)
    ).data!;
  const cancelled = async () =>
    (
      await academy.owner
        .from("invoices")
        .select("id")
        .eq("academy_id", academy.academyId)
        .eq("status", "cancelled")
    ).data!;

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(studentUrl(theo!, `/app/${academy.slug}`));
  const open = page.getByRole("button", { name: /^Registrar pagamento de/ });
  await waitForHydration(open);
  await open.click();
  const form = page.getByRole("form", { name: /^Registrar pagamento de/ });
  await form.getByLabel("Referência (opcional)").fill("Recibo 3");

  await enterElsewhere(context, financial);
  const send = form.getByRole("button", { name: "Registrar pagamento" });
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  await expect(form.getByLabel("Referência (opcional)")).toHaveValue("Recibo 3");
  // Fechar atualiza a página com a sessão da outra conta: a aba continua sendo de quem a abriu.
  await form.getByRole("button", { name: "Voltar" }).click();
  await expect(page.locator("body")).toContainText("Equipe financial");
  await open.click();
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  expect(await payments()).toEqual([]);

  await signInAgain(page, academy.ownerEmail);
  await waitForHydration(open);
  await open.click();
  await form.getByLabel("Referência (opcional)").fill("Recibo 3");
  await send.click();
  await expect(page.getByText("Pagamento registrado.")).toBeVisible();
  const paid = { recorded_by: ownerId, reversed_by: null, reference: "Recibo 3" };
  expect(await payments()).toEqual([paid]);

  // Estornar.
  await page.getByRole("button", { name: /^Estornar pagamento de/ }).click();
  const reversal = page.getByRole("form", { name: /^Estornar pagamento de/ });
  await reversal.getByLabel("Motivo do estorno").fill("Lançado duas vezes");
  await enterElsewhere(context, financial);
  await reversal.getByRole("button", { name: "Confirmar estorno" }).click();
  await expect(reversal.getByText(refusal("o pagamento não foi estornado"))).toBeVisible();
  await expect(reversal.getByLabel("Motivo do estorno")).toHaveValue("Lançado duas vezes");
  expect(await payments()).toEqual([paid]);
  await signInAgain(page, academy.ownerEmail);

  // Cancelar mensalidade, na lista do mês.
  await page.goto(`/app/${academy.slug}/finance?status=pending&q=bia`);
  const cancel = page.getByRole("button", {
    name: new RegExp(`^Cancelar mensalidade.*Bia ${id}`),
  });
  await waitForHydration(cancel);
  await cancel.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Motivo").fill("Trancou a matrícula");
  await enterElsewhere(context, financial);
  await sheet.getByRole("button", { name: "Cancelar mensalidade" }).click();
  await expect(sheet.getByText(refusal("a mensalidade não foi cancelada"))).toBeVisible();
  expect(await cancelled()).toEqual([]);
  // Volta com a busca e o filtro de antes.
  await signInAgain(page, academy.ownerEmail);
  await expect(page.getByLabel(/^Buscar pelo aluno/)).toHaveValue("bia");

  // Vários de uma vez: as marcas continuam depois de entrar de novo.
  await page.goto(`/app/${academy.slug}/finance/payments`);
  const review = page.getByRole("button", { name: "Conferir" });
  await waitForHydration(review);
  await page.getByRole("checkbox", { name: new RegExp(`Bia ${id}`) }).check();
  await page.getByLabel("Data do pagamento").fill(todayInAcademy());
  await enterElsewhere(context, financial);
  await review.click();
  await sheet.getByRole("button", { name: "Registrar 1 pagamento" }).click();
  await expect(page.getByText(refusal("os pagamentos não foram registrados"))).toBeVisible();
  expect(await payments()).toEqual([paid]);
  await signInAgain(page, academy.ownerEmail);
  await expect(page.getByText("Suas marcas de antes continuam aqui.")).toBeVisible();
  await review.click();
  await sheet.getByRole("button", { name: "Registrar 1 pagamento" }).click();
  await expect(page.getByText(/^1 pagamento registrado/)).toBeVisible();
  expect((await payments()).map((p) => p.recorded_by)).toEqual([ownerId, ownerId]);
});

test("planos: ligar, encerrar, anular, gerar, salvar e arquivar nunca saem no nome de quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  const base = `/app/${academy.slug}`;
  await charged(academy, [`Theo ${id}`]);
  const { id: bia } = await createStudent(academy.owner, `Bia ${id}`, {
    ...{ academyId: academy.academyId, track: false },
  });
  // Ligado depois de o mês ser gerado: dá para anular, e há o que gerar.
  const { id: caio } = await createStudent(academy.owner, `Caio ${id}`, {
    ...{ academyId: academy.academyId, track: false },
  });
  const mensal = await academy.owner
    .from("membership_plans")
    .select("id")
    .eq("academy_id", academy.academyId)
    .single();
  const linked = await academy.owner.rpc("subscribe_student", {
    ...{ p_student_id: caio, p_plan_id: mensal.data!.id, p_starts_on: todayInAcademy() },
    ...{ p_discount_kind: "none" as const, p_discount_value: noNumber, p_due_day: noNumber },
    p_notes: none,
  });
  expect(linked.error, linked.error?.message).toBeNull();
  // Um plano sem ninguém, para arquivar.
  const spare = await academy.owner.rpc("save_membership_plan", {
    ...{ p_academy_id: academy.academyId, p_plan_id: none, p_name: "Avulso" },
    ...{ p_amount_cents: 5000, p_description: none },
  });
  expect(spare.error, spare.error?.message).toBeNull();
  const rows = async () => {
    const of = <T>({ data }: { data: T }) => data;
    const [plans, subscriptions, invoices, settings] = await Promise.all([
      academy.owner.from("membership_plans").select("*").eq("academy_id", academy.academyId),
      academy.owner
        .from("student_subscriptions")
        .select("*")
        .eq("academy_id", academy.academyId)
        .order("id"),
      academy.owner.from("invoices").select("id").eq("academy_id", academy.academyId).order("id"),
      academy.owner.from("academy_settings").select("*").eq("academy_id", academy.academyId),
    ]);
    return [of(plans), of(subscriptions), of(invoices), of(settings)];
  };
  const before = await rows();
  const visit = async (path: string, ready: Locator) => {
    await context.clearCookies();
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(path);
    await waitForHydration(ready);
    await enterElsewhere(context, financial);
  };
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const form = (name: string | RegExp) => page.getByRole("form", { name });

  await visit(studentUrl(bia, base), button("Ligar a um plano"));
  await button("Ligar a um plano").click();
  await form("Ligar a um plano").getByLabel("Plano").selectOption({ index: 1 });
  await form("Ligar a um plano").getByLabel("Observações (opcional)").fill("Irmã do Theo");
  await form("Ligar a um plano").getByRole("button", { name: "Ligar ao plano" }).click();
  await expect(page.getByText(refusal("o plano do aluno não foi salvo"))).toBeVisible();
  await expect(page.getByLabel("Observações (opcional)")).toHaveValue("Irmã do Theo");
  await expect(page.getByLabel("Plano", { exact: true })).not.toHaveValue("");

  await visit(studentUrl(caio, base), button("Encerrar plano"));
  await button("Encerrar plano").click();
  await form("Encerrar plano").getByLabel("Último dia do plano").fill(todayInAcademy());
  await button("Confirmar encerramento").click();
  await expect(page.getByText(refusal("o plano do aluno não foi encerrado"))).toBeVisible();
  await form("Encerrar plano").getByRole("button", { name: "Cancelar" }).click();
  await button("Anular ligação: Mensal").click();
  await page.getByLabel("Motivo da anulação").fill("Ligado no aluno errado");
  await button("Confirmar anulação").click();
  await expect(page.getByText(refusal("a ligação não foi anulada"))).toBeVisible();
  await expect(page.getByLabel("Motivo da anulação")).toHaveValue("Ligado no aluno errado");

  await visit(`${base}/finance`, button(/^Gerar mensalidades de/));
  await button(/^Gerar mensalidades de/).click();
  await button("Confirmar geração").click();
  await expect(page.getByText(refusal("as mensalidades não foram geradas"))).toBeVisible();

  await visit(`${base}/finance/plans/${spare.data}`, button("Salvar plano"));
  await page.getByLabel("Valor mensal (R$)").fill("60,00");
  await button("Salvar plano").click();
  await expect(page.getByText(refusal("o plano não foi salvo"))).toBeVisible();
  await expect(page.getByLabel("Valor mensal (R$)")).toHaveValue("60,00");

  await visit(`${base}/finance/plans`, button("Arquivar o plano Avulso"));
  await button("Arquivar o plano Avulso").click();
  await button("Confirmar arquivamento").click();
  await expect(page.getByText(refusal("o plano não foi arquivado"))).toBeVisible();
  await page.getByLabel("Dia de vencimento padrão").fill("7");
  await button("Salvar vencimento").click();
  await expect(page.getByText(refusal("o vencimento padrão não foi salvo"))).toBeVisible();
  await expect(page.getByLabel("Dia de vencimento padrão")).toHaveValue("7");
  expect(await rows()).toEqual(before);

  // A conta que abriu a tela continua gravando.
  await context.clearCookies();
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`${base}/finance/plans`);
  await waitForHydration(button("Salvar vencimento"));
  await page.getByLabel("Dia de vencimento padrão").fill("7");
  await button("Salvar vencimento").click();
  await expect(page.getByText("Vencimento padrão salvo.")).toBeVisible();
});

test("vários pagamentos: as marcas de quem abriu a aba não somem, nem passam para quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  await charged(academy, [`Theo ${id}`, `Bia ${id}`]);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/finance/payments`);
  const box = page.getByRole("checkbox", { name: new RegExp(`Bia ${id}`) });
  await waitForHydration(page.getByRole("button", { name: "Conferir" }));
  await box.check();
  await page.getByRole("main").getByRole("link", { name: "Financeiro", exact: true }).click();
  await expect(page).toHaveURL(/\/finance$/);
  await enterElsewhere(context, financial);
  await page.getByRole("link", { name: "Registrar vários pagamentos" }).click();
  await expect(page.getByText("Suas marcas de antes continuam aqui.")).toBeVisible();
  await expect(box).toBeChecked();
  // Quem entrou depois abre a tela dele: sem marca nenhuma.
  await page.reload();
  await waitForHydration(page.getByRole("button", { name: "Conferir" }));
  await expect(box).not.toBeChecked();
});

test("chamada: abrir, aula extra e Não houve aula nunca saem no nome de quem entrou depois", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const instructor = await addMember(academy, "instructor");
  const other = await createRollAcademy(`${id}b`);
  const kids = await gridClass(academy, `Infantil ${id}`, { 0: "00:10", 1: "07:00" });
  await startedLongAgo(academy, kids);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const missed = page
    .getByRole("region", { name: "Aulas sem chamada" })
    .getByRole("listitem")
    .filter({ has: page.locator(`[name="sessionDate"][value="${daysAgo(1)}"]`) });
  const skip = missed.getByRole("button", { name: /^Não houve aula/ });
  await waitForHydration(skip);
  await skip.click();
  await missed.getByLabel("Motivo").fill("Chuva forte");
  await enterElsewhere(context, instructor);
  await missed.getByRole("button", { name: "Confirmar que não houve" }).click();
  await expect(missed.getByText(refusal("nada foi registrado"))).toBeVisible();
  await expect(missed.getByLabel("Motivo")).toHaveValue("Chuva forte");
  await missed.getByRole("button", { name: "Voltar" }).click();
  await missed.getByRole("button", { name: /^Abrir chamada/ }).click();
  await expect(missed.getByText(refusal("a chamada não foi aberta"))).toBeVisible();
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([]);

  // Aula extra, agora com a sessão de quem é de outra academia: a tela não some.
  await enterElsewhere(context, other.ownerEmail);
  const extra = card(page, "Aula extra");
  await extra.getByLabel("Turma").selectOption({ label: `Infantil ${id}` });
  await extra.getByLabel("Horário").fill("00:05");
  await extra.getByRole("button", { name: "Abrir aula extra" }).click();
  await expect(extra.getByText(refusal("a chamada não foi aberta"))).toBeVisible();
  await expect(extra.getByLabel("Horário")).toHaveValue("00:05");
  expect(await sessionsOn(academy.owner, kids, 0)).toEqual([]);

  // Quem abriu entra de novo, e a chamada abre no nome dele.
  await extra.getByRole("link", { name: "Entrar de novo" }).click();
  await page.getByLabel("E-mail").fill(academy.ownerEmail);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(`${attendanceUrl(academy.slug)}$`));
  await missed.getByRole("button", { name: /^Abrir chamada/ }).click();
  await expect(page).toHaveURL(/\/attendance\/[0-9a-f-]{36}/);
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "open", cancel_reason: null },
  ]);
});

test("chamada já aberta: nada sai no nome de quem entrou depois, e as marcações de quem abriu a aba não somem", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createClassAcademy(id);
  const instructor = await addMember(academy, "instructor");
  const ownerId = await idOf(academy.ownerEmail);
  await createStudent(academy.owner, `Theo ${id}`, { academyId: academy.academyId, track: false });
  const roll = await openRollToday(academy, "00:01");
  const parked = await openRollToday(academy, "00:02");
  const cancelled = await openRollToday(academy, "00:03");
  const { error } = await academy.owner.rpc("cancel_session", {
    ...{ p_session_id: cancelled.sessionId, p_reason: "Chuva forte (fictícia)" },
  });
  expect(error, error?.message).toBeNull();
  const session = async (sessionId: string) =>
    (
      await academy.owner
        .from("class_sessions")
        .select("status, closed_by, instructor_id")
        .eq("id", sessionId)
        .single()
    ).data;
  const recorders = async (sessionId: string) => {
    const { data } = await academy.owner
      .from("attendance")
      .select("recorded_by")
      .eq("session_id", sessionId);
    return [...new Set(data!.map((mark) => mark.recorded_by))];
  };
  const list = page.getByRole("main").getByRole("link", { name: "Frequência", exact: true });
  /** Abre a aula pela tela Frequência, sem recarregar a página: a aba continua sendo de quem a abriu. */
  async function openFromList({ path }: { path: string }) {
    const link = page.locator(`main a[href="${path}"]`).first();
    await waitForHydration(link);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
  page.on("dialog", (dialog) => void dialog.accept());

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  // Uma marcação do dono fica parada, sem sinal, noutra chamada.
  const network = await rollNetwork(page, parked.path);
  await openFromList(parked);
  await waitForHydration(markButton(page, "Bia", "Presente"));
  network.set("down");
  await markButton(page, "Bia", "Presente").click();
  await expect(rollRow(page, "Bia").getByText("Sem confirmação: Presente.")).toBeVisible();
  await list.click();
  const notice = page.getByRole("alert").filter({ hasText: "Chamada de Adulto Noite" });
  await expect(notice).toContainText("Presença de Bia Sinal (fictício)");

  // O professor entra noutra aba, e só então o dono abre a chamada: a página já vem com a sessão do professor.
  // Ao sair da chamada, a lista se atualiza: se isso cruza com a troca de conta, esta aba vai para a tela de entrar.
  await page.waitForLoadState("networkidle");
  await enterElsewhere(context, instructor);
  await openFromList(roll);
  await expect(notice).toContainText("Presença de Bia Sinal (fictício)");

  await page.getByRole("button", { name: "Trocar professor" }).click();
  await page.getByRole("button", { name: "Salvar professor" }).click();
  await expect(page.getByText(refusal("o professor não foi trocado"))).toBeVisible();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await page.getByRole("button", { name: "Cancelar aula" }).click();
  await page.getByLabel("Motivo do cancelamento").fill("Chuva forte (fictícia)");
  await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(page.getByText(refusal("a aula não foi cancelada"))).toBeVisible();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  // Sem nenhuma marcação na tela, quem recusa fechar é o servidor.
  await page.getByRole("button", { name: "Fechar chamada" }).click();
  await page.getByRole("button", { name: "Confirmar e fechar" }).click();
  await expect(page.getByText(refusal("a chamada não foi fechada"))).toBeVisible();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();

  await markButton(page, "Ana", "Presente").click();
  await expect(page.getByText(/^1 marcação não foi salva\. Outra conta entrou/)).toBeVisible();
  await page.getByRole("button", { name: "Incluir avulso" }).click();
  await page.getByLabel("Buscar aluno para incluir como avulso").fill(`Theo ${id}`);
  await page.getByRole("button", { name: new RegExp(`^Theo ${id}`) }).click();
  await expect(page.getByText(/^2 marcações não foram salvas\. Outra conta entrou/)).toBeVisible();
  await page.getByRole("button", { name: /^Marcar (todos|restantes)/ }).click();
  await expect(page.getByText(/^9 marcações não foram salvas\. Outra conta entrou/)).toBeVisible();
  expect(await recordedMarks(academy, roll.sessionId)).toEqual({});
  expect(await session(roll.sessionId)).toEqual({
    ...{ status: "open", closed_by: null, instructor_id: null },
  });

  // Voltar à chamada com a marcação parada: ela continua na linha, e não sai no nome do professor.
  network.set("up");
  await notice.getByRole("link", { name: /^Voltar para a chamada/ }).click();
  await expect(page).toHaveURL(new RegExp(`${parked.path}$`));
  await expect(rollRow(page, "Bia").getByText("Sem confirmação: Presente.")).toBeVisible();
  await expect(
    page.getByText(/^1 marcação está sem confirmação\. Outra conta entrou/),
  ).toBeVisible();
  expect(await recordedMarks(academy, parked.sessionId)).toEqual({});

  // Aula cancelada: reabrir passa pela mesma conferência.
  await list.click();
  await openFromList(cancelled);
  await page.getByRole("button", { name: "Reabrir aula" }).click();
  await page.getByRole("button", { name: "Confirmar e reabrir" }).click();
  await expect(page.getByText(refusal("a aula não foi reaberta"))).toBeVisible();
  expect((await session(cancelled.sessionId))?.status).toBe("cancelled");

  // De volta à própria conta: a marcação parada sai sozinha, no nome do dono.
  await signInAgain(page, academy.ownerEmail);
  await page.goto(parked.path);
  await expect.poll(() => recordedMarks(academy, parked.sessionId)).toEqual({ Bia: "present" });
  expect(await recorders(parked.sessionId)).toEqual([ownerId]);
});

test("sair e entrar com outra conta na mesma aba: a chamada é de quem entrou, e nada é recusado", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createClassAcademy(id);
  const instructor = await addMember(academy, "instructor");
  const { sessionId, path } = await openRollToday(academy, "00:01");
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(path);
  await waitForHydration(markButton(page, "Ana", "Presente"));
  await signOut(page);
  await page.getByLabel("E-mail").fill(instructor);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto(attendanceUrl(academy.slug));
  const link = page.locator(`main a[href="${path}"]`).first();
  await waitForHydration(link);
  await link.click();
  await markButton(page, "Ana", "Presente").click();
  await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Fechar chamada" }).click();
  await page.getByRole("button", { name: "Confirmar e fechar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
  const { data } = await academy.owner
    .from("class_sessions")
    .select("status, closed_by")
    .eq("id", sessionId)
    .single();
  expect(data).toEqual({ status: "closed", closed_by: await idOf(instructor) });
});

test("quem entrou depois e quer usar o aparelho também sai por Entrar de novo", async ({
  page,
  context,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const financial = await addMember(academy, "financial");
  const [theo] = await charged(academy, [`Theo ${id}`]);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(studentUrl(theo!, `/app/${academy.slug}`));
  const open = page.getByRole("button", { name: /^Registrar pagamento de/ });
  await waitForHydration(open);
  await enterElsewhere(context, financial);
  await open.click();
  const form = page.getByRole("form", { name: /^Registrar pagamento de/ });
  const send = form.getByRole("button", { name: "Registrar pagamento" });
  await send.click();
  await expect(form.getByText(refusal("o pagamento não foi registrado"))).toBeVisible();
  await signInAgain(page, financial);
  await waitForHydration(open);
  await open.click();
  await send.click();
  await expect(page.getByText("Pagamento registrado.")).toBeVisible();
  const { data } = await academy.owner
    .from("payments")
    .select("recorded_by")
    .eq("academy_id", academy.academyId);
  expect(data).toEqual([{ recorded_by: await idOf(financial) }]);
});
