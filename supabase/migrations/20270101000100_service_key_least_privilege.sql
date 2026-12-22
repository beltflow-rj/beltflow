-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): a chave de serviço com o mínimo
--
-- O Supabase tem uma opção por projeto, "Automatically expose new tables". Ligada, todo objeto que o
-- `postgres` cria em `public` já nasce aberto para os papéis da API. No banco local ela está
-- desligada (supabase/config.jsonc); na nuvem, depende de como o projeto foi criado. Recriei o banco
-- com a opção ligada e comparei:
--   - anon e authenticated: nenhuma diferença (as migrations já revogam e concedem à mão);
--   - service_role: SELECT, INSERT, UPDATE e DELETE nas 53 tabelas, passando por cima do RLS, e
--     EXECUTE em todas as funções. O pgTAP 41 (K1) falhava.
-- Mesmo no local sobrava TRUNCATE em 43 tabelas.
--
-- O app usa a chave de serviço para UMA coisa: submit_public_lead, o formulário do site público
-- (src/lib/public/lead-intake.ts). Agora ela só alcança as quatro funções abaixo, em qualquer
-- projeto: uma chave vazada não lê nem altera cadastro, mensalidade ou presença pela API.
-- As rotinas do pg_cron rodam como `postgres` e não dependem destes grants.
--
-- Não destrutiva: só permissões. Não mexe em anon nem no public_site.
-- =============================================================================

revoke all on all tables in schema public from service_role;
revoke all on all sequences in schema public from service_role;
revoke execute on all functions in schema public from service_role;

grant execute on function
  public.submit_public_lead(text, jsonb, text, text),
  public.anonymize_stale_leads(timestamptz),
  public.purge_old_alerts(),
  public.refresh_alerts_nightly()
to service_role;

-- O que for criado daqui para a frente também nasce fechado: sem isto, na nuvem com a opção
-- ligada, uma função nova seria executável por qualquer usuário logado até alguém revogar.
alter default privileges in schema public revoke all on tables from service_role;
alter default privileges in schema public revoke all on sequences from service_role;
alter default privileges in schema public revoke execute on functions from authenticated, service_role;
