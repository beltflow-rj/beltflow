import { BadgeCheck, CircleSlash } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  CertificateStep,
  RevokedCertificateLine,
} from "@/components/certificates/certificate-step";
import { certificatesOfGraduation, type StudentCertificates } from "@/components/certificates/view";
import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { requireAcademy } from "@/lib/data/academies";
import {
  type CurrentBelt,
  getDeclaredBeltDates,
  type GraduationRecord,
} from "@/lib/data/graduation";
import {
  beltAndDegreeLabel,
  type EligibilityRow,
  exceptionLabel,
  hasPartialData,
  noStepText,
  OFFICIAL_EXCEPTION_LABELS,
  stepLabel,
  stepWarnings,
} from "@/lib/graduation/domain";
import { rulesPathForTrack } from "@/lib/graduation/list-view";
import type { BeltColor, OfficialException } from "@/lib/graduation/official-rules";
import { approveGraduationPath, confirmBeltPath } from "@/lib/graduation/paths";
import {
  beltBefore,
  durationText,
  fullMonthsBetween,
  GRADUATION_KIND_LABELS,
  historyLines,
  sealKeys,
  TRACK_LABELS,
} from "@/lib/graduation/student-view";
import { can, canIssueCertificate, canRevokeCertificate } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  BELT_LABELS,
  formatDateBR,
  formatDateTimeBR,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
} from "@/lib/students/domain";

import { PartialDataFootnote, Seal, SituationBadge, StepDetails } from "../../graduation/criteria";
import { CurrentBeltChip } from "./current-belt";
import { VoidGraduation } from "./void-graduation";

// Seção "Graduação" da ficha (Sprint 04), para dono, admin e professor. Só exibe o que o banco
// calculou (graduation_eligibility) e o histórico (graduations). O financeiro não recebe a seção.
// A situação, os critérios e os selos usam as mesmas peças da tela Graduação (../../graduation/criteria).

function Step({ row, rulesHref }: { row: EligibilityRow; rulesHref: string | null }) {
  return (
    <li className="bg-muted/50 ring-foreground/[0.06] grid gap-2 rounded-2xl p-4 ring-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{stepLabel(row)}</p>
        <SituationBadge situation={row.situation} />
      </div>
      <StepDetails
        situation={row.situation}
        criteria={row.criteria}
        reductions={row.reductions}
        warnings={stepWarnings(row)}
        rulesHref={rulesHref}
      />
    </li>
  );
}

function HistoryItem({
  record,
  previousBelt,
  timeZone,
  voidControl,
  certificateControl,
}: {
  record: GraduationRecord;
  /** A faixa que o aluno tinha na aprovação (beltBefore): na roxa, a exceção tem outro nome. */
  previousBelt: BeltColor | null;
  timeZone: string;
  voidControl: ReactNode;
  /** Certificado do passo (Sprint 06a): emitir, baixar, cancelar e os cancelados. */
  certificateControl: ReactNode;
}) {
  const voided = record.voidedAt !== null;
  const exceptions = record.officialExceptions.filter(
    (e): e is OfficialException => e in OFFICIAL_EXCEPTION_LABELS,
  );
  const seals = sealKeys({ official: !record.withinOfficial, academy: !record.withinAcademy });
  return (
    <li className="border-brand/25 grid gap-2 border-l-2 pl-4">
      <div className="grid gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {voided ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <CircleSlash className="text-muted-foreground size-4 shrink-0" aria-hidden />
              Anulada
            </span>
          ) : null}
          {/* Na anulada, só a data e a faixa ficam riscadas; o resto continua legível. */}
          <span
            className={
              voided
                ? "text-muted-foreground inline-flex flex-wrap items-center gap-x-3 gap-y-1 line-through"
                : "inline-flex flex-wrap items-center gap-x-3 gap-y-1"
            }
          >
            <time dateTime={record.graduatedOn} className="font-semibold tabular-nums">
              {formatDateBR(record.graduatedOn)}
            </time>
            {record.belt ? <BeltChip belt={record.belt} degree={record.degree} /> : null}
          </span>
          {record.track === "kids" ? (
            <span className="text-muted-foreground text-xs">{TRACK_LABELS.kids}</span>
          ) : null}
        </p>
        <p className="text-sm">{GRADUATION_KIND_LABELS[record.kind]}</p>
        {historyLines(record, timeZone).map((line) => (
          <p key={line} className="text-muted-foreground text-xs wrap-anywhere">
            {line}
          </p>
        ))}
      </div>
      {voided ? (
        <p className="text-sm wrap-anywhere">
          {record.voiderName ? `Por ${record.voiderName}` : "Anulada"}
          {record.voidedAt ? `, em ${formatDateTimeBR(record.voidedAt, timeZone)}` : ""}.
          {record.voidReason ? ` Motivo: ${record.voidReason}` : ""}
        </p>
      ) : null}
      {seals.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {seals.map((key) => (
            <Seal key={key} seal={key} />
          ))}
        </div>
      ) : null}
      {record.justification ? (
        <p className="text-sm wrap-anywhere">Justificativa: {record.justification}</p>
      ) : null}
      {exceptions.length > 0 ? (
        <p className="text-sm">
          Exceção oficial declarada:{" "}
          {exceptions.map((e) => exceptionLabel(e, previousBelt)).join("; ")}.
        </p>
      ) : null}
      {record.priorKidsBelt ? (
        <p className="text-sm">Faixa infantil anterior: {BELT_LABELS[record.priorKidsBelt]}.</p>
      ) : null}
      {record.notes ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line">Observação: {record.notes}</p>
      ) : null}
      {certificateControl ? (
        <div className="grid gap-2 border-t pt-2">{certificateControl}</div>
      ) : null}
      {/* "Anular graduação" fica separado do certificado. Com um valendo, ele é cancelado junto. */}
      {voidControl ? <div className="grid gap-2 border-t pt-2">{voidControl}</div> : null}
    </li>
  );
}

export async function GraduationSection({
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
  certificates,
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
  /** Certificados (Sprint 06a); null para quem não vê ou se não carregaram. */
  certificates: StudentCertificates | null;
}) {
  const first = rows[0];
  const situation = first?.situation;
  const toConfirm = situation === "to_confirm";
  const notGraduable = situation === "not_graduable";
  const steps = rows.filter(
    (r) => r.stepKind && r.stepKind !== "registration_only" && r.targetLevelId,
  );
  const registrationOnly = rows.find((r) => r.stepKind === "registration_only");
  const noStep = rows.find((r) => r.situation === "no_step");
  const beltSince = first?.beltSince ?? null;
  // requireAcademy é cacheado por requisição: aqui não refaz a consulta da página.
  const { academy, membership, user } = await requireAcademy(slug);
  // As datas da planilha, até a faixa ser confirmada (depois, as do registro). Se a leitura falhar, a
  // ficha só não as mostra.
  const sheet = toConfirm ? await loadSection(getDeclaredBeltDates(academy.id, studentId)) : null;
  const sheetDates = sheet?.ok
    ? [
        sheet.value?.beltSince ? `na faixa desde ${formatDateBR(sheet.value.beltSince)}` : null,
        sheet.value?.degreeSince ? `último grau em ${formatDateBR(sheet.value.degreeSince)}` : null,
      ].filter((text) => text !== null)
    : [];
  const canIssue = canIssueCertificate(membership.role, membership.permissions);
  // Certificado do passo: emitir, baixar e cancelar nos certificáveis. Um certificado ativo num
  // passo que deixou de ser certificável (a academia desligou os graus) continua para baixar e
  // cancelar; nos outros passos (por exemplo, anulados) só aparecem os cancelados, riscados.
  const certificateControl = (record: GraduationRecord): ReactNode => {
    if (!certificates) return null;
    const { active, revoked } = certificatesOfGraduation(certificates.records, record.id);
    const certifiable = certificates.certifiable.has(record.id);
    if (certifiable || active) {
      return (
        <CertificateStep
          slug={slug}
          graduationId={record.id}
          studentLabel={`${formatDateBR(record.graduatedOn)}, ${
            record.belt ? beltAndDegreeLabel(record.belt, record.degree) : ""
          }`}
          active={active}
          revoked={revoked}
          timeZone={timeZone}
          canIssue={certifiable && canIssue}
          canRevoke={
            active !== null &&
            canRevokeCertificate(membership.role, membership.permissions, active.issuedBy, user.id)
          }
        />
      );
    }
    return revoked.length > 0 ? (
      <ul className="grid gap-2" aria-label="Certificados cancelados">
        {revoked.map((r) => (
          <RevokedCertificateLine key={r.id} record={r} timeZone={timeZone} />
        ))}
      </ul>
    ) : null;
  };

  // "Definir critérios" no passo sem critério, só para o dono.
  const rulesHref =
    can.manageGraduationRules(membership.role) && current
      ? rulesPathForTrack(slug, current.track)
      : null;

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
        {toConfirm ? (
          <p>
            <SituationBadge situation="to_confirm" />
          </p>
        ) : null}
        {sheetDates.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            {`Pela planilha: ${sheetDates.join(", ")}. A confirmar.`}
          </p>
        ) : null}
      </div>

      {notGraduable ? (
        <p className="flex items-start gap-2 text-sm">
          <CircleSlash className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          Fora das listas de graduação: aluno {STUDENT_STATUS_LABELS[status].toLowerCase()}.
        </p>
      ) : null}

      {registrationOnly && beltSince ? (
        <div className="bg-muted/50 ring-foreground/[0.06] grid gap-1 rounded-2xl p-4 text-sm ring-1">
          <p>
            Na faixa há {durationText(fullMonthsBetween(beltSince, today))}. Idade no ano:{" "}
            {registrationOnly.yearAge}.
          </p>
          <p className="text-muted-foreground">
            Da preta em diante, o BeltFlow só registra: a federação confere os anos de atividade.
          </p>
        </div>
      ) : null}

      {noStep ? (
        <div className="bg-muted/50 ring-foreground/[0.06] grid gap-1 rounded-2xl p-4 text-sm ring-1">
          <p>{noStepText(noStep.track, noStep.birthDate)}</p>
          <p className="text-muted-foreground">Idade no ano: {noStep.yearAge}.</p>
        </div>
      ) : null}

      {steps.length > 0 ? (
        <div className="grid gap-3">
          <h3 className="text-base font-bold">Próximos passos</h3>
          <ul className="grid gap-3">
            {steps.map((row) => (
              <Step
                key={`${row.targetLevelId}-${row.targetDegree}`}
                row={row}
                rulesHref={rulesHref}
              />
            ))}
          </ul>
          {steps.some(hasPartialData) ? <PartialDataFootnote /> : null}
        </div>
      ) : null}

      {canApprove && !notGraduable ? (
        <div className="flex flex-wrap gap-3">
          {toConfirm ? (
            <Button asChild className="h-11 rounded-full px-5">
              <Link href={confirmBeltPath(slug, studentId)}>
                <BadgeCheck aria-hidden />
                Confirmar faixa atual
              </Link>
            </Button>
          ) : current && !noStep ? (
            <Button asChild className="h-11 rounded-full px-5">
              <Link href={approveGraduationPath(slug, studentId)}>
                <BadgeCheck aria-hidden />
                Aprovar graduação
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3">
        <h3 className="text-base font-bold">Histórico</h3>
        {history.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma graduação registrada ainda.</p>
        ) : (
          <ol className="grid gap-4">
            {history.map((record) => (
              <HistoryItem
                key={record.id}
                record={record}
                previousBelt={beltBefore(record, history)}
                timeZone={timeZone}
                certificateControl={certificateControl(record)}
                voidControl={
                  record.id === voidableId ? (
                    <VoidGraduation
                      key={record.id}
                      slug={slug}
                      studentId={studentId}
                      graduationId={record.id}
                      startingPoint={record.kind === "starting_point"}
                      hasCertificate={
                        certificates !== null &&
                        certificatesOfGraduation(certificates.records, record.id).active !== null
                      }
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
