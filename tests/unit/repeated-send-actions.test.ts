import { beforeEach, describe, expect, it, vi } from "vitest";

import { GENERIC_ERROR } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";

// O mesmo envio chegou duas vezes (Sprint 18a): cada cadastro que o banco aceitaria repetido responde como se tivesse
// gravado, sem gravar outro. Como ele é reconhecido: repeated-send.test.ts.

const mocks = vi.hoisted(() => ({
  found: "11111111-0000-4000-8000-00000000000a" as string | null,
  fails: false,
  asked: [] as { table: string; row: Record<string, unknown> }[],
  sent: null as Record<string, unknown> | null,
  events: [] as Record<string, unknown>[],
  rpc: vi.fn(),
  revalidated: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: "11111111-0000-4000-8000-000000000001", slug, name: "Academia" },
    membership: { id: "m", role: "owner" },
    user: { id: "u1", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/data/students", async (original) => ({
  ...(await original<typeof import("@/lib/data/students")>()),
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/repeated-send", async (original) => ({
  ...(await original<typeof import("@/lib/data/repeated-send")>()),
  repeatedSend: async (table: string, _academy: string, row: Record<string, unknown>) => {
    if (mocks.fails) throw new Error("fora");
    mocks.asked.push({ table, row });
    return mocks.found;
  },
}));
vi.mock("@/lib/data/announcements", () => ({
  findSentAnnouncement: async (_a: string, _u: string, sent: Record<string, unknown>) => {
    if (mocks.fails) throw new Error("fora");
    mocks.sent = sent;
    return mocks.found;
  },
}));
vi.mock("@/lib/data/championships", () => ({
  listChampionships: async () => {
    if (mocks.fails) throw new Error("fora");
    return mocks.events;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

const { saveInstructorAction } = await import("@/features/academy/actions");
const { saveAnnouncementAction } = await import("@/features/announcements/actions");
const { saveAcademyChampionshipAction } = await import("@/features/championships/actions");
const { addLeadEventAction, createLeadAction } = await import("@/features/leads/actions");
const { addNoteAction } = await import("@/features/students/actions");

const ID = "22222222-0000-4000-8000-000000000001";
const FOUND = "11111111-0000-4000-8000-00000000000a";
const idle: ActionState = { status: "idle" };
const lost: ActionState = { status: "error", unanswered: true };
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const EVENT = {
  ...{ name: "Copa da Cidade", organizer: "other", organizerState: "", city: "Niterói" },
  ...{ state: "RJ", startsOn: "2027-05-08", endsOn: "", registrationDeadline: "" },
  ...{ officialUrl: "https://ibjjf.com/events/copa", status: "announced", notes: "" },
};
/** Como list_championships devolve o evento acima, criado há pouco. */
const savedEvent = () => ({
  ...{ id: FOUND, name: "Copa da Cidade", organizer: "other", organizerState: null },
  ...{ city: "Niterói", state: "RJ", startsOn: "2027-05-08", endsOn: "2027-05-08" },
  ...{
    registrationDeadline: null,
    officialUrl: "https://ibjjf.com/events/copa",
    status: "announced",
    notes: null,
  },
  ...{ isAcademyEvent: true, checkedAt: new Date().toISOString() },
});
const LEAD = {
  ...{ fullName: "Bia Reis", phone: "(21) 99999-0000", email: "", forWhom: "self" },
  ...{ participantFirstName: "", participantAge: "30", classId: "", preferredPeriod: "" },
  ...{ source: "walk_in", note: "", dataNotice: "on" },
};
const expiresOn = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const contact = { kind: "contact_attempt", channel: "whatsapp", outcome: "no_answer", note: "" };

const SENDS: Record<string, { send: (prev: ActionState) => Promise<ActionState>; to?: string }> = {
  professor: {
    send: (prev) =>
      saveInstructorAction(
        "a",
        null,
        prev,
        form({ fullName: "Rita Alves", belt: "black", degree: "1", membershipId: "" }),
      ),
  },
  interessado: { send: (prev) => createLeadAction("a", prev, form(LEAD)), to: `leads/${FOUND}` },
  "nota do interessado": {
    send: (prev) =>
      addLeadEventAction("a", ID, prev, form({ ...contact, kind: "note", note: "Volta sexta." })),
  },
  "observação do aluno": {
    send: (prev) => addNoteAction("a", ID, prev, form({ body: "Chegou atrasado." })),
  },
  recado: {
    send: (prev) =>
      saveAnnouncementAction(
        "a",
        null,
        prev,
        form({ title: "Sem treino", body: "Feriado.", audience: "all", expiresOn }),
      ),
    to: "announcements",
  },
  campeonato: {
    send: (prev) => saveAcademyChampionshipAction("a", null, prev, form(EVENT)),
    to: `championships/${FOUND}`,
  },
};

beforeEach(() => {
  Object.assign(mocks, { found: FOUND, fails: false, asked: [], sent: null, revalidated: [] });
  mocks.events = [savedEvent()];
  mocks.rpc.mockReset().mockResolvedValue({ data: ID, error: null });
});

describe.each(Object.entries(SENDS))("%s", (_, { send, to }) => {
  it("o que já entrou responde como gravado, atualiza a tela e não grava outro", async () => {
    if (to) await expect(send(idle)).rejects.toThrow(to);
    else expect(await send(idle)).toMatchObject({ status: "success" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidated).not.toEqual([]);
  });

  it("sem nada igual, grava", async () => {
    mocks.found = null;
    mocks.events = [];
    await send(idle).catch(() => {});
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("sem conseguir conferir, nada é gravado", async () => {
    mocks.fails = true;
    expect(await send(idle)).toMatchObject({ status: "error", message: GENERIC_ERROR });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("o que conta como o mesmo", () => {
  it("vai tudo o que a pessoa mandou, com quem mandou", async () => {
    for (const name of ["professor", "interessado", "nota do interessado", "observação do aluno"])
      await SENDS[name]!.send(idle).catch(() => {});
    expect(mocks.asked).toEqual([
      {
        table: "instructors",
        row: {
          ...{ full_name: "Rita Alves", belt: "black", degree: 1 },
          ...{ membership_id: null, active: true },
        },
      },
      {
        table: "leads",
        row: {
          ...{ full_name: "Bia Reis", phone: "21999990000", email: null, for_minor: false },
          ...{ participant_first_name: null, participant_age: 30, class_id: null },
          ...{ preferred_period: null, message: null, source: "walk_in", created_by: "u1" },
        },
      },
      {
        table: "lead_events",
        row: {
          ...{ lead_id: ID, kind: "note", channel: null, outcome: null },
          ...{ note: "Volta sexta.", actor_id: "u1" },
        },
      },
      {
        table: "student_notes",
        row: { student_id: ID, body: "Chegou atrasado.", author_id: "u1" },
      },
    ]);
  });

  it("dois contatos iguais seguidos valem os dois; só o repetido sem resposta conta como o mesmo", async () => {
    expect(await addLeadEventAction("a", ID, idle, form(contact))).toMatchObject({
      message: "Contato registrado.",
    });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(await addLeadEventAction("a", ID, lost, form(contact))).toMatchObject({
      message: "Contato registrado.",
    });
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("campeonato: outra cidade, o do catálogo ou o feito ontem não são o mesmo", async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    for (const change of [{ city: "Rio" }, { isAcademyEvent: false }, { checkedAt: yesterday }]) {
      mocks.events = [{ ...savedEvent(), ...change }];
      mocks.rpc.mockClear();
      await SENDS.campeonato!.send(idle).catch(() => {});
      expect(mocks.rpc, JSON.stringify(change)).toHaveBeenCalledOnce();
    }
  });

  it("editar nunca passa por aqui", async () => {
    await saveAnnouncementAction(
      "a",
      ID,
      idle,
      form({ title: "Sem treino", body: "Feriado.", audience: "all", expiresOn }),
    ).catch(() => {});
    await saveAcademyChampionshipAction("a", ID, idle, form(EVENT)).catch(() => {});
    expect(mocks.sent).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
