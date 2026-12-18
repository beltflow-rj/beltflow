# BeltFlow
**Menos burocracia. Mais Jiu-Jitsu.**

Plataforma SaaS multi-tenant (posicionamento OaaS) para academias de Jiu-Jitsu.
Status: **Sprint 01 (Fundação) concluída** — autenticação, academias, convites, papéis e isolamento entre academias com RLS testado. Ainda não há módulos de alunos, turmas, graduação ou financeiro.

## Requisitos
- Node.js 24 LTS (ver `.nvmrc`) e npm
- Docker Desktop em execução (Supabase local)
- Git

## Primeiros passos (desenvolvimento local)
```bash
npm install
npm run db:start          # sobe Supabase local (portas 55321–55329)
cp .env.example .env.local # preencha NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY com o valor exibido
npm run db:reset          # migrations + seed sintético
npm run dev               # http://localhost:3000
```
- Studio do banco: http://127.0.0.1:55323 · E-mails de teste (Mailpit): http://127.0.0.1:55324
- Login de teste: `superadmin@beltflow.test` / `BeltFlow2026` (somente local)

## Qualidade
```bash
npm run check      # lint, typecheck, testes unitários e build
npm run test:db    # pgTAP: RLS, isolamento entre academias, papéis, convites
npm run test:e2e   # Playwright: fluxo completo do piloto (desktop + celular)
```

## Documentação
`CLAUDE.md` (regras e estado) · `docs/ROADMAP.md` · `docs/DECISIONS.md` · `docs/ARCHITECTURE.md` · `docs/DATABASE.md` · `docs/SECURITY.md` · `docs/DEPLOYMENT.md` · `docs/sprints/`

Nome, preços, cronograma e identidade são propostas aprovadas como direção de projeto; disponibilidade de marca/domínio e preços de fornecedores não foram verificados. Nenhuma integração foi contratada.
