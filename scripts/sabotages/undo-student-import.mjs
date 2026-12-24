// Sprint 11b: desfazer uma importação de planilha (20270101001500, S1070 a S1099).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "11b-desfazer";
export const files = ["65_undo_student_import"];

const UNDO = "public.undo_student_import(uuid, uuid, boolean, uuid[])";
const GUARD = "private.student_imports_guard()";
const TEXT = "private.audit_action_text(text, text, jsonb, jsonb)";
const inUndo = (id, text, from, to) => [`${id} ${text}`, replaceInFunction(id, UNDO, from, to)];
/** O motivo deixa de prender: a condição do CASE passa a ser falsa. */
const reasonOff = (id, text, condition) => inUndo(id, text, condition, `false and (${condition})`);

export const sabotages = [
  inUndo(
    "S1070",
    "o professor também desfaz",
    "array['owner', 'admin']",
    "array['owner', 'admin', 'instructor']",
  ),
  inUndo(
    "S1071",
    "a importação de outra academia serve",
    "where i.id = p_import_id and i.academy_id = p_academy_id;",
    "where i.id = p_import_id;",
  ),
  inUndo("S1072", "o prazo vira 30 dias", "interval '7 days'", "interval '30 days'"),
  inUndo(
    "S1073",
    "no sétimo dia completo ainda vale",
    "v_import.created_at <= now()",
    "v_import.created_at < now()",
  ),
  inUndo(
    "S1074",
    "leva quem nasceu no mesmo instante, sem ser da planilha",
    "e.reason = 'Importação de planilha'",
    "true",
  ),
  inUndo(
    "S1075",
    "leva os alunos de toda importação",
    "and e.changed_at = v_import.created_at)",
    ")",
  ),
  inUndo(
    "S1076",
    "leva aluno de outra academia",
    "from public.students s\n  where s.academy_id = p_academy_id",
    "from public.students s\n  where true",
  ),
  inUndo("S1077", "sem dizer, grava", "coalesce(p_commit, false)", "coalesce(p_commit, true)"),
  reasonOff(
    "S1078",
    "presença não prende",
    "exists (select 1 from public.attendance a where a.student_id = s.id)",
  ),
  reasonOff(
    "S1079",
    "mensalidade não prende",
    "exists (select 1 from public.invoices v where v.student_id = s.id)",
  ),
  inUndo(
    "S1080",
    "faixa confirmada não prende",
    `when exists (select 1 from public.graduations g where g.student_id = s.id)
        or exists (select 1 from public.student_ranks r where r.student_id = s.id) then`,
    "when false then",
  ),
  reasonOff("S1081", "foto não prende", "s.photo_path is not null"),
  inUndo("S1082", "conta do portal não prende", "when s.profile_id is not null", "when false"),
  reasonOff(
    "S1083",
    "convite do aluno não prende",
    "exists (select 1 from public.portal_invitations p where p.student_id = s.id)",
  ),
  inUndo(
    "S1084a",
    "convite do responsável criado junto não prende",
    "k.guardian_id = any (v_guardians) or (p.accepted_at",
    "false or (p.accepted_at",
  ),
  inUndo(
    "S1084b",
    "o convite do responsável antigo é revogado em silêncio",
    "or (p.accepted_at is null and p.revoked_at is null)",
    "",
  ),
  reasonOff(
    "S1085",
    "campeonato não prende",
    "exists (select 1 from public.competition_entries c where c.student_id = s.id)",
  ),
  reasonOff(
    "S1086",
    "observação não prende",
    "exists (select 1 from public.student_notes n where n.student_id = s.id)",
  ),
  reasonOff(
    "S1087",
    "interessado que virou aluno não prende",
    "exists (select 1 from public.leads l where l.converted_student_id = s.id)",
  ),
  inUndo("S1088", "o aviso do sistema prende", "and e.actor_id is not null", ""),
  inUndo("S1089", "o contato feito não prende", "e.actor_id is not null", "false"),
  inUndo("S1090", "ficha corrigida não prende", "when s.updated_at <> s.created_at", "when false"),
  inUndo(
    "S1091",
    "mudança de situação não prende",
    "e.changed_at <> v_import.created_at)",
    "false)",
  ),
  inUndo(
    "S1092a",
    "vínculo conferido, corrigido ou desfeito não prende",
    "or s.id = any (v_relinked)",
    "",
  ),
  inUndo(
    "S1092b",
    "vínculo desfeito não prende",
    "l.action in ('update', 'delete')",
    "l.action = 'update'",
  ),
  inUndo(
    "S1092c",
    "vínculo corrigido não prende",
    "l.action in ('update', 'delete')",
    "l.action = 'delete'",
  ),
  inUndo(
    "S1093",
    "responsável corrigido não prende",
    "and g.updated_at <> g.created_at",
    "and false",
  ),
  inUndo("S1094", "arquivado não prende", "when s.archived_at is not null then 'archived'", ""),
  inUndo(
    "S1095",
    "o responsável dos irmãos sai com o primeiro",
    "where g.id = any (v_guardians) and not exists (select 1 from public.student_guardians k where k.guardian_id = g.id)",
    "where g.id = any (v_guardians)",
  ),
  inUndo(
    "S1096",
    "o responsável criado junto fica sem ninguém",
    "where g.id = any (v_guardians) and not exists",
    "where false and not exists",
  ),
  inUndo(
    "S1096b",
    "o responsável nascido em outra planilha sobra",
    "i.academy_id = p_academy_id and i.created_at = g.created_at",
    "i.id = p_import_id and i.created_at = g.created_at",
  ),
  inUndo(
    "S1096c",
    "a turma ligada à mão não prende",
    "e.ends_on is not null or not exists",
    "e.ends_on is not null or false and not exists",
  ),
  inUndo("S1096d", "a turma encerrada não prende", "e.ends_on is not null or", ""),
  inUndo(
    "S1096e",
    "o plano ligado à mão não prende",
    "u.voided_at is not null or not exists",
    "u.voided_at is not null or false and not exists",
  ),
  inUndo("S1096f", "o plano anulado não prende", "or u.voided_at is not null", ""),
  inUndo(
    "S1096g",
    "a turma que veio de outra planilha prende",
    "i.academy_id = p_academy_id and i.created_at = e.created_at",
    "i.id = p_import_id and i.created_at = e.created_at",
  ),
  inUndo(
    "S1096h",
    "sai quem a pessoa não viu na prévia",
    "raise exception 'import_undo_changed'",
    "null",
  ),
  inUndo(
    "S1097a",
    "a contagem recomeça",
    "i.undone_count + cardinality(v_gone)",
    "cardinality(v_gone)",
  ),
  inUndo("S1097b", "ninguém assina", "undone_by = (select auth.uid())", "undone_by = null"),
  inUndo(
    "S1097c",
    "a permissão de mudar o registro sobra",
    "perform set_config('beltflow.undo_import', '', true);",
    "",
  ),
  [
    "S1098a a contagem diminui",
    replaceInFunction("S1098a", GUARD, "and new.undone_count > old.undone_count", ""),
  ],
  [
    "S1098b a permissão vale para qualquer importação",
    replaceInFunction(
      "S1098b",
      GUARD,
      "current_setting('beltflow.undo_import', true) = old.id::text",
      "current_setting('beltflow.undo_import', true) <> ''",
    ),
  ],
  [
    "S1098c com a permissão, qualquer coluna muda",
    replaceInFunction(
      "S1098c",
      GUARD,
      `and (to_jsonb(new) - 'undone_at' - 'undone_by' - 'undone_count')
       = (to_jsonb(old) - 'undone_at' - 'undone_by' - 'undone_count')`,
      "",
    ),
  ],
  [
    "S1098d sem a permissão a contagem muda",
    replaceInFunction(
      "S1098d",
      GUARD,
      "current_setting('beltflow.undo_import', true) = old.id::text and",
      "",
    ),
  ],
  [
    "S1099a o Histórico diz só que alterou",
    replaceInFunction(
      "S1099a",
      TEXT,
      "'desfez uma importação de planilha e apagou '",
      "'alterou '",
    ),
  ],
  ["S1099b o visitante chama", `grant execute on function ${UNDO} to anon;`],
];
