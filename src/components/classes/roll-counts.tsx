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
  const items: { label: string; value: number; icon: LucideIcon; tone: string }[] = [
    { label: "Presentes", value: counts.present, ...ATTENDANCE_STATUS_STYLE.present },
    { label: "Faltas", value: counts.absent, ...ATTENDANCE_STATUS_STYLE.absent },
    { label: "Justificadas", value: counts.excused, ...ATTENDANCE_STATUS_STYLE.excused },
    {
      label: "Sem marcação",
      value: counts.unmarked,
      icon: CircleDashed,
      tone: "text-muted-foreground",
    },
  ];
  return (
    <dl className="flex flex-wrap gap-1.5">
      {items.map(({ label, value, icon: Icon, tone }) => (
        <div
          key={label}
          className="bg-card inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1"
        >
          <dt className="text-muted-foreground flex items-center gap-1 text-xs font-semibold">
            <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
            {label}
          </dt>
          <dd className="text-base leading-6 font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
