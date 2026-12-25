import type { ActionState } from "@/lib/forms";

import type {
  ContactChannel,
  LeadEventKind,
  LeadSource,
  LeadStage,
  LostReason,
  PreferredPeriod,
} from "./view";

// O que as telas do CRM recebem. As páginas montam estes objetos a partir do DAL da equipe
// (src/lib/data/leads.ts): os componentes não leem o banco nem conhecem as RPCs.

/** Ação de formulário já com o slug (e o id) no bind, como as outras telas do app. */
export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** Um interessado na lista. Anonimizado (prazo de guarda): nome e contato vêm nulos. */
export type LeadCardData = {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  forMinor: boolean;
  participantFirstName: string | null;
  participantAge: number | null;
  stage: LeadStage;
  source: LeadSource;
  trialOn: string | null;
  trialClassName: string | null;
  createdAt: string;
};

/** A ficha do interessado. */
export type LeadDetailData = LeadCardData & {
  message: string | null;
  preferredPeriod: PreferredPeriod | null;
  interestClassId: string | null;
  interestClassName: string | null;
  trialClassId: string | null;
  lostReason: LostReason | null;
  convertedStudentId: string | null;
  anonymizedAt: string | null;
  suspectedSpam: boolean;
  lastActivityAt: string;
};

/** Um item da linha do tempo. `actorName` nulo: veio do site (sem pessoa da equipe). */
export type LeadEventData = {
  id: string;
  kind: LeadEventKind;
  fromStage: LeadStage | null;
  toStage: LeadStage | null;
  channel: ContactChannel | null;
  outcome: string | null;
  note: string | null;
  trialOn: string | null;
  trialClassName: string | null;
  actorName: string | null;
  createdAt: string;
  /**
   * Só no novo pedido pelo site (`site_request`, migration 000400): os campos NÃO pessoais do
   * pedido repetido (para quem, idade, turma, período). Nulo nos outros eventos.
   */
  request: {
    forMinor: boolean | null;
    participantAge: number | null;
    className: string | null;
    preferredPeriod: PreferredPeriod | null;
  } | null;
};

/** Uma turma para escolher na aula experimental. */
export type ClassOption = { id: string; name: string };

/** A turma com a grade da semana, para quem marca a aula escolher um dia que ela tem. */
export type TrialClassOption = ClassOption & {
  schedules: { weekday: number; startTime: string; endTime: string }[];
};
