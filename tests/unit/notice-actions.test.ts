import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sprints 20b e 20c: as ações dos avisos e do recado, com o Supabase simulado. O que for recusado nunca chega ao banco.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Onda", slug: "onda" };
const STUDENT = "44444444-0000-4000-8000-000000000001";
const MESSAGE = "55555555-0000-4000-8000-000000000001";
const DEVICE = {
  endpoint: "https://web.push.apple.com/abc",
  p256dh: `B${"a".repeat(86)}`,
  auth: "a".repeat(22),
  device: "android" as const,
};

const mocks = vi.hoisted(() => ({
  role: "owner",
  session: "me" as string | null,
  team: ["onda"] as string[],
  portal: [] as string[],
  studentHere: true,
  active: true,
  ownMessage: true,
  answers: {} as Record<string, unknown>,
  rpc: vi.fn(),
}));
vi.mock("@/lib/public/app", () => ({
  getPublicApp: async () => (mocks.active ? { slug: "onda" } : null),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => (mocks.session ? { id: mocks.session } : null),
}));
vi.mock("@/lib/auth/portal", () => ({
  getPortalAccount: async () => ({ contexts: mocks.portal.map((s) => ({ academySlug: s })) }),
}));
vi.mock("@/lib/data/academies", () => ({
  getMyAcademies: async () => mocks.team.map((slug) => ({ slug })),
  requireAcademy: async (slug: string) => {
    if (!mocks.team.includes(slug)) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { role: mocks.role, permissions: [] }, user: {} };
  },
}));
vi.mock("@/lib/data/classes", () => ({ studentExists: async () => mocks.studentHere }));
vi.mock("@/lib/data/students", () => ({ getAcademySettings: async () => ({ timezone: "UTC" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      const answer = mocks.answers[name];
      return answer instanceof Error
        ? { data: null, error: { message: answer.message } }
        : { data: answer ?? null, error: null };
    },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: mocks.ownMessage ? { id: MESSAGE } : null, error: null }),
      };
      return query;
    },
  }),
}));

const notices = await import("@/features/notices/actions");
const { noticeInviteText, renewPushDevice } = await import("@/lib/data/notices");
const { sendStudentMessageAction, withdrawStudentMessageAction } =
  await import("@/features/student-messages/actions");
const idle = { status: "idle" } as const;
const write = (body: string, userId = "me") => {
  const data = new FormData();
  data.set("body", body);
  return sendStudentMessageAction("onda", STUDENT, userId, idle, data);
};

beforeEach(() => {
  Object.assign(mocks, { role: "owner", session: "me", team: ["onda"], portal: [], answers: {} });
  Object.assign(mocks, { studentHere: true, ownMessage: true });
  mocks.rpc.mockClear();
});

describe("a sessão é de outra conta: nada é feito", () => {
  it.each([
    ["ligar", () => notices.registerDeviceAction("onda", "outra", DEVICE)],
    ["desligar", () => notices.removeDeviceAction("onda", "outra", DEVICE.endpoint)],
    ["escolher", () => notices.setNoticePreferenceAction("onda", "email", false, "outra", idle)],
    [
      "mudar a academia",
      () => notices.setNoticeSettingAction("onda", "graduation", false, "outra", idle),
    ],
    ["mandar o recado", () => write("Oi", "outra")],
    [
      "retirar o recado",
      () => withdrawStudentMessageAction("onda", STUDENT, MESSAGE, "outra", idle),
    ],
  ])("%s", async (_, act) => {
    expect(await act()).toMatchObject({ status: "error", code: "session_changed" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("nem diz se o aparelho está ligado, nem troca o endereço", async () => {
    expect(await notices.deviceStatusAction("onda", "outra", DEVICE.endpoint)).toBeNull();
    expect(await notices.renewDeviceAction("outra", "x", DEVICE)).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("o aparelho era de outra conta", () => {
  it("antes de dizer se está ligado, tira o de quem usava o celular antes", async () => {
    mocks.answers.push_device_status = false;
    expect(await notices.deviceStatusAction("onda", "me", DEVICE.endpoint)).toBe(false);
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "settle_push_device",
      "push_device_status",
    ]);
  });

  it("não conseguiu tirar: não afirma que está desligado", async () => {
    mocks.answers.settle_push_device = new Error("x");
    expect(await notices.deviceStatusAction("onda", "me", DEVICE.endpoint)).toBeNull();
  });

  it("abrir o app já resolve, só para a conta da sessão e com endereço de verdade", async () => {
    await notices.settleDeviceAction("me", DEVICE.endpoint);
    expect(mocks.rpc).toHaveBeenCalledWith("settle_push_device", { p_endpoint: DEVICE.endpoint });
    mocks.rpc.mockClear();
    await notices.settleDeviceAction("outra", DEVICE.endpoint);
    await notices.settleDeviceAction("me", "https://127.0.0.1/x");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("academia que não é da pessoa", () => {
  it("404, antes do banco", async () => {
    for (const act of [
      () => notices.registerDeviceAction("outra", "me", DEVICE),
      () => notices.deviceStatusAction("outra", "me", DEVICE.endpoint),
      () => notices.removeDeviceAction("outra", "me", DEVICE.endpoint),
      () => notices.setNoticePreferenceAction("outra", "email", false, "me", idle),
      () => notices.setNoticeSettingAction("outra", "graduation", false, "me", idle),
    ])
      await expect(act()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("quem só tem o portal liga e escolhe os dele", async () => {
    Object.assign(mocks, { team: [], portal: ["onda"] });
    expect((await notices.registerDeviceAction("onda", "me", DEVICE)).status).toBe("success");
    expect(
      (await notices.setNoticePreferenceAction("onda", "no_class", false, "me", idle)).status,
    ).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("set_notice_preference", {
      p_academy_slug: "onda",
      p_kind: "no_class",
      p_wanted: false,
    });
  });
});

describe("o que vem do navegador", () => {
  it.each([
    ["endereço de fora", { ...DEVICE, endpoint: "https://127.0.0.1/x" }],
    ["chave estragada", { ...DEVICE, p256dh: "x" }],
    ["sem chaves", { endpoint: DEVICE.endpoint }],
    ["nada", null],
  ])("aparelho com %s é recusado", async (_, device) => {
    expect((await notices.registerDeviceAction("onda", "me", device)).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("aviso que não existe é recusado, e a pessoa não liga o da academia pelo dela", async () => {
    expect(
      (await notices.setNoticePreferenceAction("onda", "toString", true, "me", idle)).status,
    ).toBe("error");
    // "email" é da pessoa, e não da academia.
    expect((await notices.setNoticeSettingAction("onda", "email", true, "me", idle)).status).toBe(
      "error",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("os avisos da academia", () => {
  it.each(["instructor", "financial"])("%s não muda", async (role) => {
    mocks.role = role;
    const state = await notices.setNoticeSettingAction("onda", "graduation", false, "me", idle);
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("dono e administrador mudam, com a academia do servidor", async () => {
    for (const role of ["owner", "admin"]) {
      mocks.role = role;
      const state = await notices.setNoticeSettingAction(
        "onda",
        "invoice_overdue",
        true,
        "me",
        idle,
      );
      expect(state).toMatchObject({
        status: "success",
        message: "Mensalidade em atraso: ligado para a academia.",
      });
    }
    expect(mocks.rpc).toHaveBeenLastCalledWith("set_notice_setting", {
      p_academy_id: ACADEMY.id,
      p_kind: "invoice_overdue",
      p_enabled: true,
    });
  });
});

describe("o navegador trocou o endereço", () => {
  const called = () => mocks.rpc.mock.calls.map(([name]) => name);

  it("o novo entra só onde o velho estava ligado, e o velho sai", async () => {
    mocks.team = ["onda", "outra"];
    mocks.answers.my_push_devices = [
      { id: "1", device: "computer", created_at: "2027-01-18T12:00:00Z", is_current: false },
      { id: "2", device: "ipad", created_at: "2027-01-18T12:00:00Z", is_current: true },
    ];
    expect(await renewPushDevice("velho", DEVICE)).toBe(2);
    expect(called()).toEqual([
      ...["my_push_devices", "register_push_device"],
      ...["my_push_devices", "register_push_device", "remove_push_device"],
    ]);
    // O navegador, sozinho, não sabe dizer que é um iPad: o nome continua.
    expect(mocks.rpc).toHaveBeenCalledWith(
      "register_push_device",
      expect.objectContaining({ p_device: "ipad" }),
    );
  });

  it("desligado, ou sem resposta, continua desligado", async () => {
    for (const answer of [[], new Error("x")]) {
      mocks.rpc.mockClear();
      mocks.answers.my_push_devices = answer;
      expect(await renewPushDevice("velho", DEVICE)).toBe(0);
      expect(called()).toEqual(["my_push_devices"]);
    }
  });
});

describe("o convite para ligar os avisos", () => {
  const settings = [{ kind: "announcement", academy_on: true, wanted: true }];
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "chave");
    Object.assign(mocks, { active: true });
    mocks.answers.my_notice_preferences = settings;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("diz o que chegaria", async () =>
    expect(await noticeInviteText("onda")).toBe("Recados. Desligue quando quiser."));

  it("academia suspensa, nada ligado, sem resposta ou sem a chave: não convida", async () => {
    mocks.active = false;
    expect(await noticeInviteText("onda")).toBeNull();
    mocks.active = true;
    for (const answer of [[], [{ ...settings[0], academy_on: false }], new Error("x")]) {
      mocks.answers.my_notice_preferences = answer;
      expect(await noticeInviteText("onda")).toBeNull();
    }
    mocks.answers.my_notice_preferences = settings;
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    expect(await noticeInviteText("onda")).toBeNull();
  });
});

describe("os aparelhos da pessoa", () => {
  it("lista com o nome simples e o dia, e nunca com o endereço", async () => {
    mocks.answers.my_push_devices = [
      {
        id: MESSAGE,
        device: "iphone",
        created_at: "2027-01-19T01:00:00Z",
        is_current: false,
        endpoint: "https://web.push.apple.com/segredo",
      },
      { id: STUDENT, device: "toString", created_at: "2027-01-19T15:00:00Z", is_current: true },
    ];
    expect(await notices.listDevicesAction("onda", "me", DEVICE.endpoint)).toEqual([
      { id: MESSAGE, kind: "iphone", since: "18/01/2027", current: false },
      { id: STUDENT, kind: "other", since: "19/01/2027", current: true },
    ]);
  });

  it("desliga pelo id; id estragado ou outra conta não chega ao banco", async () => {
    const state = await notices.removeListedDeviceAction("onda", "me", MESSAGE);
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("remove_my_push_device", { p_id: MESSAGE });
    mocks.rpc.mockClear();
    expect((await notices.removeListedDeviceAction("onda", "me", "1 or 1=1")).status).toBe("error");
    expect((await notices.removeListedDeviceAction("onda", "outra", MESSAGE)).status).toBe("error");
    expect(await notices.listDevicesAction("onda", "outra", null)).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("recado para o aluno", () => {
  it("a tabulação colada de uma planilha vira espaço", async () => {
    expect((await write("Seg\t19h\nQua\t20h")).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("send_student_message", {
      p_student_id: STUDENT,
      p_body: "Seg 19h\nQua 20h",
    });
  });

  it("manda, com a quebra de linha do formulário arrumada, e não repete o texto na resposta", async () => {
    const state = await write("  Oi\r\nTraga o quimono  ");
    expect(state).toEqual({ status: "success", message: "Recado enviado. Já aparece no portal." });
    expect(mocks.rpc).toHaveBeenCalledWith("send_student_message", {
      p_student_id: STUDENT,
      p_body: "Oi\nTraga o quimono",
    });
  });

  it("o financeiro não manda nem retira", async () => {
    mocks.role = "financial";
    expect((await write("Oi")).status).toBe("error");
    expect((await withdrawStudentMessageAction("onda", STUDENT, MESSAGE, "me", idle)).status).toBe(
      "error",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("vazio ou comprido: o texto volta para o campo", async () => {
    for (const body of ["  \r\n ", "a".repeat(501)]) {
      const state = await write(body);
      expect(state.fieldErrors?.body).toHaveLength(1);
      expect(state.values).toEqual({ body });
    }
    expect((await write("a".repeat(500))).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("aluno ou recado de outra academia: nem chega à função", async () => {
    Object.assign(mocks, { studentHere: false, ownMessage: false });
    expect((await write("Oi")).status).toBe("error");
    expect((await withdrawStudentMessageAction("onda", STUDENT, MESSAGE, "me", idle)).status).toBe(
      "error",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("ninguém para ler: diz o que fazer, e o texto volta", async () => {
    mocks.answers.send_student_message = new Error("student_message_no_reader");
    expect(await write("Oi")).toMatchObject({
      status: "error",
      message: expect.stringContaining("Ninguém leria este recado"),
      values: { body: "Oi" },
    });
  });
});
