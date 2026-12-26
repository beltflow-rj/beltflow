-- =============================================================================
-- BeltFlow — produção (revisão antes do piloto, 22/12/2026): pedido de exclusão de dados (LGPD).
-- Pelo SQL Editor do painel, um passo por vez, depois do pedido por escrito da academia
-- (docs/OPERATIONS.md, seção 8). O arquivo como está só mostra a prévia: quem apaga é o passo 2.
--
-- Antes de começar:
--   - O id do aluno é o fim do endereço da ficha dele no app. Troque TROQUE-PELO-ID-DO-ALUNO por ele.
--   - Em Interessados, procure a pessoa pelo telefone e pelo e-mail, e use "Excluir dados deste
--     interessado". A função só alcança o interessado que virou este aluno.
--   - Tire a lista de quem pede para ver os dados (06_subject_access.sql) e leia a parte 17: ela diz se vai ser preciso o
--     passo 7 ou o 8. Depois do passo 2, essa lista já não acha o nome.
-- O que a função não procura, porque o banco não sabe de quem é: o nome digitado num recado do Mural (passo 7) ou em
-- outro texto da academia, como o motivo de uma aula cancelada, um plano, o site e a ficha de outro aluno (passo 8).
-- As cópias de segurança guardam os dados até vencerem. Se uma for restaurada, apague de novo.
-- =============================================================================

-- Passo 1. A prévia. Não grava nada. Confira na primeira linha o nome, a matrícula e a academia. Anote à parte o nome e o
-- e-mail do aluno e do responsável: o passo 2 tira os dois da ficha, e os passos 7 e 8 precisam deles. No fim, jogue a
-- anotação fora.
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

-- Passo 8. Só se a parte 17 da lista de ver os dados (06) mostrou alguma linha que não é do Mural, ou se a academia
-- lembrar do nome na ficha de outro aluno, que aquela lista não olha. É o nome escrito em outro texto: aula cancelada,
-- dias sem aula, campeonato, plano, turma, site, ficha de outro aluno, Interessados, Fale com a BeltFlow ou convite para a equipe.
--   1. Troque as duas marcas, como no passo 7, e rode a lista: com o nome e, depois, com o sobrenome, o apelido, o e-mail
--      e o nome do responsável que também saiu. Leia cada linha: quem tem o mesmo nome também aparece, e a linha dele
--      fica como está. Na dúvida, pergunte ao dono da academia pela matrícula ou pelo dia da aula, que estão em lugar.
--      A lista tem dado real: não mostre a nenhuma IA. Veio vazia? Confira o endereço e o nome.
--   2. Se onde_corrigir traz um endereço do app, o texto de hoje se corrige nessa tela, e antes de limpar as cópias,
--      porque a correção também vai para o Histórico. O site é com você; o resto, com o dono (em Interessados, é "Excluir
--      dados deste interessado"; plano ou turma arquivados, ele desarquiva antes).
--   3. Rode a lista de novo. Para cada linha da pessoa, uma por vez, copie colar_no_bloco para o bloco do fim e rode.
--   4. Rode a lista mais uma vez: só pode sobrar a linha de outra pessoa e a que diz "peça ajuda".
/*
with target as (
  -- A regra da lista de ver: o nome sem acento nem pontuação, entre espaços, inteiro ou só o primeiro e o último.
  select a.id, a.slug, n.name, regexp_replace(n.name, '^ (\S+) (.* )?(\S+) $', ' \1 ((d[aeo]?s?|e) )?\3 ') as short
  from public.academies a cross join lateral (select ' ' || btrim(regexp_replace(
    private.normalize_search('TROQUE-PELO-NOME'), '[^a-z0-9]+', ' ', 'g')) || ' ') n (name)
  where a.slug = 'TROQUE-PELO-ENDERECO' and n.name <> '  '
), field as (
  -- Todo texto que o Histórico copia, com o nome que a tela dele usa, e os quatro que ele não copia. Ficam de fora a
  -- ficha da pessoa e a da equipe, o Mural, o nome da academia (também o do aplicativo) e o contrato dela com a BeltFlow.
  select m.entity as tbl, m.column_name as col, e.label || ': ' || m.label as place
  from private.audit_field_map m
  join private.audit_entities e on e.entity = m.entity
  join information_schema.columns c
    on c.table_schema = 'public' and c.table_name = m.entity and c.column_name = m.column_name
  where m.format = 'text' and c.data_type in ('text', 'jsonb') and m.entity not like 'platform%'
    and m.entity <> all ('{students,guardians,profiles,portal_invitations,instructors,announcements,academies,academy_settings,academy_app_looks}')
    and m.column_name <> all ('{approver_name,voider_name,snapshot,criteria_snapshot}')
  union all
  values ('student_notes', 'body', 'Observação de aluno'), ('alert_events', 'note', 'Nota de um aviso'),
    ('support_messages', 'body', 'Fale com a BeltFlow'),
    ('student_status_events', 'reason', 'Motivo de mudança de situação')
), record as (
  -- Cada registro de hoje, sem número de cópia, e cada cópia do Histórico, antes e depois da mudança.
  select f.tbl, coalesce(x.data ->> 'id', x.data ->> 'academy_id') as id, null::bigint as copy, x.data
  from target t cross join (select distinct tbl from field) f
  cross join lateral xmltable('/table/row' passing query_to_xml(format(
    'select to_jsonb(r) as data from public.%I r where r.academy_id = %L', f.tbl, t.id), false, false, '')
    columns data jsonb path 'data') x
  union all
  select l.entity, coalesce(l.entity_id, l.academy_id::text), l.id, v.data
  from target t join public.audit_logs l on l.academy_id = t.id
  cross join lateral (values (l.old_data), (l.new_data)) v (data)
), hit as (
  -- De quem é o registro: a matrícula ou o dia da aula. E onde o texto de hoje se corrige: uma tela, ninguém ou, se
  -- vazio, o bloco do fim.
  select r.tbl, r.id, r.copy, f.place, r.data ->> f.col as body, coalesce(', matrícula ' || (
      select s.registration_number from public.students s where s.id::text = coalesce(r.data ->> 'student_id',
        (select i.student_id::text from public.invoices i where i.id::text = r.data ->> 'invoice_id'),
        (select e.student_id::text from public.competition_entries e where e.id::text = r.data ->> 'entry_id'),
        (select g.student_id::text from public.graduations g where g.id::text = r.data ->> 'graduation_id'),
        (select a.student_id::text from public.alerts a where a.id::text = r.data ->> 'alert_id'))),
      to_char((r.data ->> 'session_date')::date, ', DD/MM/YYYY'), '') as whose,
    case when r.copy is null then case
      when r.tbl = 'academy_sites' then '/platform/academies/' || t.slug || '/site'
      when r.tbl = 'membership_plans' then '/app/' || t.slug || '/finance/plans/' || r.id
      when r.tbl = 'classes' then '/app/' || t.slug || '/classes/' || r.id || '/edit'
      when r.tbl = 'message_templates' then '/app/' || t.slug || '/settings/actions'
      when r.tbl = 'reported_baselines' then '/app/' || t.slug || '/results/before'
      when r.tbl = 'leads' and f.col <> 'message' then '/app/' || t.slug || '/leads/' || r.id
      when r.tbl = 'championships' and r.data ->> 'archived_at' is null
        then '/app/' || t.slug || '/championships/' || r.id || '/edit'
      when r.tbl in ('certificates', 'certificate_settings') or (r.tbl = 'championships' and f.col <> 'notes')
        then 'Nem a tela nem o bloco trocam: peça ajuda' end end as fix
  from target t cross join record r join field f on f.tbl = r.tbl
  cross join lateral (
    select ' ' || regexp_replace(private.normalize_search(r.data ->> f.col), '[^a-z0-9]+', ' ', 'g') || ' ') n (body)
  where strpos(n.body, t.name) > 0 or n.body ~ t.short
)
select string_agg(distinct h.place, ' | ') || max(h.whose) as lugar, bool_or(h.copy is null) as cita_hoje,
  case when bool_or(h.copy is null) then coalesce(max(h.fix), 'No bloco do fim')
       else 'Já corrigido: falta limpar as cópias' end as onde_corrigir,
  string_agg(distinct h.body, E'\n') as texto, h.id as registro,
  concat_ws(' ', h.tbl, case when bool_or(h.copy is null) and max(h.fix) is null then h.id else '-' end,
            array_remove(array_agg(distinct h.copy), null)) as colar_no_bloco
from hit h
group by h.tbl, h.id
order by cita_hoje desc, lugar, registro;
*/
-- O bloco, um registro por vez: troque TROQUE-PELO-CODIGO pelo que copiou. O texto de hoje que nenhuma tela corrige sai
-- inteiro, com os outros textos do mesmo registro: se ele diz algo que a academia precisa guardar, ela anota de novo
-- antes, sem o nome. As cópias do Histórico ficam sem os textos, e continuam dizendo quem mexeu e quando. O painel pode
-- pedir uma confirmação, por causa da linha que apaga o convite para a equipe.
/*
do $$
declare
  v_code constant text[] := string_to_array('TROQUE-PELO-CODIGO', ' ');  -- a tabela, o registro e as cópias
  v_id constant text := v_code[2];  -- um traço quando o texto de hoje não é com o bloco: aí ele não muda
  v_gone constant text := 'Removido a pedido';
  v_texts constant text[] := array(
    select m.column_name from private.audit_field_map m where m.entity = v_code[1] and m.format = 'text');
  v_copies bigint[];
begin
  perform set_config('beltflow.privacy_erasure', 'on', true);
  update public.class_sessions set cancel_reason = v_gone where id::text = v_id;
  update public.championships set notes = null where id::text = v_id;
  update public.student_notes set body = v_gone where id::text = v_id;
  update public.student_messages set body = v_gone where id::text = v_id;
  update public.student_status_events set reason = null where id::text = v_id;
  update public.alert_events set note = v_gone where id::text = v_id;
  update public.competition_entries set weight_division = v_gone where id::text = v_id;
  update public.competition_results set notes = null where id::text = v_id;
  update public.invoices set cancel_reason = v_gone where id::text = v_id;
  update public.payments set reference = null, reversal_reason = case when reversed_at is not null then v_gone end
    where id::text = v_id;
  update public.student_subscriptions set notes = null, void_reason = case when voided_at is not null then v_gone end
    where id::text = v_id;
  update public.graduations set notes = null, justification = case when justification is not null then v_gone end,
    void_reason = case when voided_at is not null then v_gone end where id::text = v_id;
  update public.leads set message = null where id::text = v_id;
  update public.lead_events set note = null, outcome = null where id::text = v_id;
  update public.support_messages set body = v_gone where id::text = v_id;
  update public.no_class_periods set reason = null where id::text = v_id;
  delete from public.academy_invitations where id::text = v_id;

  -- As cópias da lista e a que a troca de cima acabou de fazer. erase_audit_rows deixa os textos que o dono lê no
  -- Histórico, como o do site e o nome do plano: por isso eles saem antes.
  v_copies := v_code[3]::bigint[] || array(
    select l.id from public.audit_logs l where l.entity_id = v_id and l.created_at = now());
  update public.audit_logs set old_data = old_data - v_texts, new_data = new_data - v_texts where id = any (v_copies);
  perform private.erase_audit_rows(v_copies);
end $$;
*/
