import { describe, expect, it } from "vitest";

import { leaveQuestion, signOutQuestion } from "@/components/classes/leave-guard";
import { initRollState, type RollGroupsInput } from "@/components/classes/roll-state";
import {
  createRollStore,
  type RollLabel,
  type RollSend,
  type UnsavedRoll,
} from "@/components/classes/roll-store";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";

// Pergunta antes de seguir um link com marcação de chamada não salva (leave-guard.ts) e o aviso
// do navegador antes de recarregar ou fechar a aba (UnsavedRollsGuard): uma regra só para a
// chamada na tela e as que saíram dela, por usuário e academia.

const USER = "dddddddd-0000-4000-8000-00000000000a";
const OTHER_USER = "dddddddd-0000-4000-8000-00000000000b";
const ROLL = "/app/academia-demo/attendance/eeeeeeee-0000-4000-8000-000000000001";
const SCOPE = { slug: "academia-demo", userId: USER };

function label(over: Partial<RollLabel> = {}): RollLabel {
  return {
    userId: USER,
    slug: "academia-demo",
    href: ROLL,
    title: "Treino livre, 18/12",
    startTime: "07:00",
    endTime: "08:00",
    ...over,
  };
}

const roll = (over: Partial<UnsavedRoll>): UnsavedRoll => ({
  label: label(),
  onScreen: true,
  pending: 0,
  failed: 0,
  unsure: 0,
  ...over,
});

describe('signOutQuestion: a pergunta do "Sair"', () => {
  it("sem nada a perder, não pergunta", () => {
    expect(signOutQuestion([])).toBe("");
    expect(signOutQuestion([roll({ pending: 0 })])).toBe("");
  });

  it("uma marcação: a caminho, sem resposta ou recusada", () => {
    const unconfirmed =
      "1 marcação está sem confirmação. Se você sair, ela não será enviada de novo. Sair mesmo assim?";
    expect(signOutQuestion([roll({ pending: 1 })])).toBe(unconfirmed);
    expect(signOutQuestion([roll({ failed: 1, unsure: 1 })])).toBe(unconfirmed);
    expect(signOutQuestion([roll({ failed: 1 })])).toBe(
      "1 marcação não foi salva. Se você sair, ela não será enviada de novo. Sair mesmo assim?",
    );
  });

  it("soma todas as chamadas da aba, na tela ou fora dela, de qualquer academia", () => {
    expect(
      signOutQuestion([
        roll({ pending: 2 }),
        roll({ onScreen: false, failed: 3, unsure: 1 }),
        roll({ onScreen: false, failed: 1, label: label({ slug: "outra-academia" }) }),
      ]),
    ).toBe(
      "3 marcações não foram salvas e 3 estão sem confirmação. Se você sair, elas não serão enviadas de novo. Sair mesmo assim?",
    );
  });
});

describe("leaveQuestion: a pergunta antes de um link", () => {
  it("chamada na tela: na academia, só com falha; para fora dela, também com gravação a caminho", () => {
    const saving = [roll({ pending: 2 })];
    expect(leaveQuestion("/app/academia-demo/attendance", SCOPE, saving)).toBe("");
    expect(leaveQuestion("/app", SCOPE, saving)).toBe(
      "2 marcações estão sem confirmação. O aviso sobre elas só aparece nas páginas da academia. Sair mesmo assim?",
    );
    expect(leaveQuestion("/app/academia-demo", SCOPE, [roll({ pending: 2, failed: 1 })])).toBe(
      "1 marcação não foi salva. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
  });

  it("chamada que já saiu da tela (está no aviso): na academia não pergunta; para fora dela, pergunta (ux-UX01-PERDA-SILENCIOSA-FORA-DA-ACADEMIA)", () => {
    const left = [roll({ onScreen: false, failed: 1 })];
    expect(leaveQuestion("/app/academia-demo/students", SCOPE, left)).toBe("");
    // Antes: o link para a conta (ou outra academia) não perguntava, e lá a falha sumia da vista.
    for (const path of ["/account", "/platform", "/app", "/app/outra-academia"]) {
      expect(leaveQuestion(path, SCOPE, left)).toBe(
        "1 marcação não foi salva. O aviso sobre ela só aparece nas páginas da academia. Sair mesmo assim?",
      );
    }
  });

  it("ir para a própria chamada nunca pergunta, nem com a página seguinte ainda carregando (ux-R6-PERGUNTA-AO-VOLTAR-PARA-A-CHAMADA)", () => {
    // Com a página seguinte carregando, a chamada já saiu da tela (onScreen false).
    expect(leaveQuestion(ROLL, SCOPE, [roll({ onScreen: false, failed: 1 })])).toBe("");
    expect(leaveQuestion(ROLL, SCOPE, [roll({ onScreen: true, failed: 1 })])).toBe("");
  });

  it("só contam as chamadas da academia e do usuário da página", () => {
    const rolls = [
      roll({ onScreen: false, failed: 1, label: label({ userId: OTHER_USER }) }),
      roll({ onScreen: false, pending: 1, label: label({ slug: "outra-academia" }) }),
    ];
    expect(leaveQuestion("/account", SCOPE, rolls)).toBe("");
  });

  it("soma a chamada na tela e as que saíram dela numa pergunta só", () => {
    const rolls = [
      roll({ onScreen: true, failed: 1 }),
      roll({
        onScreen: false,
        failed: 2,
        label: label({ href: "/app/academia-demo/attendance/outra" }),
      }),
    ];
    expect(leaveQuestion("/account", SCOPE, rolls)).toMatch(/^3 marcações não foram salvas\./);
    expect(leaveQuestion("/app/academia-demo", SCOPE, rolls)).toMatch(
      /^1 marcação não foi salva\./,
    );
  });

  it("falha sem resposta (pode estar no banco) nunca é chamada de 'não foi salva' (roll-ROLL3-07, ux-UX3-03)", () => {
    // Antes: "1 marcação não foi salva." para uma Falta sem resposta que depois apareceu no banco.
    const unsure = [roll({ onScreen: true, failed: 1, unsure: 1 })];
    expect(leaveQuestion("/app/academia-demo", SCOPE, unsure)).toBe(
      "1 marcação está sem confirmação. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
    const mixed = [roll({ onScreen: true, pending: 1, failed: 3, unsure: 1 })];
    expect(leaveQuestion("/app/academia-demo", SCOPE, mixed)).toBe(
      "2 marcações não foram salvas e 1 está sem confirmação. Elas vão ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
    // Para fora da academia, o que ainda está a caminho também está sem confirmação.
    expect(leaveQuestion("/account", SCOPE, mixed)).toBe(
      "2 marcações não foram salvas e 2 estão sem confirmação. O aviso sobre elas só aparece nas páginas da academia. Sair mesmo assim?",
    );
  });
});

describe("memória da aba: o que recarregar ou fechar perderia", () => {
  const ana: RollStudent = {
    studentId: "aaaaaaaa-0000-4000-8000-000000000004",
    fullName: "Ana Almeida (fictício)",
    registrationNumber: 4,
    studentStatus: "active",
    archived: false,
    minor: false,
    experimental: false,
    mark: null,
  };
  const groups: RollGroupsInput = { main: [ana], onLeave: [], dropIns: [], others: [] };

  it("hasUnsaved e unsavedRolls valem para a chamada na tela e fora dela, de qualquer academia", async () => {
    const store = createRollStore();
    let fail: () => void = () => {};
    const send: RollSend = () =>
      new Promise<RecordAttendanceResult>((_, reject) => {
        fail = () => reject(new TypeError("Failed to fetch"));
      });
    const sessionId = "eeeeeeee-0000-4000-8000-000000000009";
    store.open(sessionId, {
      label: label({ slug: "outra-academia" }),
      initial: initRollState(groups),
      groups,
      renderedAt: 0,
      send,
      read: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    expect(store.hasUnsaved()).toBe(false);
    expect(store.unsavedRolls()).toEqual([]);

    const request = store.nextRequest();
    const entries = [{ studentId: ana.studentId, status: "absent" as const }];
    store.dispatch(sessionId, { type: "request", request, entries });
    store.send(sessionId, [{ ...entries[0]!, request }]);
    expect(store.hasUnsaved()).toBe(true);
    expect(store.unsavedRolls()).toEqual([
      {
        label: label({ slug: "outra-academia" }),
        onScreen: true,
        pending: 1,
        failed: 0,
        unsure: 0,
      },
    ]);

    store.close(sessionId);
    fail();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.hasUnsaved()).toBe(true);
    expect(store.unsavedRolls()).toMatchObject([
      { onScreen: false, pending: 0, failed: 1, unsure: 1 },
    ]);
  });
});
