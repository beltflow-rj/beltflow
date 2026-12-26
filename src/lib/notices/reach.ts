// Quem recebe os avisos no celular (Sprint 20b), a partir de notice_reach: uma linha por aluno e por quem lê por ele.

export type ReachRow = {
  student_id: string;
  student_name: string;
  /** Nulo quando ninguém lê por este aluno. */
  reader_name: string | null;
  relation: string | null;
  state: string;
};

export type MissingStudent = {
  id: string;
  name: string;
  /** O responsável que tem conta, quando é ele quem lê. */
  readers: string[];
};
export type Reach = {
  total: number;
  /** Alunos com pelo menos uma pessoa recebendo no celular. */
  reached: number;
  /** Alguém tem conta, e nenhum aparelho está ligado: falta o link do aplicativo. */
  withoutDevice: MissingStudent[];
  /** Ninguém tem conta: falta o convite do portal. */
  withoutAccount: MissingStudent[];
};

export function summarizeReach(rows: readonly ReachRow[]): Reach {
  const students = new Map<string, MissingStudent & { reached: boolean; account: boolean }>();
  for (const row of rows) {
    let student = students.get(row.student_id);
    if (!student) {
      student = {
        id: row.student_id,
        name: row.student_name,
        readers: [],
        reached: false,
        account: false,
      };
      students.set(row.student_id, student);
    }
    if (row.state === "app") student.reached = true;
    if (row.state !== "no_account") student.account = true;
    if (row.relation === "guardian" && row.reader_name) student.readers.push(row.reader_name);
  }
  const all = [...students.values()];
  const missing = (account: boolean) =>
    all
      .filter((s) => !s.reached && s.account === account)
      .map(({ id, name, readers }) => ({ id, name, readers }));
  return {
    total: all.length,
    reached: all.filter((s) => s.reached).length,
    withoutDevice: missing(true),
    withoutAccount: missing(false),
  };
}
