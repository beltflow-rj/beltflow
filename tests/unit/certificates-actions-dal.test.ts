import { beforeEach, describe, expect, it, vi } from "vitest";

// DAL dos certificados (src/lib/data/certificates.ts), com o Supabase simulado: o papel é
// conferido antes de qualquer leitura, toda consulta filtra a academia do contexto (nunca outra),
// e o logo só é lido do caminho da própria academia.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const OTHER_ACADEMY_ID = "22222222-0000-4000-8000-000000000002";
const CERTIFICATE_ID = "66666666-0000-4000-8000-000000000001";
const LOGO = `${ACADEMY_ID}/certificate-logo-88888888-0000-4000-8000-000000000001.png`;

const mocks = vi.hoisted(() => ({
  calls: [] as [string, ...unknown[]][],
  result: { data: null as unknown, error: null as unknown },
  /** Resultado por tabela (quando há), no lugar de `result`. */
  byTable: {} as Record<string, { data: unknown; error: unknown }>,
  table: "",
  rpc: vi.fn(),
  download: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    // Construtor de consulta que registra cada chamada e devolve mocks.result no fim.
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "in", "order", "limit"]) {
      builder[method] = (...args: unknown[]) => {
        mocks.calls.push([method, ...args]);
        return builder;
      };
    }
    const result = () => mocks.byTable[mocks.table] ?? mocks.result;
    builder.maybeSingle = async () => result();
    builder.then = (resolve: (value: unknown) => unknown) => resolve(result());
    return {
      from: (table: string) => {
        mocks.calls.push(["from", table]);
        mocks.table = table;
        return builder;
      },
      rpc: mocks.rpc,
      storage: {
        from: (bucket: string) => {
          mocks.calls.push(["storage", bucket]);
          return { download: mocks.download };
        },
      },
    };
  },
}));

const dal = await import("@/lib/data/certificates");

function ctx(role: string, academyId = ACADEMY_ID) {
  return {
    academy: { id: academyId, name: "Academia A", slug: "academia-a" },
    membership: { id: "m", role: role as "owner", permissions: [] },
    user: { id: "u", email: "u@beltflow.test", fullName: "U" },
  };
}

const SNAPSHOT = {
  student_name: "Aluno",
  belt_color: "blue",
  degree: 0,
  is_kids_belt: false,
  graduated_on: "2026-12-10",
  academy_name: "Academia A",
  academy_city: null,
  approver_name: null,
  approver_belt: null,
  approver_degree: null,
  template_key: "classic",
  accent_color: "#1D4ED8",
  title: "Certificado",
  body: "Certificamos que {nome}.",
  lineage_line: null,
  extra_signatures: [],
  logo_path: null,
  number: "2026-0001",
  issued_on: "2026-12-10",
};

const ROW = {
  id: CERTIFICATE_ID,
  graduation_id: "55555555-0000-4000-8000-000000000001",
  number: "2026-0001",
  snapshot: SNAPSHOT,
  settings_version: 1,
  render_version: 1,
  issued_by: "u",
  issued_at: "2026-12-10T12:00:00Z",
  revoked_by: null,
  revoked_at: null,
  revocation_reason: null,
};

/** O banco devolve este nome de quem aprovou (certificate_approver_names). */
const currentName = (name: string) =>
  mocks.rpc.mockResolvedValue({
    data: [{ certificate_id: CERTIFICATE_ID, approver_name: name }],
    error: null,
  });

beforeEach(() => {
  mocks.calls = [];
  mocks.result = { data: null, error: null };
  mocks.byTable = {};
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  mocks.download.mockReset();
  mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array([1, 2])]), error: null });
});

describe("papel conferido antes de ler", () => {
  it("o financeiro não lê certificado, lista nem logo", async () => {
    const financial = ctx("financial");
    expect(await dal.getCertificate(financial, CERTIFICATE_ID)).toBeNull();
    expect(await dal.listActiveCertificatesForDate(financial, "2026-12-10")).toEqual([]);
    expect((await dal.listCertificatesForGraduations(financial, [CERTIFICATE_ID])).size).toBe(0);
    expect(
      await dal.listCertificateCandidates(financial, { from: "2026-12-01", to: "2026-12-31" }),
    ).toEqual([]);
    expect(await dal.getCertificateLogo(financial, LOGO)).toBeNull();
    expect(mocks.calls).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o modelo: só dono e admin", async () => {
    for (const role of ["instructor", "financial"]) {
      expect(await dal.getCurrentCertificateSettings(ctx(role))).toBeNull();
      expect(await dal.getCertificateSettingsVersion(ctx(role), 1)).toBeNull();
    }
    expect(mocks.calls).toEqual([]);
  });
});

describe("escopo da academia", () => {
  it("getCertificate filtra a academia do contexto e devolve o snapshot", async () => {
    mocks.result = { data: ROW, error: null };
    currentName("Mestre de Hoje");
    const found = await dal.getCertificate(ctx("instructor"), CERTIFICATE_ID);
    // Só o nome de quem aprovou é o atual; o resto é o retrato da emissão.
    expect(found).toMatchObject({
      id: CERTIFICATE_ID,
      number: "2026-0001",
      snapshot: { ...SNAPSHOT, approver_name: "Mestre de Hoje" },
    });
    expect(mocks.rpc).toHaveBeenCalledWith("certificate_approver_names", {
      p_academy_id: ACADEMY_ID,
      p_certificate_ids: [CERTIFICATE_ID],
    });
    expect(mocks.calls).toContainEqual(["from", "certificates"]);
    expect(mocks.calls).toContainEqual(["eq", "academy_id", ACADEMY_ID]);
    expect(mocks.calls).toContainEqual(["eq", "id", CERTIFICATE_ID]);
  });

  it("sem o nome atual (falha ou certificado que faltou na resposta): erro, e não o nome antigo", async () => {
    mocks.result = { data: ROW, error: null };
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(dal.getCertificate(ctx("owner"), CERTIFICATE_ID)).rejects.toThrow();
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(dal.getCertificate(ctx("owner"), CERTIFICATE_ID)).rejects.toThrow();
  });

  it("dia sem certificado: não pede nomes", async () => {
    mocks.result = { data: [], error: null };
    expect(await dal.listActiveCertificatesForDate(ctx("admin"), "2026-12-10")).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("id que não é UUID não chega ao banco", async () => {
    expect(await dal.getCertificate(ctx("owner"), "1 or 1=1")).toBeNull();
    expect(mocks.calls).toEqual([]);
  });

  it("snapshot malformado vira erro, não PDF quebrado", async () => {
    mocks.result = { data: { ...ROW, snapshot: { number: "2026-0001" } }, error: null };
    await expect(dal.getCertificate(ctx("owner"), CERTIFICATE_ID)).rejects.toThrow();
  });

  it("impressão do dia: só ativos da academia, por número", async () => {
    mocks.result = { data: [ROW], error: null };
    currentName("Mestre de Hoje");
    const found = await dal.listActiveCertificatesForDate(ctx("admin"), "2026-12-10");
    expect(found.map((c) => c.snapshot.approver_name)).toEqual(["Mestre de Hoje"]);
    expect(mocks.calls).toEqual(
      expect.arrayContaining([
        ["eq", "academy_id", ACADEMY_ID],
        ["is", "revoked_at", null],
        ["eq", "snapshot->>graduated_on", "2026-12-10"],
        ["order", "number"],
      ]),
    );
  });

  it("candidatos: a RPC recebe a academia do contexto; período inválido ou longo demais não consulta", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          graduation_id: "g",
          student_id: "s",
          student_name: "Aluno",
          belt_color: "blue",
          degree: 0,
          graduated_on: "2026-12-10",
          approver_name: null,
          certificate_id: null,
          certificate_number: null,
          revoked: false,
          certifiable: true,
        },
      ],
      error: null,
    });
    const list = await dal.listCertificateCandidates(ctx("instructor"), {
      from: "2026-09-01",
      to: "2026-12-31",
    });
    expect(list).toEqual([
      {
        graduationId: "g",
        studentId: "s",
        studentName: "Aluno",
        beltColor: "blue",
        degree: 0,
        graduatedOn: "2026-12-10",
        approverName: null,
        certificateId: null,
        certificateNumber: null,
        revoked: false,
        issuedByName: null,
        revokedByName: null,
        certifiable: true,
      },
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith("certificate_candidates", {
      p_academy_id: ACADEMY_ID,
      p_from: "2026-09-01",
      p_to: "2026-12-31",
    });
    mocks.rpc.mockClear();
    for (const period of [
      { from: "2026-12-31", to: "2026-12-01" },
      { from: "2025-01-01", to: "2026-12-31" },
      { from: "2026-02-30", to: "2026-03-01" },
    ])
      expect(await dal.listCertificateCandidates(ctx("owner"), period)).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("certificados da ficha: agrupa por graduação, ignora ids inválidos e marca os cancelados", async () => {
    const g = ROW.graduation_id;
    mocks.result = {
      data: [
        { ...ROW, id: "a", revoked_at: null },
        { ...ROW, id: "b", revoked_at: "2026-12-01T00:00:00Z", revocation_reason: "Erro" },
      ],
      error: null,
    };
    const map = await dal.listCertificatesForGraduations(ctx("owner"), [g, g, "x"]);
    expect(map.get(g)?.map((c) => [c.id, c.revoked])).toEqual([
      ["a", false],
      ["b", true],
    ]);
    expect(mocks.calls).toContainEqual(["in", "graduation_id", [g]]);
    expect(mocks.calls).toContainEqual(["eq", "academy_id", ACADEMY_ID]);
  });

  it("certificados da ficha: nomes de quem emitiu e cancelou em todos, lidos dos perfis (RLS)", async () => {
    const g = ROW.graduation_id;
    const issuer = "99999999-0000-4000-8000-000000000001";
    const revoker = "99999999-0000-4000-8000-000000000002";
    const gone = "99999999-0000-4000-8000-000000000003";
    mocks.byTable = {
      certificates: {
        data: [
          { ...ROW, id: "a", issued_by: issuer, revoked_at: null },
          { ...ROW, id: "b", issued_by: gone, revoked_by: revoker, revoked_at: "2026-12-01" },
        ],
        error: null,
      },
      profiles: {
        data: [
          { id: issuer, full_name: "Mestre Emissor" },
          { id: revoker, full_name: "Dona" },
        ],
        error: null,
      },
    };
    const map = await dal.listCertificatesForGraduations(ctx("owner"), [g]);
    expect(map.get(g)?.map((c) => [c.id, c.issuedByName, c.revokedByName])).toEqual([
      ["a", "Mestre Emissor", null],
      ["b", null, "Dona"],
    ]);
    expect(mocks.calls).toContainEqual(["from", "profiles"]);
    expect(mocks.calls).toContainEqual(["in", "id", [issuer, gone, revoker]]);
  });
});

describe("logo", () => {
  it("só o caminho da própria academia, no padrão do banco", () => {
    expect(dal.isCertificateLogoPath(ACADEMY_ID, LOGO)).toBe(true);
    expect(dal.isCertificateLogoPath(ACADEMY_ID, LOGO.replace(".png", ".jpg"))).toBe(true);
    expect(dal.isCertificateLogoPath(OTHER_ACADEMY_ID, LOGO)).toBe(false);
    expect(dal.isCertificateLogoPath(ACADEMY_ID, LOGO.replace(".png", ".webp"))).toBe(false);
    expect(
      dal.isCertificateLogoPath(ACADEMY_ID, `${ACADEMY_ID}/../${OTHER_ACADEMY_ID}/x.png`),
    ).toBe(false);
  });

  it("logo de outra academia não é baixado", async () => {
    expect(await dal.getCertificateLogo(ctx("owner", OTHER_ACADEMY_ID), LOGO)).toBeNull();
    expect(await dal.getCertificateLogo(ctx("owner"), null)).toBeNull();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("dono, admin e professor leem do bucket privado com a própria sessão", async () => {
    for (const role of ["owner", "admin", "instructor"]) {
      expect(await dal.getCertificateLogo(ctx(role), LOGO)).toEqual(new Uint8Array([1, 2]));
    }
    expect(mocks.calls).toContainEqual(["storage", "academy-assets"]);
    expect(mocks.download).toHaveBeenCalledWith(LOGO);
  });

  it("arquivo que não existe, ou que a policy não mostra: o certificado sai sem logo", async () => {
    // O Storage responde 400, com o "404" no corpo.
    mocks.download.mockResolvedValue({
      data: null,
      error: { message: "Object not found", status: 400, statusCode: "404" },
    });
    expect(await dal.getCertificateLogo(ctx("owner"), LOGO)).toBeNull();
  });

  it.each([
    ["Storage fora do ar", { message: "Service Unavailable", status: 503, statusCode: "503" }],
    ["sem rede (o erro não traz código)", { message: "fetch failed" }],
    ["acesso recusado", { message: "Unauthorized", status: 400, statusCode: "403" }],
  ])("%s: lança, em vez de sair sem logo em silêncio", async (_case, error) => {
    mocks.download.mockResolvedValue({ data: null, error });
    await expect(dal.getCertificateLogo(ctx("owner"), LOGO)).rejects.toThrow(
      "Falha ao ler o logo da academia.",
    );
  });

  it("arquivo acima do teto não entra no PDF", async () => {
    const file = (bytes: number) => ({ data: new Blob([new Uint8Array(bytes)]), error: null });
    mocks.download.mockResolvedValue(file(2 * 1024 * 1024 + 1));
    expect(await dal.getCertificateLogo(ctx("owner"), LOGO)).toBeNull();
    mocks.download.mockResolvedValue(file(2 * 1024 * 1024));
    expect((await dal.getCertificateLogo(ctx("owner"), LOGO))?.byteLength).toBe(2 * 1024 * 1024);
  });
});

describe("listStudentCertificateSteps", () => {
  const STUDENT = "44444444-0000-4000-8000-000000000001";
  const G = "55555555-0000-4000-8000-000000000001";
  const candidate = (studentId: string) => ({
    graduation_id: G,
    student_id: studentId,
    student_name: "Aluno",
    belt_color: "blue",
    degree: 0,
    graduated_on: "2026-12-10",
    approver_name: "Mestre",
    certificate_id: CERTIFICATE_ID,
    certificate_number: "2026-0001",
    revoked: false,
    issued_by_name: "Mestre Emissor",
    revoked_by_name: null,
    // Grau já emitido com a marca da academia desligada (20261224000300): vem, sem poder emitir.
    certifiable: false,
  });

  it("pede só o aluno (histórico inteiro) e junta os certificados de cada passo", async () => {
    mocks.rpc.mockResolvedValue({ data: [candidate(STUDENT)], error: null });
    mocks.result = { data: [{ ...ROW, graduation_id: G }], error: null };
    const steps = await dal.listStudentCertificateSteps(ctx("instructor"), STUDENT);
    expect(mocks.rpc).toHaveBeenCalledWith("certificate_candidates", {
      p_academy_id: ACADEMY_ID,
      p_student_id: STUDENT,
      p_from: "1900-01-01",
      p_to: "9999-12-31",
    });
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      graduationId: G,
      certificateNumber: "2026-0001",
      issuedByName: "Mestre Emissor",
      revokedByName: null,
      certifiable: false,
    });
    expect(steps[0]?.certificates.map((c) => c.id)).toEqual([CERTIFICATE_ID]);
  });

  it("linha de outro aluno é descartada; financeiro e id inválido não consultam", async () => {
    mocks.rpc.mockResolvedValue({ data: [candidate("outro")], error: null });
    expect(await dal.listStudentCertificateSteps(ctx("owner"), STUDENT)).toEqual([]);
    mocks.rpc.mockClear();
    expect(await dal.listStudentCertificateSteps(ctx("financial"), STUDENT)).toEqual([]);
    expect(await dal.listStudentCertificateSteps(ctx("owner"), "x")).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
