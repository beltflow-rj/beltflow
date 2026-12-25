import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PortalCard } from "@/lib/students/portal-people";

// Sprint 16 — os cartões de Convidar para o portal (src/components/portal-access/portal-people.tsx) com o React de
// verdade: o que cada um oferece, e o link, que só aparece uma vez, no meio das atualizações da lista. As ações são um
// servidor de mentira que responde o que o teste mandar.

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useLinkStatus: () => ({ pending: false }),
}));

const { PortalInvites, PortalWaiting } = await import("@/components/portal-access/portal-people");
const { PortalLinksProvider } = await import("@/components/portal-access/portal-links");

type El = {
  localName: string;
  textContent: string;
  name: string;
  parentNode: El;
  childNodes: El[];
  all: () => El[];
  contains: (el: El) => boolean;
  getAttribute: (name: string) => string | null;
};
type Answer = { status: "success" | "error"; message?: string; data?: object };
const server = {
  sent: [] as Record<string, string>[],
  answer: {} as Answer | Promise<Answer> | "lost",
};
const act_ = async (_prev: unknown, formData: FormData) => {
  server.sent.push(Object.fromEntries(formData) as Record<string, string>);
  if (server.answer === "lost") throw new TypeError("Failed to fetch");
  return server.answer as never;
};

const child = (name: string, relationship = "mother", verified = false) =>
  ({ id: `id-${name}`, name, relationship, verified }) as PortalCard["children"][number];
const card = (
  name: string,
  { children = [child("Theo", "mother", true)], ...over }: Partial<PortalCard> = {},
): PortalCard => ({
  key: `guardian:${name}`,
  person: `guardian:${name}`,
  kind: "guardian",
  id: name,
  name,
  situation: "ready",
  label: "Sem convite",
  relation: ["Mãe de Theo"],
  email: `${name}@exemplo.test`,
  children,
  verified: children.filter((c) => c.verified).map((c) => ({ id: c.id, name: c.name })),
  invitationId: null,
  formerId: null,
  notes: [],
  ...over,
});
const LINK = {
  invitationId: "convite-1",
  message: "Oi! O link: https://beltflow.test/invite/portal/abc",
  validUntil: "01/03, 19:41",
  whatsappHref: "https://wa.me/5521999990000?text=Oi",
  note: null,
};
const created = (over: object = {}): Answer => ({
  status: "success",
  message: "Convite criado. Agora mande.",
  data: { ...LINK, ...over },
});

let box: El;
let root: Root;
const shared = {
  slug: "academia",
  back: "/app/academia/students/portal?class=none",
  actions: { verify: act_, undo: act_, create: act_, replace: act_ },
};
/** Como a página monta: os links criados acima da turma, que recomeça do zero (`key`) quando muda. `open`: os convites
 * que a lista traz abertos, também os de quem não está nesta turma. */
const show = (
  cards: PortalCard[] | null,
  tab = "turma",
  open = cards && cards.flatMap((c) => c.invitationId ?? []),
) =>
  act(async () =>
    root.render(
      createElement(
        PortalLinksProvider,
        { tab, open } as Parameters<typeof PortalLinksProvider>[0],
        createElement(PortalInvites, {
          key: tab,
          cards,
          nobodyText: "Ninguém por fazer.",
          ...shared,
        }),
      ),
    ),
  );
const showWaiting = (cards: PortalCard[]) =>
  act(async () => {
    const { slug, actions } = shared;
    const withBack = cards.map((c) => ({
      ...c,
      back: `/app/academia/students/portal?class=${c.id}`,
    }));
    root.render(createElement(PortalWaiting, { cards: withBack, slug, actions }));
  });

const person = (name: string) => {
  const el = box.all().find((e) => e.localName === "li" && e.getAttribute("aria-label") === name);
  if (!el) throw new Error(`sem o cartão de ${name}`);
  return el;
};
const has = (name: string) => box.all().some((e) => e.getAttribute("aria-label") === name);
const touchable = (name: string) =>
  person(name)
    .all()
    .filter((e) => e.localName === "button" || e.localName === "a");
/** As saídas discretas, em texto, ao lado do passo principal: corrigir o e-mail e desfazer a conferência. */
const EXIT = /^(O e-mail está errado\?|Conferiu por engano\?)/;
const exits = (name: string) => touchable(name).filter((e) => EXIT.test(e.textContent));
/** O que se toca no cartão, fora as saídas. */
const controls = (name: string) =>
  touchable(name)
    .map((e) => e.textContent)
    .filter((text) => !EXIT.test(text));
async function tap(name: string, label: string) {
  const el = person(name)
    .all()
    .find((e) => e.localName === "button" && e.textContent.startsWith(label));
  if (!el) throw new Error(`sem o botão ${label}`);
  await act(async () => props(el).onClick({}));
}
/** Envia o formulário do cartão com o que ele leva escondido, como o navegador faria. `op`: qual, se houver dois. */
async function send(name: string, answer: Answer | Promise<Answer> | "lost", op?: string) {
  server.answer = answer;
  const li = person(name);
  const form = li
    .all()
    .filter((e) => e.localName === "form")
    .find((f) => !op || f.all().some((e) => e.localName === "input" && props(e).value === op));
  if (!form) throw new Error("sem formulário");
  const data = new FormData();
  for (const input of form.all().filter((e) => e.localName === "input"))
    data.set(props(input).name, props(input).value);
  // O navegador tira o foco do botão que some; o mini-dom, não.
  doc.activeElement = doc.body;
  await act(async () => {
    props(li).onSubmitCapture?.({});
    startTransition(() => props(form).action(data));
  });
}
/** Abre o WhatsApp ou copia: o clique sobe do botão até o bloco do link. */
const useLink = (scope: El) =>
  act(async () => {
    const block = scope.all().find((e) => props(e).onCopy)!;
    props(block).onClick({ target: { closest: () => block } });
  });
const times = (text: string) => box.textContent.split(text).length - 1;
const headings = () =>
  box
    .all()
    .filter((e) => /^h[23]$/.test(e.localName))
    .map((e) => e.textContent.trim());
const heading = (text: string) => headings().find((title) => title.startsWith(text));
/** O grupo em que o cartão está. */
const groupOf = (name: string) =>
  box
    .all()
    .find((e) => e.localName === "section" && e.contains(person(name)))!
    .all()
    .find((e) => /^h[23]$/.test(e.localName))!
    .textContent.trim();

beforeEach(async () => {
  server.sent = [];
  doc.activeElement = doc.body;
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el as unknown as El;
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("o link criado", () => {
  const list = [card("Ana"), card("Bia"), card("Caio")];
  const opened = (id = "convite-1") => [
    list[0]!,
    card("Bia", { situation: "open", label: "Criado em 22/02", invitationId: id }),
    list[2]!,
  ];

  it("fica no mesmo cartão, no mesmo lugar, depois que a lista volta com o convite aberto", async () => {
    await show(list);
    const before = person("Bia");
    const place = before.parentNode.childNodes.indexOf(before);
    await send("Bia", created());
    expect(server.sent).toEqual([
      { op: "create", kind: "guardian", personId: "Bia", email: "Bia@exemplo.test" },
    ]);
    await show(opened());

    expect(person("Bia") === before).toBe(true);
    expect(before.parentNode.childNodes.indexOf(before)).toBe(place);
    expect(before.textContent).toContain(LINK.message);
    expect(before.textContent).toContain(
      "O link aparece só agora e funciona uma vez, até 01/03, 19:41.",
    );
    expect(controls("Bia")).toEqual([
      "Abrir WhatsApp para Bia (abre em outra aba)",
      "Copiar mensagem para Bia",
    ]);
    const whatsapp = touchable("Bia").find((e) => e.textContent.startsWith("Abrir WhatsApp"))!;
    expect(whatsapp.getAttribute("href")).toBe(LINK.whatsappHref);
    expect(whatsapp.getAttribute("target")).toBe("_blank");
    // A contagem segue a situação de agora: três cartões à vista, dois por convidar.
    expect(heading("Falta convidar")).toBe("Falta convidar 2");
    expect(before.parentNode.childNodes).toHaveLength(3);
    // O botão sumiu: o foco segue para o link.
    expect(before.contains(doc.activeElement)).toBe(true);
    expect(doc.activeElement.textContent).toContain("Convite criado. Agora mande.");
  });

  it("continua na tela quando a lista não volta, e quando outro cartão recebe um erro", async () => {
    await show(list);
    await send("Bia", created());
    await show(null);
    expect(person("Bia").textContent).toContain(LINK.message);
    await show(opened());
    await send("Ana", { status: "error", message: "Não foi possível." });
    await send("Caio", "lost");
    await show(opened());
    expect(person("Bia").textContent).toContain(LINK.message);
    expect(person("Ana").textContent).toContain("Não foi possível.");
    expect(person("Caio").textContent).toContain("Não recebemos a resposta do servidor.");
  });

  it("sem telefone ou com 'não quer mensagens': só copiar, com o motivo", async () => {
    await show(list);
    await send("Bia", created({ whatsappHref: null, note: "Pediu para não receber mensagens." }));
    expect(controls("Bia")).toEqual(["Copiar mensagem para Bia"]);
    expect(person("Bia").textContent).toContain("Pediu para não receber mensagens.");
  });

  /** Criado aqui, e a lista já o mostrou aberto. */
  async function createdHere() {
    await show(list);
    await send("Bia", created());
    await show(opened());
    expect(person("Bia").textContent).toContain(LINK.message);
  }

  it.each([
    ["outra pessoa criou outro", opened("convite-2")[1]!, "Criar outro link"],
    ["revogaram o convite na ficha", card("Bia"), "Criar convite para Bia"],
    [
      "trocaram o e-mail de um aluno adulto",
      card("Bia", { kind: "student", children: [], email: "nova@exemplo.test" }),
      "Criar convite para Bia",
    ],
    [
      "trocaram o e-mail de um responsável",
      card("Bia", { situation: "unverified", children: [child("Theo")] }),
      "Confirmar vínculo",
    ],
  ])("sai quando deixa de valer, a tela diz, e dá para seguir: %s", async (_why, now, button) => {
    await createdHere();
    await show([list[0]!, now, list[2]!]);
    expect(person("Bia").textContent).not.toContain(LINK.message);
    expect(person("Bia").textContent).toContain("O link criado aqui já não funciona");
    expect(controls("Bia")).toEqual([button]);
    // Uma lista que não volta não o traz de novo.
    await show(null);
    expect(person("Bia").textContent).not.toContain(LINK.message);
  });

  it("aceito, sai sem aviso: a pessoa entrou", async () => {
    await createdHere();
    await show([list[0]!, card("Bia", { situation: "in", label: "Já entrou" }), list[2]!]);
    expect(person("Bia").textContent).toContain("Já entrou");
    expect(person("Bia").textContent).not.toMatch(/invite\/portal|já não funciona/);
  });

  it("um irmão cadastrado depois: o link continua, com a conferência que falta", async () => {
    await createdHere();
    const sibling = card("Bia", {
      situation: "unverified",
      label: "Falta conferir",
      children: [child("Nina Sá"), child("Theo Sá", "mother", true)],
    });
    await show([list[0]!, sibling, list[2]!], "turma", ["convite-1"]);
    expect(person("Bia").textContent).toContain(LINK.message);
    expect(controls("Bia").slice(1)).toEqual(["Copiar mensagem para Bia", "Confirmar vínculo"]);
    // A resposta da conferência não apaga o link.
    await tap("Bia", "Confirmar vínculo");
    await send("Bia", { status: "success", message: "O convite continua valendo." });
    await show(opened());
    expect(person("Bia").textContent).toContain("O convite continua valendo.");
    expect(person("Bia").textContent).toContain(LINK.message);
  });

  it("um adulto cadastrado depois com o mesmo e-mail: o link continua, com o conserto", async () => {
    await createdHere();
    const same = card("Bia", { kind: "student", children: [], situation: "same_email" });
    await show([list[0]!, same, list[2]!], "turma", ["convite-1"]);
    expect(person("Bia").textContent).toContain(LINK.message);
    expect(controls("Bia").at(-1)).toBe("Corrigir o e-mail de Bia");
  });

  it("a pessoa saiu da turma no meio: o link fica na tela, com o nome dela e o foco", async () => {
    await show(list);
    await send("Bia", created());
    // O cartão sai com o foco dentro.
    doc.activeElement = doc.body;
    await show([list[0]!, list[2]!], "turma", ["convite-1"]);
    expect(has("Bia")).toBe(false);
    expect(times(LINK.message)).toBe(1);
    expect(box.textContent).toContain("Convite de Bia criado. Agora mande.");
    expect(doc.activeElement.textContent).toContain("Convite de Bia criado.");
    // A turma esvaziou: a frase da turma e o link.
    await show([], "turma", ["convite-1"]);
    expect(times(LINK.message)).toBe(1);
    expect(box.textContent).toContain("Ninguém por fazer.");
    // Revogado, sai.
    await show([], "turma", []);
    expect(box.textContent).toBe("Ninguém por fazer.");
  });

  it("trocou de turma antes da resposta: o link aparece na outra, e no cartão ao voltar", async () => {
    await show(list, "a");
    let answer!: (value: Answer) => void;
    await send("Bia", new Promise((resolve) => (answer = resolve)));
    await show([card("Dora")], "b");
    expect(times("Convite de Bia")).toBe(0);
    doc.activeElement = person("Dora");
    await act(async () => answer(created()));
    expect(box.textContent).toContain("Convite de Bia criado. Agora mande.");
    // Quem já está em outro ponto da tela não é interrompido.
    expect(doc.activeElement === person("Dora")).toBe(true);
    // A atualização que o Next pede depois já traz o convite aberto; se ela falhar, o link também fica.
    await show([card("Dora")], "b", ["convite-1"]);
    await show(null, "b");
    expect(times(LINK.message)).toBe(1);
    await show(opened(), "a");
    expect(times(LINK.message)).toBe(1);
    expect(person("Bia").textContent).toContain(LINK.message);
  });

  it("na troca de turma, o link que ninguém usou vai junto, e o que já foi mandado fica para trás", async () => {
    await show(list, "a");
    await send("Bia", created());
    await send("Caio", created({ invitationId: "convite-9", message: "Oi, Caio!" }));
    const open = ["convite-1", "convite-9"];
    const both = [
      list[0]!,
      opened()[1]!,
      card("Caio", { situation: "open", invitationId: "convite-9" }),
    ];
    await show(both, "a", open);
    await useLink(person("Bia"));
    // Usado, ele continua onde está: o WhatsApp pode não ter aberto.
    expect(person("Bia").textContent).toContain(LINK.message);
    await show([card("Dora")], "b", open);
    expect(times(LINK.message)).toBe(0);
    expect(box.textContent).toContain("Convite de Caio criado. Agora mande.");
    await show(null, "c", null);
    expect(times("Oi, Caio!")).toBe(1);
  });

  it("criar outro link: pergunta antes, manda o convite que estava na tela e troca o link", async () => {
    await show(opened());
    // O convite aberto tem o grupo dele.
    expect(heading("Convite aberto")).toBe("Convite aberto 1");
    await tap("Bia", "Criar outro link");
    expect(person("Bia").textContent).toContain("O de antes deixa de funcionar.");
    await send("Bia", created({ invitationId: "convite-2" }));
    expect(server.sent.at(-1)).toEqual({
      op: "replace",
      kind: "guardian",
      personId: "Bia",
      invitationId: "convite-1",
    });
    // Na tela, antes mesmo de a lista voltar; e, se ela não voltar, ele fica.
    expect(person("Bia").textContent).toContain(LINK.message);
    await show(null);
    expect(person("Bia").textContent).toContain(LINK.message);
    await show(opened("convite-2"));
    expect(person("Bia").textContent).toContain(LINK.message);
    expect(controls("Bia")).toEqual([
      "Abrir WhatsApp para Bia (abre em outra aba)",
      "Copiar mensagem para Bia",
    ]);
  });

  it("recusado, a pergunta fecha e o motivo fica no cartão", async () => {
    await show(opened());
    await tap("Bia", "Criar outro link");
    await send("Bia", { status: "error", message: "No limite. O link de antes continua valendo." });
    await show(opened());
    expect(person("Bia").textContent).toContain("O link de antes continua valendo.");
    expect(controls("Bia")).toEqual(["Criar outro link"]);
  });
});

const unverified = (name: string, children: PortalCard["children"]) =>
  card(name, { situation: "unverified", label: "Falta conferir", children });

describe("quem falta conferir e quem falta convidar", () => {
  it("cada um no seu grupo, na ordem dos passos; quem não anda sem um acerto fica à parte", async () => {
    await show([
      card("Sem", { situation: "no_email", email: null }),
      card("Aberto", { situation: "open", invitationId: "convite-1" }),
      card("Vencido", { situation: "expired" }),
      card("Pronta"),
      card("Dono", { situation: "self" }),
      unverified("Nova", [child("Theo")]),
      card("Dentro", { situation: "in", email: null }),
    ]);
    expect(headings()).toEqual([
      "Falta conferir 1",
      "Falta convidar 2",
      "Precisa de acerto 2",
      "Convite aberto 1",
      "Já entraram 1",
    ]);
    expect(["Nova", "Vencido", "Pronta", "Sem", "Dono"].map(groupOf)).toEqual([
      "Falta conferir 1",
      "Falta convidar 2",
      "Falta convidar 2",
      "Precisa de acerto 2",
      "Precisa de acerto 2",
    ]);
  });

  it("a contagem é de pessoas, como no resumo: os dois cartões de quem treina e é responsável valem um", async () => {
    await show([
      card("Ana", { kind: "student", children: [], person: "guardian:Ana" }),
      card("Ana mãe", { person: "guardian:Ana" }),
      card("Bia"),
    ]);
    expect(headings()).toEqual(["Falta convidar 2"]);
  });

  it("conferido, o cartão fica onde estava e só a contagem anda; na volta, está em Falta convidar", async () => {
    const before = [unverified("Ana", [child("Theo")]), unverified("Bia", [child("Zoe")])];
    const after = [card("Ana", { label: "Conferido, sem convite" }), before[1]!];
    await show(before);
    const place = person("Ana");
    await tap("Ana", "Confirmar vínculo");
    await send("Ana", { status: "success", message: "Vínculo confirmado." });
    await show(after);
    expect(person("Ana") === place).toBe(true);
    expect(groupOf("Ana")).toBe("Falta conferir 1");
    expect(place.parentNode.childNodes.indexOf(place)).toBe(0);
    expect(place.textContent).toContain("Conferido, sem convite");
    expect(controls("Ana")).toEqual(["Criar convite para Ana"]);
    // Trocar de turma e voltar começa do zero, como recarregar.
    await show([], "outra");
    await show(after);
    expect(groupOf("Ana")).toBe("Falta convidar 1");
    expect(groupOf("Bia")).toBe("Falta conferir 1");
  });

  describe("outra pessoa confere e convida ao mesmo tempo", () => {
    const kid = [child("Theo")];
    const names = () =>
      box
        .all()
        .filter((e) => e.localName === "li" && e.getAttribute("aria-label"))
        .map((e) => e.getAttribute("aria-label"));

    it("ninguém sai do lugar: a grade não anda debaixo do dedo, e as contagens seguem", async () => {
      await show(["Ana", "Bia", "Caio", "Dora"].map((name) => unverified(name, kid)));
      const after = [
        card("Ana"),
        card("Bia", { situation: "open", invitationId: "convite-9" }),
        card("Caio", { situation: "no_email", email: null }),
        unverified("Dora", kid),
      ];
      await show(after);
      expect(headings()).toEqual(["Falta conferir 1"]);
      expect(names()).toEqual(["Ana", "Bia", "Caio", "Dora"]);
      expect(controls("Ana")).toEqual(["Criar convite para Ana"]);
      // Recarregar põe cada um no lugar dele.
      await show([], "outra");
      await show(after);
      expect(["Ana", "Bia", "Caio", "Dora"].map(groupOf)).toEqual([
        "Falta convidar 1",
        "Convite aberto 1",
        "Precisa de acerto 1",
        "Falta conferir 1",
      ]);
    });

    it("quem apareceu com a tela aberta também não anda depois", async () => {
      await show([unverified("Ana", kid)]);
      await show([unverified("Ana", kid), unverified("Bia", kid)]);
      await show([unverified("Ana", kid), card("Bia")]);
      expect(groupOf("Bia")).toBe("Falta conferir 1");
    });

    it("quem entrou vai para Já entraram; quem perdeu o acesso volta a ter o que fazer", async () => {
      const inside = (name: string) => card(name, { situation: "in", label: "Já entrou" });
      await show([card("Ana"), inside("Bia"), card("Caio")]);
      // O cartão em que se mexeu fica: ele tem o link e a resposta.
      await send("Caio", created());
      await show([inside("Ana"), unverified("Bia", kid), inside("Caio")]);
      expect(headings()).toEqual(["Falta conferir 1", "Falta convidar 0", "Já entraram 2"]);
      expect(names()).toEqual(["Bia", "Caio"]);
      expect(groupOf("Caio")).toBe("Falta convidar 0");
      const details = box.all().find((e) => e.localName === "details")!;
      expect(details.textContent).toContain("Ana");
      // De volta à lista, a Bia também não anda quando a outra pessoa a confere.
      await show([inside("Ana"), card("Bia"), inside("Caio")]);
      expect(groupOf("Bia")).toBe("Falta conferir 0");
    });
  });
});

describe("Conferiu por engano? Desfazer", () => {
  const undo = "Conferiu por engano? Desfazer";
  const offers = (name: string) => exits(name).some((e) => e.textContent === undo);

  it("de quem foi conferido e ainda não entrou, com convite ou sem", async () => {
    const adult: Partial<PortalCard> = { kind: "student", children: [] };
    await show([
      card("Pronta"),
      card("Vencida", { situation: "expired" }),
      card("Aberta", { situation: "open", invitationId: "convite-1" }),
      unverified("Metade", [child("Nina Sá", "mother", true), child("Theo Sá")]),
      unverified("Nova", [child("Theo")]),
      card("Adulto", adult),
      card("SemEmail", { situation: "no_email", email: null }),
    ]);
    const names = ["Pronta", "Vencida", "Aberta", "Metade", "Nova", "Adulto", "SemEmail"];
    expect(names.filter(offers)).toEqual(["Pronta", "Vencida", "Aberta", "Metade"]);
    // Quem já entrou sai pela ficha, em "Revogar acesso".
    await showWaiting([
      card("Dentro", {
        situation: "waiting",
        children: [child("Nina Sá", "mother", true), child("Theo Sá")],
      }),
    ]);
    expect(offers("Dentro")).toBe(false);
  });

  it("o segundo passo diz o que acontece, e a volta fica no mesmo cartão, com a resposta e o foco", async () => {
    const both = [child("Nina Sá", "mother", true), child("Theo Sá", "mother", true)];
    await show([card("Bia", { situation: "open", invitationId: "convite-1", children: both })]);
    expect(box.textContent).toContain("Ninguém por fazer.");
    await tap("Bia", undo);
    expect(person("Bia").textContent).toContain(
      "Desfazer a conferência? O vínculo com Nina Sá e Theo Sá volta para “Falta conferir”, e o convite aberto deixa de valer.",
    );
    await send("Bia", { status: "success", message: "Conferência desfeita." }, "undo");
    expect(server.sent).toEqual([
      {
        op: "undo",
        personId: "Bia",
        childIds: "id-Nina Sá,id-Theo Sá",
        invitationId: "convite-1",
      },
    ]);
    await show([unverified("Bia", [child("Nina Sá"), child("Theo Sá")])]);
    expect(groupOf("Bia")).toBe("Convite aberto 0");
    // Ela falta de novo: a tela não diz mais que todos já têm convite.
    expect(box.textContent).not.toContain("Ninguém por fazer.");
    expect(controls("Bia")).toEqual(["Confirmar vínculo"]);
    expect(offers("Bia")).toBe(false);
    expect(doc.activeElement.textContent).toContain("Conferência desfeita.");
  });

  it("sem convite aberto, a pergunta não fala dele", async () => {
    await show([card("Bia")]);
    await tap("Bia", undo);
    expect(person("Bia").textContent).toContain("O vínculo com Theo volta para “Falta conferir”.");
    expect(person("Bia").textContent).not.toContain("deixa de valer");
    await send("Bia", { status: "error", message: "Mudou." }, "undo");
    expect(server.sent).toEqual([
      { op: "undo", personId: "Bia", childIds: "id-Theo", invitationId: "" },
    ]);
  });

  it("cita os vínculos conferidos, também o de quem não está no cartão, e só eles", async () => {
    const children = [child("Nina Sá", "mother", true), child("Theo Sá")];
    // O Beto saiu da academia: o cartão não o mostra, e o vínculo conferido com ele também volta atrás.
    const verified = ["Beto Sá", "Nina Sá"].map((name) => ({ id: `id-${name}`, name }));
    await show([{ ...unverified("Bia", children), verified }]);
    await tap("Bia", undo);
    expect(person("Bia").textContent).toContain(
      "Desfazer a conferência? O vínculo com Beto Sá e Nina Sá volta para “Falta conferir”.",
    );
    await send("Bia", { status: "success", message: "Conferência desfeita." }, "undo");
    expect(server.sent[0]).toMatchObject({ childIds: "id-Beto Sá,id-Nina Sá" });
  });

  it("o link criado aqui cai junto, e o cartão diz isso", async () => {
    await show([card("Bia")]);
    await send("Bia", created());
    await show([card("Bia", { situation: "open", invitationId: "convite-1" })]);
    await tap("Bia", undo);
    await send("Bia", { status: "success", message: "Conferência desfeita." }, "undo");
    await show([unverified("Bia", [child("Theo")])]);
    expect(person("Bia").textContent).not.toContain(LINK.message);
    expect(person("Bia").textContent).toContain("O link criado aqui já não funciona");
  });
});

describe("O e-mail está errado? Corrigir", () => {
  const fix = (name: string) =>
    exits(name)
      .find((e) => e.textContent === `O e-mail está errado? Corrigir o e-mail de ${name}`)
      ?.getAttribute("href");

  it("em todo cartão de quem ainda não entrou, com o e-mail à vista; com convite aberto, antes de trocar o link", async () => {
    const adult: Partial<PortalCard> = { kind: "student", children: [] };
    await show([
      unverified("Nova", [child("Theo")]),
      card("Pronta"),
      card("Vencida", { situation: "expired" }),
      card("Aberta", { situation: "open", invitationId: "convite-1" }),
      card("Hugo", { ...adult, situation: "open", invitationId: "convite-2" }),
    ]);
    const guardianForm = (name: string) =>
      `/app/academia/guardians/${name}/edit?from=${encodeURIComponent(shared.back)}`;
    expect(["Nova", "Pronta", "Vencida", "Aberta"].map(fix)).toEqual(
      ["Nova", "Pronta", "Vencida", "Aberta"].map(guardianForm),
    );
    expect(fix("Hugo")).toBe("/app/academia/students/Hugo/edit");
    expect(person("Hugo").textContent).toContain("Hugo@exemplo.test");
    expect(touchable("Hugo").map((e) => e.textContent)).toEqual([
      "O e-mail está errado? Corrigir o e-mail de Hugo",
      "Criar outro link",
    ]);
  });

  it("quando corrigir o e-mail já é o botão do cartão, não aparece duas vezes", async () => {
    await show([
      card("Sem", { situation: "no_email", email: null }),
      card("Mesmo", { kind: "student", children: [], situation: "same_email" }),
      card("Dono", { situation: "self" }),
      card("Volta", { kind: "student", children: [], situation: "same_email", formerId: "velha" }),
    ]);
    expect(["Sem", "Mesmo", "Dono"].map(fix)).toEqual([undefined, undefined, undefined]);
    // Aqui o botão é a ficha antiga: o e-mail também pode ser o errado.
    expect(controls("Volta")).toEqual(["Abrir a ficha antiga de Volta"]);
    expect(fix("Volta")).toBe("/app/academia/students/Volta/edit");
  });
});

describe("sem resposta do servidor", () => {
  const LATE = "O servidor ainda não respondeu.";
  const KEEP = "Antes, mande ou copie os convites que estão na tela: eles não aparecem de novo.";
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => vi.useRealTimers());
  const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  /** A conferência que não volta; `check` olha o aviso. Solta no fim: presa, ela seguraria as transições dos outros testes. */
  async function stuck(name: string, check: () => Promise<void> | void) {
    let answer!: (value: Answer) => void;
    await tap(name, "Confirmar vínculo");
    await send(name, new Promise((resolve) => (answer = resolve)), "verify");
    await wait(20_000);
    expect(person(name).textContent).toContain(LATE);
    await check();
    await act(async () => answer({ status: "success", message: "Pronto." }));
  }

  it.each([
    ["conferir", unverified("Bia", [child("Theo")]), "Confirmar vínculo", "verify"],
    ["criar", card("Bia"), null, "create"],
  ] as const)("%s: aos 20 segundos, o cartão manda recarregar", async (_name, bia, open, op) => {
    const reload = vi.fn();
    Object.assign(window.location, { reload });
    await show([bia, card("Caio")]);
    if (open) await tap("Bia", open);
    let answer!: (value: Answer) => void;
    await send("Bia", new Promise((resolve) => (answer = resolve)), op);
    await wait(19_000);
    expect(person("Bia").textContent).not.toContain(LATE);
    await wait(1_000);
    expect(person("Bia").textContent).toContain(
      "O servidor ainda não respondeu. Confira a conexão e recarregue a página para ver se foi salvo.",
    );
    expect(person("Bia").textContent).not.toContain(KEEP);
    expect(person("Caio").textContent).not.toContain(LATE);
    await tap("Bia", "Recarregar a página");
    expect(reload).toHaveBeenCalledOnce();
    // A resposta chegou afinal: o aviso sai, e fica o resultado.
    await act(async () => answer({ status: "success", message: "Pronto." }));
    expect(person("Bia").textContent).not.toContain(LATE);
    expect(person("Bia").textContent).toContain("Pronto.");
  });

  it("com um convite ainda por mandar, o aviso manda usá-lo antes: recarregar o apaga", async () => {
    await show([card("Ana"), unverified("Bia", [child("Theo")])]);
    await send("Ana", created());
    await stuck("Bia", async () => {
      expect(person("Bia").textContent).toContain(`para ver se foi salvo. ${KEEP}`);
      // Mandado ou copiado, não há o que perder.
      await useLink(person("Ana"));
      expect(person("Bia").textContent).toContain(LATE);
      expect(person("Bia").textContent).not.toContain(KEEP);
    });
  });

  it("o convite que já caiu não pede nada", async () => {
    const bia = unverified("Bia", [child("Theo")]);
    await show([card("Ana"), bia]);
    await send("Ana", created());
    await show([card("Ana", { situation: "open", invitationId: "convite-1" }), bia]);
    await show([card("Ana"), bia]);
    await stuck("Bia", () => expect(person("Bia").textContent).not.toContain(KEEP));
  });

  it("no alto, o cartão de quem espera também sabe dos convites da turma embaixo", async () => {
    const eva = card("Eva", { situation: "waiting", children: [child("Theo")] });
    const { slug, back, actions } = shared;
    await act(async () =>
      root.render(
        createElement(
          PortalLinksProvider,
          { tab: "turma", open: [] } as unknown as Parameters<typeof PortalLinksProvider>[0],
          createElement(PortalWaiting, { cards: [{ ...eva, back }], slug, actions }),
          createElement(PortalInvites, { cards: [card("Ana")], nobodyText: "", ...shared }),
        ),
      ),
    );
    await send("Ana", created());
    await stuck("Eva", () => expect(person("Eva").textContent).toContain(KEEP));
  });
});

describe("a conferência", () => {
  it("irmãos: uma pergunta, com os nomes e o e-mail; sem conferir, não há como convidar", async () => {
    await show([unverified("Bia", [child("Nina Sá"), child("Theo Sá")])]);
    expect(controls("Bia")).toEqual(["Confirmar vínculo"]);
    await tap("Bia", "Confirmar vínculo");
    expect(person("Bia").textContent).toContain(
      "Você conferiu pessoalmente quem é esta pessoa, a relação com Nina Sá e Theo Sá e o e-mail Bia@exemplo.test?",
    );
    await send("Bia", { status: "success", message: "Vínculo confirmado." });
    expect(server.sent).toEqual([
      {
        op: "verify",
        personId: "Bia",
        childIds: "id-Nina Sá,id-Theo Sá",
        relationship: "mother",
        email: "Bia@exemplo.test",
      },
    ]);
    await show([card("Bia")]);
    expect(controls("Bia")).toEqual(["Criar convite para Bia"]);
    expect(doc.activeElement.textContent).toContain("Vínculo confirmado.");
  });

  it("com mais de uma criança, a pergunta diz o que fazer se uma não for desta pessoa", async () => {
    await show([unverified("Bia", [child("Nina Sá"), child("Theo Sá")])]);
    await tap("Bia", "Confirmar vínculo");
    expect(person("Bia").textContent).toContain(
      "Se alguma não for desta pessoa, acerte o responsável na ficha dela.",
    );
    const records = touchable("Bia").filter((e) => e.textContent.startsWith("Ficha de"));
    expect(records.map((e) => [e.textContent, e.getAttribute("href")])).toEqual([
      ["Ficha de Nina Sá", "/app/academia/students/id-Nina Sá#responsaveis"],
      ["Ficha de Theo Sá", "/app/academia/students/id-Theo Sá#responsaveis"],
    ]);
    // Uma criança só: não há outra para não ser dela.
    await show([unverified("Caio", [child("Lia")])]);
    await tap("Caio", "Confirmar vínculo");
    expect(person("Caio").textContent).not.toContain("Se alguma não for desta pessoa");
  });

  it("mãe das duas, sem nenhum sobrenome em comum: uma pergunta por criança, e o motivo", async () => {
    await show([unverified("Marta", [child("Lucas Alves"), child("Rafael Nunes")])]);
    expect(person("Marta").textContent).toContain(
      "As crianças não têm o mesmo sobrenome: pode ser outra família com o mesmo e-mail. Confira uma por uma. Se alguma não for desta pessoa, acerte o responsável na ficha dela.",
    );
    expect(controls("Marta")).toEqual([
      "Ficha de Lucas Alves",
      "Ficha de Rafael Nunes",
      "Confirmar vínculo com Lucas Alves",
      "Confirmar vínculo com Rafael Nunes",
    ]);
    await tap("Marta", "Confirmar vínculo com Lucas");
    await send("Marta", { status: "success", message: "Falta conferir Rafael Nunes." });
    expect(server.sent[0]).toMatchObject({ childIds: "id-Lucas Alves", relationship: "mother" });
  });

  it("mãe de um e pai de outro: o aviso, a ficha de cada um e uma pergunta por criança", async () => {
    await show([unverified("Bia", [child("Davi", "father"), child("Theo")])]);
    expect(person("Bia").textContent).toContain(
      "O parentesco não é o mesmo com todas as crianças: pode ser outra família com o mesmo e-mail. Confira uma por uma. Se alguma não for desta pessoa, acerte o responsável na ficha dela.",
    );
    expect(controls("Bia")).toEqual([
      "Ficha de Davi",
      "Ficha de Theo",
      "Confirmar vínculo com Davi",
      "Confirmar vínculo com Theo",
    ]);
    await tap("Bia", "Confirmar vínculo com Davi");
    expect(person("Bia").textContent).toContain("a relação com Davi (pai) e o e-mail");
    await send("Bia", { status: "success", message: "Falta conferir Theo." });
    expect(server.sent[0]).toMatchObject({ childIds: "id-Davi", relationship: "father" });
    // A resposta fecha a pergunta: a do outro filho começa do zero.
    await show([unverified("Bia", [child("Davi", "father", true), child("Theo")])]);
    expect(controls("Bia")).toEqual([
      "Ficha de Davi",
      "Ficha de Theo",
      "Confirmar vínculo com Theo",
    ]);
  });

  it("sem o parentesco no cadastro: uma pergunta por criança, e o aviso diz o motivo certo", async () => {
    const kids = [child("Davi", "legal_guardian"), child("Theo", "legal_guardian")];
    await show([unverified("Bia", kids)]);
    expect(person("Bia").textContent).toContain(
      "O cadastro não diz o parentesco com estas crianças: pode ser outra família com o mesmo e-mail. Confira uma por uma.",
    );
    expect(person("Bia").textContent).not.toContain("não é o mesmo com todas");
    expect(controls("Bia").slice(-2)).toEqual([
      "Confirmar vínculo com Davi",
      "Confirmar vínculo com Theo",
    ]);
  });

  it("e-mail trocado no meio: a pergunta fecha, e a de agora já traz o novo", async () => {
    await show([unverified("Bia", [child("Theo")])]);
    await tap("Bia", "Confirmar vínculo");
    await send("Bia", { status: "error", message: "Agora é nova@exemplo.test." });
    await show([{ ...unverified("Bia", [child("Theo")]), email: "nova@exemplo.test" }]);
    expect(controls("Bia")).toEqual(["Confirmar vínculo"]);
    await tap("Bia", "Confirmar vínculo");
    expect(person("Bia").textContent).toContain("e o e-mail nova@exemplo.test?");
  });

  it("quem entrou e espera: conferido, o cartão sai e a resposta fica no lugar, com o foco", async () => {
    const waiting = card("Bia", {
      situation: "waiting",
      label: "Entrou, falta conferir",
      children: [child("Theo")],
    });
    await showWaiting([waiting]);
    expect(heading("Entraram e esperam você")).toBe("Entraram e esperam você 1");
    await tap("Bia", "Confirmar vínculo");
    // Corrigir o e-mail volta para a turma dela, e não para a que está aberta: depois da troca, é lá que o cartão fica.
    const [fix] = exits("Bia");
    expect(fix!.getAttribute("href")).toBe(
      `/app/academia/guardians/Bia/edit?from=${encodeURIComponent("/app/academia/students/portal?class=Bia")}`,
    );
    await send("Bia", { status: "success", message: "Bia já vê Theo no portal." });
    await showWaiting([]);
    expect(has("Bia")).toBe(false);
    expect(heading("Entraram e esperam você")).toBeUndefined();
    expect(box.textContent).toBe("Bia já vê Theo no portal.");
    expect(doc.activeElement.textContent).toBe("Bia já vê Theo no portal.");
  });
});

describe("o que cada cartão oferece", () => {
  it("um botão só, ou nenhum", async () => {
    const adult: Partial<PortalCard> = { kind: "student", relation: ["Aluno"], children: [] };
    await show([
      card("Sem", { ...adult, situation: "no_email", email: null }),
      card("Mesmo", { ...adult, situation: "same_email" }),
      card("Orfa", {
        ...adult,
        kind: "child",
        situation: "no_guardian",
        email: null,
      }),
      card("Dono", { situation: "self", notes: ["Outra pessoa precisa convidar."] }),
      card("Vencido", { situation: "expired" }),
    ]);
    expect(["Sem", "Mesmo", "Orfa", "Dono", "Vencido"].map(controls)).toEqual([
      ["Preencher o e-mail de Sem"],
      ["Corrigir o e-mail de Mesmo"],
      ["Abrir a ficha de Orfa"],
      ["Não é você? Corrigir o e-mail de Dono"],
      ["Criar convite para Vencido"],
    ]);
    expect(person("Dono").textContent).toContain("Outra pessoa precisa convidar.");
  });

  it("quem já entrou fica recolhido; sem ninguém por fazer, a tela diz", async () => {
    await show([card("Ana", { situation: "in", label: "Já entrou", email: null })]);
    expect(box.textContent).toContain("Ninguém por fazer.");
    const details = box.all().find((e) => e.localName === "details")!;
    expect(details.textContent).toContain("Já entraram 1");
    expect(details.textContent).toContain("Ana");
    // O que a tela tem a dizer de quem já entrou também aparece: duas contas da mesma pessoa, por exemplo.
    const doubled = card("Ana", { situation: "in", notes: ["Parece ser a mesma pessoa."] });
    await show([doubled]);
    expect(box.textContent).toContain("Parece ser a mesma pessoa.");
    // Quem espera a conferência está no alto da página, e não aqui.
    await show([card("Bia", { situation: "waiting" })]);
    expect(has("Bia")).toBe(false);
  });

  it("nada carregou: nem cartão nem 'ninguém'", async () => {
    await show(null);
    expect(box.textContent).toBe("");
  });
});
