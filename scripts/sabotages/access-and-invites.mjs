// Revisão geral antes do piloto: convites e acesso (20270101000800, S850 a S869).
import { replaceInFunction } from "../lib/sabotage.mjs";

const REISSUE = "public.reissue_owner_invitation(uuid, text)";
const OWNERS = "public.platform_owner_invitations()";
const REMOVE = "public.remove_member(uuid)";
const ROLE = "public.change_member_role(uuid, public.academy_role)";
const ACCEPT = "public.accept_invitation(text)";
const PORTAL = "public.accept_portal_invitation(text, text)";
const DROP = "set revoked_at = now()";

export const sprint = "revisao-acesso";
export const files = ["55_access_and_invites"];
export const sabotages = [
  // O convite do dono
  [
    "S850 qualquer conta gera convite de dono",
    replaceInFunction("S850", REISSUE, "perform private.require_platform_admin();", ""),
  ],
  [
    "S851 outro convite de dono com a academia já com dono",
    replaceInFunction("S851", REISSUE, "raise exception 'academy_has_owner';", "null;"),
  ],
  [
    "S852 o link antigo do dono continua valendo",
    replaceInFunction("S852", REISSUE, DROP, "set revoked_at = null"),
  ],
  [
    "S853 convite de dono que nasce morto na academia suspensa",
    replaceInFunction(
      "S853",
      REISSUE,
      "perform private.require_writable_academy(p_academy_id);",
      "",
    ),
  ],
  [
    "S854 qualquer conta lista as academias sem dono",
    replaceInFunction("S854", OWNERS, "perform private.require_platform_admin();", ""),
  ],
  [
    "S855 a lista mostra também as academias com dono",
    replaceInFunction("S855", OWNERS, "where not exists (", "where true or not exists ("),
  ],
  // Sair da equipe e trocar de papel
  [
    "S856 quem sai deixa os convites valendo",
    replaceInFunction("S856", REMOVE, DROP, "set revoked_at = null"),
  ],
  [
    "S857 quem sai de uma academia perde os convites da outra",
    replaceInFunction("S857", REMOVE, "i.academy_id = v_target.academy_id and ", ""),
  ],
  [
    "S858 quem sai derruba os convites dos outros",
    replaceInFunction("S858", REMOVE, " and i.invited_by = v_target.user_id", ""),
  ],
  [
    "S859 quem é rebaixado mantém os convites que não pode mais dar",
    replaceInFunction("S859", ROLE, DROP, "set revoked_at = null"),
  ],
  [
    "S860 trocar o papel derruba os convites que a pessoa ainda pode dar",
    replaceInFunction("S860", ROLE, "and not private.can_manage_role(p_role, i.role)", ""),
  ],
  // O convite da equipe
  [
    "S861 aceitar de novo o convite da equipe volta a recusar",
    replaceInFunction("S861", ACCEPT, "if v_inv.accepted_by = v_uid and", "if false and"),
  ],
  [
    "S862 quem saiu da equipe recebe a academia pelo link usado",
    replaceInFunction(
      "S862",
      ACCEPT,
      "m.user_id = v_uid and m.status = 'active'",
      "m.user_id = v_uid",
    ),
  ],
  [
    "S863 revogar confere antes de travar",
    replaceInFunction(
      "S863",
      "public.revoke_invitation(uuid)",
      "where i.id = p_invitation_id for update;",
      "where i.id = p_invitation_id;",
    ),
  ],
  // O convite do portal
  [
    "S864 aceitar de novo o convite do portal volta a recusar",
    replaceInFunction("S864", PORTAL, "if v_inv.accepted_by = v_uid and", "if false and"),
  ],
  [
    "S865 o link usado do portal serve depois de revogado o acesso",
    replaceInFunction(
      "S865",
      PORTAL,
      " and coalesce(v_student.profile_id, v_guardian.profile_id) = v_uid",
      "",
    ),
  ],
  [
    "S866 o aceite do portal trava o convite antes do cadastro",
    replaceInFunction(
      "S866",
      PORTAL,
      "where i.token_hash = private.hash_token(p_token);",
      "where i.token_hash = private.hash_token(p_token) for update;",
    ),
  ],
  [
    "S867 trocar o e-mail do responsável mexe no convite antes do vínculo",
    replaceInFunction(
      "S867",
      "private.guardians_email_changed()",
      "update public.student_guardians sg",
      "perform private.revoke_pending_portal_invitations('guardian', new.id); update public.student_guardians sg",
    ),
  ],
  [
    "S868 conferir o vínculo sem travar o responsável",
    replaceInFunction(
      "S868",
      "public.verify_guardian_link(uuid, uuid)",
      "and g.academy_id = v_academy for share;",
      "and g.academy_id = v_academy;",
    ),
  ],
  // O portal com a academia suspensa ou encerrada
  [
    "S869 o portal sai do ar com a academia suspensa",
    replaceInFunction(
      "S869",
      "private.portal_can_see_student(uuid, uuid)",
      "and s.archived_at is null",
      "and s.archived_at is null and exists (select 1 from public.academies a where a.id = s.academy_id and a.status = 'active')",
    ),
  ],
  // Ajuste depois da revisão
  [
    "S869a convidar sem travar o vínculo de quem convida",
    replaceInFunction(
      "S869a",
      "public.create_invitation(uuid, text, public.academy_role)",
      "and m.status = 'active' for share;",
      "and m.status = 'active';",
    ),
  ],
  [
    "S869b a academia de contrato encerrado fica para sempre na lista sem dono",
    replaceInFunction("S869b", OWNERS, "s.stored_status = 'cancelled'", "false"),
  ],
  [
    "S869c o aceite na academia suspensa diz que o convite foi usado",
    replaceInFunction(
      "S869c",
      PORTAL,
      "raise exception 'portal_invitation_academy_inactive';",
      "raise exception 'portal_invitation_closed';",
    ),
  ],
];
