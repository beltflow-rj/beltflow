-- =============================================================================
-- BeltFlow — Sprint 18b: o convite do portal vale 30 dias (25/12/2026)
--
-- Os convites saem todos na mesma semana, e com 7 dias venciam juntos, antes de muita gente abrir a
-- mensagem. O prazo é o padrão de `expires_at`: create_portal_invitation não informa a data, e devolve a
-- que ficou gravada. Por isso nenhuma função muda.
--
-- Vale só para o convite criado daqui em diante; o que já existe fica com a data que tem. O convite da
-- equipe (academy_invitations) continua em 7 dias. O link continua de uso único e só para quem confirma o
-- e-mail do cadastro.
--
-- Não destrutiva: nenhuma linha, permissão ou função muda. Para voltar atrás, o mesmo comando com '7 days'.
-- =============================================================================

alter table public.portal_invitations
  alter column expires_at set default (now() + interval '30 days');
