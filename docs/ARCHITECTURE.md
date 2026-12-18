# Arquitetura
Next.js App Router + TypeScript strict + Tailwind + shadcn/ui; Zod, React Hook Form, Recharts. Supabase Auth/PostgreSQL/Storage/RLS. GitHub e Vercel. Hostinger pode fornecer domínio apontado para Vercel; migração de hospedagem só se vantajosa. Futuro: Fabric.js ou Konva.js, React PDF ou pdf-lib, Resend, Sentry, Playwright, Asaas ou Mercado Pago. Web responsiva primeiro, PWA depois.

Fluxo: navegador -> Next.js -> validação/autorização/regra de negócio -> Supabase com identidade do usuário e RLS. Integrações externas server-side. Service role excepcional e isolada. Jobs idempotentes e auditáveis. Webhooks futuros com assinatura, deduplicação e reconciliação. Separar cobrança da plataforma e cobranças da academia. Não armazenar cartão.

## Estrutura proposta
src/app/(auth), (platform-admin), (academy), (instructor), (student), (guardian), (public), api; rotas com segmentos explícitos para evitar colisão de route groups. src/components/ui, dashboard, students, attendance, graduation, certificates, finance; src/features, hooks, lib/supabase, lib/auth, lib/permissions, lib/validations, services, types, config. supabase/migrations, functions, seed.sql; tests; public; docs; CLAUDE.md; README.md; .env.example.

## Ambientes e CI
Dev local/sintético, homologação isolada, produção isolada. GitHub Actions ou equivalente: install lockfile, lint, typecheck, testes, build; migrations revisadas e aplicadas explicitamente. Preview não usa dados de produção. Backup e teste de restauração antes de lançamento. Monitoramento de erros sem dados pessoais.

## Integrações
Campeonatos: cadastro manual e links oficiais primeiro; buscar parceria IBJJF, CBJJ, CBJJE, AJP Tour e federações estaduais. Não presumir APIs. Pagamentos: avaliar Asaas/Mercado Pago, modelo de conta por academia e responsabilidades. E-mail e WhatsApp com consentimentos e limites. Certificados: PDF inicial, editor com templates versionados e QR público mínimo posteriormente.
