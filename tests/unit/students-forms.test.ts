import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "@/lib/forms";
import type { AcademyRole } from "@/lib/permissions/roles";
import { formatPhoneBR, guardianVersion } from "@/lib/students/domain";
import {
  afterAttempt,
  CHILD_NEEDS_MANAGER,
  enrollmentAccess,
  ENROLLMENT_UNANSWERED,
} from "@/lib/students/enrollment";

// Revisão antes do piloto, lote 2: os formulários do aluno e dos responsáveis. O que o servidor
// decide está em students-records.test.ts; aqui, o que chega à tela.

// Sem navegador não há clique nem envio: `response` é a resposta da ação, e `stepOpen` começa com o
// passo "Mudar parentesco" aberto (ele guarda, num useState(null), a resposta em que foi aberto).
// `kept`, quando é uma lista, é o que o React guarda de cada useState enquanto a tela está aberta: a
// segunda renderização recebe os valores da primeira, mesmo com propriedades novas.
const ui = vi.hoisted(() => ({
  response: null as unknown,
  stepOpen: false,
  kept: null as unknown[] | null,
  hook: 0,
}));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  const { initialActionState } = await import("@/lib/forms");
  return {
    ...react,
    useActionState: (...args: Parameters<typeof react.useActionState>) =>
      ui.response ? [ui.response, () => {}, false] : react.useActionState(...args),
    useState: (initial?: unknown) => {
      if (!ui.kept)
        return react.useState(ui.stepOpen && initial === null ? initialActionState : initial);
      const hook = ui.hook++;
      if (hook === ui.kept.length) ui.kept.push(initial);
      return [ui.kept[hook], () => {}];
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
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { StudentForm } = await import("@/components/students/student-form");
const { sentValues } = await import("@/components/students/student-form-values");
const { PhoneField } = await import("@/components/forms/phone-field");
const { GuardiansSection } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/guardians-section");
const { GuardianForm } =
  await import("../../src/app/app/[academySlug]/guardians/[guardianId]/edit/guardian-form");

beforeEach(() => {
  ui.response = null;
  ui.stepOpen = false;
  ui.kept = null;
});

/** O elemento <name ...>...</name> que tem o atributo dado. */
const element = (html: string, name: string, attribute: string) =>
  html.match(new RegExp(`<${name}(?=[^>]*${attribute})[^>]*>.*?</${name}>`, "s"))?.[0] ?? "";
const alertText = (html: string) => element(html, "div", 'role="alert"').replace(/<[^>]+>/g, "");

describe("StudentForm", () => {
  type Props = Parameters<typeof StudentForm>[0];
  const edit = (props: Partial<Props> = {}) =>
    renderToStaticMarkup(
      createElement(StudentForm, {
        mode: "edit",
        action: async () => ({ status: "idle" as const }),
        today: "2026-12-18",
        updatedAt: "2026-12-10T12:00:00.123456+00:00",
        cancelHref: "/app/academia/students/x",
        ...props,
      }),
    );
  /** Os graus oferecidos no seletor. */
  const degrees = (defaults: Props["defaults"]) => {
    const select = element(edit({ defaults }), "select", 'name="declaredDegree"');
    return [...select.matchAll(/value="(\d+)"/g)].map((m) => Number(m[1]));
  };

  it("a branca e as infantis oferecem do 1º ao 10º grau; as adultas, os delas", () => {
    const upTo = (max: number) => Array.from({ length: max }, (_, i) => i + 1);
    expect(degrees({ declaredBelt: "white" })).toEqual(upTo(10));
    expect(degrees({ declaredBelt: "grey_white" })).toEqual(upTo(10));
    expect(degrees({ declaredBelt: "blue" })).toEqual(upTo(4));
    expect(degrees({ declaredBelt: "" })).toEqual([]);
  });

  it("o grau gravado acima do limite continua na lista: sem ele, salvar o apagaria", () => {
    expect(degrees({ declaredBelt: "blue", declaredDegree: "5" })).toEqual([1, 2, 3, 4, 5]);
  });

  it("a edição leva a data da ficha que a tela mostra; o cadastro não tem o que comparar", () => {
    expect(edit()).toMatch(
      /<input(?=[^>]*type="hidden")(?=[^>]*name="updatedAt")[^>]*value="2026-12-10T12:00:00.123456\+00:00"/,
    );
    expect(edit({ mode: "create", updatedAt: undefined })).not.toContain("updatedAt");
  });

  it("o que a troca do e-mail desfaz fica embaixo do campo, ligado a ele", () => {
    const html = edit({ emailHint: "Trocar o e-mail tira esta pessoa do portal." });
    expect(element(html, "p", 'id="field-email-hint"')).toContain("tira esta pessoa do portal");
    expect(html).toMatch(/<input(?=[^>]*name="email")[^>]*aria-describedby="field-email-hint"/);
    expect(edit()).not.toContain("field-email-hint");
  });

  it("erro na faixa travada, que não tem campo na tela, vai para o aviso do topo", () => {
    ui.response = {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { declaredDegree: ["Esta faixa vai até o 4º grau."] },
    } satisfies ActionState;
    expect(alertText(edit({ beltLock: "Faixa já confirmada." }))).toBe(
      "Esta faixa vai até o 4º grau.",
    );
    // Destravada, o erro fica no campo.
    const open = edit({ defaults: { declaredBelt: "blue" } });
    expect(alertText(open)).toBe("Revise os campos destacados.");
    expect(element(open, "p", 'id="field-declaredDegree-error"')).toContain("4º grau");
  });

  it("ficha repetida: o link abre em outra aba, e a confirmação leva as fichas vistas", () => {
    const create = () => edit({ mode: "create", updatedAt: undefined });
    expect(create()).not.toContain("confirmedSame");
    ui.response = {
      status: "error",
      message: "Este aluno parece já ter cadastro. Nada foi salvo ainda: confira abaixo.",
      data: {
        key: "a",
        students: [{ href: "/app/academia/students/a", name: "Ana", details: "matrícula 0007" }],
        guardian: null,
      },
    };
    const html = create();
    expect(alertText(html)).toContain("Nada foi salvo ainda");
    const link = element(html, "a", 'href="/app/academia/students/a"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain("Ana");
    expect(html).toMatch(
      /<input(?=[^>]*type="checkbox")(?=[^>]*name="confirmedSame")(?=[^>]*value="a")(?![^>]*checked)/,
    );
  });
});

describe("ficha com outro nome e o mesmo responsável", () => {
  it("diz qual é e pede a confirmação, sem supor quem é o responsável", async () => {
    const { RepeatedNotice } = await import("@/components/students/repeated-notice");
    const html = renderToStaticMarkup(
      createElement(RepeatedNotice, {
        records: {
          key: "a",
          students: [{ href: "/x/a", name: "Theo Alves", details: "ativo", sameGuardian: true }],
          guardian: null,
        },
      }),
    );
    expect(html).toContain(
      "Já existe Theo Alves, com o mesmo nascimento e a mesma pessoa como responsável. Se forem gêmeos, confirme.",
    );
    expect(html).not.toContain("Mesmo nome e mesma data");
    expect(element(html, "a", 'href="/x/a"')).toContain('target="_blank"');
    expect(html).toContain("Já conferi, pode cadastrar");
  });
});

describe("StudentForm: os blocos do cadastro", () => {
  type Props = Parameters<typeof StudentForm>[0];
  type Setup = NonNullable<Props["enrollment"]>;
  const KID = "2017-06-01";
  const setup = (role: AcademyRole, changes: Partial<Setup> = {}): Setup => ({
    access: enrollmentAccess(role),
    lead: null,
    guardians: [{ id: "g1", label: "Ana (fictícia), (20) 98888-7777" }],
    classes: [{ id: "c1", name: "Infantil", minAge: null, maxAge: 11 }],
    plans: [{ id: "p1", name: "Mensal", amountCents: 15000 }],
    defaultDueDay: 10,
    ...changes,
  });
  /** O formulário como a página o abre, com o que já está preenchido. */
  const create = (enrollment: Setup, defaults: Props["defaults"] = {}) =>
    renderToStaticMarkup(
      createElement(StudentForm, {
        mode: "create",
        action: async () => ({ status: "idle" as const }),
        today: "2027-02-16",
        cancelHref: "/app/academia/students",
        enrollment,
        defaults,
      }),
    );
  const sends = (html: string, name: string) => html.includes(`name="${name}"`);
  const enrolled = { birthDate: KID, situation: "enrolled" };

  it("nada vem marcado, e o bloco que não serve não está na tela", () => {
    const html = create(setup("owner"));
    expect(html).toContain("O aluno já se matriculou?");
    expect(html).not.toMatch(/<input(?=[^>]*name="situation")(?=[^>]*checked)/);
    expect(sends(html, "classIds")).toBe(true);
    for (const name of ["guardianFullName", "planId", "classesStartOn", "confirmedSame"])
      expect(sends(html, name), name).toBe(false);
  });

  it.each<[AcademyRole, boolean, boolean, boolean]>([
    ["owner", true, true, true],
    ["admin", true, false, true],
    ["instructor", false, false, false],
  ])("%s, com criança matriculada", (role, guardian, plan, since) => {
    const html = create(setup(role), { ...enrolled, classIds: ["c1"] });
    expect(sends(html, "guardianFullName")).toBe(guardian);
    expect(sends(html, "planId")).toBe(plan);
    expect(sends(html, "classesStartOn")).toBe(since);
    expect(html.includes("Vale a partir de hoje.")).toBe(!since);
    expect(html.includes(CHILD_NEEDS_MANAGER)).toBe(role === "instructor");
  });

  it("parentesco e marca de responsável legal vêm vazios", () => {
    const html = create(setup("owner"), enrolled);
    expect(html).toMatch(/<input(?=[^>]*name="guardianIsLegal")(?![^>]*checked)/);
    expect(element(html, "select", 'name="guardianRelationship"')).toContain(
      "Escolha o parentesco",
    );
  });

  it("já cadastrado: a lista no lugar dos campos; sem ninguém, não há o que escolher", () => {
    const html = create(setup("owner"), { ...enrolled, guardianMode: "existing" });
    expect(element(html, "select", 'name="guardianId"')).toContain("Ana (fictícia)");
    expect(sends(html, "guardianFullName")).toBe(false);
    const none = create(setup("owner", { guardians: [] }), {
      ...enrolled,
      guardianMode: "existing",
    });
    expect(sends(none, "guardianMode")).toBe(false);
    expect(sends(none, "guardianFullName")).toBe(true);
  });

  it("quem veio experimentar: sem Plano, e o responsável pode ficar para depois", () => {
    const html = create(setup("owner"), { birthDate: KID, situation: "trial" });
    expect(sends(html, "planId")).toBe(false);
    expect(html).toContain("Opcional agora. Em branco, cadastre quando ele se matricular.");
  });

  it("o plano começa em “Sem plano agora”, e o resto abre com o plano escolhido", () => {
    const html = create(setup("owner"), enrolled);
    expect(html).toContain("Sem plano agora");
    expect(sends(html, "discountKind")).toBe(false);
    const chosen = create(setup("owner"), {
      ...enrolled,
      planId: "p1",
      discountKind: "scholarship",
    });
    expect(sends(chosen, "startsOn")).toBe(true);
    // "R$" e o número não se separam em duas linhas.
    expect(chosen).toMatch(/<strong class="[^"]*whitespace-nowrap[^"]*">R\$ 0,00</);
    expect(chosen).toContain("Bolsa integral");
    // As observações são só da ficha.
    expect(sends(chosen, "notes")).toBe(false);
  });

  it("sem turma ou sem plano, a tela diz; o que não carregou não vira “ainda não tem”", () => {
    const empty = create(setup("owner", { classes: [], plans: [] }), enrolled);
    expect(empty).toContain("A academia ainda não tem turma. Depois de criar, matricule na ficha.");
    expect(empty).toContain("A academia ainda não tem plano. Depois de cadastrar, ligue na ficha.");
    const down = create(setup("owner", { classes: null, plans: null, guardians: null }), enrolled);
    expect(down).not.toContain("ainda não tem");
    expect(down.match(/Não foi possível carregar/g)).toHaveLength(3);
  });

  it("falta só o responsável do reenvio: os dados do aluno param, e o resto se corrige", () => {
    const parts = (html: string) =>
      [
        ...html.matchAll(/<fieldset role="presentation"( disabled="")?[^>]*>(.*?)<\/fieldset>/gs),
      ].map(([, off, inside]) => [
        off !== undefined,
        [...inside!.matchAll(/ name="(\w+)"/g)].map((m) => m[1]),
      ]);
    const names = [
      ["fullName", "birthDate", "enrolledOn"],
      ["phone", "email", "declaredBelt", "declaredDegree"],
    ];
    expect(parts(create(setup("owner"), enrolled))).toEqual(names.map((n) => [false, n]));
    ui.response = {
      status: "error",
      message: "x",
      data: { key: "g", students: [], guardian: "O e-mail já é de Ana.", studentSaved: true },
    };
    expect(parts(create(setup("owner"), enrolled))).toEqual(names.map((n) => [true, n]));
  });

  it("o que foi enviado volta como foi digitado, e o que não estava na tela não vem", () => {
    const data = new FormData();
    for (const [name, value] of [
      ["fullName", "Theo"],
      ["situation", "enrolled"],
      ["dataNotice", "on"],
      ["classIds", "c1"],
      ["classIds", "c2"],
      ["classesToday", "2027-02-16"],
      ["academy_id", "x"],
    ] as const)
      data.append(name, value);
    expect(sentValues(data)).toEqual({
      fullName: "Theo",
      situation: "enrolled",
      dataNotice: "on",
      classIds: ["c1", "c2"],
    });
  });

  it("sem resposta: os campos param, e o botão e o Cancelar voltam", () => {
    const stopped = (html: string) =>
      /<fieldset disabled="">/.test(html.replace(/ class="[^"]*"/g, ""));
    expect(stopped(create(setup("owner")))).toBe(false);
    ui.response = { status: "error", message: "Sem resposta.", unanswered: true };
    const html = create(setup("owner"));
    expect(stopped(html)).toBe(true);
    expect(html).toMatch(/<a(?=[^>]*href="[^"]+")[^>]*>Cancelar<\/a>/);
    expect(html).toMatch(/<button(?=[^>]*type="submit")(?![^>]*disabled="")[^>]*>Cadastrar aluno/);
    // A edição não muda: repetir o envio grava a mesma coisa.
    const edit = renderToStaticMarkup(
      createElement(StudentForm, {
        mode: "edit",
        action: async () => ({ status: "idle" as const }),
        today: "2027-02-16",
        cancelHref: "/x",
      }),
    );
    expect(stopped(edit)).toBe(false);
    expect(edit).not.toMatch(/situation|classIds|planId/);
  });
});

describe("a resposta do cadastro, contando com o envio anterior", () => {
  const LOST = { status: "error", message: "x", unanswered: true } as const;
  it("sem resposta: a frase do cadastro, e o aluno pode ter entrado", () => {
    expect(afterAttempt({ status: "idle" }, LOST)).toEqual({
      ...LOST,
      message: ENROLLMENT_UNANSWERED,
    });
  });
  it("depois dela, uma falha que não conta o que houve continua segurando os campos", () => {
    const generic = { status: "error", message: "Tente de novo." } as const;
    expect(afterAttempt(LOST, generic)).toEqual({
      ...{ status: "error", unanswered: true },
      message:
        "Tente de novo. Para não cadastrar duas vezes, os campos ficam parados. Toque em Cadastrar aluno de novo.",
    });
    // A frase não se repete a cada toque.
    const again = afterAttempt(afterAttempt(LOST, generic), generic);
    expect(again.message!.match(/ficam parados/g)).toHaveLength(1);
    expect(afterAttempt({ status: "idle" }, generic)).toEqual(generic);
  });
  it("um campo a corrigir ou uma ficha a conferir diz que nada foi gravado: solta", () => {
    const field = { status: "error", fieldErrors: { phone: ["x"] } } as const;
    expect(afterAttempt<string>(LOST, { ...field, fieldErrors: { phone: ["x"] } })).toEqual(field);
    expect(
      afterAttempt<string>(LOST, { status: "error", data: "fichas" }).unanswered,
    ).toBeUndefined();
  });
});

describe("GuardianForm", () => {
  const OPENED = {
    fullName: "Marta (fictícia)",
    phone: "21999990000",
    email: "marta.antigo@beltflow.test",
  };
  /** O que o formulário mandaria agora, com a página mostrando esta ficha. */
  const sent = (guardian: typeof OPENED) => {
    ui.hook = 0;
    const html = renderToStaticMarkup(
      createElement(GuardianForm, {
        action: async () => ({ status: "idle" as const }),
        version: guardianVersion(guardian),
        defaults: { ...guardian, phone: formatPhoneBR(guardian.phone) },
        cancelHref: "/app/academia/students/x",
      }),
    );
    const value = (name: string) =>
      html
        .match(new RegExp(`<input(?=[^>]*name="${name}")[^>]* value="([^"]*)"`))?.[1]
        ?.replaceAll("&quot;", '"');
    return {
      fullName: value("fullName"),
      phone: value("phone"),
      email: value("email"),
      seenVersion: value("seenVersion"),
    };
  };
  const AS_OPENED = {
    ...OPENED,
    phone: "(21) 99999-0000",
    seenVersion: guardianVersion(OPENED),
  };

  it("leva junto a ficha que a tela mostra", () => {
    expect(sent(OPENED)).toEqual(AS_OPENED);
  });

  it("o que a troca do e-mail desfaz fica embaixo do campo", () => {
    const html = renderToStaticMarkup(
      createElement(GuardianForm, {
        action: async () => ({ status: "idle" as const }),
        version: guardianVersion(OPENED),
        defaults: OPENED,
        cancelHref: "/x",
        emailHint: "Trocar o e-mail tira esta pessoa do portal.",
      }),
    );
    expect(element(html, "p", 'id="field-email-hint"')).toContain("tira esta pessoa do portal");
  });

  it("a página se refaz com a ficha que outra pessoa mudou: campos e versão ficam os da abertura", () => {
    ui.kept = [];
    sent(OPENED);
    const theirs = { ...OPENED, email: "marta.novo@beltflow.test" };
    expect(sent(theirs)).toEqual(AS_OPENED);
    // Nem depois da recusa a versão nova entra: os campos mostram o que foi digitado.
    ui.response = {
      status: "error",
      message: "Este cadastro mudou depois que você abriu a tela.",
      values: { fullName: OPENED.fullName, phone: "(21) 98888-0000", email: OPENED.email },
    } satisfies ActionState;
    expect(sent(theirs)).toEqual({ ...AS_OPENED, phone: "(21) 98888-0000" });
  });
});

describe("PhoneField", () => {
  it("corrigir um número do meio não leva o cursor para o fim", () => {
    const seen: string[] = [];
    const field = PhoneField({
      name: "phone",
      label: "Telefone",
      onChange: (event) => seen.push(event.currentTarget.value),
    }) as ReactElement<{ onChange: (event: unknown) => void }>;
    // O campo do navegador: trocar o valor por código leva o cursor para o fim.
    const input = {
      text: "(21) 98765-4321",
      selectionStart: "(21) 98765-43".length,
      get value() {
        return this.text;
      },
      set value(next: string) {
        this.text = next;
        this.selectionStart = next.length;
      },
      setSelectionRange(start: number) {
        this.selectionStart = start;
      },
    };
    const press = (key: string) => {
      const { text, selectionStart: caret } = input;
      const from = key === "Backspace" ? caret - 1 : caret;
      const typed = key === "Backspace" ? "" : key;
      input.text = text.slice(0, from) + typed + text.slice(caret);
      input.selectionStart = from + typed.length;
      field.props.onChange({ currentTarget: input });
    };
    press("Backspace");
    press("9");
    expect(input.value).toBe("(21) 98765-4921");
    expect(input.selectionStart).toBe("(21) 98765-49".length);
    // O formulário lê o valor já com a máscara.
    expect(seen).toEqual(["(21) 9876-5421", "(21) 98765-4921"]);
  });
});

describe("GuardiansSection: mudar parentesco", () => {
  type Props = Parameters<typeof GuardiansSection>[0];
  const guardian = (id: string, fullName: string, isLegal: boolean) => ({
    id,
    fullName,
    email: null,
    phone: null,
    relationship: "mother" as const,
    isLegal,
  });
  const section = (props: Partial<Props> = {}, kind: "suspended" | null = null) =>
    renderToStaticMarkup(
      createElement(
        AcademyReadOnlyProvider,
        { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
        createElement(GuardiansSection, {
          slug: "academia",
          studentId: "22222222-0000-4000-8000-000000000002",
          guardians: [guardian("a", "Paula (fictícia)", true)],
          options: [],
          canEdit: true,
          canLink: true,
          requiresLegalGuardian: false,
          returnTo: "/app/academia/students/x",
          ...props,
        }),
      ),
    );
  /** Só o formulário do passo (o de cadastrar outro responsável também tem parentesco). */
  const step = (html: string) =>
    html.match(/<form(?:(?!<\/form>).)*name="guardianId"(?:(?!<\/form>).)*<\/form>/s)?.[0] ?? "";

  it("o botão diz de quem é; quem não vincula não tem o botão", () => {
    expect(section()).toContain('aria-label="Mudar parentesco de Paula (fictícia)"');
    expect(section({ canLink: false })).not.toContain("Mudar parentesco");
  });

  it("aberto, mostra o que está gravado e avisa da conferência do portal", () => {
    ui.stepOpen = true;
    const form = step(section());
    expect(form).toContain('value="a"');
    expect(form).toMatch(/<option(?=[^>]*selected)[^>]*value="mother"/);
    expect(form).toMatch(/<input(?=[^>]*type="checkbox")(?=[^>]*name="isLegal")(?=[^>]*checked)/);
    expect(form).toContain("conferido de novo");
    expect(form).toContain("Salvar parentesco");
    const notLegal = section({ guardians: [guardian("a", "Paula (fictícia)", false)] });
    expect(step(notLegal)).toMatch(
      /<input(?=[^>]*type="checkbox")(?=[^>]*name="isLegal")(?![^>]*checked)/,
    );
  });

  it("único responsável legal de menor ativo: corrige o parentesco sem tirar a marca", () => {
    ui.stepOpen = true;
    const html = section({ requiresLegalGuardian: true });
    expect(html).toMatch(/Único responsável legal/);
    const form = step(html);
    expect(form).not.toContain('type="checkbox"');
    expect(form).toMatch(/<input(?=[^>]*type="hidden")(?=[^>]*name="isLegal")(?=[^>]*value="on")/);
    // Com dois, a caixa volta.
    const two = [guardian("a", "Paula (fictícia)", true), guardian("b", "Rui (fictício)", true)];
    expect(step(section({ requiresLegalGuardian: true, guardians: two }))).toContain(
      'type="checkbox"',
    );
  });

  it("na academia suspensa, o aviso fica no lugar de salvar (o banco recusa)", () => {
    ui.stepOpen = true;
    const form = step(section({}, "suspended"));
    expect(form).not.toContain("Salvar parentesco");
    expect(form).toContain("data-read-only-notice");
    expect(form).toContain("Cancelar");
  });
});
