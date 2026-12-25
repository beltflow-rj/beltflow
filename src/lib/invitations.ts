/**
 * Quantos dias o link vale, para os textos das telas. Quem decide é o banco (o padrão de `expires_at` nas duas tabelas),
 * e o db-mirror confere que os números são os mesmos. Até que dia e hora vale cada convite vem sempre do `expires_at` dele.
 */
export const TEAM_INVITATION_DAYS = 7;
export const PORTAL_INVITATION_DAYS = 30;
