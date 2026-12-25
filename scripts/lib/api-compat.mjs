// Publicar com a academia usando (docs/CLOUD_RUNBOOK.md, seção 11): o que o banco novo quebra na versão do app que
// já está no ar. Funções puras, testadas em tests/unit/api-compat.test.ts; quem lê o Git é scripts/api-compat.mjs.
//
// Compara dois src/types/database.ts, lidos pelo próprio TypeScript. O que a versão antiga manda (parâmetros e
// INSERT) o banco novo tem de aceitar; o que ela lê (colunas e retornos) tem de continuar vindo do mesmo tipo.
import ts from "typescript";

const OPTIONS = { strict: true, noEmit: true, types: [], lib: ["lib.es5.d.ts"] };

/** O esquema `public` de cada texto, num programa só: assim o TypeScript compara um com o outro. */
function readSchemas(before, after) {
  const sources = { "/before.ts": before, "/after.ts": after };
  const host = ts.createCompilerHost(OPTIONS);
  const fromDisk = host.getSourceFile;
  host.getSourceFile = (name, ...rest) =>
    name in sources ? ts.createSourceFile(name, sources[name], ...rest) : fromDisk(name, ...rest);
  const program = ts.createProgram(Object.keys(sources), OPTIONS, host);
  const checker = program.getTypeChecker();
  const schemas = Object.keys(sources).map((name) => {
    const file = program.getSourceFile(name);
    const fail = (why) => {
      throw new Error(`tipos do banco ${name === "/before.ts" ? "antigo" : "novo"}: ${why}`);
    };
    // Um nome que o arquivo não explica vale "qualquer coisa" para o TypeScript, e toda mudança passaria.
    const [error] = [
      ...program.getSyntacticDiagnostics(file),
      ...program.getSemanticDiagnostics(file),
    ];
    if (error) fail(ts.flattenDiagnosticMessageText(error.messageText, " "));
    const source = checker.getSymbolAtLocation(file);
    const database =
      source && checker.getExportsOfModule(source).find((s) => s.name === "Database");
    const schema =
      database && checker.getPropertyOfType(checker.getDeclaredTypeOfSymbol(database), "public");
    if (!schema) fail("falta o esquema public");
    return checker.getTypeOfSymbol(schema);
  });
  return { checker, schemas };
}

/**
 * O que um app feito para o banco `before` perde ao encontrar o banco `after`. Com `breaks`, quebra; sem, é para
 * conferir à mão. O `id` é a chave da exceção escrita.
 */
export function compareApi(before, after) {
  const { checker, schemas } = readSchemas(before, after);
  const findings = [];
  const add = (id, text, breaks = true) => findings.push({ id, text, breaks });

  const typeOf = (symbol) => checker.getTypeOfSymbol(symbol);
  const fields = (type) =>
    new Map((type ? checker.getPropertiesOfType(type) : []).map((s) => [s.name, s]));
  const get = (type, name) => {
    const symbol = type && checker.getPropertyOfType(type, name);
    return symbol && typeOf(symbol);
  };
  const is = (type, flag) => (type.flags & flag) !== 0;
  const isOptional = (symbol) => (symbol.flags & ts.SymbolFlags.Optional) !== 0;
  const parts = (type) => (type.isUnion() ? type.types : [type]);
  const show = (type) => checker.typeToString(type).replace(" | undefined", "");
  const change = (from, to) => `mudou de tipo: era ${show(from)}, agora é ${show(to)}`;

  /** Valores que entraram ou saíram de uma lista (enum): ditos uma vez só, e não em cada coluna que a usa. */
  const listed = new Set();
  const fits = (values, type) =>
    values.every((value) => listed.has(value) || checker.isTypeAssignableTo(value, type));

  function compareLists(oldLists, newLists) {
    for (const [list, symbol] of fields(oldLists)) {
      // A lista que trocou de nome ou virou texto não quebra sozinha: a coluna ou o parâmetro diz.
      if (!get(newLists, list)) continue;
      const [was, now] = [parts(typeOf(symbol)), parts(get(newLists, list))];
      for (const type of was.filter((value) => !now.includes(value))) {
        listed.add(type);
        add(`Enums.${list} ${type.value} gone`, `a lista ${list} não aceita mais ${type.value}`);
      }
      for (const type of now.filter((value) => !was.includes(value))) {
        listed.add(type);
        const text = `a lista ${list} ganhou ${type.value}, que a versão no ar não conhece`;
        add(`Enums.${list} ${type.value} new`, text, false);
      }
    }
  }

  /** O que a versão antiga lê: cada campo continua vindo, e do mesmo tipo. */
  function reads(oldRow, newRow, id, label) {
    const now = fields(newRow);
    for (const [name, symbol] of fields(oldRow)) {
      const target = now.get(name);
      if (!target) add(`${id(name)} gone`, `${label(name)} sumiu`);
      else if (!fits(parts(typeOf(target)), typeOf(symbol))) {
        add(`${id(name)} type`, `${label(name)} ${change(typeOf(symbol), typeOf(target))}`);
      }
    }
  }

  /** O que a versão antiga manda e o banco novo recusa. */
  function refusals(oldInput, newInput) {
    const [sent, accepted] = [fields(oldInput), fields(newInput)];
    const found = [];
    for (const [name, symbol] of sent) {
      const target = accepted.get(name);
      const values = parts(typeOf(symbol)).filter((type) => !is(type, ts.TypeFlags.Undefined));
      if (!target) found.push({ name, kind: "gone" });
      else if (!fits(values, typeOf(target))) {
        found.push({ name, kind: "type", text: change(typeOf(symbol), typeOf(target)) });
      }
    }
    for (const [name, target] of accepted) {
      const symbol = sent.get(name);
      if (!isOptional(target) && (!symbol || isOptional(symbol))) {
        found.push({ name, kind: "required" });
      }
    }
    return found;
  }

  function compareTables(kind, label, oldTables, newTables) {
    for (const [table, symbol] of fields(oldTables)) {
      const [was, now] = [typeOf(symbol), get(newTables, table)];
      if (!now) {
        add(`${kind}.${table} gone`, `${label} ${table} sumiu`);
        continue;
      }
      const id = (column) => `${kind}.${table}.${column}`;
      reads(get(was, "Row"), get(now, "Row"), id, (column) => `a coluna ${table}.${column}`);
      const [oldInsert, newInsert] = [get(was, "Insert"), get(now, "Insert")];
      if (!oldInsert) continue; // Visão só de leitura.
      for (const { name, kind: problem, text = "sumiu" } of refusals(oldInsert, newInsert)) {
        const key = `${id(name)} ${problem}`;
        if (problem === "required") add(key, `gravar em ${table} passou a exigir a coluna ${name}`);
        // O que mudou também na leitura já foi dito.
        else if (!findings.some((finding) => finding.id === key)) {
          add(key, `ao gravar, a coluna ${table}.${name} ${text}`);
        }
      }
    }
  }

  /** Quantos vínculos (chaves estrangeiras) há entre cada duas tabelas. */
  function links(tables) {
    const count = new Map();
    for (const [table, symbol] of fields(tables)) {
      for (const link of checker.getTypeArguments(get(typeOf(symbol), "Relationships"))) {
        const pair = [table, get(link, "referencedRelation").value].sort().join("+");
        count.set(pair, (count.get(pair) ?? 0) + 1);
      }
    }
    return count;
  }

  /** Com um vínculo só, a API lê as duas tabelas juntas sem perguntar por qual; com dois, recusa (PGRST201). */
  function compareLinks(oldTables, newTables) {
    const now = links(newTables);
    for (const [pair, count] of links(oldTables)) {
      if (count !== 1 || !(now.get(pair) > 1)) continue;
      const tables = pair.replace("+", " e ");
      const text = `${tables} ganharam um segundo vínculo: a tela que lê as duas juntas pode falhar`;
      add(`Relationships.${pair} ambiguous`, text, false);
    }
  }

  function compareReturns(name, was, now) {
    if (is(was, ts.TypeFlags.Undefined)) return; // Não devolvia nada: ninguém lê.
    const isList = (type) => checker.isArrayType(type);
    const row = (type) => (isList(type) ? checker.getTypeArguments(type)[0] : type);
    const isRow = (type) => is(type, ts.TypeFlags.Object) && !isList(type);
    if (isList(was) === isList(now) && isRow(row(was)) && isRow(row(now))) {
      const id = (field) => `Functions.${name} -> ${field}`;
      reads(row(was), row(now), id, (field) => `o campo ${field}, que a função ${name} devolve,`);
    } else if (!fits(parts(now), was)) {
      add(`Functions.${name} -> type`, `o que a função ${name} devolve ${change(was, now)}`);
    }
  }

  const required = (type) => [...fields(type)].filter(([, symbol]) => !isOptional(symbol));
  /** A função que aceita `accepted` atende a algum jeito de chamar com `args`? */
  const answers = (accepted, args) =>
    required(accepted).every(([param]) => fields(args).has(param)) &&
    required(args).every(([param]) => fields(accepted).has(param));

  function compareFunctions(oldFunctions, newFunctions) {
    for (const [name, symbol] of fields(oldFunctions)) {
      if (!get(newFunctions, name)) {
        add(`Functions.${name} gone`, `a função ${name} sumiu`);
        continue;
      }
      // Funções com o mesmo nome vêm numa união: cada parte é uma assinatura.
      const [calls, versions] = [parts(typeOf(symbol)), parts(get(newFunctions, name))];
      for (const call of calls) {
        const args = get(call, "Args");
        const [closest] = versions
          .map((version) => ({ version, refused: refusals(args, get(version, "Args")) }))
          .sort((a, b) => a.refused.length - b.refused.length);
        for (const { name: param, kind, text } of closest.refused) {
          const id = `Functions.${name}(${param}) ${kind}`;
          if (kind === "gone") add(id, `a função ${name} não aceita mais o parâmetro ${param}`);
          if (kind === "required") add(id, `a função ${name} passou a exigir o parâmetro ${param}`);
          if (kind === "type") add(id, `o parâmetro ${param} da função ${name} ${text}`);
        }
        compareReturns(name, get(call, "Returns"), get(closest.version, "Returns"));
        const answering = versions.filter((version) => answers(get(version, "Args"), args));
        if (versions.length > calls.length && answering.length > 1) {
          const text = `a função ${name} tem agora duas versões que atendem à mesma chamada, e a API recusa`;
          add(`Functions.${name} ambiguous`, text);
        }
      }
    }
  }

  const [was, now] = schemas;
  compareLists(get(was, "Enums"), get(now, "Enums"));
  compareTables("Tables", "a tabela", get(was, "Tables"), get(now, "Tables"));
  compareTables("Views", "a visão", get(was, "Views"), get(now, "Views"));
  compareLinks(get(was, "Tables"), get(now, "Tables"));
  compareFunctions(get(was, "Functions"), get(now, "Functions"));
  return findings;
}

/**
 * Separa o que ainda quebra do que foi aceito por escrito. `exceptions` é `{ id: motivo }`, do arquivo
 * supabase/api-compat-exceptions.json; a que não serve para nenhum achado volta em `unused`.
 */
export function applyExceptions(findings, exceptions) {
  for (const [id, reason] of Object.entries(exceptions)) {
    if (typeof reason !== "string" || reason.trim().length < 15) {
      throw new Error(`a exceção "${id}" está sem o motivo`);
    }
  }
  const isAccepted = ({ id }) => Object.hasOwn(exceptions, id);
  const open = findings.filter((finding) => !isAccepted(finding));
  return {
    breaks: open.filter(({ breaks }) => breaks),
    notes: open.filter(({ breaks }) => !breaks),
    accepted: findings.filter(isAccepted),
    unused: Object.keys(exceptions).filter((id) => !findings.some((finding) => finding.id === id)),
  };
}
