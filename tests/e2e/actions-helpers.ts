import { expect, type Locator, type Page } from "@playwright/test";

import { DEMO_ACADEMY_ID } from "./certificates-helpers";
import { DEMO_BASE, waitForHydration } from "./helpers";
import { psql } from "./site-helpers";

// Sprint 08a — apoio dos specs das Ações (actions.spec.ts e actions-mobile.spec.ts).
//
// Os avisos dos testes são criados direto no banco LOCAL (psql como `postgres`, o mesmo caminho do
// site-helpers), para alunos do seed, com uma chave de deduplicação nova a cada aviso
// ("absence_short:<aluno>:<32 hex aleatórios>", no formato que o CHECK aceita). Assim o teste não
// depende de quantos dias o seed tem de chamada nem do relógio.
//
// O app atualiza os avisos ao abrir as Ações (refresh_academy_alerts, no máximo a cada 10 minutos).
// Essa atualização fecharia os avisos de teste (a condição real não vale para o aluno do seed),
// então `holdRefresh()` marca `last_refreshed_at = now()` antes de cada teste: a trava de 10
// minutos faz a atualização sair sem mexer em nada. O fim de cada teste fecha os avisos criados
// (`closeTestAlerts`) e devolve o "Não quer mensagens" dos cadastros que o teste mudou.
//
// Re-executável sem `npm run db:reset`: cada aviso usa uma chave nova; nada do seed é apagado (os
// avisos de teste ficam fechados como "dispensado", e a rotina de 13 meses os apaga).

export const ACTIONS_URL = `${DEMO_BASE}/actions`;
export const RESULTS_URL = `${DEMO_BASE}/results`;
export const ACTION_SETTINGS_URL = `${DEMO_BASE}/settings/actions`;
export const alertUrl = (id: string) => `${DEMO_BASE}/actions/${id}`;

/** Os avisos criados por esta rodada (fechados no fim de cada teste). */
const created: string[] = [];

/** 32 dígitos hexadecimais aleatórios (o episódio da chave de deduplicação). */
function randomHex(): string {
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

/** Texto SQL seguro para um literal (aspas simples dobradas). */
const lit = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** A atualização ao abrir a página sai sem mexer em nada pelos próximos 10 minutos. */
export function holdRefresh() {
  psql(
    `update public.alert_settings set last_refreshed_at = now() where academy_id = ${lit(DEMO_ACADEMY_ID)}`,
  );
}

export type SeedStudent = { id: string; fullName: string };

/**
 * Um aluno ativo do seed da Academia Demo: adulto com telefone (`adult`) ou menor com responsável
 * legal com telefone (`minor`). Sempre o mesmo (o primeiro pelo nome), para o teste ser estável.
 */
export function seedStudent(kind: "adult" | "minor"): SeedStudent {
  const filter =
    kind === "adult"
      ? `s.birth_date <= (current_date - interval '18 years')
         and coalesce(btrim(s.phone), '') <> ''`
      : `s.birth_date > (current_date - interval '18 years')
         and exists (
           select 1 from public.student_guardians sg
           join public.guardians g on g.id = sg.guardian_id
           where sg.student_id = s.id and sg.is_legal_guardian
             and coalesce(btrim(g.phone), '') <> '')`;
  const out = psql(
    `select s.id || '|' || s.full_name from public.students s
     where s.academy_id = ${lit(DEMO_ACADEMY_ID)} and s.status = 'active'
       and s.archived_at is null and ${filter}
     order by s.full_name limit 1`,
  );
  const [id, fullName] = out.split("|");
  expect(
    id,
    `o seed não tem aluno ${kind === "adult" ? "adulto com telefone" : "menor com responsável legal"} ativo`,
  ).toBeTruthy();
  return { id: id!, fullName: fullName! };
}

/** O responsável legal (com telefone) do aluno menor. */
export function legalGuardianOf(studentId: string): { id: string; fullName: string } {
  const out = psql(
    `select g.id || '|' || g.full_name from public.student_guardians sg
     join public.guardians g on g.id = sg.guardian_id
     where sg.student_id = ${lit(studentId)} and sg.is_legal_guardian
       and coalesce(btrim(g.phone), '') <> ''
     order by g.full_name limit 1`,
  );
  const [id, fullName] = out.split("|");
  return { id: id!, fullName: fullName! };
}

/**
 * Abre um aviso de ausência para o aluno (como o refresh abriria): última presença há `days` dias.
 * Devolve o id do aviso. `kind` padrão: "Sem treinar".
 */
export function openAbsenceAlert(
  student: SeedStudent,
  opts: { kind?: "absence_short" | "absence_long"; days?: number } = {},
): string {
  const kind = opts.kind ?? "absence_short";
  const days = opts.days ?? 9;
  const id = psql(
    `insert into public.alerts
       (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, status, opened_at, details)
     values (${lit(DEMO_ACADEMY_ID)}, ${lit(kind)}, 'student', ${lit(student.id)}, ${lit(student.id)},
       ${lit(`${kind}:${student.id}:${randomHex()}`)}, 'open', now() - interval '2 days',
       jsonb_build_object('last_present_on', current_date - ${days}))
     returning id`,
  )
    .split(/\r?\n/)[0]!
    .trim();
  created.push(id);
  return id;
}

/** Quantos eventos de um tipo o aviso tem (o "Sim, mandei" grava um `action`). */
export function alertEventCount(alertId: string, kind = "action"): number {
  return Number(
    psql(
      `select count(*) from public.alert_events where alert_id = ${lit(alertId)} and kind = ${lit(kind)}`,
    ),
  );
}

/** O último evento `action` do aviso: canal, resultado e nota. */
export function lastAction(alertId: string): { channel: string; outcome: string; note: string } {
  const [channel = "", outcome = "", note = ""] = psql(
    `select coalesce(channel,'') || '|' || coalesce(outcome,'') || '|' || coalesce(note,'')
     from public.alert_events where alert_id = ${lit(alertId)} and kind = 'action'
     order by created_at desc limit 1`,
  ).split("|");
  return { channel, outcome, note };
}

export function alertStatus(alertId: string): string {
  return psql(`select status from public.alerts where id = ${lit(alertId)}`);
}

/** Fecha os avisos desta rodada que ficaram abertos (o próximo teste começa limpo). */
export function closeTestAlerts() {
  const ids = created.splice(0);
  if (ids.length === 0) return;
  psql(
    `update public.alerts set status = 'dismissed', snoozed_until = null, closed_at = now(),
       close_reason = 'not_applicable'
     where id in (${ids.map(lit).join(", ")}) and status in ('open', 'snoozed')`,
  );
}

/** Liga ou desliga o "Não quer mensagens" direto no banco (para preparar e para limpar). */
export function setOptOut(table: "students" | "guardians", id: string, value: boolean) {
  psql(`update public.${table} set contact_opt_out = ${value} where id = ${lit(id)}`);
}

/** O cartão do aviso na lista (o `li` com o tipo e o nome no nome acessível). */
export function alertCard(page: Page, alertId: string): Locator {
  return page.locator(`li[data-alert-id="${alertId}"]`);
}

/**
 * "Abrir WhatsApp" abre o wa.me numa aba nova. O teste não sai para a internet: a aba é fechada
 * assim que nasce, e devolve o endereço que ela tentou abrir.
 */
export async function clickOpenWhatsApp(page: Page, card: Locator): Promise<string> {
  await page
    .context()
    .route(/https:\/\/wa\.me\//, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp (teste)</p>" }),
    );
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    card.getByRole("link", { name: /Abrir WhatsApp/ }).click(),
  ]);
  const url = popup.url();
  await popup.close();
  return url;
}

/** Abre o menu "Mais" do cartão e escolhe uma opção (o menu fica num portal, fora do cartão). */
export async function chooseFromMore(page: Page, card: Locator, option: string | RegExp) {
  const more = card.getByRole("button", { name: /^Mais/ });
  await waitForHydration(more);
  await more.click();
  await page.getByRole("menuitem", { name: option }).click();
}
