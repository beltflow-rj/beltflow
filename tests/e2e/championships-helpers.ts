import { expect, type Locator, type Page } from "@playwright/test";

import { addDaysIso, DEMO_BASE, todayInAcademy } from "./helpers";
import { psql } from "./site-helpers";

// Sprint 08b — apoio dos specs dos Campeonatos (championships.spec.ts e
// championships-mobile.spec.ts). Os eventos do seed são todos fictícios (supabase/seed.sql, bloco
// da 08b), com datas a partir de hoje no fuso da academia, e os links num domínio de teste
// (beltflow.test) que não existe: os testes nunca abrem o link, só conferem o atributo.
//
// Re-executável sem `npm run db:reset`: o que o teste cria tem nome único (sufixo só de letras, para
// nunca parecer peso medido, "5kg") e sai no fim (inscrição removida, evento arquivado).

export const CHAMPIONSHIPS_URL = `${DEMO_BASE}/championships`;
export const MEDALS_URL = `${CHAMPIONSHIPS_URL}/medals`;
export const PLATFORM_CHAMPIONSHIPS_URL = "/platform/championships";

/** Os eventos do seed (nomes exatos). */
export const SEED_EVENTS = {
  /** Catálogo, já realizado há 20 dias (Bia ouro e bronze, Davi prata, Leo participou). */
  past: "Copa Fictícia de Inverno (seed)",
  /** Catálogo, CBJJ, SP, daqui a 30 dias (Bia inscrita; Lia confirmada pelo professor). */
  next: "Aberto Fictício Nacional (seed)",
  /** Catálogo, IBJJF, PR, daqui a 90 dias, conferido há 45 dias ("Conferido em" em destaque). */
  stale: "Pan Fictício das Américas (seed)",
  /** Catálogo, federação estadual (RJ), daqui a 45 dias. */
  state: "Estadual Fictício do Rio (seed)",
  /** Catálogo, AJP, cancelado. */
  cancelled: "Copa Fictícia Cancelada (seed)",
  /** Evento da academia (o festival interno), daqui a 15 dias. */
  local: "Festival Interno da Academia Demo (seed)",
} as const;

/** Data de início do evento realizado do seed (hoje − 20), para o ano do quadro de medalhas. */
export function pastEventYear(): number {
  return Number(addDaysIso(todayInAcademy(), -20).slice(0, 4));
}

/** Sufixo único só com letras (o nome da categoria de peso recusa "dígito + kg"). */
export function letterSuffix(length = 8): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  return Array.from({ length }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}

/** O cartão de um evento na lista, pelo nome. */
export function eventCard(page: Page, name: string): Locator {
  return page.locator("li[data-championship-id]").filter({
    has: page.getByRole("link", { name, exact: false }),
  });
}

/** A linha de um atleta na ficha do evento, pelo nome do aluno e pela categoria. */
export function athleteRow(page: Page, studentName: string, category?: string): Locator {
  let rows = page
    .locator("li[data-entry-id]")
    .filter({ has: page.getByRole("link", { name: studentName, exact: true }) });
  if (category) rows = rows.filter({ hasText: category });
  return rows;
}

/** Id de um evento pelo nome (o seed não fixa os ids do catálogo). */
export function championshipIdByName(name: string): string {
  const lit = `'${name.replace(/'/g, "''")}'`;
  const id = psql(
    `select id from public.championships where name = ${lit} and archived_at is null order by created_at desc limit 1`,
  );
  expect(id, `o evento "${name}" não está no banco`).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

export const championshipUrl = (id: string) => `${CHAMPIONSHIPS_URL}/${id}`;

/** Um aluno da Academia Demo pelo número de registro: id e nome. */
export function studentByRegistration(registration: number): { id: string; fullName: string } {
  const out = psql(
    `select s.id || '|' || s.full_name from public.students s
     join public.academies a on a.id = s.academy_id
     where a.slug = 'academia-demo' and s.registration_number = ${registration}`,
  );
  const [id, fullName] = out.split("|");
  expect(id, `o aluno de registro ${registration} não está no seed`).toBeTruthy();
  return { id: id!, fullName: fullName! };
}

/** Nome completo de um aluno pelo id. */
export function studentName(id: string): string {
  const name = psql(`select full_name from public.students where id = '${id}'`);
  expect(name, `o aluno ${id} não está no seed`).toBeTruthy();
  return name;
}

/** Número de um total do quadro de medalhas ("Ouro", "Prata", "Bronze", "Participações"). */
export async function medalTotal(page: Page, label: string): Promise<number> {
  const totals = page.getByRole("region", { name: /^Totais de / });
  const cardEl = totals.locator('[data-slot="card"]').filter({
    has: page.getByRole("heading", { name: label, exact: true }),
  });
  const text = (await cardEl.innerText()).replace(label, "");
  const value = Number(text.match(/\d+/)?.[0] ?? NaN);
  expect(Number.isFinite(value), `total "${label}" sem número`).toBe(true);
  return value;
}
