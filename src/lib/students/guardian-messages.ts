import { formatPhoneBR, nameKey, withBrazilCode } from "./domain";

// Quem ficou vinculado, na resposta de "Cadastrar e vincular". O banco usa a ficha que a academia já
// tem com o mesmo e-mail e não repete o responsável que o aluno já tem com o mesmo nome. Nos dois
// casos, o que a pessoa digitou diferente não é gravado, e a tela precisa dizer.

/** O passo que falta para o menor que entrou inativo (minorCanActivate). */
export const ACTIVATE_HINT = "Agora mude o status do aluno para Ativo.";

/** O e-mail digitado é de um responsável que este aluno já tem, com outro nome. */
export const EMAIL_ALREADY_LINKED_MESSAGE =
  "Este e-mail já é de um responsável deste aluno. Para cadastrar outra pessoa, use outro e-mail ou deixe só o telefone.";

/**
 * Menor que não pode ficar ativo. O professor e o financeiro não vinculam: para eles, o texto diz quem
 * vincula, e não um passo que a tela não oferece. `linked`: quem já está na ficha, sem a marca de responsável legal.
 */
export function noLegalGuardianMessage(canLink: boolean, linked: readonly string[] = []): string {
  if (linked.length > 0) {
    const one = linked.length === 1;
    const who = `Menor de 18 anos: ${new Intl.ListFormat("pt-BR").format(linked)} já ${one ? "está" : "estão"} na ficha, mas sem a marca de responsável legal.`;
    return canLink
      ? `${who} ${one ? "Se é quem" : "Em quem"} decide pelo aluno, toque em Mudar parentesco, marque “É responsável legal pelo aluno” e salve. Depois, mude o status para Ativo.`
      : `${who} O aluno só fica ativo depois que o dono ou um administrador puser a marca.`;
  }
  const next = canLink
    ? "Para ele ficar ativo, vincule o responsável legal e depois mude o status para Ativo."
    : "Ele só fica ativo depois que o dono ou um administrador vincular o responsável legal.";
  return `Menor de 18 anos sem responsável legal. ${next}`;
}

/** O e-mail digitado na edição já é de outra ficha: a mesma regra do cadastro. */
export function emailTakenMessage(owner: string, canLink: boolean): string {
  const same = canLink
    ? "vincule essa ficha ao aluno"
    : "peça ao dono ou a um administrador para vincular essa ficha ao aluno";
  return `Este e-mail já é de outro responsável da academia: ${owner}. Se for a mesma pessoa, ${same}. Se não for, use outro e-mail ou deixe só o telefone.`;
}

/** O que foi digitado e a ficha com o mesmo e-mail não tem igual: "nome", "telefone" ou os dois. */
export function lostFields(
  typed: { fullName: string; phone: string },
  record: { fullName: string; phone: string | null },
): ("nome" | "telefone")[] {
  const lost: ("nome" | "telefone")[] = [];
  if (nameKey(typed.fullName) !== nameKey(record.fullName)) lost.push("nome");
  if (
    typed.phone !== "" &&
    record.phone !== null &&
    withBrazilCode(typed.phone) !== withBrazilCode(record.phone)
  )
    lost.push("telefone");
  return lost;
}

/** "O nome e o telefone digitados não foram salvos." */
export function notSavedText(lost: ("nome" | "telefone")[], tense: "were" | "willBe"): string {
  const many = lost.length > 1;
  const what = `O ${lost.join(" e o ")} ${many ? "digitados" : "digitado"}`;
  if (tense === "were") return `${what} não ${many ? "foram salvos" : "foi salvo"}.`;
  return `${what} não ${many ? "serão salvos" : "será salvo"}.`;
}

export function guardianLinkedMessage(
  typed: { fullName: string; phone: string },
  linked: { fullName: string; phone: string | null; isNew: boolean },
  wasLinked: boolean,
): string {
  if (wasLinked)
    return `${linked.fullName} já é responsável deste aluno: nada foi criado nem mudado. Se for outra pessoa com o mesmo nome, complete o nome para diferenciar e cadastre de novo.`;
  if (linked.isNew) return "Responsável cadastrado e vinculado.";

  const lost = lostFields(typed, linked);
  const reused = `Este e-mail já era de ${linked.fullName}: vinculamos essa ficha, sem criar outra.`;
  if (lost.length === 0) return reused;
  const next = lost.includes("nome")
    ? "Se for outra pessoa, desvincule e cadastre com outro e-mail ou só com o telefone."
    : `A ficha continua com ${formatPhoneBR(linked.phone)}: para trocar, toque em Editar.`;
  return `${reused} ${notSavedText(lost, "were")} ${next}`;
}
