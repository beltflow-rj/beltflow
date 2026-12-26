import type { PlanBrief } from "@/components/finance/student/view";
import { competenceMonth, formatCompetence } from "@/lib/finance/domain";
import { financePath } from "@/lib/finance/paths";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import {
  formatDateBR,
  type GuardianRelationship,
  isMinor,
  RELATIONSHIP_LABELS,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";
import type { EnrollmentRequested } from "@/lib/students/enrollment";

// Os cartões do alto da ficha (Sprint 17, parte A): "Aluno cadastrado", no dia do cadastro, "Está como Experimental" e
// o do Ativo a quem falta turma ou plano. A conta é feita no servidor, já pelo papel: para o navegador só vão as frases, e a do professor não
// diz se há plano. O que não carregou nunca vira "falta".

/** Uma frase, com o lugar de resolver como link. */
export type SummaryText = (string | { href: string; label: string })[];
/** `fact`: o que sobra na academia suspensa, sem o passo que ela não deixa dar. */
export type SummaryLine = { text: SummaryText; fact: string | null };

/** O que não carregou. */
type Loaded<T> = { ok: true; value: T } | { ok: false };

export type SummaryStudent = {
  slug: string;
  role: AcademyRole;
  today: string;
  status: StudentStatus;
  birthDate: string;
  guardians: readonly {
    fullName: string;
    relationship: GuardianRelationship;
    isLegal: boolean;
  }[];
  /** As matrículas abertas. A turma arquivada continua aberta, mas não tem chamada. */
  classes: Loaded<readonly { className: string; startsOn: string; classArchived: boolean }[]>;
  /** Em quantas turmas ele já entrou, contando as que deixou. Sem isto, valem as abertas. */
  joined?: Loaded<number>;
  /** null para quem não vê dinheiro. */
  plan: Loaded<PlanBrief | null>;
};

export type EnrollmentSummary = {
  entered: string[];
  /** O pedido que não entrou. */
  failed: SummaryLine[];
  /** De quem se matriculou, sem repetir o de cima, e o contato da criança que o professor cadastrou sem responsável. */
  missing: SummaryLine[];
  /** O que não deu para ler, e com quem é a mensalidade. */
  notes: SummaryLine[];
  /** Nada falta, e deu para conferir tudo. */
  complete: boolean;
  /** Quando sai a primeira mensalidade. */
  next: SummaryLine | null;
  /** "Cadastrar outro aluno": a mãe com dois filhos. */
  another: string;
};

export type ExperimentalSummary = {
  fact: string;
  /** Os passos que faltam, cada um com o lugar dele. */
  steps: { href: string; label: string }[];
  /** Quem não resolve sozinho lê com quem falar. */
  ask: SummaryText | null;
  notes: SummaryLine[];
};

/** O aluno Ativo a quem falta turma ou plano. */
export type ActiveSummary = { missing: SummaryLine[]; notes: SummaryLine[] };

const AT = {
  guardians: "#responsaveis",
  classes: "#turmas",
  finance: "#mensalidades",
  status: "#status",
} as const;

const fact = (text: string): SummaryLine => ({ text: [text], fact: text });
const step = (text: SummaryText, sentence: string | null = null): SummaryLine => ({
  text,
  fact: sentence,
});
const UNREAD_PLAN = fact("Não deu para conferir o plano agora. Recarregue a página.");
const UNREAD_CLASSES = fact("Não deu para conferir as turmas agora. Recarregue a página.");
const FINANCE_IS_WITH = step(["Mensalidade: é com o dono ou o financeiro."]);

/** Com quem é a mensalidade, para quem não a resolve. O professor lê sempre: a frase não diz se há plano. */
function planNote({ role, plan }: SummaryStudent): SummaryLine | null {
  if (!can.seeFinance(role)) return FINANCE_IS_WITH;
  if (!plan.ok) return UNREAD_PLAN;
  return !can.manageFinance(role) && plan.value?.withoutPlan ? FINANCE_IS_WITH : null;
}

function guardianText({ fullName, relationship, isLegal }: SummaryStudent["guardians"][number]) {
  const parts = [fullName, RELATIONSHIP_LABELS[relationship].toLowerCase()];
  if (isLegal && relationship !== "legal_guardian") parts.push("responsável legal");
  return parts.join(", ");
}

const needsLegalGuardian = ({ birthDate, today, guardians }: SummaryStudent) =>
  isMinor(birthDate, today) && !guardians.some((g) => g.isLegal);

/** Leu as turmas, e ele não está em nenhuma com chamada. */
const withoutClass = ({ classes }: SummaryStudent) =>
  classes.ok && classes.value.every((c) => c.classArchived);
const withoutPlan = ({ plan }: SummaryStudent) => plan.ok && plan.value?.withoutPlan === true;

const NO_CLASS = "Está sem turma.";
const NO_PLAN = "Está sem plano.";
const MISSING_CLASS = step(
  [{ href: AT.classes, label: "Turma" }, ". Sem ela, ele não aparece na chamada."],
  NO_CLASS,
);
const MISSING_PLAN = step(
  [{ href: AT.finance, label: "Plano" }, ". Sem ele, a mensalidade não sai."],
  NO_PLAN,
);

/**
 * Quais cartões a ficha mostra. O do cadastro sai só no dia em que ela nasceu, para quem cadastra. O de Experimental
 * não aparece junto com o de quem se matriculou, que já diz o que falta, nem o do Ativo (activeSummary) com ele.
 */
export function recordCards(
  student: { status: StudentStatus; archived: boolean; createdAt: string },
  asked: EnrollmentRequested | null,
  { canEdit, today, timeZone }: { canEdit: boolean; today: string; timeZone: string },
): { receipt: EnrollmentRequested | null; experimental: boolean; active: boolean } {
  if (student.archived) return { receipt: null, experimental: false, active: false };
  const bornToday = todayIn(timeZone, new Date(student.createdAt)) === today;
  const receipt = canEdit && bornToday ? asked : null;
  return {
    receipt,
    experimental: student.status === "experimental" && receipt?.situation !== "enrolled",
    active: student.status === "active" && receipt === null,
  };
}

/** O cartão "Aluno cadastrado": `asked` vem do endereço, e o resto, do banco, como está agora. */
export function enrollmentSummary(
  student: SummaryStudent,
  asked: EnrollmentRequested,
): EnrollmentSummary {
  const { slug, role, status, guardians, classes } = student;
  // Quem veio experimentar e virou Ativo no mesmo dia também se matriculou.
  const enrolled = asked.situation === "enrolled" || status === "active";
  const experimental = status === "experimental";
  const plan = student.plan.ok ? student.plan.value : null;
  const failed: SummaryLine[] = [];
  const missing: SummaryLine[] = [];

  const guardianLost = asked.guardian !== false && guardians.length === 0;
  if (guardianLost) {
    const stays = enrolled && experimental ? " Sem ele, o aluno continua Experimental." : "";
    failed.push(
      step(
        [
          "O responsável não entrou: cadastre em ",
          { href: AT.guardians, label: "Responsáveis" },
          `.${stays}`,
        ],
        `O responsável não entrou.${stays}`,
      ),
    );
  }
  if (asked.guardian === "kept" && !guardianLost)
    failed.push(
      step(
        [
          "O responsável da ficha não mudou: confira em ",
          { href: AT.guardians, label: "Responsáveis" },
          ".",
        ],
        "O responsável da ficha não mudou.",
      ),
    );
  // A turma que entrou e alguém tirou entrou: só o que ainda faltar vai em "Falta".
  const joined =
    student.joined ?? (classes.ok ? { ok: true, value: classes.value.length } : classes);
  const readClasses = classes.ok && joined.ok;
  const lost = readClasses ? asked.classes - joined.value : 0;
  if (lost > 0) {
    const [marked, rest] =
      lost === 1
        ? ["1 turma marcada", " não entrou. Ela pode ter sido arquivada ou retirada."]
        : [
            `${lost} turmas marcadas`,
            " não entraram. Elas podem ter sido arquivadas ou retiradas.",
          ];
    failed.push(step([{ href: AT.classes, label: marked }, rest], marked + rest));
  }
  const needsPlan = withoutPlan(student) && can.manageFinance(role);
  // O mesmo no plano que entrou e foi anulado.
  const planLost = asked.plan !== false && needsPlan && plan?.hadPlan === false;
  if (planLost)
    failed.push(
      step(
        [
          "O plano escolhido não entrou: ligue em ",
          { href: AT.finance, label: "Mensalidades" },
          ".",
        ],
        "O plano escolhido não entrou.",
      ),
    );

  if (asked.plan === "kept" && plan && !plan.withoutPlan && can.seeFinance(role))
    failed.push(
      step(
        [
          "O plano da ficha não mudou: confira em ",
          { href: AT.finance, label: "Mensalidades" },
          ".",
        ],
        "O plano da ficha não mudou.",
      ),
    );

  if (enrolled) {
    if (experimental && !needsLegalGuardian(student))
      missing.push(step(["Status: ", { href: AT.status, label: "mude para Ativo" }, "."]));
    else if (experimental && !guardianLost)
      missing.push(
        step([
          { href: AT.guardians, label: "Responsável legal" },
          ". Sem ele, o aluno continua Experimental.",
        ]),
      );
    if (readClasses && withoutClass(student) && lost <= 0) missing.push(MISSING_CLASS);
    if (needsPlan && !planLost) missing.push(MISSING_PLAN);
  }

  // O professor não cadastra o responsável, e a ficha ficava sem ninguém para quem ligar.
  else if (
    !can.linkGuardians(role) &&
    guardians.length === 0 &&
    isMinor(student.birthDate, student.today)
  )
    missing.push(
      step(
        [
          "Responsável. Passe ao mestre o nome e o telefone dele, para a academia ter a quem ligar.",
        ],
        "Está sem responsável.",
      ),
    );

  const notes = readClasses ? [] : [UNREAD_CLASSES];
  // Quem veio experimentar lê da mensalidade no outro cartão.
  const money = enrolled ? planNote(student) : null;
  if (money) notes.push(money);

  const due = can.manageFinance(role) && plan?.charges ? plan.firstDue : null;
  return {
    entered: [
      // Matriculado e ainda Experimental, o status está em "Falta" ou depende do responsável.
      ...(enrolled && experimental ? [] : [`Status: ${STUDENT_STATUS_LABELS[status]}`]),
      ...guardians.map((g) => `Responsável: ${guardianText(g)}`),
      ...(classes.ok
        ? classes.value.map((c) => `Turma: ${c.className}, desde ${formatDateBR(c.startsOn)}`)
        : []),
      ...(plan?.text ? [`Plano: ${plan.text}`] : []),
    ],
    failed,
    missing,
    notes,
    complete:
      enrolled &&
      !experimental &&
      failed.length === 0 &&
      missing.length === 0 &&
      notes.length === 0,
    next: due
      ? step([
          `A mensalidade de ${formatCompetence(due)} sai em `,
          { href: financePath(slug, competenceMonth(due)), label: "Gerar mensalidades" },
          ".",
        ])
      : null,
    another: `/app/${slug}/students/new`,
  };
}

function experimentalFact({ plan }: SummaryStudent): string {
  const brief = plan.ok ? plan.value : null;
  if (brief?.charges) return "Está como Experimental, mas tem plano: a mensalidade sai.";
  if (brief?.free)
    return `Está como Experimental, com ${brief.free === "scholarship" ? "bolsa" : "desconto total"}: não sai mensalidade.`;
  return "Está como Experimental.";
}

/** O cartão de quem está como Experimental: o que falta para ele entrar de vez, para quem está lendo. */
export function experimentalSummary(student: SummaryStudent): ExperimentalSummary {
  const { role } = student;
  const needsGuardian = needsLegalGuardian(student);
  const needsPlan = withoutPlan(student) && can.manageFinance(role);
  const steps: ExperimentalSummary["steps"] = [];
  let ask: SummaryText | null = null;

  if (!can.editStudents(role)) {
    ask = ["Avise o dono ou um administrador, que muda o status."];
    if (needsPlan)
      ask.push(" O plano você liga em ", { href: AT.finance, label: "Mensalidades" }, ".");
  } else if (needsGuardian && !can.linkGuardians(role)) {
    ask = ["Avise o dono ou um administrador, que vincula o responsável legal."];
    if (withoutClass(student))
      ask.push(" A turma você escolhe em ", { href: AT.classes, label: "Turmas" }, ".");
  } else {
    if (needsGuardian) steps.push({ href: AT.guardians, label: "Vincule o responsável legal" });
    steps.push({ href: AT.status, label: "Mude o status para Ativo" });
    if (withoutClass(student)) steps.push({ href: AT.classes, label: "Matricule em uma turma" });
    if (needsPlan) steps.push({ href: AT.finance, label: "Ligue um plano" });
  }
  const notes = can.manageEnrollments(role) && !student.classes.ok ? [UNREAD_CLASSES] : [];
  const money = planNote(student);
  if (money) notes.push(money);
  return { fact: experimentalFact(student), steps, ask, notes };
}

/**
 * O Ativo a quem falta turma ou plano: ele treina fora da chamada, ou sem mensalidade, e ninguém mais avisa. null:
 * nada falta. O professor lê só da turma, e a resposta dele é a mesma com e sem plano.
 */
export function activeSummary(student: SummaryStudent): ActiveSummary | null {
  const { role, classes, plan } = student;
  const missing: SummaryLine[] = [];
  if (withoutClass(student))
    missing.push(
      can.manageEnrollments(role)
        ? MISSING_CLASS
        : step(
            [
              "Turma. Sem ela, ele não aparece na chamada. Avise o dono, um administrador ou o professor.",
            ],
            NO_CLASS,
          ),
    );
  if (withoutPlan(student) && can.seeFinance(role))
    missing.push(
      can.manageFinance(role)
        ? MISSING_PLAN
        : step(["Plano. Sem ele, a mensalidade não sai. É com o dono ou o financeiro."], NO_PLAN),
    );
  if (missing.length === 0) return null;
  return {
    missing,
    notes: [
      ...(classes.ok ? [] : [UNREAD_CLASSES]),
      ...(can.seeFinance(role) && !plan.ok ? [UNREAD_PLAN] : []),
    ],
  };
}
