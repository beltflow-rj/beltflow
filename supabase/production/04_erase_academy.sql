-- =============================================================================
-- BeltFlow — produção (23/12/2026): apagar os dados de uma academia que saiu.
-- Pelo SQL Editor do painel, um passo por vez (docs/OPERATIONS.md, seção 10). O arquivo como está só mostra
-- a prévia: quem apaga é o passo 2.
--
-- Antes de começar:
--   - O dono já baixou os dados (Configurações, Exportar dados) e confirmou por escrito que pode apagar.
--   - O contrato está encerrado no app: Plataforma, Assinaturas, a academia, Encerrar contrato. Sem isso a
--     função recusa.
--   - Há uma cópia de segurança recente. Apagar não tem volta.
-- Troque TROQUE-PELO-ENDERECO-DA-ACADEMIA pelo fim do endereço dela no app (o que vem depois de /app/).
-- Ficam: o nome e o endereço da academia, e as faturas, os pagamentos e o histórico da assinatura com a BeltFlow.
-- As cópias de segurança guardam os dados até vencerem. Se uma for restaurada, apague de novo.
-- =============================================================================

-- Passo 1. A prévia. Não grava nada. Confira na primeira linha o nome e o endereço da academia.
-- Guarde já este resultado: os ids das contas são os mesmos do passo 2, e rodar o passo 2 de novo não os mostra.
-- O painel corta uma consulta em 60 segundos. Se a prévia passar de 20 segundos, faça os passos 1 e 2 pelo psql,
-- em conexão direta. Se o passo 2 for cortado, rode a prévia de novo: "0" na primeira linha quer dizer que gravou.
select e.* from public.academies a cross join lateral private.erase_academy(a.id) e
where a.slug = 'TROQUE-PELO-ENDERECO-DA-ACADEMIA';

-- Passo 2. Apagar. Não tem volta. Selecione só as linhas entre as marcas de comentário e rode.
-- Guarde o resultado até o fim: as linhas "Falta" dizem as contas de login (passo 3) e as pastas de arquivos.
/*
select e.* from public.academies a cross join lateral private.erase_academy(a.id, 'TROQUE-PELO-ENDERECO-DA-ACADEMIA') e
where a.slug = 'TROQUE-PELO-ENDERECO-DA-ACADEMIA';
*/

-- Passo 3. As contas de login de quem só usava o BeltFlow nesta academia, e o registro de acessos delas. Troque
-- TROQUE-PELOS-IDS pela lista de ids do passo 2, como veio (separada por vírgula). Se a lista for longa, faça de
-- 100 em 100. Só sai conta que o passo 2 esvaziou e que ninguém usa em outro lugar.
/*
with gone as (
  delete from auth.users u
  where u.id = any (string_to_array('TROQUE-PELOS-IDS', ',')::uuid[]) and private.account_uses(u.id) = 0
    and exists (select 1 from public.profiles p where p.id = u.id and p.full_name = '')
  returning u.id
), logs as (
  delete from auth.audit_log_entries l where l.payload ->> 'actor_id' in (select g.id::text from gone g) returning 1
)
select (select count(*) from gone) as contas_apagadas, (select count(*) from logs) as registros_de_acesso;
*/

-- Passo 4. No painel, em Storage: apague a pasta da academia em cada lugar que o passo 2 apontou.
-- Depois, a conferência: tudo 0. "registros" é a prévia de novo: se alguém gravou algo durante a exclusão (uma
-- mensagem para a BeltFlow, por exemplo), ele aparece ali, e é só repetir o passo 2.
/*
select (select e.affected from private.erase_academy(a.id) e limit 1) as registros,
  (select count(*) from storage.objects o where o.name like a.id || '/%') as arquivos,
  (select count(*) from auth.users u where u.id = any (string_to_array('TROQUE-PELOS-IDS', ',')::uuid[])
     and private.account_uses(u.id) = 0) as contas
from public.academies a where a.slug = 'TROQUE-PELO-ENDERECO-DA-ACADEMIA';
*/
