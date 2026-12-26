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

/** Ficam em minúsculas no meio do nome: "Maria da Silva e Souza". */
const PARTICLES = new Set(["da", "de", "do", "das", "dos", "e"]);
/** "Pedro Lima II": o número romano não é uma palavra. */
const ROMAN = new Set(["ii", "iii", "iv"]);

/**
 * O nome escrito todo em maiúsculas, ou todo em minúsculas, com as iniciais maiúsculas. O misto fica como está: quem
 * escreveu "Ana McDonald" escolheu. Muda só maiúscula e minúscula, e por isso a chave que acha quem já existe (nameKey, e
 * private.import_name_key no banco) é a mesma.
 */
export function tidyNameCase(name: string): string {
  const lower = name.toLocaleLowerCase("pt-BR");
  // Uma letra só não diz se o resto seria maiúsculo.
  if (!/\p{L}.*\p{L}/u.test(name)) return name;
  if (name !== lower && name !== name.toLocaleUpperCase("pt-BR")) return name;
  return lower
    .split(" ")
    .map((word, index) => {
      if (index > 0 && PARTICLES.has(word)) return word;
      if (index > 0 && ROMAN.has(word)) return word.toLocaleUpperCase("pt-BR");
      // A primeira letra, também depois de hífen, apóstrofo, ponto ou parêntese: o acento separado é da mesma letra.
      return word.replace(/(?<![\p{L}\p{M}\p{N}])\p{L}/gu, (letter) =>
        letter.toLocaleUpperCase("pt-BR"),
      );
    })
    .join(" ");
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
