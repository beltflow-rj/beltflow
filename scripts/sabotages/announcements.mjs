// Sprint 14: o Mural de recados (20270101001900, S1139 a S1208).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "14-mural";
export const files = ["68_announcements"];

const SAVE = "public.save_announcement(uuid, uuid, text, text, uuid[], date, timestamptz)";
const WITHDRAW = "public.withdraw_announcement(uuid, uuid, timestamptz)";
const PORTAL = "public.portal_announcements(text, uuid)";
const SUBJECT = "private.audit_subject(uuid, text, jsonb)";
const ROLES = "array['owner', 'admin']";
const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inSave = inside(SAVE);
const inWithdraw = inside(WITHDRAW);
const inPortal = inside(PORTAL);

export const sabotages = [
  // Quem pode.
  inSave("S1139", "o professor publica", ROLES, "array['owner', 'admin', 'instructor']"),
  inSave("S1140", "o financeiro publica", ROLES, "array['owner', 'admin', 'financial']"),
  inSave("S1141", "só o dono publica", ROLES, "array['owner']"),
  inSave(
    "S1142",
    "publica sem conferir quem é",
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "",
  ),
  inWithdraw(
    "S1143",
    "qualquer papel tira do mural",
    ROLES,
    "array['owner', 'admin', 'instructor', 'financial']",
  ),
  inWithdraw(
    "S1144",
    "a suspensa tira do mural",
    "private.require_role(",
    "private.require_read_role(",
  ),
  inSave("S1145", "a suspensa publica", "private.require_role(", "private.require_read_role("),
  [
    "S1146 qualquer conta lê os recados",
    "alter policy announcements_select on public.announcements using (true);",
  ],
  [
    "S1147 qualquer conta lê as turmas dos recados",
    "alter policy announcement_classes_select on public.announcement_classes using (true);",
  ],
  [
    "S1148 o professor e o financeiro deixam de ler",
    "alter policy announcements_select on public.announcements using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
  ],
  ["S1149 gravar direto na tabela", "grant insert on public.announcements to authenticated;"],
  [
    "S1150 tirar a turma direto na tabela",
    "grant delete on public.announcement_classes to authenticated;",
  ],
  ["S1151 o visitante abre os recados", `grant execute on function ${PORTAL} to anon;`],
  // Outra academia.
  inSave(
    "S1152",
    "edita o recado de outra academia",
    "where an.id = p_id and an.academy_id = p_academy_id and an.withdrawn_at is null for update",
    "where an.id = p_id and an.withdrawn_at is null for update",
  ),
  inWithdraw(
    "S1153",
    "tirar o recado de outra academia passa calado",
    "if not found then raise exception 'announcement_not_found'; end if;",
    "",
  ),
  inSave(
    "S1154",
    "turma de outra academia só esbarra na chave",
    "where c.academy_id = p_academy_id and c.id = any (v_class_ids)",
    "where c.id = any (v_class_ids)",
  ),
  [
    "S1155 a chave aceita a turma de outra academia",
    "alter table public.announcement_classes drop constraint announcement_classes_academy_id_class_id_fkey;",
  ],
  [
    "S1207 a chave aceita o recado de outra academia",
    "alter table public.announcement_classes drop constraint announcement_classes_academy_id_announcement_id_fkey;",
  ],
  // As regras de cada campo.
  [
    "S1156 título de qualquer tamanho",
    `alter table public.announcements drop constraint announcements_title;
     alter table public.announcements add constraint announcements_title check (not private.has_unsafe_text(title, false));`,
  ],
  [
    "S1157 texto de qualquer tamanho e com controle",
    "alter table public.announcements drop constraint announcements_body;",
  ],
  inSave(
    "S1158",
    "a quebra de linha do navegador é recusada",
    "replace(p_body, E'\\r\\n', E'\\n')",
    "p_body",
  ),
  inSave("S1159", "aceita data passada", "p_expires_on < v_today or", ""),
  inSave("S1160", "aceita mais de 90 dias", "v_today + 90", "v_today + 91"),
  inSave("S1161", "o último dia permitido é o 89º", "v_today + 90", "v_today + 89"),
  inSave(
    "S1162",
    "o hoje de publicar é o do servidor",
    "v_today := private.today_in(p_academy_id);",
    "v_today := current_date;",
  ),
  inSave(
    "S1163",
    "turma arquivada entra em recado novo",
    "and (c.archived_at is null",
    "and (true",
  ),
  inSave(
    "S1164",
    "a arquivada de outro recado entra neste",
    "ac.announcement_id = p_id and ac.class_id = c.id",
    "ac.class_id = c.id",
  ),
  inSave(
    "S1165",
    "a arquivada que já estava impede a correção",
    "or exists (select 1 from public.announcement_classes ac",
    "or false and exists (select 1 from public.announcement_classes ac",
  ),
  inSave("S1166", "sem limite de recados", ">= 20 then", ">= 100000 then"),
  inSave("S1167", "o vencido conta no limite", "and an.expires_on >= v_today\n", "\n"),
  inSave(
    "S1168",
    "o que está sendo corrigido conta no limite",
    "an.id is distinct from p_id",
    "true",
  ),
  // Editar e tirar.
  inSave(
    "S1169",
    "a última pessoa a salvar apaga a edição da outra",
    "if v_old.updated_at is distinct from p_seen_at then",
    "if false then",
  ),
  inSave(
    "S1188",
    "salvar não troca a versão: a segunda pessoa apaga a edição da primeira",
    "updated_by = (select auth.uid()), updated_at = now()",
    "updated_by = (select auth.uid())",
  ),
  inSave(
    "S1170",
    "o recado tirado volta pela edição",
    "and an.withdrawn_at is null for update",
    "for update",
  ),
  inSave(
    "S1171",
    "editar não marca a edição",
    "edited_at = case when v_again then null else now() end,",
    "",
  ),
  // O terminado que volta é publicado de novo.
  inSave(
    "S1189",
    "o terminado que volta fica no fim da lista",
    "published_at = case when v_again then now() else an.published_at end,",
    "",
  ),
  inSave(
    "S1190",
    "o terminado que volta fica com o autor antigo",
    "created_by = case when v_again then (select auth.uid()) else an.created_by end,",
    "",
  ),
  inSave(
    "S1191",
    "o terminado que volta aparece como editado",
    "case when v_again then null else now() end",
    "now()",
  ),
  inSave(
    "S1192",
    "toda correção vira publicação nova",
    "v_again := v_old.expires_on < v_today;",
    "v_again := true;",
  ),
  // Salvar sem mudar nada.
  inSave(
    "S1193",
    "salvar sem mudar nada vira edição",
    "and v_class_ids <@ v_old_class_ids and v_old_class_ids <@ v_class_ids then",
    "and false then",
  ),
  inSave(
    "S1208",
    "salvar sem mudar nada troca a versão que os outros abriram",
    "return p_id;",
    "update public.announcements an set updated_at = now() where an.id = p_id; return p_id;",
  ),
  inSave(
    "S1194",
    "tirar uma turma não é gravado",
    " and v_old_class_ids <@ v_class_ids then",
    " then",
  ),
  inSave(
    "S1195",
    "incluir uma turma não é gravado",
    "and v_class_ids <@ v_old_class_ids and",
    "and",
  ),
  inSave(
    "S1196",
    "mudar só o texto não é gravado",
    "(v_old.title, v_old.body,",
    "(v_old.title, v_body,",
  ),
  inSave(
    "S1172",
    "a turma tirada continua no recado",
    "and ac.class_id <> all (v_class_ids)",
    "and false",
  ),
  inWithdraw(
    "S1173",
    "tirar de novo muda a data",
    "if v_old.withdrawn_at is not null then return; end if;",
    "if v_old.withdrawn_at is not null then p_seen_at := v_old.updated_at; end if;",
  ),
  inWithdraw(
    "S1200",
    "a página velha tira o recado que outra pessoa mudou",
    "if v_old.updated_at is distinct from p_seen_at then",
    "if false then",
  ),
  // O portal.
  inPortal(
    "S1174",
    "o portal não confere de quem é o aluno",
    "private.portal_resolve(p_academy_slug, p_student_id)",
    "(select a.id from public.academies a where a.slug = p_academy_slug)",
  ),
  inPortal(
    "S1175",
    "recado de turma aparece para todos",
    "and (an.audience = 'all' or mine.names is not null)",
    "",
  ),
  inPortal(
    "S1176",
    "matrícula encerrada continua recebendo",
    "and (e.ends_on is null or e.ends_on >= v_today)",
    "",
  ),
  inPortal("S1177", "matrícula futura já recebe", "e.starts_on <= v_today and ", ""),
  inPortal("S1178", "turma arquivada continua mostrando", " and c.archived_at is null", ""),
  inPortal("S1179", "o vencido continua no portal", " and an.expires_on >= v_today", ""),
  inPortal("S1180", "o tirado continua no portal", " and an.withdrawn_at is null", ""),
  inPortal(
    "S1181",
    "o dia do portal é o do servidor",
    "private.today_in(v_academy)",
    "current_date",
  ),
  inPortal(
    "S1182",
    "o aluno vê o nome das turmas dos outros",
    "and e.student_id = p_student_id",
    "",
  ),
  inPortal(
    "S1183",
    "o portal mistura as academias",
    "where an.academy_id = v_academy and",
    "where",
  ),
  inPortal("S1184", "os mais antigos primeiro", "an.published_at desc", "an.published_at"),
  // As datas que o portal mostra.
  inPortal(
    "S1203",
    "o publicado de novo mostra a data em que foi escrito",
    "mine.names, an.published_at,",
    "mine.names, an.created_at,",
  ),
  inPortal(
    "S1204",
    "todo recado aparece como editado",
    "an.edited_at, an.expires_on",
    "an.updated_at, an.expires_on",
  ),
  inPortal(
    "S1205",
    "todo recado vale só até hoje",
    "an.edited_at, an.expires_on",
    "an.edited_at, v_today",
  ),
  // Histórico e exportação.
  [
    "S1185 o texto do recado aparece no Histórico",
    "update private.audit_field_map set show_value = true where entity = 'announcements' and column_name = 'body';",
  ],
  [
    "S1186 as turmas do recado mudam sem registro",
    "drop trigger announcement_classes_audit on public.announcement_classes;",
  ],
  [
    "S1197 o Histórico diz o título do recado de outra academia",
    replaceInFunction(
      "S1197",
      SUBJECT,
      "an.id = (p_data ->> 'id')::uuid and an.academy_id = p_academy_id",
      "an.id = (p_data ->> 'id')::uuid",
    ),
  ],
  [
    "S1198 e o da turma dele",
    replaceInFunction(
      "S1198",
      SUBJECT,
      "and an.id = (p_data ->> 'announcement_id')::uuid\n                and c.academy_id = p_academy_id",
      "and an.id = (p_data ->> 'announcement_id')::uuid",
    ),
  ],
  [
    "S1201 a linha antiga do Histórico afirma o título de agora",
    replaceInFunction(
      "S1201",
      SUBJECT,
      "when an.title = coalesce(p_data ->> 'title', an.title) then",
      "when true then",
    ),
  ],
  [
    "S1202 depois de uma limpeza a pedido, o publicado de novo vira alterado",
    "update private.audit_field_map set show_value = false where entity = 'announcements' and column_name = 'published_at';",
  ],
  [
    "S1199 o Histórico não diz que o terminado voltou",
    replaceInFunction(
      "S1199",
      "private.audit_action_text(text, text, jsonb, jsonb)",
      "return 'publicou de novo um recado do mural';",
      "return 'alterou um recado do mural';",
    ),
  ],
  [
    "S1187 a exportação leva os recados de todas as academias",
    replaceInFunction(
      "S1187",
      "public.export_academy_data(uuid)",
      "from public.announcements an where an.academy_id = p_academy_id",
      "from public.announcements an",
    ),
  ],
  [
    "S1206 a exportação troca a data em que foi tirado pela da edição",
    replaceInFunction(
      "S1206",
      "public.export_academy_data(uuid)",
      "'withdrawn_at', an.withdrawn_at",
      "'withdrawn_at', an.edited_at",
    ),
  ],
];
