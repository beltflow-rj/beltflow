# Registro de decisões
Formato: data, contexto, alternativas, escolha, motivo, consequências e aprovação.

## Decisões do planejamento original (kit 0.0.1)
- Nome aprovado pelo fundador: BeltFlow (substitui o nome anterior).
- Stack: Claude, GitHub, Vercel, Supabase; Hostinger futuramente conforme necessidade.
- Arquitetura SaaS multi-tenant; posicionamento OaaS; academia do mestre como piloto.
- Propostas mantidas: identidade preto/laranja, planos e metas do planejamento, MVP modular, graduação humana, pagamentos manuais primeiro.

## Decisões aprovadas em 2026-12-18 (auditoria inicial — "aprovo como proposto")
| ID | Decisão | Alternativas | Motivo | Consequência |
|---|---|---|---|---|
| D1 | Repositório mantém o nome `beltflow` (não `beltflow-platform`) | Renomear | Já criado; nome curto | Docs atualizados |
| D2 | Conta de escrita no GitHub | — | **Pendente**: a conta `telesouttax` tem só leitura em `vertionstack-art/beltflow` | Sem push até resolver |
| D3 | npm como gerenciador de pacotes | pnpm | Já instalado; sem dependência extra | `package-lock.json` versionado |
| D4 | Login somente e-mail + senha no MVP | Magic link, Google | Menor superfície; uso simples | Senha ≥ 10 com letras e números; confirmação de e-mail obrigatória |
| D5 | Piloto sem autocadastro de academia: Super Admin cria academia + convite do dono | Autosserviço | Controle no piloto; sem cobrança ainda | `create_academy` exige `platform_admins` |
| D6 | Uma membership por (academia, usuário), papel principal + permissões extras explícitas | Múltiplos papéis por usuário | Simples, auditável; cobre "professor autorizado a graduar" | Coluna `permissions text[]` com lista fechada |
| D7 | Banco local com Docker é o padrão de desenvolvimento e testes | Projeto remoto de dev | Testes de RLS rápidos e sem dados reais | Supabase CLI em `devDependencies` |
| D8 | Planos pagos (GitHub Pro, Vercel Pro, Supabase Pro) antes do piloto com dados reais | Free | Uso comercial, backups, proteção de branch | Custo ≈ US$ 50/mês a aprovar na contratação |
| D9 | Convites dentro da Sprint 01 | Sprint 02 | Fluxo "dono convida professor" é fundação | Implementado |
| D10 | Entrevista com o mestre | — | **Pendente** (data a definir) | Bloqueia regras de graduação (Sprint 04) e baseline OaaS |
| D11 | Repositório **público** temporariamente | Privado | Decisão do fundador para agilizar | Nunca commitar segredos/dados reais; tornar privado antes de dados reais ou do piloto |

Resolução das inconsistências da auditoria (A1–A10): ver `docs/DATABASE.md` → "Decisões de modelagem".

## Decisões técnicas (ADRs)
### ADR-0001 — Tenant explícito na URL (2026-12-18)
- **Contexto:** usuário pode pertencer a várias academias. **Alternativas:** cookie de "academia ativa"; subdomínio.
- **Escolha:** `/app/[academySlug]/...`; o servidor resolve slug → academia via `requireAcademy`, exigindo membership ativa (RLS). Sem vínculo → 404.
- **Consequências:** links compartilháveis, sem estado oculto; o `academy_id` nunca vem do cliente. Aprovado no plano da Sprint 01.

### ADR-0002 — Escrita sensível somente por funções SQL (2026-12-18)
- **Contexto:** regras como "admin não promove a admin" e "ninguém altera o dono" são difíceis de expressar com policies de UPDATE.
- **Escolha:** `authenticated` não tem INSERT/DELETE em nenhuma tabela; memberships e convites mudam só via RPC `SECURITY DEFINER` com `search_path = ''`, verificação de `auth.uid()` e papel. Leituras continuam com RLS.
- **Consequências:** regra centralizada e testável (pgTAP); RLS segue como defesa em profundidade.

### ADR-0003 — `cacheComponents` desativado (2026-12-18)
- **Contexto:** o Next.js 16 gerou o projeto com Cache Components ligado. **Alternativa:** adotar `use cache: private` e Suspense por rota.
- **Escolha:** desativado; todas as páginas autenticadas são dinâmicas.
- **Motivo:** dados são por tenant/usuário; elimina risco de cache compartilhado entre academias e simplifica a fundação. Reavaliar quando houver gargalo de performance medido.

### ADR-0004 — TypeScript 5.x (2026-12-18)
- **Contexto:** TypeScript 7.1 (nativo) é o mais recente no npm, mas o `create-next-app` 16.5.3 fixa `^5`.
- **Escolha:** seguir a versão suportada pelo Next. Reavaliar quando o Next declarar suporte.

### ADR-0005 — Convite por link copiável, sem envio de e-mail próprio (2026-12-18)
- **Contexto:** não há provedor de e-mail contratado (Resend previsto).
- **Escolha:** o convite gera um link de uso único (token de 256 bits, armazenado só como SHA-256, validade 7 dias, vinculado ao e-mail). O dono envia o link pelo canal que preferir (ex.: WhatsApp).
- **Consequências:** funcionalidade real, sem simular integração. Envio automático por e-mail entra quando houver SMTP (antes do piloto).

### ADR-0006 — Contraste acessível da marca (2026-12-18)
- Energia `#E45735` sobre branco = 3,68:1 (reprovado AA). No modo claro o primário é `#B93E22` (5,56:1); no escuro, `#E45735` com texto Tatame (5,18:1). Neutro `#858585` reprovado sobre Kimono → texto secundário claro `#5F5F5F`. Detalhes em `DESIGN_SYSTEM.md`.

### ADR-0007 — Portas próprias do Supabase local (2026-12-18)
- Já havia outro stack Supabase usando 54321/54322 na máquina do fundador. O BeltFlow usa a faixa 55320–55329 para não interferir.

## Pendências
Marca/domínio (INPI), entrevista com o mestre (D10), regras de graduação, validação de preços, orçamento real (D8), revisão jurídica (LGPD/termos), integrações, acesso de escrita ao GitHub (D2), tornar o repositório privado antes de dados reais (D11).

### ADR-0008 — Identidade visual v3: rota "Fluxo", tema "Tatame azul" (2026-12-18)
- **Contexto:** o pacote recebido tinha problemas de leitura e construção. Uma v2 ("f" com nó de faixa) foi descartada pelo fundador, que pediu refazer do zero com as 21 referências enviadas e os 6 repositórios de skills (brand-identity, canvas-design, theme-factory, frontend-design, brand-guidelines, tillwell-brand).
- **Processo:** brief estratégico e filosofia visual ("Rigor em Movimento"); lettering próprio, sem fonte; três rotas (Graus no b, Lapela, Fluxo) testadas em 16 px, em uma cor, no teste de apertar os olhos, em ícone de app e em patch; quatro temas de cor com contraste medido.
- **Escolha (fundador):** **Fluxo + Tatame azul**. O "fl" num traço contínuo é o símbolo, e o azul de tatame de competição é a cor da marca.
- **Motivo:** o nome vira desenho (inspirado na referência favorita, a Azara); a marca é única, funciona em uma cor e evita o clichê digital de fundo preto com laranja. As cores das faixas viram o sistema funcional de graduação.
- **Consequências:**
  - Interface em Manrope, família única (Inter e Space Grotesk saem).
  - Tokens claro e escuro em `src/app/globals.css`.
  - Componente `Logo` com os SVGs oficiais; favicon, apple-icon e manifest novos; landing refeita sem os sinais de design genérico.
  - Skill `.claude/skills/beltflow-brand` para manter a marca nas próximas sessões.
  - Exportações `.ai` e PDF pelo Illustrator 2027.
