// Revisão geral antes do piloto: gente de outra academia em cada função que grava (arquivo 59, sem
// migration; S915 a S939). As sabotagens trocam "a academia da linha" pela "academia de quem chama",
// tiram o filtro da academia ou abrem a leitura.
import { replaceInFunction } from "../lib/sabotage.mjs";

const OWN_ACADEMY =
  "(select m.academy_id from public.academy_memberships m where m.user_id = (select auth.uid()) and m.status = 'active' limit 1)";
/** O portão confere o papel, mas na academia de quem chama: aceita a linha de qualquer academia. */
const ownAcademyGate = (id, signature, gate, academy) =>
  replaceInFunction(id, signature, `private.${gate}(${academy}`, `private.${gate}(${OWN_ACADEMY}`);

const SAVE_INSTRUCTOR =
  "public.save_instructor(uuid, uuid, text, public.belt_color, smallint, uuid, boolean)";
const RECORD_RESULT = "public.record_competition_result(uuid, uuid, text, text)";
const ACT_ON_ALERT = "public.act_on_alert(uuid, uuid, text, text, text)";

export const sprint = "revisao-academias";
export const files = ["59_cross_academy_writers"];
export const sabotages = [
  [
    "S915 estorno sem conferir a academia do pagamento",
    ownAcademyGate(
      "S915",
      "public.reverse_payment(uuid, text)",
      "require_role",
      "v_pay.academy_id",
    ),
  ],
  [
    "S916 cancelamento sem conferir a academia da mensalidade",
    ownAcademyGate("S916", "public.cancel_invoice(uuid, text)", "require_role", "v_inv.academy_id"),
  ],
  [
    "S917 arquivar plano sem conferir a academia do plano",
    ownAcademyGate(
      "S917",
      "public.set_plan_archived(uuid, boolean)",
      "require_role",
      "v_plan.academy_id",
    ),
  ],
  [
    "S918 vencimento padrão sem conferir a academia pedida",
    ownAcademyGate(
      "S918",
      "public.update_finance_settings(uuid, smallint)",
      "require_role",
      "p_academy_id",
    ),
  ],
  [
    "S919 edição do responsável sem conferir a academia dele",
    ownAcademyGate(
      "S919",
      "public.update_guardian(uuid, text, text, text)",
      "require_role",
      "v_g.academy_id",
    ),
  ],
  [
    "S920 vínculo de responsável sem conferir a academia do aluno",
    ownAcademyGate(
      "S920",
      "public.link_guardian(uuid, uuid, public.guardian_relationship, boolean)",
      "require_role",
      "v_s.academy_id",
    ),
  ],
  [
    "S921 desvincular responsável sem conferir a academia do aluno",
    ownAcademyGate(
      "S921",
      "public.unlink_guardian(uuid, uuid)",
      "require_privacy_role",
      "v_s.academy_id",
    ),
  ],
  [
    "S922 arquivar aluno sem conferir a academia dele",
    ownAcademyGate(
      "S922",
      "public.set_student_archived(uuid, boolean)",
      "require_role",
      "v_s.academy_id",
    ),
  ],
  [
    "S923 tirar da equipe sem conferir a academia da pessoa",
    ownAcademyGate("S923", "public.remove_member(uuid)", "actor_role", "v_target.academy_id"),
  ],
  [
    "S924 mudar o papel sem conferir a academia da pessoa",
    ownAcademyGate(
      "S924",
      "public.change_member_role(uuid, public.academy_role)",
      "actor_role",
      "v_target.academy_id",
    ),
  ],
  [
    "S925 revogar convite sem conferir a academia dele",
    ownAcademyGate("S925", "public.revoke_invitation(uuid)", "actor_role", "v_inv.academy_id"),
  ],
  [
    "S926 ficha de professor sem conferir a academia pedida",
    ownAcademyGate("S926", SAVE_INSTRUCTOR, "require_role", "p_academy_id"),
  ],
  [
    "S927 contato no aviso sem conferir de que academia ele é",
    [
      replaceInFunction(
        "S927",
        ACT_ON_ALERT,
        "v_alert := private.alert_row(p_academy_id, p_alert_id, true);",
        "select * into v_alert from public.alerts a where a.id = p_alert_id;",
      ),
      ownAcademyGate("S927", ACT_ON_ALERT, "require_role", "v_alert.academy_id"),
      replaceInFunction(
        "S927",
        ACT_ON_ALERT,
        "if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;",
        "",
      ),
    ].join("\n"),
  ],
  [
    "S928 resultado de campeonato sem conferir a academia pedida",
    [
      ownAcademyGate("S928", RECORD_RESULT, "require_role", "p_academy_id"),
      replaceInFunction(
        "S928",
        RECORD_RESULT,
        "if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;",
        "",
      ),
    ].join("\n"),
  ],
  [
    "S929 campeonato próprio sem conferir a academia pedida",
    ownAcademyGate(
      "S929",
      "public.save_academy_championship(uuid, uuid, jsonb)",
      "require_role",
      "p_academy_id",
    ),
  ],
  [
    "S930 liga à ficha o acesso de alguém de outra academia",
    replaceInFunction(
      "S930",
      SAVE_INSTRUCTOR,
      "where m.id = p_membership_id and m.academy_id = p_academy_id and m.status",
      "where m.id = p_membership_id and m.status",
    ),
  ],
  [
    "S931 edita plano de outra academia pela própria",
    replaceInFunction(
      "S931",
      "public.save_membership_plan(uuid, uuid, text, integer, text)",
      "where p.id = v_id and p.academy_id = p_academy_id for no key update",
      "where p.id = v_id for no key update",
    ),
  ],
  [
    "S932 tira do portal um aluno de outra academia pela própria",
    replaceInFunction(
      "S932",
      "public.revoke_portal_access(uuid, text, uuid)",
      "where s.id = p_target_id and s.academy_id = p_academy_id for update",
      "where s.id = p_target_id for update",
    ),
  ],
  [
    "S933 muda os prazos dos avisos de todas as academias",
    replaceInFunction(
      "S933",
      "public.save_alert_settings(uuid, jsonb)",
      "updated_by = (select auth.uid()), updated_at = now()\n  where s.academy_id = p_academy_id;",
      "updated_by = (select auth.uid()), updated_at = now();",
    ),
  ],
  [
    "S934 emite os certificados do dia de todas as academias",
    replaceInFunction(
      "S934",
      "public.issue_certificates_for_date(uuid, date, integer)",
      "where g.academy_id = p_academy_id and g.graduated_on",
      "where g.graduated_on",
    ),
  ],
  [
    "S935 pagamentos de todas as academias na leitura direta",
    "alter policy payments_select on public.payments using (true);",
  ],
  [
    "S936 a própria academia se reativa (sem o portão da plataforma)",
    replaceInFunction(
      "S936",
      "public.reactivate_academy(uuid, text)",
      "perform private.require_platform_admin();",
      "",
    ),
  ],
  [
    "S937 função nova que grava, sem teste com outra academia",
    "create function public.sab_new_writer(p_id uuid) returns void language sql security definer set search_path = '' as $f$ update public.students set archived_at = now() where id = p_id $f$; grant execute on function public.sab_new_writer(uuid) to authenticated;",
  ],
  [
    "S938 a lista cita uma função que ninguém mais executa",
    "revoke execute on function public.delete_lead(uuid) from authenticated;",
  ],
  [
    "S939 segunda versão de uma função que grava, com o mesmo nome",
    "create function public.delete_lead(p_lead_id uuid, p_reason text) returns void language sql security definer set search_path = '' as $f$ delete from public.leads where id = p_lead_id $f$; grant execute on function public.delete_lead(uuid, text) to authenticated;",
  ],
];
