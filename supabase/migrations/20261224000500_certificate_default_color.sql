-- =============================================================================
-- BeltFlow — Sprint 06a — Cor padrão do certificado das academias novas (19/12/2026)
-- Não destrutiva: troca só o padrão da coluna accent_color de certificate_settings, de #1D4ED8
-- (azul genérico, fora da paleta da marca) para #1B3A6B (azul tatame da identidade BeltFlow),
-- a primeira cor da paleta do editor (revisão de UX B8/M4). Vale para a versão 1 das academias
-- criadas daqui em diante; as versões salvas e os certificados emitidos não mudam.
-- =============================================================================

alter table public.certificate_settings alter column accent_color set default '#1B3A6B';
