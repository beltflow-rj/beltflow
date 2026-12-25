// Gera os três anexos do advogado (docs/legal/lawyer/*.docx) a partir dos documentos e dos textos que o
// app usa de verdade, para o arquivo nunca dizer uma coisa e a tela outra.
//
// Uso, da raiz do repositório. As duas bibliotecas não são do app: ficam numa pasta temporária.
//   npm install --prefix <pasta-temporaria> docx marked
//   node docs/legal/lawyer/build.mjs <pasta-temporaria>
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..", "..");
const tools = process.argv[2];
if (!tools) {
  console.error("Informe a pasta com docx e marked: node docs/legal/lawyer/build.mjs <pasta>");
  process.exit(1);
}
const require = createRequire(path.join(path.resolve(tools), "package.json"));
const d = require("docx");
const { marked } = await import(pathToFileURL(require.resolve("marked")).href);

// Os módulos do app importam por "@/": o Node acha o arquivo .ts ou .tsx.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) return { url: "stub:empty", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== "stub:empty") return next(url, context);
    // Só os textos interessam: o que eles importam de outros módulos não é chamado aqui.
    const names = [
      ...["telHref", "whatsappHref", "CONTACT_BLOCKED_LABELS", "isTemplateKind"],
      ...["TEMPLATE_BODY_MAX", "TEMPLATE_KINDS", "formatBRL", "formatDateBR"],
      ...["PORTAL_TERMS_VERSION", "invitationTokenSchema", "uuidSchema"],
    ];
    const source = [
      ...names.map((name) => `export const ${name} = [];`),
      'export const translateDbError = () => "";',
    ].join("\n");
    return { format: "module", source, shortCircuit: true };
  },
});
const app = (file) => import(pathToFileURL(path.join(ROOT, "src", file)).href);
const terms = await app("components/portal/terms.ts");
const site = await app("components/site/legal.ts");
const messages = await app("lib/actions/messages.ts");
const portal = await app("features/portal/form-data.ts");
const domain = readFileSync(path.join(ROOT, "src/lib/students/domain.ts"), "utf8");
const noticeVersion = /DATA_NOTICE_VERSION = "([^"]+)"/.exec(domain)[1];
const noticeText = new RegExp(`"${noticeVersion}":\\s*"([^"]+)"`).exec(domain)[1];

const doc = (file) => readFileSync(path.join(HERE, "..", file), "utf8").replace(/\r\n/g, "\n");

/** O termo sem a tabela de origem, que só aponta para documentos internos. */
function pilotTerms() {
  return doc("PILOT_TERMS_DRAFT.md")
    .replace(/\n## De onde veio cada ponto[\s\S]*$/, "\n")
    .replace(" A tabela do fim mostra de onde veio cada ponto.", "")
    .replace(" e das decisões registradas em `docs/`", "")
    .replace(" (`docs/legal/DATA_INVENTORY.md`, seção 7, item 3)", " (anexo 3, seção 7, item 3)");
}

function appTexts() {
  const current = terms.PORTAL_TERMS[terms.PORTAL_TERMS_VERSION];
  const paragraphs = (list) => list.map((text) => `${text}\n`).join("\n");
  const notice = site.sitePrivacyNotice({ academyName: "[nome da academia]", contactEmail: "x" });
  const m = messages.DEFAULT_MESSAGE_TEMPLATES;
  const g = messages.DEFAULT_GUARDIAN_MESSAGE_TEMPLATES;
  const invite = (kind) =>
    portal.portalInviteMessage("[nome da academia]", kind, "[link]", {
      emailHint: "m***@exemplo.com",
      validUntil: "[data e hora]",
    });
  return `# Textos que o aplicativo mostra hoje

> **São provisórios**, escritos sem advogado. Pode corrigir direto neste arquivo, de preferência com o controle de alterações ligado.
> Foram copiados do sistema. O nome de cada versão está indicado porque o sistema grava qual delas a pessoa aceitou ou confirmou.

## 1. Portal do aluno e do responsável

**Quem lê:** o aluno adulto e o responsável legal, ao aceitar o convite. Precisam aceitar para entrar.
**Versão:** ${terms.PORTAL_TERMS_VERSION}

**Aviso acima dos textos:** ${current.notice}

### ${current.termsOfUse.title}

${paragraphs(current.termsOfUse.paragraphs)}
### ${current.privacyPolicy.title}

${paragraphs(current.privacyPolicy.paragraphs)}
**Dúvidas:**
- o texto não cita o IP e o navegador, que o serviço de login pode guardar;
- o portal mostra recados que a academia escreve em texto livre, para todos ou para uma turma. A tela pede para não citar ninguém, mas um recado pode falar de outro aluno ("parabéns ao Fulano"). A frase "o texto dos recados é da academia" basta?

## 2. Ciência no cadastro do aluno

**Quem lê:** a pessoa da equipe da academia que cadastra o aluno. Ela precisa marcar a caixa. **Não é o consentimento do aluno nem do responsável:** é a equipe declarando que informou.
**Versão:** ${noticeVersion}

${noticeText}

**Dúvida:** deve falar da foto e do portal?

## 3. Site público da academia

**Quem lê:** quem visita o site da academia e pede uma aula experimental.
**Versão:** ${site.SITE_PRIVACY_VERSION}

**Caixa obrigatória do formulário, desmarcada:** ${site.SITE_CONSENT_TEXT}

**Aviso ao lado da mensagem:** ${site.SITE_HEALTH_WARNING}

### Aviso de privacidade

${notice.map((s) => `#### ${s.title}\n\n${paragraphs(s.paragraphs)}`).join("\n")}
**Dúvidas:**
- depois dos 180 dias ficam também a origem do pedido e a informação de que a aula era para o filho, e o texto não cita as duas;
- quando a pessoa vira aluno, as anotações do atendimento são apagadas, e o texto não diz;
- "não volta ao endereço original" é forte demais? Quem tiver o segredo do servidor consegue testar se um IP gerou aquele código.

## 4. Mensagens prontas

**Quem lê:** o aluno, o responsável legal ou o interessado, pelo WhatsApp. **Nada sai sozinho:** a pessoa da equipe abre o próprio WhatsApp com o texto pronto e decide se envia. O dono da academia pode mudar cada texto. O que está entre chaves é preenchido pelo sistema.

| Situação | Para o aluno adulto ou o interessado | Para o responsável legal do menor |
|---|---|---|
| Falta há alguns dias | ${m.absence_short} | ${g.absence_short} |
| Falta há muitos dias | ${m.absence_long} | ${g.absence_long} |
| Mensalidade vencida | ${m.invoice_overdue} | ${g.invoice_overdue} |
| Interessado sem resposta | ${m.lead_unattended} | Não se aplica |
| Convite para o portal | ${invite("student")} | ${invite("guardian")} |

No convite, a academia não muda o texto. Ele não cita os termos: a pessoa os lê antes de entrar (parte 1). O e-mail vai com as letras escondidas, porque a mensagem pode ser encaminhada, e não há nome de aluno.

## 5. O que ainda não existe e precisa de texto

- **Termo para a equipe da academia** (dono, administração, professores e financeiro), que hoje cria a conta sem ver nada. No piloto, pode ser em papel.
- **Autorização de uso da foto do aluno**, com a versão para o responsável do menor.
`;
}

const FONT = "Arial";
const cellBorder = { style: d.BorderStyle.SINGLE, size: 4, color: "BFC7D5" };
const plain = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function runs(tokens = [], style = {}) {
  return tokens.flatMap((t) => {
    if (t.type === "strong") return runs(t.tokens, { ...style, bold: true });
    if (t.type === "em") return runs(t.tokens, { ...style, italics: true });
    if (t.type === "br") return [new d.TextRun({ break: 1 })];
    if (t.type === "link") return runs(t.tokens, style);
    if (t.type === "codespan") return [new d.TextRun({ ...style, text: plain(t.text) })];
    if (t.tokens) return runs(t.tokens, style);
    // Uma quebra de linha no Markdown é a mesma frase; depois de um rótulo em negrito, é linha nova.
    return plain(t.text ?? t.raw)
      .split("\n")
      .map((text, i) => new d.TextRun({ ...style, text, ...(i > 0 ? { break: 1 } : {}) }));
  });
}

function convert(markdown, { width, tableSize }) {
  const numbering = [];
  const levels = (ordered) =>
    [0, 1, 2].map((level) => ({
      level,
      format: ordered ? d.LevelFormat.DECIMAL : d.LevelFormat.BULLET,
      text: ordered ? `%${level + 1}.` : "•",
      alignment: d.AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 460 * (level + 1), hanging: 440 } } },
    }));
  const HEADINGS = [null, "TITLE", "HEADING_1", "HEADING_2", "HEADING_3"];

  const block = (tokens, extra = {}, depth = 0) =>
    tokens.flatMap((t) => {
      switch (t.type) {
        case "heading":
          return [
            new d.Paragraph({
              heading: d.HeadingLevel[HEADINGS[t.depth]],
              children: runs(t.tokens),
            }),
          ];
        case "paragraph":
        case "text":
          return [
            new d.Paragraph({ spacing: { after: 120 }, ...extra, children: runs(t.tokens ?? [t]) }),
          ];
        case "blockquote":
          return block(t.tokens, {
            indent: { left: 240 },
            border: { left: { style: d.BorderStyle.SINGLE, size: 18, color: "3B6FB6", space: 10 } },
          });
        case "list": {
          const reference = `list-${numbering.length}`;
          numbering.push({ reference, levels: levels(t.ordered) });
          return t.items.flatMap((item) =>
            item.tokens.flatMap((child, i) =>
              child.type === "list"
                ? block([child], {}, depth + 1)
                : block(
                    [child],
                    i === 0
                      ? { numbering: { reference, level: depth }, spacing: { after: 80 } }
                      : { indent: { left: 460 * (depth + 1) } },
                    depth,
                  ),
            ),
          );
        }
        case "table": {
          // A largura segue o texto de cada coluna, com um mínimo para nenhuma palavra ficar espremida.
          const size = t.header.map((h, c) =>
            Math.sqrt(
              Math.max(h.text.length, ...t.rows.map((r) => r[c].text.length), 14) * 6 + 200,
            ),
          );
          const sum = size.reduce((a, b) => a + b, 0);
          const widths = size.map((s) => Math.floor((s / sum) * width));
          const row = (cells, header) =>
            new d.TableRow({
              tableHeader: header,
              // Uma linha não se parte entre duas páginas.
              cantSplit: true,
              children: cells.map(
                (cell, c) =>
                  new d.TableCell({
                    width: { size: widths[c], type: d.WidthType.DXA },
                    margins: { top: 60, bottom: 60, left: 90, right: 90 },
                    borders: {
                      top: cellBorder,
                      bottom: cellBorder,
                      left: cellBorder,
                      right: cellBorder,
                    },
                    ...(header
                      ? { shading: { type: d.ShadingType.CLEAR, color: "auto", fill: "E6EDF7" } }
                      : {}),
                    children: [
                      new d.Paragraph({
                        children: runs(cell.tokens, { size: tableSize, bold: header || undefined }),
                      }),
                    ],
                  }),
              ),
            });
          return [
            new d.Table({
              width: { size: widths.reduce((a, b) => a + b, 0), type: d.WidthType.DXA },
              columnWidths: widths,
              rows: [row(t.header, true), ...t.rows.map((r) => row(r, false))],
            }),
            new d.Paragraph({ children: [] }),
          ];
        }
        case "hr":
        case "space":
          return [];
        default:
          throw new Error(`Bloco sem conversão: ${t.type}`);
      }
    });
  return { children: block(marked.lexer(markdown)), numbering };
}

async function write(file, markdown, title, landscape = false) {
  const width = landscape ? 16838 - 2 * 850 : 11906 - 2 * 1247;
  const { children, numbering } = convert(markdown, { width, tableSize: landscape ? 16 : 20 });
  const heading = (size, before, after) => ({
    run: { font: FONT, size, bold: true, color: "14233B" },
    paragraph: { spacing: { before, after }, keepNext: true },
  });
  const document = new d.Document({
    title,
    creator: "BeltFlow",
    styles: {
      default: {
        document: { run: { font: FONT, size: 22, language: { value: "pt-BR" } } },
        title: heading(36, 0, 200),
        heading1: heading(28, 320, 120),
        heading2: heading(24, 240, 100),
        heading3: heading(22, 180, 80),
      },
    },
    numbering: { config: numbering },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906,
              height: 16838,
              orientation: landscape ? d.PageOrientation.LANDSCAPE : d.PageOrientation.PORTRAIT,
            },
            margin: landscape
              ? { top: 850, bottom: 850, left: 850, right: 850 }
              : { top: 1247, bottom: 1247, left: 1247, right: 1247 },
          },
        },
        footers: {
          default: new d.Footer({
            children: [
              new d.Paragraph({
                alignment: d.AlignmentType.RIGHT,
                children: [
                  new d.TextRun({
                    size: 16,
                    color: "5B6B82",
                    children: [`${title}, página `, d.PageNumber.CURRENT],
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  writeFileSync(path.join(HERE, file), await d.Packer.toBuffer(document));
  process.stdout.write(`${file}\n`);
}

await write("1-termo-do-piloto.docx", pilotTerms(), "BeltFlow: termo do piloto (rascunho)");
await write("2-textos-do-aplicativo.docx", appTexts(), "BeltFlow: textos do aplicativo");
await write(
  "3-inventario-de-dados.docx",
  doc("DATA_INVENTORY.md"),
  "BeltFlow: inventário de dados pessoais",
  true,
);
