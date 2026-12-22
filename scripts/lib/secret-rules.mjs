// Revisão antes do piloto: o que o scan-secrets.mjs procura nos commits. São as chaves dos serviços
// que a BeltFlow usa (Supabase, Vercel, Resend, GitHub), mais as formas gerais (JWT, URL do banco com
// senha, chave privada, variável de segredo com valor). Serviço novo no projeto: acrescente a regra
// dele aqui e o exemplo em tests/unit/secret-scan.test.ts.

/** O nome de uma variável de segredo. */
const NAME =
  /\b(?:PGPASSWORD|[A-Z][A-Z0-9_]{0,60}_(?:SECRET(?:_KEY)?|PASSWORD|PASS|TOKEN|(?:API|ACCESS|PRIVATE|ENCRYPTION|SERVICE_ROLE)_KEY))/;
const named = (value) => new RegExp(NAME.source + value.source, "g");
/** O nome com um valor escrito: NOME: "valor", "NOME": "valor" ou, até a pontuação, NOME: valor. */
const ASSIGNED = named(
  /["'`]?(\s*[:=]+\s*)(?:["'`]([^\s"'`$<][^\s"'`]{11,})["'`]|([^\s"'`$()[\]{}<>,;][^\s"'`()[\]{}<>,;]{11,})(?=[\s"'`,;)\]}]|$))/,
);
/**
 * NOME=valor, como num .env: qualquer símbolo faz parte da senha, e só o espaço ou a aspa a termina.
 * Começar por $ < { ( [ é modelo ou código ($OUTRA, <senha>), não valor.
 */
const GLUED = named(/=([^\s"'`$<{([][^\s"'`]{10,}[^\s"'`,;)\]}])/);
/** URL do Postgres com senha, fora do banco local e dos modelos (`[YOUR-PASSWORD]`, `<senha>`). */
const POSTGRES_URL =
  /\bpostgres(?:ql)?:\/\/[^\s:@/"'`]+:[^\s@"'`[<{$*][^\s@"'`]*@(?!localhost\b|127\.0\.0\.1\b|host\.docker\.internal\b)[^\s"'`]+/gi;

const RULES = [
  ["Supabase: chave secreta", /\bsb_secret_[\w-]{10,}/g],
  ["Supabase: token da conta (supabase login)", /\bsbp_(?:[a-z0-9]+_)?[a-f0-9]{30,}/g],
  ["Vercel: token", /\bvc[piark]_[A-Za-z0-9]{20,}/g],
  ["Resend: chave de envio", /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/g],
  ["GitHub: token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/g],
  ["JWT (chave antiga do Supabase ou sessão)", /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g],
  ["URL do banco com senha", POSTGRES_URL],
  ["chave privada", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
  // AWS, Google, Stripe de produção, Slack, OpenAI e Anthropic.
  [
    "chave de outro serviço",
    /\b(?:(?:AKIA|ASIA)[A-Z0-9]{16}\b|AIza[\w-]{35}|[sr]k_live_[A-Za-z0-9]{16,}|xox[abprs]-[\w-]{10,}|sk-(?:ant-|proj-)?[A-Za-z0-9][\w-]{30,})/g,
  ],
];

/**
 * Valores que não são segredo: os inventados para teste, que levam "ficticia" (ou "ficticio") ou a
 * sequência 0123456789abcdef, e a senha dos usuários do seed, que é pública e só existe no banco local.
 */
const NOT_SECRET = /fict[ií]ci[ao]|0123456789abcdef|^BeltFlow2026$/i;

/** Tem cara de valor gerado: dois tipos de caractere entre minúscula, maiúscula e número. */
const isValue = (value) =>
  [/[a-z]/, /[A-Z]/, /\d/].filter((kind) => kind.test(value)).length >= 2 &&
  !NOT_SECRET.test(value);

/**
 * Os tipos de segredo que aparecem no texto (nunca o valor).
 * @param {string} text
 * @returns {string[]}
 */
export function findSecrets(text) {
  const found = RULES.filter(([, pattern]) =>
    [...text.matchAll(pattern)].some(([match]) => !NOT_SECRET.test(match)),
  ).map(([label]) => label);
  const assigned =
    [...text.matchAll(GLUED)].some(([, value]) => isValue(value)) ||
    [...text.matchAll(ASSIGNED)].some(([, sign, quoted, bare]) => {
      // Sem aspas e fora de NOME=valor pode ser código (NOME: outraVariavel): exige o número.
      const maybeCode = quoted === undefined && sign !== "=";
      return isValue(quoted ?? bare) && (!maybeCode || /\d/.test(bare));
    });
  // A chave que já caiu numa regra própria não conta de novo pelo nome da variável.
  if (assigned && found.length === 0) found.push("variável de segredo com valor");
  return found;
}

/**
 * Arquivo que não pode estar num commit, seja qual for o conteúdo: variáveis de ambiente (menos o
 * .env.example), chaves e a pasta das cópias do banco, que tem dados de alunos.
 * @param {string} path
 */
export function isForbiddenFile(path) {
  return (
    /(?:^|\/)\.env(?!\.example$)[^/]*$/.test(path) ||
    /\.(?:pem|key|p12|pfx)$/i.test(path) ||
    /(?:^|\/)signing_keys\.json$/.test(path) ||
    /^backups\//.test(path)
  );
}

/**
 * Achados já resolvidos, por `commit:arquivo:linha`, com o motivo. O commit continua no histórico, e
 * sem isto o CI ficaria vermelho para sempre. Só entra aqui DEPOIS de a chave ter sido trocada no
 * painel do serviço (com a data), ou se for um valor inventado.
 * @type {Record<string, string>}
 */
export const RESOLVED = {
  "6236101c87f3:tests/unit/cloud-checks.test.ts:66": "valor inventado, de teste",
};
