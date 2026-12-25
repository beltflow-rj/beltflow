# BeltFlow
**Menos burocracia. Mais Jiu-Jitsu.**

Plataforma SaaS multi-tenant (posicionamento OaaS) para academias de Jiu-Jitsu.
Status: o que já existe, o que falta e o próximo passo estão em `docs/PROJECT_MEMORY.md`, seção 0.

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
- Logins de teste (senha `BeltFlow2026`, somente local e dados 100% fictícios):
  - `superadmin@beltflow.test`: Super Admin da plataforma;
  - Academia Demo (`/app/academia-demo`): `demo.dono@`, `demo.admin@`, `demo.professor@` e `demo.financeiro@beltflow.test`;
  - os do portal do aluno e do responsável estão em `docs/PROJECT_MEMORY.md`, seção 3.

## Qualidade
```bash
npm run check      # lint, typecheck, testes unitários e build
npm run test:db    # pgTAP: RLS, isolamento entre academias, papéis e as regras de cada módulo
npm run test:e2e   # Playwright: fluxos por papel, inclusive a chamada no celular (desktop + celular)
npm run test:e2e:safari   # os testes de celular no motor do Safari (uma vez por máquina: npx playwright install webkit)
npm run db:api-compat      # o banco novo quebra a versão do app que está no ar?
node scripts/db-mirror-mutations.mjs   # prova que o teste db-mirror pega divergências SQL ↔ TypeScript
node scripts/pgtap-sabotage.mjs        # prova que o pgTAP pega regras do banco quebradas (Supabase local)
```

## Documentação
`CLAUDE.md` (regras e estado) · `docs/ROADMAP.md` · `docs/DECISIONS.md` · `docs/ARCHITECTURE.md` · `docs/DATABASE.md` · `docs/SECURITY.md` · `docs/DEPLOYMENT.md` · `docs/sprints/`

Nome, preços, cronograma e identidade são propostas aprovadas como direção de projeto; a disponibilidade da marca e do domínio não foi verificada. Os preços dos fornecedores e o que falta contratar estão em `docs/FOUNDER_CHECKLIST.md`.
