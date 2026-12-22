import Link from "next/link";

import {
  ATTENDANCE_STATUS_STYLE,
  AttendanceStatusBadge,
} from "@/components/classes/attendance-status-badge";
import type { AttendanceStatus } from "@/lib/classes/domain";
import { formatTimeRange } from "@/lib/classes/format";
import { rollPath } from "@/lib/classes/paths";
import { STUDENT_RECENT_ATTENDANCE, type StudentAttendance } from "@/lib/data/attendance";
import { cn } from "@/lib/utils";

import {
  ATTENDANCE_PERIOD_LABEL,
  attendanceEmptyText,
  formatSessionDay,
  hasAttendanceMarks,
} from "./student-classes";

// Seção "Frequência" da ficha (Sprint 03). Só exibe: os dados vêm prontos de
// getStudentAttendance, que já corta o que o papel não vê. O financeiro recebe só o percentual
// (counts e recent null, D-S3-10); dono, admin e professor recebem também as contagens do período
// e as últimas aulas.

const COUNT_LABELS: { status: AttendanceStatus; label: string }[] = [
  { status: "present", label: "Presenças" },
  { status: "absent", label: "Faltas" },
  { status: "excused", label: "Justificadas" },
];

export function AttendanceSection({
  slug,
  attendance,
}: {
  slug: string;
  attendance: StudentAttendance;
}) {
  const { rate, counts, recent } = attendance;
  // O período da frequência termina hoje (no fuso da academia).
  const today = attendance.range.to;

  return (
    <div className="grid gap-5">
      {rate !== null ? (
        <div className="grid gap-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-bold tabular-nums">{rate}%</span>
            <span className="text-muted-foreground">{ATTENDANCE_PERIOD_LABEL}</span>
          </p>
          <p className="text-muted-foreground text-sm">
            Falta justificada não pesa na frequência. Só contam as aulas com a chamada fechada.
          </p>
        </div>
      ) : (
        <p className="font-semibold">{attendanceEmptyText(counts)}</p>
      )}

      {counts && hasAttendanceMarks(counts) ? (
        // Celular: uma linha por contagem (rótulo e número). A partir de sm: três blocos lado a lado.
        <dl className="grid gap-2 sm:grid-cols-3">
          {COUNT_LABELS.map(({ status, label }) => {
            const { icon: Icon, tone } = ATTENDANCE_STATUS_STYLE[status];
            return (
              <div
                key={status}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 sm:flex-col sm:items-start sm:justify-start sm:gap-0.5"
              >
                <dt className="flex items-center gap-1.5 text-sm">
                  <Icon className={cn("size-4 shrink-0", tone)} aria-hidden />
                  {label}
                </dt>
                <dd className="text-xl font-bold tabular-nums">{counts[status]}</dd>
              </div>
            );
          })}
        </dl>
      ) : null}

      {recent ? (
        <div className="grid gap-3">
          <h3 className="text-base">Últimas aulas</h3>
          {recent.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma aula registrada ainda.</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-lg border">
              {recent.map((item) => (
                <li key={item.sessionId}>
                  {/* A linha inteira abre a chamada daquela aula (só leitura quando o prazo acabou). */}
                  <Link
                    href={rollPath(slug, item.sessionId)}
                    className="hover:bg-muted/60 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3"
                  >
                    <span className="min-w-0 flex-1 basis-44">
                      <span className="block font-semibold tabular-nums">
                        <time dateTime={item.sessionDate}>
                          {formatSessionDay(item.sessionDate, today)}
                        </time>
                        ,{" "}
                        {/* O horário não quebra no travessão ("22:55–" numa linha, "23:55" na outra). */}
                        <span className="whitespace-nowrap">
                          {formatTimeRange(item.startTime, item.endTime)}
                        </span>
                      </span>
                      <span className="text-muted-foreground block text-sm wrap-anywhere">
                        {item.className}
                      </span>
                    </span>
                    <AttendanceStatusBadge status={item.status} dropIn={item.dropIn} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {recent.length >= STUDENT_RECENT_ATTENDANCE ? (
            <p className="text-muted-foreground text-xs">
              Mostrando as {STUDENT_RECENT_ATTENDANCE} aulas mais recentes.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
