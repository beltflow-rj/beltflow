# Changelog

## 0.2.0 — 2026-12-18 — Identidade visual v3
### Adicionado
- Identidade v3 do zero: brief, filosofia visual, lettering próprio "beltflow", símbolo "fl", ícones de app, favicon, patches, grafismo "linha de fluxo", templates e tokens.
- Manual de marca v3 (PDF, 12 páginas).
- Exportações pelo Adobe Illustrator: 21 arquivos `.ai` e 21 PDFs vetoriais. PNGs de 16 a 2400 px.
- Prancha de conceitos (3 rotas, 4 temas) como registro da decisão.
- Skill do projeto `beltflow-brand` (logo, cores, tipografia, voz, imagem e movimento).
- App:
  - tema "Tatame azul" claro e escuro;
  - fonte Manrope;
  - logotipo oficial;
  - `favicon.ico`, `icon.svg`, `apple-icon.png` e `manifest`;
  - landing nova;
  - tokens de faixa e de estado;
  - `prefers-reduced-motion` global.

## 0.1.0 — 2026-12-18 — Sprint 01: Fundação
### Adicionado
- Aplicação Next.js 16 (App Router, TypeScript strict, Tailwind 4, shadcn/ui) com identidade BeltFlow (claro/escuro, Space Grotesk + Inter, contraste AA).
- Autenticação por e-mail e senha: cadastro com confirmação, login, logout, recuperação e troca de senha.
- Modelo multi-tenant: `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`, com RLS em todas as tabelas e escrita sensível só por funções SQL.
- Área do Super Admin para criar academia e gerar convite do dono (piloto sem autocadastro).
- Convites por link de uso único (hash SHA-256, 7 dias, preso ao e-mail confirmado); aceite, revogação.
- Gestão de equipe: listar membros, alterar papel, remover membro, convites pendentes.
- Auditoria automática de academias, vínculos, convites e Super Admins.
- Testes: 56 asserções pgTAP (RLS, isolamento, papéis, convites), 44 testes unitários (Vitest), 6 testes E2E (Playwright, desktop e celular).
- CI no GitHub Actions (lint, typecheck, unit, build, pgTAP, db lint).
- Documentação: DECISIONS (D1–D11, ADR-0001 a 0007), DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, relatório da sprint.

### Segurança
- Cabeçalhos HTTP de segurança; proteção contra open redirect; mensagens sem enumeração de contas; privilégios padrão revogados para tabelas futuras.

## 0.0.1 — 2026-12-17
- Kit de planejamento inicial BeltFlow.
- PRD, negócio, outcomes, arquitetura, banco, segurança, design, roadmap, piloto e instruções Claude.
- Nenhum código de aplicação implementado ou testado.
