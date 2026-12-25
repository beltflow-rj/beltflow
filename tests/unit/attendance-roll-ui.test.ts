import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RollRowItem } from "@/components/classes/roll-row";
import {
  failureReason,
  failureSummary,
  initRollState,
  NETWORK_ERROR,
  type OutboxEntry,
  type RollEvent,
  rollReducer,
  type RollState,
  SIGNED_IN_AGAIN,
  stillGoing,
} from "@/components/classes/roll-state";
import {
  LostMarks,
  MarkAllDone,
  type RetryStatus,
  RollFailureSummary,
} from "@/components/classes/roll-summary";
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

function renderRow(
  state: RollState,
  over: Partial<Parameters<typeof RollRowItem>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(RollRowItem, {
      row: state.rows[carla.studentId]!,
      editable: true,
      disabled: false,
      onMark: () => {},
      onRemoveDropIn: () => {},
      onRetry: () => {},
      ...over,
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

  it("aceita numa resposta que não diz se valeu: nunca 'Salvo' antes de a leitura dizer", () => {
    const again = { ...entry("absent", 2), seq: 7, resend: true };
    const said = (saved: number) =>
      renderRow(
        run(
          initRollState(
            { main: [carla], onLeave: [], dropIns: [], others: [] },
            { renderedAt: 1_000 },
          ),
          tap("absent", 2),
          { type: "resolve", entries: [again], result: { ok: true, saved, at: 2_000 } },
        ),
      );
    expect(said(1)).toContain("Salvo");
    // Antes: a linha dizia "Salvo", e o banco, que tinha ignorado a repetida, estava vazio.
    expect(said(0)).not.toContain("Salvo");
    expect(said(0)).toContain("Salvando…");
    expect(button(said(0), "absent")).toContain("border-dashed");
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

describe("o que falta salvar, no lugar de Marcar todos presentes (ux-UX3-04)", () => {
  it("'Todos da lista têm marcação.' com o sinal verde só quando tudo foi salvo", () => {
    const none = { failed: 0, alone: 0, changed: 0, waiting: 0 };
    const done = renderToStaticMarkup(createElement(MarkAllDone, { counts: none }));
    expect(done).toContain("Todos da lista têm marcação.");
    expect(done).toContain("text-success");
    // Antes: o mesmo sinal verde com as 8 marcações paradas na fila.
    const waiting = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { ...none, waiting: 8 } }),
    );
    expect(waiting).toContain("8 marcações ainda estão sendo salvas.");
    expect(waiting).not.toContain("text-success");
    expect(waiting).not.toContain("lucide-check-check");
    expect(waiting).toContain("lucide-clock");
    expect(done).toContain("lucide-check-check");
    expect(waiting).not.toContain("Todos da lista");
    const failed = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { ...none, failed: 2, waiting: 1 } }),
    );
    expect(failed).toContain("Restam 2 marcações para salvar: toque em Tentar todas.");
    expect(failed).toContain("text-destructive");
    // Esperando o sinal: ainda falta salvar, e não há o que tocar.
    const alone = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { ...none, alone: 8 } }),
    );
    expect(alone).toContain("Restam 8 marcações para salvar.");
    expect(alone).toContain("text-destructive");
    const changed = renderToStaticMarkup(
      createElement(MarkAllDone, { counts: { ...none, changed: 1 } }),
    );
    expect(changed).toContain("Resta conferir 1 aluno na lista.");
    expect(changed).toContain("text-destructive");
  });
});

describe("a marcação parada de quem saiu da lista no sistema", () => {
  const lost = (marks: Parameters<typeof LostMarks>[0]["marks"]) =>
    renderToStaticMarkup(createElement(LostMarks, { marks, onDismiss: () => {} }));

  it("diz o aluno e a marcação que não entrou, até a pessoa dispensar", () => {
    const { studentId, fullName } = carla;
    const html = lost([
      { studentId, fullName, status: "present" },
      { studentId: "outro", fullName: null, status: "excused" },
    ]);
    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "Carla Moraes (fictício) saiu da lista no sistema. A sua marcação (Presente) não entrou.",
    );
    expect(html).toContain(
      "Um aluno saiu da lista no sistema. A sua marcação (Justificada) não entrou.",
    );
    expect(html).toContain("Entendi");
    expect(lost([])).toBe("");
  });
});

describe("outra pessoa mudou o aluno com a marcação desta tela parada (D-S16-3)", () => {
  const present = { ...carla, mark: { status: "present" as const, dropIn: false } };
  const state = run(
    initRollState({ main: [carla], onLeave: [], dropIns: [], others: [] }, { renderedAt: 1_000 }),
    tap("absent", 1),
    {
      type: "resolve",
      entries: [
        { ...entry("absent", 1), seq: 7, tap: { before: null, mine: [], at: 1_000, sends: 0 } },
      ],
      result: unanswered,
    },
    {
      type: "rebase",
      groups: { main: [present], onLeave: [], dropIns: [], others: [] },
      renderedAt: 2_000,
    },
  );

  it("a linha mostra o que está no sistema, diz qual marcação ficou parada e pergunta, com Tentar de novo", () => {
    const html = renderRow(state, {
      reason: failureReason(state, state.rows[carla.studentId]!),
    });
    expect(button(html, "present")).toContain('aria-pressed="true"');
    expect(button(html, "absent")).toContain("border-dashed");
    expect(html).toContain("Sem confirmação: Falta.");
    expect(html).toContain("Este aluno mudou no sistema enquanto você estava sem sinal.");
    expect(html).toContain("Para ficar com a do sistema, toque em Presente.");
    expect(html).toContain("Tentar de novo");
  });

  it("o aviso acima da lista diz quantos alunos conferir, sem Tentar todas", () => {
    const html = renderToStaticMarkup(
      createElement(RollFailureSummary, {
        failures: failureSummary(state)!,
        canEdit: true,
        disabled: false,
        signInHref: "/login",
        onRetry: () => {},
      }),
    );
    expect(html).toContain("1 marcação está sem confirmação.");
    expect(html).toContain("1 aluno mudou no sistema: confira na lista.");
    expect(html).not.toContain("Tentar todas");
  });
});

describe("o aviso que sai sem um toque na linha: as linhas de baixo não andam debaixo do dedo", () => {
  const groups = { main: [carla], onLeave: [], dropIns: [], others: [] };
  const failed = run(initRollState(groups, { renderedAt: 1_000 }), tap("absent", 1), {
    type: "resolve",
    entries: [entry("absent", 1)],
    result: unanswered,
  });
  const sending = run(failed, {
    type: "request",
    request: 2,
    entries: [{ studentId: carla.studentId, status: "absent" }],
    keepPlace: true,
  });
  const saved = run(sending, {
    type: "resolve",
    entries: [entry("absent", 2)],
    result: { ok: true, saved: 1, at: 2_000 },
  });
  const failureId = `roll-failure-${carla.studentId}`;
  /** O aviso da linha: a caixa dele, com o texto e o botão. */
  const notice = (html: string) =>
    /<div(?: data-over="true")? class="flex flex-wrap.*/s.exec(html)?.[0];

  it("indo de novo: o mesmo aviso, com o botão ocupado, que não perde o foco", () => {
    const before = notice(renderRow(failed))!;
    const during = notice(renderRow(sending))!;
    expect(during).toContain("Sem confirmação: Falta.");
    expect(during).toContain('aria-busy="true"');
    expect(during).toContain("animate-spin");
    expect(during).not.toContain("disabled=");
    expect(before).toContain('aria-busy="false"');
    // Fora o botão ocupado, é a mesma caixa: a altura não muda.
    const still = (html: string) =>
      html
        .replace(/aria-busy="\w+"/, "")
        .replace(/<svg[^>]*(refresh|loader|rotate).*?<\/svg>/s, "");
    expect(still(during)).toBe(still(before));
  });

  it("a que falhou depois do toque: só a borda tracejada e 'Conferir', no espaço fixo, até a lista parar", () => {
    const at = Date.parse("2027-02-17T22:00:00Z");
    const late = run(initRollState(groups, { renderedAt: 1_000 }), tap("absent", 1), {
      type: "resolve",
      entries: [{ ...entry("absent", 1), seq: 7, tap: { before: null, mine: [], at, sends: 0 } }],
      result: unanswered,
      now: at + 6_000,
    });
    const html = renderRow(late);
    // Antes: o aviso e o "Tentar de novo" entravam aqui, e as linhas de baixo desciam.
    expect(notice(html)).toBeUndefined();
    expect(html).not.toContain("Tentar de novo");
    expect(html).toContain("Conferir");
    expect(button(html, "absent")).toContain("border-dashed");
    expect(button(html, "absent")).not.toContain(failureId);
    const still = renderRow(run(late, { type: "releasePlaces" }));
    expect(notice(still)).toContain("Sem confirmação: Falta.");
    expect(still).not.toContain("Conferir");
  });

  it("a que só esperou demais na fila continua em 'Salvando…': a tela lê o banco e a manda sozinha", () => {
    const at = Date.parse("2027-02-17T22:00:00Z");
    const waited = (status: AttendanceStatus | null) =>
      run(initRollState(groups, { renderedAt: 1_000 }), tap("absent", 1), {
        type: "resolve",
        entries: [
          {
            ...entry("absent", 1),
            status,
            seq: 7,
            tap: { before: null, mine: [], at, sends: 0 },
            unsent: true,
          },
        ],
        result: unanswered,
        now: at + 3_000,
      });
    const says = (state: RollState) =>
      renderRow(state, { going: stillGoing(state, state.rows[carla.studentId]!) });
    // Antes: "Conferir", em vermelho, em toda marcação que esperou mais de 2 segundos numa internet lenta.
    expect(says(waited("absent"))).toContain("Salvando…");
    expect(says(waited("absent"))).not.toContain("Conferir");
    // Outra pessoa fechou a chamada: nada sai sozinho, e a pessoa precisa olhar.
    expect(says({ ...waited("absent"), closed: true })).toContain("Conferir");
    // Desfazer também não sai sozinho.
    expect(says(waited(null))).toContain("Conferir");
  });

  it("salva: some da vista e do leitor de tela, e só guarda o lugar", () => {
    const html = renderRow(saved);
    expect(notice(html)).toMatch(/^<div data-over="true" class="[^"]*\binvisible\b/);
    // A descrição dos botões não fala mais dela.
    expect(button(html, "absent")).not.toContain(failureId);
    const released = renderRow(run(saved, { type: "releasePlaces" }));
    expect(notice(released)).toBeUndefined();
  });

  it("o de cima da lista também", () => {
    const summary = (state: RollState) =>
      renderToStaticMarkup(
        createElement(RollFailureSummary, {
          failures: { ...failureSummary(state)!, retriable: 2 },
          canEdit: true,
          disabled: false,
          signInHref: "/login",
          onRetry: () => {},
        }),
      );
    expect(summary(failed)).toContain('aria-busy="false"');
    expect(summary(sending)).toContain('aria-busy="true"');
    expect(summary(sending)).not.toContain("invisible");
    expect(summary(saved)).toMatch(/^<div data-over="true" class="[^"]*\binvisible\b/);
  });

  it("Tentar de novo lê o banco antes de mandar: ocupado; sem resposta, diz na própria linha", () => {
    expect(notice(renderRow(failed, { retry: "reading" }))).toContain('aria-busy="true"');
    const unreachable = notice(renderRow(failed, { retry: "unreachable" }))!;
    expect(unreachable).toMatch(/role="status"> Ainda sem resposta do servidor\./);
    expect(unreachable).toContain('aria-busy="false"');
  });
});

describe("sessão que acabou no meio da chamada: o caminho para entrar de novo (ux-UX3-05, ux-UX3-06)", () => {
  const summary = (
    over: Partial<Parameters<typeof RollFailureSummary>[0]["failures"]>,
    retryAll?: RetryStatus,
  ) =>
    renderToStaticMarkup(
      createElement(RollFailureSummary, {
        failures: {
          count: 1,
          retriable: 1,
          changed: 0,
          text: "1 marcação não foi salva.",
          sharedMessage: null,
          signIn: false,
          sending: false,
          over: false,
          ...over,
        },
        canEdit: true,
        disabled: false,
        signInHref: "/login?next=%2Fapp%2Facademia-demo%2Fattendance%2Fx",
        retryAll,
        onRetry: () => {},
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

  it("'Tentar todas' lê o banco antes de mandar: ocupado e ainda com o foco; sem resposta, diz ao lado", () => {
    const two = { count: 2, retriable: 2 };
    const reading = summary(two, "reading");
    expect(reading).toContain('aria-busy="true"');
    expect(reading).toContain("animate-spin");
    expect(reading).not.toContain("disabled=");
    expect(reading).not.toContain("Ainda sem resposta");
    const unreachable = summary(two, "unreachable");
    expect(unreachable).toMatch(/role="status"[^>]*>Ainda sem resposta do servidor\./);
    expect(unreachable).toContain('aria-busy="false"');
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
