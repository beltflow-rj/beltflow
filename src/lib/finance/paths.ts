// Endereços das telas do financeiro (Sprint 05), num lugar só: as páginas montam os links e as
// Server Actions revalidam os mesmos caminhos. Sem dependência de servidor. Nada de valor ou dado
// de aluno na URL (plano, seção 8): só o mês, a situação e a busca.

/** Tela "Financeiro". Com `month` ("AAAA-MM"), abre naquele mês (`?month=`). */
export const financePath = (slug: string, month?: string) =>
  month ? `/app/${slug}/finance?month=${month}` : `/app/${slug}/finance`;

/** Vários pagamentos de uma vez. */
export const batchPaymentsPath = (slug: string) => `/app/${slug}/finance/payments`;

/** Planos de mensalidade. */
export const financePlansPath = (slug: string) => `/app/${slug}/finance/plans`;

/** Configurações da academia (o vencimento padrão também aparece lá). */
export const settingsPath = (slug: string) => `/app/${slug}/settings`;
