import { Clock } from "lucide-react";

import { StatIcon } from "@/components/app/stat-card";
import { Card } from "@/components/ui/card";
import {
  formatWeeklyHours,
  REPORTED_LABEL,
  type ReportedBaseline,
} from "@/lib/actions/reported-baseline";
import { formatDateBR } from "@/lib/students/domain";

/**
 * Horas de administração por semana, antes e com o BeltFlow (D-S12-3). As duas são informadas pela academia: o app não
 * mede tempo. Só lado a lado, sem conta de economia. Sem nenhuma das duas, nada aparece.
 */
export function AdminHoursCard({ baseline }: { baseline: ReportedBaseline | null }) {
  if (!baseline || (baseline.adminHours === null && baseline.adminHoursNow === null)) return null;
  const { adminHours, adminHoursNow, adminHoursNowOn, period, source } = baseline;
  return (
    <Card
      role="region"
      aria-labelledby="horas-de-administracao"
      data-reported="admin_hours"
      className="min-w-0 gap-4 px-5 sm:px-6"
    >
      <div className="flex items-center gap-3">
        <StatIcon tone="navy">
          <Clock />
        </StatIcon>
        <h2 id="horas-de-administracao" className="text-base font-bold">
          Horas de administração
        </h2>
      </div>
      <dl className="border-border grid gap-3 rounded-xl border border-dashed px-3 py-2 text-sm">
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">{REPORTED_LABEL}</dt>
          <dd className="font-bold wrap-anywhere tabular-nums">
            {adminHours === null ? "não informado" : formatWeeklyHours(adminHours)}
            {adminHours !== null && period ? (
              <span className="text-muted-foreground font-normal"> ({period})</span>
            ) : null}
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">Com o BeltFlow, informado pela academia</dt>
          <dd className="font-bold tabular-nums">
            {adminHoursNow === null ? "não informado" : formatWeeklyHours(adminHoursNow)}
            {adminHoursNowOn ? (
              <span className="text-muted-foreground font-normal">
                {" "}
                (em {formatDateBR(adminHoursNowOn)})
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-sm">
        O BeltFlow não mede tempo.
        {source ? ` De onde saiu: ${source}` : null}
      </p>
    </Card>
  );
}
