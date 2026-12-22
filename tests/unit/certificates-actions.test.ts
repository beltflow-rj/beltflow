import { beforeEach, describe, expect, it, vi } from "vitest";

// Server Actions dos certificados (Sprint 06a), com o servidor simulado:
// - permissão: emitir e cancelar só quem aprova graduação (dono, ou professor com a marca); o
//   modelo só o dono; o "certificado nos graus" só o Super Admin. Quem não pode não chega à RPC;
// - escopo: a academia vem do slug (requireAcademy), nunca do formulário; todo id do cliente é
//   conferido contra ela ANTES da RPC;
// - idempotência: requestId obrigatório e UUID;
// - logo: PNG ou JPEG até 1 MB, tipo pelos bytes, caminho <academia>/certificate-logo-<uuid>.<ext>;
// - erros do banco viram português; revalidação com o slug canônico.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "22222222-0000-4000-8000-000000000002";
const USER_ID = "33333333-0000-4000-8000-000000000003";
const OTHER_USER_ID = "33333333-0000-4000-8000-000000000004";
const STUDENT_ID = "44444444-0000-4000-8000-000000000001";
const GRADUATION_ID = "55555555-0000-4000-8000-000000000001";
const CERTIFICATE_ID = "66666666-0000-4000-8000-000000000001";
const REQUEST_ID = "77777777-0000-4000-8000-000000000001";
const NOT_FOUND = "Registro não encontrado.";
const FORBIDDEN = "Você não tem permissão para esta ação.";
const GENERIC = "Não foi possível concluir a ação. Tente de novo.";
const CURRENT_LOGO = `${ACADEMY.id}/certificate-logo-88888888-0000-4000-8000-000000000001.png`;

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  platformAdmin: false,
  role: "owner" as string,
  permissions: [] as string[],
  scope: {
    graduationStudent: "44444444-0000-4000-8000-000000000001" as string | null,
    certificate: {
      issuedBy: "33333333-0000-4000-8000-000000000003",
      studentId: "44444444-0000-4000-8000-000000000001",
    } as { issuedBy: string; studentId: string | null } | null,
    throws: false,
  },
  currentLogo: null as string | null,
  numberThrows: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    storage: {
      from: (bucket: string) => {
        mocks.from(bucket);
        return { upload: mocks.upload, remove: mocks.remove };
      },
    },
  }),
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: USER_ID, email: "staff@beltflow.test", fullName: "Equipe" }),
  isPlatformAdmin: async () => mocks.platformAdmin,
  checkPlatformAdmin: async () => mocks.platformAdmin,
}));
vi.mock("@/lib/data/academies", () => ({
  // A URL pode trazer o slug em outra forma; a academia resolvida tem o canônico.
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
    user: { id: USER_ID, email: "dono@beltflow.test", fullName: "Dono" },
  }),
}));
vi.mock("@/lib/data/certificates", () => ({
  ACADEMY_ASSETS_BUCKET: "academy-assets",
  graduationStudentId: async () => {
    if (mocks.scope.throws) throw new Error("db");
    return mocks.scope.graduationStudent;
  },
  certificateScope: async () => {
    if (mocks.scope.throws) throw new Error("db");
    return mocks.scope.certificate;
  },
  getCurrentCertificateSettings: async () => ({ version: 3, logoPath: mocks.currentLogo }),
  certificateNumber: async () => {
    if (mocks.numberThrows) throw new Error("db");
    return "2026-0004";
  },
}));

const actions = await import("@/features/certificates/actions");
const { RENDER_VERSION } = await import("@/lib/certificates/types");
const { CERTIFICATE_LOGO_MAX_BYTES } = await import("@/lib/certificates/settings-schema");
const { GRADUATION_APPROVE } = await import("@/lib/permissions/roles");
const { translateDbError } = await import("@/lib/errors");

const idle = { status: "idle" as const };

function form(values: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// Cabeçalhos legíveis: assinatura + IHDR (PNG) e SOF0 (JPEG), com as dimensões.
function pngHeader(width: number, height: number, interlace = 0): number[] {
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  return [
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...[0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52],
    ...be32(width),
    ...be32(height),
    8,
    6,
    0,
    0,
    interlace,
  ];
}
function jpegHeader(width: number, height: number): number[] {
  return [
    0xff,
    0xd8,
    0xff,
    0xc0,
    0,
    0x11,
    8,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    3,
  ];
}
const PNG = pngHeader(400, 200);
const JPEG = jpegHeader(400, 200);
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

function image(signature: number[], type: string, size = 2048, name = "logo"): File {
  const bytes = new Uint8Array(size);
  bytes.set(signature);
  return new File([bytes], name, { type });
}

const settingsFields = {
  templateKey: "modern",
  accentColor: "#1d4ed8",
  title: "Certificado de Graduação",
  body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
  lineageLine: "Linhagem: Mestre A > Mestre B",
  signature1Name: "Ana Souza",
  signature1Role: "Professora",
};

const ALL = {
  issue: () =>
    actions.issueCertificateAction(
      "academia-a",
      GRADUATION_ID,
      idle,
      form({ requestId: REQUEST_ID }),
    ),
  issueForDate: () =>
    actions.issueCertificatesForDateAction("academia-a", "2026-12-10", idle, form({})),
  revoke: () =>
    actions.revokeCertificateAction(
      "academia-a",
      CERTIFICATE_ID,
      idle,
      form({ reason: "Nome com erro" }),
    ),
};

beforeEach(() => {
  mocks.numberThrows = false;
  mocks.rpc.mockReset();
  mocks.rpc.mockImplementation(async (fn: string) => ({
    data:
      fn === "issue_certificates_for_date"
        ? 2
        : fn === "save_certificate_settings"
          ? 4
          : fn === "issue_certificate"
            ? CERTIFICATE_ID
            : null,
    error: null,
  }));
  mocks.upload.mockReset();
  mocks.upload.mockResolvedValue({ data: { path: "x" }, error: null });
  mocks.remove.mockReset();
  mocks.remove.mockImplementation(async (paths: string[]) => ({
    data: paths.map((name) => ({ name })),
    error: null,
  }));
  mocks.from.mockClear();
  mocks.revalidatePath.mockClear();
  mocks.platformAdmin = false;
  mocks.role = "owner";
  mocks.permissions = [];
  mocks.scope.graduationStudent = STUDENT_ID;
  mocks.scope.certificate = { issuedBy: USER_ID, studentId: STUDENT_ID };
  mocks.scope.throws = false;
  mocks.currentLogo = null;
});

describe("permissão: emitir e cancelar só quem aprova graduação", () => {
  it.each([
    ["admin", []],
    ["admin", [GRADUATION_APPROVE]],
    ["financial", []],
    ["instructor", []],
    ["instructor", ["outra.permissao"]],
  ])("%s %j recebe 'sem permissão' e a RPC não é chamada", async (role, permissions) => {
    mocks.role = role;
    mocks.permissions = permissions;
    for (const run of Object.values(ALL)) {
      expect(await run()).toMatchObject({ status: "error", message: FORBIDDEN });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["owner", []],
    ["instructor", [GRADUATION_APPROVE]],
  ])("%s %j chega às RPCs", async (role, permissions) => {
    mocks.role = role;
    mocks.permissions = permissions;
    for (const run of Object.values(ALL)) expect((await run()).status).toBe("success");
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual([
      "issue_certificate",
      "issue_certificates_for_date",
      "revoke_certificate",
    ]);
  });

  it("o modelo: só o dono salva", async () => {
    for (const role of ["admin", "instructor", "financial"]) {
      mocks.role = role;
      mocks.permissions = [GRADUATION_APPROVE];
      const result = await actions.saveCertificateSettingsAction(
        "academia-a",
        idle,
        form(settingsFields),
      );
      expect(result, role).toMatchObject({ status: "error", message: FORBIDDEN });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

describe("escopo: a academia vem da URL, ids de outra academia não chegam à RPC", () => {
  it("emitir: graduação de outra academia (ou inexistente) dá 'não encontrado'", async () => {
    mocks.scope.graduationStudent = null;
    expect(await ALL.issue()).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("emitir: id que não é UUID dá 'não encontrado' sem consultar nada", async () => {
    const result = await actions.issueCertificateAction(
      "academia-a",
      "1; drop table certificates",
      idle,
      form({ requestId: REQUEST_ID }),
    );
    expect(result).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("cancelar: certificado de outra academia dá 'não encontrado'", async () => {
    mocks.scope.certificate = null;
    expect(await ALL.revoke()).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("falha na conferência vira o erro genérico, sem RPC", async () => {
    mocks.scope.throws = true;
    expect(await ALL.issue()).toMatchObject({ status: "error", message: GENERIC });
    expect(await ALL.revoke()).toMatchObject({ status: "error", message: GENERIC });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("academy_id no formulário é ignorado: as RPCs recebem a academia da URL", async () => {
    const extra = { academy_id: OTHER_ACADEMY_ID, academyId: OTHER_ACADEMY_ID };
    await actions.issueCertificateAction(
      "academia-a",
      GRADUATION_ID,
      idle,
      form({ requestId: REQUEST_ID, ...extra }),
    );
    await actions.issueCertificatesForDateAction("academia-a", "2026-12-10", idle, form(extra));
    await actions.saveCertificateSettingsAction(
      "academia-a",
      idle,
      form({ ...settingsFields, ...extra }),
    );
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "issue_certificate", {
      p_graduation_id: GRADUATION_ID,
      p_request_id: REQUEST_ID,
      p_render_version: RENDER_VERSION,
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "issue_certificates_for_date", {
      p_academy_id: ACADEMY.id,
      p_date: "2026-12-10",
      p_render_version: RENDER_VERSION,
    });
    expect(mocks.rpc.mock.calls[2]?.[1]).toMatchObject({ p_academy_id: ACADEMY.id });
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain(OTHER_ACADEMY_ID);
  });

  it("revalida com o slug canônico: lista, Graduação e a ficha do aluno", async () => {
    await actions.issueCertificateAction(
      "ACADEMIA-A",
      GRADUATION_ID,
      idle,
      form({ requestId: REQUEST_ID }),
    );
    const paths = mocks.revalidatePath.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/app/academia-a/graduation/certificates",
        "/app/academia-a/graduation",
        `/app/academia-a/students/${STUDENT_ID}`,
      ]),
    );
  });
});

describe("emitir: requestId (idempotência)", () => {
  it.each([
    ["sem requestId", {}],
    ["vazio", { requestId: "" }],
    ["malformado", { requestId: "abc" }],
    ["quase UUID", { requestId: `${REQUEST_ID}0` }],
  ])("%s: a ação recusa sem chamar a RPC", async (_label, values) => {
    const result = await actions.issueCertificateAction(
      "academia-a",
      GRADUATION_ID,
      idle,
      form(values),
    );
    expect(result).toMatchObject({ status: "error", message: GENERIC });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sucesso devolve o id e o número do certificado", async () => {
    expect(await ALL.issue()).toEqual({
      status: "success",
      message: "Certificado nº 2026-0004 emitido.",
      data: { certificateId: CERTIFICATE_ID, number: "2026-0004" },
    });
  });

  it("falha ao ler o número não desfaz a emissão: sucesso sem o número", async () => {
    mocks.numberThrows = true;
    expect(await ALL.issue()).toEqual({
      status: "success",
      message: "Certificado emitido.",
      data: { certificateId: CERTIFICATE_ID, number: null },
    });
  });

  it("erro do banco vira português (certificado já emitido, passo sem certificado)", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "certificate_already_issued" },
    });
    expect((await ALL.issue()).message).toMatch(/já tem um certificado ativo/);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "certificate_not_eligible" } });
    expect((await ALL.issue()).message).toMatch(/não gera certificado/);
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "relation x does not exist" },
    });
    expect((await ALL.issue()).message).toBe(GENERIC);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("emitir todos desta data", () => {
  it.each(["", "2026-02-30", "10/12/2026", "2026-12-10T00:00"])(
    "data inválida (%s) não chega à RPC",
    async (date) => {
      const result = await actions.issueCertificatesForDateAction(
        "academia-a",
        date,
        idle,
        form({}),
      );
      expect(result.status).toBe("error");
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("conta os emitidos e diz quando não havia nada a emitir", async () => {
    expect(await ALL.issueForDate()).toMatchObject({
      status: "success",
      message: "2 certificados emitidos.",
      data: { issued: 2 },
    });
    mocks.rpc.mockResolvedValueOnce({ data: 0, error: null });
    expect((await ALL.issueForDate()).message).toMatch(/Nenhum certificado novo/);
  });
});

describe("cancelar", () => {
  it("motivo de 3 a 300 caracteres; fora disso nem chega à RPC", async () => {
    for (const reason of ["", "ab", "x".repeat(301)]) {
      const result = await actions.revokeCertificateAction(
        "academia-a",
        CERTIFICATE_ID,
        idle,
        form({ reason }),
      );
      expect(result.fieldErrors?.reason, reason).toBeDefined();
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o professor com a marca não cancela o certificado de outra pessoa", async () => {
    mocks.role = "instructor";
    mocks.permissions = [GRADUATION_APPROVE];
    mocks.scope.certificate = { issuedBy: OTHER_USER_ID, studentId: STUDENT_ID };
    expect((await ALL.revoke()).message).toMatch(
      /só pode cancelar os certificados que você emitiu/,
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o dono cancela o de outra pessoa; o motivo vai sem os espaços das pontas", async () => {
    mocks.scope.certificate = { issuedBy: OTHER_USER_ID, studentId: STUDENT_ID };
    const result = await actions.revokeCertificateAction(
      "academia-a",
      CERTIFICATE_ID,
      idle,
      form({ reason: "  Nome com erro  " }),
    );
    expect(result).toEqual({ status: "success", message: "Certificado cancelado." });
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_certificate", {
      p_certificate_id: CERTIFICATE_ID,
      p_reason: "Nome com erro",
    });
  });

  it("já cancelado: a mensagem do banco em português", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "certificate_already_revoked" },
    });
    expect((await ALL.revoke()).message).toBe("Este certificado já foi cancelado.");
  });
});

describe("modelo do certificado e o logo", () => {
  const save = (values: Record<string, string | File>) =>
    actions.saveCertificateSettingsAction(
      "academia-a",
      idle,
      form({ ...settingsFields, ...values }),
    );

  it("sem logo novo: a versão nova mantém o logo atual, com os campos normalizados", async () => {
    mocks.currentLogo = CURRENT_LOGO;
    expect(await save({})).toEqual({
      status: "success",
      message: "Modelo salvo. Os próximos certificados saem assim; os já emitidos não mudam.",
      data: { version: 4 },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith("save_certificate_settings", {
      p_academy_id: ACADEMY.id,
      p_template_key: "modern",
      p_accent_color: "#1D4ED8",
      p_title: "Certificado de Graduação",
      p_body: settingsFields.body,
      p_lineage_line: "Linhagem: Mestre A > Mestre B",
      p_extra_signatures: [{ name: "Ana Souza", role: "Professora" }],
      p_logo_path: CURRENT_LOGO,
    });
    const paths = mocks.revalidatePath.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(["/app/academia-a/settings/certificate", "/app/academia-a/settings"]);
  });

  it("removeLogo tira o logo", async () => {
    mocks.currentLogo = CURRENT_LOGO;
    await save({ removeLogo: "on" });
    expect(mocks.rpc.mock.calls[0]?.[1]).toMatchObject({ p_logo_path: null });
  });

  it("campos inválidos não enviam o logo nem chamam a RPC", async () => {
    const result = await save({ body: "Olá {aluno}, parabéns!", logo: image(PNG, "image/png") });
    expect(result.fieldErrors?.body).toBeDefined();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["PNG", PNG, "image/png", "png"],
    ["JPEG", JPEG, "image/jpeg", "jpg"],
    ["JPEG sem tipo informado", JPEG, "", "jpg"],
  ])("%s: envia com nome novo na pasta da academia e liga à versão", async (_l, sig, type, ext) => {
    await save({ logo: image(sig, type) });
    expect(mocks.from).toHaveBeenCalledWith("academy-assets");
    const [path, , options] = mocks.upload.mock.calls[0] ?? [];
    expect(path).toMatch(
      new RegExp(
        `^${ACADEMY.id}/certificate-logo-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.${ext}$`,
      ),
    );
    expect(options).toEqual({
      contentType: ext === "png" ? "image/png" : "image/jpeg",
      upsert: false,
    });
    expect(mocks.rpc.mock.calls[0]?.[1]).toMatchObject({ p_logo_path: path });
  });

  it.each([
    ["GIF com tipo de PNG", GIF, "image/png"],
    ["WebP", WEBP, "image/webp"],
    ["WebP com tipo de PNG", WEBP, "image/png"],
    ["PNG com tipo de JPEG", PNG, "image/jpeg"],
    ["JPEG com tipo de SVG", JPEG, "image/svg+xml"],
    ["texto com tipo de PNG", [0x3c, 0x73, 0x76, 0x67], "image/png"],
  ])("tipo recusado (%s): nada sobe e a RPC não é chamada", async (_label, sig, type) => {
    const result = await save({ logo: image(sig, type) });
    expect(result).toMatchObject({ status: "error", message: "Use um logo PNG ou JPG." });
    expect(result.fieldErrors?.logo).toBeDefined();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [
      "PNG de 16000 × 16000 (cabe em 1 MB, mas vira gigabytes ao decodificar)",
      pngHeader(16000, 16000),
      "image/png",
    ],
    ["PNG entrelaçado", pngHeader(400, 200, 1), "image/png"],
    ["JPEG de 3000 × 100", jpegHeader(3000, 100), "image/jpeg"],
    [
      "PNG sem IHDR legível",
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d],
      "image/png",
    ],
  ])("%s é recusado antes do envio", async (_label, signature, type) => {
    const result = await save({ logo: image(signature, type) });
    expect(result.status).toBe("error");
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("acima de 1 MB é recusado; exatamente 1 MB passa", async () => {
    const big = await save({ logo: image(PNG, "image/png", CERTIFICATE_LOGO_MAX_BYTES + 1) });
    expect(big).toMatchObject({ status: "error", message: "O logo pode ter até 1 MB." });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect((await save({ logo: image(PNG, "image/png", CERTIFICATE_LOGO_MAX_BYTES) })).status).toBe(
      "success",
    );
  });

  it("arquivo vazio conta como 'sem logo novo'", async () => {
    mocks.currentLogo = CURRENT_LOGO;
    await save({ logo: new File([], "vazio.png", { type: "image/png" }) });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls[0]?.[1]).toMatchObject({ p_logo_path: CURRENT_LOGO });
  });

  it("falha no envio: mensagem própria, sem gravar o modelo", async () => {
    mocks.upload.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    const result = await save({ logo: image(PNG, "image/png") });
    expect(result.message).toBe("Não foi possível enviar o logo. Tente de novo.");
    // Só a leitura da faixa (a academia está suspensa?); nada que grave.
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["academy_billing_banner"]);
  });

  it("academia suspensa: o envio recusado diz que a academia está suspensa (SEG-B5)", async () => {
    mocks.upload.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    mocks.rpc.mockImplementationOnce(async () => ({
      data: [{ kind: "suspended", days_left: null }],
      error: null,
    }));
    const result = await save({ logo: image(PNG, "image/png") });
    expect(result.message).toBe(translateDbError({ message: "academy_suspended" }));
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["academy_billing_banner"]);
  });

  it("a RPC recusa: o logo recém-enviado sai do bucket e o erro vem em português", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "invalid_certificate_settings" },
    });
    const result = await save({ logo: image(PNG, "image/png") });
    expect(result.message).toMatch(/Revise o modelo do certificado/);
    const [path] = mocks.upload.mock.calls[0] ?? [];
    expect(mocks.remove).toHaveBeenCalledWith([path]);
  });

  it("a RPC recusa sem logo novo: nada é apagado (o logo atual segue em uso)", async () => {
    mocks.currentLogo = CURRENT_LOGO;
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "forbidden" } });
    await save({});
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe("certificado nos graus (plataforma)", () => {
  const ACADEMY_B = "99999999-0000-4000-8000-000000000009";

  it("quem não é Super Admin não chega à RPC", async () => {
    const result = await actions.setDegreeCertificatesAction(ACADEMY_B, true, idle, form({}));
    expect(result).toMatchObject({ status: "error", message: FORBIDDEN });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o Super Admin liga e desliga, e a /platform é revalidada", async () => {
    mocks.platformAdmin = true;
    expect(await actions.setDegreeCertificatesAction(ACADEMY_B, true, idle, form({}))).toEqual({
      status: "success",
      message: "Certificado nos graus ligado.",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("set_degree_certificates", {
      p_academy_id: ACADEMY_B,
      p_enabled: true,
    });
    expect(
      (await actions.setDegreeCertificatesAction(ACADEMY_B, false, idle, form({}))).message,
    ).toBe("Certificado nos graus desligado.");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/platform");
  });

  it("id que não é UUID ou valor que não é booleano não chega à RPC", async () => {
    mocks.platformAdmin = true;
    expect((await actions.setDegreeCertificatesAction("x", true, idle, form({}))).status).toBe(
      "error",
    );
    expect(
      (
        await actions.setDegreeCertificatesAction(
          ACADEMY_B,
          "true" as unknown as boolean,
          idle,
          form({}),
        )
      ).status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
