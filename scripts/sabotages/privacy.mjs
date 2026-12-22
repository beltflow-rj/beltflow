// Revisão geral antes do piloto: exclusão a pedido e foto (20270101000910, S880 a S899).
import { replaceInFunction } from "../lib/sabotage.mjs";

const STUDENT = "private.erase_student(uuid, boolean)";
const GUARDIAN = "private.erase_guardian(uuid, boolean)";

export const sprint = "revisao-privacidade";
export const files = ["57_privacy"];
export const sabotages = [
  [
    "S880 a chave de serviço executa a exclusão",
    `grant execute on function ${STUDENT} to service_role;`,
  ],
  [
    "S881 a prévia grava",
    replaceInFunction(
      "S881",
      STUDENT,
      "if p_commit is not true then raise exception using errcode = 'BFPRV', message = 'preview'; end if;",
      "",
    ),
  ],
  [
    "S882 p_commit nulo grava",
    replaceInFunction("S882", STUDENT, "if p_commit is not true then", "if not p_commit then"),
  ],
  [
    "S883 a marca fica ligada depois da função",
    replaceInFunction(
      "S883",
      STUDENT,
      "perform set_config('beltflow.privacy_erasure', 'off', true);",
      "",
    ),
  ],
  [
    "S884 com a marca, a guarda da graduação aceita qualquer coluna",
    replaceInFunction(
      "S884",
      "private.graduations_guard()",
      `if (to_jsonb(new) - array['justification', 'notes', 'void_reason'])
         = (to_jsonb(old) - array['justification', 'notes', 'void_reason'])
       and new.notes is null`,
      "if new.notes is null",
    ),
  ],
  [
    "S885 com a marca, a graduação aceita DELETE",
    replaceInFunction(
      "S885",
      "private.graduations_guard()",
      "if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;",
      "if tg_op = 'DELETE' then if current_setting('beltflow.privacy_erasure', true) = 'on' then return old; end if; raise exception 'immutable_record'; end if;",
    ),
  ],
  [
    "S886 com a marca, o texto troca por qualquer outro",
    replaceInFunction(
      "S886",
      "private.is_erased_text(text, text)",
      "p_new is null or (p_old is not null and p_new = 'Removido a pedido')",
      "true",
    ),
  ],
  [
    "S887 com a marca, o certificado cancelado volta a valer",
    replaceInFunction(
      "S887",
      "private.certificates_guard()",
      `and new.revoked_at is not null and new.revoked_at = coalesce(old.revoked_at, new.revoked_at)
       and new.revocation_reason = 'Removido a pedido'`,
      "",
    ),
  ],
  [
    "S888 com a marca, o valor do pagamento muda",
    replaceInFunction(
      "S888",
      "private.payments_guard()",
      "if (to_jsonb(new) - array['reference', 'reversal_reason']) = (to_jsonb(old) - array['reference', 'reversal_reason'])",
      "if true",
    ),
  ],
  [
    "S889 as observações do aluno ficam",
    replaceInFunction(
      "S889",
      STUDENT,
      "delete from public.student_notes n where n.student_id = v_s.id;",
      "",
    ),
  ],
  [
    "S890 o motivo do estorno fica",
    replaceInFunction(
      "S890",
      STUDENT,
      "reference = null, reversal_reason = case when p.reversed_at is not null then 'Removido a pedido' end",
      "reference = null",
    ),
  ],
  [
    "S891 a exclusão muda a data de matrícula (os Resultados do passado mudam)",
    replaceInFunction(
      "S891",
      STUDENT,
      "status = 'cancelled', archived_at",
      "enrolled_on = current_date, status = 'cancelled', archived_at",
    ),
  ],
  [
    "S892 o responsável que tem outro aluno também é apagado",
    replaceInFunction(
      "S892",
      STUDENT,
      "if v_guardian.has_student then",
      "if v_guardian.has_student and false then",
    ),
  ],
  [
    "S893 a conta usada em outro cadastro perde o nome",
    replaceInFunction(
      "S893",
      "private.erase_accounts(uuid, uuid[])",
      "if private.account_uses(v_id) > 0 then",
      "if false then",
    ),
  ],
  [
    "S894 o Histórico guarda o que saiu",
    replaceInFunction(
      "S894",
      "private.audit_without_personal_data(text, jsonb)",
      "and m.show_value",
      "",
    ),
  ],
  [
    "S895 o resultado de campeonato fica fora da limpeza do Histórico",
    replaceInFunction(
      "S895",
      STUDENT,
      "or (l.entity = 'competition_results' and coalesce(l.new_data, l.old_data) ->> 'entry_id' = any (v_entries))",
      "",
    ),
  ],
  [
    "S896 rodar de novo grava outra linha no Histórico",
    replaceInFunction(
      "S896",
      STUDENT,
      "if exists (select 1 from jsonb_array_elements(v_report) r where (r.value ->> 'affected')::integer > 0) then",
      "if true then",
    ),
  ],
  [
    "S897 o responsável vinculado a um aluno pode ser apagado",
    replaceInFunction(
      "S897",
      GUARDIAN,
      "if exists (select 1 from public.student_guardians sg where sg.guardian_id = v_g.id) then",
      "if false then",
    ),
  ],
  [
    "S898 a conversão guarda as notas do interessado",
    replaceInFunction(
      "S898",
      "public.convert_lead_to_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text, text, text, text, public.guardian_relationship, boolean)",
      "where e.lead_id = v_lead.id and (e.note is not null or e.outcome is not null);",
      "where false;",
    ),
  ],
  [
    "S899 a rotina diária não apaga o código do IP vencido",
    replaceInFunction(
      "S899",
      "public.anonymize_stale_leads(timestamptz)",
      "where r.window_start < p_now - interval '25 hours'",
      "where false",
    ),
  ],
  [
    "S960 apaga também o motivo fixo da planilha (o aluno antigo vira matrícula nova)",
    replaceInFunction(
      "S960",
      STUDENT,
      "e.reason not in ('Cadastro', 'Importação de planilha')",
      "e.reason is not null",
    ),
  ],
  [
    "S961 o motivo que alguém escreveu fica",
    replaceInFunction(
      "S961",
      STUDENT,
      "e.reason not in ('Cadastro', 'Importação de planilha')",
      "e.reason = 'Cadastro'",
    ),
  ],
  [
    "S962 a função não fala do responsável já desvinculado",
    replaceInFunction("S962", STUDENT, "where g.id = any (v_unlinked)", "where false"),
  ],
  [
    "S963 o aluno removido volta a pedir certificado",
    replaceInFunction(
      "S963",
      "private.graduation_certifiable(uuid)",
      "if private.is_erased_student(v_g.student_id) then return false; end if;",
      "",
    ),
  ],
  [
    "S964 o certificado cancelado do aluno removido fica na tela Certificados",
    replaceInFunction(
      "S964",
      "public.certificate_candidates(uuid, date, date, uuid)",
      "and not private.is_erased_student(g.student_id)",
      "",
    ),
  ],
  [
    "S965 a exclusão não espera a mensalidade que está sendo paga",
    replaceInFunction(
      "S965",
      STUDENT,
      "perform 1 from public.invoices i where i.student_id = v_s.id order by i.id for update;",
      "",
    ),
  ],
];
