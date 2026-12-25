// Sprint 10d: turma, plano e datas de faixa pela planilha (20270101001100, S770 a S799).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "10d-importacao";
export const files = ["61_import_classes_plans"];

const IMPORT = "public.import_students(uuid, jsonb, text, boolean, date)";
const CLASSES = "private.import_row_classes(jsonb)";
const inImport = (id, text, from, to) => [`${id} ${text}`, replaceInFunction(id, IMPORT, from, to)];

const FILL_BELT = `            if v_fill_belt then
              update public.students s
              set declared_belt = v_belt::public.belt_color, declared_degree = v_degree_raw::smallint
              where s.id = v_id and s.academy_id = p_academy_id;
            end if;
`;
const FILL_DATES = `            if v_belt_since is not null or v_degree_since is not null then
              insert into public.student_declared_belt_dates as d
                (student_id, academy_id, belt_since, degree_since, created_by)
              values (v_id, p_academy_id, v_belt_since, v_degree_since, v_actor)
              on conflict (student_id) do update
                set belt_since = coalesce(d.belt_since, excluded.belt_since),
                    degree_since = coalesce(d.degree_since, excluded.degree_since);
            end if;
`;

const INVOICE_LOCK = `    if exists (select 1 from jsonb_array_elements(p_rows) as r(value) where jsonb_typeof(r.value -> 'plan_id') <> 'null') then
      perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
    end if;
`;
const ROWS_LOCKED = "    order by s.id for no key update of s;\n";
const KEPT_GUARDIAN = "            v_gid := (v_g_found ->> 'id')::uuid;";

export const sabotages = [
  // ------------------------------------------------------------------ recusa da planilha inteira
  inImport(
    "S770a",
    "a turma de outra academia passa na conferência",
    "where c.academy_id = p_academy_id and c.id = any (v_sheet_ids) and c.archived_at is null)",
    "where c.id = any (v_sheet_ids) and c.archived_at is null)",
  ),
  inImport(
    "S770b",
    "a turma arquivada passa",
    "where c.academy_id = p_academy_id and c.id = any (v_sheet_ids) and c.archived_at is null)",
    "where c.academy_id = p_academy_id and c.id = any (v_sheet_ids))",
  ),
  inImport(
    "S771a",
    "o plano de outra academia passa na conferência",
    "where p.academy_id = p_academy_id and p.id = any (v_sheet_ids) and p.archived_at is null)",
    "where p.id = any (v_sheet_ids) and p.archived_at is null)",
  ),
  inImport(
    "S771b",
    "o plano arquivado passa",
    "where p.academy_id = p_academy_id and p.id = any (v_sheet_ids) and p.archived_at is null)",
    "where p.academy_id = p_academy_id and p.id = any (v_sheet_ids))",
  ),
  [
    "S772a turma repetida ou com id malformado passa",
    replaceInFunction(
      "S772a",
      CLASSES,
      "<> cardinality(v_ids) then return null;",
      "> cardinality(v_ids) then return null;",
    ),
  ],
  [
    "S772b mais de cinco turmas na linha",
    replaceInFunction(
      "S772b",
      CLASSES,
      "jsonb_array_length(v_list) > 5",
      "jsonb_array_length(v_list) > 50",
    ),
  ],
  [
    "S772c turma fora de uma lista é ignorada em silêncio",
    replaceInFunction(
      "S772c",
      CLASSES,
      "<> 'array' then return null;",
      "<> 'array' then return '{}';",
    ),
  ],
  inImport(
    "S772d",
    "a turma malformada é ignorada em silêncio",
    "filter (where u.id is not null or k.ids is null)",
    "filter (where u.id is not null)",
  ),
  inImport(
    "S772e",
    "o plano com id malformado é ignorado em silêncio",
    "where jsonb_typeof(r.value -> 'plan_id') <> 'null';",
    "where private.import_uuid(r.value -> 'plan_id') is not null;",
  ),
  inImport(
    "S773a",
    "o administrador liga aluno a plano (D-S5-5)",
    "if private.actor_role(p_academy_id) is distinct from 'owner' then raise exception 'import_plan_forbidden'; end if;",
    "",
  ),
  inImport(
    "S773b",
    "o administrador fica sabendo se o plano existe",
    "if private.actor_role(p_academy_id) is distinct from 'owner' then",
    "if private.actor_role(p_academy_id) is distinct from 'owner' and array_position(v_sheet_ids, null) is null then",
  ),
  inImport(
    "S774a",
    "plano sem mês de início",
    "if p_plans_from is null\n       or p_plans_from not in",
    "if p_plans_from not in",
  ),
  inImport(
    "S774b",
    "o plano começa num dia que ninguém escolheu",
    "or p_plans_from not in (v_today, ",
    "or p_plans_from not in (v_today, v_today - 1, ",
  ),
  inImport(
    "S774c",
    "o hoje é o do servidor, não o da academia",
    "v_today := private.today_in(p_academy_id);",
    "v_today := (now() at time zone 'UTC')::date;",
  ),
  // ------------------------------------------------------------------ erro só da linha
  inImport(
    "S775a",
    "vencimento sem conferência",
    "v_err := 'import_due_day_invalid';",
    "v_err := null;",
  ),
  inImport(
    "S775b",
    "vencimento conferido em linha sem plano",
    "elsif v_plan_id is not null\n            and (char_length(v_row ->> 'due_day') > 40 or",
    "elsif (char_length(v_row ->> 'due_day') > 40 or",
  ),
  inImport(
    "S775c",
    "vencimento sem tamanho máximo",
    "char_length(v_row ->> 'due_day') > 40 or ",
    "",
  ),
  inImport("S776a", "faixa no futuro", "or v_belt_since > v_today))", "))"),
  inImport("S776b", "grau no futuro", "or v_degree_since > v_today))", "))"),
  inImport("S776c", "faixa antes do nascimento", "or v_belt_since < v_birth or", "or"),
  inImport("S776d", "grau antes do nascimento", "or v_degree_since < v_birth or", "or"),
  inImport(
    "S776e",
    "grau antes da faixa",
    "\n            or v_degree_since < v_belt_since then",
    " then",
  ),
  inImport(
    "S776f",
    "data da faixa ilegível some em silêncio",
    "and (v_belt_since is null or v_belt_since < v_birth",
    "and (v_belt_since < v_birth",
  ),
  // ------------------------------------------------------------------ aluno novo
  inImport(
    "S777a",
    "o afastado nasce cobrado (D-10d-7)",
    "if v_status in ('active', 'experimental') then v_link := v_plan_id; end if;",
    "if v_status <> 'inactive' then v_link := v_plan_id; end if;",
  ),
  inImport(
    "S777b",
    "o afastado fica sem turma",
    "if v_status <> 'inactive' then v_join := v_class_ids; end if;",
    "if v_status in ('active', 'experimental') then v_join := v_class_ids; end if;",
  ),
  inImport(
    "S777c",
    "o menor que entra inativo vai para a turma",
    "if v_status <> 'inactive' then v_join := v_class_ids; end if;",
    "v_join := v_class_ids;",
  ),
  inImport(
    "S777d",
    "a planilha não aceita afastado",
    "v_status not in ('active', 'experimental', 'on_leave') then",
    "v_status not in ('active', 'experimental') then",
  ),
  inImport(
    "S778a",
    "as datas do aluno novo se perdem",
    "          if v_belt_since is not null or v_degree_since is not null then\n            insert into",
    "          if false then\n            insert into",
  ),
  inImport(
    "S778b",
    "as datas não dizem quem importou",
    "            values (v_id, p_academy_id, v_belt_since, v_degree_since, v_actor);",
    "            values (v_id, p_academy_id, v_belt_since, v_degree_since, null);",
  ),
  inImport(
    "S778c",
    "o evento de nascimento muda de motivo (Resultados procura por ele)",
    "'Importação de planilha', v_actor)",
    "'Importação', v_actor)",
  ),
  inImport(
    "S778d",
    "o plano começa hoje, qualquer que seja a escolha",
    "public.subscribe_student(v_id, v_link, p_plans_from,",
    "public.subscribe_student(v_id, v_link, v_today,",
  ),
  // ------------------------------------------------------------------ quem já está cadastrado
  inImport(
    "S779a",
    "quem já está numa turma ganha outra",
    "if v_training and not v_now.in_class then",
    "if v_training then",
  ),
  inImport(
    "S779b",
    "matrícula encerrada conta como turma",
    "where e.student_id = s.id and e.ends_on is null and c.archived_at is null) as in_class",
    "where e.student_id = s.id and c.archived_at is null) as in_class",
  ),
  inImport(
    "S779c",
    "turma arquivada conta como turma",
    "where e.student_id = s.id and e.ends_on is null and c.archived_at is null) as in_class",
    "where e.student_id = s.id and e.ends_on is null) as in_class",
  ),
  inImport(
    "S780a",
    "o plano de antes é trocado",
    "and not v_now.has_plan then v_link := v_plan_id;",
    "then v_link := v_plan_id;",
  ),
  inImport("S780b", "plano anulado conta como plano", "and u.voided_at is null\n", "\n"),
  inImport(
    "S780c",
    "plano encerrado antes do início conta como plano",
    "and coalesce(u.ends_on, 'infinity'::date) >= p_plans_from) as has_plan",
    ") as has_plan",
  ),
  inImport(
    "S780d",
    "plano que alcança o dia do início não é visto",
    "and coalesce(u.ends_on, 'infinity'::date) >= p_plans_from) as has_plan",
    "and coalesce(u.ends_on, 'infinity'::date) > p_plans_from) as has_plan",
  ),
  inImport(
    "S781a",
    "a ficha afastada ganha plano",
    "if v_now.status in ('active', 'experimental') and not v_now.has_plan",
    "if v_training and not v_now.has_plan",
  ),
  inImport(
    "S781b",
    "vale a situação da planilha, não a da ficha",
    "if v_now.status in ('active', 'experimental') and not v_now.has_plan",
    "if v_status in ('active', 'experimental') and not v_now.has_plan",
  ),
  inImport(
    "S781c",
    "a ficha inativa é completada sem aviso",
    "if not v_training and (cardinality(v_class_ids) > 0 or v_plan_id is not null) then",
    "if false then",
  ),
  inImport(
    "S781d",
    "a ficha arquivada é completada",
    "from public.students s where s.academy_id = p_academy_id and s.archived_at is null\n        group by 1",
    "from public.students s where s.academy_id = p_academy_id\n        group by 1",
  ),
  inImport(
    "S782a",
    "com dois homônimos, completa um deles",
    "coalesce(jsonb_array_length(v_live -> v_key), 0) < 2",
    "coalesce(jsonb_array_length(v_live -> v_key), 0) < 9",
  ),
  inImport(
    "S782b",
    "quem é de outra academia conta como cadastrado aqui",
    "from public.students s where s.academy_id = p_academy_id) k;",
    "from public.students s) k;",
  ),
  inImport(
    "S782c",
    "a ficha igual de outra academia conta como homônima",
    "from public.students s where s.academy_id = p_academy_id and s.archived_at is null\n        group by 1",
    "from public.students s where s.archived_at is null\n        group by 1",
  ),
  inImport(
    "S783a",
    "a faixa da ficha é trocada",
    "v_belt is not null and v_now.belt is null and not v_now.graduated",
    "v_belt is not null and not v_now.graduated",
  ),
  inImport(
    "S783b",
    "a faixa entra em quem tem graduação valendo",
    "v_belt is not null and v_now.belt is null and not v_now.graduated",
    "v_belt is not null and v_now.belt is null",
  ),
  inImport(
    "S783c",
    "graduação anulada não impede de completar a faixa",
    "where g.student_id = s.id) as graduated",
    "where g.student_id = s.id and g.voided_at is null) as graduated",
  ),
  inImport(
    "S784a",
    "a data de uma faixa entra na ficha de outra (D-10d-8)",
    "if v_now.ranked or v_belt is distinct from v_now.belt then",
    "if v_now.ranked then",
  ),
  inImport(
    "S784b",
    "a data declarada entra em quem tem graduação valendo",
    "if v_now.ranked or v_belt is distinct from v_now.belt then",
    "if v_belt is distinct from v_now.belt then",
  ),
  inImport(
    "S784c",
    "graduação anulada impede as datas",
    "and g.voided_at is null) as ranked",
    ") as ranked",
  ),
  inImport(
    "S784d",
    "a data de um grau entra na ficha de outro",
    " or coalesce(v_degree_raw::integer, 0) <> v_now.degree then",
    " then",
  ),
  inImport(
    "S785a",
    "a data que já estava na ficha é trocada",
    "set belt_since = coalesce(d.belt_since, excluded.belt_since)",
    "set belt_since = excluded.belt_since",
  ),
  inImport(
    "S785b",
    "data que já existe conta como completada, e a segunda prévia tem o que fazer",
    "if v_now.belt_since is not null then v_belt_since := null; end if;",
    "",
  ),
  inImport(
    "S785c",
    "datas que não combinam chegam ao CHECK da tabela",
    "if coalesce(v_degree_since, v_now.degree_since) < coalesce(v_belt_since, v_now.belt_since) then",
    "if false then",
  ),
  inImport(
    "S785d",
    "as datas que sobravam sem faixa seguram as da linha",
    "              v_now.belt_since := null;\n",
    "",
  ),
  inImport(
    "S786",
    "a faixa é gravada depois das datas, e o gatilho as apaga",
    `${FILL_BELT}${FILL_DATES}`,
    `${FILL_DATES}${FILL_BELT}`,
  ),
  inImport(
    "S787",
    "a linha repetida completa de novo",
    "v_seen := jsonb_set(v_seen, array[v_key], to_jsonb(v_i));",
    "",
  ),
  // ------------------------------------------------------------------ registro, histórico e retorno
  inImport(
    "S788a",
    "o registro não conta as turmas",
    "v_class_count := v_class_count + cardinality(v_join);",
    "",
  ),
  inImport(
    "S788b",
    "o registro não conta os planos",
    "if v_link is not null then v_plan_count := v_plan_count + 1; end if;",
    "",
  ),
  inImport("S788c", "o registro não conta os completados", "v_completed := v_completed + 1;", ""),
  [
    "S789a o registro sem o teto de 1.000 linhas",
    "alter table public.student_imports drop constraint student_imports_counts;",
  ],
  [
    "S789b o Histórico não mostra as turmas",
    "delete from private.audit_field_map where entity = 'student_imports' and column_name = 'class_count';",
  ],
  inImport(
    "S790a",
    "o retorno diz que a faixa entrou quando só entraram as datas",
    "belt_filled := v_outcome = 'completed' and v_fill_belt;",
    "belt_filled := v_outcome = 'completed' and v_belt is not null;",
  ),
  inImport(
    "S790b",
    "a prévia completa a ficha",
    "          if v_commit then\n            v_id := v_now.id;",
    "          if true then\n            v_id := v_now.id;",
  ),
  // ------------------------------------------------------------------ travas, grants e catálogo
  inImport(
    "S791a",
    "as fichas não são travadas",
    "order by s.id for no key update of s;",
    "order by s.id;",
  ),
  inImport(
    "S791b",
    "as fichas são travadas fora da ordem de id",
    "order by s.id for no key update of s;",
    "for no key update of s;",
  ),
  inImport(
    "S791c",
    "a turma pode ser arquivada no meio",
    "order by c.id for share;",
    "order by c.id;",
  ),
  inImport(
    "S791d",
    "o plano pode ser arquivado no meio",
    "order by p.id for share;",
    "order by p.id;",
  ),
  inImport(
    "S791e",
    "a prévia trava as fichas",
    "  if v_commit then\n    -- As fichas que a planilha pode completar",
    "  if true then\n    -- As fichas que a planilha pode completar",
  ),
  ["S792a anon executa a importação", `grant execute on function ${IMPORT} to anon;`],
  [
    "S792b a chave de serviço executa a importação",
    `grant execute on function ${IMPORT} to service_role;`,
  ],
  [
    "S792c as funções auxiliares ficam abertas",
    `grant execute on function private.import_uuid(jsonb), ${CLASSES} to authenticated;`,
  ],
  [
    "S793 a importação de quatro parâmetros continua ao lado da nova",
    "create function public.import_students(uuid, jsonb, text, boolean) returns integer language sql as 'select 1';",
  ],
  ["S794 as ligações do aluno sem índice", "drop index public.student_subscriptions_student_idx;"],
  // ------------------------------------------------------------------ a trava das mensalidades
  inImport("S795a", "a trava das mensalidades só vem ao ligar o plano (impasse)", INVOICE_LOCK, ""),
  [
    "S795b a trava das mensalidades vem depois das fichas (impasse)",
    [
      replaceInFunction("S795b", IMPORT, INVOICE_LOCK, ""),
      replaceInFunction("S795b", IMPORT, ROWS_LOCKED, `${ROWS_LOCKED}${INVOICE_LOCK}`),
    ].join("\n"),
  ],
  inImport(
    "S795c",
    "a trava pedida não é a da geração das mensalidades",
    "hashtextextended('generate_invoices:' ||",
    "hashtextextended('generate_invoice:' ||",
  ),
  inImport(
    "S795d",
    "a planilha sem plano segura as mensalidades",
    "where jsonb_typeof(r.value -> 'plan_id') <> 'null') then",
    ") then",
  ),
  // ------------------------------------------------------------------ matrícula simultânea e plano da consulta
  inImport(
    "S796a",
    "a matrícula simultânea derruba a planilha",
    "if sqlerrm <> 'already_enrolled' then raise; end if;",
    "raise;",
  ),
  inImport(
    "S796b",
    "qualquer erro da turma é engolido",
    "if sqlerrm <> 'already_enrolled' then raise; end if;",
    "",
  ),
  inImport(
    "S796c",
    "a linha que perdeu a turma continua como completada",
    "if v_link is null and not v_fill_belt and v_belt_since is null and v_degree_since is null then",
    "if false then",
  ),
  inImport(
    "S796d",
    "a turma que não entrou é contada",
    "          v_join := '{}';\n          if v_link",
    "          if v_link",
  ),
  [
    "S797 a importação varre as tabelas com as estatísticas velhas",
    `alter function ${IMPORT} reset enable_seqscan;`,
  ],
  // ------------------------------------------------------------------ dois responsáveis com o mesmo e-mail (Sprint 16)
  inImport(
    "S798a",
    "o segundo responsável troca o nome do primeiro",
    KEPT_GUARDIAN,
    `${KEPT_GUARDIAN}
            update public.guardians g set full_name = v_g_name where g.id = v_gid;`,
  ),
  inImport(
    "S798b",
    "o telefone que faltava ao primeiro vem do segundo",
    KEPT_GUARDIAN,
    `${KEPT_GUARDIAN}
            update public.guardians g set phone = coalesce(g.phone, v_g_phone) where g.id = v_gid;`,
  ),
  [
    "S798c o segundo responsável ganha ficha própria",
    [
      replaceInFunction("S798c", IMPORT, "'e|' || v_g_email\n", "'e|' || v_g_email || v_g_name\n"),
      replaceInFunction(
        "S798c",
        IMPORT,
        "and g.email = v_g_email\n",
        "and g.email = v_g_email and g.full_name = v_g_name\n",
      ),
    ].join("\n"),
  ],
  inImport(
    "S798d",
    "fica a ficha mais nova da academia",
    "order by g.created_at, g.id limit 1",
    "order by g.created_at desc, g.id limit 1",
  ),
  inImport(
    "S798e",
    "na mesma data, fica a de maior id",
    "order by g.created_at, g.id limit 1",
    "order by g.created_at, g.id desc limit 1",
  ),
  inImport(
    "S798f",
    "vale a ficha de outra academia",
    "where g.academy_id = p_academy_id and g.email = v_g_email",
    "where g.email = v_g_email",
  ),
  inImport(
    "S798g",
    "o responsável do adulto conta como o primeiro",
    "      if v_minor then\n        if exists (select 1 from (values ('guardian_full_name', 200)",
    "      if true then\n        if exists (select 1 from (values ('guardian_full_name', 200)",
  ),
  inImport(
    "S798h",
    "o parentesco é o da primeira linha",
    "values (p_academy_id, v_id, v_gid, v_g_rel::public.guardian_relationship,",
    `values (p_academy_id, v_id, v_gid, coalesce((select l.relationship from public.student_guardians l
              where l.guardian_id = v_gid order by l.linked_at limit 1), v_g_rel::public.guardian_relationship),`,
  ),
];
