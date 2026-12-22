-- =============================================================================
-- BeltFlow — produção (Sprint 10b, P2): agendamentos do pg_cron.
-- Roda UMA vez no projeto de produção, pelo SQL Editor do painel, como `postgres`, DEPOIS de
-- aplicar as migrations (docs/CLOUD_RUNBOOK.md). Pode rodar de novo: troca os agendamentos pelos
-- mesmos. Conferido no banco local por scripts/verify-production-sql.mjs (numa transação desfeita).
--
-- Horários em UTC (o pg_cron usa UTC): 05:00, 06:00 e 06:30 UTC = 02:00, 03:00 e 03:30 em São Paulo.
--   - beltflow-anonymize-leads: public.anonymize_stale_leads() — prazo de guarda dos interessados
--     (180 dias, D-S7-10) e limpeza da quarentena (spam com mais de 7 dias). O aviso de privacidade
--     do site promete isso: precisa estar agendado ANTES de qualquer site real ser publicado.
--   - beltflow-refresh-alerts: public.refresh_alerts_nightly() — a rodada das Ações de madrugada, com
--     "pronto para avaliação" (D-S8-1).
--   - beltflow-purge-alerts: public.purge_old_alerts() — avisos fechados há mais de 13 meses (D-S8-13).
-- =============================================================================

-- Antes de tudo: as funções agendadas existem? Rodar antes das migrations criaria agendamentos que
-- falhariam toda noite sem aviso; aqui o arquivo para com erro (revisão de segurança da 10b, B3).
do $$
begin
  if to_regprocedure('public.anonymize_stale_leads(timestamptz)') is null
     or to_regprocedure('public.refresh_alerts_nightly()') is null
     or to_regprocedure('public.purge_old_alerts()') is null then
    raise exception 'Aplique as migrations antes deste arquivo: falta uma das funções agendadas.';
  end if;
end $$;

create extension if not exists pg_cron;

select cron.unschedule(j.jobid)
from cron.job j
where j.jobname in ('beltflow-anonymize-leads', 'beltflow-refresh-alerts', 'beltflow-purge-alerts');

select cron.schedule('beltflow-anonymize-leads', '0 5 * * *', $$select public.anonymize_stale_leads()$$);
select cron.schedule('beltflow-refresh-alerts', '0 6 * * *', $$select public.refresh_alerts_nightly()$$);
select cron.schedule('beltflow-purge-alerts', '30 6 * * *', $$select public.purge_old_alerts()$$);

-- Conferência: os três agendamentos, ativos, do `postgres`.
select jobname, schedule, username, active
from cron.job
where jobname like 'beltflow-%'
order by jobname;
