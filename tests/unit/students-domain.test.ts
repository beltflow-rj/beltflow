import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  adultBornUntil,
  ageOn,
  BELT_LABELS,
  BELTS,
  type BeltColor,
  DATA_NOTICE_TEXT,
  DATA_NOTICE_VERSION,
  formatBytesBR,
  formatDateBR,
  formatDateTimeBR,
  formatPhoneBR,
  keepBrazilCode,
  legalMark,
  formatRegistration,
  guardianOptionLabel,
  maskEmail,
  maskPhoneBR,
  maskPhoneEdit,
  minorCanActivate,
  nameKey,
  photoTooLargeMessage,
  isMinor,
  maxDegree,
  normalizeSearch,
  onlyDigits,
  phoneDigits,
  phoneHref,
  detectImageType,
  studentReturnPath,
  RELATIONSHIP_LABELS,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUSES,
  todayIn,
} from "@/lib/students/domain";
import { degreeLimit } from "@/lib/graduation/rules-form";
import { NO_CLASS, portalInvitesPath } from "@/lib/students/portal-people";
import { PHOTO_MAX_BYTES, timezones } from "@/lib/validations/students";

// Aritmética de datas só para os testes (UTC, sem fuso).
function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** `data - interval 'N years'` do Postgres: 29/02 vira 28/02 quando o ano de destino não é bissexto. */
function minusYearsLikePostgres(isoDate: string, years: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const year = y - years;
  const lastDayOfMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(year, 4)}-${pad(m)}-${pad(Math.min(d, lastDayOfMonth))}`;
}

/** Regra de private.is_minor: p_birth_date > (hoje - interval '18 years')::date. */
function isMinorLikeDatabase(birthDate: string, today: string): boolean {
  return birthDate > minusYearsLikePostgres(today, 18);
}

describe("ageOn", () => {
  it("completa o ano no dia do aniversário", () => {
    expect(ageOn("2000-12-18", "2026-12-18")).toBe(26);
  });

  it("ainda não completou na véspera do aniversário", () => {
    expect(ageOn("2000-12-18", "2026-12-17")).toBe(25);
  });

  it("aniversário em mês posterior ainda não chegou", () => {
    expect(ageOn("2000-12-01", "2026-11-30")).toBe(25);
    expect(ageOn("2000-01-31", "2026-02-01")).toBe(26);
  });

  it("quem nasceu em 29/02 completa o ano em 01/03 nos anos não bissextos", () => {
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
  });

  it("quem nasceu em 29/02 completa o ano no próprio 29/02 em ano bissexto", () => {
    expect(ageOn("2008-02-29", "2028-02-28")).toBe(19);
    expect(ageOn("2008-02-29", "2028-02-29")).toBe(20);
  });

  it("recém-nascido tem 0 anos", () => {
    expect(ageOn("2026-12-18", "2026-12-18")).toBe(0);
  });
});

describe("isMinor", () => {
  it("quem faz 18 anos hoje já não é menor", () => {
    expect(isMinor("2008-12-18", "2026-12-18")).toBe(false);
  });

  it("quem faz 18 anos amanhã ainda é menor", () => {
    expect(isMinor("2008-12-19", "2026-12-18")).toBe(true);
  });

  it("criança é menor e adulto não", () => {
    expect(isMinor("2018-06-10", "2026-12-18")).toBe(true);
    expect(isMinor("1990-06-10", "2026-12-18")).toBe(false);
  });

  it("dá o mesmo resultado que private.is_minor do banco, inclusive para 29/02", () => {
    const mismatches: string[] = [];
    const check = (birthDate: string, today: string) => {
      if (isMinor(birthDate, today) !== isMinorLikeDatabase(birthDate, today))
        mismatches.push(`${birthDate} em ${today}`);
    };
    // Três anos de "hoje" (um bissexto no meio), com nascimentos em volta do 18º aniversário.
    for (let today = "2027-01-01"; today <= "2029-12-31"; today = addDays(today, 1)) {
      const limit = minusYearsLikePostgres(today, 18);
      for (let offset = -3; offset <= 3; offset++) check(addDays(limit, offset), today);
    }
    for (const birthDate of ["2008-02-29", "2010-02-28", "2010-03-01", "2012-02-29"]) {
      for (const today of [
        "2026-02-28",
        "2026-03-01",
        "2028-02-28",
        "2028-02-29",
        "2028-03-01",
        "2030-02-28",
        "2030-03-01",
      ]) {
        check(birthDate, today);
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe("todayIn", () => {
  // 02:30 UTC de 19/12 ainda é 18/12 em boa parte do Brasil.
  const instant = new Date("2026-12-19T02:30:00Z");

  it.each([
    ["America/Sao_Paulo", "2026-12-18"],
    ["America/Noronha", "2026-12-19"],
    ["America/Manaus", "2026-12-18"],
    ["America/Rio_Branco", "2026-12-18"],
  ])("%s → %s", (timeZone, expected) => {
    expect(todayIn(timeZone, instant)).toBe(expected);
  });

  it("devolve AAAA-MM-DD para todos os fusos aceitos nas configurações", () => {
    for (const timeZone of timezones)
      expect(todayIn(timeZone, instant)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("usa o instante atual quando nenhum é informado", () => {
    expect(todayIn("America/Sao_Paulo")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("maxDegree", () => {
  const expected: Record<BeltColor, number> = {
    white: 10,
    grey_white: 10,
    grey: 10,
    grey_black: 10,
    yellow_white: 10,
    yellow: 10,
    yellow_black: 10,
    orange_white: 10,
    orange: 10,
    orange_black: 10,
    green_white: 10,
    green: 10,
    green_black: 10,
    blue: 4,
    purple: 4,
    brown: 4,
    black: 6,
    red_black: 7,
    red_white: 8,
    red: 10,
  };

  it.each(Object.entries(expected))("%s vai até o grau %i", (belt, max) => {
    expect(maxDegree(belt as BeltColor)).toBe(max);
  });

  // O modelo de regras do app já dá 5 graus à branca infantil, e a ficha parava no 4º.
  it("vai até onde a regra da academia pode ir, na faixa infantil e na adulta", () => {
    for (const { value: belt, kids } of BELTS) {
      if (kids || belt === "white")
        expect(maxDegree(belt), belt).toBeGreaterThanOrEqual(degreeLimit("kids", belt));
      if (!kids) expect(maxDegree(belt), belt).toBeGreaterThanOrEqual(degreeLimit("adults", belt));
    }
  });

  it("sem faixa não há grau", () => {
    expect(maxDegree(null)).toBe(0);
    expect(maxDegree(undefined)).toBe(0);
  });

  it("a tabela acima cobre todas as faixas", () => {
    expect(BELTS.map((b) => b.value).sort()).toEqual(Object.keys(expected).sort());
  });
});

describe("faixas", () => {
  it("toda faixa tem rótulo e pelo menos uma cor em hex", () => {
    for (const belt of BELTS) {
      expect(BELT_LABELS[belt.value]).toBe(belt.label);
      expect(belt.label.trim()).not.toBe("");
      for (const color of belt.colors)
        if (color !== undefined) expect(color).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it("só as faixas cinza, amarela, laranja e verde são infantis", () => {
    const kids = BELTS.filter((b) => b.kids).map((b) => b.value);
    expect(kids).toEqual([
      "grey_white",
      "grey",
      "grey_black",
      "yellow_white",
      "yellow",
      "yellow_black",
      "orange_white",
      "orange",
      "orange_black",
      "green_white",
      "green",
      "green_black",
    ]);
  });
});

describe("rótulos", () => {
  it("status na ordem do ciclo do aluno, todos com rótulo", () => {
    expect(STUDENT_STATUSES).toEqual([
      "experimental",
      "active",
      "on_leave",
      "inactive",
      "cancelled",
    ]);
    for (const status of STUDENT_STATUSES)
      expect(STUDENT_STATUS_LABELS[status].trim()).not.toBe("");
  });

  it("parentescos com rótulo", () => {
    expect(Object.keys(RELATIONSHIP_LABELS)).toEqual([
      "mother",
      "father",
      "legal_guardian",
      "grandparent",
      "other",
    ]);
    for (const label of Object.values(RELATIONSHIP_LABELS)) expect(label.trim()).not.toBe("");
  });

  it("texto e versão da ciência de dados preenchidos (a RPC recusa versão vazia)", () => {
    expect(DATA_NOTICE_VERSION.trim()).not.toBe("");
    expect(DATA_NOTICE_TEXT.trim()).not.toBe("");
  });
});

describe("onlyDigits e formatPhoneBR", () => {
  it("onlyDigits tira tudo o que não é número", () => {
    expect(onlyDigits("+55 (21) 99999-0000")).toBe("5521999990000");
    expect(onlyDigits("")).toBe("");
    expect(onlyDigits(null)).toBe("");
    expect(onlyDigits(undefined)).toBe("");
  });

  it.each([
    ["21999990000", "(21) 99999-0000"],
    ["2133334444", "(21) 3333-4444"],
    ["(21) 99999-0000", "(21) 99999-0000"],
    [" 21 3333.4444 ", "(21) 3333-4444"],
  ])("formata %j como %j", (input, expected) => {
    expect(formatPhoneBR(input)).toBe(expected);
  });

  it("vazio continua vazio", () => {
    expect(formatPhoneBR("")).toBe("");
    expect(formatPhoneBR(null)).toBe("");
    expect(formatPhoneBR(undefined)).toBe("");
  });

  it.each([
    ["552133334444", "(21) 3333-4444"],
    ["+55 21 99999-0000", "(21) 99999-0000"],
    // O DDD 55 (Santa Maria) não é o código do Brasil.
    ["55999990000", "(55) 99999-0000"],
    ["5555999990000", "(55) 99999-0000"],
  ])("com DDI do Brasil, o mesmo formato de sem ele: %j vira %j", (input, expected) => {
    expect(formatPhoneBR(input)).toBe(expected);
  });

  it.each([
    ["99990000", "99990000"],
    ["999990000", "999990000"],
    ["442133334444", "442133334444"],
    ["5521999990000123", "5521999990000123"],
  ])("comprimento ou DDI fora do padrão: %j mostra só os dígitos", (input, expected) => {
    expect(formatPhoneBR(input)).toBe(expected);
  });
});

describe("legalMark (a caixa de responsável legal acompanha o parentesco)", () => {
  it.each(["mother", "father", "legal_guardian"])("%s: vem marcada", (relationship) => {
    expect(legalMark(relationship, { marked: false, chosen: false })).toBe(true);
  });
  it.each(["grandparent", "other", ""])("%j: vem desmarcada", (relationship) => {
    expect(legalMark(relationship, { marked: true, chosen: false })).toBe(false);
  });
  it("a escolha da pessoa não muda com o parentesco", () => {
    expect(legalMark("mother", { marked: false, chosen: true })).toBe(false);
    expect(legalMark("other", { marked: true, chosen: true })).toBe(true);
  });
});

describe("keepBrazilCode (salvar a tela não mexe no número gravado)", () => {
  it.each([
    ["21988887777", "5521988887777", "5521988887777"],
    ["2133334444", "552133334444", "552133334444"],
    ["21988887777", "21988887777", "21988887777"],
    ["21977776666", "5521988887777", "21977776666"],
    ["", "5521988887777", ""],
    ["21988887777", null, "21988887777"],
    // O começo igual não basta: é outro número.
    ["912345678", "55912345678", "912345678"],
  ])("digitado %j, gravado %j: fica %j", (typed, stored, kept) => {
    expect(keepBrazilCode(typed, stored)).toBe(kept);
  });
});

describe("phoneDigits (o zero antes do DDD sai)", () => {
  it.each([
    ["021 98888-7777", "21988887777"],
    ["(021) 3333-4444", "2133334444"],
    ["+55 (21) 98888-7777", "5521988887777"],
    ["21988887777", "21988887777"],
    // Curto ou comprido demais: não é um DDD com zero, e quem valida recusa.
    ["0988887777", "0988887777"],
    ["0152198888777", "0152198888777"],
    [null, ""],
  ])("%j vira %j", (input, expected) => {
    expect(phoneDigits(input)).toBe(expected);
  });

  it("a ficha gravada com o zero aparece com a máscara", () => {
    expect(formatPhoneBR("021980031021")).toBe("(21) 98003-1021");
  });
});

describe("phoneHref (link tel: internacional)", () => {
  it.each([
    ["21999990000", "tel:+5521999990000"],
    ["(21) 3333-4444", "tel:+552133334444"],
    ["+55 (21) 99999-0000", "tel:+5521999990000"],
    ["552133334444", "tel:+552133334444"],
    // O zero de discagem antes do DDD (ensaio, abuso-2).
    ["021980031021", "tel:+5521980031021"],
    ["02133334444", "tel:+552133334444"],
  ])("%j vira %j", (input, expected) => {
    expect(phoneHref(input)).toBe(expected);
  });

  it.each([null, undefined, "", "99990000", "442133334444"])(
    "sem número discável (%j) devolve null",
    (input) => {
      expect(phoneHref(input)).toBeNull();
    },
  );
});

describe("normalizeSearch", () => {
  it.each([
    ["João", "joao"],
    ["  ÁRVORE ", "arvore"],
    ["Conceição", "conceicao"],
    ["MÜLLER", "muller"],
    // O celular põe apóstrofo e aspas curvos e travessão; a busca do banco usa os comuns.
    ["d\u2019Ávila", "d'avila"],
    ["\u201cNino\u201d", '"nino"'],
    ["Ana \u2013 Luíza", "ana - luiza"],
    ["Søren Weiß", "soren weiss"],
    // Copiado de outro lugar, o nome traz junto um caractere que ninguém vê.
    ["Maria\u200b Souza\ufeff", "maria souza"],
    ["", ""],
  ])("%j → %j", (input, expected) => {
    expect(normalizeSearch(input)).toBe(expected);
  });
});

describe("nameKey (o mesmo nome escrito de outro jeito)", () => {
  it("não conta acento, maiúscula nem espaço a mais", () => {
    for (const name of ["Ana Conceição", "  ana   conceicao ", "ANA\tCONCEIÇÃO"])
      expect(nameKey(name)).toBe("ana conceicao");
  });

  it("outro nome continua sendo outro", () => {
    expect(nameKey("Ana Conceição Lima")).not.toBe(nameKey("Ana Conceição"));
  });

  // Os pares ficam no pgTAP, onde o banco responde com private.import_name_key: a tela tem de dar o
  // mesmo, senão a planilha reconhece um nome repetido que o cadastro deixa passar.
  const sql = readFileSync(
    path.join(process.cwd(), "supabase/tests/database/56_people_records.sql"),
    "utf8",
  );
  const pairs = [...sql.matchAll(/\(E'((?:[^']|'')*)', '((?:[^']|'')*)', '(H\d+: [^']*)'\)/g)].map(
    ([, written, key, what]) => {
      const text = written!.replaceAll("''", "'").replaceAll('"', '\\"');
      return [what!, JSON.parse(`"${text}"`) as string, key!.replaceAll("''", "'")] as const;
    },
  );

  it("a lista de pares do banco foi lida", () => {
    expect(pairs).toHaveLength(10);
  });

  it.each(pairs)("a chave é a do banco. %s", (_, written, key) => {
    expect(nameKey(written)).toBe(key);
  });
});

describe("minorCanActivate (menor que entrou inativo)", () => {
  const today = "2026-12-18";
  const child = {
    status: "inactive" as const,
    birthDate: "2018-03-10",
    archived: false,
    statusEvents: 1,
    hasLegalGuardian: true,
  };

  it("entrou inativo, nunca mudou de status e agora tem responsável legal", () => {
    expect(minorCanActivate(child, today)).toBe(true);
  });

  it.each([
    ["ainda sem responsável legal", { hasLegalGuardian: false }],
    // Quem a equipe deixou inativo de propósito não recebe o convite para ativar.
    ["já mudou de status uma vez", { statusEvents: 2 }],
    ["já está ativo", { status: "active" as const }],
    ["experimental", { status: "experimental" as const }],
    ["arquivado", { archived: true }],
    ["faz 18 anos hoje", { birthDate: "2008-12-18" }],
  ])("não vale para quem está assim: %s", (_case, change) => {
    expect(minorCanActivate({ ...child, ...change }, today)).toBe(false);
  });
});

describe("formatDateBR", () => {
  it("reordena a data sem mexer em fuso", () => {
    expect(formatDateBR("2026-12-18")).toBe("18/12/2026");
    expect(formatDateBR("2008-02-29")).toBe("29/02/2008");
    expect(formatDateBR("1900-01-01")).toBe("01/01/1900");
  });

  it("vazio vira texto vazio", () => {
    expect(formatDateBR("")).toBe("");
    expect(formatDateBR(null)).toBe("");
    expect(formatDateBR(undefined)).toBe("");
  });
});

describe("formatRegistration", () => {
  it.each([
    [1, "0001"],
    [7, "0007"],
    [42, "0042"],
    [1234, "1234"],
    [12345, "12345"],
  ])("%i → %s", (n, expected) => {
    expect(formatRegistration(n)).toBe(expected);
  });
});

describe("formatDateTimeBR", () => {
  const instant = "2026-12-19T02:30:00Z";

  it("mostra o instante no fuso da academia", () => {
    const saoPaulo = formatDateTimeBR(instant, "America/Sao_Paulo");
    expect(saoPaulo).toContain("18/12/2026");
    expect(saoPaulo).toContain("23:30");

    const noronha = formatDateTimeBR(instant, "America/Noronha");
    expect(noronha).toContain("19/12/2026");
    expect(noronha).toContain("00:30");

    const manaus = formatDateTimeBR(instant, "America/Manaus");
    expect(manaus).toContain("18/12/2026");
    expect(manaus).toContain("22:30");
  });

  it("aceita o timestamp com microssegundos e offset que o Supabase devolve", () => {
    const value = formatDateTimeBR("2026-12-18T23:30:00.123456+00:00", "America/Sao_Paulo");
    expect(value).toContain("18/12/2026");
    expect(value).toContain("20:30");
  });
});

describe("adultBornUntil (o corte dos 18 anos para a consulta)", () => {
  it("é a mesma linha de isMinor e do banco, todos os dias de cinco anos", () => {
    for (let day = "2024-01-01"; day < "2029-01-01"; day = addDays(day, 1)) {
      const until = adultBornUntil(day);
      expect(until, day).toBe(minusYearsLikePostgres(day, 18));
      expect([isMinor(until, day), isMinor(addDays(until, 1), day)], day).toEqual([false, true]);
    }
  });
});

describe("studentReturnPath (retorno seguro depois de editar o responsável)", () => {
  const slug = "academia-demo";
  const student = "/app/academia-demo/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61";

  it("aceita só a ficha de um aluno desta academia", () => {
    expect(studentReturnPath(slug, student)).toBe(student);
    expect(studentReturnPath(slug, [student, "/outra"])).toBe(student);
  });

  it("aceita Convidar para o portal desta academia, com a turma em que a pessoa estava", () => {
    const klass = "3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61";
    for (const tab of [undefined, NO_CLASS, klass]) {
      const from = portalInvitesPath(slug, tab);
      expect(studentReturnPath(slug, from)).toBe(from);
    }
    for (const from of [
      portalInvitesPath("outra-academia", klass),
      `${portalInvitesPath(slug)}?class=todas`,
      `${portalInvitesPath(slug)}?class=${klass}&next=//evil.example.com`,
      `${portalInvitesPath(slug)}?next=//evil.example.com`,
      `${portalInvitesPath(slug)}/`,
      `${portalInvitesPath(slug)}#x`,
    ])
      expect(studentReturnPath(slug, from), from).toBeNull();
  });

  it.each([
    ["outra academia", "/app/outra-academia/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61"],
    ["slug parecido", "/app/academia-demo2/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61"],
    [
      "URL externa",
      "https://evil.example.com/app/academia-demo/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61",
    ],
    ["protocolo relativo", "//evil.example.com"],
    ["subida de diretório", "/app/academia-demo/students/../team"],
    ["outra página", "/app/academia-demo/team"],
    ["lista de cadastro", "/app/academia-demo/students/new"],
    ["barra no final", `${"/app/academia-demo/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61"}/`],
    ["query", "/app/academia-demo/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61?x=1"],
    ["quebra de linha", "/app/academia-demo/students/3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61\n"],
    ["maiúsculas no UUID", "/app/academia-demo/students/3F6C2A9E-8D41-4B7A-9C1E-2B5D7F0A4E61"],
    ["vazio", ""],
  ])("recusa %s", (_case, from) => {
    expect(studentReturnPath(slug, from)).toBeNull();
  });

  it("recusa o que não é texto", () => {
    expect(studentReturnPath(slug, undefined)).toBeNull();
    expect(studentReturnPath(slug, null)).toBeNull();
    expect(studentReturnPath(slug, 42)).toBeNull();
    expect(studentReturnPath(slug, [])).toBeNull();
  });
});

describe("maskPhoneBR (máscara enquanto digita)", () => {
  it.each([
    ["", ""],
    ["2", "(2"],
    ["21", "(21"],
    ["219", "(21) 9"],
    ["213333", "(21) 3333"],
    ["2133334", "(21) 3333-4"],
    ["2133334444", "(21) 3333-4444"],
    ["21999990000", "(21) 99999-0000"],
    ["(21) 99999-0000", "(21) 99999-0000"],
  ])("%j vira %j", (input, expected) => {
    expect(maskPhoneBR(input)).toBe(expected);
  });

  it("apagar remove o separador junto, sem travar o campo", () => {
    // "(21) 9" → backspace → "(21) " → "(21"; "(2" → backspace → "(" → "".
    expect(maskPhoneBR("(21) ")).toBe("(21");
    expect(maskPhoneBR("(21) 3333-")).toBe("(21) 3333");
    expect(maskPhoneBR("(")).toBe("");
  });

  it("colar com pontuação qualquer formata do mesmo jeito", () => {
    expect(maskPhoneBR("21 3333.4444")).toBe("(21) 3333-4444");
    expect(maskPhoneBR("abc21999990000")).toBe("(21) 99999-0000");
  });

  it("DDI com + ou mais de 11 dígitos fica livre (o servidor valida)", () => {
    expect(maskPhoneBR("+55 21 99999-0000")).toBe("+55 21 99999-0000");
    expect(maskPhoneBR("5521999990000")).toBe("5521999990000");
  });

  it("o resultado da máscara sempre passa na formatação de exibição", () => {
    expect(formatPhoneBR(maskPhoneBR("21999990000"))).toBe("(21) 99999-0000");
  });
});

describe("maskPhoneEdit (a máscara com o cursor no lugar)", () => {
  type Input = { value: string; caret: number };
  /** Uma tecla no campo: o navegador muda o texto no cursor, e a máscara refaz o resto. */
  function press({ value, caret }: Input, key: string): Input {
    const from = key === "Backspace" ? Math.max(0, caret - 1) : caret;
    const typed = key === "Backspace" ? "" : key;
    return maskPhoneEdit(value.slice(0, from) + typed + value.slice(caret), from + typed.length);
  }
  /** O campo preenchido, com o cursor logo depois do número de índice `digit`. */
  function after(phone: string, digit: number): Input {
    const value = maskPhoneBR(phone);
    let caret = 0;
    for (let seen = -1; seen < digit; caret++) if (/\d/.test(value[caret]!)) seen++;
    return { value, caret };
  }

  // Antes, o Backspace jogava o cursor para o fim e o número novo entrava lá: o telefone trocado
  // continuava com formato válido, e o WhatsApp iria para um desconhecido.
  for (const phone of ["21987654321", "2133334444"])
    it.each(Array.from(phone, (digit, index) => ({ digit, index })))(
      `${phone}: corrigir o número $index troca só ele`,
      ({ digit, index }) => {
        const right = String((Number(digit) + 1) % 10);
        const expected = phone.slice(0, index) + right + phone.slice(index + 1);
        const erased = press(after(phone, index), "Backspace");
        expect(onlyDigits(erased.value)).toBe(phone.slice(0, index) + phone.slice(index + 1));
        const fixed = press(erased, right);
        expect(fixed).toEqual(after(expected, index));
      },
    );

  it("número a menos no meio: o que faltou entra onde o cursor está", () => {
    // "2198765321" sem o 4: o cursor depois do 5.
    expect(press(after("2198765321", 6), "4")).toEqual(after("21987654321", 7));
  });

  it("digitar do zero e apagar até o fim deixam o cursor no fim", () => {
    let field: Input = { value: "", caret: 0 };
    for (const digit of "21987654321") {
      field = press(field, digit);
      expect(field.caret).toBe(field.value.length);
    }
    expect(field.value).toBe("(21) 98765-4321");
    for (let left = 10; left >= 0; left--) {
      field = press(field, "Backspace");
      expect(onlyDigits(field.value)).toHaveLength(left);
      expect(field.caret).toBe(field.value.length);
    }
    expect(field.value).toBe("");
  });

  it("apagar o separador só anda com o cursor: nenhum número some", () => {
    // Logo depois do hífen.
    expect(press({ value: "(21) 98765-4321", caret: 11 }, "Backspace")).toEqual({
      value: "(21) 98765-4321",
      caret: 10,
    });
  });

  it("com +, ou com mais de 11 números, o texto fica livre e o cursor não sai do lugar", () => {
    expect(press({ value: "+55 21 9876-4321", caret: 11 }, "5")).toEqual({
      value: "+55 21 98765-4321",
      caret: 12,
    });
    expect(press(after("21987654321", 3), "0")).toEqual({ value: "219807654321", caret: 5 });
  });

  it("nada para mudar: o mesmo texto e o mesmo cursor", () => {
    expect(maskPhoneEdit("(21) 98765-4321", 7)).toEqual({ value: "(21) 98765-4321", caret: 7 });
  });
});

describe("detectImageType (assinatura do arquivo, não o tipo declarado)", () => {
  const bytes = (...values: number[]) =>
    new Uint8Array([...values, ...new Array(12).fill(0)].slice(0, 12));
  const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

  it("reconhece JPEG, PNG e WebP", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(
      "image/png",
    );
    expect(detectImageType(bytes(...text("RIFF"), 0x24, 0x00, 0x00, 0x00, ...text("WEBP")))).toBe(
      "image/webp",
    );
  });

  it.each([
    ["HTML disfarçado de imagem", bytes(...text("<!doctype"))],
    ["SVG", bytes(...text("<svg xmlns"))],
    ["GIF", bytes(...text("GIF89a"))],
    ["RIFF que não é WebP (WAV)", bytes(...text("RIFF"), 0, 0, 0, 0, ...text("WAVE"))],
    ["PDF", bytes(...text("%PDF-1.7"))],
  ])("recusa %s", (_case, input) => {
    expect(detectImageType(input)).toBeNull();
  });

  it("recusa arquivo curto demais", () => {
    expect(detectImageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectImageType(new Uint8Array([]))).toBeNull();
  });
});

describe("mensagens de tamanho da foto (derivadas do limite em vigor)", () => {
  it("formata KB e MB de 1024, com vírgula decimal", () => {
    expect(formatBytesBR(900 * 1024)).toBe("900 KB");
    expect(formatBytesBR(512 * 1024)).toBe("512 KB");
    expect(formatBytesBR(2 * 1024 * 1024)).toBe("2 MB");
    expect(formatBytesBR(1.5 * 1024 * 1024)).toBe("1,5 MB");
  });

  it("a mensagem acompanha o limite: mudar PHOTO_MAX_BYTES muda o texto", () => {
    expect(photoTooLargeMessage(PHOTO_MAX_BYTES)).toBe(
      `A foto ficou grande demais (máximo de ${formatBytesBR(PHOTO_MAX_BYTES)}), mesmo depois de reduzida. Tente outra foto.`,
    );
    expect(photoTooLargeMessage(900 * 1024)).toBe(
      "A foto ficou grande demais (máximo de 900 KB), mesmo depois de reduzida. Tente outra foto.",
    );
    expect(photoTooLargeMessage(2 * 1024 * 1024)).toContain("máximo de 2 MB");
  });
});

describe("guardianOptionLabel (o que vai para o navegador na lista de responsáveis)", () => {
  const guardian = { fullName: "Ana Souza (fictícia)", phone: null, email: null };

  it("nome e telefone formatado quando há telefone (mesmo com e-mail)", () => {
    expect(
      guardianOptionLabel({ ...guardian, phone: "20988887777", email: "ana.souza@exemplo.com" }),
    ).toBe("Ana Souza (fictícia), (20) 98888-7777");
  });

  it("sem telefone, o e-mail vai mascarado, nunca inteiro", () => {
    const label = guardianOptionLabel({ ...guardian, email: "ana.souza@exemplo.com" });
    expect(label).toBe("Ana Souza (fictícia), a***@exemplo.com");
    expect(label).not.toContain("ana.souza");
  });

  it("sem contato nenhum, só o nome", () => {
    expect(guardianOptionLabel(guardian)).toBe("Ana Souza (fictícia)");
  });
});

describe("maskEmail", () => {
  it.each([
    ["ana.souza@exemplo.com", "a***@exemplo.com"],
    ["x@y.co", "x***@y.co"],
    ["o'brien+bjj@academia.com.br", "o***@academia.com.br"],
  ])("%s → %s", (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });

  it("sem parte local reconhecível, esconde tudo", () => {
    expect(maskEmail("@exemplo.com")).toBe("***");
    expect(maskEmail("sem-arroba")).toBe("***");
  });
});
