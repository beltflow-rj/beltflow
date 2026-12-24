-- =============================================================================
-- BeltFlow — produção (revisão antes do piloto, 22/12/2026): pedido de exclusão de dados (LGPD).
-- Pelo SQL Editor do painel, um passo por vez, depois do pedido por escrito da academia
-- (docs/OPERATIONS.md, seção 8). O arquivo como está só mostra a prévia: quem apaga é o passo 2.
--
-- Antes de começar:
--   - O id do aluno é o fim do endereço da ficha dele no app. Troque TROQUE-PELO-ID-DO-ALUNO por ele.
--   - Em Interessados, procure a pessoa pelo telefone e pelo e-mail, e use "Excluir dados deste
--     interessado". A função só alcança o interessado que virou este aluno.
-- O que a função não procura, porque o banco não sabe de quem é: o nome digitado no motivo de uma aula
-- cancelada, num campeonato, no site, num plano, na observação de outro aluno, em Fale com a BeltFlow ou
-- num convite para a equipe.
-- As cópias de segurança guardam os dados até vencerem. Se uma for restaurada, apague de novo.
-- =============================================================================

-- Passo 1. A prévia. Não grava nada. Confira na primeira linha o nome, a matrícula e a academia.
select * from private.erase_student('TROQUE-PELO-ID-DO-ALUNO');

-- Passo 2. Apagar. Não tem volta. Selecione só a linha entre as marcas de comentário e rode.
-- Guarde o resultado: as linhas "Falta no painel" dizem o arquivo da foto (Storage) e a conta de login
-- (Authentication, Users) que você apaga à mão, e rodar de novo não mostra a conta outra vez. As linhas
-- "Responsável" dizem quem saiu e quem continua cadastrado, inclusive quem já tinha sido desvinculado deste
-- aluno: também só aparecem agora.
/*
select * from private.erase_student('TROQUE-PELO-ID-DO-ALUNO', true);
*/

-- Passo 3. Conferência, depois de apagar a foto e a conta. A ficha diz "Aluno removido a pedido", as fotos
-- são 0 e o id da conta do passo 2 não aparece mais.
/*
select s.full_name as ficha,
  (select count(*) from storage.objects o
   where o.bucket_id = 'student-photos' and o.name like s.academy_id || '/' || s.id || '/%') as fotos,
  (select string_agg(p.id::text, ', ') from public.profiles p
   where p.full_name = '' and private.account_uses(p.id) = 0) as contas_sem_nome_e_sem_cadastro
from public.students s
where s.id = 'TROQUE-PELO-ID-DO-ALUNO';
*/

-- Passo 4. Só se o pedido incluir um responsável que ficou: o que não está vinculado a nenhum aluno. O id
-- está no resultado do passo 2. A lista, a prévia e a linha que apaga (troque TROQUE-PELO-ID-DO-RESPONSAVEL
-- pelo id).
/*
select g.id, g.full_name, a.name as academia
from public.guardians g
join public.academies a on a.id = g.academy_id
where not exists (select 1 from public.student_guardians sg where sg.guardian_id = g.id)
order by a.name, g.full_name;
*/
/*
select * from private.erase_guardian('TROQUE-PELO-ID-DO-RESPONSAVEL');
*/
/*
select * from private.erase_guardian('TROQUE-PELO-ID-DO-RESPONSAVEL', true);
*/

-- Passo 5. O registro de acessos do Supabase guarda o nome e o e-mail de quem entrou, e não sai com a conta. Depois
-- de apagar a conta no painel, troque TROQUE-PELO-ID-DA-CONTA pelo id que o passo 2 mostrou.
/*
delete from auth.audit_log_entries l
where l.payload ->> 'actor_id' = 'TROQUE-PELO-ID-DA-CONTA'
  and not exists (select 1 from auth.users u where u.id::text = 'TROQUE-PELO-ID-DA-CONTA');
*/

-- Passo 6. Só se o aluno saiu ao desfazer uma importação de planilha: a ficha não existe mais, os passos 1 e 2
-- dizem "Nenhum aluno com este id", mas o Histórico guarda a cópia. A lista de quem saiu (alunos e responsáveis),
-- para achar o id pelo nome; troque TROQUE-PELO-ENDERECO pelo endereço curto da academia.
/*
select l.created_at, l.entity, l.entity_id, l.old_data ->> 'full_name' as nome, l.old_data ->> 'birth_date' as nascimento
from public.audit_logs l
join public.academies a on a.id = l.academy_id
where a.slug = 'TROQUE-PELO-ENDERECO' and l.entity in ('students', 'guardians') and l.action = 'delete'
order by nome;
*/
-- Tirar os dados pessoais dessas cópias. Uma vez para o aluno e uma para cada responsável que também pediu:
-- troque TROQUE-PELO-ID-APAGADO, nos três lugares, pelo entity_id da lista. A resposta é quantas linhas mudaram.
/*
select private.erase_audit_rows(array(
  select l.id from public.audit_logs l
  where l.entity_id = 'TROQUE-PELO-ID-APAGADO'
     or coalesce(l.new_data, l.old_data) ->> 'student_id' = 'TROQUE-PELO-ID-APAGADO'
     or coalesce(l.new_data, l.old_data) ->> 'guardian_id' = 'TROQUE-PELO-ID-APAGADO'));
*/
