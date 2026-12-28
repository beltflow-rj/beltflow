# Sprint 10b — Subir para a nuvem (relatório)

> **Plano:** `docs/sprints/SPRINT_10B_PLAN.md`, aprovado pelo fundador em 21/12/2026 com todas as recomendações (D-10b-1 a D-10b-7).
>
> **Parte 1 (10b-1, preparação no repositório):** concluída localmente em 21/12/2026 na `feature/sprint-10b-cloud-prep`, sem push, esperando a autorização do fundador para o PR. Nada foi criado nem configurado na nuvem.
>
> **Parte 2 (10b-2, o dia da subida):** pendente, com o fundador, pelo roteiro `docs/CLOUD_RUNBOOK.md`.

## 1. Parte 1: o que foi entregue

| # | Entrega | Onde |
|---|---|---|
| P1 | **E-mails do login em português, com a marca:** confirmação de cadastro, criação de senha nova, troca de e-mail e aviso de senha trocada. Ligados no Supabase local (Mailpit). O link era o do Supabase (`/auth/v1/verify` → `/auth/confirm`); desde a revisão antes do piloto (22/12/2026) vai direto para o app, com um botão. Aparece também por extenso, caso o botão não abra. O logotipo é um PNG gerado do SVG oficial | `supabase/templates/`, `supabase/config.jsonc`, `public/brand/beltflow-logo-azul-email.png`, teste `auth-email-templates` |
| P2 | **SQL de produção num lugar só:** os três agendamentos do `pg_cron` (interessados antigos e quarentena às 02:00, rodada das Ações às 03:00, limpeza dos avisos às 03:30, horário de Brasília) e o modelo do primeiro Super Admin. Conferido no banco local numa transação desfeita | `supabase/production/`, `npm run db:verify-production` |
| P3 | **`cloud-preflight`:** confere as cinco variáveis da nuvem sem imprimir valores. Exige https e as chaves da nuvem, não as do local; recusa `CSP_MODE`, `LEAD_ALLOW_FIXED_IP` e segredo com `NEXT_PUBLIC_`. Também confere que todas as migrations do repositório estão no banco antes do app | `scripts/cloud-preflight.mjs`, `npm run cloud:preflight` *Nota de 22/12/2026: são seis variáveis, com a `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`* |
| P4 | **`smoke-cloud`:** só leitura, contra a URL. Confere páginas sem erro; CSP ativa, com nonce que muda a cada pedido e sem `unsafe-eval`; os cabeçalhos de segurança; HSTS em https; `/app` sem sessão manda para o login; site inexistente dá 404; site publicado sem cache | `scripts/smoke-cloud.mjs`, `npm run cloud:smoke` *Nota de 22/12/2026: com `--site`, manda também um envio fictício do formulário, que o banco recusa sem gravar* |
| P5 | **Backup da nuvem:** `backup-cloud` copia os dados do projeto ligado. A senha do banco vai só por variável de ambiente, que o CLI lê sozinho (*22/12/2026: o CLI 3.7 usa o `supabase login` e não pede a senha; o que fecha o acesso é o `unlink` com `logout`*). A contagem de linhas sai do próprio dump, e o `restore-local` restaura essa cópia no local e compara. Os scripts de backup passaram a chamar o CLI sem shell | `scripts/backup-cloud.mjs`, `scripts/lib/dump-counts.mjs`, `docs/OPERATIONS.md` |
| P6 | **Roteiro do dia:** passo a passo, com quem faz cada passo, o que conferir, como voltar atrás e a primeira semana | `docs/CLOUD_RUNBOOK.md` |
| P7 | **Texto do PR `develop` → `main`** e as regras de proteção das branches | `docs/sprints/sprint-10/PR_MAIN.md`, `docs/CLOUD_RUNBOOK.md` seção 8 |

## 2. Revisão de segurança

Revisão independente, só leitura, dos scripts, dos modelos de e-mail, do SQL de produção e do roteiro. Nenhum achado alto.
| Achado | Severidade | Decisão |
|---|---|---|
| M1: um erro na carga da restauração mostrava a linha que falhou (com dados reais, a linha de um aluno) | Médio | **Corrigido:** a carga roda com `VERBOSITY=sqlstate` e `SHOW_CONTEXT=never` e a mensagem traz só o código do erro. Provado com um backup corrompido de propósito, com um nome marcador que não aparece na saída. A restauração dos dados reais roda no terminal do fundador |
| M2: o roteiro levava a senha do banco para o chat ou para o histórico do PowerShell | Médio | **Corrigido:** `supabase link`, `db push`, `cloud:backup`, o preflight com migrations e a restauração real rodam no terminal do fundador, e o CLI pede a senha ali. Nada de `$env:...` digitado. *Correção de 22/12/2026: esta versão do CLI não pede a senha, usa o `supabase login`. O que fecha o acesso é o `unlink` com `logout` no fim de cada sessão, agora no roteiro* |
| M3: o preflight aceitava as chaves de outro projeto, como o `beltflow-dev`, e uma URL de prévia | Médio | **Corrigido:** confere o `ref` da URL com o projeto ligado (`supabase/.temp/project-ref`) e exige a URL de produção. Para uma prévia, existe a opção `--preview` *Correção de 22/12/2026: a opção é `--preview <ref-do-beltflow-dev>`, com a pasta ainda ligada à produção; antes, ela só passava com a pasta religada ao dev* |
| B1: a leitura da tabela de migrations dependia da posição das colunas | Baixo | **Corrigido:** o CLI roda com `--output-format json`, e a tabela é lida pelo cabeçalho |
| B2: o smoke não reconhecia a página de erro do próprio app | Baixo | **Corrigido:** procura "Código do erro" e confere também os cabeçalhos do site publicado |
| B3: rodar o SQL dos agendamentos antes das migrations criava agendamentos que falhariam toda noite | Baixo | **Corrigido:** o arquivo para com erro se faltar uma das funções, com teste |
| B4: Super Admin com e-mail em maiúsculas ou digitado errado | Baixo | **Corrigido:** compara sem maiúsculas, exige exatamente uma conta confirmada e mostra o id para conferir |
| B5: restaurar a produção no `beltflow-dev` | Baixo | **Corrigido:** só num projeto descartável, apagado no mesmo dia |
| B6: backup real fora de `backups/` | Baixo | **Corrigido:** o script recusa outra pasta dentro do repositório |
| B7: o backup pedia a senha uma segunda vez sem o terminal | Baixo | **Corrigido** |
| I1: link do e-mail aberto em outro aparelho (fluxo PKCE) | Info | Vira um passo de conferência no roteiro (6.2 e 6.4). Se falhar, o modelo troca para o link direto do app (`token_hash`). **Trocado em 22/12/2026**, na revisão antes do piloto (R15) |
| I2: escape das variáveis nos modelos de e-mail | Info | Aceito: só `email_change` manda para um endereço escolhido pelo titular, e esse é o comportamento padrão do Supabase |

## 3. Verificação

Rodada final, depois da última mudança (21/12/2026):

| Verificação | Resultado |
|---|---|
| `npm run check` | verde: 3.629 testes em 144 arquivos (novos: `auth-email-templates`, `cloud-checks`, `dump-counts`); lint com os 2 avisos de sempre |
| `npm run test:db` | 3.253 asserções em 48 arquivos (nenhuma migration nova nesta parte) |
| `npm run db:verify-production` | o SQL de produção roda limpo, idempotente, sem deixar nada; para com erro antes das migrations; o Super Admin acha a conta certa, com ou sem maiúsculas |
| `cloud-preflight` contra o local | as migrations conferem; as variáveis do local falham, como devem (não são da nuvem) |
| `smoke-cloud` contra o app de produção local | "Produção conferida." (inclusive o site publicado) |
| Backup e restauração | ensaio `backup-cloud --from-local` e `restore-local`: 97 tabelas e 3.143 linhas iguais, também com espaço no nome da pasta; backup corrompido de propósito falha só com o código do erro |
| E2E (desktop e celular) | **224 passaram, 17 pulados, nenhuma falha**, com os e-mails novos |
| `supabase db lint` | só o erro já aceito de `extensions.apply_pg_net_grants` |
| Sabotagens e mutações | não rodadas de novo: nenhuma migration nem função do banco mudou desde a 10c (624 e 283, todas pegas) |

**Um erro meu no caminho:** o primeiro teste da restauração corrompida recriou o banco local enquanto uma rodada de E2E estava no meio. Parei aquela rodada, recriei o banco com o seed e rodei o E2E inteiro de novo. O resultado acima é dessa segunda rodada.

## 4. Achados no caminho

- **Exportação PNG do logotipo quebrada:** `brand/exports/png/beltflow-logo-azul-2400w.png` está quase vazio (só uns 6 mil pixels cinza de 1,36 milhão). O PNG do e-mail foi gerado a partir do SVG oficial (`public/brand/beltflow-logo-azul.svg`). Vale conferir e refazer as exportações PNG com `brand/scripts/build_v3.py`. Não mexi nos arquivos da marca.
- **Push barrado pelo GitHub:** a chave secreta padrão do Supabase local, que é pública, estava escrita em `scripts/lib/cloud-checks.mjs`. O preflight agora compara o SHA-256 dela, e os commits, que ainda eram só locais, foram refeitos sem a chave.
- **CLI do Supabase 3.7:** o alvo remoto agora é `--remote`, não `--linked`. O preflight e o backup já usam `--remote`.
- **Tabelas de versão do Auth e do Storage** ficam fora do dump: a restauração as ignora quando o backup não as traz.

## 5. Riscos e próximos passos

- **Domínio e e-mail** (D-10b-2): é o item com mais tempo de espera. Sem domínio verificado, não há e-mail de cadastro.
- **Esquema do Auth da nuvem mais novo que o local:** pode impedir a restauração de teste no local. O caminho alternativo está no `OPERATIONS.md`.
- **Nomes dos menus dos painéis** (Supabase, Vercel, GitHub) mudam: o roteiro pede para anotar as correções no próprio arquivo.
- **Integrada em `develop`** pelo PR #23 (merge `b48a4c4`) em 21/12/2026, com o CI verde.
- **Próximo:** o dia da subida (parte 2), com a data marcada.

## Ensaio no computador, depois da 10d (22/12/2026)

O código mudou muito desde a 10b-1, então as partes do dia que não dependem da nuvem foram repetidas. A restauração usou um banco isolado, porque ela apaga o que encontra.

| O que | Resultado |
|---|---|
| `develop` → `main` | Entra sem conflito: o `main` não tem commit que falte no `develop` |
| `npm audit` | 0 vulnerabilidades conhecidas |
| SQL de produção (`verify-production-sql.mjs`) | Conferido: agendamentos, primeiro Super Admin e exclusão a pedido |
| Backup e restauração | 96 tabelas e 2.968 linhas (dados fictícios), iguais, em 22 s |
| `next build` | Sem erro nem aviso |
| `cloud:smoke` no app compilado, com `--site` | Tudo ok, inclusive o formulário do site; nada gravado |
| `cloud:preflight` com as chaves locais | Recusou publicar, como deve; 58 migrations no banco |
| Testes unitários | 4.997 passaram, 2 pulados |

**Corrigido no ensaio:**
- o fim da restauração somava duas tabelas internas do Supabase e mostrava um total maior que o do backup, como se algo tivesse dado errado. Agora mostra só o que foi comparado, e os dois números batem;
- o texto do PR para o `main` (`docs/sprints/sprint-10/PR_MAIN.md`) não citava a 10d nem a revisão antes do piloto.

**O ensaio não prova:** nada da nuvem de verdade (Supabase, Vercel, Resend, HTTPS, cabeçalho de IP).

## Segundo ensaio no computador, com o banco vazio (27/12/2026)

O código cresceu das Sprints 11 à 21a desde o primeiro ensaio. Desta vez o banco nasceu **sem nada**, como o da produção: só as 75 migrations, sem os dados de exemplo, numa pilha separada que foi apagada no fim. O app era o compilado do `develop` (`2a28ad36`).

| O que | Resultado |
|---|---|
| 75 migrations num banco vazio | Aplicadas em ordem, sem erro |
| `develop` → `main` | Sem conflito. `db:api-compat` contra o `main`: não há o que quebrar |
| `npm audit` e `next build` | 0 vulnerabilidades conhecidas; sem erro nem aviso |
| Lista de segurança (`security-advisor.mjs`) | Bate com o documento |
| Primeiro Super Admin (6.2 e 6.3) | Cadastro, link do e-mail e o SQL `02`. Antes de confirmar o e-mail, o SQL não promove ninguém |
| Telas da Plataforma sem nenhum dado | Seis abriram, sem erro no navegador |
| Academia, convite, piloto e assinatura (6.5 e 6.5b) | Os testes de sempre, no banco vazio: 12 passaram |
| Cadastro feito pela BeltFlow, do convite à retirada do acesso | Passou, em 36 s |
| `cloud:smoke`, com e sem `--site` (6.1 e 6.7) | "Produção conferida.", nada gravado. Um envio de verdade pela tela chegou ao banco |
| Encerrar contrato (6.8) | "Suspensa" na Plataforma, e o site responde 404 |
| SQL de produção e avisos no celular, já com os dados de exemplo | Conferidos, saída 0 |
| `cloud:preflight` | Recusou o arquivo fora do lugar, como deve. O resto dele só se prova com o `beltflow-prod` |

**Corrigido no ensaio:**
- o roteiro não mandava preencher o **Contato de suporte**, que nasce vazio na produção (passo 6.3b, novo);
- o texto do PR para o `main` parava na Sprint 10;
- os testes no navegador liam o `.env.local` antes das variáveis, e por isso escreviam no banco errado quando se usava outra pilha. Agora a variável vale mais, como no Next.

**Continua sem prova:** a nuvem de verdade, os celulares e a cópia do `beltflow-prod`. A graduação, o certificado em PDF e a exportação (6.6) não foram refeitos no banco vazio; rodam a cada PR com os dados de exemplo.
