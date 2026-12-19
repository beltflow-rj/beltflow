import {
  BadgeCheck,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  Clock,
  Info,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import type { CurrentBelt, GraduationRecord } from "@/lib/data/graduation";
import { SITUATION_LABELS } from "@/lib/graduation/approval";
import {
  beltAndDegreeLabel,
  criterionText,
  type EligibilityRow,
  OFFICIAL_EXCEPTION_LABELS,
  reductionText,
  type Situation,
  stepLabel,
  WARNING_TEXT,
} from "@/lib/graduation/domain";
import type { OfficialException } from "@/lib/graduation/official-rules";
import { approveGraduationPath, confirmBeltPath } from "@/lib/graduation/paths";
import {
  durationText,
  fullMonthsBetween,
  GRADUATION_KIND_LABELS,
  SEAL_TEXT,
  TRACK_LABELS,
} from "@/lib/graduation/student-view";
import {
  BELT_LABELS,
  formatDateBR,
  formatDateTimeBR,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
} from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { CurrentBeltChip } from "./current-belt";
import { VoidGraduation } from "./void-graduation";

// Seção "Graduação" da ficha (Sprint 04), para dono, admin e professor. Só exibe o que o banco
// calculou (graduation_eligibility) e o histórico (graduations). O financeiro não recebe a seção.

const SITUATION_STYLE: Record<Situation, { icon: typeof CircleCheck; tone: string }> = {
  ready: { icon: CircleCheck, tone: "text-success" },
  near: { icon: Clock, tone: "text-info" },
  no_criterion: { icon: CircleDashed, tone: "text-muted-foreground" },
  not_yet: { icon: CircleSlash, tone: "text-muted-foreground" },
  registration_only: { icon: Info, tone: "text-info" },
  to_confirm: { icon: TriangleAlert, tone: "text-warning" },
  not_graduable: { icon: CircleSlash, tone: "text-muted-foreground" },
};

function SituationLabel({ situation }: { situation: Situation }) {
  const { icon: Icon, tone } = SITUATION_STYLE[situation];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
      <Icon className={cn("size-4 shrink-0", tone)} aria-hidden />
      {SITUATION_LABELS[situation]}
    </span>
  );
}

function Seal({ children }: { children: ReactNode }) {
  return (
    <span className="border-warning/50 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold">
      <ShieldAlert className="text-warning size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

function Step({ row }: { row: EligibilityRow }) {
  const lines = [
    ...row.criteria.map(criterionText).filter(Boolean),
    ...row.reductions.map(reductionText),
  ];
  const warnings = row.warnings.filter((w) => w !== "official_reduction");
  return (
    <li className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{stepLabel(row)}</p>
        <SituationLabel situation={row.situation} />
      </div>
      {lines.length > 0 ? (
        <ul className="text-muted-foreground grid list-disc gap-1 pl-5 text-sm">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {warnings.map((w) => (
        <p key={w} className="flex items-start gap-1.5 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          {WARNING_TEXT[w]}
        </p>
      ))}
    </li>
  );
}

function HistoryItem({
  record,
  timeZone,
  voidControl,
}: {
  record: GraduationRecord;
  timeZone: string;
  voidControl: ReactNode;
}) {
  const voided = record.voidedAt !== null;
  const exceptions = record.officialExceptions.filter(
    (e): e is OfficialException => e in OFFICIAL_EXCEPTION_LABELS,
  );
  return (
    <li className="grid gap-2 border-l-2 pl-3">
      <div className={cn("grid gap-1", voided && "text-muted-foreground line-through")}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <time dateTime={record.graduatedOn} className="font-semibold tabular-nums">
            {formatDateBR(record.graduatedOn)}
          </time>
          {record.belt ? <BeltChip belt={record.belt} degree={record.degree} /> : null}
          {record.track === "kids" ? (
            <span className="text-muted-foreground text-xs">{TRACK_LABELS.kids}</span>
          ) : null}
        </p>
        <p className="text-sm">{GRADUATION_KIND_LABELS[record.kind]}</p>
        <p className="text-muted-foreground text-xs wrap-anywhere">
          {record.kind === "starting_point" ? "Confirmada" : "Aprovada"} por {record.approverName} (
          {beltAndDegreeLabel(record.approverBelt, record.approverDegree)})
        </p>
      </div>
      {voided ? (
        <p className="flex items-start gap-1.5 text-sm wrap-anywhere">
          <CircleSlash className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Anulada
            {record.voiderName ? ` por ${record.voiderName}` : ""}
            {record.voidedAt ? `, ${formatDateTimeBR(record.voidedAt, timeZone)}` : ""}.
            {record.voidReason ? ` Motivo: ${record.voidReason}` : ""}
          </span>
        </p>
      ) : null}
      {!record.withinOfficial || !record.withinAcademy ? (
        <div className="flex flex-wrap gap-2">
          {!record.withinOfficial ? <Seal>{SEAL_TEXT.official}</Seal> : null}
          {!record.withinAcademy ? <Seal>{SEAL_TEXT.academy}</Seal> : null}
        </div>
      ) : null}
      {record.justification ? (
        <p className="text-sm wrap-anywhere">Justificativa: {record.justification}</p>
      ) : null}
      {exceptions.length > 0 ? (
        <p className="text-sm">
          Exceção oficial declarada:{" "}
          {exceptions.map((e) => OFFICIAL_EXCEPTION_LABELS[e]).join("; ")}.
        </p>
      ) : null}
      {record.priorKidsBelt ? (
        <p className="text-sm">Faixa infantil anterior: {BELT_LABELS[record.priorKidsBelt]}.</p>
      ) : null}
      {record.notes ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line">Observação: {record.notes}</p>
      ) : null}
      {voidControl}
    </li>
  );
}

export function GraduationSection({
  slug,
  studentId,
  status,
  rows,
  history,
  current,
  declaredBelt,
  declaredDegree,
  today,
  timeZone,
  canApprove,
  voidableId,
}: {
  slug: string;
  studentId: string;
  status: StudentStatus;
  rows: readonly EligibilityRow[];
  history: readonly GraduationRecord[];
  current: CurrentBelt | null;
  declaredBelt: EligibilityRow["declaredBelt"];
  declaredDegree: number | null;
  today: string;
  timeZone: string;
  /** Dono, ou professor com a marca (canApproveGraduation). */
  canApprove: boolean;
  /** A graduação que esta pessoa pode anular (a mais recente ativa, se canVoidGraduation). */
  voidableId: string | null;
}) {
  const first = rows[0];
  const situation = first?.situation;
  const toConfirm = situation === "to_confirm";
  const notGraduable = situation === "not_graduable";
  const steps = rows.filter(
    (r) => r.stepKind && r.stepKind !== "registration_only" && r.targetLevelId,
  );
  const registrationOnly = rows.find((r) => r.stepKind === "registration_only");
  const beltSince = first?.beltSince ?? null;

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <p className="text-muted-foreground text-sm">Faixa atual</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <CurrentBeltChip
            current={current}
            declaredBelt={declaredBelt}
            declaredDegree={declaredDegree}
          />
          {current && beltSince ? (
            <span className="text-muted-foreground text-sm">desde {formatDateBR(beltSince)}</span>
          ) : null}
          {current ? (
            <span className="text-muted-foreground text-xs">{TRACK_LABELS[current.track]}</span>
          ) : null}
        </div>
        {toConfirm ? <SituationLabel situation="to_confirm" /> : null}
      </div>

      {notGraduable ? (
        <p className="flex items-start gap-2 text-sm">
          <CircleSlash className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          Fora das listas de graduação: aluno {STUDENT_STATUS_LABELS[status].toLowerCase()}.
        </p>
      ) : null}

      {registrationOnly && beltSince ? (
        <div className="grid gap-1 rounded-lg border p-3 text-sm">
          <p>
            Na faixa há {durationText(fullMonthsBetween(beltSince, today))}. Idade no ano:{" "}
            {registrationOnly.yearAge}.
          </p>
          <p className="text-muted-foreground">
            Da preta em diante, o BeltFlow só registra: a federação confere os anos de atividade.
          </p>
        </div>
      ) : null}

      {steps.length > 0 ? (
        <div className="grid gap-3">
          <h3 className="text-base">Próximos passos</h3>
          <ul className="grid gap-3">
            {steps.map((row) => (
              <Step key={`${row.targetLevelId}-${row.targetDegree}`} row={row} />
            ))}
          </ul>
        </div>
      ) : null}

      {canApprove && !notGraduable ? (
        <div className="flex flex-wrap gap-3">
          {toConfirm ? (
            <Button asChild className="h-11 px-4">
              <Link href={confirmBeltPath(slug, studentId)}>
                <BadgeCheck aria-hidden />
                Confirmar faixa atual
              </Link>
            </Button>
          ) : current ? (
            <Button asChild className="h-11 px-4">
              <Link href={approveGraduationPath(slug, studentId)}>
                <BadgeCheck aria-hidden />
                Aprovar graduação
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3">
        <h3 className="text-base">Histórico</h3>
        {history.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma graduação registrada ainda.</p>
        ) : (
          <ol className="grid gap-4">
            {history.map((record) => (
              <HistoryItem
                key={record.id}
                record={record}
                timeZone={timeZone}
                voidControl={
                  record.id === voidableId ? (
                    <VoidGraduation
                      key={record.id}
                      slug={slug}
                      studentId={studentId}
                      graduationId={record.id}
                      label={`${formatDateBR(record.graduatedOn)}, ${
                        record.belt ? beltAndDegreeLabel(record.belt, record.degree) : ""
                      }`}
                    />
                  ) : null
                }
              />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
