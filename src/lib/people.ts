// Nomes de pessoas na interface (design v2): iniciais do avatar e o nome da saudação. Sem
// dependência de servidor, testado em tests/unit/people.test.ts.

/** No lugar do nome de quem está na equipe e ainda não preencheu o próprio. */
export const UNNAMED = "Sem nome";

/** Iniciais do primeiro e do último nome, ignorando o que não começa com letra ("(fictício)"). */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("pt-BR");
}

/** Títulos que a pessoa às vezes põe no próprio nome e que a saudação já diz ("Oss, mestre …"). */
const TITLES = new Set(["mestre", "professor", "professora", "prof", "prof.", "sensei"]);

/**
 * Nome curto da saudação: o primeiro nome, pulando um título no começo ("Mestre Demo (teste)" →
 * "Demo"; "Rafael Costa" → "Rafael"). Só palavras que começam com letra. Sem nome, "".
 */
export function greetingName(fullName: string): string {
  const words = fullName.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const first = words[0] ?? "";
  if (TITLES.has(first.toLocaleLowerCase("pt-BR")) && words.length > 1) return words[1] ?? "";
  return first;
}
