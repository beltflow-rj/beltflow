# Relógio móvel para ensaios

Faz o app viver vários dias numa tarde, com dados fictícios. Usado em 25/12/2026 (`docs/sprints/PILOT_WEEK_REHEARSAL.md`). **Só no computador, num Supabase à parte. Nunca no banco normal nem na nuvem:** o `clock.sql` troca o `now()` do Postgres.

1. Copie `supabase/config.jsonc` e `templates/` para uma pasta temporária, com outro `project_id`, outras portas (55xxx vira 56xxx), o endereço do app em 3130, `jwt_expiry` de 604800 e sem seed. Pasta `migrations/` vazia.
2. `npx supabase start --workdir <pasta>`. Depois, no banco dele e nesta ordem: `clock.sql` como `supabase_admin`; as migrations; o `seed.sql` com `current_date` trocado por `(now())::date`. O relógio vem antes porque os valores padrão guardam a função que existia na hora.
3. App: build com o `.env.local` apontando para a pilha, e `NODE_OPTIONS="--require <repo>/scripts/rehearsal/server-clock.cjs"` no `next start`.
4. Navegador: `await context.addInitScript(browserClock())`, de `browser-clock.mjs`, refeito a cada dia.
5. Para mudar o dia, grave a mesma diferença, em segundos, em `clock.shift` (como `supabase_admin`) e em `scripts/rehearsal/shift.txt`.

**Limite:** cerca de 6 dias para trás ou para a frente do dia real. Os logins usam o relógio verdadeiro e valem 7 dias.

# Ensaio dos avisos no celular (Sprint 20b)

`notices-e2e.mjs` prova o caminho inteiro sem sair do computador: login de verdade, aparelho registrado pela API, a rota do disparo no app e um serviço de mentira que decifra a mensagem como o celular faria. `notices-fetch.cjs` desvia para ele o que iria para a Apple, o Google ou o Resend, e estoura em qualquer outro endereço de fora. **Só numa pilha à parte, com o seed.** Como rodar está no começo do arquivo. O que ele não prova: o aviso num aparelho de verdade.
