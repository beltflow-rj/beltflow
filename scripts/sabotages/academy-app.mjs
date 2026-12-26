// Sprint 20a: o aplicativo da academia (20270101002700, S1400 a S1427).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "20a-aplicativo";
export const files = ["78_academy_app", "01_rls_baseline", "64_erase_academy"];

const GATE = "private.platform_app_academy(text)";
const SAVE = "public.platform_save_academy_app_look(text, text, text, text, uuid)";
const SUBMIT = "public.platform_submit_academy_app_look(text)";
const WITHDRAW = "public.platform_withdraw_academy_app_look(text)";
const APPROVE = "public.approve_academy_app_look(uuid, uuid, timestamptz)";
const PUBLIC_APP = "public.public_app(text)";
const TABLE = "public.academy_app_looks";
const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inGate = inside(GATE);
const inSave = inside(SAVE);
const inSubmit = inside(SUBMIT);
const inApprove = inside(APPROVE);
const inPublic = inside(PUBLIC_APP);

export const sabotages = [
  // Quem prepara.
  inGate(
    "S1400",
    "qualquer conta prepara",
    "if not private.is_platform_admin() then",
    "if false then",
  ),
  inGate(
    "S1401",
    "contrato encerrado ganha aparência",
    "b.stored_status = 'cancelled'",
    "b.stored_status = 'nunca'",
  ),
  // Os campos e o ícone.
  inSave("S1402", "nome curto de 13 letras", "between 2 and 12", "between 2 and 13"),
  inSave(
    "S1403",
    "nome curto com caractere que inverte",
    "or private.has_unsafe_text(v_short, false)",
    "",
  ),
  inSave("S1404", "nome completo sem limite", "between 2 and 60", "between 2 and 600"),
  inSave("S1405", "cor em qualquer formato", "v_color !~ '^#[0-9a-f]{6}$'", "false"),
  inSave("S1406", "ícone que não foi enviado", ") <> 5 then", ") < 0 then"),
  inSave(
    "S1407",
    "ícone da pasta de outra academia",
    "o.name in (select v_academy || '/' || p_icon_set",
    "substr(o.name, 38) in (select p_icon_set",
  ),
  inSave(
    "S1408",
    "a mudança não desfaz o pedido",
    "status = 'draft', submitted_at = null, submitted_by = null, updated_by",
    "updated_by",
  ),
  inSubmit("S1409", "vai ao dono sem ícone", "if v_open.icon_set is null then", "if false then"),
  [
    "S1410 tirar do ar não tira",
    replaceInFunction("S1410", WITHDRAW, "l.status = 'published'", "l.status = 'nunca'"),
  ],
  // Quem aprova, e o quê.
  inApprove("S1411", "o administrador aprova", "array['owner']", "array['owner', 'admin']"),
  inApprove(
    "S1412",
    "aprova sem conferir quem é",
    "perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);",
    "",
  ),
  inApprove(
    "S1413",
    "o dono de outra academia aprova a desta",
    "l.id = p_look_id and l.academy_id = p_academy_id",
    "l.id = p_look_id",
  ),
  inApprove("S1414", "aprova rascunho", "v_look.status <> 'waiting' or ", ""),
  inApprove(
    "S1415",
    "aprova o que não viu",
    " or v_look.updated_at is distinct from p_seen_at",
    "",
  ),
  inApprove("S1416", "sem quem aprovou", "approved_by = (select auth.uid())", "approved_by = null"),
  // O que o visitante lê.
  inPublic(
    "S1417",
    "o visitante vê o que espera o dono",
    "l.status = 'published'",
    "l.status in ('waiting', 'published')",
  ),
  inPublic("S1418", "a suspensa aparece", "and a.status = 'active'", ""),
  inPublic(
    "S1419",
    "o visitante vê quem aprovou",
    "'color', l.color,",
    "'color', l.color, 'by', l.approved_by,",
  ),
  ["S1420 o anon perde a public_app", `revoke execute on function ${PUBLIC_APP} from anon;`],
  ["S1421 o anon aprova", `grant execute on function ${APPROVE} to anon;`],
  // A tabela e os arquivos.
  [
    "S1422 qualquer conta lê a aparência",
    `alter policy academy_app_looks_select on ${TABLE} using (true);`,
  ],
  ["S1423 a conta logada grava direto", `grant insert on ${TABLE} to authenticated;`],
  [
    "S1424 qualquer conta envia arquivo",
    `alter policy app_icons_platform_insert on storage.objects with check (bucket_id = 'app-icons');`,
  ],
  [
    "S1425 o ícone em uso é apagado",
    `alter policy app_icons_platform_delete on storage.objects using (bucket_id = 'app-icons' and private.is_platform_admin());`,
  ],
  [
    "S1426 a exclusão da academia esquece a tabela",
    replaceInFunction("S1426", "private.erase_academy(uuid, text)", " 'academy_app_looks',", ""),
  ],
  [
    "S1427 o visitante sabe quantas versões houve",
    replaceInFunction(
      "S1427",
      PUBLIC_APP,
      "'look', (",
      "'versions', (select count(*) from public.academy_app_looks v where v.academy_id = a.id), 'look', (",
    ),
  ],
];
