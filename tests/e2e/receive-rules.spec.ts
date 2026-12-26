import { expect, test } from "./fixtures";
import { getConfirmationLink, PASSWORD, supabaseAnon, supabaseAs } from "./helpers";
import {
  invoiceOf,
  lastMonth,
  month,
  none,
  payments,
  rawApi,
  scene,
  setMark,
  today,
} from "./receive-helpers";
import { psql, psqlLater } from "./site-helpers";

// Sprint 19c, revisão de segurança: as regras de quem recebe, pela API, como quem não usa a tela. O pgTAP não vê o que a
// API acrescenta em volta da função (conversão, filtro, cabeçalho), nem duas requisições ao mesmo tempo.

test.setTimeout(180_000);

const HOLDING = `select count(*) from pg_stat_activity
  where query like '%select pg_sleep(4)%' and wait_event = 'PgSleep' and pid <> pg_backend_pid()`;
const OBJECT = { Accept: "application/vnd.pgrst.object+json" };

/** O que faz a requisição falhar depois de a função responder, ou tenta. */
const TRICKS: [string, string, Record<string, string>?][] = [
  ["normal", ""],
  ["conversão da resposta inteira", "?select=pgrst_scalar::int"],
  ["conversão de uma coluna", "?select=student_name::int"],
  ["conversão, um objeto só", "?select=student_name::int", OBJECT],
  ["conversão com o nome da função", "?select=find_open_invoices::int"],
  ["filtro", "?pgrst_scalar->0->>balance_cents=gte.1"],
  ["filtro e conversão", "?select=pgrst_scalar::int&pgrst_scalar->0->>balance_cents=gte.1"],
  ["expressão regular que não existe", "?pgrst_scalar->0->>student_name=match.%5B"],
  ["um objeto só", "", OBJECT],
  ["página que não existe", "?offset=50", { Prefer: "count=exact" }],
  ["faixa que não existe", "", { Prefer: "count=exact", Range: "50-60" }],
  ["tx=rollback", "", { Prefer: "tx=rollback" }],
  ["max-affected", "", { Prefer: "handling=strict, max-affected=0" }],
  ["plano da consulta", "", { Accept: "application/vnd.pgrst.plan+json; options=analyze" }],
  ["fuso que não existe", "", { Prefer: "handling=strict, timezone=X/Y" }],
  ["csv", "", { Accept: "text/csv" }],
];

test("limite de buscas: nenhuma requisição que falha de propósito mostra dado sem contar", async () => {
  const { academy, teacher, ana } = await scene(true);
  const api = await rawApi(teacher);
  const teacherId = (await (await supabaseAs(teacher, PASSWORD)).auth.getUser()).data.user!.id;
  const counted = () =>
    Number(
      psql(
        `select coalesce(sum(count), 0) from private.action_rate_limits
          where bucket = 'open_invoice_search' and key = '${teacherId}'`,
      ),
    );
  const query = { p_academy_id: academy.academyId, p_student_id: ana.id };
  const uuid = /[0-9a-f]{8}-[0-9a-f-]{27}/;

  for (const [name, params, headers] of TRICKS) {
    // A primeira chamada: ou contou, ou não deu senha. E nunca diz nada de quem foi procurado.
    let before = counted();
    const start = await api("start_invoice_search", query, params, headers);
    const ticket = uuid.exec(start.text)?.[0];
    if (ticket) expect(counted(), `${name}: a senha contou`).toBe(before + 1);
    // Filtrada pela API: a contagem ficou, e a resposta veio vazia.
    else if (start.status === 200) expect(start.text.trim(), name).toMatch(/^null|^$/);
    expect(start.text, name).not.toMatch(/Anabela|11000|balance_cents/);

    // A segunda, com a senha: falhando ou não, a busca já contou.
    before = counted();
    const good = await api("start_invoice_search", query);
    expect(good.status, name).toBe(200);
    await api("find_open_invoices", { p_ticket: JSON.parse(good.text), ...query }, params, headers);
    expect(counted(), `${name}: contou, mesmo com erro`).toBe(before + 1);

    // Sem senha gravada, a resposta é uma só, com o filtro verdadeiro ou falso.
    const without = await api(
      "find_open_invoices",
      { p_ticket: ticket ? crypto.randomUUID() : null, ...query },
      params,
      headers,
    );
    expect(without.status, name).toBeGreaterThanOrEqual(400);
    expect(without.text, name).not.toMatch(/Anabela|11000/);
  }

  // O ataque da revisão: descobrir o valor em 21 perguntas de sim ou não. Agora, cada pergunta sem senha é igual.
  const answers = new Set<string>();
  for (const cents of [1, 11000, 11001, 1 << 20])
    answers.add(
      (
        await api(
          "find_open_invoices",
          { p_ticket: crypto.randomUUID(), ...query },
          `?select=pgrst_scalar::int&pgrst_scalar->0->>balance_cents=gte.${cents}`,
        )
      ).text,
    );
  expect([...answers]).toHaveLength(1);
  expect([...answers][0]).toContain("invoice_search_expired");

  // No limite, nenhuma senha sai, de nenhum jeito, e o dono vê no Histórico.
  psql(
    `update private.action_rate_limits set count = 119
      where bucket = 'open_invoice_search' and key = '${teacherId}'`,
  );
  expect((await api("start_invoice_search", query)).status).toBe(200);
  for (const [name, params, headers] of TRICKS) {
    const refused = await api("start_invoice_search", query, params, headers);
    expect(uuid.test(refused.text), name).toBe(false);
  }
  expect(counted()).toBe(120);
  const { data: feed } = await academy.owner.rpc("audit_feed", { p_academy_id: academy.academyId });
  expect(
    feed!.filter((f) => f.entity === "invoice_searches").map((f) => [f.title, f.actor_id]),
  ).toEqual([["chegou ao limite de buscas de mensalidade por hora", teacherId]]);
});

test("Recebi hoje e o recibo: filtro e conversão só alcançam o que ele registrou", async () => {
  const { academy, teacher, ana } = await scene(true);
  const invoice = psql(
    `select id from public.invoices where student_id = '${ana.id}' and competence = '${month}'`,
  );
  const { data: payment } = await academy.owner.rpc("record_payment", {
    ...{ p_invoice_id: invoice, p_amount_cents: 11000, p_paid_on: today },
    ...{ p_method: "pix" as const, p_reference: none },
  });
  const api = await rawApi(teacher);
  const seen = async (fn: string, body: Record<string, unknown>) => {
    const replies = new Set<string>();
    for (const cents of [1, 11000, 11001])
      for (const params of [
        `?amount_cents=gte.${cents}`,
        `?select=student_name::int&amount_cents=gte.${cents}`,
      ])
        for (const headers of [{}, OBJECT] as Record<string, string>[]) {
          const reply = await api(fn, body, params, headers);
          expect(reply.text, `${fn} ${params}`).not.toMatch(/Anabela|11000/);
          if (headers === OBJECT) continue;
          replies.add(reply.text);
        }
    return [...replies];
  };
  // O pagamento é do dono: para o professor, verdadeiro e falso têm a mesma resposta.
  expect(
    await seen("my_received_payments", { p_academy_id: academy.academyId, p_on: today }),
  ).toEqual(["[]"]);
  const receipt = await seen("my_payment_receipt", { p_payment_id: payment });
  expect(receipt).toHaveLength(1);
  expect(receipt[0]).toContain("not_found");
});

test("a marca tirada com o envio na fila da mensalidade: nada entra", async () => {
  const made = await scene(true);
  const invoice = await invoiceOf(made, made.ana.id, month);
  const api = await supabaseAs(made.teacher, PASSWORD);
  // Outra transação segura a mensalidade por 4 segundos, como um registro demorado.
  const holding = psqlLater(
    `begin; select id from public.invoices where id = '${invoice}' for update; select pg_sleep(4); commit;`,
  );
  const waiting = () =>
    psql(
      `select count(*) from pg_stat_activity
        where wait_event_type = 'Lock' and query like '%record_payment%' and pid <> pg_backend_pid()`,
    );
  await expect.poll(() => psql(HOLDING)).not.toBe("0");
  const going = api
    .rpc("record_payment", {
      ...{ p_invoice_id: invoice, p_amount_cents: 11000, p_paid_on: today },
      ...{ p_method: "cash" as const, p_reference: none },
    })
    .then((reply) => reply);
  await expect.poll(waiting).not.toBe("0");
  await setMark(made, false);
  expect((await going).error?.message).toBe("forbidden");
  await holding;
  expect(await payments(made)).toEqual([]);
});

test("a própria mensalidade: nem trocando o e-mail da ficha, nem o da conta pela API", async () => {
  const made = await scene(true);
  const { academy, teacher, ana } = made;
  psql(`update public.students set email = '${teacher}' where id = '${ana.id}'`);
  const invoice = await invoiceOf(made, ana.id, month);
  const api = await supabaseAs(teacher, PASSWORD);
  const pay = async () =>
    (
      await api.rpc("record_payment", {
        ...{ p_invoice_id: invoice, p_amount_cents: 100, p_paid_on: today },
        ...{ p_method: "cash" as const, p_reference: none },
      })
    ).error?.message;
  expect(await pay()).toBe("payment_own_student");

  const { data: saved } = await academy.owner.from("students").select().eq("id", ana.id).single();
  const change = await api.rpc("update_student", {
    ...{ p_student_id: ana.id, p_full_name: saved!.full_name, p_birth_date: saved!.birth_date },
    ...{ p_email: "outro@beltflow.test", p_phone: saved!.phone!, p_enrolled_on: lastMonth },
    ...{ p_declared_belt: "white" as const, p_declared_degree: 0 },
  });
  expect(change.error?.message).toBe("own_record_email");

  // O login manda um link para cada endereço. Com os dois confirmados, a conta continua com o e-mail de antes.
  const next = `troca-${teacher}`;
  expect((await api.auth.updateUser({ email: next })).error).toBeNull();
  const tokens = await Promise.all(
    [next, teacher].map(async (to) =>
      new URL(await getConfirmationLink(to)).searchParams.get("token_hash"),
    ),
  );
  for (const token_hash of tokens)
    await supabaseAnon().auth.verifyOtp({ type: "email_change", token_hash: token_hash! });
  expect(psql(`select email from auth.users where email in ('${teacher}', '${next}')`)).toBe(
    teacher,
  );
  expect(await pay()).toBe("payment_own_student");
  expect(await payments(made)).toEqual([]);
});
