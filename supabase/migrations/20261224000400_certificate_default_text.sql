-- =============================================================================
-- BeltFlow — Sprint 06a — Texto padrão do certificado das academias novas (19/12/2026)
-- Não destrutiva: recria só a função do trigger de academia nova
-- (private.init_certificate_settings, definição em vigor de 20261224000100), mudando só o texto
-- da versão 1: "Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}." (revisão de
-- UX M7: "foi graduado(a)" soava como formulário e o "(a)" ficava no papel).
--
-- O resto da versão 1 continua vindo dos padrões das colunas (modelo, cor e título). O padrão da
-- coluna body não muda (não é usado por nenhum outro caminho: save_certificate_settings grava o
-- texto recebido), e as academias que já existem continuam com o texto delas: nada muda nos
-- modelos salvos nem nos certificados emitidos (snapshot imutável).
-- =============================================================================

create or replace function private.init_certificate_settings()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.certificate_settings (academy_id, body)
  values (new.id, 'Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}.')
  on conflict do nothing;
  return new;
end;
$$;
