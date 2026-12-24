import { isMinor, nameKey } from "@/lib/students/domain";

// Sprint 11a — várias fotos de uma vez. Aqui se decide só de quem a foto PARECE ser, pelo nome do
// arquivo. Nada de olhar a imagem: reconhecer rosto seria dado biométrico, e de menores. Quem confirma é
// a pessoa, com a foto e o nome lado a lado, e o banco confere tudo de novo no envio.

/** Quantos arquivos a tela aceita por vez: ficam todos na memória do navegador, já reduzidos. */
export const PHOTO_BATCH_MAX = 200;

/** A foto chegou por outro caminho depois de a tela abrir, ou a resposta de um envio se perdeu. */
export const PHOTO_ALREADY_THERE_MESSAGE = "Este aluno já está com foto. Nada foi trocado.";

/** A sessão acabou no meio do lote: a tela para e guarda as fotos até a pessoa entrar de novo. */
export const PHOTO_SESSION_ENDED_MESSAGE =
  "Sua sessão terminou. Entre de novo em outra aba e volte aqui: as fotos continuam nesta tela.";

/** Quantos alunos a busca de uma linha mostra. */
export const PHOTO_BATCH_SUGGESTIONS = 6;

/** Um aluno que pode receber foto, com o mínimo que a tela precisa. */
export type PhotoTarget = {
  id: string;
  fullName: string;
  registrationNumber: number;
  hasPhoto: boolean;
  /** Menor sem responsável legal: o banco recusa a foto (minor_photo_requires_guardian). */
  needsGuardian: boolean;
};

export type PhotoMatch =
  /** Um aluno só, pelo nome inteiro ou pelo número da matrícula. */
  | { kind: "matched"; studentId: string; by: "name" | "registration" }
  /** Mais de um aluno possível, ou nome incompleto: a pessoa escolhe. */
  | { kind: "suggested"; studentIds: string[] }
  | { kind: "none" };

/** O banco devolve a data de nascimento; para o navegador vai só a consequência dela. */
export function photoNeedsGuardian(
  student: { birthDate: string; hasLegalGuardian: boolean },
  today: string,
): boolean {
  return isMinor(student.birthDate, today) && !student.hasLegalGuardian;
}

/**
 * "C:\fotos\Ana_Souza (1).JPG" → "ana souza". Sai a pasta, a extensão e a marca de cópia que o Windows, o
 * Android e o WhatsApp põem no fim; traço, sublinhado e ponto viram espaço.
 */
export function photoFileKey(fileName: string): string {
  const base = fileName.slice(Math.max(fileName.lastIndexOf("/"), fileName.lastIndexOf("\\")) + 1);
  return separated(
    base
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/\s*\(\d{1,3}\)\s*$/, "")
      .replace(/\s*-\s*c[oó]pia\s*$/i, ""),
  );
}

/** Os mesmos separadores nos dois lados, e sem apóstrofo: "Ana-Clara D'Ávila" é "ana_clara_davila". */
const separated = (text: string) =>
  nameKey(
    nameKey(text)
      .replace(/'/g, "")
      .replace(/[-_.,]+/g, " "),
  );

/** Índice dos alunos, montado uma vez para o lote inteiro. */
export function photoMatcher(targets: readonly PhotoTarget[]): (fileName: string) => PhotoMatch {
  const byName = new Map<string, string[]>();
  const byNumber = new Map<number, string>();
  const words = targets.map((t) => ({
    id: t.id,
    words: new Set(separated(t.fullName).split(" ")),
  }));
  for (const target of targets) {
    const key = separated(target.fullName);
    byName.set(key, [...(byName.get(key) ?? []), target.id]);
    byNumber.set(target.registrationNumber, target.id);
  }

  return (fileName) => {
    const key = photoFileKey(fileName);
    // Só o número. Com sete dígitos ou mais é a data ou o contador da câmera, não a matrícula.
    if (/^\d{1,6}$/.test(key)) {
      const id = byNumber.get(Number(key));
      return id ? { kind: "matched", studentId: id, by: "registration" } : { kind: "none" };
    }
    const exact = byName.get(key) ?? [];
    if (exact.length === 1) return { kind: "matched", studentId: exact[0]!, by: "name" };
    if (exact.length > 1) return { kind: "suggested", studentIds: exact };

    // "0042 Ana Souza": o número e o nome precisam apontar para a mesma pessoa.
    const numbered =
      /^(?<number>\d{1,6}) (?<name>\D+)$/.exec(key) ??
      /^(?<name>\D+) (?<number>\d{1,6})$/.exec(key);
    if (numbered?.groups) {
      const id = byNumber.get(Number(numbered.groups.number));
      if (id && byName.get(numbered.groups.name!.trim())?.includes(id))
        return { kind: "matched", studentId: id, by: "registration" };
    }

    // Nome incompleto ("Ana Souza" para Ana Maria Souza): nunca liga sozinho, só sugere.
    const asked = key.split(" ").filter((word) => word.length > 1 && !/^\d+$/.test(word));
    if (asked.length === 0) return { kind: "none" };
    const similar = words.filter((t) => asked.every((word) => t.words.has(word))).map((t) => t.id);
    return similar.length > 0 ? { kind: "suggested", studentIds: similar } : { kind: "none" };
  };
}

/** Busca da linha: por pedaços do nome ou pela matrícula. */
export function searchPhotoTargets(targets: readonly PhotoTarget[], query: string): PhotoTarget[] {
  const key = separated(query);
  if (!key) return [];
  const number = /^\d{1,6}$/.test(key) ? Number(key) : null;
  const parts = key.split(" ");
  return targets
    .filter((t) =>
      number !== null
        ? t.registrationNumber === number
        : parts.every((part) => separated(t.fullName).includes(part)),
    )
    .slice(0, PHOTO_BATCH_SUGGESTIONS);
}

/** O que a linha espera da pessoa, antes de enviar. */
export type PhotoRowIssue = "choose" | "repeated" | "guardian" | "has_photo" | null;

/**
 * Por que cada linha não vai (null = vai). Duas fotos para o mesmo aluno param as duas: a tela não sabe
 * qual é a boa. `sent` são os alunos que já receberam foto neste lote.
 */
export function photoRowIssues(
  rows: readonly { studentId: string | null; replace: boolean }[],
  targets: ReadonlyMap<string, PhotoTarget>,
  sent: ReadonlySet<string> = new Set(),
): PhotoRowIssue[] {
  const uses = new Map<string, number>();
  for (const { studentId } of rows)
    if (studentId) uses.set(studentId, (uses.get(studentId) ?? 0) + 1);
  return rows.map(({ studentId, replace }) => {
    const target = studentId ? targets.get(studentId) : undefined;
    if (!target) return "choose";
    if (uses.get(target.id)! > 1 || sent.has(target.id)) return "repeated";
    if (target.needsGuardian) return "guardian";
    if (target.hasPhoto && !replace) return "has_photo";
    return null;
  });
}
