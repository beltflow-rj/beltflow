-- =============================================================================
-- BeltFlow — produção: fotos de aluno sem dono no Storage. Só leitura: este arquivo não apaga nada.
-- Pelo SQL Editor do painel, uma vez por mês (docs/OPERATIONS.md, seção 11).
--
-- Uma foto fica sem dono quando o servidor cai entre receber o arquivo e gravar na ficha, ou quando o Storage não
-- responde na hora de apagar a antiga. Ninguém a vê no app, mas ela continua guardada.
-- Só entram arquivos com mais de um dia: um envio em andamento nunca aparece.
-- Para apagar: painel, Storage, student-photos, pelo caminho (pasta da academia, pasta do aluno, arquivo).
-- Nunca apague por SQL: a linha some e o arquivo fica.
-- =============================================================================
select o.name as caminho, o.created_at as enviado_em,
  case when a.id is null then 'academia apagada' when s.id is null then 'aluno apagado'
       when s.photo_path is null then 'aluno sem foto na ficha' else 'a ficha usa outra foto' end as motivo
from storage.objects o
left join public.academies a on a.id::text = split_part(o.name, '/', 1)
left join public.students s on s.academy_id = a.id and s.id::text = split_part(o.name, '/', 2)
where o.bucket_id = 'student-photos'
  and o.created_at < now() - interval '1 day'
  and not exists (select 1 from public.students p where p.photo_path = o.name)
order by o.created_at, o.name;
