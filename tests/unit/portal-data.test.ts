import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07a, critério P6: o mínimo vai para o navegador. Cada função de src/lib/data/portal.ts
// devolve SÓ os campos da coluna "Mostra" da seção 3.4, escolhidos um a um: as linhas simuladas
// trazem, além das colunas da RPC, campos da coluna "Não mostra" (observação, justificativa,
// motivo de anulação, referência do pagamento, quem marcou, desconto...), e nenhum deles passa.
// As chaves esperadas são exatas: um campo novo não chega à página sem mudar este teste.

const SLUG = "academia-a";
const STUDENT = "22222222-0000-4000-8000-000000000001";
const CERTIFICATE = "66666666-0000-4000-8000-000000000001";

/** Campos que nunca podem chegar ao portal (seção 3.4, "Não mostra", e dados de terceiros). */
const FORBIDDEN = {
  notes: "observação da equipe",
  justification: "justificativa",
  void_reason: "motivo de anulação",
  voided_at: "2026-01-01",
  eligibility: { situation: "eligible" },
  reference: "PIX-123",
  cancel_reason: "motivo do cancelamento",
  reversal_reason: "motivo do estorno",
  discount_kind: "percent",
  discount_value: 10,
  subscription_notes: "observação da assinatura",
  recorded_by: "u-equipe",
  marked_by: "u-professor",
  instructor_name: "Professor (fictício)",
  other_students: ["Colega (fictício)"],
  academy_id: "11111111-0000-4000-8000-000000000001",
  email: "aluno@beltflow.test",
  phone: "11999999999",
  birth_date: "2000-01-01",
  token_hash: "abc",
  revoked_at: null,
  revocation_reason: "motivo",
};

const FORBIDDEN_KEYS = [
  ...Object.keys(FORBIDDEN),
  // As mesmas, como a camada de dados as nomearia.
  "voidReason",
  "cancelReason",
  "reversalReason",
  "discountKind",
  "discountValue",
  "recordedBy",
  "markedBy",
  "instructorName",
  "academyId",
  "birthDate",
  "tokenHash",
  "revokedAt",
  "revocationReason",
];

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  results: new Map<string, { data: unknown; error: { message: string } | null }>(),
  download: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.results.get(name) ?? { data: [], error: null };
    },
    storage: {
      from: (bucket: string) => ({ download: (path: string) => mocks.download(bucket, path) }),
    },
  }),
}));

const data = await import("@/lib/data/portal");

const target = {
  academy: { slug: SLUG, name: "Academia A" },
  student: {
    academySlug: SLUG,
    academyName: "Academia A",
    studentId: STUDENT,
    studentName: "Aluno (fictício)",
    relation: "self" as const,
  },
};

/** Todas as chaves (com as aninhadas, como "belt.color" e "payments[].method"). */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => keyPaths(item, `${prefix}[]`));
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    return [path, ...keyPaths(v, path)];
  });
}

const uniq = (list: string[]) => [...new Set(list)].sort();

function expectNoForbidden(value: unknown) {
  const leaf = keyPaths(value).map((p) =>
    p
      .split(/[.[\]]+/)
      .filter(Boolean)
      .pop()!,
  );
  for (const key of FORBIDDEN_KEYS) expect(leaf, key).not.toContain(key);
  const text = JSON.stringify(value);
  for (const v of ["observação", "justificativa", "motivo", "PIX-123", "Colega", "Professor"])
    expect(text, v).not.toContain(v);
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.results.clear();
  mocks.download.mockReset();
});

describe("P6: chaves exatas de cada página do portal", () => {
  it("Início", async () => {
    mocks.results.set("portal_overview", {
      data: [
        {
          ...FORBIDDEN,
          student_id: STUDENT,
          full_name: "Aluno (fictício)",
          relation: "self",
          track: "adults",
          belt: "blue",
          degree: 2,
          belt_since: "2026-01-10",
          last_graduated_on: "2026-01-10",
          present_30d: 8,
          absent_30d: 2,
          attendance_rate_30d: 80,
          present_90d: 15,
          absent_90d: 5,
          attendance_rate_90d: 75,
          weeks_streak: 3,
          next_class_name: "Adulto",
          next_class_on: "2026-12-21",
          next_class_starts_at: "19:00:00",
          next_class_duration_minutes: 60,
          next_invoice_id: "77777777-0000-4000-8000-000000000001",
          next_invoice_competence: "2026-12-01",
          next_invoice_due_on: "2026-12-10",
          next_invoice_amount_cents: 15000,
          next_invoice_paid_cents: 0,
          next_invoice_status: "open",
          next_invoice_overdue: true,
          today: "2026-12-19",
          no_class_from: "2026-12-19",
          no_class_until: "2026-12-20",
          academy_phone: "21988887777",
        },
      ],
      error: null,
    });
    const overview = await data.getPortalOverview(target);
    expect(mocks.rpc).toHaveBeenCalledWith("portal_overview", {
      p_academy_slug: SLUG,
      p_student_id: STUDENT,
    });
    expect(uniq(keyPaths(overview))).toEqual(
      uniq([
        "fullName",
        "today",
        "noClass",
        "noClass.from",
        "noClass.until",
        "academyPhone",
        "belt",
        "belt.track",
        "belt.color",
        "belt.degree",
        "belt.since",
        "attendance",
        "attendance.present30d",
        "attendance.absent30d",
        "attendance.rate30d",
        "attendance.present90d",
        "attendance.absent90d",
        "attendance.rate90d",
        "weeksStreak",
        "nextClass",
        "nextClass.className",
        "nextClass.on",
        "nextClass.startsAt",
        "nextClass.durationMinutes",
        "nextInvoice",
        "nextInvoice.competence",
        "nextInvoice.dueOn",
        "nextInvoice.amountCents",
        "nextInvoice.paidCents",
        "nextInvoice.status",
        "nextInvoice.overdue",
      ]),
    );
    expect(overview.belt).toEqual({
      track: "adults",
      color: "blue",
      degree: 2,
      since: "2026-01-10",
    });
    expect(overview.attendance).toMatchObject({ present90d: 15, absent90d: 5, rate90d: 75 });
    expect(overview.nextInvoice?.overdue).toBe(true);
    expectNoForbidden(overview);
  });

  it("Início sem faixa confirmada, sem aula e sem mensalidade: nulos, não objetos vazios", async () => {
    mocks.results.set("portal_overview", {
      data: [
        {
          full_name: "Aluno (fictício)",
          track: null,
          belt: null,
          degree: null,
          belt_since: null,
          present_30d: 0,
          absent_30d: 0,
          attendance_rate_30d: null,
          attendance_rate_90d: null,
          weeks_streak: 0,
          next_class_name: null,
          next_class_on: null,
          next_class_starts_at: null,
          next_class_duration_minutes: null,
          next_invoice_id: null,
          next_invoice_competence: null,
          next_invoice_due_on: null,
          next_invoice_amount_cents: null,
          next_invoice_paid_cents: null,
          next_invoice_status: null,
          next_invoice_overdue: null,
          today: "2026-12-19",
          no_class_from: null,
          no_class_until: null,
          academy_phone: null,
        },
      ],
      error: null,
    });
    const overview = await data.getPortalOverview(target);
    expect(overview).toMatchObject({
      belt: null,
      nextClass: null,
      nextInvoice: null,
      weeksStreak: 0,
      noClass: null,
      academyPhone: null,
    });
  });

  it("Graduação", async () => {
    mocks.results.set("portal_graduations", {
      data: [
        {
          ...FORBIDDEN,
          graduation_id: "88888888-0000-4000-8000-000000000001",
          graduated_on: "2026-01-10",
          kind: "promotion",
          track: "adults",
          belt: "blue",
          degree: 0,
          approver_name: "Mestre (fictício)",
          approver_belt: "black",
          approver_degree: 3,
        },
      ],
      error: null,
    });
    const list = await data.listPortalGraduations(target);
    expect(uniq(keyPaths(list))).toEqual(
      uniq(
        [
          "id",
          "graduatedOn",
          "kind",
          "track",
          "belt",
          "degree",
          "approverName",
          "approverBelt",
          "approverDegree",
        ].map((k) => `[].${k}`),
      ),
    );
    expectNoForbidden(list);
  });

  it("Frequência (sem quem marcou, sem outros alunos)", async () => {
    mocks.results.set("portal_attendance", {
      data: [
        {
          ...FORBIDDEN,
          session_date: "2026-12-18",
          starts_at: "19:00:00",
          class_name: "Adulto",
          status: "present",
        },
      ],
      error: null,
    });
    const list = await data.listPortalAttendance(target, { from: "2026-09-19", to: "2026-12-18" });
    expect(mocks.rpc).toHaveBeenCalledWith("portal_attendance", {
      p_academy_slug: SLUG,
      p_student_id: STUDENT,
      p_from: "2026-09-19",
      p_to: "2026-12-18",
    });
    expect(uniq(keyPaths(list))).toEqual(
      uniq(["date", "startsAt", "className", "status"].map((k) => `[].${k}`)),
    );
    expectNoForbidden(list);
  });

  it("o período da Frequência cabe no limite da RPC (até 90 dias) e nunca corta o dia de hoje", () => {
    // 01:30 em Noronha (UTC-2) é 22:30 do dia anterior em Rio Branco (UTC-5).
    const range = data.portalAttendanceRange(new Date("2026-12-19T03:30:00Z"));
    expect(range).toEqual({ from: "2026-09-20", to: "2026-12-19" });
    const days = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000;
    expect(days).toBe(data.PORTAL_ATTENDANCE_DAYS);
  });

  it("com o hoje da academia, o período são os 90 dias até hoje", () => {
    expect(data.portalAttendanceRangeFor("2026-12-19")).toEqual({
      from: "2026-09-21",
      to: "2026-12-19",
    });
  });

  it("Mensalidades (pagamentos só com data, valor e forma)", async () => {
    mocks.results.set("portal_invoices", {
      data: [
        {
          ...FORBIDDEN,
          invoice_id: "77777777-0000-4000-8000-000000000001",
          competence: "2026-11-01",
          due_on: "2026-11-10",
          amount_cents: 15000,
          paid_cents: 15000,
          status: "paid",
          overdue: false,
          payments: [
            {
              paid_on: "2026-11-09",
              amount_cents: 15000,
              method: "pix",
              reference: "PIX-123",
              recorded_by: "u-equipe",
              reversal_reason: "motivo",
            },
            { paid_on: "2026-11-09", amount_cents: 1, method: "boleto-inventado" },
          ],
        },
      ],
      error: null,
    });
    const list = await data.listPortalInvoices(target);
    expect(uniq(keyPaths(list))).toEqual(
      uniq([
        ...[
          "id",
          "competence",
          "dueOn",
          "amountCents",
          "paidCents",
          "status",
          "overdue",
          "payments",
        ].map((k) => `[].${k}`),
        "[].payments[].paidOn",
        "[].payments[].amountCents",
        "[].payments[].method",
      ]),
    );
    expect(list[0]?.payments).toEqual([
      { paidOn: "2026-11-09", amountCents: 15000, method: "pix" },
    ]);
    expectNoForbidden(list);
  });

  it("Mensalidades: a cancelada some só se outra vale no mesmo mês, e não chega ao navegador", async () => {
    const row = (invoice_id: string, competence: string, status: string) => ({
      ...{ invoice_id, competence, due_on: competence, status, overdue: false, payments: [] },
      ...{ amount_cents: 12000, paid_cents: 0 },
    });
    mocks.results.set("portal_invoices", {
      data: [
        row("refeita-cancelada", "2027-01-01", "cancelled"),
        row("refeita", "2027-01-01", "open"),
        row("paga", "2026-12-01", "paid"),
        row("antes-da-paga", "2026-12-01", "cancelled"),
        row("so-cancelada", "2026-11-01", "cancelled"),
      ],
      error: null,
    });
    expect((await data.listPortalInvoices(target)).map((i) => i.id)).toEqual([
      "refeita",
      "paga",
      "so-cancelada",
    ]);
  });

  it("o total dos filhos: soma o que falta de cada um que a conta vê, e separa o vencido", async () => {
    const row = (status: string, amount_cents: number, paid_cents = 0, overdue = false) => ({
      ...{ invoice_id: `${status}-${amount_cents}`, status, amount_cents, paid_cents, overdue },
      // Um mês para cada linha.
      ...{ competence: `2026-${amount_cents}`, due_on: "2027-01-10", payments: [], ...FORBIDDEN },
    });
    mocks.results.set("portal_invoices", {
      data: [
        row("open", 12000),
        row("partial", 10000, 4000, true),
        row("paid", 9000, 9000),
        row("cancelled", 7000),
      ],
      error: null,
    });
    const child = (studentId: string, relation: "guardian" | "self" = "guardian") => ({
      ...target.student,
      studentId,
      relation,
    });
    const portal = (...students: ReturnType<typeof child>[]) => ({
      academy: target.academy,
      students,
    });
    const family = await data.getFamilyOpen(portal(child("me", "self"), child("a"), child("b")));
    expect(family).toEqual({ openCents: 36000, overdueCents: 12000 });
    // Filho por filho, com o slug da URL: quem decide o que a conta vê é o banco. O próprio adulto não entra.
    expect(mocks.rpc.mock.calls).toEqual(
      ["a", "b"].map((id) => ["portal_invoices", { p_academy_slug: SLUG, p_student_id: id }]),
    );
    mocks.rpc.mockReset();
    for (const students of [[child("a")], [child("me", "self"), child("a")], []])
      expect(await data.getFamilyOpen(portal(...students))).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("Certificados (só ativos; sem snapshot nem motivo de cancelamento)", async () => {
    mocks.results.set("portal_certificates", {
      data: [
        {
          ...FORBIDDEN,
          snapshot: { student_name: "x" },
          certificate_id: CERTIFICATE,
          number: "2026-0001",
          issued_on: "2026-01-12",
          graduated_on: "2026-01-10",
          belt: "blue",
          degree: 0,
          is_kids_belt: false,
        },
      ],
      error: null,
    });
    const list = await data.listPortalCertificates(target);
    expect(uniq(keyPaths(list))).toEqual(
      uniq(
        ["id", "number", "issuedOn", "graduatedOn", "belt", "degree", "isKidsBelt"].map(
          (k) => `[].${k}`,
        ),
      ),
    );
    expectNoForbidden(list);
    expect(data.portalCertificatePdfPath(SLUG, CERTIFICATE)).toBe(
      `/portal/${SLUG}/certificados/${CERTIFICATE}/pdf`,
    );
  });

  it("Horários (sem professor, sem outras turmas)", async () => {
    mocks.results.set("portal_schedule", {
      data: [
        {
          ...FORBIDDEN,
          class_name: "Adulto",
          weekday: 1,
          starts_at: "19:00:00",
          duration_minutes: 60,
          today: "2026-12-19",
        },
      ],
      error: null,
    });
    const list = await data.listPortalSchedule(target);
    expect(uniq(keyPaths(list))).toEqual(
      uniq(["className", "weekday", "startsAt", "durationMinutes"].map((k) => `[].${k}`)),
    );
    expectNoForbidden(list);
    const schedule = await data.getPortalSchedule(target);
    expect(schedule.today).toBe("2026-12-19");
    expect(uniq(keyPaths(schedule))).toEqual(
      uniq([
        "today",
        "slots",
        ...["className", "weekday", "startsAt", "durationMinutes"].map((k) => `slots[].${k}`),
      ]),
    );
  });

  it("Recados (sem autor nem as outras turmas do recado)", async () => {
    const row = {
      ...FORBIDDEN,
      created_by: "u-equipe",
      author_name: "Professor (fictício)",
      class_ids: ["88888888-0000-4000-8000-000000000001"],
      audience: "classes",
      withdrawn_at: null,
      updated_at: "2026-12-20T12:00:00+00:00",
      id: "99999999-0000-4000-8000-000000000001",
      title: "Exame de faixa",
      body: "Dia 20, às 10h.\nTraga o quimono limpo.",
      class_names: ["Adulto"],
      published_at: "2026-12-18T12:00:00+00:00",
      edited_at: "2026-12-19T12:00:00+00:00",
      expires_on: "2026-12-20",
    };
    mocks.results.set("portal_announcements", {
      data: [row, { ...row, class_names: null, edited_at: null }],
      error: null,
    });
    const list = await data.listPortalAnnouncements(target);
    expect(mocks.rpc).toHaveBeenCalledWith("portal_announcements", {
      p_academy_slug: SLUG,
      p_student_id: STUDENT,
    });
    const expected = {
      id: "99999999-0000-4000-8000-000000000001",
      title: "Exame de faixa",
      body: "Dia 20, às 10h.\nTraga o quimono limpo.",
      classNames: ["Adulto"],
      publishedAt: "2026-12-18T12:00:00+00:00",
      editedAt: "2026-12-19T12:00:00+00:00",
      expiresOn: "2026-12-20",
    };
    expect(list).toEqual([expected, { ...expected, classNames: null, editedAt: null }]);
    expectNoForbidden(list);
  });
});

describe("recusa do banco = 404", () => {
  it.each([
    ["portal_overview", () => data.getPortalOverview(target)],
    ["portal_graduations", () => data.listPortalGraduations(target)],
    ["portal_attendance", () => data.listPortalAttendance(target)],
    ["portal_invoices", () => data.listPortalInvoices(target)],
    ["portal_certificates", () => data.listPortalCertificates(target)],
    ["portal_schedule", () => data.listPortalSchedule(target)],
    ["portal_announcements", () => data.listPortalAnnouncements(target)],
  ] as const)("%s: not_found vira 404; erro do sistema não", async (rpc, run) => {
    mocks.results.set(rpc, { data: null, error: { message: "not_found" } });
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    mocks.results.set(rpc, { data: null, error: { message: "connection reset" } });
    await expect(run()).rejects.toThrow(/^Falha ao carregar/);
  });

  it("Início sem linha: 404", async () => {
    mocks.results.set("portal_overview", { data: [], error: null });
    await expect(data.getPortalOverview(target)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("snapshot e logo do certificado (rota do PDF)", () => {
  const LOGO =
    "11111111-0000-4000-8000-000000000001/certificate-logo-88888888-0000-4000-8000-000000000001.png";

  it("id fora do formato não chega ao banco; not_found dá null", async () => {
    expect(await data.getPortalCertificateSnapshot(SLUG, "x")).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.results.set("portal_certificate_snapshot", {
      data: null,
      error: { message: "not_found" },
    });
    expect(await data.getPortalCertificateSnapshot(SLUG, CERTIFICATE)).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith("portal_certificate_snapshot", {
      p_academy_slug: SLUG,
      p_certificate_id: CERTIFICATE,
    });
  });

  it("o logo é lido do bucket privado só com caminho no formato do logo", async () => {
    mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array([1, 2, 3])]), error: null });
    expect(await data.getPortalCertificateLogo(LOGO)).toEqual(new Uint8Array([1, 2, 3]));
    expect(mocks.download).toHaveBeenCalledWith("academy-assets", LOGO);
    for (const path of [
      null,
      "outra-coisa.png",
      "11111111-0000-4000-8000-000000000001/foto-aluno.png",
      `../${LOGO}`,
    ]) {
      mocks.download.mockClear();
      expect(await data.getPortalCertificateLogo(path)).toBeNull();
      expect(mocks.download).not.toHaveBeenCalled();
    }
  });

  it("logo recusado pela policy: o certificado sai sem logo", async () => {
    mocks.download.mockResolvedValue({
      data: null,
      error: { message: "Object not found", status: 400, statusCode: "404" },
    });
    expect(await data.getPortalCertificateLogo(LOGO)).toBeNull();
  });

  it("Storage fora do ar: falha, e não um certificado sem logo", async () => {
    mocks.download.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    await expect(data.getPortalCertificateLogo(LOGO)).rejects.toThrow(
      "Falha ao ler o logo da academia.",
    );
  });
});
