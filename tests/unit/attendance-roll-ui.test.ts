import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RollRowItem } from "@/components/classes/roll-row";
import {
  initRollState,
  NETWORK_ERROR,
  type OutboxEntry,
  type RollEvent,
  rollReducer,
  type RollState,
} from "@/components/classes/roll-state";
import type { LeftRoll } from "@/components/classes/roll-store";
import { FailedRoll, SavingRoll } from "@/components/classes/unsaved-rolls-notice";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RollStudent } from "@/lib/classes/roll";

// A chamada e o aviso do layout, renderizados (sem navegador).

const carla: RollStudent = {
  studentId: "aaaaaaaa-0000-4000-8000-000000000006",
  fullName: "Carla Moraes (fictício)",
  registrationNumber: 6,
  studentStatus: "active",
  archived: false,
  minor: false,
  experimental: false,
  mark: null,
};

const run = (state: RollState, ...events: RollEvent[]) => events.reduce(rollReducer, state);
const entry = (status: AttendanceStatus | null, request: number): OutboxEntry => ({
  studentId: carla.studentId,
  status,
  request,
});
const tap = (status: AttendanceStatus, request: number): RollEvent => ({
  type: "request",
  request,
  entries: [{ studentId: carla.studentId, status }],
});
const unanswered = { ok: false as const, error: NETWORK_ERROR };

function renderRow(state: RollState): string {
  return renderToStaticMarkup(
    createElement(RollRowItem, {
      row: state.rows[carla.studentId]!,
      editable: true,
      disabled: false,
      showFailureReason: false,
      onMark: () => {},
      onRemoveDropIn: () => {},
      onRetry: () => {},
    }),
  );
}

/** O botão de uma marcação, pelo id (roll-<status>-<aluno>). */
function button(html: string, status: AttendanceStatus): string {
  const match = new RegExp(`<button id="roll-${status}-${carla.studentId}"[^>]*>`).exec(html);
  if (!match) throw new Error(`botão ${status} não encontrado`);
  return match[0];
}

describe("linha em dúvida: nada parece salvo quando não se sabe (ux-UX-R1-DUVIDA-CONTRADITORIA)", () => {
  // Presente salvo; a Falta e depois o Presente de novo ficam sem resposta.
  const state = run(
    initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }, { renderedAt: 1_000 }),
    tap("present", 1),
    { type: "resolve", entries: [entry("present", 1)], result: { ok: true, saved: 1, at: 2_000 } },
    tap("absent", 2),
    { type: "resolve", entries: [entry("absent", 2)], result: unanswered },
    tap("present", 3),
    { type: "resolve", entries: [entry("present", 3)], result: unanswered },
  );

  it("a linha não diz 'Não salvo' de uma marcação que pode estar no banco", () => {
    const html = renderRow(state);
    // Antes: Presente marcado (sólido) e, embaixo, "Não salvo: Presente.".
    expect(html).not.toContain("Não salvo");
    expect(html).toContain("Sem confirmação: Presente.");
  });

  it("o Presente marcado tem a borda tracejada (sem confirmação)", () => {
    const html = renderRow(state);
    const present = button(html, "present");
    expect(present).toContain('aria-pressed="true"');
    expect(present).toContain("border-dashed");
  });

  it("o leitor de tela ouve a falha junto com o botão", () => {
    const html = renderRow(state);
    const failureId = `roll-failure-${carla.studentId}`;
    expect(html).toContain(`id="${failureId}"`);
    for (const status of ["present", "absent", "excused"] as const) {
      expect(button(html, status)).toMatch(new RegExp(`aria-describedby="[^"]*${failureId}"`));
    }
  });

  it("recusa do banco (nada gravado): 'Não salvo', e o botão marcado continua sólido", () => {
    const refused = run(
      initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }),
      tap("present", 1),
      { type: "resolve", entries: [entry("present", 1)], result: { ok: true, saved: 1 } },
      tap("absent", 2),
      {
        type: "resolve",
        entries: [entry("absent", 2)],
        result: { ok: false, error: "Prazo encerrado.", code: "correction_window_expired" },
      },
    );
    const html = renderRow(refused);
    expect(html).toContain("Não salvo: Falta.");
    expect(button(html, "present")).not.toContain("border-dashed");
    expect(button(html, "absent")).toContain("border-dashed");
  });

  it("sem falha, a descrição dos botões é só o nome e a matrícula", () => {
    const html = renderRow(initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }));
    expect(button(html, "present")).toMatch(
      new RegExp(
        `aria-describedby="roll-name-${carla.studentId} roll-registration-${carla.studentId}"`,
      ),
    );
  });
});

describe("aviso do layout: compacto e com o horário inteiro (ux-UX01-AVISO-LISTA-TUDO, pages-PAGES03)", () => {
  const label = {
    userId: "dddddddd-0000-4000-8000-00000000000a",
    slug: "academia-demo",
    href: "/app/academia-demo/attendance/eeeeeeee-0000-4000-8000-000000000001",
    title: "Adulto — Fundamentos, 18/12",
    startTime: "18:38",
    endTime: "19:38",
  };
  const marks = Array.from({ length: 16 }, (_, i) => ({
    studentId: `aaaaaaaa-0000-4000-8000-${String(100 + i).padStart(12, "0")}`,
    fullName: `Aluno ${i + 1} (fictício)`,
    registrationNumber: 100 + i,
    status: "present" as const,
  }));
  const roll = (failed: LeftRoll["failed"], saving = 0): LeftRoll => ({
    sessionId: "eeeeeeee-0000-4000-8000-000000000001",
    label,
    saving,
    failed,
  });

  it("a turma inteira sem salvar: 2 nomes e quantas faltam, e não uma linha por aluno", () => {
    const html = renderToStaticMarkup(createElement(FailedRoll, { roll: roll(marks) }));
    expect(html.match(/<li[ >]/g)).toHaveLength(2);
    expect(html).toContain("Presença de Aluno 1 (fictício), matrícula 0100, não foi salva.");
    expect(html).toContain("E mais 14 marcações.");
    expect(html).not.toContain("Aluno 3 (fictício)");
    expect(html).toContain("Voltar para a chamada");
  });

  it("até 3 marcações, todas aparecem", () => {
    const html = renderToStaticMarkup(createElement(FailedRoll, { roll: roll(marks.slice(0, 3)) }));
    expect(html.match(/<li[ >]/g)).toHaveLength(3);
    expect(html).not.toContain("E mais");
  });

  it("o horário da chamada nunca quebra no travessão, no título e na linha de 'Salvando'", () => {
    const nowrap = '<span class="whitespace-nowrap">18:38–19:38</span>';
    const failed = renderToStaticMarkup(
      createElement(FailedRoll, { roll: roll(marks.slice(0, 1)) }),
    );
    expect(failed).toContain(`Chamada de Adulto — Fundamentos, 18/12, ${nowrap}`);
    // Leitor de tela: a chamada por extenso no link.
    expect(failed).toContain(": Adulto — Fundamentos, 18/12, 18:38–19:38");
    const saving = renderToStaticMarkup(createElement(SavingRoll, { roll: roll([], 2) }));
    expect(saving).toContain(
      `Salvando 2 marcações da chamada de Adulto — Fundamentos, 18/12, ${nowrap}…`,
    );
  });
});
