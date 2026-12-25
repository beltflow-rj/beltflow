import { beforeEach, describe, expect, it, vi } from "vitest";

import { announcementSchema } from "@/features/announcements/schemas";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 14 — publicar, editar e tirar recados. Só o banco é falso: quem decide de verdade são as funções dele
// (pgTAP 68); aqui, o que chega até elas e o que a pessoa lê quando elas recusam.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const RECADO = "33333333-0000-4000-8000-000000000001";
const ADULTS = "44444444-0000-4000-8000-000000000001";
const KIDS = "44444444-0000-4000-8000-000000000002";

const mocks = vi.hoisted(() => ({
  role: "owner",
  timezone: "America/Sao_Paulo",
  rpc: vi.fn(),
  revalidated: [] as unknown[][],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => void mocks.revalidated.push(args),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY_ID, slug, name: "Academia Sintética" },
    membership: { role: mocks.role },
    user: { id: "u1" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: mocks.timezone }),
}));
// O envio repetido: repeated-send-actions.test.ts.
vi.mock("@/lib/data/announcements", () => ({ findSentAnnouncement: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
const { saveAnnouncementAction, withdrawAnnouncementAction } =
  await import("@/features/announcements/actions");

const TYPED = {
  title: "Sábado não tem treino",
  body: "Voltamos na segunda.",
  audience: "all",
  expiresOn: "2026-12-31",
};
type Typed = Record<string, string | string[]>;
const form = (values: Typed) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values))
    for (const item of [value].flat()) data.append(key, item);
  return data;
};
const save = (values: Typed, id: string | null = null) =>
  saveAnnouncementAction("academia-a", id, { status: "idle" }, form(values));
/** Com os microssegundos do banco: passar por Date os perderia, e nada seria tirado. */
const SEEN = "2026-12-24T15:00:00.123456+00:00";
const withdraw = (id = RECADO) =>
  withdrawAnnouncementAction("academia-a", id, SEEN, { status: "idle" });
const refuse = (message: string) => mocks.rpc.mockResolvedValue({ data: null, error: { message } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T15:00:00Z") });
  mocks.role = "owner";
  mocks.timezone = "America/Sao_Paulo";
  mocks.revalidated = [];
  mocks.rpc.mockReset().mockResolvedValue({ data: RECADO, error: null });
  return () => void vi.useRealTimers();
});

describe("o que a pessoa escreve", () => {
  const errors = (change: Partial<typeof TYPED> & { classIds?: string }) => {
    const parsed = announcementSchema("2026-12-24").safeParse({
      classIds: "",
      ...TYPED,
      ...change,
    });
    return parsed.success
      ? {}
      : Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
  };

  it.each([
    [{ title: "" }, { title: "Escreva um título, com pelo menos 3 caracteres." }],
    [{ title: "ab" }, { title: "Escreva um título, com pelo menos 3 caracteres." }],
    [{ title: "\u200B\u200B\u200B" }, { title: "Escreva um título, com pelo menos 3 caracteres." }],
    [{ title: "a".repeat(81) }, { title: "Encurte o título: até 80 caracteres." }],
    [{ body: " \n " }, { body: "Escreva o recado." }],
    [{ body: "a".repeat(1001) }, { body: "Encurte o recado: até 1.000 caracteres." }],
    [{ audience: "" }, { audience: "Escolha para quem é o recado." }],
    [{ audience: "classes" }, { classIds: "Escolha pelo menos uma turma." }],
    [
      { audience: "classes", classIds: "x" },
      { classIds: "Recarregue a página e escolha as turmas de novo." },
    ],
    [{ expiresOn: "" }, { expiresOn: "Escolha o último dia do recado." }],
    [{ expiresOn: "2026-02-30" }, { expiresOn: "Escolha o último dia do recado." }],
    [{ expiresOn: "2026-12-23" }, { expiresOn: "Escolha um dia de hoje até 90 dias à frente." }],
    [{ expiresOn: "2027-03-25" }, { expiresOn: "Escolha um dia de hoje até 90 dias à frente." }],
  ])("%j: %j", (change, expected) => {
    expect(errors(change)).toEqual(expected);
  });

  it("tudo errado: cada campo diz o dele de uma vez", () => {
    expect(
      Object.keys(errors({ title: "", body: "", audience: "classes", expiresOn: "" })).sort(),
    ).toEqual(["body", "classIds", "expiresOn", "title"]);
  });

  it("de hoje até 90 dias, e o recado inteiro", () => {
    for (const expiresOn of ["2026-12-24", "2027-03-24"]) expect(errors({ expiresOn })).toEqual({});
    expect(errors({ audience: "classes", classIds: `${ADULTS},${KIDS}` })).toEqual({});
  });
});

describe("publicar e editar", () => {
  it("manda a academia da URL, e não a do formulário, e volta ao Mural", async () => {
    await expect(
      save({ ...TYPED, title: "  Exame\u202A ", academy_id: "outra", p_academy_id: "outra" }),
    ).rejects.toThrow(`REDIRECT /app/academia-a/announcements?recado=${RECADO}`);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_announcement", {
      p_academy_id: ACADEMY_ID,
      p_id: null,
      p_title: "Exame",
      p_body: TYPED.body,
      p_class_ids: null,
      p_expires_on: TYPED.expiresOn,
      p_seen_at: null,
    });
    expect(mocks.revalidated).toEqual([["/app/academia-a/announcements", "layout"]]);
  });

  it("as turmas marcadas só vão quando o recado é para elas", async () => {
    const classIds = [ADULTS, KIDS];
    await expect(save({ ...TYPED, audience: "classes", classIds })).rejects.toThrow("REDIRECT");
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_class_ids: classIds });
    // Marcou, desistiu e publicou para todos: as caixas ficam no formulário, escondidas.
    await expect(save({ ...TYPED, audience: "all", classIds })).rejects.toThrow("REDIRECT");
    expect(mocks.rpc.mock.calls[1]![1]).toMatchObject({ p_class_ids: null });
  });

  it("nenhuma turma marcada nunca vira recado para a academia toda", async () => {
    const state = await save({ ...TYPED, audience: "classes" });
    expect(state.fieldErrors).toEqual({ classIds: ["Escolha pelo menos uma turma."] });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("hoje é o dia da academia, e não o do servidor", async () => {
    // Em UTC já é dia 25: em São Paulo são 23h30 do dia 24; em Noronha, 0h30 do dia 25.
    vi.setSystemTime(new Date("2026-12-25T02:30:00Z"));
    const today = () => save({ ...TYPED, expiresOn: "2026-12-24" });
    await expect(today()).rejects.toThrow("REDIRECT");
    mocks.timezone = "America/Noronha";
    expect((await today()).fieldErrors?.expiresOn).toHaveLength(1);
  });

  it("a versão aberta vai ao banco sem mexer nos microssegundos; a recusa guarda o que foi digitado", async () => {
    refuse("announcement_changed");
    const seenAt = "2026-12-24T12:00:00.123456+00:00";
    const state = await save(
      { ...TYPED, audience: "classes", classIds: [ADULTS, KIDS], seenAt },
      RECADO,
    );
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_id: RECADO, p_seen_at: seenAt });
    // Recarregar apaga o que foi digitado: a frase avisa antes.
    expect(state.message).toMatch(
      /mudou em outra aba ou por outra pessoa\. Copie o que você escreveu/,
    );
    expect(state.values).toEqual({ ...TYPED, audience: "classes", classIds: `${ADULTS},${KIDS}` });
    expect(mocks.revalidated).toEqual([]);
  });

  it.each([
    ["announcement_expiry", "expiresOn", "Escolha até quando o recado vale"],
    ["announcement_class_invalid", "classIds", "Uma das turmas marcadas foi arquivada"],
  ])("a recusa %s aparece no campo", async (key, field, says) => {
    refuse(key);
    const state = await save(TYPED);
    expect(state.fieldErrors?.[field]?.[0]).toContain(says);
    expect(state.message).toBe("Revise os campos destacados.");
  });

  it.each([
    ["announcement_limit", "já tem 20 recados valendo"],
    ["announcement_not_found", "Ele pode ter sido tirado do mural"],
    ["announcement_invalid", "Revise o recado"],
    ["academy_suspended", "A academia está suspensa"],
    ["erro interno do banco", "Não foi possível concluir a ação"],
  ])("a recusa %s sai em português, com o texto guardado", async (key, says) => {
    refuse(key);
    const state = await save(TYPED);
    expect(state.message).toContain(says);
    expect(state.fieldErrors).toBeUndefined();
    expect(state.values).toMatchObject(TYPED);
  });

  it("erro no formulário não vai ao banco", async () => {
    const state = await save({ ...TYPED, title: "" });
    expect(state).toMatchObject({ status: "error", values: { body: TYPED.body } });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("tirar do mural", () => {
  it("usa a academia da URL", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect(await withdraw()).toMatchObject({ status: "success" });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("withdraw_announcement", {
      p_academy_id: ACADEMY_ID,
      p_id: RECADO,
      p_seen_at: SEEN,
    });
    expect(mocks.revalidated).toEqual([["/app/academia-a/announcements", "layout"]]);
  });

  it("o recado mudou depois que a página abriu: não tira, e diz para conferir", async () => {
    refuse("announcement_changed");
    const { status, message } = await withdraw();
    expect(status).toBe("error");
    expect(message).toContain("Recarregue para ver o de agora antes de tirar.");
    expect(message).not.toContain("o que você escreveu");
    expect(mocks.revalidated).toEqual([]);
  });

  it("a recusa do banco sai em português", async () => {
    refuse("academy_suspended");
    expect((await withdraw()).message).toContain("A academia está suspensa");
    expect(mocks.revalidated).toEqual([]);
  });
});

it("professor e financeiro, e id que não é id, nem chegam ao banco", async () => {
  const roles: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
  expect(roles.filter((role) => can.manageAnnouncements(role))).toEqual(["owner", "admin"]);
  for (const role of ["instructor", "financial"]) {
    mocks.role = role;
    expect((await save(TYPED)).status).toBe("error");
    expect((await withdraw()).status).toBe("error");
  }
  mocks.role = "owner";
  for (const id of ["", "x", "1 or 1=1"]) {
    expect((await save(TYPED, id)).message).toContain("Recado não encontrado");
    expect((await withdraw(id)).message).toContain("Recado não encontrado");
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
});
