import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { undoVerificationQuestion, verifyGuardianQuestion } from "@/components/portal-access/view";
import {
  countPortalPeople,
  inviteContactNote,
  inviteHour,
  inviteLimitReachedText,
  inviteLimitText,
  inviteReplaceBlock,
  INVITES_PER_HOUR,
  listNames,
  NO_CLASS,
  oneByOneReason,
  type PortalCounts,
  portalEmailHref,
  portalFixLink,
  portalGroup,
  portalInvitesPath,
  type PortalInvitationSource,
  portalPeople,
  portalPeopleIn,
  portalSummary,
  portalTabOf,
  type PortalStudentSource,
  portalTabs,
  portalTabText,
  toPortalCard,
  toPortalCards,
  verifiedText,
  verifyQuestions,
} from "@/lib/students/portal-people";

// Sprint 16 — Convidar para o portal: quem tem cartão, em que pé está cada pessoa e quantas perguntas a conferência faz.
// O banco decide o acesso; aqui se prende o que a tela e as ações oferecem. Tudo fictício.

const TZ = "America/Sao_Paulo";
const NOW = new Date("2027-02-22T22:10:00Z"); // 19:10 na academia
const DONO = { id: "conta-do-dono", email: "Dono@exemplo.test" };
const INFANTIL = "turma-infantil";
const ADULTO = "turma-adulto";
const CLASSES = [
  { id: ADULTO, name: "Adulto Noite" },
  { id: INFANTIL, name: "Infantil" },
];

type Guardian = PortalStudentSource["guardians"][number];
const guardian = (id: string, over: Partial<Guardian> = {}): Guardian => ({
  id,
  name: `Responsável ${id}`,
  email: `${id}@exemplo.test`,
  phone: null,
  profileId: null,
  relationship: "mother",
  verified: false,
  ...over,
});
const child = (
  id: string,
  guardians: Guardian[],
  over: Partial<PortalStudentSource> = {},
): PortalStudentSource => ({
  id,
  name: id,
  minor: true,
  stage: "training",
  email: null,
  phone: null,
  profileId: null,
  classIds: [INFANTIL],
  guardians,
  ...over,
});
const adult = (id: string, over: Partial<PortalStudentSource> = {}) =>
  child(id, [], { minor: false, email: `${id}@exemplo.test`, classIds: [ADULTO], ...over });
const invite = (
  kind: "student" | "guardian",
  targetId: string,
  over: Partial<PortalInvitationSource> = {},
): PortalInvitationSource => ({
  id: `convite-${targetId}`,
  kind,
  targetId,
  createdAt: "2027-02-22T15:00:00Z",
  expiresAt: "2027-03-01T22:41:00Z",
  createdBy: "outra-pessoa",
  ...over,
});
const people = (
  students: PortalStudentSource[],
  invitations: PortalInvitationSource[] = [],
  viewer = DONO,
) => portalPeople({ students, invitations }, viewer, NOW);
const card = (
  students: PortalStudentSource[],
  invitations: PortalInvitationSource[] = [],
  viewer = DONO,
) => toPortalCard(people(students, invitations, viewer)[0]!, TZ, NOW);

describe("quem tem cartão", () => {
  it("o adulto, cada responsável legal e, sem responsável, a criança; uma vez cada", () => {
    const patricia = guardian("patricia", { name: "Patrícia Almeida" });
    const jorge = guardian("jorge", { name: "Jorge Almeida", relationship: "father" });
    const list = people([
      child("Theo Almeida", [patricia, jorge]),
      child("Nina Almeida", [patricia], { classIds: [ADULTO] }),
      child("Davi Sem Ninguém", []),
      adult("Álvaro Adulto"),
    ]);
    expect(list.map((p) => [p.kind, p.name, p.children.map((c) => c.name)])).toEqual([
      ["student", "Álvaro Adulto", []],
      ["child", "Davi Sem Ninguém", []],
      // Os dois filhos no mesmo cartão, mesmo em turmas diferentes.
      ["guardian", "Patrícia Almeida", ["Nina Almeida", "Theo Almeida"]],
      ["guardian", "Jorge Almeida", ["Theo Almeida"]],
    ]);
    expect(list[2]!.classIds.sort()).toEqual([ADULTO, INFANTIL]);
  });

  it("na ordem do nome da criança, que é quem se conhece na porta do treino; no adulto, o dele", () => {
    const list = people([
      child("Zoe Zanin", [guardian("a", { name: "Amália Zanin" })]),
      child("ágata Abreu", [
        guardian("z", { name: "Zélia Abreu" }),
        guardian("b", { name: "Bento Abreu", relationship: "father" }),
      ]),
      adult("Marcos"),
      child("Otto Sem Ninguém", []),
    ]);
    // A mãe e o pai da mesma criança, pelo nome deles.
    expect(list.map((p) => p.name)).toEqual([
      "Bento Abreu",
      "Zélia Abreu",
      "Marcos",
      "Otto Sem Ninguém",
      "Amália Zanin",
    ]);
  });

  it("na turma, vale o filho que treina nela: o irmão de outra turma vem depois", () => {
    const mae = guardian("mae");
    const list = people([
      child("Theo Souza", [mae], { classIds: [INFANTIL] }),
      child("Ana Souza", [mae], { classIds: [ADULTO] }),
      child("Lia Prado", [guardian("outra")], { classIds: [INFANTIL, ADULTO] }),
    ]);
    const kids = (tab: string) =>
      portalPeopleIn(list, tab).map((p) => p.children.map((c) => c.name));
    expect(kids(INFANTIL)).toEqual([["Lia Prado"], ["Theo Souza", "Ana Souza"]]);
    expect(kids(ADULTO)).toEqual([["Ana Souza", "Theo Souza"], ["Lia Prado"]]);
  });

  it("a criança com responsável nunca aparece, nem com e-mail próprio", () => {
    const list = people([
      child("Theo", [guardian("mae", { profileId: "conta-mae", verified: true })], {
        email: "theo@exemplo.test",
      }),
    ]);
    expect(list.map((p) => [p.kind, p.situation])).toEqual([["guardian", "in"]]);
  });

  it("quem parou não é chamado de volta; quem a planilha trouxe inativo sem responsável, sim", () => {
    expect(
      people([
        adult("Parou", { stage: "away" }),
        adult("Nunca Treinou", { stage: "new" }),
        child("Filho que Parou", [guardian("mae")], { stage: "away" }),
        child("Experimental que Saiu", [], { stage: "away" }),
      ]),
    ).toEqual([]);
    const waiting = card([child("Veio da Planilha", [], { stage: "new", classIds: [] })]);
    expect([waiting.label, waiting.notes]).toEqual([
      "Falta o responsável legal",
      [
        "Quem entra no portal é o responsável legal. A criança está inativa. Depois de vincular o responsável, mude o status para Ativo na ficha.",
      ],
    ]);
  });

  it("vinculado o responsável, a criança da planilha fica na tela até alguém a ativar", () => {
    const linked = [child("Otto", [guardian("marta")], { stage: "new", classIds: [] })];
    const list = people(linked);
    // Vincular não ativa ninguém: sem o cartão, ele e a mãe sumiam como se estivesse tudo feito.
    expect(list.map((p) => [p.kind, p.name, p.situation])).toEqual([["child", "Otto", "inactive"]]);
    expect(countPortalPeople(list)).toMatchObject({ total: 1, fix: 1 });
    expect(portalPeopleIn(list, NO_CLASS)).toHaveLength(1);
    const { label, notes, relation } = card(linked);
    expect([label, relation]).toEqual(["Falta ativar o aluno", ["Aluno menor de 18 anos"]]);
    expect(notes).toEqual([
      "O responsável legal já está vinculado, e a criança continua inativa. Mude o status para Ativo na ficha: aí quem entra no portal aparece aqui.",
    ]);
    // Ativo, quem aparece é a mãe.
    expect(
      people([child("Otto", [guardian("marta")], { classIds: [] })]).map((p) => p.key),
    ).toEqual(["guardian:marta"]);
    // Com outro filho treinando, a mãe já está na lista, e o que falta do Otto também.
    const sibling = people([...linked, child("Nina", [guardian("marta")])]);
    expect(sibling.map((p) => p.key).sort()).toEqual(["child:Otto", "guardian:marta"]);
  });

  it("o filho parado de quem tem outro treinando entra na pergunta: ele também aparece no portal", () => {
    const mae = guardian("mae");
    const [person] = people([child("Theo", [mae]), child("Nina", [mae], { stage: "away" })]);
    expect(person!.children.map((c) => c.name)).toEqual(["Nina", "Theo"]);
  });

  it("quem já entrou por um filho parado só aparece enquanto espera a conferência, fora do total", () => {
    const entrou = (verified: boolean) =>
      people([
        child("Parado", [guardian("mae", { profileId: "conta", verified })], { stage: "away" }),
      ]);
    expect(entrou(false).map((p) => [p.situation, p.listed])).toEqual([["waiting", false]]);
    expect(countPortalPeople(entrou(false)).total).toBe(0);
    expect(entrou(true)).toEqual([]);
  });
});

describe("a situação de cada um", () => {
  const situation = (...args: Parameters<typeof people>) => people(...args)[0]!.situation;
  const conferido = (over: Partial<Guardian> = {}) => guardian("mae", { verified: true, ...over });

  it("aluno adulto: sem convite, convite aberto, vencido e já entrou", () => {
    expect(situation([adult("Rita")])).toBe("ready");
    expect(situation([adult("Rita")], [invite("student", "Rita")])).toBe("open");
    // Vence no instante marcado, como no banco (expires_at <= now()).
    const expired = invite("student", "Rita", { expiresAt: NOW.toISOString() });
    expect(situation([adult("Rita")], [expired])).toBe("expired");
    expect(situation([adult("Rita", { profileId: "conta" })])).toBe("in");
  });

  it("responsável: o convite só depois de conferir todos os filhos (D-S16-2)", () => {
    expect(situation([child("Theo", [guardian("mae")])])).toBe("unverified");
    expect(situation([child("Theo", [conferido()])])).toBe("ready");
    const half = [child("Theo", [conferido()]), child("Nina", [conferido({ verified: false })])];
    expect(situation(half)).toBe("unverified");
  });

  it("convidado pela ficha antes da conferência: o cartão pede a conferência, não outro link", () => {
    const list = [child("Theo", [guardian("mae")])];
    expect(situation(list, [invite("guardian", "mae")])).toBe("unverified");
  });

  it("entrou sem conferência espera a academia; conferido, já entrou", () => {
    const entrou = (verified: boolean) => [
      child("Theo", [guardian("mae", { profileId: "conta", verified })]),
    ];
    expect(situation(entrou(false))).toBe("waiting");
    expect(situation(entrou(true))).toBe("in");
  });

  it("sem e-mail vem antes da conferência: trocar o e-mail apagaria a conferência", () => {
    expect(situation([child("Theo", [guardian("mae", { email: null })])])).toBe("no_email");
    expect(situation([adult("Rita", { email: null })])).toBe("no_email");
  });

  it("dois adultos com o mesmo e-mail: os dois avisam, com o nome do outro", () => {
    const same = { email: "familia@exemplo.test" };
    const list = people([adult("Rita Lima", same), adult("Paulo Lima", same)]);
    expect(list.map((p) => toPortalCard(p, TZ, NOW).label)).toEqual([
      "Mesmo e-mail de Rita Lima",
      "Mesmo e-mail de Paulo Lima",
    ]);
    const three = card([adult("Ana", same), adult("Bia", same), adult("Caio", same)]);
    expect(three.label).toBe("Mesmo e-mail de Bia e mais 1");
    // Quem já entrou com ele não muda; o aviso fica no outro.
    const oneInside = people([
      adult("Rita Lima", { ...same, profileId: "conta" }),
      adult("Paulo Lima", same),
    ]);
    expect(oneInside.map((p) => p.situation)).toEqual(["same_email", "in"]);
  });

  it("a ficha cancelada ou arquivada que ainda tem a conta: o banco recusaria o aceite, e a saída é nela", () => {
    const email = "rita@exemplo.test";
    const nova = adult("nova", { name: "Rita Lima Souza", email });
    const antiga = { id: "antiga", name: "Rita Lima", email, archived: false };
    const cardWith = (former: (typeof antiga)[], students = [nova]) =>
      toPortalCard(portalPeople({ students, invitations: [], former }, DONO, NOW).at(-1)!, TZ, NOW);
    const cancelled = cardWith([antiga]);
    expect([cancelled.situation, cancelled.label]).toEqual([
      "same_email",
      "Mesmo e-mail de Rita Lima (ficha cancelada)",
    ]);
    expect(cancelled.notes).toEqual([
      "Aquela ficha ainda tem a conta do portal com este e-mail, e cada conta entra num cadastro só. Abra a ficha antiga e revogue o acesso: aí dá para convidar por aqui.",
    ]);
    expect(portalFixLink(cancelled, "academia", "")).toEqual({
      href: "/app/academia/students/antiga#portal",
      label: "Abrir a ficha antiga",
    });
    expect(cardWith([{ ...antiga, archived: true }]).label).toContain("(ficha arquivada)");
    // Outro e-mail, ou uma ficha de agora com o mesmo: vale a regra de sempre.
    expect(cardWith([{ ...antiga, email: "outra@exemplo.test" }]).situation).toBe("ready");
    const both = cardWith([antiga], [adult("outra", { name: "Ana", email }), nova]);
    expect([both.label, both.formerId]).toEqual(["Mesmo e-mail de Ana", null]);
    // O responsável com o mesmo e-mail pode entrar: a conta abre um aluno e um responsável.
    const mae = child("Theo", [guardian("mae", { email, verified: true })]);
    expect(cardWith([antiga], [mae]).situation).toBe("ready");
  });

  it("é quem está usando: pelo e-mail, sem diferença de maiúscula, ou pela conta", () => {
    const pai = { email: "dono@exemplo.test" };
    expect(situation([child("Filho", [guardian("pai", pai)])])).toBe("self");
    expect(situation([adult("Dono", pai)])).toBe("self");
    const comConta = guardian("pai", { profileId: DONO.id, email: "outro@exemplo.test" });
    expect(situation([child("Filho", [comConta])])).toBe("self");
    // Conferido por outra pessoa e já dentro: não falta nada.
    expect(situation([child("Filho", [{ ...comConta, verified: true }])])).toBe("in");
  });

  it("o e-mail de quem usa a tela em várias pessoas é e-mail repetido, e não 'É você'", () => {
    // A coluna de e-mail da planilha preenchida com o do mestre: chamar outro administrador não resolveria nada.
    const meu = { email: "dono@exemplo.test" };
    const list = people([adult("Rita", meu), adult("Paulo", meu), adult("Sérgio", meu)]);
    expect(list.map((p) => p.situation)).toEqual(["same_email", "same_email", "same_email"]);
    expect(toPortalCard(list[0]!, TZ, NOW).label).toBe("Mesmo e-mail de Rita e mais 1");
    // Sozinho com o e-mail, é ele mesmo.
    expect(situation([adult("Rita", meu), adult("Paulo")])).toBe("ready");
    expect(people([adult("Rita", meu), adult("Paulo")])[1]!.situation).toBe("self");
  });

  it("o que cada situação diz a quem está usando", () => {
    const pai = (over: Partial<Guardian> = {}) =>
      guardian("pai", { email: "dono@exemplo.test", ...over });
    const note = (g: Guardian, invitations: PortalInvitationSource[] = []) =>
      card([child("Filho", [g])], invitations).notes;
    expect(note(pai())).toEqual([
      "Outra pessoa, dono ou administrador, precisa conferir e convidar.",
    ]);
    expect(note(pai({ verified: true }))).toEqual([
      "Outra pessoa, dono ou administrador, precisa convidar.",
    ]);
    expect(note(pai({ profileId: DONO.id }))).toEqual([
      "Você já entrou. Outra pessoa, dono ou administrador, precisa conferir o vínculo.",
    ]);
    expect(note(pai({ verified: true }), [invite("guardian", "pai")])).toEqual([
      "O convite para você já está aberto: use o link que recebeu.",
    ]);
    // Pela ficha dá para convidar a si mesmo, e o banco recusa o aceite (portal_invitation_own).
    const own = invite("guardian", "pai", { createdBy: DONO.id });
    expect(note(pai({ verified: true }), [own])).toEqual([
      "Você mesmo criou este convite, e ele não funciona para você. Outra pessoa, dono ou administrador, precisa criar outro.",
    ]);
  });
});

describe("uma pergunta para os irmãos, ou uma por criança", () => {
  const link = (name: string, relationship: Guardian["relationship"], verified = false) => ({
    id: `id-${name}`,
    name,
    relationship,
    verified,
  });
  const ask = (...children: ReturnType<typeof link>[]) =>
    verifyQuestions(children).map((q) => [
      q.childIds,
      verifyGuardianQuestion("p@x.test", q.subject),
    ]);

  it("irmãos com o mesmo parentesco: uma pergunta, com os dois nomes", () => {
    expect(ask(link("Theo Almeida", "mother"), link("Nina Almeida", "mother"))).toEqual([
      [
        ["id-Theo Almeida", "id-Nina Almeida"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Theo Almeida e Nina Almeida e o e-mail p@x.test?",
      ],
    ]);
  });

  it("mãe de um e pai de outro: duas perguntas, com o parentesco escrito", () => {
    expect(ask(link("Theo Almeida", "mother"), link("Davi Lima", "father"))).toEqual([
      [
        ["id-Theo Almeida"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Theo Almeida (mãe) e o e-mail p@x.test?",
      ],
      [
        ["id-Davi Lima"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Davi Lima (pai) e o e-mail p@x.test?",
      ],
    ]);
  });

  it("sem o parentesco escrito, também: 'responsável legal' é o que a planilha grava sem a coluna", () => {
    expect(
      ask(link("Theo Almeida", "legal_guardian"), link("Davi Lima", "legal_guardian")),
    ).toEqual([
      [
        ["id-Theo Almeida"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Theo Almeida (responsável legal) e o e-mail p@x.test?",
      ],
      [
        ["id-Davi Lima"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Davi Lima (responsável legal) e o e-mail p@x.test?",
      ],
    ]);
    expect(ask(link("Theo Sá", "other"), link("Nina Sá", "other")).map(([ids]) => ids)).toEqual([
      ["id-Theo Sá"],
      ["id-Nina Sá"],
    ]);
    // Um filho só: não há com quem confundir.
    expect(ask(link("Theo", "legal_guardian"))[0]![1]).toContain("a relação com Theo e o e-mail");
    // Avó dos dois diz alguma coisa: vão juntos, como mãe e pai.
    expect(ask(link("Theo Sá", "grandparent"), link("Nina Sá", "grandparent"))).toHaveLength(1);
  });

  it("mãe das duas e nenhum sobrenome em comum: duas mães com o mesmo e-mail na planilha", () => {
    expect(ask(link("Lucas Alves", "mother"), link("Rafael Nunes", "mother"))).toEqual([
      [
        ["id-Lucas Alves"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Lucas Alves (mãe) e o e-mail p@x.test?",
      ],
      [
        ["id-Rafael Nunes"],
        "Você conferiu pessoalmente quem é esta pessoa, a relação com Rafael Nunes (mãe) e o e-mail p@x.test?",
      ],
    ]);
  });

  const reason = (names: string[], relationship: Guardian["relationship"] = "mother") =>
    oneByOneReason(names.map((name) => link(name, relationship)));

  it.each([
    [["Lucas Alves", "Nina ALVES"], "maiúscula"],
    [["Zoe Araújo Lima", "Theo Araujo"], "acento"],
    [["Theo Lima Prado", "Nina Souza Lima"], "em outra posição"],
    [["Lia Ramos (fictício)", "Davi Ramos (fictício)"], "com o que vem entre parênteses"],
    [["Ana Sá-Leitão", "Bia Leitão"], "no composto com traço"],
    [["Ana Lima", "Bia Lima", "Caio Lima Reis"], "nas três"],
    [["Ana Clara Souza", "Maria Clara Souza"], "com o segundo nome também igual"],
  ])("com sobrenome em comum vão juntas: %s (%s)", (names) => {
    expect(reason(names)).toBeNull();
  });

  it.each([
    [["Lucas Alves", "Rafael Nunes"], "nenhum"],
    [["Ana da Silva", "Bia da Costa"], "só a partícula"],
    [["Ana dos Reis e Lima", "Bia dos Santos e Sá"], "só as partículas"],
    [["Caio Alves Filho", "Davi Nunes Filho"], "só o Filho"],
    [["Caio Alves Júnior", "Davi Nunes Junior"], "só o Júnior"],
    [["Caio Alves Jr.", "Davi Nunes Jr."], "só o Jr."],
    [["Lucas Alves", "Lucas Nunes"], "só o primeiro nome"],
    [["Ana Clara Souza", "Maria Clara Lima"], "só o segundo nome"],
    // O preço de não confundir com o segundo nome: meio-irmãos com o sobrenome comum só no meio.
    [["Theo Souza Almeida", "Nina Souza Reis"], "só no meio do nome"],
    [["Lia (fictício)", "Davi (fictício)"], "só o que vem entre parênteses"],
    [["Theo", "Nina"], "sem sobrenome no cadastro, não dá para saber"],
    [["Ana Lima", "Bia Lima", "Caio Reis"], "uma das três fica de fora"],
  ])("sem sobrenome em comum, uma por vez: %s (%s)", (names) => {
    expect(reason(names)).toBe("surname");
  });

  it("o motivo que a tela diz: primeiro o parentesco, depois o sobrenome", () => {
    expect(oneByOneReason([link("Lucas Alves", "mother"), link("Rafael Nunes", "father")])).toBe(
      "relationship",
    );
    expect(reason(["Lucas Alves", "Nina Alves"], "legal_guardian")).toBe("unknown");
    expect(oneByOneReason([link("Lucas Alves", "mother")])).toBeNull();
    expect(oneByOneReason([])).toBeNull();
  });

  it("vale contra os já conferidos: o que falta não volta a ser uma pergunta só", () => {
    const children = [
      link("Theo Sá", "mother", true),
      link("Davi Sá", "father"),
      link("Lia Sá", "father"),
    ] as const;
    expect(ask(...children).map(([ids]) => ids)).toEqual([["id-Davi Sá"], ["id-Lia Sá"]]);
    // O conferido também conta no sobrenome.
    const three = [
      link("Theo Lima", "mother", true),
      link("Davi Sá", "mother"),
      link("Lia Sá", "mother"),
    ] as const;
    expect(ask(...three)).toHaveLength(2);
    // Já conferido e da mesma família: só falta o que falta.
    expect(ask(link("Theo Sá", "mother", true), link("Nina Sá", "mother")).map(([i]) => i)).toEqual(
      [["id-Nina Sá"]],
    );
    expect(ask(link("Theo", "mother", true))).toEqual([]);
  });

  it("o cartão mostra uma linha por parentesco", () => {
    const carla = { name: "Carla", email: "familia@exemplo.test" };
    const mixed = card([
      child("Theo Almeida", [guardian("carla", carla)]),
      child("Davi Lima", [guardian("carla", { ...carla, relationship: "father" })]),
      child("Nina Almeida", [guardian("carla", carla)]),
    ]);
    expect(mixed.relation).toEqual(["Pai de Davi Lima", "Mãe de Nina Almeida e Theo Almeida"]);
  });

  it("depois do sim, o que falta", () => {
    const person = {
      name: "Patrícia",
      children: [link("Theo", "mother"), link("Davi", "father")],
      hasAccount: false,
      invitation: null,
    };
    const [theo, davi] = person.children;
    const both = [theo!, davi!];
    expect(verifiedText(person, [theo!], NOW)).toBe(
      "Vínculo com Theo confirmado. Falta conferir Davi.",
    );
    // Não manda criar: na semana de conferir, o convite pode ficar para o dia do calendário.
    expect(verifiedText(person, both, NOW)).toBe("Vínculo confirmado. Já dá para criar o convite.");
    expect(verifiedText({ ...person, hasAccount: true }, both, NOW)).toBe(
      "Vínculo confirmado. Patrícia já vê Theo e Davi no portal.",
    );
    const invitation = { ...invite("guardian", "patricia"), own: false };
    expect(verifiedText({ ...person, invitation }, both, NOW)).toContain("continua valendo");
  });

  it("desfazer diz o que acontece: com quais crianças, e o convite aberto", () => {
    const ask = (names: string[], openInvitation: boolean) =>
      undoVerificationQuestion(names, { status: "Falta conferir", openInvitation });
    expect(ask(["Theo"], false)).toBe(
      "Desfazer a conferência? O vínculo com Theo volta para “Falta conferir”.",
    );
    expect(ask(["Nina", "Theo"], true)).toBe(
      "Desfazer a conferência? O vínculo com Nina e Theo volta para “Falta conferir”, e o convite aberto deixa de valer.",
    );
  });
});

describe("o mesmo e-mail no aluno e no responsável", () => {
  const notes = (aluno: string, responsavel: string) => {
    const email = "ana@exemplo.test";
    return people([
      adult("ana-aluna", { name: aluno, email }),
      child("Theo", [guardian("ana-mae", { name: responsavel, email })]),
    ]).map((p) => [p.kind, toPortalCard(p, TZ, NOW).notes]);
  };

  it("a mesma pessoa: são dois convites, com a mesma conta", () => {
    expect(notes("Ana Souza", "ANA SOUZA")).toEqual([
      ["student", ["Também é responsável: são dois convites, com a mesma conta."]],
      ["guardian", ["Também é aluno: são dois convites, com a mesma conta."]],
    ]);
  });

  it("nomes diferentes: a conta abriria os dois, e o cartão manda conferir", () => {
    expect(notes("Beto Souza", "Ana Souza")).toEqual([
      [
        "student",
        [
          "O e-mail é o mesmo de Ana Souza (responsável), e a mesma conta abre os dois cadastros. Confira se é a mesma pessoa.",
        ],
      ],
      [
        "guardian",
        [
          "O e-mail é o mesmo de Beto Souza (aluno), e a mesma conta abre os dois cadastros. Confira se é a mesma pessoa.",
        ],
      ],
    ]);
  });
});

describe("a mesma pessoa com um e-mail em cada ficha", () => {
  const phone = "21988887777";
  /** O aluno e o responsável com o mesmo nome, cada um com o seu contato. */
  const pair = (
    aluno: Partial<PortalStudentSource> = {},
    responsavel: Partial<Guardian> = {},
    kid: Partial<PortalStudentSource> = {},
  ) =>
    people([
      adult("marcos-aluno", { name: "Marcos Vidal", phone, ...aluno }),
      child(
        "Enzo Vidal",
        [guardian("marcos-pai", { name: "MARCOS  VIDAL", phone, ...responsavel })],
        kid,
      ),
    ]);
  const notes = (...args: Parameters<typeof pair>) =>
    Object.fromEntries(pair(...args).map((p) => [p.kind, toPortalCard(p, TZ, NOW).notes]));

  it("os dois cartões dizem que parece a mesma pessoa, com o outro e-mail e o que fazer", () => {
    expect(notes()).toEqual({
      student: [
        "Parece ser a mesma pessoa que MARCOS  VIDAL (responsável), que está com o e-mail marcos-pai@exemplo.test. Para uma conta só ver os dois, o e-mail precisa ser o mesmo nas duas fichas.",
      ],
      guardian: [
        "Parece ser a mesma pessoa que Marcos Vidal (aluno), que está com o e-mail marcos-aluno@exemplo.test. Para uma conta só ver os dois, o e-mail precisa ser o mesmo nas duas fichas.",
      ],
    });
  });

  it("o telefone com o +55 escrito é o mesmo; sem e-mail numa das fichas, também avisa", () => {
    expect(notes({}, { phone: `55${phone}` }).student).toHaveLength(1);
    expect(notes({ email: null }).guardian![0]).toContain(
      "Marcos Vidal (aluno), que está sem e-mail.",
    );
    expect(notes({ email: null }).student![0]).toContain("marcos-pai@exemplo.test");
  });

  it("outro telefone, outro nome ou nenhum telefone: não dá para dizer que é a mesma pessoa", () => {
    const quiet = { student: [], guardian: [] };
    expect(notes({}, { phone: "21911112222" })).toEqual(quiet);
    expect(notes({}, { name: "Marcos Vidal Filho" })).toEqual(quiet);
    expect(notes({ phone: null }, { phone: null })).toEqual(quiet);
  });

  it("com o mesmo e-mail, é uma conta só: vale a frase dos dois convites", () => {
    const same = notes({ email: "marcos-pai@exemplo.test" });
    expect(same.student).toEqual(["Também é responsável: são dois convites, com a mesma conta."]);
    expect(same.guardian).toEqual(["Também é aluno: são dois convites, com a mesma conta."]);
  });

  it("o cartão de quem já entrou também avisa: com duas contas, cada uma vê a metade", () => {
    const inside = notes({ profileId: "conta-1" }, { profileId: "conta-2", verified: true });
    expect(inside.student![0]).toContain("Parece ser a mesma pessoa que");
    expect(inside.guardian![0]).toContain("Parece ser a mesma pessoa que");
  });

  it("o telefone não sai daqui, nem na pessoa nem no cartão", () => {
    const list = pair();
    expect(JSON.stringify(list)).not.toContain(phone);
    expect(JSON.stringify(list.map((p) => toPortalCard(p, TZ, NOW)))).not.toContain(phone);
  });
});

describe("turmas e total", () => {
  const zero: PortalCounts = {
    ...{ total: 0, verify: 0, invite: 0, fix: 0 },
    ...{ waiting: 0, open: 0, in: 0 },
  };
  const mae = guardian("mae");
  const students = [
    child("Theo", [mae], { classIds: [INFANTIL, ADULTO] }),
    adult("Rita", { profileId: "conta" }),
    adult("Paulo", { classIds: [] }),
  ];

  it("a mesma pessoa em duas turmas conta uma vez no total", () => {
    const list = people(students);
    expect(countPortalPeople(list)).toEqual({ ...zero, total: 3, verify: 1, invite: 1, in: 1 });
    const { tabs } = portalTabs(list, CLASSES);
    expect(tabs.map((t) => [t.name, t.counts])).toEqual([
      ["Adulto Noite", { ...zero, total: 2, verify: 1, in: 1 }],
      ["Infantil", { ...zero, total: 1, verify: 1 }],
      ["Sem turma", { ...zero, total: 1, invite: 1 }],
    ]);
    expect(portalPeopleIn(list, NO_CLASS).map((p) => p.name)).toEqual(["Paulo"]);
  });

  it("quem treina e é responsável tem dois cartões e é uma pessoa só, no que ainda falta dela", () => {
    const ana = { name: "Ana Souza", email: "ana@exemplo.test" };
    const total = (aluna: Partial<PortalStudentSource>, responsavel: Partial<Guardian>) =>
      countPortalPeople(
        people([
          adult("ana-aluna", { ...ana, ...aluna }),
          child("Theo", [guardian("ana-mae", { ...ana, name: "ANA SOUZA", ...responsavel })]),
          child("Davi", [guardian("pai", { relationship: "father" })]),
        ]),
      );
    const conta = { profileId: "conta-da-ana" };
    // Convidar como aluna e conferir como responsável: conta no primeiro passo que falta.
    expect(total({}, {})).toEqual({ ...zero, total: 2, verify: 2 });
    expect(total({}, { verified: true })).toEqual({ ...zero, total: 2, verify: 1, invite: 1 });
    // Entrou como aluna, e falta conferir como responsável: ainda há o que fazer por ela.
    expect(total(conta, {})).toEqual({ ...zero, total: 2, verify: 2 });
    expect(total(conta, conta)).toEqual({ ...zero, total: 2, verify: 1, waiting: 1 });
    expect(total(conta, { ...conta, verified: true })).toEqual({
      ...zero,
      total: 2,
      verify: 1,
      in: 1,
    });
    // O mesmo e-mail com outro nome são duas pessoas.
    expect(total({ name: "Beto Souza" }, {}).total).toBe(3);
  });

  it("com um cartão por conferir e o outro em acerto, ela conta em quem falta conferir", () => {
    const casal = { email: "casal@exemplo.test" };
    const list = people([
      adult("ana-aluna", { ...casal, name: "Ana Souza" }),
      adult("beto-aluno", { ...casal, name: "Beto Souza" }),
      child("Theo", [guardian("ana-mae", { ...casal, name: "Ana Souza" })]),
    ]);
    expect(list.map((p) => [p.key, p.situation])).toEqual([
      ["student:ana-aluna", "same_email"],
      ["student:beto-aluno", "same_email"],
      ["guardian:ana-mae", "unverified"],
    ]);
    expect(countPortalPeople(list)).toEqual({ ...zero, total: 2, verify: 1, fix: 1 });
  });

  it("os dois cartões dela dizem que são da mesma pessoa, sem levar o e-mail de quem já entrou", () => {
    const ana = { name: "Ana Souza", email: "ana@exemplo.test", profileId: "conta-da-ana" };
    const cards = toPortalCards(
      people([
        adult("ana-aluna", ana),
        child("Theo", [guardian("ana-mae", { ...ana, verified: true })]),
        child("Davi", [guardian("pai", { relationship: "father" })]),
      ]),
      TZ,
      NOW,
    );
    const persons = cards.map(({ person }) => person);
    expect(cards).toHaveLength(3);
    expect(new Set(persons).size).toBe(2);
    expect(persons.every((person) => cards.some(({ key }) => key === person))).toBe(true);
    expect(JSON.stringify(cards)).not.toContain(ana.email);
  });

  it("abre na primeira turma com algo por fazer, e a pedida ganha, mesmo vazia", () => {
    const done = [adult("Rita", { profileId: "conta" }), child("Theo", [mae])];
    const selected = (asked?: string, extra = CLASSES) =>
      portalTabs(people(done), extra, asked).selected?.id;
    expect(selected()).toBe(INFANTIL);
    expect(selected(ADULTO)).toBe(ADULTO);
    // Só acerto no cadastro também é algo por fazer.
    const fix = [adult("Rita", { profileId: "conta" }), child("Sem Ninguém", [])];
    expect(portalTabs(people(fix), CLASSES).selected?.id).toBe(INFANTIL);
    const vazia = { id: "vazia", name: "Vazia" };
    expect(selected("vazia", [...CLASSES, vazia])).toBe("vazia");
    expect(portalTabs(people(done), [...CLASSES, vazia]).tabs.map((t) => t.id)).toEqual([
      ADULTO,
      INFANTIL,
    ]);
    // Turma de outra academia ou texto qualquer no endereço: a escolha padrão.
    expect(selected("outra")).toBe(INFANTIL);
    // "Sem turma" pode esvaziar com a tela aberta (matricularam as pessoas), e trocar de turma levaria o link junto.
    expect(selected(NO_CLASS)).toBe(NO_CLASS);
    expect(portalTabs(people(done), CLASSES).tabs.map((t) => t.id)).not.toContain(NO_CLASS);
    expect(portalTabs([], CLASSES).selected).toBeNull();
  });

  it("o resumo diz quantos faltam conferir e convidar, e só o que existe, com o plural certo", () => {
    expect(
      portalSummary({ total: 27, verify: 9, invite: 5, fix: 2, waiting: 1, open: 4, in: 6 }),
    ).toBe(
      "27 pessoas. 6 já entraram, 1 entrou e espera você, 4 com convite aberto, 2 precisam de acerto. Falta conferir 9 e convidar 5.",
    );
    expect(portalSummary({ ...zero, total: 49, verify: 39, invite: 10 })).toBe(
      "49 pessoas. Falta conferir 39 e convidar 10.",
    );
    expect(portalSummary({ ...zero, total: 1, invite: 1 })).toBe("1 pessoa. Falta convidar 1.");
    expect(portalSummary({ ...zero, total: 2, fix: 1, in: 1 })).toBe(
      "2 pessoas. 1 já entrou, 1 precisa de acerto.",
    );
    expect(portalSummary({ ...zero, total: 2, waiting: 2 })).toBe(
      "2 pessoas. 2 entraram e esperam você.",
    );
  });

  it("a pílula diz o próximo passo da turma", () => {
    expect(portalTabText({ ...zero, total: 49, verify: 39, invite: 10 })).toBe(
      "Conferir 39, convidar 10",
    );
    expect(portalTabText({ ...zero, total: 3, invite: 2, fix: 1 })).toBe("Convidar 2");
    expect(portalTabText({ ...zero, total: 3, fix: 1, in: 2 })).toBe("Acertar 1");
    expect(portalTabText({ ...zero, total: 3, open: 1, waiting: 1, in: 1 })).toBe(
      "Todos com convite",
    );
    expect(portalTabText(zero)).toBe("Ninguém");
  });

  it("cada situação tem um grupo: conferir, convidar ou acertar antes", () => {
    expect((["unverified", "ready", "expired"] as const).map(portalGroup)).toEqual([
      "verify",
      "invite",
      "invite",
    ]);
    expect(
      (["no_email", "same_email", "no_guardian", "inactive", "self"] as const).map(portalGroup),
    ).toEqual(["fix", "fix", "fix", "fix", "fix"]);
    expect((["waiting", "open", "in"] as const).map(portalGroup)).toEqual([
      "waiting",
      "open",
      "in",
    ]);
  });
});

describe("o que vai para o navegador", () => {
  it("só estes campos: nada de telefone, nascimento, conta ou turma", () => {
    const c = card([child("Theo", [guardian("mae")])]);
    expect(Object.keys(c).sort()).toEqual([
      "children",
      "email",
      "formerId",
      "id",
      "invitationId",
      "key",
      "kind",
      "label",
      "name",
      "notes",
      "person",
      "relation",
      "situation",
      "verified",
    ]);
    expect(Object.keys(c.children[0]!).sort()).toEqual(["id", "name", "relationship", "verified"]);
  });

  it("os vínculos conferidos da pessoa, também o de quem não está no cartão, e nenhum de outra", () => {
    const link = (guardianId: string, id: string, name: string) => ({ guardianId, id, name });
    const students = [child("Theo", [guardian("mae", { verified: true })])];
    const verified = [
      link("mae", "s-theo", "Theo"),
      link("vizinha", "s-lia", "Lia"),
      link("mae", "s-beto", "Beto Cancelado"),
    ];
    const [mae] = portalPeople({ students, invitations: [], verified }, DONO, NOW);
    expect(toPortalCard(mae!, TZ, NOW).verified).toEqual([
      { id: "s-beto", name: "Beto Cancelado" },
      { id: "s-theo", name: "Theo" },
    ]);
  });

  it("o e-mail de quem ainda não entrou, também com o convite aberto, e nunca o da criança", () => {
    const mae = (over: Partial<Guardian> = {}) => guardian("mae", { verified: true, ...over });
    expect(card([child("Theo", [mae()])]).email).toBe("mae@exemplo.test");
    // Foi para ele que o link saiu: sem ele à vista, ninguém percebe que está errado.
    expect(card([child("Theo", [mae()])], [invite("guardian", "mae")]).email).toBe(
      "mae@exemplo.test",
    );
    expect(card([child("Theo", [mae({ profileId: "conta" })])]).email).toBeNull();
    expect(card([child("Theo", [], { email: "theo@exemplo.test" })]).email).toBeNull();
  });

  it("o responsável conferido e sem convite diz as duas coisas; o adulto não é conferido", () => {
    const mae = child("Theo", [guardian("mae", { verified: true })]);
    const expired = { expiresAt: NOW.toISOString() };
    expect(card([mae]).label).toBe("Conferido, sem convite");
    expect(card([mae], [invite("guardian", "mae", expired)]).label).toBe(
      "Conferido, convite vencido",
    );
    expect(card([adult("Rita")]).label).toBe("Sem convite");
    expect(card([adult("Rita")], [invite("student", "Rita", expired)]).label).toBe(
      "Convite vencido",
    );
  });

  it("convite aberto: desde quando e até quando, no fuso da academia", () => {
    const open = card([adult("Rita")], [invite("student", "Rita")]);
    expect(open.label).toBe("Criado em 22/02, vale até 01/03, 19:41");
    expect(open.invitationId).toBe("convite-Rita");
    const manaus = toPortalCard(
      people([adult("Rita")], [invite("student", "Rita")])[0]!,
      "America/Manaus",
      NOW,
    );
    expect(manaus.label).toBe("Criado em 22/02, vale até 01/03, 18:41");
  });

  it("o convite que ainda vale vai no cartão, também com um irmão por conferir: desfazer o derruba", () => {
    const mae = (verified: boolean) => guardian("mae", { verified });
    const siblings = [child("Nina Sá", [mae(true)]), child("Theo Sá", [mae(false)])];
    const both = card(siblings, [invite("guardian", "mae")]);
    expect([both.situation, both.invitationId]).toEqual(["unverified", "convite-mae"]);
    const expired = invite("guardian", "mae", { expiresAt: NOW.toISOString() });
    expect(card(siblings, [expired]).invitationId).toBeNull();
    expect(card(siblings).invitationId).toBeNull();
  });
});

describe("onde se conserta", () => {
  const back = portalInvitesPath("academia", INFANTIL);
  const fix = (students: PortalStudentSource[]) => portalFixLink(card(students), "academia", back);

  it("o responsável volta para a tela, na mesma turma; o adulto e a criança vão para a ficha", () => {
    expect(fix([child("Theo", [guardian("mae", { email: null })])])).toEqual({
      href: `/app/academia/guardians/mae/edit?from=${encodeURIComponent(back)}`,
      label: "Preencher o e-mail",
    });
    expect(fix([adult("rita", { email: null })])).toEqual({
      href: "/app/academia/students/rita/edit",
      label: "Preencher o e-mail",
    });
    const same = { email: "familia@exemplo.test" };
    expect(fix([adult("rita", same), adult("paulo", same)])).toEqual({
      href: "/app/academia/students/paulo/edit",
      label: "Corrigir o e-mail",
    });
    expect(fix([child("theo", [])])).toEqual({
      href: "/app/academia/students/theo",
      label: "Abrir a ficha",
    });
    expect(fix([child("otto", [guardian("mae")], { stage: "new" })])).toEqual({
      href: "/app/academia/students/otto#status",
      label: "Abrir a ficha",
    });
    expect(fix([adult("rita")])).toBeNull();
  });

  it("o e-mail se troca no mesmo lugar, tenha ou não o que impeça o convite", () => {
    const mae = card([child("Theo", [guardian("mae", { verified: true })])]);
    expect(portalEmailHref(mae, "academia", back)).toBe(
      `/app/academia/guardians/mae/edit?from=${encodeURIComponent(back)}`,
    );
    expect(portalEmailHref(card([adult("rita")]), "academia", back)).toBe(
      "/app/academia/students/rita/edit",
    );
  });

  it("'É você' por engano tem saída: corrigir o e-mail da ficha", () => {
    const meu = { email: DONO.email.toLowerCase() };
    const label = "Não é você? Corrigir o e-mail";
    expect(fix([adult("rita", meu)])).toEqual({
      href: "/app/academia/students/rita/edit",
      label,
    });
    expect(fix([child("Theo", [guardian("carla", meu)])])).toEqual({
      href: `/app/academia/guardians/carla/edit?from=${encodeURIComponent(back)}`,
      label,
    });
  });
});

describe("a volta para o cartão de quem espera, que aparece em todas as turmas", () => {
  it("a turma aberta, se a pessoa é de lá; senão, a primeira dela", () => {
    const tab = (classIds: string[], open: string | undefined, listed = true) =>
      portalTabOf({ classIds, listed }, open);
    expect(tab([INFANTIL], ADULTO)).toBe(INFANTIL);
    expect(tab([ADULTO, INFANTIL], INFANTIL)).toBe(INFANTIL);
    expect(tab([], ADULTO)).toBe(NO_CLASS);
    expect(tab([INFANTIL], undefined)).toBe(INFANTIL);
    // O filho parou: ela só aparece enquanto espera, e nenhuma turma tem o cartão dela.
    expect(tab([], ADULTO, false)).toBe(ADULTO);
  });
});

describe("30 convites por hora", () => {
  it("a hora é a cheia, e o texto sai no fuso da academia", () => {
    const { start, end } = inviteHour(NOW);
    expect([start.toISOString(), end.toISOString()]).toEqual([
      "2027-02-22T22:00:00.000Z",
      "2027-02-22T23:00:00.000Z",
    ]);
    expect(inviteLimitText(8, TZ, NOW)).toBe("Ainda dá para criar 22 convites até as 20:00.");
    expect(inviteLimitText(29, "America/Manaus", NOW)).toBe(
      "Ainda dá para criar 1 convite até as 19:00.",
    );
    const reached =
      "A academia já criou 30 convites nesta hora, o limite. Dá para criar mais a partir das 20:00.";
    expect(inviteLimitReachedText(TZ, NOW)).toBe(reached);
    expect(inviteLimitText(30, TZ, NOW)).toBe(`${reached} Confirmar vínculo continua funcionando.`);
    expect(inviteLimitText(31, TZ, NOW)).toBe(inviteLimitText(30, TZ, NOW));
    expect(inviteLimitReachedText(TZ, new Date("2027-02-23T03:30:00Z"))).toContain(
      "a partir da 01:00.",
    );
  });

  it("trocar um link deixa uma vaga de folga: com a última, o de antes poderia cair sem outro no lugar", () => {
    expect(inviteReplaceBlock(28, TZ, NOW)).toBeNull();
    expect(inviteReplaceBlock(29, TZ, NOW)).toBe(
      "Nesta hora só cabe mais 1 convite. Se outra pessoa o usar no mesmo instante, este link cai sem outro no lugar. Dá para trocar a partir das 20:00.",
    );
    expect(inviteReplaceBlock(30, TZ, NOW)).toBe(inviteLimitReachedText(TZ, NOW));
  });

  it("é o limite do banco: o mesmo balde e a mesma janela nos convites do portal e da equipe", () => {
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const calls = readdirSync(dir).flatMap((file) => [
      ...readFileSync(path.join(dir, file), "utf8").matchAll(
        /consume_rate_limit\('invitation', p_academy_id, (\d+), interval '([^']+)'\)/g,
      ),
    ]);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(new Set(calls.map((m) => `${m[1]} por ${m[2]}`))).toEqual(
      new Set([`${INVITES_PER_HOUR} por 1 hour`]),
    );
  });
});

it("quem não quer mensagens: combinar por onde, porque o link não dá para ditar", () => {
  const note = (optedOut: boolean, phone: string | null = "21999990000") =>
    inviteContactNote({ phone, optedOut }, phone !== null && !optedOut);
  expect(note(true)).toBe(
    "Pediu para não receber mensagens. Combine com a pessoa por onde mandar o link.",
  );
  expect(note(false)).toBeNull();
  expect(note(false, null)).toContain("Sem telefone no cadastro");
});

it("nomes em português: vírgula e 'e'", () => {
  expect(listNames(["Theo", "Nina", "Davi"])).toBe("Theo, Nina e Davi");
});
