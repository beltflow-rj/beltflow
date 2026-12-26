import { expect, test } from "./fixtures";
import { PASSWORD, supabaseAs } from "./helpers";
import { month, rawApi, scene } from "./receive-helpers";
import { psql } from "./site-helpers";

// Sprint 19c, revisão de segurança: as regras de quem recebe, pela API, como quem não usa a tela. O pgTAP não vê o que a
// API acrescenta em volta da função (conversão, filtro, cabeçalho), nem duas requisições ao mesmo tempo.

test.setTimeout(180_000);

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
  const today = psql(`select private.today_in('${academy.academyId}')`);
  const invoice = psql(
    `select id from public.invoices where student_id = '${ana.id}' and competence = '${month}'`,
  );
  const { data: payment } = await academy.owner.rpc("record_payment", {
    ...{ p_invoice_id: invoice, p_amount_cents: 11000, p_paid_on: today },
    ...{ p_method: "pix" as const, p_reference: null as unknown as string },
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
