import {
  type GuardianRelationship,
  nameKey,
  RELATIONSHIP_LABELS,
  withBrazilCode,
} from "@/lib/students/domain";

// Sprint 16 — "Convidar para o portal": quem entra, em que pé está cada pessoa e o que a tela diz dela. Sem dependência
// de servidor: as mesmas regras valem na página, nas ações (que recusam o que a tela não ofereceria) e nos testes. Quem
// decide o acesso é o banco (verify_guardian_link, create_portal_invitation e accept_portal_invitation).

/** De quem é o cartão: o aluno adulto, o responsável legal ou a criança que ainda não tem um. */
export type PortalPersonKind = "student" | "guardian" | "child";

/** Um aluno menor que o responsável vê no portal depois da conferência. */
export type PortalChild = {
  id: string;
  name: string;
  relationship: GuardianRelationship;
  verified: boolean;
};

export type PortalSituation =
  /** Já entrou, e o vínculo com alguma criança espera a conferência. */
  | "waiting"
  /** Responsável por conferir: ainda sem convite nesta tela (D-S16-2). */
  | "unverified"
  /** Pode ser convidado: aluno adulto, ou responsável conferido. */
  | "ready"
  | "expired"
  | "open"
  | "in"
  | "no_email"
  | "same_email"
  | "no_guardian"
  /** Criança que a planilha trouxe inativa e já tem responsável legal: falta mudar o status dela. */
  | "inactive"
  /** O e-mail ou a conta é de quem está usando: outra pessoa confere e convida. */
  | "self";

export type PortalInvitation = {
  id: string;
  createdAt: string;
  expiresAt: string;
  /** Criado por quem está usando: o banco não deixa ninguém aceitar o convite que criou. */
  own: boolean;
};

/** Um vínculo conferido do responsável, pelo aluno. */
export type VerifiedLink = { id: string; name: string };

export type PortalPerson = {
  key: string;
  kind: PortalPersonKind;
  id: string;
  name: string;
  email: string | null;
  /** Todos os filhos menores, mesmo os de outra turma, cada um com as turmas dele. Vazio para o aluno. */
  children: (PortalChild & { classIds: string[] })[];
  /**
   * Os vínculos conferidos, também os que o cartão não mostra (aluno cancelado, arquivado ou adulto, e o vínculo sem a marca
   * de responsável legal): "Desfazer" volta atrás em todos (revoke_portal_access).
   */
  verified: VerifiedLink[];
  /** As turmas em que a pessoa aparece: as do aluno, ou as dos filhos que treinam. */
  classIds: string[];
  /** Conta nas turmas e no total. Sem isto, aparece só enquanto espera a conferência. */
  listed: boolean;
  situation: PortalSituation;
  hasAccount: boolean;
  invitation: PortalInvitation | null;
  /** Os outros do mesmo tipo com este e-mail: uma conta entra num cadastro só. */
  sameEmailAs: string[];
  /** Sem outro de agora com este e-mail, a ficha antiga que ainda tem a conta dele: o banco recusaria o aceite. */
  former: PortalFormer | null;
  /** O outro cadastro com este e-mail (aluno e responsável): a mesma conta abre os dois. */
  twin: { name: string; samePerson: boolean } | null;
  /** O outro cadastro com este nome e este telefone, e com outro e-mail: viram duas contas, e nenhuma vê os dois. */
  lookalike: { name: string; email: string | null } | null;
  /** Criança que a planilha trouxe inativa: vincular o responsável legal não muda o status dela. */
  inactive: boolean;
};

/** O aluno como a leitura traz: nem arquivado nem cancelado, com as turmas de agora e os responsáveis legais. */
export type PortalStudentSource = {
  id: string;
  name: string;
  minor: boolean;
  /**
   * Treina (experimental, ativo ou afastado); inativo desde o cadastro, como a planilha traz a criança sem responsável
   * legal; ou parou.
   */
  stage: "training" | "new" | "away";
  email: string | null;
  /** Só para achar a mesma pessoa em duas fichas: não vai para o cartão. O do responsável também. */
  phone: string | null;
  profileId: string | null;
  classIds: string[];
  guardians: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    profileId: string | null;
    relationship: GuardianRelationship;
    verified: boolean;
  }[];
};

/** Aluno cancelado ou arquivado com a conta ainda ligada. Não tem cartão. */
export type PortalFormer = { id: string; name: string; email: string | null; archived: boolean };

/** Convite sem aceite e sem revogação, inclusive o vencido. */
export type PortalInvitationSource = Omit<PortalInvitation, "own"> & {
  kind: "student" | "guardian";
  targetId: string;
  createdBy: string | null;
};

export type PortalViewer = { id: string; email: string };

const compareNames = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });

const byName = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  compareNames(a.name, b.name) || (a.id < b.id ? -1 : 1);

type Named = Pick<PortalPerson, "id" | "name" | "children">;

/** Quem está na porta do treino conhece a criança: o cartão do responsável segue o nome dela, e o do adulto, o dele. */
const byChild = (a: Named, b: Named) =>
  compareNames(a.children[0]?.name ?? a.name, b.children[0]?.name ?? b.name) || byName(a, b);

export const portalPersonKey = (kind: PortalPersonKind, id: string) => `${kind}:${id}`;

type Draft = Omit<
  PortalPerson,
  "key" | "verified" | "situation" | "invitation" | "sameEmailAs" | "former" | "twin" | "lookalike"
> & {
  phone: string | null;
  profileId: string | null;
  /** Na criança: já tem responsável legal. */
  guarded?: boolean;
};

function drafts(students: readonly PortalStudentSource[]): Draft[] {
  const people: Draft[] = [];
  const guardians = new Map<string, Draft>();
  for (const s of students) {
    const trains = s.stage === "training";
    const own = {
      id: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone,
      children: [],
      classIds: trains ? s.classIds : [],
      profileId: s.profileId,
      hasAccount: s.profileId !== null,
    };
    if (!s.minor) {
      people.push({ ...own, kind: "student", listed: trains, inactive: false });
      continue;
    }
    // Quem parou não é chamado de volta por esta tela. A criança que a planilha trouxe inativa fica nela até ser ativada:
    // sem o cartão, ela e o responsável recém-vinculado sumiam, como se a família estivesse resolvida.
    const guarded = s.guardians.length > 0;
    if (s.stage === "new" || (trains && !guarded))
      people.push({ ...own, kind: "child", listed: true, inactive: !trains, guarded });
    for (const g of s.guardians) {
      const person = guardians.get(g.id) ?? {
        kind: "guardian",
        id: g.id,
        name: g.name,
        email: g.email,
        phone: g.phone,
        children: [],
        classIds: [],
        listed: false,
        profileId: g.profileId,
        hasAccount: g.profileId !== null,
        inactive: false,
      };
      guardians.set(g.id, person);
      person.children.push({
        id: s.id,
        name: s.name,
        relationship: g.relationship,
        verified: g.verified,
        classIds: own.classIds,
      });
      if (trains) {
        person.listed = true;
        person.classIds = [...new Set([...person.classIds, ...s.classIds])];
      }
    }
  }
  for (const g of guardians.values()) people.push({ ...g, children: g.children.sort(byName) });
  return people.sort(byChild);
}

function situationOf(
  p: Draft & Pick<PortalPerson, "invitation" | "sameEmailAs" | "former">,
  mine: boolean,
  now: Date,
): PortalSituation {
  const pending = p.children.some((c) => !c.verified);
  if (p.kind === "child") return p.guarded ? "inactive" : "no_guardian";
  if (p.hasAccount) return !pending ? "in" : mine ? "self" : "waiting";
  if (!p.email) return "no_email";
  // Antes de "é você": com o e-mail de quem usa a tela em várias pessoas, o que falta é corrigir o e-mail.
  if (p.sameEmailAs.length > 0 || p.former) return "same_email";
  if (mine) return "self";
  // Conferir vem antes do convite aberto: quem entra sem a conferência não vê nada.
  if (pending) return "unverified";
  if (!p.invitation) return "ready";
  return Date.parse(p.invitation.expiresAt) <= now.getTime() ? "expired" : "open";
}

/**
 * Uma pessoa por cartão, na ordem do nome da criança: o aluno adulto, cada responsável legal de criança (irmãos no mesmo
 * cartão) e a criança sem responsável legal. A criança nunca aparece como quem falta entrar: ela não tem conta.
 */
export function portalPeople(
  source: {
    students: readonly PortalStudentSource[];
    invitations: readonly PortalInvitationSource[];
    former?: readonly PortalFormer[];
    /** Todos os vínculos conferidos da academia. */
    verified?: readonly (VerifiedLink & { guardianId: string })[];
  },
  viewer: PortalViewer,
  now: Date = new Date(),
): PortalPerson[] {
  const invitations = new Map(
    source.invitations.map(({ kind, targetId, id, createdAt, expiresAt, createdBy }) => [
      portalPersonKey(kind, targetId),
      { id, createdAt, expiresAt, own: createdBy === viewer.id },
    ]),
  );
  const all = drafts(source.students);
  const viewerEmail = viewer.email.trim().toLowerCase();
  // Quem divide o e-mail, por tipo. A criança fica de fora: o e-mail dela não entra no portal.
  const sharing = new Map<string, Draft[]>();
  for (const p of all) {
    if (!p.email || p.kind === "child") continue;
    const key = `${p.kind}:${p.email}`;
    sharing.set(key, [...(sharing.get(key) ?? []), p]);
  }
  // A mesma pessoa, quase sempre: o mesmo nome e o mesmo telefone, com o +55 escrito ou não.
  const contactKey = (kind: PortalPersonKind, p: Draft) =>
    `${kind}:${nameKey(p.name)}:${withBrazilCode(p.phone)}`;
  const contacts = new Map(
    all.filter((p) => p.phone && p.kind !== "child").map((p) => [contactKey(p.kind, p), p]),
  );
  return all.flatMap((draft) => {
    const { profileId, guarded, phone, ...p } = draft;
    const key = portalPersonKey(p.kind, p.id);
    const sameEmailAs = (sharing.get(`${p.kind}:${p.email}`) ?? [])
      .filter((other) => other.id !== p.id)
      .map((other) => other.name);
    const former =
      p.kind === "student" && p.email && sameEmailAs.length === 0
        ? (source.former?.find((f) => f.email === p.email) ?? null)
        : null;
    const otherKind = p.kind === "student" ? "guardian" : "student";
    const twin = p.kind === "child" ? undefined : sharing.get(`${otherKind}:${p.email}`)?.[0];
    const alike =
      p.kind === "child" || !phone || twin ? undefined : contacts.get(contactKey(otherKind, draft));
    const invitation = invitations.get(key) ?? null;
    const mine = profileId === viewer.id || (p.email !== null && p.email === viewerEmail);
    const situation = situationOf(
      { ...p, profileId, guarded, phone, invitation, sameEmailAs, former },
      mine,
      now,
    );
    if (!p.listed && situation !== "waiting") return [];
    return {
      ...p,
      key,
      verified: (source.verified ?? [])
        .filter((link) => link.guardianId === p.id)
        .map(({ id, name }) => ({ id, name }))
        .sort(byName),
      situation,
      invitation,
      sameEmailAs,
      former,
      twin: twin ? { name: twin.name, samePerson: nameKey(twin.name) === nameKey(p.name) } : null,
      lookalike: alike && alike.email !== p.email ? { name: alike.name, email: alike.email } : null,
    };
  });
}

// ---------------------------------------------------------------------------- grupos e contagens
/** O que falta: conferir ("verify"), convidar ("invite") ou resolver antes o que impede ("fix"). */
export type PortalGroup = "verify" | "invite" | "fix" | "waiting" | "open" | "in";

const GROUP_OF: Record<PortalSituation, PortalGroup> = {
  waiting: "waiting",
  unverified: "verify",
  ready: "invite",
  expired: "invite",
  no_email: "fix",
  same_email: "fix",
  no_guardian: "fix",
  inactive: "fix",
  self: "fix",
  open: "open",
  in: "in",
};

export const portalGroup = (situation: PortalSituation): PortalGroup => GROUP_OF[situation];

export type PortalCounts = Record<PortalGroup, number> & { total: number };

/** Do que ainda falta fazer ao que está pronto. */
const GROUPS: readonly PortalGroup[] = ["verify", "invite", "fix", "waiting", "open", "in"];

/** Quem treina e é responsável tem dois cartões e é uma pessoa só. */
const personOf = (p: PortalPerson): string =>
  p.twin?.samePerson ? `${p.email}:${nameKey(p.name)}` : p.key;

/**
 * Quantas pessoas, e não a soma das turmas: a mesma pessoa pode estar em duas. Quem tem dois cartões conta uma vez, no
 * que ainda falta dela.
 */
export function countPortalPeople(people: readonly PortalPerson[]): PortalCounts {
  const groups = new Map<string, PortalGroup>();
  for (const p of people) {
    if (!p.listed) continue;
    const who = personOf(p);
    const group = portalGroup(p.situation);
    const other = groups.get(who);
    if (!other || GROUPS.indexOf(group) < GROUPS.indexOf(other)) groups.set(who, group);
  }
  const counts = { total: groups.size, verify: 0, invite: 0, fix: 0, waiting: 0, open: 0, in: 0 };
  for (const group of groups.values()) counts[group]++;
  return counts;
}

/** Os dois passos que a pessoa dá nesta tela, com quantos faltam em cada um. */
const missing = (c: PortalCounts) =>
  [
    c.verify > 0 ? `conferir ${c.verify}` : null,
    c.invite > 0 ? `convidar ${c.invite}` : null,
  ].filter((part) => part !== null);

/**
 * "24 pessoas. 5 já entraram, 4 com convite aberto, 1 precisa de acerto. Falta conferir 9 e convidar 5." O que é zero
 * não aparece.
 */
export function portalSummary(c: PortalCounts): string {
  const others = [
    c.in > 0 ? `${c.in} já ${c.in === 1 ? "entrou" : "entraram"}` : null,
    c.waiting > 0
      ? `${c.waiting} ${c.waiting === 1 ? "entrou e espera" : "entraram e esperam"} você`
      : null,
    c.open > 0 ? `${c.open} com convite aberto` : null,
    c.fix > 0 ? `${c.fix} ${c.fix === 1 ? "precisa" : "precisam"} de acerto` : null,
  ].filter((part) => part !== null);
  const left = missing(c);
  return [
    c.total === 1 ? "1 pessoa" : `${c.total} pessoas`,
    ...(others.length > 0 ? [others.join(", ")] : []),
    ...(left.length > 0 ? [`Falta ${left.join(" e ")}`] : []),
  ]
    .map((sentence) => `${sentence}.`)
    .join(" ");
}

/** O que a pílula da turma diz dela: "Conferir 9, convidar 5". */
export function portalTabText(c: PortalCounts): string {
  const left = missing(c).join(", ");
  if (left) return left.charAt(0).toLocaleUpperCase("pt-BR") + left.slice(1);
  if (c.fix > 0) return `Acertar ${c.fix}`;
  return c.total > 0 ? "Todos com convite" : "Ninguém";
}

/** A pílula de quem não está em nenhuma turma. */
export const NO_CLASS = "none";

export type PortalTab = { id: string; name: string; counts: PortalCounts };

/** As pessoas da pílula. O filho que treina nesta turma vem antes do irmão de outra: é por ele que se procura aqui. */
export function portalPeopleIn(people: readonly PortalPerson[], tab: string): PortalPerson[] {
  const elsewhere = (c: PortalPerson["children"][number]) => (c.classIds.includes(tab) ? 0 : 1);
  return people
    .filter(
      (p) => p.listed && (tab === NO_CLASS ? p.classIds.length === 0 : p.classIds.includes(tab)),
    )
    .map((p) => ({ ...p, children: p.children.toSorted((a, b) => elsewhere(a) - elsewhere(b)) }))
    .sort(byChild);
}

/**
 * As pílulas: cada turma com alguém e, no fim, "Sem turma". `asked` é o que veio no endereço: a turma pedida aparece
 * mesmo vazia, porque pode ter esvaziado com a tela aberta. `selected` é ela ou, sem pedido que valha, a primeira com
 * alguém por conferir, convidar ou acertar; null sem ninguém na academia.
 */
export function portalTabs(
  people: readonly PortalPerson[],
  classes: readonly { id: string; name: string }[],
  asked?: string,
): { tabs: PortalTab[]; selected: PortalTab | null } {
  const tabs = [...classes, { id: NO_CLASS, name: "Sem turma" }]
    .map(({ id, name }) => ({
      id,
      name,
      counts: countPortalPeople(portalPeopleIn(people, id)),
    }))
    .filter((tab) => tab.counts.total > 0 || tab.id === asked);
  const selected =
    tabs.find((tab) => tab.id === asked) ??
    tabs.find(({ counts }) => counts.verify + counts.invite + counts.fix > 0) ??
    tabs[0] ??
    null;
  return { tabs, selected };
}

/**
 * A turma em que o cartão da pessoa está: a aberta, se for dela; senão, a primeira dela. Quem só aparece enquanto espera a
 * conferência não tem cartão em nenhuma, e fica com a aberta.
 */
export function portalTabOf(
  p: Pick<PortalPerson, "listed" | "classIds">,
  open: string | undefined,
): string | undefined {
  if (!p.listed) return open;
  const own = p.classIds.length > 0 ? p.classIds : [NO_CLASS];
  return own.find((id) => id === open) ?? own[0];
}

// ---------------------------------------------------------------------------- a conferência
export function listNames(names: readonly string[]): string {
  return new Intl.ListFormat("pt-BR").format(names);
}

/** Não dizem quem a pessoa é: "responsável legal" é o que a planilha grava quando não traz o parentesco. */
const VAGUE_RELATIONSHIPS: readonly GuardianRelationship[] = ["legal_guardian", "other"];

/** Partículas e o que vem depois do sobrenome: duas crianças com "da" ou "Filho" não são da mesma família por isso. */
const NOT_SURNAMES =
  /^(?:.|d[aeiou]s?|del|von|van|filh[oa]|net[oa]|j(?:unio)?r|sobrinh[oa]|segund[oa]|terceir[oa])$/;

/** Os sobrenomes, sem acento nem maiúscula: tudo depois do primeiro nome que começa com letra. */
function surnames(name: string): string[] {
  const [, ...rest] = nameKey(name)
    .split(/[\s-]+/)
    .filter((word) => /^\p{L}/u.test(word));
  return rest.map((word) => word.replace(/\.$/, "")).filter((word) => !NOT_SURNAMES.test(word));
}

/**
 * Por que a conferência é uma pergunta por criança; null quando elas vão juntas. Um e-mail repetido na planilha junta
 * duas famílias num responsável só, e um "sim" para as duas abriria o filho de outra. Vão juntas só com o mesmo
 * parentesco escrito ("responsável legal" não diz qual é) e com um sobrenome comum: a palavra que fecha o nome de uma e
 * está no de todas. Só no meio, ela pode ser o segundo nome (Ana Clara Souza e Maria Clara Lima).
 */
export type OneByOneReason = "relationship" | "unknown" | "surname";
export function oneByOneReason(
  children: readonly Pick<PortalChild, "name" | "relationship">[],
): OneByOneReason | null {
  const [first, ...others] = children;
  if (!first || others.length === 0) return null;
  if (others.some((c) => c.relationship !== first.relationship)) return "relationship";
  if (VAGUE_RELATIONSHIPS.includes(first.relationship)) return "unknown";
  const names = children.map((c) => surnames(c.name));
  const shared = names.some((own) => names.every((other) => other.includes(own.at(-1) ?? "")));
  return shared ? null : "surname";
}

const relationshipWord = (r: GuardianRelationship) =>
  r === "other" ? "outro parentesco" : RELATIONSHIP_LABELS[r].toLocaleLowerCase("pt-BR");

export type VerifyQuestion = {
  childIds: string[];
  relationship: GuardianRelationship;
  names: string;
  /** Com quem é a relação que a pessoa confere, para completar "a relação com …". */
  subject: string;
};

/** As perguntas que faltam: uma para os irmãos ou, se houver motivo (oneByOneReason), uma por criança, com o parentesco. */
export function verifyQuestions(children: readonly PortalChild[]): VerifyQuestion[] {
  const pending = children.filter((c) => !c.verified);
  const [first] = pending;
  if (!first) return [];
  if (oneByOneReason(children))
    return pending.map((c) => ({
      childIds: [c.id],
      relationship: c.relationship,
      names: c.name,
      subject: `${c.name} (${relationshipWord(c.relationship)})`,
    }));
  const names = listNames(pending.map((c) => c.name));
  return [
    {
      childIds: pending.map((c) => c.id),
      relationship: first.relationship,
      names,
      subject: names,
    },
  ];
}

/** O que dizer depois da conferência, com o passo que falta. `p` é a pessoa antes dela, e `asked`, os conferidos agora. */
export function verifiedText(
  p: Pick<PortalPerson, "name" | "hasAccount" | "invitation"> & {
    children: readonly PortalChild[];
  },
  asked: readonly Pick<PortalChild, "id">[],
  now: Date = new Date(),
): string {
  const justVerified = (c: PortalChild) => asked.some((a) => a.id === c.id);
  const left = p.children.filter((c) => !c.verified && !justVerified(c));
  if (left.length > 0)
    return `Vínculo com ${listNames(p.children.filter(justVerified).map((c) => c.name))} confirmado. Falta conferir ${listNames(left.map((c) => c.name))}.`;
  if (p.hasAccount)
    return `Vínculo confirmado. ${p.name} já vê ${listNames(p.children.map((c) => c.name))} no portal.`;
  if (p.invitation && Date.parse(p.invitation.expiresAt) > now.getTime())
    return "Vínculo confirmado. O convite que já estava aberto continua valendo.";
  return "Vínculo confirmado. Já dá para criar o convite.";
}

// ---------------------------------------------------------------------------- textos do cartão
const RELATIONSHIP_OF: Record<GuardianRelationship, string> = {
  mother: "Mãe de",
  father: "Pai de",
  legal_guardian: "Responsável legal de",
  grandparent: "Avó ou avô de",
  other: "Outro parentesco com",
};

/** "Aluno", ou "Mãe de Theo e Nina". Com parentescos diferentes, uma linha para cada um. */
export function relationLines(p: Pick<PortalPerson, "kind" | "children">): string[] {
  if (p.kind === "student") return ["Aluno"];
  if (p.kind === "child") return ["Aluno menor de 18 anos"];
  const groups = new Map<GuardianRelationship, string[]>();
  for (const c of p.children)
    groups.set(c.relationship, [...(groups.get(c.relationship) ?? []), c.name]);
  return [...groups].map(([r, names]) => `${RELATIONSHIP_OF[r]} ${listNames(names)}`);
}

/** Um instante no fuso da academia, só com as partes pedidas: "22/02", "19:41" ou "01/03, 19:41". */
function at(iso: string | Date, timeZone: string, parts: "day" | "time" | "both"): string {
  const day = { day: "2-digit", month: "2-digit" } as const;
  const time = { hour: "2-digit", minute: "2-digit" } as const;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    ...(parts === "time" ? null : day),
    ...(parts === "day" ? null : time),
  }).format(new Date(iso));
}

/** "01/03, 19:41": até quando o convite vale. */
export const portalValidUntil = (expiresAt: string, timeZone: string) =>
  at(expiresAt, timeZone, "both");

/** "Criado em 22/02, vale até 01/03, 19:41". */
export function openInvitationText(invitation: PortalInvitation, timeZone: string): string {
  return `Criado em ${at(invitation.createdAt, timeZone, "day")}, vale até ${portalValidUntil(invitation.expiresAt, timeZone)}`;
}

/** A etiqueta do cartão. */
export function portalLabel(
  p: Pick<PortalPerson, "kind" | "situation" | "invitation" | "sameEmailAs" | "former">,
  timeZone: string,
): string {
  // O responsável só chega a estas duas situações depois de conferido, e o cartão diz isso.
  const verified = p.kind === "guardian";
  switch (p.situation) {
    case "waiting":
      return "Entrou, falta conferir";
    case "unverified":
      return "Falta conferir";
    case "ready":
      return verified ? "Conferido, sem convite" : "Sem convite";
    case "expired":
      return verified ? "Conferido, convite vencido" : "Convite vencido";
    case "open":
      return p.invitation ? openInvitationText(p.invitation, timeZone) : "Convite aberto";
    case "in":
      return "Já entrou";
    case "no_email":
      return "Sem e-mail";
    case "same_email": {
      if (p.former)
        return `Mesmo e-mail de ${p.former.name} (ficha ${p.former.archived ? "arquivada" : "cancelada"})`;
      const [first, ...others] = p.sameEmailAs;
      return `Mesmo e-mail de ${first}${others.length > 0 ? ` e mais ${others.length}` : ""}`;
    }
    case "no_guardian":
      return "Falta o responsável legal";
    case "inactive":
      return "Falta ativar o aluno";
    case "self":
      return "É você";
  }
}

function selfNote(p: PortalPerson, now: Date): string {
  const other = "Outra pessoa, dono ou administrador, precisa";
  if (p.hasAccount) return `Você já entrou. ${other} conferir o vínculo.`;
  if (p.children.some((c) => !c.verified)) return `${other} conferir e convidar.`;
  if (p.invitation && Date.parse(p.invitation.expiresAt) > now.getTime())
    return p.invitation.own
      ? `Você mesmo criou este convite, e ele não funciona para você. ${other} criar outro.`
      : "O convite para você já está aberto: use o link que recebeu.";
  return `${other} convidar.`;
}

/** As frases de apoio do cartão: por que não dá para seguir, e o que o e-mail repetido quer dizer. */
export function portalNotes(p: PortalPerson, now: Date = new Date()): string[] {
  const notes: string[] = [];
  if (p.situation === "self") notes.push(selfNote(p, now));
  if (p.situation === "same_email")
    notes.push(
      p.former
        ? "Aquela ficha ainda tem a conta do portal com este e-mail, e cada conta entra num cadastro só. Abra a ficha antiga e revogue o acesso: aí dá para convidar por aqui."
        : "No BeltFlow, cada e-mail é de uma pessoa só. Confira de quem é este e corrija o outro.",
    );
  if (p.situation === "no_guardian")
    notes.push(
      `Quem entra no portal é o responsável legal.${p.inactive ? " A criança está inativa. Depois de vincular o responsável, mude o status para Ativo na ficha." : ""}`,
    );
  if (p.situation === "inactive")
    notes.push(
      "O responsável legal já está vinculado, e a criança continua inativa. Mude o status para Ativo na ficha: aí quem entra no portal aparece aqui.",
    );
  const role = p.kind === "student" ? "responsável" : "aluno";
  if (p.twin && p.situation !== "in")
    notes.push(
      p.twin.samePerson
        ? `Também é ${role}: são dois convites, com a mesma conta.`
        : `O e-mail é o mesmo de ${p.twin.name} (${role}), e a mesma conta abre os dois cadastros. Confira se é a mesma pessoa.`,
    );
  // Também em quem já entrou: com duas contas, cada uma vê a metade, e a tela parecia pronta.
  if (p.lookalike)
    notes.push(
      `Parece ser a mesma pessoa que ${p.lookalike.name} (${role}), que está ${p.lookalike.email ? `com o e-mail ${p.lookalike.email}` : "sem e-mail"}. Para uma conta só ver os dois, o e-mail precisa ser o mesmo nas duas fichas.`,
    );
  return notes;
}

// ---------------------------------------------------------------------------- o cartão no navegador
/**
 * O que vai para o navegador, campo a campo: sem telefone e sem data de nascimento, e com o e-mail só de quem ainda não
 * entrou ou espera a conferência (é ele que se confere e se corrige). O da criança não vai: ela não entra no portal.
 */
export type PortalCard = {
  key: string;
  /** De quem é o cartão: igual nos dois de quem treina e é responsável (a chave de um deles). */
  person: string;
  kind: PortalPersonKind;
  id: string;
  name: string;
  situation: PortalSituation;
  label: string;
  relation: string[];
  email: string | null;
  children: PortalChild[];
  /** O que "Desfazer" volta atrás: também o vínculo com quem não está em `children`. */
  verified: VerifiedLink[];
  /** O convite que ainda dá para aceitar, também com um irmão por conferir. */
  invitationId: string | null;
  /** A ficha antiga em que se revoga o acesso, quando é ela que impede o convite. */
  formerId: string | null;
  notes: string[];
};

export function toPortalCard(
  p: PortalPerson,
  timeZone: string,
  now: Date = new Date(),
): PortalCard {
  return {
    key: p.key,
    person: p.key,
    kind: p.kind,
    id: p.id,
    name: p.name,
    situation: p.situation,
    label: portalLabel(p, timeZone),
    relation: relationLines(p),
    email: p.kind === "child" || p.situation === "in" ? null : p.email,
    children: p.children.map(({ id, name, relationship, verified }) => ({
      id,
      name,
      relationship,
      verified,
    })),
    verified: p.verified,
    invitationId:
      p.invitation && Date.parse(p.invitation.expiresAt) > now.getTime() ? p.invitation.id : null,
    formerId: p.situation === "same_email" ? (p.former?.id ?? null) : null,
    notes: portalNotes(p, now),
  };
}

/** Os cartões de uma turma, na ordem. */
export function toPortalCards(
  people: readonly PortalPerson[],
  timeZone: string,
  now: Date = new Date(),
): PortalCard[] {
  const first = new Map<string, string>();
  return people.map((p) => {
    const who = personOf(p);
    if (!first.has(who)) first.set(who, p.key);
    return { ...toPortalCard(p, timeZone, now), person: first.get(who) ?? p.key };
  });
}

// ---------------------------------------------------------------------------- o limite por hora
/** Convites por hora e por academia, somando os da equipe (private.consume_rate_limit, balde "invitation"). */
export const INVITES_PER_HOUR = 30;

const HOUR = 3_600_000;

/** A hora cheia que o banco conta (private.rate_limit_window): quando começou e quando o limite volta. */
export function inviteHour(now: Date): { start: Date; end: Date } {
  const start = Math.floor(now.getTime() / HOUR) * HOUR;
  return { start: new Date(start), end: new Date(start + HOUR) };
}

/** "as 20:00" ou "a 01:00", para completar "até" e "a partir d". */
function endOfHour(timeZone: string, now: Date): string {
  const time = at(inviteHour(now).end, timeZone, "time");
  return `${time.startsWith("01:") ? "a" : "as"} ${time}`;
}

export function inviteLimitReachedText(timeZone: string, now: Date = new Date()): string {
  return `A academia já criou ${INVITES_PER_HOUR} convites nesta hora, o limite. Dá para criar mais a partir d${endOfHour(timeZone, now)}.`;
}

/**
 * Por que não dá para trocar um link agora; null quando dá. O de antes cai primeiro, então a troca deixa uma vaga de
 * folga: com a última, duas pessoas no mesmo instante derrubariam dois links para criar um. A solução inteira é uma função
 * do banco que troque os dois na mesma transação.
 */
export function inviteReplaceBlock(
  used: number,
  timeZone: string,
  now: Date = new Date(),
): string | null {
  const left = INVITES_PER_HOUR - used;
  if (left > 1) return null;
  if (left <= 0) return inviteLimitReachedText(timeZone, now);
  return `Nesta hora só cabe mais 1 convite. Se outra pessoa o usar no mesmo instante, este link cai sem outro no lugar. Dá para trocar a partir d${endOfHour(timeZone, now)}.`;
}

/** Quantos ainda cabem na hora; no limite, a hora em que volta. */
export function inviteLimitText(used: number, timeZone: string, now: Date = new Date()): string {
  const left = INVITES_PER_HOUR - used;
  if (left <= 0)
    return `${inviteLimitReachedText(timeZone, now)} Confirmar vínculo continua funcionando.`;
  return `Ainda dá para criar ${left === 1 ? "1 convite" : `${left} convites`} até ${endOfHour(timeZone, now)}.`;
}

// ---------------------------------------------------------------------------- mandar o link
/** `optedOut`: "Não quer mensagens" no responsável ou em qualquer filho dele. */
export type InviteContact = { phone: string | null; optedOut: boolean };

/** Por que o cartão não abre o WhatsApp; null quando abre. */
export function inviteContactNote(contact: InviteContact, opensWhatsapp: boolean): string | null {
  if (contact.optedOut)
    return "Pediu para não receber mensagens. Combine com a pessoa por onde mandar o link.";
  if (opensWhatsapp) return null;
  const why = contact.phone
    ? "O telefone do cadastro não abre no WhatsApp"
    : "Sem telefone no cadastro";
  return `${why}: copie a mensagem e mande por onde preferir.`;
}

// ---------------------------------------------------------------------------- endereços
export const PORTAL_CLASS_PARAM = "class";

/** Alunos → Convidar para o portal. Com `tab` (a turma, ou NO_CLASS), abre nela. */
export const portalInvitesPath = (slug: string, tab?: string) =>
  `/app/${slug}/students/portal${tab ? `?${PORTAL_CLASS_PARAM}=${tab}` : ""}`;

/** O lugar do cartão na página: quem volta de preencher o e-mail cai nele. */
export const portalPersonAnchor = (kind: PortalPersonKind, id: string) => `${kind}-${id}`;

/** O que se resolve trocando o e-mail do cadastro. */
const EMAIL_FIXES: Partial<Record<PortalSituation, string>> = {
  no_email: "Preencher o e-mail",
  same_email: "Corrigir o e-mail",
  self: "Não é você? Corrigir o e-mail",
};

/** Onde se troca o e-mail: o responsável volta para a tela (`back`), e o aluno adulto cai na própria ficha. */
export const portalEmailHref = (p: Pick<PortalCard, "kind" | "id">, slug: string, back: string) =>
  p.kind === "guardian"
    ? `/app/${slug}/guardians/${p.id}/edit?from=${encodeURIComponent(back)}`
    : `/app/${slug}/students/${p.id}/edit`;

/** Onde se conserta o que impede o convite; null quando não é o cadastro. `back`: a tela, para voltar a ela. */
export function portalFixLink(
  p: Pick<PortalCard, "kind" | "id" | "situation" | "formerId">,
  slug: string,
  back: string,
): { href: string; label: string } | null {
  const student = `/app/${slug}/students/${p.id}`;
  if (p.situation === "no_guardian") return { href: student, label: "Abrir a ficha" };
  if (p.situation === "inactive") return { href: `${student}#status`, label: "Abrir a ficha" };
  if (p.formerId)
    return { href: `/app/${slug}/students/${p.formerId}#portal`, label: "Abrir a ficha antiga" };
  const label = EMAIL_FIXES[p.situation];
  return label ? { href: portalEmailHref(p, slug, back), label } : null;
}
