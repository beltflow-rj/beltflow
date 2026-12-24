// Foto na academia suspensa e nome atual no certificado (20270101001300, S966 a S981), e foto do
// aluno arquivado (20270101001600, S1100 e S1101).
import { replaceInFunction } from "../lib/sabotage.mjs";

const PHOTO = "public.set_student_photo(uuid, text)";
const NAME = "private.current_approver_name(uuid, uuid, text)";
const NAMES = "public.certificate_approver_names(uuid, uuid[])";
const SAVE = "public.save_instructor(uuid, uuid, text, public.belt_color, smallint, uuid, boolean)";
const ROLES = "array['owner', 'admin', 'instructor']::public.academy_role[]";

export const sprint = "foto-e-nome";
export const files = ["63_photo_removal_and_approver_name"];
export const sabotages = [
  [
    "S966 a suspensa também troca a foto",
    replaceInFunction("S966", PHOTO, "if p_path is null then", "if true then"),
  ],
  [
    "S967 a suspensa volta a recusar a remoção",
    replaceInFunction("S967", PHOTO, "private.require_privacy_role(", "private.require_role("),
  ],
  [
    "S968 qualquer papel tira a foto",
    replaceInFunction(
      "S968",
      PHOTO,
      `private.require_privacy_role(v_s.academy_id, ${ROLES})`,
      "private.require_privacy_role(v_s.academy_id, enum_range(null::public.academy_role))",
    ),
  ],
  [
    "S1100 o aluno arquivado recebe foto pela ficha",
    replaceInFunction("S1100", PHOTO, "if v_s.archived_at is not null then", "if false then"),
  ],
  [
    "S1101 o arquivado não consegue mais tirar a foto",
    replaceInFunction(
      "S1101",
      PHOTO,
      "  -- Limpar (null) é sempre permitido.",
      "  if v_s.archived_at is not null then raise exception 'student_archived'; end if;",
    ),
  ],
  [
    "S969 a foto em uso sai por fora da ficha",
    `alter policy student_photos_delete on storage.objects using (
      bucket_id = 'student-photos' and private.has_academy_role(private.photo_academy(name), ${ROLES}));`,
  ],
  [
    "S970 qualquer pessoa apaga arquivo de foto sem uso",
    `alter policy student_photos_delete on storage.objects using (
      bucket_id = 'student-photos' and not private.is_current_student_photo(name));`,
  ],
  [
    "S971 o certificado volta ao nome do dia",
    replaceInFunction("S971", NAME, "m.user_id = p_profile_id", "false"),
  ],
  [
    "S972 o nome vem de uma ficha qualquer da academia",
    replaceInFunction(
      "S972",
      NAME,
      "m.user_id = p_profile_id",
      "m.role = 'owner' and p_profile_id is not null",
    ),
  ],
  [
    "S973 a equipe de fora lê os nomes",
    replaceInFunction(
      "S973",
      NAMES,
      `perform private.require_read_role(p_academy_id, ${ROLES});`,
      "",
    ),
  ],
  [
    "S974 o certificado de outra academia entra na lista",
    replaceInFunction("S974", NAMES, "c.academy_id = p_academy_id and ", ""),
  ],
  [
    "S975 o administrador troca o nome de quem já aprovou",
    replaceInFunction("S975", SAVE, " or btrim(p_full_name) is distinct from v_current_name", ""),
  ],
  [
    "S976 o administrador tira ou passa o acesso da ficha de quem já aprovou",
    replaceInFunction(
      "S976",
      SAVE,
      "(p_membership_id is distinct from v_current_membership or btrim(p_full_name)",
      "(btrim(p_full_name)",
    ),
  ],
  [
    "S977 o administrador dá o acesso de quem já aprovou a outra ficha",
    replaceInFunction(
      "S977",
      SAVE,
      "and private.membership_has_signed(p_membership_id)",
      "and false",
    ),
  ],
  [
    "S980 manter o acesso de quem saiu volta a ser recusado",
    replaceInFunction(
      "S980",
      SAVE,
      "and p_membership_id is distinct from v_current_membership and not exists",
      "and not exists",
    ),
  ],
  [
    "S981 qualquer acesso pode ser ligado a uma ficha",
    replaceInFunction(
      "S981",
      SAVE,
      "and p_membership_id is distinct from v_current_membership and not exists",
      "and false and not exists",
    ),
  ],
  [
    "S978 o portal continua com o nome do dia",
    replaceInFunction(
      "S978",
      "public.portal_certificate_snapshot(text, uuid)",
      "private.current_approver_name(g.academy_id, g.approved_by, g.approver_name)",
      "g.approver_name",
    ),
  ],
  [
    "S979 a lista de certificados continua com o nome do dia",
    replaceInFunction(
      "S979",
      "public.certificate_candidates(uuid, date, date, uuid)",
      "private.current_approver_name(g.academy_id, g.approved_by, g.approver_name)",
      "g.approver_name",
    ),
  ],
];
