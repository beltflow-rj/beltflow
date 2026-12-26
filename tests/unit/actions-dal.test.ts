import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 08a — o DAL das Ações (src/lib/data/actions.ts) com um cliente falso: os avisos só pelas
// funções do banco (nenhum from("alerts")), a academia sempre a da URL, o formato validado com Zod
// (formato estranho vira erro, nunca dado torto), a recusa do refresh engolida e o 404 do
// histórico como null.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const ALERT = "aaaaaaaa-0000-4000-8000-000000000001";
const ALERT_2 = "aaaaaaaa-0000-4000-8000-000000000002";
const STUDENT = "22222222-0000-4000-8000-000000000001";
const INVOICE = "33333333-0000-4000-8000-000000000001";
const LEAD = "77777777-0000-4000-8000-000000000001";

type Result = { data: unknown; error: { message: string } | null };
const state = vi.hoisted(() => ({
  rpcCalls: [] as { name: string; args: unknown }[],
  rpcResults: new Map<string, { data: unknown; error: { message: string } | null }>(),
  rpcThrows: false,
  fromCalls: [] as { table: string; ops: unknown[][] }[],
  fromResults: new Map<string, { data: unknown; error: { message: string } | null }>(),
}));

function builder(table: string) {
  const call = { table, ops: [] as unknown[][] };
  state.fromCalls.push(call);
  const proxy: Record<string, unknown> = {};
  for (const op of ["select", "eq", "order", "limit", "maybeSingle"])
    proxy[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return proxy;
    };
  proxy.then = (resolve: (v: Result) => void, reject: (e: unknown) => void) =>
    Promise.resolve(state.fromResults.get(table) ?? { data: null, error: null }).then(
      resolve,
      reject,
    );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      state.rpcCalls.push({ name, args });
      if (state.rpcThrows) throw new Error("network");
      return state.rpcResults.get(name) ?? { data: [], error: null };
    },
    from: (table: string) => builder(table),
  }),
}));

const dal = await import("@/lib/data/actions");
const { DEFAULT_ALERT_SETTINGS } = await import("@/lib/actions/domain");
const { DEFAULT_MESSAGE_TEMPLATES } = await import("@/lib/actions/messages");

const absenceRow = {
  id: ALERT,
  kind: "absence_short",
  status: "open",
  subject_type: "student",
  subject_id: STUDENT,
  student_id: STUDENT,
  subject_name: "Bruno Souza (fictício)",
  opened_at: "2026-12-18T10:00:00+00:00",
  snoozed_until: null,
  details: { days: 8, last_present_on: "2026-12-10", extra: "ignorado" },
  contact: {
    target: "student",
    name: "Bruno Souza (fictício)",
    phone: "11988887777",
    whatsapp_allowed: true,
    blocked_reason: null,
  },
};
const invoiceRow = {
  ...absenceRow,
  id: ALERT_2,
  kind: "invoice_overdue",
  subject_type: "invoice",
  subject_id: INVOICE,
  opened_at: "2026-12-17T10:00:00+00:00",
  details: { days: 5, amount_cents: "18000", due_on: "2026-12-12" },
};

beforeEach(() => {
  state.rpcCalls = [];
  state.rpcResults = new Map();
  state.rpcThrows = false;
  state.fromCalls = [];
  state.fromResults = new Map();
});

describe("listAlerts", () => {
  it("chama list_alerts com a academia e os filtros; nunca lê a tabela alerts", async () => {
    state.rpcResults.set("list_alerts", { data: [invoiceRow, absenceRow], error: null });
    const items = await dal.listAlerts(ACADEMY, { kind: "absence_short", includeSnoozed: true });
    expect(state.rpcCalls).toEqual([
      {
        name: "list_alerts",
        args: {
          p_academy_id: ACADEMY,
          p_kind: "absence_short",
          p_subject_id: null,
          p_include_snoozed: true,
          p_limit: null,
          p_offset: 0,
        },
      },
    ]);
    expect(state.fromCalls.map((c) => c.table)).not.toContain("alerts");
    // Ordem: por urgência (mensalidade antes de "sem treinar"), depois o fato mais antigo.
    expect(items.map((a) => a.id)).toEqual([ALERT_2, ALERT]);
    expect(items[1]).toMatchObject({
      kind: "absence_short",
      subjectType: "student",
      studentId: STUDENT,
      details: { days: 8, lastPresentOn: "2026-12-10", amountCents: null },
      contact: { target: "student", whatsappAllowed: true, blockedReason: null },
    });
    // numeric em texto vira número; chave desconhecida do details some.
    expect(items[0]!.details.amountCents).toBe(18000);
    expect(items[1]!.details).not.toHaveProperty("extra");
  });

  it("padrão: só abertos, sem filtro", async () => {
    await dal.listAlerts(ACADEMY);
    expect(state.rpcCalls[0]!.args).toEqual({
      p_academy_id: ACADEMY,
      p_kind: null,
      p_subject_id: null,
      p_include_snoozed: false,
      p_limit: null,
      p_offset: 0,
    });
  });

  it("página: limite e deslocamento vão ao banco; fora da faixa, nem vai", async () => {
    await dal.listAlerts(ACADEMY, { limit: 1 });
    expect(state.rpcCalls[0]!.args).toMatchObject({ p_limit: 1, p_offset: 0 });
    await dal.listAlerts(ACADEMY, { limit: 20, offset: 40 });
    expect(state.rpcCalls[1]!.args).toMatchObject({ p_limit: 20, p_offset: 40 });
    expect(await dal.listAlerts(ACADEMY, { limit: 0 })).toEqual([]);
    expect(await dal.listAlerts(ACADEMY, { limit: dal.ALERTS_PAGE_MAX + 1 })).toEqual([]);
    expect(await dal.listAlerts(ACADEMY, { limit: 1.5 })).toEqual([]);
    expect(await dal.listAlerts(ACADEMY, { offset: -1 })).toEqual([]);
    expect(state.rpcCalls).toHaveLength(2);
  });

  it("data do fato, último contato e passagem para o adulto", async () => {
    state.rpcResults.set("list_alerts", {
      data: [
        {
          ...absenceRow,
          fact_on: "2026-12-10",
          details: { last_present_on: "2026-11-01", since: "2026-12-10", days: 8 },
          last_action: {
            at: "2026-12-19T10:00:00+00:00",
            channel: "whatsapp",
            outcome: "message_sent",
            actor_name: "Mestre Demo",
          },
        },
        {
          ...absenceRow,
          id: ALERT_2,
          kind: "graduation_ready",
          fact_on: "2026-12-01",
          details: { steps: [{ step_kind: "adult_transition", belt: "blue" }] },
          // Formato estranho no último contato: vira null, não derruba a lista.
          last_action: { at: "x", channel: "sms" },
          contact: null,
        },
      ],
      error: null,
    });
    const [absence, ready] = await dal.listAlerts(ACADEMY);
    expect(absence).toMatchObject({
      factOn: "2026-12-10",
      details: { since: "2026-12-10", lastPresentOn: "2026-11-01", adultTransition: false },
      lastAction: {
        at: "2026-12-19T10:00:00+00:00",
        channel: "whatsapp",
        outcome: "message_sent",
        actorName: "Mestre Demo",
      },
    });
    expect(ready).toMatchObject({ factOn: "2026-12-01", lastAction: null });
    expect(ready!.details.adultTransition).toBe(true);
  });

  it("filtro ou academia inválida não vai ao banco", async () => {
    expect(await dal.listAlerts("x")).toEqual([]);
    expect(await dal.listAlerts(ACADEMY, { kind: "spam" as never })).toEqual([]);
    expect(await dal.listAlerts(ACADEMY, { subjectId: "1 or 1=1" })).toEqual([]);
    expect(state.rpcCalls).toEqual([]);
  });

  it("erro do banco ou formato estranho: erro genérico", async () => {
    state.rpcResults.set("list_alerts", { data: null, error: { message: "forbidden" } });
    await expect(dal.listAlerts(ACADEMY)).rejects.toThrow("Falha ao carregar as ações.");
    state.rpcResults.set("list_alerts", { data: [{ ...absenceRow, kind: "spam" }], error: null });
    await expect(dal.listAlerts(ACADEMY)).rejects.toThrow("Falha ao carregar as ações.");
  });

  it("contato sem whatsapp_allowed explícito não oferece mensagem", async () => {
    state.rpcResults.set("list_alerts", {
      data: [{ ...absenceRow, contact: { target: "student", phone: "11988887777" } }],
      error: null,
    });
    const [item] = await dal.listAlerts(ACADEMY);
    expect(item!.contact!.whatsappAllowed).toBe(false);
  });

  it("turma: frequência, aulas e janela do banco", async () => {
    state.rpcResults.set("list_alerts", {
      data: [
        {
          ...absenceRow,
          kind: "class_low_attendance",
          subject_type: "class",
          student_id: null,
          contact: null,
          details: {
            rate: "42.5",
            sessions: 9,
            window_start: "2026-11-23",
            window_end: "2026-12-20",
          },
        },
      ],
      error: null,
    });
    const [item] = await dal.listAlerts(ACADEMY);
    expect(item!.details).toMatchObject({
      rate: 42.5,
      sessions: 9,
      windowStart: "2026-11-23",
      windowEnd: "2026-12-20",
    });
  });

  it("sem contato (sinal sem mensagem): null", async () => {
    state.rpcResults.set("list_alerts", {
      data: [{ ...absenceRow, kind: "certificate_pending", contact: null, details: null }],
      error: null,
    });
    const [item] = await dal.listAlerts(ACADEMY);
    expect(item!.contact).toBeNull();
    expect(item!.details.days).toBeNull();
  });
});

describe("refreshAlerts", () => {
  it("devolve as mudanças; força só quando pedido", async () => {
    state.rpcResults.set("refresh_academy_alerts", { data: 3, error: null });
    expect(await dal.refreshAlerts(ACADEMY)).toBe(3);
    expect(state.rpcCalls[0]).toEqual({
      name: "refresh_academy_alerts",
      args: { p_academy_id: ACADEMY, p_force: false },
    });
    await dal.refreshAlerts(ACADEMY, { force: true });
    expect(state.rpcCalls[1]!.args).toEqual({ p_academy_id: ACADEMY, p_force: true });
  });

  it("recusa (intervalo, trava, papel) e falha de rede: engolidas, null", async () => {
    state.rpcResults.set("refresh_academy_alerts", { data: null, error: { message: "forbidden" } });
    expect(await dal.refreshAlerts(ACADEMY)).toBeNull();
    state.rpcThrows = true;
    expect(await dal.refreshAlerts(ACADEMY)).toBeNull();
    expect(await dal.refreshAlerts("x")).toBeNull();
  });

  it("pronto para avaliação: a rodada separada, só com a academia; falha engolida", async () => {
    state.rpcResults.set("refresh_graduation_alerts", { data: 2, error: null });
    expect(await dal.refreshGraduationAlerts(ACADEMY)).toBe(2);
    expect(state.rpcCalls[0]).toEqual({
      name: "refresh_graduation_alerts",
      args: { p_academy_id: ACADEMY },
    });
    state.rpcResults.set("refresh_graduation_alerts", { data: null, error: { message: "boom" } });
    expect(await dal.refreshGraduationAlerts(ACADEMY)).toBeNull();
    expect(await dal.refreshGraduationAlerts("x")).toBeNull();
    expect(state.rpcCalls).toHaveLength(2);
  });
});

describe("alertCounts", () => {
  it("todos os tipos, zero nos ausentes, com o total", async () => {
    state.rpcResults.set("alert_counts", {
      data: [
        { kind: "absence_short", open_count: 2 },
        { kind: "invoice_overdue", open_count: "3" },
      ],
      error: null,
    });
    const counts = await dal.alertCounts(ACADEMY);
    expect(state.rpcCalls[0]).toEqual({ name: "alert_counts", args: { p_academy_id: ACADEMY } });
    expect(counts.total).toBe(5);
    expect(counts.byKind.absence_short).toBe(2);
    expect(counts.byKind.invoice_overdue).toBe(3);
    expect(counts.byKind.class_low_attendance).toBe(0);
  });

  it("o contador do menu não soma quem está pronto para avaliação", async () => {
    state.rpcResults.set("alert_counts", {
      data: [
        { kind: "graduation_ready", open_count: 56 },
        { kind: "invoice_overdue", open_count: 2 },
      ],
      error: null,
    });
    expect(await dal.alertCounts(ACADEMY)).toMatchObject({ total: 58, pressing: 2 });
  });
});

describe("tipo desligado em Prazos e mensagens", () => {
  const only = (kinds: string[]) =>
    state.fromResults.set("alert_settings", {
      data: {
        ...{ absence_short_days: 7, absence_long_days: 15, invoice_overdue_days: 3 },
        ...{ lead_unattended_hours: 24, certificate_pending_days: 7 },
        ...{ class_low_rate: 50, class_low_weeks: 4, enabled_kinds: kinds },
      },
      error: null,
    });

  it("sai na hora das listas e das contagens, também o já aberto, e volta ao religar", async () => {
    state.rpcResults.set("list_alerts", { data: [absenceRow, invoiceRow], error: null });
    state.rpcResults.set("alert_counts", {
      data: [
        { kind: "absence_short", open_count: 2 },
        { kind: "invoice_overdue", open_count: 3 },
      ],
      error: null,
    });
    const kinds = async () => (await dal.listAlerts(ACADEMY)).map((a) => a.kind);
    only(["invoice_overdue"]);
    expect(await kinds()).toEqual(["invoice_overdue"]);
    expect((await dal.listAlerts(ACADEMY, { limit: 1 })).map((a) => a.id)).toEqual([ALERT_2]);
    expect(await dal.listAlerts(ACADEMY, { kind: "absence_short" })).toEqual([]);
    expect(await dal.studentAlerts(ACADEMY, STUDENT)).toHaveLength(1);
    expect(await dal.alertCounts(ACADEMY)).toMatchObject({
      total: 3,
      byKind: { absence_short: 0, invoice_overdue: 3 },
    });
    only(["absence_short", "invoice_overdue"]);
    expect(await kinds()).toEqual(["invoice_overdue", "absence_short"]);
    expect((await dal.alertCounts(ACADEMY)).total).toBe(5);
  });

  it("sem conseguir ler a configuração, nenhum aviso some", async () => {
    state.rpcResults.set("list_alerts", { data: [absenceRow], error: null });
    state.fromResults.set("alert_settings", { data: null, error: { message: "x" } });
    expect(await dal.listAlerts(ACADEMY)).toHaveLength(1);
  });
});

describe("alertHistory", () => {
  it("o histórico com quem fez; sistema = null", async () => {
    state.rpcResults.set("alert_history", {
      data: [
        {
          id: ALERT_2,
          kind: "action",
          channel: "whatsapp",
          outcome: "left_message",
          reason: null,
          note: null,
          snoozed_until: null,
          actor_name: "Dono (fictício)",
          created_at: "2026-12-19T10:00:00+00:00",
          evidence: { type: "attendance", id: STUDENT },
        },
        {
          id: ALERT,
          kind: "opened",
          channel: null,
          outcome: null,
          reason: null,
          note: null,
          snoozed_until: null,
          actor_name: null,
          created_at: "2026-12-18T10:00:00+00:00",
        },
      ],
      error: null,
    });
    const history = await dal.alertHistory(ACADEMY, ALERT);
    expect(state.rpcCalls[0]).toEqual({
      name: "alert_history",
      args: { p_academy_id: ACADEMY, p_alert_id: ALERT },
    });
    expect(history).toHaveLength(2);
    expect(history![0]).toMatchObject({
      kind: "action",
      channel: "whatsapp",
      actorName: "Dono (fictício)",
    });
    expect(history![0]!.evidence).toEqual({ type: "attendance", id: STUDENT });
    expect(history![1]!.actorName).toBeNull();
    expect(history![1]!.evidence).toBeNull();
  });

  it("not_found (outra academia, papel sem acesso) e id inválido: null", async () => {
    state.rpcResults.set("alert_history", { data: null, error: { message: "alert_not_found" } });
    expect(await dal.alertHistory(ACADEMY, ALERT)).toBeNull();
    expect(await dal.alertHistory(ACADEMY, "../x")).toBeNull();
    expect(await dal.alertHistory("x", ALERT)).toBeNull();
    state.rpcResults.set("alert_history", { data: null, error: { message: "boom" } });
    await expect(dal.alertHistory(ACADEMY, ALERT)).rejects.toThrow();
  });

  it("fechamento automático: o motivo do sistema em closeReason, não em reason", async () => {
    state.rpcResults.set("alert_history", {
      data: [
        {
          id: ALERT,
          kind: "auto_close",
          channel: null,
          outcome: null,
          reason: "attendance",
          note: null,
          snoozed_until: null,
          actor_name: null,
          created_at: "2026-12-19T10:00:00+00:00",
          evidence: { type: "attendance", id: STUDENT },
        },
        {
          id: ALERT_2,
          kind: "dismiss",
          channel: null,
          outcome: null,
          reason: "other",
          note: "Veio pessoalmente",
          snoozed_until: null,
          actor_name: "Dono (fictício)",
          created_at: "2026-12-19T11:00:00+00:00",
        },
      ],
      error: null,
    });
    const history = await dal.alertHistory(ACADEMY, ALERT);
    expect(history![0]).toMatchObject({
      kind: "auto_close",
      reason: null,
      closeReason: "attendance",
    });
    expect(history![1]).toMatchObject({ kind: "dismiss", reason: "other", closeReason: null });
  });
});

describe("fichas", () => {
  it("studentAlerts: os do aluno e os ligados a ele (mensalidade), não os de outros", async () => {
    const other = {
      ...absenceRow,
      id: "aaaaaaaa-0000-4000-8000-000000000009",
      subject_id: LEAD,
      student_id: null,
      subject_type: "lead",
      kind: "lead_unattended",
    };
    state.rpcResults.set("list_alerts", { data: [absenceRow, invoiceRow, other], error: null });
    const items = await dal.studentAlerts(ACADEMY, STUDENT);
    expect(state.rpcCalls[0]!.args).toMatchObject({ p_subject_id: STUDENT });
    expect(items.map((a) => a.id).sort()).toEqual([ALERT, ALERT_2].sort());
    expect(await dal.studentAlerts(ACADEMY, "x")).toEqual([]);
  });

  it("leadAlerts: só interessado sem atendimento daquele lead", async () => {
    const leadRow = {
      ...absenceRow,
      kind: "lead_unattended",
      subject_type: "lead",
      subject_id: LEAD,
      student_id: null,
    };
    state.rpcResults.set("list_alerts", { data: [leadRow], error: null });
    const items = await dal.leadAlerts(ACADEMY, LEAD);
    expect(state.rpcCalls[0]!.args).toMatchObject({
      p_kind: "lead_unattended",
      p_subject_id: LEAD,
    });
    expect(items).toHaveLength(1);
  });

  it("getAlert: get_alert com a academia da URL; só aberto ou silenciado", async () => {
    state.rpcResults.set("get_alert", { data: [absenceRow], error: null });
    expect((await dal.getAlert(ACADEMY, ALERT))?.id).toBe(ALERT);
    expect(state.rpcCalls[0]).toEqual({
      name: "get_alert",
      args: { p_academy_id: ACADEMY, p_alert_id: ALERT },
    });
    state.rpcResults.set("get_alert", {
      data: [{ ...absenceRow, status: "done", contact: null }],
      error: null,
    });
    expect(await dal.getAlert(ACADEMY, ALERT)).toBeNull();
    state.rpcResults.set("get_alert", { data: null, error: { message: "alert_not_found" } });
    expect(await dal.getAlert(ACADEMY, ALERT_2)).toBeNull();
    expect(await dal.getAlert("x", ALERT)).toBeNull();
    state.rpcResults.set("get_alert", { data: null, error: { message: "boom" } });
    await expect(dal.getAlert(ACADEMY, ALERT)).rejects.toThrow();
  });
});

describe("configuração", () => {
  it("getAlertSettings: lê a linha da academia; sem linha, os padrões", async () => {
    state.fromResults.set("alert_settings", {
      data: {
        absence_short_days: 5,
        absence_long_days: 20,
        invoice_overdue_days: 3,
        lead_unattended_hours: 48,
        certificate_pending_days: 7,
        class_low_rate: 40,
        class_low_weeks: 6,
        enabled_kinds: ["invoice_overdue", "absence_short", "futuro"],
        pilot_started_on: "2026-12-01",
        last_refreshed_at: null,
        updated_at: "2026-12-19T10:00:00+00:00",
      },
      error: null,
    });
    const settings = await dal.getAlertSettings(ACADEMY);
    const [call] = state.fromCalls;
    expect(call!.table).toBe("alert_settings");
    expect(call!.ops).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(settings).toMatchObject({
      absenceShortDays: 5,
      leadUnattendedHours: 48,
      enabledKinds: ["absence_short", "invoice_overdue"],
      pilotStartedOn: "2026-12-01",
    });
    state.fromResults.set("alert_settings", { data: null, error: null });
    expect(await dal.getAlertSettings(ACADEMY)).toEqual(DEFAULT_ALERT_SETTINGS);
  });

  it("getMessageTemplates: o salvo e o padrão", async () => {
    state.fromResults.set("message_templates", {
      data: [{ kind: "absence_short", body: "Oi {nome}", version: 2, updated_at: null }],
      error: null,
    });
    const templates = await dal.getMessageTemplates(ACADEMY);
    expect(state.fromCalls[0]!.ops).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(templates.absence_short).toMatchObject({
      body: "Oi {nome}",
      version: 2,
      isDefault: false,
    });
    expect(templates.lead_unattended).toMatchObject({
      body: DEFAULT_MESSAGE_TEMPLATES.lead_unattended,
      isDefault: true,
    });
  });

  it("hasInstructorProfile: ficha ativa, ligada ao próprio vínculo, na academia da URL", async () => {
    // A mesma busca de private.alert_viewer: sem ela, o professor não recebe ausência nenhuma.
    const MEMBERSHIP = "99999999-0000-4000-8000-000000000001";
    state.fromResults.set("instructors", { data: [{ id: STUDENT }], error: null });
    expect(await dal.hasInstructorProfile(ACADEMY, MEMBERSHIP)).toBe(true);
    const [call] = state.fromCalls;
    expect(call!.table).toBe("instructors");
    expect(call!.ops).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(call!.ops).toContainEqual(["eq", "membership_id", MEMBERSHIP]);
    expect(call!.ops).toContainEqual(["eq", "active", true]);
    state.fromResults.set("instructors", { data: [], error: null });
    expect(await dal.hasInstructorProfile(ACADEMY, MEMBERSHIP)).toBe(false);
    // Falha não vira "sem ficha": seria outra informação falsa na tela.
    state.fromResults.set("instructors", { data: null, error: { message: "x" } });
    await expect(dal.hasInstructorProfile(ACADEMY, MEMBERSHIP)).rejects.toThrow(/ações/);
  });

  it("erro do banco: erro genérico", async () => {
    state.fromResults.set("alert_settings", { data: null, error: { message: "x" } });
    await expect(dal.getAlertSettings(ACADEMY)).rejects.toThrow(/configuração/);
  });
});
