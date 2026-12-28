import { describe, expect, it } from "vitest";

import { auditSummary } from "@/components/audit/view";
import {
  AUDIT_PERIOD_MAX_DAYS,
  type AuditEntry,
  auditChangeText,
  auditDayLabel,
  groupAuditByDay,
  isAuditCursor,
  parseAuditChanges,
  parseAuditFilters,
  validAuditFilters,
} from "@/lib/audit/domain";
import { translateDbError } from "@/lib/errors";

const TODAY = "2026-12-19";
const PERSON = "44444444-4444-4444-8444-444444444444";

describe("filtros do histórico (URL)", () => {
  it("sem nada: os últimos 30 dias, todas as pessoas, todos os tipos", () => {
    expect(parseAuditFilters({}, TODAY)).toEqual({
      from: "2026-11-20",
      to: TODAY,
      actorId: null,
      kind: null,
      isDefaultPeriod: true,
      rejected: false,
    });
  });

  it("período, pessoa e tipo válidos", () => {
    expect(
      parseAuditFilters(
        { from: "2026-01-01", to: "2026-06-30", person: PERSON.toUpperCase(), kind: "payments" },
        TODAY,
      ),
    ).toEqual({
      from: "2026-01-01",
      to: "2026-06-30",
      actorId: PERSON,
      kind: "payments",
      isDefaultPeriod: false,
      rejected: false,
    });
  });

  it("só o início ou só o fim: completa com 30 dias ou com hoje", () => {
    expect(parseAuditFilters({ to: "2026-06-30" }, TODAY)).toMatchObject({
      from: "2026-06-01",
      to: "2026-06-30",
    });
    expect(parseAuditFilters({ from: "2026-12-01" }, TODAY)).toMatchObject({
      from: "2026-12-01",
      to: TODAY,
    });
  });

  it.each([
    [{ from: "2026-12-10", to: "2026-12-01" }, "início depois do fim"],
    [{ from: "2026-12-01", to: "2026-12-20" }, "fim depois de hoje"],
    [{ from: "2025-12-18", to: TODAY }, "367 dias"],
    [{ from: "2026-02-30" }, "data impossível"],
    [{ from: "ontem" }, "texto"],
  ] as [{ from: string; to?: string }, string][])(
    "período inválido volta ao padrão: %j (%s)",
    (params) => {
      const parsed = parseAuditFilters(params, TODAY);
      expect(parsed).toMatchObject({ from: "2026-11-20", to: TODAY, rejected: true });
    },
  );

  it("366 dias é o máximo", () => {
    expect(parseAuditFilters({ from: "2025-12-19", to: TODAY }, TODAY).rejected).toBe(false);
    expect(AUDIT_PERIOD_MAX_DAYS).toBe(366);
  });

  it("pessoa ou tipo inválidos são ignorados e avisados", () => {
    const parsed = parseAuditFilters({ person: "1 or 1=1", kind: "payments' --" }, TODAY);
    expect(parsed).toMatchObject({ actorId: null, kind: null, rejected: true });
  });

  it("valores repetidos na URL: vale o primeiro", () => {
    expect(parseAuditFilters({ kind: ["team", "settings"] }, TODAY).kind).toBe("team");
  });
});

describe("filtros do Carregar mais (vindos do cliente)", () => {
  const ok = { from: "2026-11-20", to: TODAY, actorId: null, kind: null };
  it("aceita os filtros da página", () => {
    expect(validAuditFilters(ok, TODAY)).toBe(true);
    expect(validAuditFilters({ ...ok, actorId: PERSON, kind: "students" }, TODAY)).toBe(true);
  });
  it.each([
    { ...ok, from: "2025-01-01" },
    { ...ok, to: "2026-12-31" },
    { ...ok, actorId: "x" },
    { ...ok, kind: "tudo" as never },
  ])("recusa %j", (filters) => {
    expect(validAuditFilters(filters, TODAY)).toBe(false);
  });
});

describe("cursor", () => {
  it("só o formato da RPC", () => {
    expect(isAuditCursor("2026-12-19T17:53:37.370978Z|621")).toBe(true);
    expect(isAuditCursor("2026-12-19T17:53:37Z|621")).toBe(false);
    expect(isAuditCursor("2026-12-19T17:53:37.370978Z|0")).toBe(false);
    expect(isAuditCursor("x'); delete from audit_logs; --")).toBe(false);
    expect(isAuditCursor(621)).toBe(false);
  });
});

describe("mudanças de uma linha", () => {
  it("lê a lista da RPC e nunca usa o conteúdo de campo não liberado", () => {
    expect(
      parseAuditChanges([
        { field: "Valor", shown: true, from: "R$ 150,00", to: "R$ 180,00" },
        { field: "Observações", shown: false, from: "vazou?", to: "vazou?" },
        { shown: true },
        "lixo",
      ]),
    ).toEqual([
      { field: "Valor", shown: true, from: "R$ 150,00", to: "R$ 180,00" },
      { field: "Observações", shown: false, from: null, to: null },
    ]);
    expect(parseAuditChanges(null)).toEqual([]);
  });

  it("texto de cada mudança", () => {
    const value = { field: "Valor", shown: true, from: "R$ 150,00", to: "R$ 180,00" };
    const hidden = { field: "Observações", shown: false, from: null, to: null };
    expect(auditChangeText(value, "update")).toBe("Valor: R$\u00a0150,00 → R$\u00a0180,00");
    expect(auditChangeText({ ...value, from: null }, "insert")).toBe("Valor: R$ 180,00");
    expect(auditChangeText({ ...value, to: null }, "delete")).toBe("Valor: R$ 150,00");
    expect(auditChangeText({ ...value, from: null }, "update")).toBe(
      "Valor: vazio → R$\u00a0180,00",
    );
    expect(auditChangeText(hidden, "update")).toBe("Observações: alterado");
    expect(auditChangeText(hidden, "insert")).toBe("Observações: preenchido");
    expect(auditChangeText(hidden, "delete")).toBe("Observações: apagado");
  });
});

describe("linha do tempo", () => {
  const entry = (id: number, day: string): AuditEntry => ({
    id,
    createdAt: `${day}T12:00:00Z`,
    day,
    time: "09:00",
    actorId: null,
    actorName: "Sistema",
    kind: "settings",
    action: "update",
    title: "alterou a academia",
    subject: null,
    changes: [],
  });

  it("agrupa por dia, na ordem em que chegou", () => {
    const groups = groupAuditByDay([
      entry(5, "2026-12-19"),
      entry(4, "2026-12-19"),
      entry(3, "2026-12-17"),
    ]);
    expect(groups.map((g) => [g.day, g.entries.map((e) => e.id)])).toEqual([
      ["2026-12-19", [5, 4]],
      ["2026-12-17", [3]],
    ]);
  });

  it("título do dia", () => {
    expect(auditDayLabel(TODAY, TODAY)).toBe("Hoje");
    expect(auditDayLabel("2026-12-18", TODAY)).toBe("Ontem");
    expect(auditDayLabel("2026-12-17", TODAY)).toBe("Quinta-feira, 17 de dezembro de 2026");
  });

  it("resumo dos filtros", () => {
    const actors = [{ id: PERSON, name: "Admin Auditada" }];
    expect(auditSummary({ from: "2026-11-20", to: TODAY, actorId: null, kind: null }, actors)).toBe(
      "De 20/11/2026 a 19/12/2026",
    );
    expect(
      auditSummary({ from: "2026-11-20", to: TODAY, actorId: PERSON, kind: "payments" }, actors),
    ).toBe("De 20/11/2026 a 19/12/2026 · Admin Auditada · Pagamentos");
  });
});

describe("erros novos do banco", () => {
  it("invalid_kind e invalid_cursor têm mensagem em português", () => {
    expect(translateDbError({ message: "invalid_kind" })).toBe("Tipo de alteração desconhecido.");
    expect(translateDbError({ message: "invalid_cursor" })).toMatch(/Atualize a página/);
  });
});
