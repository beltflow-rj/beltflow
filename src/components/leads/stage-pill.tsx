import { CalendarCheck, CircleDot, CircleMinus, MessageCircle, UserCheck } from "lucide-react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";

import { LEAD_STAGE_LABELS, type LeadStage } from "./view";

const STAGE_PILL: Record<LeadStage, { tone: StatusTone; icon: typeof CircleDot }> = {
  new: { tone: "info", icon: CircleDot },
  contacted: { tone: "paused", icon: MessageCircle },
  trial_scheduled: { tone: "active", icon: CalendarCheck },
  converted: { tone: "active", icon: UserCheck },
  lost: { tone: "inactive", icon: CircleMinus },
};

/** A etapa do interessado em pílula (ícone e texto: nunca só cor). */
export function LeadStagePill({ stage, className }: { stage: LeadStage; className?: string }) {
  const { tone, icon } = STAGE_PILL[stage];
  return (
    <StatusPill tone={tone} icon={icon} className={className}>
      {LEAD_STAGE_LABELS[stage]}
    </StatusPill>
  );
}
