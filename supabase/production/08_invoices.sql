-- =============================================================================
-- BeltFlow — produção (Sprint 21c): as faturas do mês saem sozinhas.
-- Pelo SQL Editor do painel, como `postgres`, DEPOIS das migrations e só com o "pode" do fundador (docs/CLOUD_RUNBOOK.md, seção
-- 6e). Pode rodar de novo: troca o agendamento pelo mesmo. Conferido no banco local por scripts/verify-production-sql.mjs.
--
--   - beltflow-generate-invoices: 08:00 UTC, 05:00 em São Paulo, todo dia. Gera a fatura de quem vence nos próximos 7 dias.
--     Piloto, suspensa e encerrada não recebem. Rodar duas vezes não duplica.
--
-- Depois de ligar, Plataforma, Assinaturas mostra a última rodada. Antes de ligar, confira em "Gerar faturas do mês" a lista de
-- quem seria cobrado: ligar é começar a cobrar.
-- PARAR (as faturas voltam a sair só pelo botão):
--   select cron.unschedule('beltflow-generate-invoices');
-- =============================================================================
do $$
begin
  if to_regprocedure('private.run_platform_invoices(timestamptz)') is null then
    raise exception 'Aplique as migrations antes deste arquivo: falta private.run_platform_invoices.';
  end if;
end $$;

create extension if not exists pg_cron;

select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'beltflow-generate-invoices';
select cron.schedule('beltflow-generate-invoices', '0 8 * * *', $$select private.run_platform_invoices()$$);

-- Conferência: o agendamento, ativo, do `postgres`.
select jobname, schedule, username, active from cron.job where jobname = 'beltflow-generate-invoices';
