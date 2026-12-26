// Endereços das telas do financeiro (Sprint 05), num lugar só: as páginas montam os links e as
// Server Actions revalidam os mesmos caminhos. Sem dependência de servidor. Nada de valor ou dado
// de aluno na URL (plano, seção 8): só o mês, a situação e a busca.

/** Tela "Financeiro". Com `month` ("AAAA-MM"), abre naquele mês (`?month=`). */
export const financePath = (slug: string, month?: string) =>
  month ? `/app/${slug}/finance?month=${month}` : `/app/${slug}/finance`;

/** O parâmetro da ficha que abre o formulário que para a cobrança (stopShortcut). Não leva nada do aluno. */
export const STOP_PARAM = "parar";

/** A ligação do plano, na ficha de quem parou e teve a mensalidade cancelada. */
export const stopChargingPath = (slug: string, studentId: string) =>
  `/app/${slug}/students/${studentId}?${STOP_PARAM}=1#plano-atual`;

/** Vários pagamentos de uma vez. */
export const batchPaymentsPath = (slug: string) => `/app/${slug}/finance/payments`;

/** O Caixa: quanto entrou, pelo dia do pagamento. */
export const cashPath = (slug: string) => `/app/${slug}/finance/cash`;

/** O Caixa num período. Só o período vai no endereço. */
export function cashHref(
  slug: string,
  { key, from, to }: { key: string; from: string; to: string },
): string {
  if (key === "today") return cashPath(slug);
  return key === "custom"
    ? `${cashPath(slug)}?${new URLSearchParams({ period: "custom", from, to })}`
    : `${cashPath(slug)}?period=${key}`;
}

/** "Receber" (Sprint 19c): o professor que o dono liberou acha a mensalidade e dá baixa. */
export const receivePath = (slug: string) => `/app/${slug}/receive`;

/** "Recebi hoje": só o que a própria pessoa registrou. Com `day`, o de até 7 dias atrás. */
export const receivedPath = (slug: string, day?: string) =>
  day ? `/app/${slug}/receive/received?day=${day}` : `/app/${slug}/receive/received`;

/** "Quem atrasou" (Sprint 20b): para onde leva o aviso do celular (src/lib/notices/domain.ts usa o mesmo endereço). */
export const overduePath = (slug: string) => `/app/${slug}/finance/overdue`;

/** Planos de mensalidade. */
export const financePlansPath = (slug: string) => `/app/${slug}/finance/plans`;

/** Configurações da academia (o vencimento padrão também aparece lá). */
export const settingsPath = (slug: string) => `/app/${slug}/settings`;
