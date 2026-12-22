import { describe, expect, it } from "vitest";

import { translateDbError } from "@/lib/errors";
import { CONFIRM_REASON_TEXT } from "@/lib/graduation/approval";
import {
  confirmBeltFromListPath,
  confirmBeltPath,
  startingBeltsPath,
} from "@/lib/graduation/paths";
import {
  beltsConfirmedText,
  blockedNote,
  confirmBeltsLabel,
  confirmBeltsSentence,
  dateProblems,
  INCOMPLETE_DATE,
  isMarkable,
  markedRows,
  markedText,
  pageParam,
  refusedBelts,
  remainingText,
  rowValues,
  serverProblems,
  sheetDatesFor,
  STARTING_BELTS_PER_PAGE,
  type StartingBeltEdit,
  type StartingBeltRow,
  startingBeltRows,
  startingBeltsPage,
  usableSheetDates,
} from "@/lib/graduation/starting-belts";
import { GRADUATION_LIMITS, startingBeltRowsSchema } from "@/lib/validations/graduation";

// Tela "Conferir faixas" (Sprint 10d): o que a lista mostra, o que ela deixa marcar e o que ela manda.

const TODAY = "2026-12-22";
const LEVEL = "11111111-0000-4000-8000-000000000001";
const id = (n: number) => `44444444-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, over: Partial<StartingBeltRow> = {}): StartingBeltRow {
  return {
    studentId: id(n),
    fullName: `Aluno ${n}`,
    registrationNumber: n,
    birthDate: "1998-05-10",
    declared: true,
    levelId: LEVEL,
    belt: "blue",
    degree: 2,
    beltSince: null,
    degreeSince: null,
    blockedBy: null,
    reasons: [],
    ...over,
  };
}

/** A edição como a tela grava: sempre a partir do que a linha mostra. */
function edited(r: StartingBeltRow, change: Partial<StartingBeltEdit>) {
  return { [r.studentId]: { ...rowValues(r, undefined), ...change } };
}

describe("endereços", () => {
  it("a primeira página não leva número; as outras, sim", () => {
    expect(startingBeltsPath("demo")).toBe("/app/demo/graduation/confirm");
    expect(startingBeltsPath("demo", 1)).toBe("/app/demo/graduation/confirm");
    expect(startingBeltsPath("demo", 3)).toBe("/app/demo/graduation/confirm?pagina=3");
  });

  it("a página individual guarda de que página da lista a pessoa veio", () => {
    expect(confirmBeltFromListPath("demo", id(1), 2)).toBe(
      `${confirmBeltPath("demo", id(1))}?lista=2`,
    );
  });

  it("pageParam só aceita número de página (nunca um endereço)", () => {
    expect(pageParam("2")).toBe(2);
    expect(pageParam(["3", "4"])).toBe(3);
    for (const bad of [
      undefined,
      null,
      "",
      "0",
      "-1",
      "1.5",
      "1e3",
      " 2",
      "2abc",
      "123456",
      "//evil.test",
      "https://evil.test",
      [],
      new File([], "x"),
    ])
      expect(pageParam(bad)).toBeNull();
  });
});

describe("startingBeltsPage", () => {
  const queue = Array.from({ length: 45 }, (_, i) => row(i + 1));

  it("20 por página, na ordem da fila", () => {
    expect(STARTING_BELTS_PER_PAGE).toBe(20);
    expect(startingBeltsPage(queue, 1)).toMatchObject({ page: 1, pages: 3 });
    expect(startingBeltsPage(queue, 1).rows.map((r) => r.studentId)).toEqual(
      queue.slice(0, 20).map((r) => r.studentId),
    );
    expect(startingBeltsPage(queue, 3).rows).toHaveLength(5);
  });

  it("a última página foi confirmada inteira: mostra a que ficou por último", () => {
    expect(startingBeltsPage(queue.slice(0, 40), 3)).toMatchObject({ page: 2, pages: 2 });
    expect(startingBeltsPage([], 3)).toEqual({ page: 1, pages: 1, rows: [] });
  });

  it("uma página cabe numa confirmação", () => {
    expect(STARTING_BELTS_PER_PAGE).toBeLessThanOrEqual(GRADUATION_LIMITS.startingBeltsMax);
  });
});

describe("o que o mestre marcou e digitou", () => {
  it("nada vem marcado, e só a data da planilha vem preenchida (D-10d-4, D-10d-5)", () => {
    expect(rowValues(row(1), undefined)).toMatchObject({
      marked: false,
      beltSince: "",
      degreeSince: "",
    });
    expect(
      rowValues(row(1, { beltSince: "2024-03-01", degreeSince: "2025-06-01" }), undefined),
    ).toMatchObject({ marked: false, beltSince: "2024-03-01", degreeSince: "2025-06-01" });
  });

  it("a edição vale enquanto a linha é a mesma", () => {
    const r = row(1);
    const edits = edited(r, { marked: true, beltSince: "2024-03-01" });
    expect(rowValues(r, edits[r.studentId])).toMatchObject({
      marked: true,
      beltSince: "2024-03-01",
    });
    expect(markedRows([r], edits)).toHaveLength(1);
  });

  it.each([
    ["a faixa", { levelId: LEVEL.replace("1", "2"), belt: "purple" as const }],
    ["o grau", { degree: 3 }],
    ["a data da planilha", { beltSince: "2023-01-01" }],
  ])("mudou %s na ficha: a linha recomeça, sem marca e sem a data da outra", (_what, change) => {
    const before = row(1);
    const edits = edited(before, { marked: true, beltSince: "2024-03-01" });
    const now = row(1, change);
    expect(rowValues(now, edits[now.studentId])).toMatchObject({
      marked: false,
      beltSince: now.beltSince ?? "",
    });
    expect(markedRows([now], edits)).toEqual([]);
  });

  it("só entram as linhas da página, marcadas e sem bloqueio", () => {
    const rows = [row(1), row(2), row(3), row(4, { levelId: null })];
    const edits = Object.assign(
      {},
      edited(row(1), { marked: true }),
      edited(row(3), { marked: true }),
      edited(row(4, { levelId: null }), { marked: true }),
      edited(row(9), { marked: true }),
    );
    expect(markedRows(rows, edits).map((m) => m.row.studentId)).toEqual([id(1), id(3)]);
    expect(rows.map(isMarkable)).toEqual([true, true, true, false]);
    for (const blockedBy of ["own_record", "level", "justification"] as const) {
      expect(isMarkable(row(1, { blockedBy }))).toBe(false);
      expect(markedRows([row(1, { blockedBy })], edits)).toEqual([]);
    }
  });

  it("manda a faixa que o mestre viu e as datas da tela, na forma que o servidor aceita", () => {
    const rows = [row(1), row(2, { degree: 0 }), row(3)];
    const edits = Object.assign(
      {},
      edited(rows[0]!, { marked: true, beltSince: "2024-03-01", degreeSince: "2025-06-01" }),
      // Sem grau, a data do último grau não vai (nem se sobrou uma no rascunho).
      edited(rows[1]!, { marked: true, beltSince: "2024-03-01", degreeSince: "2025-06-01" }),
      edited(rows[2]!, { marked: true, beltSince: "2024-03-01" }),
    );
    const payload = startingBeltRows(markedRows(rows, edits));
    const common = { level_id: LEVEL, belt_since: "2024-03-01" };
    expect(payload).toEqual([
      { student_id: id(1), ...common, degree: 2, degree_since: "2025-06-01" },
      { student_id: id(2), ...common, degree: 0, degree_since: null },
      { student_id: id(3), ...common, degree: 2, degree_since: null },
    ]);
    expect(startingBeltRowsSchema.parse(payload)).toEqual(payload);
  });
});

describe("dateProblems (a conferência no navegador)", () => {
  const check = (beltSince: string, degreeSince = "", degree = 2) =>
    dateProblems({ birthDate: "1998-05-10", degree }, { beltSince, degreeSince }, TODAY);

  it("certa: do nascimento até hoje, com ou sem o último grau", () => {
    expect(check("1998-05-10")).toEqual({});
    expect(check(TODAY, TODAY)).toEqual({});
    expect(check("2024-03-01", "2024-03-01")).toEqual({});
  });

  it("data faltando, no futuro, antes do nascimento e que não existe", () => {
    expect(check("")).toEqual({ beltSince: "Informe desde quando o aluno está nesta faixa." });
    expect(check("2026-12-23")).toEqual({ beltSince: "A data não pode ser no futuro." });
    expect(check("1998-05-09")).toEqual({
      beltSince: "A data não pode ser antes do nascimento (10/05/1998).",
    });
    expect(check("2024-02-30")).toEqual({ beltSince: "Data inválida." });
  });

  it("último grau antes da faixa, no futuro ou antes do nascimento", () => {
    expect(check("2024-03-01", "2024-02-28")).toEqual({
      degreeSince: "O último grau não pode ser antes da entrada na faixa.",
    });
    expect(check("2024-03-01", "2026-12-23")).toEqual({
      degreeSince: "A data não pode ser no futuro.",
    });
    expect(check("", "1990-01-01").degreeSince).toMatch(/antes do nascimento/);
  });

  it("quem não tem grau não tem o campo: a data que sobrou não conta", () => {
    expect(check("2024-03-01", "2020-01-01", 0)).toEqual({});
  });
});

describe("usableSheetDates (página individual)", () => {
  const use = (beltSince: string | null, degreeSince: string | null) =>
    usableSheetDates({ beltSince, degreeSince }, "1998-05-10", TODAY);

  it("passa a data que vale hoje e deixa vazia a que não vale, como a fila", () => {
    expect(use("2024-03-01", "2025-06-01")).toEqual({
      beltSince: "2024-03-01",
      degreeSince: "2025-06-01",
    });
    expect(use("2027-01-01", "1990-01-01")).toEqual({ beltSince: "", degreeSince: "" });
    expect(use(null, null)).toEqual({ beltSince: "", degreeSince: "" });
    expect(usableSheetDates(null, "1998-05-10", TODAY)).toEqual({ beltSince: "", degreeSince: "" });
  });
});

describe("sheetDatesFor (página individual)", () => {
  const sheet = { beltSince: "2024-03-01", degreeSince: "2025-06-01" };
  const none = { beltSince: "", degreeSince: "" };
  const declared = { belt: "blue", degree: 2 } as const;

  it("as datas são da faixa e do grau declarados: outra faixa tira as duas, outro grau só a dele", () => {
    expect(sheetDatesFor(sheet, declared, { belt: "blue", degree: 2 })).toEqual(sheet);
    expect(sheetDatesFor(sheet, declared, { belt: "purple", degree: 2 })).toEqual(none);
    expect(sheetDatesFor(sheet, declared, { belt: "blue", degree: 3 })).toEqual({
      beltSince: "2024-03-01",
      degreeSince: "",
    });
    expect(sheetDatesFor(sheet, declared, { belt: undefined, degree: 0 })).toEqual(none);
  });

  it("sem grau não há data de grau; sem faixa na ficha, a sugestão é a branca, como na fila", () => {
    const bare = { belt: null, degree: null };
    const beltOnly = { beltSince: "2024-03-01", degreeSince: "" };
    expect(sheetDatesFor(sheet, bare, { belt: "white", degree: 0 })).toEqual(beltOnly);
    expect(sheetDatesFor(sheet, bare, { belt: "blue", degree: 0 })).toEqual(none);
    expect(sheetDatesFor(sheet, { belt: "blue", degree: 0 }, { belt: "blue", degree: 0 })).toEqual(
      beltOnly,
    );
  });
});

describe("avisos da linha", () => {
  it("o próprio registro ou o de um filho: sem saída para quem está vendo", () => {
    expect(blockedNote(row(1, { blockedBy: "own_record" }))).toEqual({
      texts: ["É o seu registro ou o de um filho. Outra pessoa autorizada confirma."],
      link: null,
    });
  });

  it("precisa de justificativa: o motivo e o caminho", () => {
    expect(
      blockedNote(row(1, { blockedBy: "justification", reasons: ["age", "reconfirmation"] })),
    ).toEqual({
      texts: [CONFIRM_REASON_TEXT.age, CONFIRM_REASON_TEXT.reconfirmation],
      link: "Confirmar com justificativa",
    });
  });

  it("a faixa não serve (desligada nos critérios, ou grau acima do limite)", () => {
    expect(blockedNote(row(1, { blockedBy: "level", levelId: null }))).toEqual({
      texts: [translateDbError({ message: "belt_level_inactive" })],
      link: "Escolher a faixa",
    });
    expect(blockedNote(row(1, { blockedBy: "level" }))?.texts).toEqual([
      translateDbError({ message: "degree_out_of_range" }),
    ]);
  });

  it("pode ser marcado: sem aviso", () => {
    expect(blockedNote(row(1))).toBeNull();
  });

  it("os motivos do banco: a data vai para o campo, o resto para a linha, sempre traduzidos", () => {
    const problems = serverProblems({
      [id(1)]: "graduation_date_invalid",
      [id(2)]: "cannot_graduate_self",
      [id(3)]: "justification_required",
      [id(4)]: "",
    });
    expect(problems[id(1)]).toEqual({
      beltSince: translateDbError({ message: "graduation_date_invalid" }),
    });
    expect(problems[id(2)]).toEqual({
      note: { texts: [translateDbError({ message: "cannot_graduate_self" })], link: null },
    });
    // Na lista não há justificativa: a ficha mudou, e a linha já mostra a faixa de agora.
    expect(problems[id(3)]).toEqual({
      note: {
        texts: ["A ficha deste aluno mudou. Confira a faixa e marque de novo."],
        link: null,
      },
    });
    expect(problems[id(4)]?.note?.texts).toEqual([translateDbError({})]);
    expect(serverProblems({})).toEqual({});
  });
});

describe("refusedBelts (o banco recusou alguém)", () => {
  /** A resposta do banco: um motivo por aluno, nulo em quem estava certo. */
  const refused = (...keys: (string | null)[]) =>
    refusedBelts(keys.map((error_key, i) => ({ student_id: id(i + 1), error_key })));

  it("quem já não está na fila é contado na mensagem e não vira aviso de linha", () => {
    expect(refused("belt_already_confirmed", "belt_already_confirmed")).toEqual({
      message: "Nada foi gravado agora. 2 alunos já estavam confirmados e saíram da lista.",
      data: { errors: {}, left: [id(1), id(2)], finished: true },
    });
    expect(refused("belt_already_confirmed").message).toBe(
      "Nada foi gravado agora. 1 aluno já estava confirmado e saiu da lista.",
    );
    expect(refused("student_not_graduable").message).toBe(
      "Nada foi gravado agora. 1 aluno está arquivado, inativo ou cancelado e saiu da lista.",
    );
    expect(refused("student_not_graduable", "student_not_graduable").message).toBe(
      "Nada foi gravado agora. 2 alunos estão arquivados, inativos ou cancelados e saíram da lista.",
    );
  });

  it("sobrou quem estava certo: continua marcado, e é só confirmar de novo", () => {
    expect(refused(null, "belt_already_confirmed", null)).toEqual({
      message:
        "Nada foi gravado agora. 1 aluno já estava confirmado e saiu da lista. Confirme de novo quem continua marcado.",
      data: { errors: {}, left: [id(2)], finished: false },
    });
  });

  it("recusa de quem continua na lista: o motivo vai para a linha, só com chave nossa", () => {
    expect(refused(null, "graduation_date_invalid", "deadlock detected")).toEqual({
      message: "Nada foi gravado. Confira os alunos com aviso e confirme de novo.",
      data: {
        errors: { [id(2)]: "graduation_date_invalid", [id(3)]: "" },
        left: [],
        finished: false,
      },
    });
  });

  it("os três casos juntos", () => {
    expect(
      refused(
        "student_not_graduable",
        "belt_already_confirmed",
        "belt_already_confirmed",
        "graduation_date_invalid",
        null,
      ),
    ).toEqual({
      message:
        "Nada foi gravado agora. 1 aluno está arquivado, inativo ou cancelado e saiu da lista. 2 alunos já estavam confirmados e saíram da lista. Confira os alunos com aviso e confirme de novo.",
      data: {
        errors: { [id(4)]: "graduation_date_invalid" },
        left: [id(1), id(2), id(3)],
        finished: false,
      },
    });
  });
});

describe("textos", () => {
  it("singular e plural", () => {
    expect(remainingText(1)).toBe("Falta 1 aluno");
    expect(remainingText(120)).toBe("Faltam 120 alunos");
    expect([0, 1, 12].map(markedText)).toEqual([
      "Nenhum aluno marcado",
      "1 aluno marcado",
      "12 alunos marcados",
    ]);
    expect(confirmBeltsSentence(1)).toBe("Você vai confirmar a faixa atual de 1 aluno.");
    expect(confirmBeltsLabel(1)).toBe("Confirmar 1 faixa");
    expect(confirmBeltsLabel(20)).toBe("Confirmar 20 faixas");
    expect(beltsConfirmedText(1)).toBe("1 faixa confirmada.");
    expect(beltsConfirmedText(20)).toBe("20 faixas confirmadas.");
  });

  it("nada fala em promoção, e nenhum texto usa travessão ou ponto médio", () => {
    const all = [
      INCOMPLETE_DATE,
      ...[
        ["graduation_date_invalid"],
        ["belt_already_confirmed", null],
        ["student_not_graduable", "student_not_graduable"],
      ].map(
        (keys) =>
          refusedBelts(keys.map((error_key, i) => ({ student_id: id(i), error_key }))).message,
      ),
      remainingText(2),
      markedText(2),
      confirmBeltsSentence(2),
      confirmBeltsLabel(2),
      beltsConfirmedText(2),
      ...(["own_record", "level", "justification"] as const).flatMap(
        (blockedBy) => blockedNote(row(1, { blockedBy, reasons: ["age"] }))?.texts ?? [],
      ),
      ...(serverProblems({ a: "justification_required" }).a?.note?.texts ?? []),
    ].join(" ");
    expect(all).not.toMatch(/promov|gradua[dç]/i);
    expect(all).not.toMatch(/[–—·]/);
  });
});
