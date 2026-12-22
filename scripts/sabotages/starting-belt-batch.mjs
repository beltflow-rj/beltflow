// Sprint 10d: confirmar faixas em lista (20270101001000, S740 a S769).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "10d-faixas";
export const files = ["60_starting_belt_batch"];

const QUEUE = "public.starting_belt_queue(uuid)";
const BATCH = "public.confirm_starting_belts(uuid, jsonb)";
const CORE =
  "private.confirm_starting_belt_core(uuid, public.instructors, uuid, uuid, smallint, date, date, public.belt_color, text, text)";
const SUGGESTED = "private.suggested_starting_belt(public.students, date)";
const CLEAR = "private.clear_declared_belt_dates()";

export const sabotages = [
  // ------------------------------------------------------------------ as datas da planilha
  [
    "S740 o financeiro lê as datas de faixa (D-S4-13)",
    "alter policy student_declared_belt_dates_select on public.student_declared_belt_dates using (private.is_academy_member(academy_id));",
  ],
  [
    "S741 qualquer conta logada lê as datas de qualquer academia",
    "alter policy student_declared_belt_dates_select on public.student_declared_belt_dates using (true);",
  ],
  [
    "S742a datas com escrita direta",
    "grant insert, update, delete on public.student_declared_belt_dates to authenticated;",
  ],
  [
    "S742b a chave de serviço lê as datas",
    "grant select on public.student_declared_belt_dates to service_role;",
  ],
  [
    "S743a linha sem data nenhuma",
    "alter table public.student_declared_belt_dates drop constraint student_declared_belt_dates_any;",
  ],
  [
    "S743b data infinita",
    "alter table public.student_declared_belt_dates drop constraint student_declared_belt_dates_finite;",
  ],
  [
    "S743c último grau antes da entrada na faixa",
    "alter table public.student_declared_belt_dates drop constraint student_declared_belt_dates_order;",
  ],
  [
    "S744 datas de um aluno gravadas na academia errada",
    `alter table public.student_declared_belt_dates drop constraint student_declared_belt_dates_academy_id_student_id_fkey;
     alter table public.student_declared_belt_dates add foreign key (student_id) references public.students (id) on delete cascade;`,
  ],
  [
    "S745 mudar a faixa declarada deixa as datas antigas (D-10d-9)",
    "drop trigger students_declared_belt_changed on public.students;",
  ],
  [
    "S746 mudar só o grau deixa a data do grau antigo",
    replaceInFunction(
      "S746",
      CLEAR,
      "update public.student_declared_belt_dates d set degree_since = null\n    where d.student_id = new.id and d.degree_since is not null;",
      "null;",
    ),
  ],
  [
    "S747a mudar só o grau apaga também a data da faixa",
    replaceInFunction("S747a", CLEAR, " and d.belt_since is null;", ";"),
  ],
  [
    "S747b sem a data do grau, a linha vazia trava a ficha do aluno",
    replaceInFunction(
      "S747b",
      CLEAR,
      "delete from public.student_declared_belt_dates d where d.student_id = new.id and d.belt_since is null;",
      "",
    ),
  ],
  [
    "S748 trocar grau vazio por 0 apaga a data",
    `drop trigger students_declared_belt_changed on public.students;
     create trigger students_declared_belt_changed after update of declared_belt, declared_degree on public.students
       for each row when (new.declared_belt is distinct from old.declared_belt or new.declared_degree is distinct from old.declared_degree)
       execute function private.clear_declared_belt_dates();`,
  ],
  [
    "S749a datas fora do histórico",
    "drop trigger student_declared_belt_dates_audit on public.student_declared_belt_dates;",
  ],
  [
    "S749b histórico das datas sem o nome do aluno",
    replaceInFunction(
      "S749b",
      "private.audit_subject(uuid, text, jsonb)",
      "'student_declared_belt_dates', ",
      "",
    ),
  ],
  [
    "S749c histórico esconde o valor da data",
    "update private.audit_field_map set show_value = false where entity = 'student_declared_belt_dates';",
  ],
  // ------------------------------------------------------------------ a lista
  [
    "S750 lista aberta ao professor sem a marca de aprovador",
    replaceInFunction(
      "S750",
      QUEUE,
      "if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then",
      "if false then",
    ),
  ],
  [
    "S751 lista aberta ao administrador",
    replaceInFunction(
      "S751",
      QUEUE,
      "array['owner', 'instructor']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S752 lista fecha na academia suspensa",
    replaceInFunction("S752", QUEUE, "private.require_read_role(", "private.require_role("),
  ],
  [
    "S753 lista mostra aluno inativo e cancelado",
    replaceInFunction("S753", QUEUE, "private.student_graduable(s)", "s.archived_at is null"),
  ],
  [
    "S754 quem teve a faixa anulada some da lista",
    replaceInFunction("S754", QUEUE, " and h.voided_at is null", ""),
  ],
  [
    "S755 trilha adulta só a partir de 18 na sugestão",
    replaceInFunction("S755", SUGGESTED, ">= 16", ">= 18"),
  ],
  [
    "S756a faixa infantil sugerida na trilha adulta",
    replaceInFunction(
      "S756a",
      SUGGESTED,
      "private.kids_group(p_student.declared_belt) is not null",
      "false",
    ),
  ],
  [
    "S756b faixa adulta sugerida pela idade",
    replaceInFunction(
      "S756b",
      SUGGESTED,
      "when p_student.declared_belt <> 'white' then 'adults'::public.belt_track",
      "",
    ),
  ],
  [
    "S757 lista oferece faixa desligada nos critérios",
    replaceInFunction("S757", QUEUE, " and l.active", ""),
  ],
  [
    "S758 lista oferece grau acima do limite da faixa",
    replaceInFunction("S758", QUEUE, " or p.degree > p.max_degrees", ""),
  ],
  [
    "S759 lista não avisa do próprio registro nem do filho",
    replaceInFunction("S759", QUEUE, "private.acts_on_own_student(p.id)", "false"),
  ],
  [
    "S760a lista não avisa da idade abaixo da regra",
    replaceInFunction("S760a", QUEUE, "a.year_age < r.min_age", "false"),
  ],
  [
    "S760b lista não avisa da reconfirmação",
    replaceInFunction(
      "S760b",
      QUEUE,
      "exists (select 1 from public.graduations h where h.student_id = s.id) then 'reconfirmation'",
      "false then 'reconfirmation'",
    ),
  ],
  [
    "S761a data que hoje não vale aparece na lista",
    replaceInFunction(
      "S761a",
      QUEUE,
      "case when d.belt_since between s.birth_date and v_today then d.belt_since end",
      "d.belt_since",
    ),
  ],
  [
    "S761b data do grau para quem não tem grau",
    replaceInFunction("S761b", QUEUE, "g.degree > 0 and ", ""),
  ],
  // ------------------------------------------------------------------ o lote
  [
    "S762 lote aberto a qualquer professor (sem a marca)",
    replaceInFunction(
      "S762",
      BATCH,
      "v_profile := private.require_approver(p_academy_id);",
      "perform private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);\n  select * into v_profile from public.instructors i where i.academy_id = p_academy_id and i.active limit 1;",
    ),
  ],
  [
    "S763 lote grava as linhas certas mesmo com erro em outra",
    replaceInFunction(
      "S763",
      BATCH,
      "if cardinality(array_remove(v_errors, null)) > 0 then raise exception sqlstate 'U0001'; end if;",
      "",
    ),
  ],
  [
    "S764 aluno de outra academia entra no lote",
    replaceInFunction(
      "S764",
      CORE,
      " and s.academy_id = p_academy_id for no key update",
      " for no key update",
    ),
  ],
  [
    "S765 ficha corrigida depois que a lista abriu entra com a faixa antiga",
    replaceInFunction(
      "S765",
      BATCH,
      "if not exists (\n          select 1",
      "if false and not exists (\n          select 1",
    ),
  ],
  [
    "S766a erro inesperado vira motivo de linha",
    replaceInFunction(
      "S766a",
      BATCH,
      "exception when raise_exception then\n        if sqlerrm <> all (v_row_keys) then raise; end if;",
      "exception when others then",
    ),
  ],
  [
    "S766b uma recusa do núcleo derruba o lote sem dizer de quem é",
    replaceInFunction("S766b", BATCH, "'degree_out_of_range', ", ""),
  ],
  [
    "S767a data brasileira aceita com o dia e o mês trocados",
    replaceInFunction("S767a", BATCH, "'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'", "'^[0-9/-]{10}$'"),
  ],
  [
    "S767b lote aceita chave a mais em silêncio",
    replaceInFunction(
      "S767b",
      BATCH,
      "e.item - array['student_id', 'level_id', 'degree', 'belt_since', 'degree_since'] = '{}'::jsonb\n        and ",
      "",
    ),
  ],
  [
    "S768a aluno repetido no mesmo lote",
    replaceInFunction("S768a", BATCH, "<> cardinality(v_students) then", "< 0 then"),
  ],
  [
    "S768b lote sem o limite de 50",
    replaceInFunction("S768b", BATCH, "not between 1 and 50", "not between 1 and 500"),
  ],
  [
    "S769a lote trava os alunos na ordem enviada (dois lotes se cruzam)",
    replaceInFunction(
      "S769a",
      BATCH,
      "\n  order by s.id for no key update;",
      "\n  for no key update;",
    ),
  ],
  [
    "S769b lote confirma o que precisa de justificativa",
    replaceInFunction(
      "S769b",
      BATCH,
      "v_degree_since[i], null, null, null)",
      "v_degree_since[i], null, null, 'Confirmado em lote.')",
    ),
  ],
  [
    "S769c resposta fora da ordem enviada",
    replaceInFunction("S769c", BATCH, "order by u.n;", "order by u.student_id;"),
  ],
  [
    "S769d lote volta a barrar a chamada e as mensalidades (FOR UPDATE)",
    replaceInFunction(
      "S769d",
      BATCH,
      "order by s.id for no key update;",
      "order by s.id for update;",
    ),
  ],
  [
    "S769e núcleo volta a barrar a chamada e as mensalidades (FOR UPDATE)",
    replaceInFunction(
      "S769e",
      CORE,
      "s.academy_id = p_academy_id for no key update;",
      "s.academy_id = p_academy_id for update;",
    ),
  ],
  [
    "S769f núcleo confirma sem travar o aluno",
    replaceInFunction(
      "S769f",
      CORE,
      "s.academy_id = p_academy_id for no key update;",
      "s.academy_id = p_academy_id;",
    ),
  ],
];
