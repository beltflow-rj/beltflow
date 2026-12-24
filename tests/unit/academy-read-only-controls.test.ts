import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { createElement, createRef, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto (D4 e D5): na academia suspensa, cada controle da tela concorda com o
// banco. O que ele recusa (private.require_role, academy_suspended) mostra o aviso antes do envio; o
// que ele aceita de propósito (private.require_privacy_role, BD-B7) continua com o botão. Quais
// funções são de cada tipo é conferido em db-mirror.test.ts e em 40_academy_write_guard.sql.

// Os controles em dois passos guardam o "confirmando" por dentro, e aqui não há navegador para tocar
// no primeiro botão: com `secondStep.open`, todo useState(false) já começa em true.
const secondStep = vi.hoisted(() => ({ open: false }));
// O editor do modelo guarda num useState(null) quando mexeram nele: com `edited.already`, já mexeram.
const edited = vi.hoisted(() => ({ already: false }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) => {
      if (secondStep.open && initial === false) return react.useState(true);
      return react.useState(edited.already && initial === null ? 0 : initial);
    },
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/features/students/actions", () => ({
  createAndLinkGuardianAction: async () => ({ status: "idle" }),
  linkExistingGuardianAction: async () => ({ status: "idle" }),
  unlinkGuardianAction: async () => ({ status: "idle" }),
  updateGuardianLinkAction: async () => ({ status: "idle" }),
  uploadPhotoAction: async () => ({ status: "idle" }),
  removePhotoAction: async () => ({ status: "idle" }),
}));
vi.mock("@/features/certificates/actions", () => ({
  saveCertificateSettingsAction: async () => ({ status: "idle" }),
}));

const { AcademyReadOnlyProvider, ReadOnlyNotice, readOnlyNoticeText } =
  await import("@/components/app/academy-read-only");
const { SubmitButton } = await import("@/components/forms/form-parts");
const { ConfirmStep } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/confirm-step");
const { GuardiansSection } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/guardians-section");
const { StudentPhotoForm } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/student-photo");
const { DiscardSpamControl } = await import("@/components/leads/spam-controls");
const { ShowOnSiteToggle } = await import("@/components/site-settings/show-on-site-toggle");
const { CertificateSettingsEditor } = await import("@/components/certificates/settings-editor");

type Kind = "suspended" | "cancelled" | null;
type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];

/** O HTML do controle numa academia que grava (null), suspensa ou com o contrato encerrado. */
function render(kind: Kind, node: ReactNode): string {
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, node),
  );
}

const READ_ONLY = ["suspended", "cancelled"] as const;
const noop = async () => ({ status: "idle" as const });

/** Os textos dos botões de envio, na ordem da tela. */
const submits = (html: string) =>
  [...html.matchAll(/<button[^>]*type="submit"[^>]*>(.*?)<\/button>/gs)].map((m) =>
    (m[1] ?? "").replace(/<[^>]+>/g, "").trim(),
  );
const notices = (html: string) => html.match(/data-read-only-notice/g)?.length ?? 0;
/** O aviso pronto para receber o foco por código, fora da ordem do Tab. */
const FOCUSABLE_NOTICE = /<p(?=[^>]* tabindex="-1")(?=[^>]* data-read-only-notice)/;

beforeEach(() => {
  secondStep.open = false;
  edited.already = false;
});

describe("ConfirmStep: a confirmação na academia suspensa (D4)", () => {
  type StepProps = Parameters<typeof ConfirmStep>[0];
  const step = (props: Partial<StepProps> = {}) =>
    createElement(
      ConfirmStep,
      {
        confirmLabel: "Confirmar arquivamento",
        pendingLabel: "Arquivando…",
        action: () => {},
        ...props,
      } as StepProps,
      "Arquivar aluno",
    );

  it("por padrão, o aviso no lugar de confirmar; Cancelar continua", () => {
    secondStep.open = true;
    for (const kind of READ_ONLY) {
      const html = render(kind, step());
      expect(submits(html), kind).toEqual([]);
      expect(html, kind).toContain(readOnlyNoticeText(kind));
      expect(html, kind).toMatch(FOCUSABLE_NOTICE);
      expect(html, kind).toContain("Cancelar");
      expect(html, kind).toMatch(/<p[^>]* aria-labelledby="([^"]+)"[^]*?<span id="\1"/);
    }
  });

  it("com allowWhenReadOnly, o botão de confirmar fica, sem o aviso", () => {
    secondStep.open = true;
    for (const kind of READ_ONLY) {
      const html = render(kind, step({ allowWhenReadOnly: true }));
      expect(submits(html), kind).toEqual(["Confirmar arquivamento"]);
      expect(notices(html), kind).toBe(0);
    }
  });

  it("na academia que grava, nada muda", () => {
    expect(render(null, step())).toContain("Arquivar aluno");
    secondStep.open = true;
    const html = render(null, step());
    expect(submits(html)).toEqual(["Confirmar arquivamento"]);
    expect(notices(html)).toBe(0);
  });
});

describe("o foco do passo de confirmar, na academia suspensa", () => {
  // Quem abre o passo pelo teclado tem o foco levado, pelo ref, para o botão de confirmar. Com o
  // aviso no lugar do botão, o ref ficava vazio e o foco caía no começo da página.
  type Focusable = ReactElement<{ ref?: unknown; tabIndex?: number }>;
  /** O elemento que o componente devolve: sem navegador, o ref não chega a ser ligado. */
  function returned<P>(component: (props: P) => ReactNode, props: P): Focusable {
    const seen: ReactNode[] = [];
    render(
      "suspended",
      createElement(() => {
        seen.push(component(props));
        return null;
      }),
    );
    return seen[0] as Focusable;
  }

  it("o SubmitButton entrega o ref ao aviso, que recebe o foco sem entrar na ordem do Tab", () => {
    const ref = createRef<HTMLButtonElement>();
    const notice = returned(SubmitButton, { ref, children: "Confirmar" });
    expect(notice.type).toBe(ReadOnlyNotice);
    expect(notice.props.ref).toBe(ref);
    const paragraph = returned(
      ReadOnlyNotice,
      notice.props as Parameters<typeof ReadOnlyNotice>[0],
    );
    expect(paragraph.type).toBe("p");
    expect(paragraph.props.ref).toBe(ref);
    expect(paragraph.props.tabIndex).toBe(-1);
  });

  it("o aviso que já nasce na tela, sem ninguém levar o foco, não vira alvo de foco", () => {
    expect(render("suspended", createElement(ReadOnlyNotice, {}))).not.toContain("tabindex");
  });
});

describe("Responsáveis do aluno (D4)", () => {
  const section = () =>
    createElement(GuardiansSection, {
      slug: "academia-demo",
      studentId: "22222222-0000-4000-8000-000000000002",
      guardians: [
        {
          id: "33333333-0000-4000-8000-000000000003",
          fullName: "Responsável Fictício",
          email: null,
          phone: null,
          relationship: "mother",
          isLegal: true,
        },
      ],
      options: [],
      canEdit: true,
      canLink: true,
      requiresLegalGuardian: false,
      returnTo: "/app/academia-demo/students/x",
    });

  it("suspensa: dá para desvincular; cadastrar outro responsável mostra o aviso", () => {
    for (const kind of READ_ONLY) {
      secondStep.open = false;
      expect(render(kind, section()), kind).toContain(
        'aria-label="Desvincular Responsável Fictício"',
      );
      secondStep.open = true;
      const html = render(kind, section());
      expect(submits(html), kind).toEqual(["Confirmar desvinculação"]);
      // Um aviso só: o do formulário "Cadastrar novo responsável".
      expect(notices(html), kind).toBe(1);
    }
  });

  it("academia que grava: desvincular e cadastrar, sem aviso", () => {
    secondStep.open = true;
    const html = render(null, section());
    expect(submits(html)).toEqual(["Confirmar desvinculação", "Cadastrar e vincular"]);
    expect(notices(html)).toBe(0);
  });
});

describe("Descartar todos da quarentena (D5)", () => {
  const discard = () => createElement(DiscardSpamControl, { action: noop, count: 3 });

  it("suspensa: a confirmação vira o aviso (o banco recusa discard_spam_leads)", () => {
    secondStep.open = true;
    for (const kind of READ_ONLY) {
      const html = render(kind, discard());
      expect(submits(html), kind).toEqual([]);
      expect(html, kind).toContain(readOnlyNoticeText(kind));
      expect(html, kind).toMatch(FOCUSABLE_NOTICE);
    }
  });

  it("academia que grava: descarta em dois passos", () => {
    expect(render(null, discard())).toContain("Descartar todos");
    secondStep.open = true;
    expect(submits(render(null, discard()))).toEqual(["Descartar de vez"]);
  });
});

describe("Foto do aluno (D5)", () => {
  const photo = (uploadBlocked: "archived" | "minor" | null = null) =>
    createElement(StudentPhotoForm, {
      slug: "academia-demo",
      studentId: "22222222-0000-4000-8000-000000000002",
      hasPhoto: true,
      uploadBlocked,
      maxBytes: 900_000,
      accept: "image/jpeg",
    });

  it("suspensa: o aviso no lugar de Enviar foto (o banco recusa a foto nova)", () => {
    for (const kind of READ_ONLY) {
      const html = render(kind, photo());
      expect(submits(html), kind).toEqual([]);
      expect(notices(html), kind).toBe(1);
      expect(html, kind).toContain(readOnlyNoticeText(kind));
    }
  });

  it("suspensa: Remover foto continua, até o botão de confirmar (pedido do titular)", () => {
    for (const kind of READ_ONLY) {
      secondStep.open = false;
      expect(render(kind, photo()), kind).toContain("Remover foto");
      secondStep.open = true;
      const html = render(kind, photo());
      expect(submits(html), kind).toEqual(["Confirmar remoção"]);
      // O único aviso é o do envio.
      expect(notices(html), kind).toBe(1);
    }
  });

  it("arquivado ou menor sem responsável legal: diz o que falta, sem oferecer o envio, e a remoção fica", () => {
    const reasons = {
      archived: "Desarquive antes de enviar",
      minor: "vincule antes um responsável legal",
    };
    for (const blocked of ["archived", "minor"] as const) {
      secondStep.open = false;
      const html = render(null, photo(blocked));
      expect(html, blocked).toContain(reasons[blocked]);
      expect(html, blocked).not.toContain("Escolher foto");
      expect(submits(html), blocked).toEqual([]);
      expect(html, blocked).toContain("Remover foto");
    }
    secondStep.open = true;
  });

  it("academia que grava: Enviar foto, sem o aviso", () => {
    const html = render(null, photo());
    expect(submits(html)).toEqual(["Enviar foto"]);
    expect(notices(html)).toBe(0);
  });
});

describe("Aparece no site (D5)", () => {
  const toggle = (enabled: boolean, showWarning = true) =>
    createElement(ShowOnSiteToggle, {
      action: noop,
      classLabel: "Kids (fictícia)",
      enabled,
      showWarning,
    });

  it("suspensa: a situação em texto e o aviso, sem interruptor", () => {
    for (const kind of READ_ONLY)
      for (const enabled of [true, false]) {
        const html = render(kind, toggle(enabled));
        expect(html, kind).not.toMatch(/<button|<form|role="switch"/);
        expect(notices(html), kind).toBe(1);
        expect(html, kind).toContain(readOnlyNoticeText(kind));
        // O leitor de tela ainda sabe de que turma é a situação.
        expect(html, kind).toContain("Kids (fictícia)");
        expect(html, kind).toContain(enabled ? ">Ligado<" : ">Desligado<");
        // O site sai do ar com a suspensão (public_site só serve academia ativa).
        expect(html, kind).not.toContain("os horários estão no site");
      }
  });

  it("academia que grava: o interruptor com a situação, sem o aviso", () => {
    const on = render(null, toggle(true));
    expect(on).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="true"/);
    expect(on).toContain("Ligado: os horários estão no site");
    const off = render(null, toggle(false));
    expect(off).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"/);
    expect(notices(on) + notices(off)).toBe(0);
  });
});

describe("Modelo do certificado (D5)", () => {
  const editor = () =>
    createElement(CertificateSettingsEditor, {
      slug: "academia-demo",
      defaults: {
        version: 3,
        templateKey: "classic",
        accentColor: "#1B3A6B",
        title: "Certificado de graduação",
        body: "Certificamos que {aluno} recebeu a faixa {faixa} em {data}.",
        lineageLine: null,
        extraSignatures: [],
        logoDataUrl: null,
      },
      previewAcademy: { name: "Academia Demo", city: "Niterói", today: "2026-12-19" },
    });

  it("suspensa: o aviso no lugar de Salvar modelo; a prévia em PDF continua", () => {
    for (const kind of READ_ONLY) {
      const html = render(kind, editor());
      expect(submits(html), kind).toEqual([]);
      expect(html, kind).not.toContain("Salvar modelo");
      expect(notices(html), kind).toBe(1);
      expect(html, kind).toContain(readOnlyNoticeText(kind));
      expect(html, kind).toContain("Ver prévia (PDF)");
    }
  });

  it("academia que grava: Salvar modelo, sem o aviso", () => {
    const html = render(null, editor());
    expect(submits(html)).toEqual(["Salvar modelo"]);
    expect(notices(html)).toBe(0);
  });

  it("depois de mexer no modelo, só a academia que grava lê para salvar e ver as mudanças", () => {
    edited.already = true;
    const hint = "Salve para ver as mudanças.";
    expect(render(null, editor())).toContain(hint);
    for (const kind of READ_ONLY) expect(render(kind, editor()), kind).not.toContain(hint);
  });
});

describe("quem fura o aviso (allowWhenReadOnly)", () => {
  /** Só o que o banco aceita na suspensa. Um lugar novo aqui precisa da função dele no banco. */
  const ALLOWED: Record<string, string[]> = {
    "src/app/app/[academySlug]/leads/[leadId]/page.tsx": ["delete_lead"],
    "src/app/app/[academySlug]/students/[studentId]/guardians-section.tsx": ["unlink_guardian"],
    "src/app/app/[academySlug]/students/[studentId]/student-photo.tsx": ["set_student_photo"],
    "src/components/onboarding/dismiss-form.tsx": ["dismiss_onboarding"],
    "src/components/portal-access/portal-access-panel.tsx": [
      "revoke_portal_access",
      "revoke_portal_invitation",
    ],
    "src/components/support/support-sheet.tsx": ["send_support_message"],
  };

  /**
   * Quantas vezes o código liga a prop, de qualquer jeito: sozinha, `={true}`, `={conta}`, num objeto
   * ou no padrão. O tipo, o padrão `false`, o `={false}` e o repasse da própria prop não ligam nada.
   */
  const turnedOn = (code: string) =>
    code
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "")
      .match(
        /\ballowWhenReadOnly\b(?!\s*(?:[?,})]|:\s*boolean\b|=\s*false\b|=\s*\{\s*(?:false|allowWhenReadOnly)\s*\}))/g,
      )?.length ?? 0;

  it("a contagem vê a prop ligada de qualquer jeito, e só ela", () => {
    const on = [
      "<ConfirmStep allowWhenReadOnly>",
      '<ConfirmStep\n  allowWhenReadOnly\n  confirmLabel="Arquivar"\n>',
      "<SubmitButton allowWhenReadOnly={true} />",
      "<SubmitButton allowWhenReadOnly={ canErase } />",
      "<SubmitButton {...{ allowWhenReadOnly: true }} />",
      "function ConfirmStep({ allowWhenReadOnly = true }: Props) {}",
    ];
    const off = [
      "<SubmitButton allowWhenReadOnly={allowWhenReadOnly} />",
      "<SubmitButton allowWhenReadOnly={false} />",
      "function ConfirmStep({ allowWhenReadOnly = false }: Props) {}",
      "type Props = { allowWhenReadOnly?: boolean };",
      "if (readOnly && !allowWhenReadOnly) return <ReadOnlyNotice />;",
      "// allowWhenReadOnly: só para pedido de titular\n/** `allowWhenReadOnly` */",
    ];
    for (const code of on) expect(turnedOn(code), code).toBe(1);
    for (const code of off) expect(turnedOn(code), code).toBe(0);
  });

  it("são exatamente os controles que o banco aceita na academia suspensa", () => {
    const found: Record<string, number> = {};
    for (const entry of readdirSync("src", { recursive: true, encoding: "utf8" })) {
      if (!entry.endsWith(".tsx")) continue;
      const file = path.posix.join("src", entry.replaceAll("\\", "/"));
      const uses = turnedOn(readFileSync(file, "utf8"));
      if (uses > 0) found[file] = uses;
    }
    expect(found).toEqual(
      Object.fromEntries(Object.entries(ALLOWED).map(([file, rpcs]) => [file, rpcs.length])),
    );
  });
});
