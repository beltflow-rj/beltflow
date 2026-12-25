import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClassForm } from "@/components/classes/class-form";
import {
  currentServerErrors,
  DEFAULT_DURATION_MINUTES,
  DUPLICATE_SCHEDULE_SUFFIX,
  duplicateScheduleMessage,
  duplicateScheduleRows,
  isDuplicateScheduleMessage,
  nextScheduleRow,
  previewSchedules,
  type ScheduleRow,
  serializeScheduleRows,
  WEEKDAY_OPTIONS,
} from "@/components/classes/class-schedule-rows";
import { classFormDefaults, classVersion } from "@/lib/classes/form-data";
import { formatScheduleSummary } from "@/lib/classes/format";
import type { ActionState } from "@/lib/forms";
import { classSchema } from "@/lib/validations/classes";

// Sem navegador, a página não se refaz embaixo do formulário: `kept.version` faz o papel do estado
// que o React guardou quando ele abriu.
const kept = vi.hoisted(() => ({ version: null as string | null }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  const isVersion = (value: unknown) => typeof value === "string" && value.startsWith("[");
  return {
    ...react,
    useState: (initial?: unknown) =>
      react.useState(kept.version !== null && isVersion(initial) ? kept.version : initial),
  };
});

const row = (weekday: string, startsAt: string, durationMinutes = "60"): ScheduleRow => ({
  weekday,
  startsAt,
  durationMinutes,
});

/** Formulário completo como o FormData chega na Server Action. */
function formValues(rows: ScheduleRow[], over: Record<string, string> = {}) {
  return {
    name: "Adulto",
    audience: "adults",
    minAge: "",
    maxAge: "",
    defaultInstructorId: "",
    capacity: "",
    schedules: serializeScheduleRows(rows),
    ...over,
  };
}

describe("ClassForm: a turma que a tela mostrou vai junto na edição", () => {
  const cls = {
    name: 'Adulto "noite"',
    audience: "adults" as const,
    minAge: null,
    maxAge: null,
    capacity: null,
    defaultInstructor: null,
    schedules: [{ weekday: 1, startTime: "19:00", durationMinutes: 60 }],
  };
  const render = (props: { mode: "create" | "edit"; version?: string }) =>
    renderToStaticMarkup(
      createElement(ClassForm, {
        action: async (prev: ActionState) => prev,
        defaults: classFormDefaults(cls).values,
        instructors: [],
        instructorsHref: "/instructors",
        cancelHref: "/classes",
        ...props,
      }),
    );

  const seen = (html: string) =>
    /<input type="hidden" name="seenVersion" value="([^"]*)"/
      .exec(html)?.[1]
      ?.replaceAll("&quot;", '"');

  afterEach(() => {
    kept.version = null;
  });

  it.each(["create", "edit"] as const)("%s: a grade diz que a falta é em toda aula", (mode) => {
    const grid = /<legend[^>]*>Grade semanal<\/legend>([\s\S]*)/.exec(render({ mode }))![1]!;
    // Antes dos horários, para quem ainda está dividindo as turmas (D-S16-1).
    expect(grid.slice(0, grid.indexOf("<ol"))).toContain(
      "Quem está na turma leva falta em toda aula dela. Se os alunos se dividem por dia ou horário, faça uma turma para cada grupo.",
    );
  });

  // Na mesma aba, voltar de Professores trazia o formulário vazio.
  it("sem professor ativo, Professores abre em outra aba e o digitado fica", () => {
    const html = render({ mode: "create" });
    const link = /<a [^>]*href="\/instructors"[^>]*>/.exec(html)?.[0];
    expect(link).toContain('target="_blank"');
    expect(html).toContain("(abre em outra aba)");
  });

  it("num campo oculto, para saveClassAction recusar a tela velha", () => {
    expect(seen(render({ mode: "edit", version: classVersion(cls) }))).toBe(classVersion(cls));
  });

  it("a página refeita com a turma já mudada não troca a versão: os campos são os da abertura", () => {
    kept.version = classVersion(cls);
    const changed = classVersion({ ...cls, capacity: 20 });
    expect(seen(render({ mode: "edit", version: changed }))).toBe(classVersion(cls));
  });

  it("a turma nova não manda nada", () => {
    expect(render({ mode: "create" })).not.toContain("seenVersion");
  });
});

describe("WEEKDAY_OPTIONS", () => {
  it("segunda primeiro e domingo por último, com os valores do banco (0 = domingo)", () => {
    expect(WEEKDAY_OPTIONS.map((o) => o.value)).toEqual(["1", "2", "3", "4", "5", "6", "0"]);
    expect(WEEKDAY_OPTIONS[0]?.label).toBe("Segunda-feira");
    expect(WEEKDAY_OPTIONS.at(-1)?.label).toBe("Domingo");
  });
});

describe("duplicateScheduleRows", () => {
  it("marca a segunda ocorrência do mesmo dia e horário, como o schema", () => {
    const rows = [row("1", "19:00"), row("3", "19:00"), row("1", "19:00", "90")];
    const duplicates = duplicateScheduleRows(rows);
    expect([...duplicates.keys()]).toEqual([2]);
    expect(duplicates.get(2)).toBe(
      "Segunda-feira às 19:00 aparece duas vezes na grade. Remova a repetição.",
    );
  });

  it("tem o mesmo texto e a mesma linha que o erro do classSchema", () => {
    const rows = [row("5", "07:00"), row("2", "18:30"), row("5", "07:00:00")];
    const result = classSchema.safeParse(formValues(rows));
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find((i) => i.path.join(".") === "schedules.2.startsAt");
    expect(issue?.message).toBe(duplicateScheduleRows(rows).get(2));
    expect(issue?.message.endsWith(DUPLICATE_SCHEDULE_SUFFIX)).toBe(true);
  });

  it("três iguais: marca a segunda e a terceira", () => {
    const rows = [row("0", "10:00"), row("0", "10:00"), row("0", "10:00")];
    expect([...duplicateScheduleRows(rows).keys()]).toEqual([1, 2]);
  });

  it("linhas incompletas ou inválidas não contam", () => {
    const rows = [
      row("1", ""),
      row("1", ""),
      row("1", "25:00"),
      row("1", "25:00"),
      row("", "19:00"),
    ];
    expect(duplicateScheduleRows(rows).size).toBe(0);
  });

  it("mesmo horário em dias diferentes não é repetição", () => {
    expect(duplicateScheduleRows([row("1", "19:00"), row("2", "19:00")]).size).toBe(0);
  });

  it("isDuplicateScheduleMessage reconhece só a mensagem de repetição", () => {
    expect(isDuplicateScheduleMessage(duplicateScheduleMessage(4, "17:30"))).toBe(true);
    expect(isDuplicateScheduleMessage("Informe o horário de início.")).toBe(false);
  });
});

describe("nextScheduleRow", () => {
  it("primeira linha: segunda, sem hora e 60 minutos", () => {
    expect(nextScheduleRow([])).toEqual({
      weekday: "1",
      startsAt: "",
      durationMinutes: DEFAULT_DURATION_MINUTES,
    });
  });

  it("repete hora e duração da última linha no dia seguinte", () => {
    expect(nextScheduleRow([row("1", "19:00", "90")])).toEqual(row("2", "19:00", "90"));
    // Sábado → domingo.
    expect(nextScheduleRow([row("6", "08:00")])).toEqual(row("0", "08:00"));
  });

  it("pula os dias que já têm o mesmo horário", () => {
    const rows = [row("2", "19:00"), row("3", "19:00"), row("1", "19:00")];
    expect(nextScheduleRow(rows)).toEqual(row("4", "19:00"));
  });

  it("horário já usado nos 7 dias: a linha nova vem sem hora", () => {
    const rows = ["0", "1", "2", "3", "4", "5", "6"].map((d) => row(d, "07:00"));
    expect(nextScheduleRow(rows)).toEqual(row("0", "", "60"));
  });

  it("última linha sem hora válida: dia seguinte, sem hora", () => {
    expect(nextScheduleRow([row("3", "", "45")])).toEqual(row("4", "", "45"));
    expect(nextScheduleRow([row("3", "9h", "")])).toEqual(row("4", "", "60"));
  });

  it("a linha sugerida nunca cria repetição", () => {
    const rows = [row("1", "19:00"), row("2", "19:00")];
    const next = nextScheduleRow(rows);
    expect(duplicateScheduleRows([...rows, next]).size).toBe(0);
  });
});

describe("serializeScheduleRows", () => {
  it("só as três chaves do schema, com os textos digitados", () => {
    const withExtra = { ...row("1", "19:00", "90"), id: "rhf-1" } as ScheduleRow;
    expect(serializeScheduleRows([withExtra])).toBe(
      '[{"weekday":"1","startsAt":"19:00","durationMinutes":"90"}]',
    );
  });

  it("grade vazia vira [] (campo vazio seria recusado)", () => {
    expect(serializeScheduleRows([])).toBe("[]");
  });

  it("o que vai no FormData passa no classSchema", () => {
    const parsed = classSchema.parse(
      formValues([row("1", "19:00", "90"), row("3", "19:00", "90")]),
    );
    expect(parsed.schedules).toEqual([
      { weekday: 1, startsAt: "19:00", durationMinutes: 90 },
      { weekday: 3, startsAt: "19:00", durationMinutes: 90 },
    ]);
  });
});

describe("previewSchedules", () => {
  it("só linhas completas e válidas, com o fim da aula", () => {
    const rows = [
      row("1", "19:00", "90"),
      row("3", "19:00", "90"),
      row("5", "19:00", "90"),
      row("2", "", "60"),
      row("4", "18:00", "10"),
      row("6", "18:00", "abc"),
    ];
    const preview = previewSchedules(rows);
    expect(preview).toEqual([
      { weekday: 1, startTime: "19:00", endTime: "20:30" },
      { weekday: 3, startTime: "19:00", endTime: "20:30" },
      { weekday: 5, startTime: "19:00", endTime: "20:30" },
    ]);
    expect(formatScheduleSummary(preview)).toBe("Seg, Qua e Sex, 19:00–20:30");
  });

  it("grade sem linha válida: lista vazia", () => {
    expect(previewSchedules([row("1", "")])).toEqual([]);
  });
});

describe("currentServerErrors", () => {
  const rows = [row("1", "19:00"), row("3", "19:00")];
  const sent = formValues(rows, { name: "Kids" });
  const state: ActionState = {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: {
      name: ["Já existe uma turma com esse nome."],
      "schedules.1.startsAt": ["Erro na linha 2."],
      schedules: ["Revise a grade."],
    },
    values: sent,
  };

  it("valem enquanto os valores são os do envio", () => {
    expect(currentServerErrors(state, sent)).toEqual(state.fieldErrors);
  });

  it("mudou o nome: o erro do nome some, os da grade ficam", () => {
    const errors = currentServerErrors(state, { ...sent, name: "Kids 2" });
    expect(errors.name).toBeUndefined();
    expect(errors["schedules.1.startsAt"]).toEqual(["Erro na linha 2."]);
    expect(errors.schedules).toEqual(["Revise a grade."]);
  });

  it("mudou a grade (ex.: tirou uma linha): os erros da grade somem", () => {
    const errors = currentServerErrors(state, {
      ...sent,
      schedules: serializeScheduleRows([row("3", "19:00")]),
    });
    expect(errors).toEqual({ name: ["Já existe uma turma com esse nome."] });
  });

  it("sem erro, sem valores devolvidos ou estado inicial: nada", () => {
    expect(currentServerErrors({ status: "idle" }, sent)).toEqual({});
    expect(currentServerErrors({ status: "success", message: "ok" }, sent)).toEqual({});
    expect(
      currentServerErrors({ status: "error", message: "x", fieldErrors: { name: ["x"] } }, sent),
    ).toEqual({});
  });
});
