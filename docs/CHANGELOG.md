# Changelog

## 0.3.0 — 2026-12-18 — Sprint 02: alunos, responsáveis, professores e configurações
### Adicionado
- **Alunos:**
  - lista com busca sem acento (também por matrícula), filtros de status, paginação e arquivados;
  - cadastro e edição com React Hook Form, aviso de menor, faixa e grau declarados e registro de ciência de uso dos dados;
  - ficha completa: foto, dados, status com motivo, arquivar, responsáveis, observações privadas, histórico e ciência.
- **Responsáveis:** vincular existente, cadastrar e vincular numa transação só, editar com retorno à ficha e desvincular (o único responsável legal de um menor ativo fica travado, com explicação).
- **Professores:** lista, cadastro, edição, ativo ou inativo, e ligação ao acesso de um membro da equipe.
- **Configurações da academia:** nome, fuso horário (16 fusos do Brasil), telefone, cidade e UF.
- **Início:** card "Alunos ativos", com os experimentais, e o atalho "Cadastrar aluno".
- **Banco:**
  - 8 tabelas novas com RLS, enums de status, parentesco e faixas, busca com `unaccent` e `pg_trgm`;
  - 14 RPCs, matrícula sequencial e histórico de status imutável;
  - bucket privado de fotos com policies por papel;
  - migrations `20261219000100`, `20261219000200` e `20261219000300`.
- **Componentes:** `PhoneField` (máscara BR), `TextareaField`, `Textarea`; menu da academia com a seção atual marcada e, no celular, numa linha com rolagem lateral.
- **Testes:** 451 unitários (407 novos), 190 asserções pgTAP (134 novas) e 18 E2E (12 novos), com sabotagens comprovadas.
- **Documentação:** relatório `docs/sprints/SPRINT_02.md` com capturas, decisões D-S2-1 a D-S2-9, ADR-0009, decisões de implementação e da revisão de segurança, DATABASE e SECURITY atualizados.

### Segurança
- Revisão em 4 lentes com verificação adversarial. Corrigidos:
  - open redirect no `next` do login (Sprint 01);
  - motivo do status só para a equipe;
  - foto com caminho estrito, sem sobrescrita, regravada no servidor (sem EXIF/GPS) e só com responsável legal para menores;
  - injeção em `mailto:`;
  - CHECKs mais estritos;
  - professor só ligado a acessos de equipe.
- O arquivo de foto é conferido pela assinatura dos bytes, não pelo tipo informado.

### Alterado
- `<select>` nativo com o visual dos campos de texto; caixa de marcação com área de toque de 44 px; página de Equipe no mesmo padrão de cabeçalho.
- `sharp` vira dependência explícita (já vinha com o Next).
- Telefones fictícios do seed passam para o DDD 20, não atribuído no Brasil.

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
