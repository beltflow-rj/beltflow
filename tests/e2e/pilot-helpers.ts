import { readFile } from "node:fs/promises";

import { type Download, expect, type Locator, type Page } from "@playwright/test";

import { createBillingAcademy, reactivateIfSuspended } from "./billing-helpers";
import { card, SUPER_ADMIN, supabaseAs } from "./helpers";

// Sprint 10a — apoio dos E2E do "pronto para o piloto" (pilot.spec.ts e pilot-mobile.spec.ts).
// Importar, exportar, suspender e os primeiros passos usam uma academia descartável por teste
// (createBillingAcademy: a Super Admin cria, com dono e admin de verdade), para rodar de novo no
// mesmo banco sem limpar nada e sem mexer na Academia Demo. Os dados são sintéticos.

export { createBillingAcademy as createPilotAcademy, reactivateIfSuspended };

export const importUrl = (slug: string) => `/app/${slug}/students/import`;
export const exportUrl = (slug: string) => `/app/${slug}/settings/export`;
export const PLATFORM_MESSAGES_URL = "/platform/messages";
/** Um aluno do seed da Academia Demo: não pode aparecer na exportação de outra academia. */
export const DEMO_STUDENT_NAME = "Teo Passagem (fictício)";
/** Os arquivos do .zip da exportação (src/lib/export/academy.ts). */
export const EXPORT_FILE_NAMES = [
  "alunos.csv",
  "responsaveis.csv",
  "vinculos-responsaveis.csv",
  "turmas.csv",
  "presencas.csv",
  "graduacoes.csv",
  "mensalidades.csv",
  "pagamentos.csv",
  "certificados.csv",
  "interessados.csv",
  "numeros-de-antes.csv",
  "recados.csv",
  "dias-sem-aula.csv",
  "ausencias-combinadas.csv",
  "recados-para-alunos.csv",
  "LEIAME.txt",
];

const HEADER = [
  "Nome completo",
  "Data de nascimento",
  "E-mail",
  "Telefone",
  "Data de matrícula",
  "Situação",
  "Faixa",
  "Grau",
  "Nome do responsável",
  "E-mail do responsável",
  "Telefone do responsável",
  "Parentesco",
];

/** Uma célula CSV com `;` (aspas quando precisa). */
function cell(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export type PilotCsv = {
  csv: string;
  names: {
    adult: string;
    minorWithGuardian: string;
    minorAlone: string;
    badDate: string;
    formula: string;
    guardian: string;
  };
};

/**
 * A planilha sintética do teste, no formato do modelo: 6 linhas que dão 3 "serão criados", 1 menor
 * sem responsável (entra inativo), 1 repetida no próprio arquivo (pulada) e 1 com data inválida.
 * Uma delas tem o nome começando com "=" (injeção de fórmula: na exportação sai como texto).
 */
export function pilotCsv(id: string): PilotCsv {
  const names = {
    adult: `Adulto Importado ${id}`,
    minorWithGuardian: `Criança Com Responsável ${id}`,
    minorAlone: `Criança Sem Responsável ${id}`,
    badDate: `Data Ruim ${id}`,
    formula: `=HYPERLINK("https://exemplo.test","Formula ${id}")`,
    guardian: `Mãe Responsável ${id}`,
  };
  const year = new Date().getFullYear();
  const rows = [
    [names.adult, "10/05/1990", "", "", "", "Ativo", "Azul", "2", "", "", "", ""],
    [
      names.minorWithGuardian,
      `15/03/${year - 10}`,
      "",
      "",
      "",
      "Ativo",
      "Branca",
      "0",
      names.guardian,
      `mae.${id}@exemplo.test`,
      "(21) 99999-0000",
      "Mãe",
    ],
    [names.minorAlone, `20/07/${year - 9}`, "", "", "", "Ativo", "", "", "", "", "", ""],
    [names.badDate, "31/02/2000", "", "", "", "Ativo", "", "", "", "", "", ""],
    [names.adult, "10/05/1990", "", "", "", "Ativo", "Azul", "2", "", "", "", ""],
    [names.formula, "01/01/1995", "", "", "", "Experimental", "", "", "", "", "", ""],
  ];
  const csv = "\uFEFF" + [HEADER, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
  return { csv, names };
}

/** Envia a planilha na etapa 1 (arquivo e ciência dos dados) e espera a etapa seguinte. */
export async function uploadSpreadsheet(page: Page, csv: string, fileName = "alunos.csv") {
  const input = page.getByLabel("Arquivo da planilha (.csv)");
  await expect(input).toBeVisible();
  const submit = page.getByRole("button", { name: "Conferir a planilha" }).first();
  // O formulário é de cliente (useActionState): o envio antes da hidratação se perderia.
  await expect
    .poll(() => submit.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))))
    .toBe(true);
  await input.setInputFiles({ name: fileName, mimeType: "text/csv", buffer: Buffer.from(csv) });
  const notice = page.getByRole("checkbox", { name: /Confirmo que o aluno/ });
  if (!(await notice.isChecked())) await notice.check();
  await submit.click();
}

/** A seção da prévia: etapa 3, ou 4 quando a planilha traz turma ou plano. */
export function previewSection(page: Page, step: 3 | 4 = 3): Locator {
  return card(page, `${step}. Conferir e importar`);
}

/** A linha N da prévia ou do resultado. */
export function importRow(scope: Locator, rowNumber: number): Locator {
  return scope.locator(`[data-import-row="${rowNumber}"]`);
}

/** Lê os arquivos de um .zip (método STORE, sem compressão, como o gerador do app). */
export function readStoredZip(bytes: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  // Fim do diretório central: assinatura 0x06054b50, procurada do fim para o começo.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i -= 1) {
    if (bytes.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  expect(eocd, "o arquivo não é um .zip").toBeGreaterThanOrEqual(0);
  const count = bytes.readUInt16LE(eocd + 10);
  let offset = bytes.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i += 1) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    const method = bytes.readUInt16LE(offset + 10);
    const size = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const local = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    expect(method, `${name} não está em STORE`).toBe(0);
    expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    files.set(name, bytes.subarray(start, start + size).toString("utf8"));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

/** O conteúdo de um arquivo baixado. */
export async function downloadedText(download: Download): Promise<Buffer> {
  const path = await download.path();
  expect(path, "o download não terminou").toBeTruthy();
  return readFile(path!);
}

/** Suspende a academia descartável pela função da plataforma (como a tela da Super Admin faz). */
export async function suspendAcademy(academyId: string): Promise<void> {
  const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
  const untyped = platform as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ error: { message: string } | null }>;
  };
  const { error } = await untyped.rpc("suspend_academy", {
    p_academy_id: academyId,
    p_reason_code: "academy_request",
  });
  expect(error, error?.message).toBeNull();
}

/** A folha do "Fale com a BeltFlow", aberta pelo item do menu (no celular, dentro do menu). */
export async function openSupportSheet(page: Page): Promise<Locator> {
  const trigger = page.getByRole("button", { name: "Fale com a BeltFlow" });
  if (!(await trigger.isVisible())) {
    const menu = page.getByRole("button", { name: "Abrir menu" });
    await expect
      .poll(() => menu.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))))
      .toBe(true);
    await menu.click();
  }
  await expect(trigger).toBeVisible();
  await expect
    .poll(() =>
      trigger.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))),
    )
    .toBe(true);
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Fale com a BeltFlow" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Manda uma mensagem pela folha já aberta e espera a confirmação. */
export async function sendSupportMessage(sheet: Locator, kind: string, body: string) {
  await sheet.getByRole("group", { name: "Tipo" }).getByText(kind, { exact: true }).click();
  await expect(sheet.getByRole("radio", { name: kind })).toBeChecked();
  await sheet.getByLabel("Mensagem", { exact: true }).fill(body);
  await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(sheet.locator("[data-support-sent]")).toContainText("Mensagem enviada");
}
