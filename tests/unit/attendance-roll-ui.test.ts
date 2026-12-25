import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RollRowItem } from "@/components/classes/roll-row";
import {
  failureSummary,
  HUNG_ERROR,
  initRollState,
  NETWORK_ERROR,
  type OutboxEntry,
  type RollEvent,
  rollReducer,
  type RollState,
  SIGNED_IN_AGAIN,
} from "@/components/classes/roll-state";
import { MarkAllDone, RollFailureSummary } from "@/components/classes/roll-summary";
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
    unsure: false,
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
    expect(html).toContain("E mais 14 marcações a conferir.");
    expect(html).not.toContain("Aluno 3 (fictício)");
    expect(html).toContain("Voltar para a chamada");
  });

  it("depois de recarregar, sem os nomes: a chamada, quantas marcações e o caminho de volta", () => {
    const html = renderToStaticMarkup(
      createElement(FailedRoll, { roll: { ...roll([]), stored: 2 } }),
    );
    expect(html).toContain("Chamada de Adulto — Fundamentos, 18/12,");
    expect(html).toContain(
      "2 marcações estão sem confirmação. Volte para a chamada para enviá-las de novo.",
    );
    expect(html).toContain(`href="${label.href}"`);
    expect(html).not.toContain("<ul");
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
      `2 marcações da chamada de Adulto — Fundamentos, 18/12, ${nowrap}, ainda estão sendo salvas.`,
    );
  });

  it("a linha de 'Salvando' também leva de volta à chamada (ux-UX3-01, ux-UX3-09)", () => {
    // Antes: só o ícone girando, sem caminho de volta, com a fila parada atrás de uma requisição
    // sem resposta.
    const saving = renderToStaticMarkup(createElement(SavingRoll, { roll: roll([], 8) }));
    expect(saving).toContain(`href="${label.href}"`);
    expect(saving).toContain("Voltar para a chamada");
  });
});

describe("requisição presa: a tela diz o que está acontecendo (ux-UX3-01, ux-UX3-04, roll-ROLL3-06)", () => {
  const bia: RollStudent = {
    ...carla,
    studentId: "aaaaaaaa-0000-4000-8000-000000000007",
    fullName: "Bia Lima (fictício)",
    registrationNumber: 7,
  };
  const groups = { main: [carla, bia], onLeave: [], dropIns: [], others: [] };
  // Carla: a Falta passou do tempo-limite e continua no ar; Bia: tocada depois, já está saindo.
  const hung = run(
    initRollState(groups, { renderedAt: 1_000 }),
    tap("absent", 1),
    { type: "hang", entries: [entry("absent", 1)] },
    { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
  );
  const renderOf = (state: RollState, studentId: string) =>
    renderToStaticMarkup(
      createElement(RollRowItem, {
        row: state.rows[studentId]!,
        editable: true,
        disabled: false,
        showFailureReason: true,
        onMark: () => {},
        onRemoveDropIn: () => {},
        onRetry: () => {},
      }),
    );

  it("a linha presa diz que ainda pode ser salva, que as próximas saem normalmente, e não oferece Tentar de novo enquanto ela está no ar", () => {
    const html = renderOf(hung, carla.studentId);
    expect(html).toContain("Sem confirmação: Falta.");
    expect(html).toContain(HUNG_ERROR);
    // Antes: "Tentar de novo" trocava o aviso por "Salvando…" sem fim.
    expect(html).not.toContain("Tentar de novo");
  });

  it("a marcação tocada depois da presa está sendo salva de verdade ('Salvando…'; a fila não espera a presa)", () => {
    const html = renderOf(hung, bia.studentId);
    expect(html).toContain("Salvando…");
    expect(html).not.toContain("Na fila");
  });

  it("a linha presa com uma marcação mais nova já salva não fica presa: a resposta antiga não muda mais nada", () => {
    const newer = run(hung, tap("present", 3), {
      type: "resolve",
      entries: [entry("present", 3)],
      result: { ok: true, saved: 1 },
    });
    const html = renderOf(newer, carla.studentId);
    expect(html).not.toContain("Sem confirmação");
    expect(html).toContain("Salvo");
  });

  it("quando a presa termina sem resposta, Tentar de novo volta, com o motivo da conexão", () => {
    const after = run(hung, { type: "late", entries: [entry("absent", 1)], result: unanswered });
    const html = renderOf(after, carla.studentId);
    expect(html).toContain("Tentar de novo");
    expect(html).toContain(NETWORK_ERROR);
  });

  it("'Todos da lista têm marcação.' com o sinal verde só quando tudo foi salvo", () => {
    const done = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { failed: 0, changed: 0, waiting: 0 } }),
    );
    expect(done).toContain("Todos da lista têm marcação.");
    expect(done).toContain("text-success");
    // Antes: o mesmo sinal verde com as 8 marcações paradas na fila.
    const waiting = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { failed: 0, changed: 0, waiting: 8 } }),
    );
    expect(waiting).toContain("8 marcações ainda estão sendo salvas.");
    expect(waiting).not.toContain("text-success");
    expect(waiting).not.toContain("lucide-check-check");
    expect(waiting).toContain("lucide-clock");
    expect(done).toContain("lucide-check-check");
    expect(waiting).not.toContain("Todos da lista");
    const failed = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { failed: 2, changed: 0, waiting: 1 } }),
    );
    expect(failed).toContain("Restam 2 marcações para salvar: toque em Tentar todas.");
    expect(failed).toContain("text-destructive");
    const changed = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { failed: 0, changed: 1, waiting: 0 } }),
    );
    expect(changed).toContain("Resta conferir 1 aluno na lista.");
    expect(changed).toContain("text-destructive");
  });
});

describe("outra pessoa mudou o aluno com a marcação desta tela parada (D-S16-3)", () => {
  const present = { ...carla, mark: { status: "present" as const, dropIn: false } };
  const state = run(
    initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }, { renderedAt: 1_000 }),
    tap("absent", 1),
    {
      type: "resolve",
      entries: [{ ...entry("absent", 1), seq: 7, tap: { before: null, mine: [] } }],
      result: unanswered,
    },
    {
      type: "rebase",
      groups: { main: [present], onLeave: [], dropIns: [], others: [] },
      renderedAt: 2_000,
    },
  );

  it("a linha mostra o que está no sistema, diz qual marcação ficou parada e pergunta, com Tentar de novo", () => {
    const html = renderToStaticMarkup(
      createElement(RollRowItem, {
        row: state.rows[carla.studentId]!,
        editable: true,
        disabled: false,
        onMark: () => {},
        onRemoveDropIn: () => {},
        onRetry: () => {},
      }),
    );
    expect(button(html, "present")).toContain('aria-pressed="true"');
    expect(button(html, "absent")).toContain("border-dashed");
    expect(html).toContain("Sem confirmação: Falta.");
    expect(html).toContain("Este aluno mudou no sistema enquanto você estava sem sinal.");
    expect(html).toContain("Tentar de novo");
  });

  it("o aviso acima da lista diz quantos alunos conferir, sem Tentar todas", () => {
    const html = renderToStaticMarkup(
      createElement(RollFailureSummary, {
        failures: failureSummary(state)!,
        canEdit: true,
        disabled: false,
        signInHref: "/login",
        onRetryAll: () => {},
      }),
    );
    expect(html).toContain("1 marcação está sem confirmação.");
    expect(html).toContain("1 aluno mudou no sistema: confira na lista.");
    expect(html).not.toContain("Tentar todas");
  });
});

describe("sessão que acabou no meio da chamada: o caminho para entrar de novo (ux-UX3-05, ux-UX3-06)", () => {
  const summary = (over: Partial<Parameters<typeof RollFailureSummary>[0]["failures"]>) =>
    renderToStaticMarkup(
      createElement(RollFailureSummary, {
        failures: {
          count: 1,
          retriable: 1,
          changed: 0,
          text: "1 marcação não foi salva.",
          sharedMessage: null,
          signIn: false,
          ...over,
        },
        canEdit: true,
        disabled: false,
        signInHref: "/login?next=%2Fapp%2Facademia-demo%2Fattendance%2Fx",
        onRetryAll: () => {},
      }),
    );

  it("recusa por falta de sessão ou por outra conta: 'Entrar de novo' leva ao login e volta à chamada, sem a pergunta de saída", () => {
    const html = summary({ signIn: true });
    // Antes: "Sua sessão expirou. Entre novamente." sem nenhum link, e "Tentar de novo" falhava igual.
    expect(html).toContain("Entrar de novo");
    expect(html).toContain('href="/login?next=%2Fapp%2Facademia-demo%2Fattendance%2Fx"');
    expect(html).toContain('data-leave-guard="skip"');
    expect(summary({ signIn: false })).not.toContain("Entrar de novo");
  });

  it("'Tentar todas' só aparece quando mais de uma marcação pode ir de novo agora", () => {
    expect(summary({ count: 3, retriable: 1 })).not.toContain("Tentar todas");
    expect(summary({ count: 3, retriable: 2 })).toContain("Tentar todas");
  });

  it("de volta à chamada com a própria conta, a falha diz que já dá para tentar de novo", () => {
    const refusedState = run(
      initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }),
      tap("absent", 1),
      {
        type: "resolve",
        entries: [entry("absent", 1)],
        result: { ok: false, error: "Sua sessão terminou.", code: "not_authenticated" },
      },
    );
    expect(failureSummary(refusedState)).toMatchObject({ signIn: true });
    // A chamada só volta (restore) para o mesmo usuário da memória: a sessão dele vale de novo.
    const back = run(refusedState, {
      type: "restore",
      groups: { main: [carla], onLeave: [], dropIns: [], others: [] },
    });
    expect(back.rows[carla.studentId]!.failure).toMatchObject({
      status: "absent",
      message: SIGNED_IN_AGAIN,
    });
    expect(back.rows[carla.studentId]!.failure?.code).toBeUndefined();
    expect(failureSummary(back)).toMatchObject({ signIn: false });
  });
});
