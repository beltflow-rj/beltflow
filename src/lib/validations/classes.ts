import { z } from "zod";

import {
  ATTENDANCE_STATUSES,
  CLASS_AUDIENCES,
  isCalendarDate,
  isWeekday,
  WEEKDAY_LABELS,
} from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";

// Schemas de turmas, grade semanal, matrícula na turma, aulas e chamada, compartilhados pelo
// cliente (React Hook Form) e pelo servidor (Server Actions). Toda regra que o banco confere
// (CHECK, enum ou RPC de supabase/migrations/20261220000100_classes_attendance.sql) aparece aqui
// com mensagem própria, para o usuário nunca cair no erro genérico. Formulários mandam texto
// (formValues troca campo ausente por ""); as listas (grade e chamada) chegam como array ou como
// o mesmo array em JSON, num campo oculto do formulário.

/** Limites dos CHECKs e das RPCs. A tela usa os mesmos números nos atributos min, max e maxLength. */
export const CLASS_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  ageMin: 0,
  ageMax: 99,
  capacityMin: 1,
  capacityMax: 500,
  durationMin: 15,
  durationMax: 300,
  schedulesMax: 28,
  attendanceEntriesMax: 300,
  cancelReasonMin: 3,
  cancelReasonMax: 300,
} as const;

const L = CLASS_LIMITS;

/** Mensagem da RPC (src/lib/errors.ts): o formulário e o banco dizem a mesma coisa. */
const dbMessage = (key: string) => translateDbError({ message: key });

// ---------------------------------------------------------------- peças

/**
 * Inteiro de formulário (texto só com dígitos) ou de JSON (número). Vazio vira null; texto que
 * não é inteiro ("1e1", "2.5", "-1", "abc") vira NaN, para a regra seguinte recusar.
 */
function toWholeNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  const text = value.trim();
  if (text === "") return null;
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
}

function inRange(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

/** Inteiro obrigatório de min a max, com uma mensagem só para vazio e para fora da faixa. */
function wholeNumber(min: number, max: number, message: string) {
  return z
    .union([z.string(), z.number()], { error: message })
    .transform((value) => toWholeNumber(value) ?? Number.NaN)
    .refine((value) => inRange(value, min, max), { error: message });
}

/** Inteiro opcional de min a max; vazio vira null. */
function optionalWholeNumber(min: number, max: number, message: string) {
  return z
    .union([z.string(), z.number(), z.null()], { error: message })
    .optional()
    .transform(toWholeNumber)
    .refine((value) => value === null || inRange(value, min, max), { error: message });
}

const uuid = (message: string) => z.uuid({ error: message });

/**
 * Turma escolhida num select: vazio é "Escolha a turma." (a pessoa não escolheu), o resto que
 * não é um id é "Turma inválida." (valor adulterado).
 */
const classIdSchema = z.uuid({
  error: (issue) => (issue.input === "" ? "Escolha a turma." : "Turma inválida."),
});

/** Id opcional: vazio (formulário) ou null viram null. */
function optionalUuid(message: string) {
  return z
    .union([z.uuid({ error: message }), z.literal(""), z.null()], { error: message })
    .optional()
    .transform((value) => value || null);
}

/**
 * Horário que não é HH:MM de 00:00 a 23:59. O campo é o seletor de horário do navegador, que só
 * deixa escolher horas válidas: isto só aparece com valor adulterado, e não fala em formato.
 */
const TIME_MESSAGE = "Horário inválido.";
/** Linha da grade sem horário escolhido. */
const TIME_REQUIRED_MESSAGE = "Informe o horário de início.";

/** HH:MM de 00:00 a 23:59. Aceita os segundos zerados que o Postgres e alguns navegadores mandam. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;

/** Horário obrigatório, devolvido sempre como "HH:MM" (o formato que as RPCs esperam). */
const timeOfDay = z
  .string({ error: TIME_REQUIRED_MESSAGE })
  .trim()
  .refine((value) => TIME_PATTERN.test(value), {
    error: (issue) => (issue.input === "" ? TIME_REQUIRED_MESSAGE : TIME_MESSAGE),
  })
  .transform((value) => value.slice(0, 5));

/** Horário opcional: vazio vira null (quem exige, como a aula extra, diz o que falta). */
const optionalTimeOfDay = z
  .union([z.string(), z.null()], { error: TIME_MESSAGE })
  .optional()
  .transform((value) => (value ?? "").trim())
  .refine((value) => value === "" || TIME_PATTERN.test(value), { error: TIME_MESSAGE })
  .transform((value) => (value === "" ? null : value.slice(0, 5)));

/** Menor data de aula aceita (open_session recusa datas anteriores, e as infinitas, com invalid_session). */
export const MIN_SESSION_DATE = "2000-01-01";

/**
 * AAAA-MM-DD que existe no calendário (a mesma regra das datas do cadastro de alunos), de
 * MIN_SESSION_DATE em diante. O Zod 4 roda os dois refinamentos: o segundo só olha datas válidas,
 * para não somar mensagens.
 */
const sessionDate = z
  .string({ error: "Informe a data da aula." })
  .refine(isCalendarDate, {
    error: (issue) => (issue.input === "" ? "Informe a data da aula." : "Data inválida."),
  })
  .refine((value) => !isCalendarDate(value) || value >= MIN_SESSION_DATE, {
    error: `Confira o ano. A data da aula precisa ser de ${MIN_SESSION_DATE.slice(0, 4)} em diante.`,
  });

/**
 * O formulário manda a lista em JSON num campo oculto; o React Hook Form manda o próprio array.
 * Texto que não é uma lista em JSON vira null, e o schema da lista recusa com a mensagem dela
 * (no Zod 4, as regras de tamanho do array também mediriam o texto e somariam mensagens).
 * Vazio nunca vira lista vazia: a grade vazia apagaria todos os horários da turma em save_class.
 */
function parseJsonList(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "string" ? null : parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- turma e grade

const DURATION_MESSAGE = `Informe a duração, de ${L.durationMin} a ${L.durationMax} minutos.`;
const SCHEDULE_MESSAGE = dbMessage("invalid_schedule");

/** Um horário da grade semanal (class_schedules), no horário local da academia. */
export const scheduleSchema = z.object(
  {
    weekday: wholeNumber(0, 6, "Escolha o dia da semana."),
    startsAt: timeOfDay,
    durationMinutes: wholeNumber(L.durationMin, L.durationMax, DURATION_MESSAGE),
  },
  { error: SCHEDULE_MESSAGE },
);

/** Grade inteira: de 0 a 28 horários, sem repetir dia e horário (save_class, invalid_schedule). */
export const schedulesSchema = z.preprocess(
  parseJsonList,
  z
    .array(scheduleSchema, { error: SCHEDULE_MESSAGE })
    .max(L.schedulesMax, { error: `A grade pode ter até ${L.schedulesMax} horários.` })
    .superRefine((schedules, ctx) => {
      // unique (class_id, weekday, starts_at). Só compara horários válidos, para não somar mensagens.
      const seen = new Set<string>();
      schedules.forEach((slot, index) => {
        if (!isWeekday(slot.weekday) || typeof slot.startsAt !== "string") return;
        if (!TIME_PATTERN.test(slot.startsAt)) return;
        const key = `${slot.weekday} ${slot.startsAt.slice(0, 5)}`;
        if (!seen.has(key)) {
          seen.add(key);
          return;
        }
        ctx.addIssue({
          code: "custom",
          path: [index, "startsAt"],
          message: `${WEEKDAY_LABELS[slot.weekday]} às ${slot.startsAt.slice(0, 5)} aparece duas vezes na grade. Remova a repetição.`,
        });
      });
    }),
);

const NAME_MESSAGE = `Informe o nome da turma (pelo menos ${L.nameMin} caracteres).`;

/** Turma (save_class). Idades, professor padrão e capacidade são opcionais: vazio vira null. */
export const classSchema = z
  .object({
    // CHECK classes_name_length: char_length(btrim(name)). O Zod conta caracteres como o Postgres.
    name: z
      .string({ error: NAME_MESSAGE })
      .trim()
      .min(L.nameMin, { error: NAME_MESSAGE })
      .max(L.nameMax, { error: `Nome muito longo (até ${L.nameMax} caracteres).` }),
    audience: z.enum(CLASS_AUDIENCES, { error: "Escolha o público da turma." }),
    minAge: optionalWholeNumber(
      L.ageMin,
      L.ageMax,
      `Idade mínima de ${L.ageMin} a ${L.ageMax} anos.`,
    ),
    maxAge: optionalWholeNumber(
      L.ageMin,
      L.ageMax,
      `Idade máxima de ${L.ageMin} a ${L.ageMax} anos.`,
    ),
    defaultInstructorId: optionalUuid("Professor inválido."),
    // Só informativa (D-S3-8): nada bloqueia a lotação.
    capacity: optionalWholeNumber(
      L.capacityMin,
      L.capacityMax,
      `Capacidade de ${L.capacityMin} a ${L.capacityMax} alunos.`,
    ),
    schedules: schedulesSchema,
  })
  .superRefine((d, ctx) => {
    // CHECK classes_age_order. O Zod 4 roda este refinamento mesmo com outros campos inválidos:
    // só compara idades válidas, para não somar mensagens.
    const valid = (age: unknown): age is number => inRange(age, L.ageMin, L.ageMax);
    if (valid(d.minAge) && valid(d.maxAge) && d.minAge > d.maxAge) {
      ctx.addIssue({
        code: "custom",
        path: ["maxAge"],
        message: "A idade máxima não pode ser menor que a mínima.",
      });
    }
  });

export type ClassInput = z.input<typeof classSchema>;
export type ClassData = z.output<typeof classSchema>;
export type ScheduleData = z.output<typeof scheduleSchema>;

// ---------------------------------------------------------------- matrícula na turma

/** enroll_student e unenroll_student. A faixa etária só gera aviso (D-S3-6), não entra aqui. */
export const enrollmentSchema = z.object({
  classId: classIdSchema,
  studentId: uuid("Aluno inválido."),
});

/**
 * Matricular (enroll_student). "A partir de" é opcional: vazio vale hoje. Data anterior a hoje só
 * para dono e admin, até ENROLLMENT_BACKDATE_DAYS dias (Sprint 10c, D-10c-1). Quem confere o
 * prazo, o papel, a matrícula do aluno na academia e a sobreposição é a RPC (o schema não sabe que
 * dia é hoje no fuso da academia).
 */
export const enrollStudentSchema = enrollmentSchema.extend({
  startsOn: z
    .union([z.string().refine(isCalendarDate, { error: "Data inválida." }), z.literal("")])
    .optional(),
});

// ---------------------------------------------------------------- aulas

/**
 * Abrir a chamada (open_session). Com horário da grade, a RPC usa a hora e a duração dele e
 * ignora startTime e durationMinutes. Sem horário da grade (aula extra), os dois são
 * obrigatórios. "Aula futura" depende do "hoje" no fuso da academia: quem confere é a RPC
 * (session_in_future), e a tela pode comparar sessionDate com o todayIn do servidor.
 */
export const openSessionSchema = z
  .object({
    classId: classIdSchema,
    scheduleId: optionalUuid("Horário da grade inválido."),
    sessionDate,
    startTime: optionalTimeOfDay,
    durationMinutes: optionalWholeNumber(L.durationMin, L.durationMax, DURATION_MESSAGE),
  })
  .superRefine((d, ctx) => {
    if (d.scheduleId !== null) return;
    // Campo inválido não chega aqui como null: a mensagem dele já basta.
    if (d.startTime === null) {
      ctx.addIssue({
        code: "custom",
        path: ["startTime"],
        message: "Informe o horário da aula extra.",
      });
    }
    if (d.durationMinutes === null) {
      ctx.addIssue({
        code: "custom",
        path: ["durationMinutes"],
        message: `Informe a duração da aula extra, de ${L.durationMin} a ${L.durationMax} minutos.`,
      });
    }
  });

export type OpenSessionData = z.output<typeof openSessionSchema>;

/** Motivo obrigatório do cancelamento (CHECK class_sessions_cancel_reason_length). */
const cancelReason = z
  .string({ error: "Informe o motivo do cancelamento." })
  .trim()
  .min(L.cancelReasonMin, { error: dbMessage("reason_required") })
  .max(L.cancelReasonMax, { error: `Motivo muito longo (até ${L.cancelReasonMax} caracteres).` });

/** Cancelar a aula (cancel_session). */
export const cancelSessionSchema = z.object({
  sessionId: uuid("Aula inválida."),
  reason: cancelReason,
});

/** "Não houve aula" num horário da grade sem chamada: open_session e, logo depois, cancel_session. */
export const skipMissedRollSchema = z.object({
  classId: classIdSchema,
  scheduleId: uuid("Horário da grade inválido."),
  sessionDate,
  reason: cancelReason,
});

/** Trocar o professor da aula (set_session_instructor). Vazio tira o professor (null). */
export const sessionInstructorSchema = z.object({
  sessionId: uuid("Aula inválida."),
  instructorId: optionalUuid("Professor inválido."),
});

// ---------------------------------------------------------------- chamada

const ATTENDANCE_MESSAGE = dbMessage("invalid_attendance");

/** Uma marcação: presente, falta, justificada, ou null para desmarcar (apaga o registro). */
/** Maior número de sequência aceito (o padrão da RPC: até 15 dígitos, sem zero à esquerda). */
export const ATTENDANCE_SEQ_MAX = 999_999_999_999_999;

/**
 * Uma marcação. `tabId` e `seq` (defesa contra a inversão, migration 20261222000100) vêm juntos
 * ou não vêm: a aba da chamada manda o id dela e um número que só cresce, e o banco ignora uma
 * marcação mais velha da mesma aba que chegue depois.
 */
export const attendanceEntrySchema = z
  .object(
    {
      studentId: uuid("Aluno inválido."),
      status: z.enum(ATTENDANCE_STATUSES, { error: "Marcação inválida." }).nullable(),
      tabId: uuid("Aba inválida.").optional(),
      seq: z
        .number({ error: ATTENDANCE_MESSAGE })
        .int({ error: ATTENDANCE_MESSAGE })
        .min(1, { error: ATTENDANCE_MESSAGE })
        .max(ATTENDANCE_SEQ_MAX, { error: ATTENDANCE_MESSAGE })
        .optional(),
    },
    { error: ATTENDANCE_MESSAGE },
  )
  .refine((e) => (e.tabId === undefined) === (e.seq === undefined), {
    error: ATTENDANCE_MESSAGE,
  });

/** Marcações de um envio (record_attendance): de 1 a 300, cada aluno uma vez só. */
export const attendanceEntriesSchema = z.preprocess(
  parseJsonList,
  z
    .array(attendanceEntrySchema, { error: ATTENDANCE_MESSAGE })
    .min(1, { error: "Marque pelo menos um aluno." })
    .max(L.attendanceEntriesMax, {
      error: `Registre até ${L.attendanceEntriesMax} alunos por vez.`,
    })
    .superRefine((entries, ctx) => {
      // PK (session_id, student_id): o mesmo aluno duas vezes no envio é recusado pela RPC
      // (invalid_attendance). Só compara ids válidos, sem diferenciar maiúsculas (como o uuid).
      const seen = new Set<string>();
      entries.forEach((entry, index) => {
        if (!z.uuid().safeParse(entry.studentId).success) return;
        const id = entry.studentId.toLowerCase();
        if (!seen.has(id)) {
          seen.add(id);
          return;
        }
        ctx.addIssue({
          code: "custom",
          path: [index, "studentId"],
          message: "O mesmo aluno aparece duas vezes na chamada.",
        });
      });
    }),
);

export const recordAttendanceSchema = z.object({
  sessionId: uuid("Aula inválida."),
  entries: attendanceEntriesSchema,
});

export type AttendanceEntry = z.output<typeof attendanceEntrySchema>;
