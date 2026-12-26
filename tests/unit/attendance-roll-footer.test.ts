import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { AttendanceStatus, SessionStatus } from "@/lib/classes/domain";
import type { RollStudent } from "@/lib/classes/roll";

// O que a chamada oferece em cada situação da aula (revisão antes do piloto), renderizada sem
// navegador: "Desfazer marcações" enquanto dá para mexer, "Cancelar aula" sem nenhuma marcação (e
// por que ele não aparece, quando há), "Reabrir aula" na cancelada, e o texto de cada confirmação.

// Os passos de confirmação abrem no próprio lugar e guardam isso num useState(false); sem navegador
// para tocar no botão, `opened.panels` já começa com todos abertos.
const opened = vi.hoisted(() => ({ panels: false }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) =>
      react.useState(opened.panels && initial === false ? true : initial),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => "/app/academia-a/attendance/1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/features/attendance/actions", () => {
  const action = async () => ({ status: "idle" });
  // As únicas da chamada, e só no toque da pessoa: "Fechar chamada" e o relógio da aba têm caminho próprio.
  return { cancelSessionAction: action, reopenSessionAction: action };
});

const { AcademyReadOnlyProvider, readOnlyNoticeText } =
  await import("@/components/app/academy-read-only");
const { HighlightLink } = await import("@/components/app/highlight-card");
const { searchStatusText } = await import("@/components/classes/roll-drop-in-search");
const { RollWorkspace } = await import("@/components/classes/roll-workspace");
const { RollCall } = await import("@/components/classes/roll-call");

let nextStudent = 0;
function student(
  name: string,
  mark: AttendanceStatus | null = null,
  over: Partial<RollStudent> = {},
): RollStudent {
  nextStudent += 1;
  return {
    studentId: `aaaaaaaa-0000-4000-8000-${String(nextStudent).padStart(12, "0")}`,
    fullName: `${name} (fictício)`,
    registrationNumber: nextStudent,
    studentStatus: "active",
    archived: false,
    minor: false,
    experimental: false,
    mark: mark ? { status: mark, dropIn: false } : null,
    ...over,
  };
}

type WorkspaceProps = Parameters<typeof RollWorkspace>[0];
type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];

/** A chamada de quem pode tudo nela (rollPermissions do dono), com o status e as listas dados. */
function render(
  status: SessionStatus,
  main: RollStudent[],
  over: Partial<WorkspaceProps> = {},
  kind: AcademyReadOnlyKind = null,
): string {
  const canEdit = status !== "cancelled";
  const props: WorkspaceProps = {
    slug: "academia-a",
    sessionId: "22222222-0000-4000-8000-000000000001",
    title: "Adulto, 22/12",
    startTime: "19:00",
    endsAt: "2026-12-22T23:00:00Z",
    endTime: "20:00",
    renderedAt: 1_000,
    changedAt: "2026-12-22T21:55:00.000000+00:00",
    status,
    canEdit,
    canClose: status === "open",
    canCancel: status === "open",
    canReopen: status === "cancelled",
    main,
    onLeave: [],
    dropIns: [],
    others: [],
    enrollHref: null,
    registerHref: null,
    ...over,
  };
  return renderToStaticMarkup(
    createElement(
      AcademyReadOnlyProvider,
      { kind } as ProviderProps,
      createElement(RollWorkspace, props),
    ),
  );
}

/** O texto que a pessoa lê, sem as marcas e com os espaços juntos. */
const textOf = (html: string) =>
  html
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
/** Os rótulos dos botões, na ordem da tela. */
const buttons = (html: string) =>
  [...html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs)].map((m) => textOf(m[1] ?? ""));

const WHY_NO_CANCEL =
  "Só dá para cancelar a aula sem nenhuma marcação. Para cancelar, desfaça as marcações antes.";

beforeEach(() => {
  opened.panels = false;
  nextStudent = 0;
});

describe("rodapé da chamada: desfazer, cancelar e reabrir", () => {
  it("aberta com marcação: desfazer aparece, cancelar não, e a tela diz por quê", () => {
    const html = render("open", [student("Ana", "present"), student("Bia")]);
    expect(buttons(html)).toContain("Fechar chamada");
    expect(buttons(html)).toContain("Desfazer marcações");
    expect(buttons(html)).not.toContain("Cancelar aula");
    expect(textOf(html)).toContain(WHY_NO_CANCEL);
  });

  it("a pergunta de quem deu a aula vem dentro da confirmação de fechar, e só nela", () => {
    const over = { closeQuestion: createElement("p", null, "Quem deu esta aula?") };
    expect(textOf(render("open", [student("Ana")], over))).not.toContain("Quem deu esta aula?");
    opened.panels = true;
    expect(textOf(render("open", [student("Ana")], over))).toMatch(
      /Quem deu esta aula\? Confirmar e fechar/,
    );
  });

  it("uma marcação em qualquer grupo já conta: afastado, avulso e quem saiu da lista", () => {
    const ana = [student("Ana")];
    for (const over of [
      { onLeave: [student("Caio", "excused", { studentStatus: "on_leave" })] },
      { dropIns: [student("Duda", null, { mark: { status: "present", dropIn: true } })] },
      { others: [student("Edu", "present", { studentStatus: "inactive" })] },
    ]) {
      const html = render("open", ana, over);
      expect(buttons(html)).toContain("Desfazer marcações");
      expect(buttons(html)).not.toContain("Cancelar aula");
    }
  });

  it("aberta sem marcação: só cancelar, sem explicação", () => {
    const html = render("open", [student("Ana"), student("Bia")]);
    expect(buttons(html)).toContain("Cancelar aula");
    expect(buttons(html)).not.toContain("Desfazer marcações");
    expect(textOf(html)).not.toContain(WHY_NO_CANCEL);
  });

  it("fechada, ainda no prazo: desfazer aparece, e nada fala de cancelar", () => {
    const html = render("closed", [student("Ana", "present"), student("Bia", "absent")]);
    expect(buttons(html)).toContain("Desfazer marcações");
    expect(buttons(html)).not.toContain("Cancelar aula");
    expect(buttons(html)).not.toContain("Fechar chamada");
    expect(textOf(html)).not.toContain(WHY_NO_CANCEL);
  });

  it("só consulta (professor fora do prazo, financeiro): nenhuma ação", () => {
    const readOnly = { canEdit: false, canClose: false, canCancel: false };
    for (const status of ["open", "closed"] as const) {
      const html = render(status, [student("Ana", "present")], readOnly);
      expect(buttons(html)).toEqual([]);
      expect(textOf(html)).not.toContain(WHY_NO_CANCEL);
    }
  });

  it("academia suspensa: desfazer não aparece (o banco recusaria)", () => {
    const html = render("open", [student("Ana", "present")], {}, "suspended");
    expect(buttons(html)).not.toContain("Desfazer marcações");
    expect(textOf(html)).toContain(readOnlyNoticeText("suspended"));
  });

  it("academia suspensa: nada que grave na chamada, e a frase uma vez só; a leitura continua", () => {
    const roll = [student("Ana", "present"), student("Bia")];
    for (const status of ["open", "closed"] as const) {
      const html = render(
        status,
        roll,
        { enrollHref: "/turma", notice: "Você ainda pode corrigir." },
        "suspended",
      );
      expect(buttons(html), status).toEqual([]);
      expect(textOf(html).split(readOnlyNoticeText("suspended")), status).toHaveLength(2);
      expect(textOf(html)).toMatch(/Ana \(fictício\).*Presente.*Bia \(fictício\).*Sem marcação/);
      expect(textOf(html)).not.toContain("Você ainda pode corrigir.");
    }
    // Sem ninguém marcado, "Cancelar aula" também não aparece; e sem ninguém na lista, a frase continua.
    expect(buttons(render("open", [student("Ana")], {}, "suspended"))).toEqual([]);
    const empty = render("open", [], { enrollHref: "/turma" }, "suspended");
    expect(textOf(empty)).toContain(readOnlyNoticeText("suspended"));
    expect(textOf(empty)).not.toContain("Matricular alunos na turma");
  });

  it("a confirmação de desfazer diz quantas marcações saem e o que acontece depois", () => {
    opened.panels = true;
    const open = textOf(render("open", [student("Ana", "present"), student("Bia", "absent")]));
    expect(open).toContain(
      "As 2 marcações desta aula vão ser apagadas. A aula continua aberta: dá para marcar de novo ou cancelar a aula.",
    );
    expect(open).toContain("Confirmar e desfazer Voltar");
    const closed = textOf(render("closed", [student("Ana", "present"), student("Bia")]));
    expect(closed).toContain(
      "A marcação desta aula vai ser apagada. A chamada continua fechada, e quem ficar sem marcação não leva falta.",
    );
  });

  it("fechar com marcação ainda saindo: a confirmação espera e diz por quê", () => {
    opened.panels = true;
    const html = render("open", [student("Ana", "present"), student("Bia")]);
    expect(textOf(html)).toContain(
      "Salvando as últimas marcações. Já dá para fechar quando terminar.",
    );
    const confirm = /<button\b[^>]*>(?:(?!<\/button>).)*Confirmar e fechar<\/button>/s.exec(html)!;
    expect(confirm[0]).toMatch(/^<button\b[^>]* disabled=""/);
    // Com ele parado, o foco vai para "Voltar": a pergunta é lida ali, e o andamento é falado sozinho.
    const id = /aria-describedby="([^"]+)"/.exec(confirm[0])![1]!;
    const back = /<button\b[^>]*>Voltar<\/button>/.exec(html.slice(html.indexOf(confirm[0])))!;
    expect(back[0]).toContain(`aria-describedby="${id}"`);
    expect(html).toMatch(/role="status">(?:(?!<\/div>).)*Salvando as últimas marcações/s);
  });

  it("a confirmação de cancelar diz que dá para reabrir", () => {
    opened.panels = true;
    const html = render("open", [student("Ana")]);
    expect(textOf(html)).toContain(
      "Cancelou por engano? Dá para reabrir a aula nesta tela, no mesmo prazo de corrigir a chamada.",
    );
    expect(textOf(html)).not.toMatch(/não dá para desfazer/i);
    expect(buttons(html)).toContain("Confirmar cancelamento");
  });
});

type RollProps = Parameters<typeof RollCall>[0];
const idleForm = { state: { status: "idle" as const }, action: () => {}, pending: false };

/** A chamada com a resposta de cada formulário dada. */
function answeredRoll(
  status: SessionStatus,
  main: RollStudent[],
  forms: Partial<Pick<RollProps, "close" | "cancel" | "reopen">>,
): string {
  return renderToStaticMarkup(
    createElement(RollCall, {
      slug: "academia-a",
      sessionId: "22222222-0000-4000-8000-000000000001",
      userId: "u",
      title: "Adulto, 22/12",
      startTime: "19:00",
      endsAt: "2026-12-22T23:00:00Z",
      endTime: "20:00",
      renderedAt: 1_000,
      changedAt: "2026-12-22T21:55:00.000000+00:00",
      status,
      canEdit: status !== "cancelled",
      canClose: status === "open",
      canCancel: status === "open",
      canReopen: status === "cancelled",
      main,
      onLeave: [],
      dropIns: [],
      others: [],
      enrollHref: null,
      registerHref: null,
      close: idleForm,
      cancel: idleForm,
      reopen: idleForm,
      ...forms,
    }),
  );
}

describe("recusado porque a sessão é de outra conta", () => {
  const message =
    "Outra conta entrou neste aparelho, e nada foi feito. Toque em Entrar de novo para voltar à sua conta.";
  const refused = { ...idleForm, state: { status: "error" as const, message } };
  const other = { ...refused, state: { ...refused.state, code: "session_changed" as const } };
  const links = (html: string) =>
    [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>(?:(?!<\/a>).)*Entrar de novo<\/a>/gs)].map(
      (m) => m[1],
    );

  it("fechar, cancelar e reabrir trazem Entrar de novo, que volta para esta chamada", () => {
    opened.panels = true;
    for (const [status, forms] of [
      ["open", { close: other }],
      ["open", { cancel: other }],
      ["cancelled", { reopen: other }],
    ] as const) {
      const html = answeredRoll(status, [student("Ana")], forms);
      expect(textOf(html)).toContain(message);
      expect(links(html)).toEqual(["/login?next=%2Fapp%2Facademia-a%2Fattendance%2F1"]);
      // O link resolve a recusa: a pergunta de quem sai da chamada não entra na frente (leave-guard.ts).
      expect(html).toMatch(/<a\b[^>]*data-leave-guard="skip"/);
    }
  });

  it("outra recusa não manda entrar de novo", () => {
    opened.panels = true;
    expect(links(answeredRoll("open", [student("Ana")], { close: refused }))).toEqual([]);
  });
});

describe("cancelar recusado porque outro aparelho marcou", () => {
  const REFUSED = "A chamada já tem marcações.";
  const refusedRoll = (status: SessionStatus, main: RollStudent[], closed?: string) =>
    answeredRoll(status, main, {
      cancel: { ...idleForm, state: { status: "error", message: REFUSED } },
      ...(closed
        ? { close: { ...idleForm, state: { status: "success" as const, message: closed } } }
        : {}),
    });

  it("com o retrato novo, o motivo fica na tela, junto de Desfazer marcações", () => {
    const html = refusedRoll("open", [student("Ana"), student("Bia", "present")]);
    expect(textOf(html)).toContain(REFUSED);
    expect(buttons(html)).toContain("Desfazer marcações");
    expect(buttons(html)).not.toContain("Cancelar aula");
  });

  it("quem fechou a chamada depois não vê o erro antigo ao lado do resultado", () => {
    const text = textOf(refusedRoll("closed", [student("Ana", "present")], "Chamada fechada."));
    expect(text).toContain("Chamada fechada.");
    expect(text).not.toContain(REFUSED);
  });

  it("sem marcação na tela, o motivo é do formulário; na aula cancelada, não aparece", () => {
    expect(textOf(refusedRoll("open", [student("Ana")]))).not.toContain(REFUSED);
    opened.panels = true;
    expect(textOf(refusedRoll("open", [student("Ana")])).split(REFUSED)).toHaveLength(2);
    expect(textOf(refusedRoll("cancelled", [student("Ana")]))).not.toContain(REFUSED);
  });
});

describe("a pergunta de Fechar chamada", () => {
  const ABSENT = "Quem ficou sem marcação vai ficar com falta.";
  it("só fala em falta quando há alguém sem marcação", () => {
    opened.panels = true;
    expect(textOf(render("open", [student("Ana", "present"), student("Bia")]))).toContain(ABSENT);
    const all = textOf(render("open", [student("Ana", "present"), student("Bia", "excused")]));
    expect(all).toContain("Todos os alunos da lista já têm marcação.");
    expect(all).not.toContain(ABSENT);
  });
});

describe("o link da chamada aberta no destaque da Visão geral", () => {
  const link = (kind: AcademyReadOnlyKind, label: string) =>
    textOf(
      renderToStaticMarkup(
        createElement(
          AcademyReadOnlyProvider,
          { kind } as ProviderProps,
          createElement(
            HighlightLink,
            { href: "/x" } as Parameters<typeof HighlightLink>[0],
            label,
          ),
        ),
      ),
    );
  it("academia suspensa: só dá para ver a chamada; os outros destaques não mudam", () => {
    expect(link(null, "Continuar chamada")).toBe("Continuar chamada");
    expect(link("suspended", "Continuar chamada")).toBe("Ver chamada");
    expect(link("suspended", "Ver mensalidades")).toBe("Ver mensalidades");
  });
});

describe("aula cancelada", () => {
  it("quem pode cancelar pode reabrir, com confirmação", () => {
    const html = render("cancelled", [student("Ana")]);
    expect(buttons(html)).toEqual(["Reabrir aula"]);
    opened.panels = true;
    const confirming = render("cancelled", [student("Ana")]);
    expect(textOf(confirming)).toContain(
      "A aula volta a ficar aberta, para você fazer a chamada. O motivo do cancelamento sai dela.",
    );
    expect(buttons(confirming)).toEqual(["Confirmar e reabrir", "Voltar"]);
  });

  it("sem o papel ou fora do prazo, não aparece nenhum botão", () => {
    expect(buttons(render("cancelled", [student("Ana")], { canReopen: false }))).toEqual([]);
  });

  it("academia suspensa: o aviso no lugar do botão", () => {
    const html = render("cancelled", [student("Ana")], {}, "suspended");
    expect(buttons(html)).toEqual([]);
    expect(textOf(html)).toContain(readOnlyNoticeText("suspended"));
  });
});

describe("busca do aluno avulso", () => {
  const edu = { id: "e", fullName: "Edu (fictício)", registrationNumber: 9, minor: false };

  it("sem resultado, manda conferir a lista (a busca tira quem é da turma) e diz quem ativa o inativo", () => {
    expect(searchStatusText({ status: "done", students: [] }, 0)).toBe(
      "Nenhum aluno encontrado fora da lista. Veja se ele já está na turma ou em Afastados. Aluno inativo não aparece aqui: o dono ou um administrador pode ativar na ficha dele.",
    );
  });

  it("com resultado, conta quem ainda não está na chamada", () => {
    expect(searchStatusText({ status: "done", students: [edu] }, 1)).toBe("1 aluno encontrado.");
    expect(searchStatusText({ status: "done", students: [edu] }, 0)).toBe(
      "Os alunos encontrados já estão na chamada.",
    );
  });
});

describe("Afastados", () => {
  const RETURNED = "Quem só voltou a treinar depois desta aula também fica aqui.";

  it("explica quem treina hoje, mas estava afastado no dia da aula", () => {
    const away = student("Caio", null, { studentStatus: "on_leave" });
    const back = student("Duda");
    expect(textOf(render("open", [student("Ana")], { onLeave: [away] }))).not.toContain(RETURNED);
    expect(textOf(render("open", [student("Ana")], { onLeave: [away, back] }))).toContain(
      `Aluno afastado não leva falta ao fechar a chamada. ${RETURNED}`,
    );
  });
});
