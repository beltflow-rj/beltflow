# Configuração de GitHub, Supabase e Vercel

> **Sprint 10b (21/12/2026):** o roteiro completo do dia da subida, na ordem e com quem faz cada passo, está em `docs/CLOUD_RUNBOOK.md`. Este arquivo continua como a referência dos itens soltos; quando os dois divergirem, vale o roteiro.
Situação em 24/12/2026: **há um ambiente de teste na nuvem, só com dados fictícios e a conta do fundador:** o projeto `beltflow-dev` no Supabase (gratuito, São Paulo, organização BeltFlow Teste) e a prévia do `develop` na Vercel (gratuita, fechada pelo login dela). Como foi montado: `docs/TEST_ENVIRONMENT.md`. **Não há produção:** o `beltflow-prod` nasce na semana da subida (05/02/2027), com os planos Pro, para testar e-mails, links de login, desempenho no celular e backup no ambiente real antes do piloto. Até lá, https://beltflow-wheat.vercel.app/ publica o `main`, que só tem o kit de planejamento. **Regra:** a BeltFlow usa só contas e projetos próprios; nunca recursos de outras empresas do fundador (projetos, times, contas, chaves ou conectores). Os passos da produção não foram executados; cada um exige ação/aprovação do fundador. **Nunca cole chaves no chat.** As do banco local vão no `.env.local`; as de produção, só no arquivo da seção 1 do roteiro, fora da pasta do projeto, e nas variáveis de ambiente da Vercel.

## GitHub (`beltflow-rj/beltflow`)
1. Usar só a conta `beltflow-rj` (dona do repositório desde 23/12/2026, `docs/GITHUB_TRANSFER.md`) nesta máquina. As outras contas logadas no GitHub CLI são de outras empresas: não usá-las na BeltFlow.
2. Publicar as branches (após aprovação): `main` (produção), `develop` (integração), `feature/*`.
3. Tornar o repositório **privado** antes de dados reais/piloto (D11).
4. Proteção de `main` e `develop`: exigir PR, CI verde (`App` e `Database`), sem force-push. **Ligada em 23/12/2026.** Em repositório privado de conta pessoal isso exige GitHub Pro.
5. Ativar Dependabot alerts. O Secret scanning do GitHub só existe em repositório público (ou no plano Enterprise): no privado, quem procura chave é o CI.

## Supabase (projeto remoto)
1. As **duas organizações próprias da BeltFlow** já existem (o plano do Supabase é da organização, e não dá para misturar pago e gratuito na mesma): a BeltFlow Teste, gratuita, com o projeto **`beltflow-dev`**, e a beltflow, ainda vazia. Falta passar a beltflow para o Pro e criar nela o **`beltflow-prod`**, também na região **South America (São Paulo)**, na semana da subida.
2. Authentication → URL Configuration: Site URL = URL da Vercel; Redirect URLs = `https://<dominio>/auth/confirm**` (e a URL de preview, se usada).
3. Authentication → Providers → Email: confirmação obrigatória; senha mínima 10 com letras e dígitos; "secure password change" ligado; **"secure email change" (confirmar o e-mail novo) ligado** — o portal (07a) confia no e-mail confirmado da conta.
4. Data API: deixe a opção **"Automatically expose new tables" desligada** (o padrão dos projetos novos). As migrations já revogam os privilégios padrão para `anon`, `authenticated` e `service_role`, então o banco fica fechado mesmo que ela esteja ligada (`20270101000100`, pgTAP 48); desligada é a segunda trava.
5. Aplicar migrations **somente com aprovação**: `npx supabase link --project-ref <ref>` → `npx supabase db push --remote` (sem `--remote`, esta versão do CLI escreve no banco local). Nunca rodar o `seed.sql` em produção.
6. Criar o primeiro Super Admin (uma vez, pelo SQL Editor, após cadastrar a conta e confirmar o e-mail):
   `insert into public.platform_admins (user_id) select id from auth.users where email = '<seu-email>';`
7. Rodar o Security Advisor do painel e comparar com a lista esperada (`docs/SECURITY_ADVISOR.md`, passo 2.6 do roteiro): os avisos do desenho do app já estão nela; nome fora da lista é parar.
8. Antes do piloto: SMTP próprio (ex.: Resend), backups/PITR (Pro).
9. Authentication → Sessions (Sprint 03, decisão SEC2-04 em `docs/DECISIONS.md`): prazo do token de acesso (JWT expiry) de **30 minutos** (D-10b-3; passo 3.3 do `docs/CLOUD_RUNBOOK.md`). O Supabase não revoga um token já emitido: uma cópia do cookie vale até o fim desse prazo, mesmo depois do "Sair" (o padrão do Supabase é 1 h). Um prazo menor reduz essa janela, mas renova a sessão com mais frequência; os pedidos de renovação saem do servidor do app (Vercel), e o Supabase limita as renovações por IP. Os cookies de sessão do app já são HttpOnly.
10. Sprint 07b: agendar `public.anonymize_stale_leads()` uma vez por dia (extensão `pg_cron`, conferir na documentação do Supabase) e a limpeza da quarentena; **antes de publicar qualquer site real**, porque o aviso de privacidade promete a anonimização em 180 dias.
11. Sprint 08a (Ações): agendar no `pg_cron` (como `postgres`, que pode executar as duas; conferir a sintaxe na documentação do Supabase) **antes do piloto**:
    - `public.refresh_alerts_nightly()` uma vez por dia de madrugada (ex.: `0 6 * * *` em UTC = 3h em São Paulo): a rodada completa de todas as academias ativas, com "pronto para avaliação" (o cálculo caro da Sprint 04, que saiu do caminho das páginas). Sem ela, a conferência roda quando o dono ou um professor aprovador abre a página Ações, uma vez por dia;
    - `public.purge_old_alerts()` uma vez por dia (ex.: `30 6 * * *`): apaga os avisos fechados há mais de 13 meses, com o histórico (D-S8-13). Os Resultados de meses além da guarda avisam "Dados de avisos apagados após 13 meses".
    Uma academia que falha na rodada fica com `alert_settings.last_refresh_error_at`; vale olhar essa coluna depois das primeiras noites.
12. Sprint 09a (assinaturas): na produção, depois de aplicar as migrations, toda academia que já existir entra como **"Piloto"** (sem fatura). Antes de cobrar de verdade: escrever as **instruções de pagamento** e o **contato de suporte** em `/platform/billing-settings` (conta própria da BeltFlow, D-S9-15), conferir os preços dos planos em `/platform/plans` e resolver a nota fiscal e o contrato com o contador (fora do app).

13. Sprint 10a (pronto para o piloto): depois de subir, conferir na produção que a CSP está ativa (cabeçalho `Content-Security-Policy` com `nonce`, nunca o `-Report-Only`; a variável `CSP_MODE` não deve existir na produção) e abrir um PDF de certificado, o site público e uma importação de teste. Fazer a cópia da nuvem, conferir num banco descartável (`docs/CLOUD_RUNBOOK.md`, seção 7), nunca no `beltflow-dev`, e anotar o resultado em `docs/OPERATIONS.md`. Conferir os limites do Supabase Auth (login, cadastro, recuperação de senha) no painel. O limite de corpo das Server Actions é 3 MB (`next.config.ts`), por causa da importação.

## Vercel
> **24/12/2026: o fundador trocou a conta da Vercel.** O projeto, importado do GitHub, é https://beltflow-wheat.vercel.app/. O endereço antigo (`beltflow-theta`) saiu do ar. As variáveis de ambiente e as configurações do painel não passam de uma conta para a outra: tudo abaixo se faz na conta nova.
>
> **Situação em 18/12/2026, tarde (endereço atualizado):**
> - **O fundador criou o projeto da BeltFlow na Vercel: https://beltflow-wheat.vercel.app/**
> - Conferido por fora (só leitura da URL pública): o projeto publica o `main`, que ainda só tem o kit de planejamento, como arquivos estáticos. A raiz `/` dá 404 (`NOT_FOUND`), e `/docs/PRD.md` abre. O app ainda não está lá.
> - Antes disso, os PRs já mostravam um check "Vercel" vindo de um projeto externo antigo ligado ao repositório, com builds falhando. O fundador confere e desliga o que sobrar dele. O Claude não mexe em projetos da Vercel.
> - **Para o app rodar nessa URL** (passos abaixo, todos com ação ou aprovação do fundador):
>   1. criar o Supabase próprio da BeltFlow (`beltflow-dev`): **feito em 24/12/2026**, com o banco montado; é só para a prévia, nunca para a produção;
>   2. configurar na Vercel as seis variáveis do passo 2, com `NEXT_PUBLIC_SITE_URL=https://beltflow-wheat.vercel.app`. Sem as três `NEXT_PUBLIC_`, o build do app falha: o `src/lib/env.ts` valida as variáveis assim que é carregado;
>   3. conferir o Framework Preset (Next.js), porque o projeto foi importado quando o `main` não tinha app;
>   4. levar o app ao `main` (promover o `develop`, com autorização) ou apontar a produção da Vercel para outra branch;
>   5. no Supabase, colocar a URL da Vercel em Authentication → URL Configuration e aplicar as migrations (com autorização).

1. Projeto próprio da BeltFlow na Vercel: **criado pelo fundador** (https://beltflow-wheat.vercel.app/). Conferir framework Next.js. A versão do Node vem do `package.json` (`24.x`), que vale mais que o painel: o log do build mostra "Node.js 24". Região de funções: `gru1` (São Paulo).
2. Variáveis de ambiente (Preview e Production separadas): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Desde a Sprint 07b, também (só no servidor, nunca `NEXT_PUBLIC_`): `SUPABASE_SECRET_KEY` (chave de serviço, usada só por `src/lib/public/lead-intake.ts`, ADR-0010) e `LEAD_IP_HMAC_SECRET` (segredo aleatório de 32+ caracteres para o HMAC do IP do formulário), e `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (32 bytes em base64, a chave interna dos formulários do Next). O cabeçalho de IP usado é o `x-real-ip`, que a Vercel sobrescreve (`docs/DECISIONS.md`, revisão da 07b).
3. Preview nunca aponta para o banco de produção.
4. Deploy de produção somente com aprovação. Plano Pro antes de uso comercial (Hobby é não comercial).
5. Domínio (Hostinger → DNS para a Vercel) depois da verificação de marca.
