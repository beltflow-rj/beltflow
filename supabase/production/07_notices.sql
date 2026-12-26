-- =============================================================================
-- BeltFlow — produção (Sprint 20b): o agendamento dos avisos no celular.
-- Pelo SQL Editor do painel, como `postgres`, DEPOIS das migrations, do 01_schedules.sql e das variáveis na Vercel
-- (docs/CLOUD_RUNBOOK.md, seção 6b). Pode rodar de novo: troca os agendamentos e os dois valores pelos novos.
--
-- 1. Troque as duas marcas, só na tela do painel, e nunca salve o arquivo com os valores:
--    - TROQUE-PELO-ENDERECO-DO-APP: https://... , sem barra no fim, igual à NEXT_PUBLIC_SITE_URL;
--    - TROQUE-PELO-SEGREDO-DO-DISPARO: o mesmo NOTICE_DISPATCH_SECRET da Vercel.
-- 2. Rode o arquivo inteiro. A última consulta lista os dois agendamentos.
--
-- O segredo fica no Vault do Supabase, cifrado; o agendamento só tem o nome dele. Enquanto espera a vez de sair, o pedido fica
-- alguns instantes numa tabela interna do pg_net, que a API não alcança.
--   - beltflow-send-notices: a cada 5 minutos chama a rota do app. Fora das 9h às 19h30 de cada academia, ela não manda nada.
--   - beltflow-purge-notices: 07:00 UTC, 04:00 em São Paulo. Apaga o registro com mais de 60 dias e os aparelhos sem dono.
--
-- PARAR TUDO na hora (os avisos param de sair; o resto do app continua):
--   select cron.unschedule('beltflow-send-notices');
-- =============================================================================
do $$
begin
  if to_regprocedure('private.purge_notices(timestamptz)') is null then
    raise exception 'Aplique as migrations antes deste arquivo: falta private.purge_notices.';
  end if;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
declare
  v_url constant text := btrim('TROQUE-PELO-ENDERECO-DO-APP');
  v_secret constant text := btrim('TROQUE-PELO-SEGREDO-DO-DISPARO');
  v_row record;
  v_id uuid;
begin
  if v_url !~ '^https://[a-z0-9.-]+$' then raise exception 'Troque o endereço do app: https://..., sem barra no fim.'; end if;
  if v_secret !~ '^\S{32,}$' then raise exception 'Troque o segredo do disparo pelo da Vercel (32 letras ou mais).'; end if;
  for v_row in select * from (values ('beltflow_notices_url', v_url || '/notices/dispatch'), ('beltflow_notices_secret', v_secret)) v (name, value) loop
    select s.id into v_id from vault.secrets s where s.name = v_row.name;
    if found then perform vault.update_secret(v_id, v_row.value);
    else perform vault.create_secret(v_row.value, v_row.name); end if;
  end loop;
end $$;

select cron.unschedule(j.jobid) from cron.job j where j.jobname in ('beltflow-send-notices', 'beltflow-purge-notices');

select cron.schedule('beltflow-send-notices', '*/5 * * * *', $$
  select net.http_post(
    url := (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'beltflow_notices_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization',
      'Bearer ' || (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'beltflow_notices_secret')),
    timeout_milliseconds := 60000)
$$);
select cron.schedule('beltflow-purge-notices', '0 7 * * *', $$select private.purge_notices()$$);

-- Conferência: os dois agendamentos, ativos, do `postgres`.
select jobname, schedule, username, active
from cron.job
where jobname in ('beltflow-send-notices', 'beltflow-purge-notices')
order by jobname;

-- Depois de 5 minutos (entre 9h e 19h30), o que a rota respondeu. 200 é o esperado: `status: ok`, ou `off` se faltam as chaves
-- na Vercel. 401: o segredo daqui não é o de lá. Vazio: o agendamento ainda não rodou.
/*
select r.created, r.status_code, r.content, r.timed_out, r.error_msg
from net._http_response r order by r.created desc limit 5;
*/
