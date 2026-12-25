import { isMinor, nameKey, todayIn } from "@/lib/students/domain";

// O banco do cadastro na memória: as tabelas que enrollNewStudent lê e as funções que ela chama, escritas de novo a
// partir do SQL, com as recusas que contam aqui. Quem usa é students-enroll.test.ts. Dados inventados.

type Row = Record<string, unknown>;
type Refusal = { message: string; code?: string };
export type Rpc =
  | "create_student"
  | "convert_lead_to_student"
  | "create_and_link_guardian"
  | "link_guardian"
  | "change_student_status"
  | "enroll_student"
  | "subscribe_student";

const ZONE = "America/Sao_Paulo";

export function createWorld() {
  const tables: Record<string, Row[]> = {
    academy_settings: [],
    students: [],
    guardians: [],
    student_guardians: [],
    classes: [],
    class_enrollments: [],
    membership_plans: [],
    student_subscriptions: [],
    leads: [],
  };
  let ids = 0;
  const world = {
    tables,
    /** Quem está com a sessão aberta. */
    userId: "u-owner",
    /** As funções chamadas, na ordem, com os argumentos. */
    calls: [] as [Rpc, Row][],
    /** A recusa (ou a queda) da função, uma por vez. `when`: só com estes argumentos. */
    refuse: null as { rpc: Rpc; with: Refusal | "throw"; when?: (args: Row) => boolean } | null,
    /** Tabelas que não respondem à leitura. */
    down: [] as string[],
    id: (prefix: string) => `${prefix}-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    add(table: string, row: Row) {
      tables[table]!.push(row);
      return row;
    },
    client: { from: (table: string) => query(table), rpc },
  };
  const now = () => new Date().toISOString();
  const today = () => todayIn(ZONE);
  const find = (table: string, id: unknown) => tables[table]!.find((r) => r.id === id);

  function query(table: string) {
    const tests: ((row: Row) => boolean)[] = [];
    let newestFirst = false;
    const read = () => {
      if (world.down.includes(table))
        return { data: null, error: { message: "down" }, count: null };
      const rows = tables[table]!.filter((r) => tests.every((t) => t(r))).map((r) =>
        table === "students"
          ? {
              ...r,
              student_guardians: tables
                .student_guardians!.filter((l) => l.student_id === r.id)
                .map((l) => ({ ...l, guardians: find("guardians", l.guardian_id) })),
            }
          : r,
      );
      if (newestFirst)
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return { data: rows, error: null, count: rows.length };
    };
    const builder = {
      select: () => builder,
      eq: (key: string, value: unknown) => (tests.push((r) => r[key] === value), builder),
      is: (key: string, value: unknown) => (tests.push((r) => (r[key] ?? null) === value), builder),
      gt: (key: string, value: string) => (tests.push((r) => String(r[key]) > value), builder),
      in: (key: string, values: unknown[]) => (tests.push((r) => values.includes(r[key])), builder),
      order: (key: string, opts?: { ascending?: boolean }) => {
        if (key === "created_at" && opts?.ascending === false) newestFirst = true;
        return builder;
      },
      limit: () => builder,
      range: () => builder,
      maybeSingle: async () => {
        const { data, error } = read();
        return { data: data?.[0] ?? null, error };
      },
      then: (done: (answer: ReturnType<typeof read>) => unknown) =>
        Promise.resolve(read()).then(done),
    };
    return builder;
  }

  async function rpc(name: Rpc, args: Row) {
    world.calls.push([name, args]);
    const r = world.refuse;
    if (r?.rpc === name && (!r.when || r.when(args))) {
      if (r.with === "throw") throw new TypeError("fetch failed");
      return { data: null, error: r.with };
    }
    try {
      return { data: functions[name](args), error: null };
    } catch (error) {
      return { data: null, error: { message: (error as Error).message } };
    }
  }

  const raise = (key: string): never => {
    throw new Error(key);
  };
  const functions: Record<Rpc, (args: Row) => unknown> = {
    create_student(a) {
      if (a.p_status === "active" && isMinor(String(a.p_birth_date), today()))
        raise("minor_requires_guardian");
      return world.add("students", {
        id: world.id("22222222"),
        academy_id: a.p_academy_id,
        full_name: a.p_full_name,
        birth_date: a.p_birth_date,
        email: a.p_email || null,
        phone: a.p_phone || null,
        status: a.p_status,
        enrolled_on: a.p_enrolled_on ?? today(),
        declared_belt: a.p_declared_belt,
        declared_degree: a.p_declared_degree,
        registration_number: tables.students!.length + 1,
        archived_at: null,
        created_at: now(),
        created_by: world.userId,
      }).id;
    },
    create_and_link_guardian(a) {
      const student = find("students", a.p_student_id) ?? raise("not_found");
      const links = tables.student_guardians!.filter((l) => l.student_id === a.p_student_id);
      const same = links.find(
        (l) =>
          nameKey(String(find("guardians", l.guardian_id)!.full_name)) ===
          nameKey(String(a.p_full_name)),
      );
      if (same) return same.guardian_id;
      const owner = a.p_email
        ? tables.guardians!.find(
            (g) => g.academy_id === student!.academy_id && g.email === a.p_email,
          )
        : undefined;
      if (owner && links.some((l) => l.guardian_id === owner.id)) raise("already_linked");
      const guardian =
        owner ??
        world.add("guardians", {
          id: world.id("33333333"),
          academy_id: student!.academy_id,
          full_name: a.p_full_name,
          email: a.p_email || null,
          phone: a.p_phone || null,
        });
      world.add("student_guardians", {
        student_id: a.p_student_id,
        guardian_id: guardian.id,
        relationship: a.p_relationship,
        is_legal_guardian: a.p_is_legal,
      });
      return guardian.id;
    },
    link_guardian(a) {
      if (
        tables.student_guardians!.some(
          (l) => l.student_id === a.p_student_id && l.guardian_id === a.p_guardian_id,
        )
      )
        raise("already_linked");
      world.add("student_guardians", {
        student_id: a.p_student_id,
        guardian_id: a.p_guardian_id,
        relationship: a.p_relationship,
        is_legal_guardian: a.p_is_legal,
      });
      return null;
    },
    change_student_status(a) {
      const student = find("students", a.p_student_id) ?? raise("not_found");
      if (student!.status === a.p_to) raise("status_unchanged");
      const legal = tables.student_guardians!.some(
        (l) => l.student_id === a.p_student_id && l.is_legal_guardian,
      );
      if (a.p_to === "active" && isMinor(String(student!.birth_date), today()) && !legal)
        raise("minor_requires_guardian");
      student!.status = a.p_to;
      return null;
    },
    enroll_student(a) {
      if (find("classes", a.p_class_id)!.archived_at) raise("class_archived");
      const open = tables.class_enrollments!.some(
        (e) => e.class_id === a.p_class_id && e.student_id === a.p_student_id && !e.ends_on,
      );
      if (open) raise("already_enrolled");
      return world.add("class_enrollments", {
        id: world.id("55555555"),
        academy_id: find("students", a.p_student_id)!.academy_id,
        class_id: a.p_class_id,
        student_id: a.p_student_id,
        starts_on: a.p_starts_on ?? today(),
        ends_on: null,
      }).id;
    },
    subscribe_student(a) {
      if (find("membership_plans", a.p_plan_id)!.archived_at) raise("plan_archived");
      const open = tables.student_subscriptions!.some(
        (s) => s.student_id === a.p_student_id && !s.voided_at,
      );
      if (open) raise("subscription_overlap");
      return world.add("student_subscriptions", {
        id: world.id("66666666"),
        academy_id: find("students", a.p_student_id)!.academy_id,
        student_id: a.p_student_id,
        plan_id: a.p_plan_id,
        starts_on: a.p_starts_on,
        discount_kind: a.p_discount_kind,
        discount_value: a.p_discount_value,
        due_day: a.p_due_day,
        voided_at: null,
      }).id;
    },
    // Tudo ou nada: o aluno, o responsável, a situação e o fim do interessado.
    convert_lead_to_student(a) {
      const lead = find("leads", a.p_lead_id) ?? raise("not_found");
      if (lead!.stage === "converted") raise("lead_already_converted");
      if (lead!.for_minor && !a.p_guardian_full_name) raise("lead_conversion_guardian_required");
      const later =
        lead!.for_minor && a.p_status === "active" && isMinor(String(a.p_birth_date), today());
      if (later && a.p_guardian_is_legal === false) raise("minor_requires_guardian");
      const id = functions.create_student({
        ...a,
        p_academy_id: lead!.academy_id,
        p_status: later ? "experimental" : a.p_status,
      });
      if (lead!.for_minor)
        functions.create_and_link_guardian({
          p_student_id: id,
          p_full_name: a.p_guardian_full_name,
          p_email: a.p_guardian_email,
          p_phone: a.p_guardian_phone,
          p_relationship: a.p_guardian_relationship,
          p_is_legal: a.p_guardian_is_legal,
        });
      if (later) functions.change_student_status({ p_student_id: id, p_to: "active" });
      Object.assign(lead!, { stage: "converted", converted_student_id: id, full_name: null });
      return id;
    },
  };
  return world;
}
export type World = ReturnType<typeof createWorld>;
