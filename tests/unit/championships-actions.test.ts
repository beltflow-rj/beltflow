import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 08b — as Server Actions dos campeonatos (src/features/championships/actions.ts):
// - a academia vem SEMPRE da URL (requireAcademy): academy_id no formulário é ignorado;
// - o evento e a inscrição vêm do bind da página (id inválido nem vai ao banco);
// - o papel é conferido antes da RPC (só para a mensagem; o banco decide);
// - o catálogo BeltFlow só pela plataforma (isPlatformAdmin aqui, platform_admins no banco);
// - os erros do banco saem traduzidos.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const EVENT = "88888888-0000-4000-8000-000000000001";
const ENTRY = "99999999-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  platformAdmin: false,
  rpc: vi.fn(),
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string, type?: string) =>
    mocks.revalidated.push(type ? `${path} (${type})` : path),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { id: "m", role: mocks.role, permissions: [] } };
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "", fullName: "" }),
  isPlatformAdmin: async () => mocks.platformAdmin,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcResult;
    },
  }),
}));
// A matriz do contrato (seção 1): a de roles.ts vale quando existir (a frente BANCO a acrescenta);
// enquanto não existe, a do contrato.
vi.mock("@/lib/permissions/roles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/permissions/roles")>();
  return {
    ...actual,
    can: {
      seeChampionships: (r: string) => r !== "financial",
      manageAcademyChampionships: (r: string) => r === "owner" || r === "admin",
      manageCompetitionEntries: (r: string) => r !== "financial",
      ...actual.can,
    },
  };
});

const actions = await import("@/features/championships/actions");
const { translateDbError } = await import("@/lib/errors");

const idle = { status: "idle" as const };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("academy_id", OTHER_ACADEMY_ID);
  data.set("academyId", OTHER_ACADEMY_ID);
  data.set("p_academy_id", OTHER_ACADEMY_ID);
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const event = {
  name: "Copa Fictícia",
  organizer: "other",
  organizerState: "",
  city: "Campinas",
  state: "SP",
  startsOn: "2027-03-14",
  endsOn: "",
  registrationDeadline: "",
  officialUrl: "https://exemplo.com.br/copa",
  status: "announced",
  notes: "",
};
const entry = {
  studentId: STUDENT,
  belt: "blue",
  ageDivision: "adult",
  weightDivision: "Leve",
  isOpenClass: "",
  status: "confirmed",
};

/** Nenhum argumento de RPC carrega a academia do formulário. */
function expectNoFormAcademy() {
  for (const [, args] of mocks.rpc.mock.calls)
    expect(JSON.stringify(args)).not.toContain(OTHER_ACADEMY_ID);
}

async function redirectOf(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => null,
    (e: unknown) => e as { message: string; url: string },
  );
  expect(error?.message).toBe("NEXT_REDIRECT");
  return error!.url;
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.platformAdmin = false;
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
});

describe("saveAcademyChampionshipAction", () => {
  it("cria com a academia da URL e abre a ficha do evento", async () => {
    mocks.rpcResult = { data: EVENT, error: null };
    const url = await redirectOf(
      actions.saveAcademyChampionshipAction(ACADEMY.slug, null, idle, form(event)),
    );
    expect(url).toBe(`/app/${ACADEMY.slug}/championships/${EVENT}`);
    expect(mocks.rpc).toHaveBeenCalledWith("save_academy_championship", {
      p_academy_id: ACADEMY.id,
      p_championship_id: null,
      p_payload: expect.objectContaining({
        name: "Copa Fictícia",
        ends_on: "2027-03-14",
        official_url: "https://exemplo.com.br/copa",
      }),
    });
    expectNoFormAcademy();
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/championships`);
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/championships/medals`);
  });

  it("professor e financeiro não cadastram evento: nem vai ao banco", async () => {
    for (const role of ["instructor", "financial"]) {
      mocks.role = role;
      const result = await actions.saveAcademyChampionshipAction(
        ACADEMY.slug,
        null,
        idle,
        form(event),
      );
      expect(result).toEqual({
        status: "error",
        message: translateDbError({ message: "forbidden" }),
      });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("link sem https: erro no campo, sem ida ao banco", async () => {
    const result = await actions.saveAcademyChampionshipAction(
      ACADEMY.slug,
      null,
      idle,
      form({ ...event, officialUrl: "http://exemplo.com.br" }),
    );
    expect(result.fieldErrors?.officialUrl).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("evento do catálogo não é editável: erro do banco traduzido, valores de volta", async () => {
    mocks.rpcResult = { data: null, error: { message: "championship_not_editable" } };
    const result = await actions.saveAcademyChampionshipAction(
      ACADEMY.slug,
      EVENT,
      idle,
      form(event),
    );
    expect(result.status).toBe("error");
    expect(result.message).toBe(translateDbError({ message: "championship_not_editable" }));
    expect(result.values?.name).toBe("Copa Fictícia");
    expect(result.values).not.toHaveProperty("academy_id");
  });

  it("id do bind inválido", async () => {
    const result = await actions.saveAcademyChampionshipAction(
      ACADEMY.slug,
      "x",
      idle,
      form(event),
    );
    expect(result.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("archiveAcademyChampionshipAction", () => {
  it("arquiva o evento do bind e volta à lista", async () => {
    const url = await redirectOf(
      actions.archiveAcademyChampionshipAction(ACADEMY.slug, EVENT, idle, form({})),
    );
    expect(url).toBe(`/app/${ACADEMY.slug}/championships`);
    expect(mocks.rpc).toHaveBeenCalledWith("archive_academy_championship", {
      p_academy_id: ACADEMY.id,
      p_championship_id: EVENT,
    });
  });
});

describe("catálogo BeltFlow (plataforma)", () => {
  it("quem não é da plataforma não grava: nem vai ao banco", async () => {
    mocks.platformAdmin = false;
    const save = await actions.platformSaveChampionshipAction(null, idle, form(event));
    const archive = await actions.platformArchiveChampionshipAction(EVENT, idle, form({}));
    expect(save.status).toBe("error");
    expect(archive.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("a plataforma grava sem academia nenhuma e volta à lista do editor", async () => {
    mocks.platformAdmin = true;
    mocks.rpcResult = { data: EVENT, error: null };
    const url = await redirectOf(actions.platformSaveChampionshipAction(EVENT, idle, form(event)));
    expect(url).toBe("/platform/championships");
    const [name, args] = mocks.rpc.mock.calls[0]!;
    expect(name).toBe("platform_save_championship");
    expect(Object.keys(args as object).sort()).toEqual(["p_championship_id", "p_payload"]);
    expect(JSON.stringify(args)).not.toContain("academy");
    // O catálogo aparece em todas as academias.
    expect(mocks.revalidated).toContain("/app/[academySlug] (layout)");
  });

  it("arquivar pela plataforma", async () => {
    mocks.platformAdmin = true;
    const result = await actions.platformArchiveChampionshipAction(EVENT, idle, form({}));
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("platform_archive_championship", {
      p_championship_id: EVENT,
    });
  });
});

describe("atletas e resultados", () => {
  it("marca o aluno no evento do bind, com a academia da URL", async () => {
    mocks.role = "instructor";
    const result = await actions.saveCompetitionEntryAction(
      ACADEMY.slug,
      EVENT,
      null,
      idle,
      form({ ...entry, championship_id: "88888888-0000-4000-8000-0000000000ff" }),
    );
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("save_competition_entry", {
      p_academy_id: ACADEMY.id,
      p_entry_id: null,
      p_payload: {
        championship_id: EVENT,
        student_id: STUDENT,
        belt: "blue",
        age_division: "adult",
        weight_division: "Leve",
        is_open_class: false,
        status: "confirmed",
      },
    });
    expectNoFormAcademy();
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/championships/${EVENT}`);
  });

  it("financeiro não marca atleta; peso medido nem vai ao banco", async () => {
    mocks.role = "financial";
    expect(
      (await actions.saveCompetitionEntryAction(ACADEMY.slug, EVENT, null, idle, form(entry)))
        .status,
    ).toBe("error");
    mocks.role = "owner";
    const weight = await actions.saveCompetitionEntryAction(
      ACADEMY.slug,
      EVENT,
      null,
      idle,
      form({ ...entry, weightDivision: "76kg" }),
    );
    expect(weight.fieldErrors?.weightDivision).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("inscrição repetida: erro no campo da categoria", async () => {
    mocks.rpcResult = { data: null, error: { message: "competition_entry_duplicate" } };
    const result = await actions.saveCompetitionEntryAction(
      ACADEMY.slug,
      EVENT,
      ENTRY,
      idle,
      form(entry),
    );
    expect(result.fieldErrors?.weightDivision).toEqual([
      translateDbError({ message: "competition_entry_duplicate" }),
    ]);
  });

  it("tira o atleta, lança e apaga o resultado da inscrição do bind", async () => {
    await actions.deleteCompetitionEntryAction(ACADEMY.slug, EVENT, ENTRY, idle, form({}));
    await actions.recordCompetitionResultAction(
      ACADEMY.slug,
      EVENT,
      ENTRY,
      idle,
      form({ placement: "bronze", notes: "" }),
    );
    await actions.clearCompetitionResultAction(ACADEMY.slug, EVENT, ENTRY, idle, form({}));
    expect(mocks.rpc.mock.calls).toEqual([
      ["delete_competition_entry", { p_academy_id: ACADEMY.id, p_entry_id: ENTRY }],
      [
        "record_competition_result",
        { p_academy_id: ACADEMY.id, p_entry_id: ENTRY, p_placement: "bronze", p_notes: null },
      ],
      ["clear_competition_result", { p_academy_id: ACADEMY.id, p_entry_id: ENTRY }],
    ]);
  });

  it("resultado antes do evento: erro do banco traduzido", async () => {
    mocks.rpcResult = { data: null, error: { message: "competition_result_too_early" } };
    const result = await actions.recordCompetitionResultAction(
      ACADEMY.slug,
      EVENT,
      ENTRY,
      idle,
      form({ placement: "gold" }),
    );
    expect(result.message).toBe(translateDbError({ message: "competition_result_too_early" }));
  });

  it("ids inválidos e resultado fora da lista nem vão ao banco", async () => {
    expect(
      (await actions.deleteCompetitionEntryAction(ACADEMY.slug, EVENT, "x", idle, form({}))).status,
    ).toBe("error");
    expect(
      (
        await actions.recordCompetitionResultAction(
          ACADEMY.slug,
          "x",
          ENTRY,
          idle,
          form({ placement: "gold" }),
        )
      ).status,
    ).toBe("error");
    const bad = await actions.recordCompetitionResultAction(
      ACADEMY.slug,
      EVENT,
      ENTRY,
      idle,
      form({ placement: "fourth" }),
    );
    expect(bad.fieldErrors?.placement).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
