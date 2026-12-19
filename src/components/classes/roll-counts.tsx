import { CircleDashed, type LucideIcon } from "lucide-react";

import { ATTENDANCE_STATUS_STYLE } from "@/components/classes/attendance-status-badge";
import type { RollLiveCounts } from "@/components/classes/roll-state";
import { cn } from "@/lib/utils";

/**
 * Contagens da chamada (Presentes, Faltas, Justificadas, Sem marcação), cada uma com ícone e
 * texto, numa faixa compacta que quebra em duas linhas no celular: o espaço de cima da tela fica
 * para a lista. Acompanham a tela na hora; o anúncio para leitor de tela fica com o RollCall,
 * juntado.
 */
export function RollCountsBar({ counts }: { counts: RollLiveCounts }) {
  const items: {
    label: string;
    value: number;
    icon: LucideIcon;
    tone: string;
    surface: string;
  }[] = [
    {
      label: "Presentes",
      value: counts.present,
      ...ATTENDANCE_STATUS_STYLE.present,
      surface: "bg-success-soft",
    },
    {
      label: "Faltas",
      value: counts.absent,
      ...ATTENDANCE_STATUS_STYLE.absent,
      surface: "bg-action-soft",
    },
    {
      label: "Justificadas",
      value: counts.excused,
      ...ATTENDANCE_STATUS_STYLE.excused,
      surface: "bg-info-soft",
    },
    {
      label: "Sem marcação",
      value: counts.unmarked,
      icon: CircleDashed,
      tone: "text-muted-foreground",
      surface: "bg-card ring-1 ring-foreground/[0.08]",
    },
  ];
  return (
    <dl className="flex flex-wrap gap-1.5 sm:gap-2">
      {items.map(({ label, value, icon: Icon, tone, surface }) => (
        <div
          key={label}
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1 sm:py-1.5",
            surface,
          )}
        >
          <dt className="text-foreground/80 flex items-center gap-1 text-xs font-semibold">
            <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
            {label}
          </dt>
          <dd className="text-base leading-6 font-extrabold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
