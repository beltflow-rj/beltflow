// Confere o passo 8 de supabase/production/03_erase_student.sql: o nome de quem foi apagado, escrito em outro texto da
// academia. Chamado por scripts/verify-production-sql.mjs logo depois de subject-access-check.mjs, na mesma cópia
// descartável: lá, o menor já saiu pelos passos 2, 5 e 7, e o nome dele ficou nos textos da academia e nos de outra.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { psql } from "./local-db.mjs";
import { ACADEMY, OWNER } from "./subject-access-check.mjs";

const file = readFileSync(
  path.join(process.cwd(), "supabase", "production", "03_erase_student.sql"),
  "utf8",
).replaceAll("\r\n", "\n");

const SUPER_ADMIN = "a0000000-0000-4000-8000-000000000001";
// Digitado com acento e com um nome do meio que quase nenhum texto traz.
const NAME = "Qzmárca da Silva Menor";
const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

const BLOCK = "No bloco do fim";
const DONE = "Já corrigido: falta limpar as cópias";
const HELP = "Nem a tela nem o bloco trocam: peça ajuda";

/** O campeonato como a tela manda gravar. */
const cup = (
  name,
  notes,
) => `jsonb_build_object('name', 'Copa ' || ${name}, 'organizer', 'other', 'city', 'Cidade Teste',
  'state', 'RJ', 'starts_on', current_date, 'ends_on', current_date, 'official_url', 'https://campeonatos.beltflow.test/x',
  'status', 'announced', 'notes', ${notes})`;

/**
 * O nome em cada lugar que falta no cenário da lista de ver, gravado pelas funções que as telas usam. Uma aula foi
 * cancelada e reaberta; outra, cancelada de novo por outro motivo. Um plano já foi corrigido. Nos registros do outro
 * aluno, o nome está em todo texto. A turma de nome parecido não é a pessoa.
 */
const scenario = `
begin;
select private.today_in('${ACADEMY}') as today \\gset
select tests.authenticate_as('${OWNER}');
select public.save_class('${ACADEMY}', null, 'Particular Qzmarca Menor', 'all', null, null, null, null, '[]') as class \\gset
select public.save_class('${ACADEMY}', null, 'Turma da Aqzmarca Menorzinha', 'all', null, null, null, null, '[]');
select public.open_session(:'class', null, :'today'::date - 1, '10:00', 60::smallint) as reopened \\gset
select public.cancel_session(:'reopened', 'QZMÁRCA MENOR passou mal');
select public.reopen_session(:'reopened');
select public.open_session(:'class', null, :'today'::date - 2, '10:00', 60::smallint) as again \\gset
select public.cancel_session(:'again', 'Qzmarca da Silva Menor passou mal');
select public.reopen_session(:'again');
select public.cancel_session(:'again', 'Feriado');
select public.save_membership_plan('${ACADEMY}', null, 'Plano Qzmarca Menor', 100, null) as plan \\gset
select public.save_membership_plan('${ACADEMY}', :'plan', 'Plano Bolsa', 100, 'Para quem precisa');
select public.save_academy_championship('${ACADEMY}', null, ${cup("n", "note")})
from (values ('Arquivada', 'Qzmárca Menor não pagou'), ('Qzmarca Menor', null)) v (n, note);
select public.archive_academy_championship('${ACADEMY}', c.id) from public.championships c where c.name in ('Copa Arquivada', 'Copa Qzmarca Menor');
select public.save_message_template('${ACADEMY}', 'absence_short', 'Oi! O Qzmarca Menor sentiu a sua falta.');
select public.save_message_template('${ACADEMY}', 'invoice_overdue', 'Oi! A mensalidade venceu.');
select public.save_reported_baseline('${ACADEMY}', '2026', 'caderno do Qzmarca Menor', 50);
select public.create_lead('${ACADEMY}', 'walk_in', 'Outra Pessoa', '21955550001', null, false, null, null, null, null, 'Veio pelo Qzmárca Menor') as lead \\gset
select public.add_lead_event(:'lead', 'note', null, null, 'amiga do Qzmarca Menor');
select public.create_lead('${ACADEMY}', 'walk_in', 'Qzmarca Menor', '21955550002', null, false, null, null, null, null, 'quer voltar');
select count(*) from public.create_invitation('${ACADEMY}', 'qzmarca.menor@beltflow.test', 'instructor');
-- O outro aluno.
select id as other from public.students where full_name = 'Irmão Que Fica' \\gset
select max(l.id::text) filter (where l.belt = 'white') as white, max(l.id::text) filter (where l.belt = 'blue') as blue,
  max(l.id::text) filter (where l.belt = 'purple') as purple
from public.belt_levels l join public.belt_systems s on s.id = l.system_id where l.academy_id = '${ACADEMY}' and s.track = 'adults' \\gset
select public.change_student_status(:'other', 'on_leave', 'viajou com o Qzmarca Menor');
select public.change_student_status(:'other', 'active', 'voltou');
select public.confirm_starting_belt(:'other', :'white', 0::smallint, :'today'::date - 30, null, null, 'veio com o Qzmarca Menor', null);
select public.approve_graduation(:'other', :'blue', 0::smallint, :'today'::date - 9, null, null, null);
select public.approve_graduation(:'other', :'purple', 0::smallint, :'today'::date - 5, null, 'treina com o Qzmarca Menor', 'antes do prazo, como o Qzmarca Menor') as grad \\gset
select public.issue_certificate(:'grad', gen_random_uuid(), 1) as certificate \\gset
select public.revoke_certificate(:'certificate', 'saiu com o nome do Qzmarca Menor');
select public.void_graduation(:'grad', 'era do Qzmarca Menor');
select public.save_certificate_settings('${ACADEMY}', 'classic', '#0A0B0C', 'Certificado', 'Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}.',
  null, '[{"name": "Qzmarca Menor", "role": "Mestre"}]', null);
select public.save_competition_entry('${ACADEMY}', null, jsonb_build_object('championship_id', 'ca000000-0000-4000-8000-000000000001', 'student_id', :'other',
  'belt', 'white', 'age_division', 'adult', 'weight_division', 'Leve do Qzmarca Menor', 'is_open_class', false, 'status', 'registered')) as entry \\gset
select public.record_competition_result('${ACADEMY}', :'entry', 'silver', 'perdeu para o Qzmarca Menor');
select public.subscribe_student(:'other', p.id, date_trunc('month', :'today'::date)::date, null, null, null, 'irmão do Qzmarca Menor') as subscription
from public.membership_plans p where p.name = 'Plano Mensal' \\gset
select public.generate_invoices('${ACADEMY}', date_trunc('month', :'today'::date)::date);
select id as invoice from public.invoices where student_id = :'other' \\gset
select public.record_payment(:'invoice', 100, :'today'::date, 'pix', 'Pix do Qzmarca Menor') as payment \\gset
select public.reverse_payment(:'payment', 'era do Qzmarca Menor');
select public.cancel_invoice(:'invoice', 'paga com a do Qzmarca Menor');
select public.void_subscription(:'subscription', 'era do Qzmarca Menor');
reset role;
insert into public.student_messages (academy_id, student_id, body) values ('${ACADEMY}', :'other', 'treine com o Qzmarca Menor');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details)
values ('a1a00000-0000-4000-8000-0000000000e8', '${ACADEMY}', 'absence_short', 'student', :'other', :'other', 'absence_short:' || :'other', '{}');
select tests.authenticate_as('${OWNER}');
select public.act_on_alert('${ACADEMY}', 'a1a00000-0000-4000-8000-0000000000e8', 'phone', 'reached', 'falei com o Qzmarca Menor');
reset role;
commit;`;

/** O que a lista tem de mostrar: o lugar e onde o texto de hoje se corrige. */
const EXPECTED = [
  ["Assinatura: Motivo da anulação | Assinatura: Observações, matrícula 2", BLOCK],
  ["Aula: Motivo do cancelamento, DIA", BLOCK],
  ["Aula: Motivo do cancelamento, DIA", DONE],
  ["Aula: Motivo do cancelamento, DIA", DONE],
  ["Aula: Motivo do cancelamento, DIA", DONE],
  ["Campeonato: Nome", HELP],
  ["Campeonato: Observações", "/app/priv-a/championships/ID/edit"],
  ["Campeonato: Observações", BLOCK],
  ["Certificado: Motivo do cancelamento, matrícula 2", HELP],
  ["Convite: E-mail", BLOCK],
  ["Dias sem aula: Motivo", BLOCK],
  ["Dias sem aula: Motivo", DONE],
  ["Fale com a BeltFlow", BLOCK],
  [
    "Graduação: Justificativa | Graduação: Motivo da anulação | Graduação: Observações, matrícula 2",
    BLOCK,
  ],
  ["Graduação: Observações, matrícula 2", BLOCK],
  ["Histórico do interessado: Nota", BLOCK],
  ["Inscrição em campeonato: Divisão de peso, matrícula 2", BLOCK],
  ["Interessado: Mensagem", BLOCK],
  ["Interessado: Nome", "/app/priv-a/leads/ID"],
  ["Mensalidade: Motivo do cancelamento, matrícula 2", BLOCK],
  ["Modelo de mensagem: Texto", "/app/priv-a/settings/actions"],
  ["Modelo do certificado: Assinaturas extras", HELP],
  ["Motivo de mudança de situação, matrícula 2", BLOCK],
  ["Nota de um aviso, matrícula 2", BLOCK],
  ["Números de antes: De onde saíram", "/app/priv-a/results/before"],
  ["Observação de aluno, matrícula 2", BLOCK],
  ["Pagamento: Motivo do estorno | Pagamento: Referência, matrícula 2", BLOCK],
  ["Plano: Descrição", "/app/priv-a/finance/plans/ID"],
  ["Plano: Nome", DONE],
  ["Recado para o aluno: Texto, matrícula 2", BLOCK],
  ["Resultado em campeonato: Observações, matrícula 2", BLOCK],
  ["Site da academia: Sobre a academia", "/platform/academies/priv-a/site"],
  ["Turma: Nome", "/app/priv-a/classes/ID/edit"],
].map((line) => line.join(" => "));

/** As colunas de texto que a lista não olha, e o motivo. Uma coluna nova entra na lista ou aqui. */
const LEFT_OUT = [
  /^(students|guardians|portal_invitations)\./, // a ficha da pessoa e a do responsável: passos 2 a 6
  /^announcements\./, // o Mural: passo 7
  /^(instructors|profiles)\./, // a ficha e a conta de quem é da equipe
  /^(academies|academy_settings|academy_app_looks|platform_\w+)\./, // a própria academia, o nome dela no celular e o contrato dela com a BeltFlow
  /^audit_logs\./, // as cópias: é onde a lista procura
  /^graduations\.(approver_name|voider_name|criteria_snapshot)$|^certificates\.snapshot$/, // cópias do dia
  /^alerts\.(details|evidence|dedupe_key)$|^alert_events\.evidence$/, // montado pelo sistema
  /^push_devices\.(endpoint|p256dh|auth_secret)$|^notices\.ref$/, // o endereço de um aparelho e códigos
  /^support_messages\.page_path$|^public_rate_limits\.key_hash$/, // o endereço de uma tela e um código
];

/** A tela existe? O endereço vira a pasta dela em src/app, com o código no lugar da pasta entre colchetes. */
function hasPage(url) {
  let folder = path.join(process.cwd(), "src", "app");
  for (const part of url.split("/").filter(Boolean)) {
    const names = readdirSync(folder);
    const next = names.includes(part) ? part : names.find((name) => name.startsWith("["));
    if (!next) return false;
    folder = path.join(folder, next);
  }
  return existsSync(path.join(folder, "page.tsx"));
}

export function checkNameErasure(check, database) {
  const steps = [...file.matchAll(/\/\*\n([\s\S]*?)\*\//g)].map((match) => match[1]);
  const at = steps.findIndex((step) => step.includes("TROQUE-PELO-CODIGO"));
  const [list, block] = steps.slice(at - 1, at + 1);
  /** Só o resultado das consultas, sem o aviso de cada comando. */
  const run = (sql) => psql(null, { input: `\\set QUIET on\n${sql}\n`, database }).trim();
  const json = (sql) => JSON.parse(run(`select coalesce(jsonb_agg(t), '[]') from (${sql}) t;`));
  const lines = (sql) => json(sql).map((row) => row.line);
  const search = (slug, name) =>
    json(
      list
        .replaceAll("TROQUE-PELO-ENDERECO", slug)
        .replaceAll("TROQUE-PELO-NOME", name)
        .trim()
        .replace(/;$/, ""),
    );
  const clean = (row) => block.replaceAll("TROQUE-PELO-CODIGO", row.colar_no_bloco);
  const seen = (rows) =>
    rows.map(
      (row) =>
        `${row.lugar.replace(/, \d\d\/\d\d\/\d{4}$/, ", DIA")} => ${row.onde_corrigir.replace(UUID, "ID")}`,
    );
  /** As duas listas têm os mesmos textos? Diz no terminal o que falta e o que sobra. */
  const same = (found, expected) => {
    const extra = [...found];
    const missing = expected.filter((line) => {
      const i = extra.indexOf(line);
      return i < 0 || !extra.splice(i, 1);
    });
    for (const line of missing.slice(0, 10)) console.error(`       falta ${line}`);
    for (const line of extra.slice(0, 10)) console.error(`       sobra ${line}`);
    return missing.length + extra.length === 0;
  };
  /** As linhas do banco que mudaram ou saíram desde o último retrato, e as que o código colado no bloco deixa mudar. */
  const CHANGED = "select b.tbl || ' ' || (b.rec ->> 'id') as line from probe.changed() b";
  const allowed = (rows) =>
    rows.flatMap(({ colar_no_bloco: code, onde_corrigir: where }) => {
      const [table, id, copies] = code.split(" ");
      return [
        ...(where === BLOCK ? [`public.${table} ${id}`] : []),
        ...[...copies.matchAll(/\d+/g)].map(([copy]) => `public.audit_logs ${copy}`),
      ];
    });

  run(scenario);
  const rows = search("priv-a", NAME);
  const elsewhere = JSON.stringify(search("priv-b", NAME));

  // A lista.
  let onlyReads = true;
  try {
    run(`begin transaction read only;\n${list}\nrollback;`);
  } catch {
    onlyReads = false;
  }
  check(onlyReads, "a lista do passo 8 só lê");
  const known = lines(
    `${list.slice(0, list.indexOf("\n), record as ("))}\n) select tbl || '.' || col as line from field`,
  );
  // As opções fixas ficam de fora: nelas, o banco só aceita uma de uma lista.
  const unknown = lines(`select c.table_name || '.' || c.column_name as line
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
      and not exists (select 1 from pg_constraint k where k.contype = 'c'
        and k.conrelid = format('public.%I', c.table_name)::regclass
        and pg_get_constraintdef(k.oid) ~ ('\\m' || c.column_name || ' (= ANY|<@) \\(?ARRAY\\['))`).filter(
    (column) => !known.includes(column),
  );
  const excused = (column) => LEFT_OUT.some((rule) => rule.test(column));
  check(
    same(unknown.filter((column) => !excused(column)).concat(known.filter(excused)), []) &&
      known.length >= 50,
    `todo texto digitado está na lista do passo 8, com ${known.length} colunas, ou de fora com o motivo`,
  );
  const fixes = list.slice(list.indexOf("), hit as ("));
  check(
    same(
      [...new Set(known.map((column) => column.split(".")[0]))].filter(
        (table) => !fixes.includes(`'${table}'`) && !block.includes(` public.${table} `),
      ),
      ["belt_systems", "student_imports"], // só têm o código de uma versão
    ),
    "cada tabela da lista tem a tela que corrige o texto de hoje, uma linha no bloco ou o pedido de ajuda",
  );
  check(
    same(seen(rows), EXPECTED) &&
      rows.every(
        (row) =>
          /qzm[aá]rca[ .](da silva )?menor/i.test(row.texto) &&
          row.registro &&
          row.cita_hoje === (row.onde_corrigir !== DONE),
      ),
    `a lista acha o nome em ${rows.length} registros, hoje e nas cópias, com e sem acento, inteiro ou só o primeiro com o último`,
  );
  check(
    same(seen(search("priv-a", "qzmarca.mae@beltflow.test")), [`Convite: E-mail => ${BLOCK}`]) &&
      same(seen(search("priv-a", "Mãe")), [
        `Convite: E-mail => ${BLOCK}`,
        "Interessado: Nome => /app/priv-a/leads/ID",
      ]) &&
      search("priv-a", "").length === 0,
    "a lista também acha pelo e-mail e só pelo sobrenome, e sem nome nenhum não mostra nada",
  );
  const onScreen = rows.filter((row) => row.onde_corrigir.startsWith("/"));
  check(
    onScreen.length === 7 && onScreen.every((row) => hasPage(row.onde_corrigir)),
    "as telas que a lista indica existem no app",
  );

  // O bloco antes da hora: com a marca por trocar, nada muda; no texto que tem tela, só as cópias.
  run("select probe.take();");
  const early = run(`begin;\n${block}\n${onScreen.map(clean).join("\n")}
    select coalesce(jsonb_agg(c.line), '[]') from (${CHANGED}) c;\nrollback;`);
  // E o que outra pessoa mudou no mesmo instante não é com ele.
  const invoice = rows.find((row) => row.lugar.startsWith("Mensalidade: "));
  const beside = run(`begin;
    update public.membership_plans set amount_cents = 300 where name = 'Plano Família';
    ${clean(invoice)}
    select l.new_data ? 'academy_id' from public.audit_logs l where l.created_at = now() and l.entity = 'membership_plans';
    rollback;`);
  check(
    same(JSON.parse(early), allowed(onScreen)) && beside === "t",
    "o bloco não troca o texto de hoje que se corrige na tela, e com a marca por trocar não faz nada",
  );

  // As telas, pelas funções que elas usam.
  const idOf = (screen) =>
    onScreen.find((row) => row.onde_corrigir.includes(`/${screen}/`)).registro;
  run(`begin;
    select tests.authenticate_as('${OWNER}');
    select public.save_membership_plan('${ACADEMY}', '${idOf("plans")}', 'Plano Extra', 200, null);
    select public.save_class('${ACADEMY}', '${idOf("classes")}', 'Particular', 'all', null, null, null, null, '[]');
    select public.save_academy_championship('${ACADEMY}', '${idOf("championships")}', ${cup("'Interna'", "null")});
    select public.save_message_template('${ACADEMY}', 'absence_short', 'Oi! Sentimos a sua falta.');
    select public.clear_reported_baseline('${ACADEMY}');
    select public.delete_lead('${idOf("leads")}');
    select tests.authenticate_as('${SUPER_ADMIN}');
    select public.platform_save_academy_site('priv-a', 'Jiu-Jitsu', 'Aulas todo dia', null, null, null, null, null, 'v1');
    reset role;
    commit;`);
  const fixed = search("priv-a", NAME);
  check(
    same(
      seen(fixed),
      // O pedido do interessado sai inteiro, e a cópia dele no Histórico já não tinha o nome.
      EXPECTED.filter((line) => !line.includes("/leads/")).map((line) =>
        line.replace(/ => \/.*/, ` => ${DONE}`),
      ),
    ),
    "corrigido na tela, o texto de hoje sai da lista e as cópias continuam nela",
  );

  // O bloco, uma linha por vez: primeiro as que só têm cópias, depois as que ainda têm o texto de hoje.
  run("select probe.take();");
  const history = () => Number(run("select count(*) from public.audit_logs;"));
  const total = history();
  for (const row of fixed.filter((r) => !r.cita_hoje)) run(clean(row));
  const withoutFixes = history();
  for (const row of fixed.filter((r) => r.cita_hoje)) run(clean(row));
  check(
    same(
      seen(search("priv-a", NAME)),
      EXPECTED.filter((line) => line.endsWith(HELP)),
    ) &&
      run(`select (select count(*) from public.class_sessions where cancel_reason = 'Removido a pedido') || ' '
        || (select count(*) from public.student_notes where body = 'Removido a pedido') || ' '
        || (select count(*) from public.support_messages where body = 'Removido a pedido');`) ===
        "1 1 1",
    "depois do bloco, a lista só volta com o que diz para pedir ajuda",
  );
  check(
    same(lines(CHANGED), allowed(fixed)) &&
      JSON.stringify(search("priv-b", NAME)) === elsewhere &&
      JSON.parse(elsewhere).length === 8,
    "só mudou o que a lista mostrou: nenhum outro registro, nem o motivo novo da aula, nem outra academia",
  );
  // A troca do texto de hoje também vai para o Histórico: uma linha por registro, menos nas quatro tabelas sem cópia.
  const swaps = fixed.filter(
    (row) => row.onde_corrigir === BLOCK && !/^(Fale|Motivo|Nota|Observação)/.test(row.lugar),
  ).length;
  const lostRows = run(`select count(*) from probe.before b where b.tbl = 'public.audit_logs'
    and not exists (select 1 from public.audit_logs l where l.id = (b.rec ->> 'id')::bigint);`);
  check(
    withoutFixes === total && history() === total + swaps && lostRows === "0",
    `nenhuma linha do Histórico sai: eram ${total}, e só entraram as ${swaps} das trocas do bloco`,
  );
  // O que cada cópia limpa ainda tem: só os campos que o dono vê e que não são texto.
  const kept = json(`select m.entity, jsonb_object_agg(m.column_name, true) as fields
    from private.audit_field_map m where m.show_value and m.format <> 'text' group by m.entity`);
  const withoutTexts = (entity, data) => {
    const { fields = {} } = kept.find((map) => map.entity === entity) ?? {};
    return data && Object.fromEntries(Object.entries(data).filter(([key]) => fields[key]));
  };
  const cleaned = json(`select l.entity, l.old_data, l.new_data, c.rec as was
    from probe.changed() c join public.audit_logs l on l.id = (c.rec ->> 'id')::bigint where c.tbl = 'public.audit_logs'`);
  // As das trocas do bloco nasceram com todas as colunas da tabela.
  const fresh = json(`select l.entity, l.new_data as data from public.audit_logs l
    where l.new_data is not null and l.id > (select max((b.rec ->> 'id')::bigint) from probe.before b where b.tbl = 'public.audit_logs')`);
  check(
    cleaned.length > 30 &&
      cleaned.every(({ entity, was, ...now }) =>
        ["old_data", "new_data"].every(
          (side) => JSON.stringify(now[side]) === JSON.stringify(withoutTexts(entity, was[side])),
        ),
      ) &&
      fresh.length === swaps - 1 &&
      fresh.every(({ entity, data }) => {
        const { fields } = kept.find((map) => map.entity === entity);
        return Object.keys(data).sort().join() === Object.keys(fields).sort().join();
      }),
    `as ${cleaned.length} cópias da lista e as ${swaps} novas só perdem os textos e os códigos: datas, valores e situações ficam`,
  );

  // O fim de tudo: os passos 2, 5, 7 e 8 já rodaram.
  run("select probe.take();");
  const TRACE = "~ '\\mqzmarca[^a-z0-9]+(da silva[^a-z0-9]+)?menor\\M'";
  check(
    same(
      lines(`select distinct b.tbl as line from probe.before b
        where b.rec ->> 'academy_id' = '${ACADEMY}' and private.normalize_search(b.rec::text) ${TRACE}`),
      ["public.certificate_settings", "public.certificates", "public.championships"],
    ),
    "depois de todos os passos, o nome não está em mais nenhuma tabela da academia, fora o que diz para pedir ajuda",
  );
  check(
    run(`select count(*) from public.audit_logs l where l.academy_id = '${ACADEMY}' and private.normalize_search(concat(
      private.audit_action_text(l.entity, l.action, l.old_data, l.new_data),
      private.audit_subject(l.academy_id, l.entity, coalesce(l.new_data, l.old_data)),
      private.audit_changes(l.entity, l.action, l.old_data, l.new_data, 'America/Sao_Paulo'))) ${TRACE};`) ===
      "0",
    "o Histórico do dono continua abrindo, sem o nome",
  );
}
