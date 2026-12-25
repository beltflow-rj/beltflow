// Sprint 18b: o convite do portal vale 30 dias (20270101002100, S1209 a S1212; a S135 volta aos 7).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "18b-convite";
export const files = ["71_portal_invitation_validity"];

const CREATE = "public.create_portal_invitation(uuid, text, uuid)";
const ACCEPT = "public.accept_portal_invitation(text, text)";

export const sabotages = [
  [
    "S1209 o convite do portal volta a 7 dias",
    "alter table public.portal_invitations alter column expires_at set default now() + interval '7 days';",
  ],
  [
    "S1210 o convite da equipe também ganha 30 dias",
    "alter table public.academy_invitations alter column expires_at set default now() + interval '30 days';",
  ],
  [
    "S1211 o aceite conta 30 dias da criação, e o convite antigo ganha prazo",
    replaceInFunction(
      "S1211",
      ACCEPT,
      "v_inv.expires_at <= now()",
      "v_inv.created_at <= now() - interval '30 days'",
    ),
  ],
  [
    "S1212 criar de novo só depois de 30 dias da criação",
    replaceInFunction(
      "S1212",
      CREATE,
      "i.expires_at > now()",
      "i.created_at > now() - interval '30 days'",
    ),
  ],
];
