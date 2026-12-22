// Ajudantes das sabotagens do pgTAP (scripts/pgtap-sabotage.mjs e scripts/sabotages/).

const literal = (text) => `'${text.replaceAll("'", "''")}'`;

/** Troca um trecho do corpo de uma função; falha se o trecho não existir mais. */
export const replaceInFunction = (id, signature, from, to) => `do $s$
declare v_old text; v_new text;
begin
  v_old := pg_get_functiondef('${signature}'::regprocedure);
  v_new := replace(v_old, ${literal(from)}, ${literal(to)});
  if v_new = v_old then raise exception '${id}: trecho não encontrado'; end if;
  execute v_new;
end $s$;`;

/** Troca um trecho da definição de uma visão (o texto do pg_get_viewdef); falha se não existir. */
export const replaceInView = (id, view, from, to) => `do $s$
declare v_old text; v_new text;
begin
  v_old := pg_get_viewdef('${view}'::regclass, false);
  v_new := replace(v_old, ${literal(from)}, ${literal(to)});
  if v_new = v_old then raise exception '${id}: trecho não encontrado'; end if;
  execute 'create or replace view ${view} as ' || v_new;
end $s$;`;
