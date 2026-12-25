import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 08a — as Server Actions dos avisos (src/features/actions/actions.ts):
// - a academia vem SEMPRE da URL (requireAcademy): academy_id no formulário é ignorado, e as RPCs
//   do aviso nem recebem academia (o banco tira do próprio aviso);
// - o papel é conferido antes da RPC (só para a mensagem; o banco decide);
// - o silêncio é calculado com o "hoje" da academia;
// - os erros do banco saem traduzidos.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const ALERT = "aaaaaaaa-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  rpc: vi.fn(),
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  /** A resposta de uma RPC só; "lost": a conexão cai no meio. */
  only: {} as Record<string, { data: unknown; error: { message: string } | null } | "lost">,
  settings: async () => ({ timezone: "America/Sao_Paulo" }),
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mocks.revalidated.push(path),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { id: "m", role: mocks.role, permissions: [] } };
  },
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: () => mocks.settings(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      const only = mocks.only[name];
      if (only === "lost") throw new Error("fetch failed");
      return only ?? mocks.rpcResult;
    },
  }),
}));

const actions = await import("@/features/actions/actions");
const { translateDbError } = await import("@/lib/errors");
const { ALERT_KINDS } = await import("@/lib/actions/domain");

const idle = { status: "idle" as const };

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  data.set("academy_id", OTHER_ACADEMY_ID);
  data.set("p_academy_id", OTHER_ACADEMY_ID);
  for (const [k, v] of Object.entries(fields))
    for (const value of Array.isArray(v) ? v : [v]) data.append(k, value);
  return data;
}

/** Nenhum argumento de RPC carrega a academia do formulário. */
function expectNoFormAcademy() {
  for (const [, args] of mocks.rpc.mock.calls)
    expect(JSON.stringify(args)).not.toContain(OTHER_ACADEMY_ID);
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.only = {};
  mocks.settings = async () => ({ timezone: "America/Sao_Paulo" });
  mocks.revalidated = [];
  vi.useRealTimers();
});

describe("actOnAlertAction", () => {
  it("registra canal, resultado e nota no aviso do bind", async () => {
    const result = await actions.actOnAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ channel: "whatsapp", outcome: "left_message", note: "" }),
    );
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("act_on_alert", {
      p_academy_id: ACADEMY.id,
      p_alert_id: ALERT,
      p_channel: "whatsapp",
      p_outcome: "left_message",
      p_note: null,
    });
    expectNoFormAcademy();
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/actions`);
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/actions/${ALERT}`);
  });

  it("id inválido, canal fora da lista: nem vai ao banco", async () => {
    expect(
      (
        await actions.actOnAlertAction(
          ACADEMY.slug,
          "x",
          idle,
          form({ channel: "phone", outcome: "reached" }),
        )
      ).status,
    ).toBe("error");
    const bad = await actions.actOnAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ channel: "sms", outcome: "reached" }),
    );
    expect(bad.fieldErrors?.channel).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("erro do banco traduzido, com os valores de volta", async () => {
    mocks.rpcResult = { data: null, error: { message: "alert_closed" } };
    const result = await actions.actOnAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ channel: "phone", outcome: "no_answer" }),
    );
    expect(result).toMatchObject({
      status: "error",
      message: translateDbError({ message: "alert_closed" }),
      values: { channel: "phone", outcome: "no_answer" },
    });
  });

  it("academia de outro slug: requireAcademy barra", async () => {
    await expect(
      actions.actOnAlertAction(
        "outra",
        ALERT,
        idle,
        form({ channel: "phone", outcome: "reached" }),
      ),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each(["owner", "admin", "instructor", "financial"])(
    "%s chega ao banco (o banco filtra o tipo do aviso)",
    async (role) => {
      mocks.role = role;
      await actions.actOnAlertAction(
        ACADEMY.slug,
        ALERT,
        idle,
        form({ channel: "in_person", outcome: "reached" }),
      );
      expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
        "get_alert",
        "act_on_alert",
        "snooze_alert",
      ]);
    },
  );
});

describe("aviso respondido descansa 3 dias (Sprint 18, S1)", () => {
  const answer = () =>
    actions.actOnAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ channel: "whatsapp", outcome: "message_sent" }),
    );

  it("guarda sozinho, no dia da academia, e a frase diz quando volta", async () => {
    vi.useFakeTimers();
    // 02:00 UTC de 26/12 ainda é 25/12 em São Paulo.
    vi.setSystemTime(new Date("2026-12-26T02:00:00Z"));
    expect(await answer()).toEqual({
      status: "success",
      message: "Contato registrado. O aviso volta em 28/12 se nada mudar.",
      data: { until: "2026-12-28" },
    });
    expect(mocks.rpc.mock.calls[2]).toEqual([
      "snooze_alert",
      { p_academy_id: ACADEMY.id, p_alert_id: ALERT, p_until: "2026-12-28" },
    ]);
    expectNoFormAcademy();
    // Em Rio Branco, às 02:00 UTC, também é a véspera; às 05:00 de São Paulo já virou o dia, e lá não.
    vi.setSystemTime(new Date("2026-12-26T04:00:00Z"));
    mocks.settings = async () => ({ timezone: "America/Rio_Branco" });
    expect((await answer()).data).toEqual({ until: "2026-12-28" });
  });

  it("o contato recusado não guarda nada", async () => {
    mocks.only.act_on_alert = { data: null, error: { message: "alert_closed" } };
    expect((await answer()).status).toBe("error");
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["get_alert", "act_on_alert"]);
  });

  it("guardado por mais tempo, o contato não encurta o prazo; por menos, vale 3 dias", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T15:00:00Z"));
    const keep = (snoozed_until: string | null) => {
      const row = {
        ...{ id: ALERT, kind: "absence_short", status: "snoozed", subject_type: "student" },
        ...{ subject_id: STUDENT, opened_at: "2026-12-20T12:00:00+00:00", snoozed_until },
      };
      mocks.only.get_alert = { data: [row], error: null };
    };
    keep("2027-01-10");
    expect(await answer()).toEqual({
      status: "success",
      message: "Contato registrado. O aviso volta em 10/01 se nada mudar.",
      data: { until: "2027-01-10" },
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "snooze_alert",
      expect.objectContaining({ p_until: "2027-01-10" }),
    );
    keep("2026-12-26");
    expect((await answer()).data).toEqual({ until: "2026-12-28" });
    // Não deu para ler o prazo de antes: o contato entra do mesmo jeito.
    mocks.only.get_alert = "lost";
    expect((await answer()).data).toEqual({ until: "2026-12-28" });
  });

  it.each([
    ["o banco recusa", () => (mocks.only.snooze_alert = { data: null, error: { message: "x" } })],
    ["a conexão cai", () => (mocks.only.snooze_alert = "lost")],
    [
      "o fuso não carrega",
      () =>
        (mocks.settings = async () => {
          throw new Error("Falha ao carregar as configurações da academia.");
        }),
    ],
  ])("guardar falhou (%s): o contato vale, e a frase diz a verdade", async (_why, fail) => {
    fail();
    // Nunca erro: o formulário voltaria, e a pessoa registraria o mesmo contato de novo.
    expect(await answer()).toEqual({
      status: "success",
      message:
        "Contato registrado, mas não foi possível guardar o aviso para depois. Se ele continuar na lista, toque em Mais e em Lembrar depois.",
    });
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/actions`);
  });
});

describe("snoozeAlertAction", () => {
  it("3 dias a partir de hoje no fuso da academia", async () => {
    vi.useFakeTimers();
    // 02:00 UTC de 21/12 ainda é 20/12 em São Paulo.
    vi.setSystemTime(new Date("2026-12-21T02:00:00Z"));
    const result = await actions.snoozeAlertAction(ACADEMY.slug, ALERT, idle, form({ days: "3" }));
    expect(result).toEqual({
      status: "success",
      message: "O aviso volta em 23/12 se nada mudar.",
      data: { until: "2026-12-23" },
    });
    expect(mocks.rpc).toHaveBeenCalledWith("snooze_alert", {
      p_academy_id: ACADEMY.id,
      p_alert_id: ALERT,
      p_until: "2026-12-23",
    });
  });

  it("data além de 30 dias: erro no campo, sem banco", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    const result = await actions.snoozeAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ until: "2027-02-01" }),
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.until).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("dismissAlertAction", () => {
  it("motivo da lista", async () => {
    await actions.dismissAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ reason: "handled_elsewhere" }),
    );
    expect(mocks.rpc).toHaveBeenCalledWith("dismiss_alert", {
      p_academy_id: ACADEMY.id,
      p_alert_id: ALERT,
      p_reason: "handled_elsewhere",
      p_note: null,
    });
  });

  it("Outro sem nota: erro no campo", async () => {
    const result = await actions.dismissAlertAction(
      ACADEMY.slug,
      ALERT,
      idle,
      form({ reason: "other" }),
    );
    expect(result.fieldErrors?.note).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("saveAlertSettingsAction", () => {
  const fields = {
    absenceShortDays: "7",
    absenceLongDays: "15",
    invoiceOverdueDays: "3",
    leadUnattendedHours: "24",
    certificatePendingDays: "7",
    classLowRate: "50",
    classLowWeeks: "4",
    enabledKinds: ["absence_short", "invoice_overdue"],
    pilotStartedOn: "2026-12-01",
  };

  it("o dono salva com a academia da URL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    const result = await actions.saveAlertSettingsAction(ACADEMY.slug, idle, form(fields));
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("save_alert_settings", {
      p_academy_id: ACADEMY.id,
      p_settings: {
        absence_short_days: 7,
        absence_long_days: 15,
        invoice_overdue_days: 3,
        lead_unattended_hours: 24,
        certificate_pending_days: 7,
        class_low_rate: 50,
        class_low_weeks: 4,
        enabled_kinds: ["absence_short", "invoice_overdue"],
        pilot_started_on: "2026-12-01",
      },
    });
    expectNoFormAcademy();
  });

  it.each(["admin", "instructor", "financial"])("%s não configura", async (role) => {
    mocks.role = role;
    const result = await actions.saveAlertSettingsAction(ACADEMY.slug, idle, form(fields));
    expect(result.message).toBe(translateDbError({ message: "forbidden" }));
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("início do piloto no futuro: erro no campo", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    const result = await actions.saveAlertSettingsAction(
      ACADEMY.slug,
      idle,
      form({ ...fields, pilotStartedOn: "2026-12-21" }),
    );
    expect(result.fieldErrors?.pilotStartedOn).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("todos os sinais ligados chegam na ordem do app", async () => {
    await actions.saveAlertSettingsAction(
      ACADEMY.slug,
      idle,
      form({ ...fields, pilotStartedOn: "", enabledKinds: [...ALERT_KINDS].reverse() }),
    );
    const [, args] = mocks.rpc.mock.calls[0]!;
    expect((args as { p_settings: { enabled_kinds: string[] } }).p_settings.enabled_kinds).toEqual([
      ...ALERT_KINDS,
    ]);
  });
});

describe("saveMessageTemplateAction", () => {
  it("o dono salva; vazio volta ao padrão", async () => {
    const saved = await actions.saveMessageTemplateAction(
      ACADEMY.slug,
      idle,
      form({ kind: "absence_short", body: "Oi {nome}" }),
    );
    expect(saved.message).toBe("Modelo salvo.");
    expect(mocks.rpc).toHaveBeenCalledWith("save_message_template", {
      p_academy_id: ACADEMY.id,
      p_kind: "absence_short",
      p_body: "Oi {nome}",
    });
    const reset = await actions.saveMessageTemplateAction(
      ACADEMY.slug,
      idle,
      form({ kind: "absence_short", body: "" }),
    );
    expect(reset.message).toMatch(/padrão/);
  });

  it("campo desconhecido: erro no corpo; admin não salva", async () => {
    const bad = await actions.saveMessageTemplateAction(
      ACADEMY.slug,
      idle,
      form({ kind: "lead_unattended", body: "Pague {valor}" }),
    );
    expect(bad.fieldErrors?.body).toBeDefined();
    mocks.role = "admin";
    const forbidden = await actions.saveMessageTemplateAction(
      ACADEMY.slug,
      idle,
      form({ kind: "lead_unattended", body: "Oi" }),
    );
    expect(forbidden.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("setContactOptOutAction", () => {
  it.each(["owner", "admin"])("%s marca o aluno", async (role) => {
    mocks.role = role;
    const result = await actions.setContactOptOutAction(
      ACADEMY.slug,
      "student",
      STUDENT,
      idle,
      form({ value: "on" }),
    );
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("set_contact_opt_out", {
      p_subject_type: "student",
      p_subject_id: STUDENT,
      p_value: true,
    });
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/students/${STUDENT}`);
  });

  it.each(["instructor", "financial"])("%s não mexe", async (role) => {
    mocks.role = role;
    const result = await actions.setContactOptOutAction(
      ACADEMY.slug,
      "guardian",
      STUDENT,
      idle,
      form({}),
    );
    expect(result.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("tipo fora da lista ou id inválido: nem vai ao banco", async () => {
    expect(
      (await actions.setContactOptOutAction(ACADEMY.slug, "lead", STUDENT, idle, form({}))).status,
    ).toBe("error");
    expect(
      (await actions.setContactOptOutAction(ACADEMY.slug, "student", "x", idle, form({}))).status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
