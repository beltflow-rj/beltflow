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
-- cancelada, num campeonato, no site, num plano, na observação de outro aluno, em Fale com a BeltFlow,
-- num convite para a equipe ou num recado do Mural (passo 7).
-- As cópias de segurança guardam os dados até vencerem. Se uma for restaurada, apague de novo.
-- =============================================================================

-- Passo 1. A prévia. Não grava nada. Confira na primeira linha o nome, a matrícula e a academia. Anote à parte o nome do
-- aluno e o do responsável: o passo 2 tira o nome de todo lugar, e o passo 7 precisa dele. No fim, jogue a anotação fora.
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

-- Passo 7. O nome escrito num recado do Mural. Texto livre não diz de quem fala: procure pelo nome e, depois, pelo
-- sobrenome, também nos recados terminados, nos tirados e nos que a academia já corrigiu, porque o Histórico guarda o
-- texto antigo. Acento e maiúscula não importam; apelido e nome escrito errado, sim. Troque TROQUE-PELO-ENDERECO pelo
-- endereço curto da academia e TROQUE-PELO-NOME pelo que procura. Leia cada linha: um homônimo também aparece.
-- cita_hoje diz se o recado de hoje ainda traz o nome; onde_aparece mostra os textos em que ele está.
/*
with alvo as (
  select a.id as academy_id, '%' || private.normalize_search('TROQUE-PELO-NOME') || '%' as nome
  from public.academies a where a.slug = 'TROQUE-PELO-ENDERECO'
), textos as (
  select l.entity_id as recado, concat_ws(' | ', t.row ->> 'title', t.row ->> 'body') as texto
  from alvo
  join public.audit_logs l on l.academy_id = alvo.academy_id and l.entity = 'announcements'
  cross join lateral (values (l.old_data), (l.new_data)) t(row)
  union
  select an.id::text, an.title || ' | ' || an.body
  from alvo join public.announcements an on an.academy_id = alvo.academy_id
)
select x.recado, coalesce(private.normalize_search(an.title || ' | ' || an.body) like alvo.nome, false) as cita_hoje,
       an.title || ' | ' || an.body as texto_de_hoje, string_agg(x.texto, E'\n' order by x.texto) as onde_aparece
from alvo
join textos x on private.normalize_search(x.texto) like alvo.nome
left join public.announcements an on an.id::text = x.recado
group by x.recado, an.title, an.body, alvo.nome
order by cita_hoje desc, x.recado;
*/
-- Tirar o nome, um recado por vez: troque TROQUE-PELO-NOME pelo mesmo nome e TROQUE-PELO-ID-DO-RECADO, nos dois
-- lugares, pelo id da lista. O texto de hoje só muda se ainda citar a pessoa: o mesmo recado pode ter voltado ao mural
-- com outro assunto. As cópias do Histórico são limpas sempre. A ordem importa, porque a troca do texto também vai para
-- o Histórico. A resposta é quantas cópias mudaram. O recado que ainda vale continua no portal com "Removido a pedido":
-- peça à academia para tirar. No fim, rode a lista de novo: ela tem de voltar vazia.
/*
update public.announcements set title = 'Removido a pedido', body = 'Removido a pedido', updated_at = now()
where id = 'TROQUE-PELO-ID-DO-RECADO'
  and private.normalize_search(title || ' | ' || body) like '%' || private.normalize_search('TROQUE-PELO-NOME') || '%';
select private.erase_audit_rows(array(
  select l.id from public.audit_logs l
  where l.entity = 'announcements' and l.entity_id = 'TROQUE-PELO-ID-DO-RECADO'));
*/
