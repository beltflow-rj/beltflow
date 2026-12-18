# Arquitetura
Next.js App Router + TypeScript strict + Tailwind + shadcn/ui; Zod, React Hook Form, Recharts. Supabase Auth/PostgreSQL/Storage/RLS. GitHub e Vercel. Hostinger pode fornecer domínio apontado para Vercel; migração de hospedagem só se vantajosa. Futuro: Fabric.js ou Konva.js, React PDF ou pdf-lib, Resend, Sentry, Playwright, Asaas ou Mercado Pago. Web responsiva primeiro, PWA depois.

Fluxo: navegador -> Next.js -> validação/autorização/regra de negócio -> Supabase com identidade do usuário e RLS. Integrações externas server-side. Service role excepcional e isolada. Jobs idempotentes e auditáveis. Webhooks futuros com assinatura, deduplicação e reconciliação. Separar cobrança da plataforma e cobranças da academia. Não armazenar cartão.

## Versões em uso (Sprint 01)
Node 24 LTS · Next.js 16.5.3 (Turbopack) · React 19.3 · TypeScript 5 (ADR-0004) · Tailwind 4.3 · shadcn (radix-nova) · Zod 4.6 · @supabase/supabase-js 2.120 · @supabase/ssr 0.12 · Supabase CLI 3.7 · PostgreSQL 17 · Vitest 5 · Playwright 1.66.

## Estrutura implementada
```
src/
  proxy.ts                     # renova sessão; barra anônimos em /app, /platform, /account, /update-password
  app/
    page.tsx                   # landing pública
    (auth)/login, signup, forgot-password
    auth/confirm/route.ts      # links de e-mail (PKCE ?code= e ?token_hash=)
    update-password/
    app/page.tsx               # minhas academias
    app/[academySlug]/         # área do tenant (layout exige vínculo) — início, team/
    invite/[token]/            # aceite de convite
    platform/                  # Super Admin: criar academia + convite do dono
    account/                   # perfil
  components/ui                # shadcn
  components/{app,brand,forms} # cabeçalho, logo, campos acessíveis
  features/<módulo>/actions.ts # Server Actions por módulo (auth, team, platform, invitations, account)
  lib/
    env.ts                     # variáveis públicas validadas com Zod
    supabase/server.ts, proxy.ts
    auth/session.ts            # DAL: getCurrentUser, requireUser, isPlatformAdmin
    data/academies.ts          # DAL: requireAcademy(slug), getMyAcademies, getTeam, getPendingInvitations
    permissions/roles.ts       # espelho da matriz SQL de papéis
    validations/schemas.ts     # Zod (pt-BR)
    errors.ts, forms.ts
  types/database.ts            # gerado pelo Supabase CLI
supabase/ migrations/, tests/database/, seed.sql, config.jsonc
tests/ unit/ (Vitest), e2e/ (Playwright)
.github/workflows/ci.yml
```
Decisão sobre route groups: a área autenticada usa o segmento explícito `/app` (evita colisão entre grupos). Grupos por papel (`(instructor)`, `(student)`...) serão avaliados quando houver portais distintos.

## Fluxo de uma requisição autenticada
1. `proxy.ts` renova o cookie de sessão (`getClaims`) e redireciona anônimos para `/login?next=`.
2. O layout `app/[academySlug]` chama `requireAcademy(slug)`: valida o slug, lê a membership ativa do usuário via RLS e devolve `{academy, membership, user}`; sem vínculo → 404.
3. Server Actions repetem `requireAcademy` (nunca confiam no layout) e chamam RPCs; o banco revalida papel e escopo.
4. Nenhuma página usa chave secreta; todas as consultas rodam com a identidade do usuário.

## Ambientes e CI
Dev local/sintético, homologação isolada, produção isolada. GitHub Actions (`.github/workflows/ci.yml`): job **app** (npm ci, lint, typecheck, unit, build) e job **database** (Supabase local, migrations + seed, pgTAP, `db lint`). E2E roda localmente (`npm run test:e2e`); entra no CI quando houver ambiente de homologação. Preview não usa dados de produção. Backup e teste de restauração antes de lançamento. Monitoramento de erros sem dados pessoais.

## Integrações
Campeonatos: cadastro manual e links oficiais primeiro; buscar parceria IBJJF, CBJJ, CBJJE, AJP Tour e federações estaduais. Não presumir APIs. Pagamentos: avaliar Asaas/Mercado Pago, modelo de conta por academia e responsabilidades. E-mail e WhatsApp com consentimentos e limites. Certificados: PDF inicial, editor com templates versionados e QR público mínimo posteriormente.
