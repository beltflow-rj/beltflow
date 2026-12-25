// Contagem de linhas das cópias do banco: a partir de um dump com COPY (Sprint 10b, P5: na nuvem não há
// acesso direto para contar) e a partir do próprio banco, com a comparação entre as duas. Testada em
// tests/unit/dump-counts.test.ts.

/** Os schemas que entram na conferência: dados da BeltFlow, contas e arquivos. */
export const COUNTED_SCHEMAS = ["public", "private", "auth", "storage"];

/** O começo do COPY de uma tabela no dump: o schema e a tabela, com ou sem aspas. */
export const COPY_LINE = /^COPY "?([^".\s]+)"?\."?([^".\s(]+)"?\s.*FROM stdin;$/;

/**
 * Devolve { "schema.tabela": linhas } de cada COPY do dump, só dos schemas contados.
 * @param {string} sql
 */
export function countCopyRows(sql) {
  const counts = {};
  const lines = sql.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = COPY_LINE.exec(lines[i]);
    if (!match) continue;
    const [, schema, table] = match;
    let rows = 0;
    for (i += 1; i < lines.length && lines[i] !== "\\."; i++) rows += 1;
    if (COUNTED_SCHEMAS.includes(schema)) {
      const name = `${schema}.${table}`;
      counts[name] = (counts[name] ?? 0) + rows;
    }
  }
  return counts;
}

/** Conta as linhas de cada tabela no banco: sai "schema.tabela|linhas", uma por linha. */
export const COUNT_ROWS_SQL = `
    select t.table_schema || '.' || t.table_name || '|' ||
      (xpath('/row/c/text()', query_to_xml(
        format('select count(*) as c from %I.%I', t.table_schema, t.table_name), false, true, '')))[1]::text
    from information_schema.tables t
    where t.table_type = 'BASE TABLE'
      and t.table_schema in (${COUNTED_SCHEMAS.map((s) => `'${s}'`).join(", ")})
    order by 1;`;

/**
 * Lê a saída do COUNT_ROWS_SQL.
 * @param {string} output
 */
export function parseCounts(output) {
  const counts = {};
  for (const line of output.split(/\r?\n/)) {
    const [name, rows] = line.split("|");
    if (name && rows) counts[name] = Number(rows);
  }
  return counts;
}

/** As tabelas de versão do Auth e do Storage, que o `db dump` nunca copia: só elas podem faltar na cópia. */
const NEVER_COPIED = ["auth.schema_migrations", "storage.migrations"];

/**
 * Compara a contagem da cópia com a do banco em que ela foi carregada. `tables` e `rows` são só do que
 * foi comparado. Uma tabela que só existe de um lado é diferença, mesmo vazia: na cópia cortada no meio,
 * são as últimas que faltam.
 * @param {Record<string, number>} expected
 * @param {Record<string, number>} found
 */
export function compareCounts(expected, found) {
  const diffs = [];
  let tables = 0;
  let rows = 0;
  for (const name of new Set([...Object.keys(expected), ...Object.keys(found)])) {
    if (!(name in expected) && NEVER_COPIED.includes(name)) continue;
    tables += 1;
    rows += found[name] ?? 0;
    if (expected[name] !== found[name]) {
      diffs.push(
        `${name}: cópia ${expected[name] ?? "ausente"}, banco ${found[name] ?? "ausente"}`,
      );
    }
  }
  return { tables, rows, diffs };
}
