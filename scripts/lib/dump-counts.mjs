// Sprint 10b (P5): contagem de linhas de cada tabela a partir de um dump com COPY (pg_dump
// --data-only --use-copy), nos mesmos schemas que o scripts/lib/local-db.mjs conta. Usada pelo
// backup da nuvem, onde não há acesso direto ao banco para contar. Testada em
// tests/unit/dump-counts.test.ts.

/** Os mesmos schemas da conferência do backup local (countRows). */
export const COUNTED_SCHEMAS = ["public", "private", "auth", "storage"];

/**
 * Devolve { "schema.tabela": linhas } de cada COPY do dump, só dos schemas contados.
 * @param {string} sql
 */
export function countCopyRows(sql) {
  const counts = {};
  const lines = sql.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = /^COPY "?([^".\s]+)"?\."?([^".\s(]+)"?\s.*FROM stdin;$/.exec(lines[i]);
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
