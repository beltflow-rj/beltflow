// Sprint 21b: o contrato da assinatura aceito no app (20270101003000, S1600 a S1652).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "21b-contrato";
export const files = ["79_subscription_contract", "64_erase_academy", "01_rls_baseline"];

const PUBLISH = "public.publish_platform_contract(integer, text, text, text)";
const VERSIONS = "public.list_platform_contract_versions()";
const OVERVIEW = "public.platform_contract_overview()";
const STATUS = "public.my_contract_status(uuid)";
const TEXT = "public.my_contract(uuid, integer)";
const MINE = "public.my_contract_acceptances(uuid)";
const ACCEPT = "public.accept_platform_contract(uuid, integer, text, text)";
const STATE = "private.platform_contract_state(uuid)";
const TERMS = "private.platform_contract_terms(uuid)";
const GUARD = "private.platform_contract_guard()";
const ERASE = "private.erase_academy(uuid, text)";
const V = "public.platform_contract_versions";
const A = "public.platform_contract_acceptances";

const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inPublish = inside(PUBLISH);
const inAccept = inside(ACCEPT);
const inState = inside(STATE);
const inText = inside(TEXT);
const inGuard = inside(GUARD);
const inTerms = inside(TERMS);
const PLATFORM = "perform private.require_platform_admin();";
const OWNER_READ =
  "perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);";
const OWNER = "perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);";

export const sabotages = [
  // Quem publica, e o quê.
  inPublish("S1600", "qualquer conta publica", PLATFORM, ""),
  inside(VERSIONS)("S1601", "qualquer conta lê a lista das versões", PLATFORM, ""),
  inside(OVERVIEW)("S1602", "qualquer conta lê quem aceitou", PLATFORM, ""),
  inPublish("S1603", "texto sem mínimo", "between 200 and 100000", "between 0 and 100000"),
  inPublish(
    "S1604",
    "repetir o envio cria outra versão",
    "return v_same.version;",
    "p_version := p_version + 1; v_body := v_body || '.'; v_change := 'x';",
  ),
  inPublish(
    "S1605",
    "número já usado passa",
    "raise exception 'contract_version_taken';",
    "return p_version;",
  ),
  inPublish(
    "S1606",
    "versão nova com o mesmo texto",
    "if v_current.body = v_body then",
    "if false then",
  ),
  inPublish("S1607", "versão nova sem dizer o que mudou", "v_change is null or ", ""),
  inPublish("S1608", "quebras de linha do navegador", "E'\\r\\n', E'\\n'", "E'\\r\\n', E' \\n'"),
  inside("private.platform_contract_sha256()")(
    "S1609",
    "código que não é o do texto",
    "convert_to(new.body, 'UTF8')",
    "convert_to(new.title, 'UTF8')",
  ),
  // Quem aceita, e o quê.
  inAccept("S1610", "o administrador aceita", "array['owner']", "array['owner', 'admin']"),
  inAccept("S1611", "aceita sem conferir quem é", OWNER, ""),
  inAccept(
    "S1612",
    "a suspensa aceita",
    OWNER,
    "perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);",
  ),
  inAccept(
    "S1613",
    "aceita uma versão que não vale mais",
    "v_current.version is distinct from p_version or ",
    "",
  ),
  inAccept(
    "S1614",
    "aceita sem o código do texto",
    " or v_current.sha256 is distinct from p_sha256",
    "",
  ),
  inAccept(
    "S1615",
    "o piloto aceita",
    "if private.platform_contract_state(p_academy_id) = 'none' then",
    "if not exists (select 1 from public.platform_contract_versions) then",
  ),
  inAccept(
    "S1616",
    "o segundo toque dá erro",
    "if found then return v_at; end if;",
    "if found then raise exception 'contract_changed'; end if;",
  ),
  inAccept("S1617", "aceite sem nome", "if v_name is null then", "if false then"),
  // A situação.
  inState("S1618", "o piloto trava", "in ('trial', 'active')", "in ('trial', 'active', 'pilot')"),
  inState("S1619", "a suspensa trava", "s.stored_status in ('trial', 'active')", "true"),
  inState("S1620", "quem aceitou a anterior trava", "then 'outdated'", "then 'required'"),
  inState(
    "S1621",
    "o aceite de outra academia vale",
    "where a.academy_id = p_academy_id\n                   and a.version",
    "where a.version",
  ),
  inState("S1622", "sem versão publicada, trava", "then 'none'", "then 'required'"),
  // O que o dono lê.
  inside(STATUS)("S1623", "outra academia lê a situação", OWNER_READ, ""),
  inText("S1624", "outra academia lê o texto", OWNER_READ, ""),
  inside(MINE)("S1625", "outra academia vê os aceites", OWNER_READ, ""),
  inText(
    "S1626",
    "abre versão que não aceitou",
    " and (v.version = v_current or a.id is not null)",
    "",
  ),
  inside(STATUS)(
    "S1627",
    "não diz tudo o que mudou",
    "v.version > v_accepted",
    "v.version > v_accepted + 1",
  ),
  // Imutável.
  inGuard(
    "S1628",
    "a versão e o aceite mudam",
    "raise exception 'immutable_record';",
    "return new;",
  ),
  inGuard(
    "S1629",
    "o nome sai fora da exclusão da academia",
    "\n     and private.erasing_academy((v_old ->> 'academy_id')::uuid)",
    "",
  ),
  ["S1630 a versão é apagada", `drop trigger platform_contract_versions_no_delete on ${V};`],
  ["S1631 o aceite é apagado", `drop trigger platform_contract_acceptances_no_delete on ${A};`],
  // Acesso, Histórico e exclusão.
  ["S1632 a conta logada grava o aceite direto", `grant insert on ${A} to authenticated;`],
  ["S1633 o anônimo aceita", `grant execute on function ${ACCEPT} to anon;`],
  [
    "S1634 o Histórico guarda o nome de quem aceitou",
    `drop trigger platform_contract_acceptances_audit on ${A};
create trigger platform_contract_acceptances_audit after insert or update or delete on ${A}
  for each row execute function private.audit_row();`,
  ],
  [
    "S1635 a exclusão da academia deixa o nome e o e-mail",
    replaceInFunction(
      "S1635",
      ERASE,
      "and (t.accepted_name is not null or t.accepted_by is not null)",
      "and false",
    ),
  ],
  [
    "S1636 a exclusão da academia esquece a tabela",
    replaceInFunction("S1636", ERASE, ", 'platform_contract_acceptances']", "]"),
  ],
  // As condições da academia.
  inAccept(
    "S1637",
    "aceita condições que mudaram no meio",
    "private.platform_contract_terms_sha256(v_terms) is distinct from p_terms_sha256",
    "false",
  ),
  inTerms(
    "S1638",
    "as condições escondem o desconto",
    "then s.discount_percent end",
    "then null::integer end",
  ),
  inTerms(
    "S1639",
    "desconto vencido vira condição",
    "case when s.discount_until >= t.today then s.discount_cents end",
    "s.discount_cents",
  ),
  inTerms(
    "S1640",
    "primeira fatura no último dia do teste",
    "s.trial_ends_on + 1",
    "s.trial_ends_on",
  ),
  inTerms("S1641", "primeira fatura de quem já foi cobrado", "i.status <> 'cancelled'", "false"),
  inText(
    "S1642",
    "a cópia mostra as condições de hoje, e não as do aceite",
    "coalesce(a.terms, v_terms), private",
    "v_terms, private",
  ),
  inTerms("S1643", "primeira fatura no dia errado do mês", "+ s.due_day - 1", "+ s.due_day"),
  // O rascunho e os caracteres invisíveis.
  inPublish(
    "S1644",
    "a função não recusa rascunho",
    "raise exception 'contract_draft_marks';",
    "null;",
  ),
  inPublish(
    "S1645",
    "a função não recusa caractere invisível",
    "raise exception 'contract_invisible_chars';",
    "null;",
  ),
  inside("private.has_draft_mark(text)")("S1646", "colchete passa", "p_text ~ '[\\[\\]]' or ", ""),
  inside("private.has_draft_mark(text)")(
    "S1647",
    "(planejado) passa",
    " or p_text ~* '\\(\\s*planejado\\s*\\)'",
    "",
  ),
  inside("private.has_invisible_text(text)")(
    "S1648",
    "o separador de linha passa",
    "\\u2028-\\u202E",
    "\\u202A-\\u202E",
  ),
  inside("private.has_invisible_text(text)")("S1649", "o hífen invisível passa", "\\u00AD", ""),
  // A exclusão da academia não deixa ligação com a pessoa.
  [
    "S1650 o código da conta fica no aceite",
    `${replaceInFunction("S1650a", GUARD, "     and v_new -> 'accepted_by' = 'null'::jsonb\n", "")}
${replaceInFunction("S1650b", ERASE, ", accepted_by = null\n", "\n")}`,
  ],
  [
    "S1651 o código da conta fica no Histórico",
    replaceInFunction(
      "S1651",
      ERASE,
      "new_data = l.new_data - 'accepted_by'",
      "new_data = l.new_data",
    ),
  ],
  [
    "S1652 o autor fica no Histórico",
    replaceInFunction("S1652", ERASE, "set actor_id = gen_random_uuid(), old_data", "set old_data"),
  ],
];
