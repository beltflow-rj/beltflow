// Apagar uma academia (20270101001400, S982 a S998).
import { replaceInFunction } from "../lib/sabotage.mjs";

const ERASE = "private.erase_academy(uuid, text)";
const MARK = "private.erasing_academy(uuid)";

export const sprint = "apagar-academia";
export const files = ["64_erase_academy"];
export const sabotages = [
  [
    "S982 a marca vale para qualquer academia",
    replaceInFunction("S982", MARK, "= p_academy_id::text", "<> ''"),
  ],
  [
    "S983 a marca vale com o contrato valendo",
    replaceInFunction("S983", MARK, "and s.stored_status = 'cancelled'", ""),
  ],
  [
    "S984 a fatura da BeltFlow também sai",
    replaceInFunction(
      "S984",
      "private.forbid_change()",
      "tg_table_name in (",
      "tg_table_name in ('platform_invoices', ",
    ),
  ],
  [
    "S985 a marca deixa alterar um pagamento",
    replaceInFunction(
      "S985",
      "private.payments_guard()",
      "begin\n",
      "begin\n  if private.erasing_academy(old.academy_id) then return coalesce(new, old); end if;\n",
    ),
  ],
  [
    "S986 apaga com o contrato só suspenso",
    replaceInFunction(
      "S986",
      ERASE,
      "if v_status is distinct from 'cancelled'",
      "if v_status = 'active'",
    ),
  ],
  [
    "S987 qualquer endereço confirma",
    replaceInFunction("S987", ERASE, "p_confirm_slug <> v_academy.slug", "false"),
  ],
  [
    "S988 tabela nova passa calada",
    replaceInFunction("S988", ERASE, "if v_unknown is not null then", "if false then"),
  ],
  [
    "S989 a prévia grava",
    replaceInFunction(
      "S989",
      ERASE,
      "if p_confirm_slug is null then raise exception using errcode",
      "if false then raise exception using errcode",
    ),
  ],
  [
    "S990 apaga de todas as academias",
    replaceInFunction(
      "S990",
      ERASE,
      "delete from public.%I t where t.academy_id = $1",
      "delete from public.%I t where $1 is not null",
    ),
  ],
  [
    "S991 os contatos da academia ficam",
    replaceInFunction(
      "S991",
      ERASE,
      "set phone = null, city = null, state = null",
      "set phone = null",
    ),
  ],
  [
    "S992 o histórico fica com os dados",
    replaceInFunction("S992", ERASE, "l.entity not like 'platform\\_%'", "l.entity = 'students'"),
  ],
  [
    "S993 rodar de novo apaga o registro da exclusão",
    replaceInFunction(
      "S993",
      ERASE,
      "and not (l.entity = 'academies' and l.action = 'delete')",
      "",
    ),
  ],
  [
    "S994 a conta usada em outra academia entra na lista",
    replaceInFunction("S994", ERASE, "where private.account_uses(a.id) = 0 ", ""),
  ],
  [
    "S996 quem nunca aceitou o convite fica para trás",
    replaceInFunction(
      "S996",
      ERASE,
      "where lower(u.email) in (",
      "where false and lower(u.email) in (",
    ),
  ],
  [
    "S997 convite aberto em outra academia não protege a conta",
    replaceInFunction(
      "S997",
      "private.account_uses(uuid)",
      "where u.id = p_profile_id",
      "where false",
    ),
  ],
  [
    "S998 a Plataforma recria o site de quem saiu",
    replaceInFunction(
      "S998",
      "public.platform_save_academy_site(text, text, text, text, text, text, text, text, text)",
      "and b.stored_status = 'cancelled'",
      "and false",
    ),
  ],
  [
    "S995 a API executa a exclusão",
    "grant execute on function private.erase_academy(uuid, text) to authenticated;",
  ],
];
