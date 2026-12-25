# Arquitetura
Next.js App Router + TypeScript strict + Tailwind + shadcn/ui; Zod, React Hook Form, Recharts. Supabase Auth/PostgreSQL/Storage/RLS. GitHub e Vercel. Hostinger pode fornecer domínio apontado para Vercel; migração de hospedagem só se vantajosa. Futuro: Fabric.js ou Konva.js, React PDF ou pdf-lib, Resend, Sentry, Playwright, Asaas ou Mercado Pago. Web responsiva primeiro, PWA depois.

Fluxo: navegador -> Next.js -> validação/autorização/regra de negócio -> Supabase com identidade do usuário e RLS. Integrações externas server-side. Service role excepcional e isolada. Jobs idempotentes e auditáveis. Webhooks futuros com assinatura, deduplicação e reconciliação. Separar cobrança da plataforma e cobranças da academia. Não armazenar cartão.

## Versões em uso (desde a Sprint 01)
Node 24 LTS · Next.js 16.5.3 (Turbopack) · React 19.3 · TypeScript 5 (ADR-0004) · Tailwind 4.3 · shadcn (radix-nova) · Zod 4.6 · @supabase/supabase-js 2.120 · @supabase/ssr 0.12 · Supabase CLI 3.7 · PostgreSQL 17 · Vitest 5 · Playwright 1.66.

## Estrutura implementada
```
src/
  proxy.ts                     # renova sessão; barra anônimos em /app, /platform, /account, /update-password
  app/
    page.tsx                   # landing pública
    (auth)/login, signup, forgot-password
    auth/confirm/route.ts      # link do e-mail: o GET com token_hash só abre /email-link; o POST do botão confirma (?code= antigo ainda vale)
    auth/sign-out/route.ts     # "Sair": POST nativo, confere a origem, recarrega a página (Sprint 03)
    update-password/
    app/page.tsx               # minhas academias
    app/[academySlug]/         # área do tenant (layout exige vínculo): início, students/, guardians/,
                               # instructors/, team/, settings/ (Sprint 02), classes/, attendance/ (Sprint 03),
                               # not-found.tsx e error.tsx dentro da academia (mantêm cabeçalho e menu)
    invite/[token]/            # aceite de convite
    platform/                  # Super Admin: criar academia + convite do dono
    account/                   # perfil
  components/ui                # shadcn
  components/{app,brand,forms} # cabeçalho, logo, campos acessíveis
  components/students          # selos e formulários do aluno (Sprint 02)
  components/classes           # turma, grade, matrícula, selos de aula e presença, chamada (Sprint 03):
                               # roll-state.ts (redutor e fila), roll-store.ts (memória da aba),
                               # unsaved-rolls-notice.tsx, unsaved-rolls-guard.tsx (beforeunload global),
                               # leave-guard.ts (perguntas antes de sair), time-range.tsx
  features/<módulo>/actions.ts # Server Actions por módulo (auth, team, platform, invitations, account,
                               # academy, students, classes, attendance)
  lib/
    env.ts                     # variáveis públicas validadas com Zod
    supabase/server.ts, proxy.ts, cookie-options.ts   # cookies de sessão HttpOnly; o proxy não redireciona Server Actions
    auth/session.ts            # DAL: getCurrentUser, requireUser, isPlatformAdmin
    data/academies.ts          # DAL: requireAcademy(slug), getMyAcademies, getTeam, getPendingInvitations
    data/students.ts           # DAL de alunos, responsáveis, professores e configurações (Sprint 02)
    data/classes.ts, attendance.ts # DAL de turmas, aulas, chamada e frequência (Sprint 03; só no servidor)
    students/, classes/        # regras puras do domínio, usáveis no navegador (datas no fuso, grade, chamada)
    paging.ts, sections.ts     # paginação pelo total exato; seção de página que falha sem derrubar a página
    permissions/roles.ts       # espelho da matriz SQL de papéis
    validations/               # Zod (pt-BR): schemas.ts, students.ts, classes.ts
    errors.ts, forms.ts
  types/database.ts            # gerado pelo Supabase CLI
supabase/ migrations/, tests/database/, seed.sql, config.jsonc
tests/ unit/ (Vitest), e2e/ (Playwright; playwright.webkit.config.ts roda os de celular no motor do Safari)
scripts/ db-mirror-mutations.mjs, pgtap-sabotage.mjs   # provam que os testes pegam erros (sabotagens novas em sabotages/)
         db-clones.mjs                              # cópias do banco local, para testar em paralelo
         db-clock.mjs                               # testes do banco com o calendário adiantado
         scan-secrets.mjs                           # procura chaves em todos os commits (roda no CI)
         security-advisor.mjs                       # lista das funções abertas pela API (o CI compara com o banco)
         ci-plan.mjs                                # o que cada rodada do GitHub precisa testar (muda quando o repositório fica privado)
.github/workflows/ci.yml, browser.yml
```
Decisão sobre route groups: a área autenticada usa o segmento explícito `/app` (evita colisão entre grupos). Grupos por papel (`(instructor)`, `(student)`...) serão avaliados quando houver portais distintos.

## Fluxo de uma requisição autenticada
1. `proxy.ts` renova o cookie de sessão (`getClaims`) e redireciona anônimos para `/login?next=`.
2. O layout `app/[academySlug]` chama `requireAcademy(slug)`: valida o slug, lê a membership ativa do usuário via RLS e devolve `{academy, membership, user}`; sem vínculo → 404.
3. Server Actions repetem `requireAcademy` (nunca confiam no layout) e chamam RPCs; o banco revalida papel e escopo.
4. Nenhuma página usa chave secreta; todas as consultas rodam com a identidade do usuário. A única exceção é a rota do formulário público (`/a/<slug>/interesse`), que chama só `submit_public_lead` pela chave de serviço isolada em `src/lib/public/lead-intake.ts` (ADR-0010).

## Portas públicas e do portal (Sprint 07)
- `/portal` e `/portal/<academia>/…`: aluno adulto e responsável conferido (`requirePortal` em `src/lib/auth/portal.ts`; leitura só por RPCs `portal_*`). `/invite/portal/<token>`: aceite do convite, fora do prefixo protegido.
- `/a/<slug>` (+ `/privacidade`, `/obrigado`): site público sem sessão e sem cache (`src/lib/public/site.ts`, só `public_site`; ADR-0011). POST `/a/<slug>/interesse`: formulário de aula experimental.
- `/app/<slug>/leads`: CRM de interessados (dono e admin); `/app/<slug>/settings/site`: publicar e turmas no site; `/platform/academies/<slug>/site`: editor do conteúdo pela equipe BeltFlow (ADR-0012).

## Avisos e resultados (Sprint 08a)
- **Quando os avisos nascem:** a página Ações e o layout da academia chamam uma rodada leve (`refreshAlerts`, uma por requisição; no banco, trava de 10 minutos por academia). O cálculo caro de "pronto para avaliação" roda em `refresh_graduation_alerts`, uma vez por dia (dono ou aprovador). Em produção, `refresh_alerts_nightly` e `purge_old_alerts` rodam pelo `pg_cron` (`docs/DEPLOYMENT.md`).
- **Leitura:** `src/lib/data/actions.ts` e `results.ts` validam o retorno das RPCs com Zod; quem vê qual tipo de aviso está espelhado em `private.alert_kinds_for` e `can.alertKindsFor` (`roles.ts`).
- **Mensagens:** nada sai do servidor. O app monta o link `wa.me` ou `tel:` (`src/lib/actions/messages.ts`) e só registra a ação quando a pessoa responde "Sim, mandei".
- **404 antes do streaming:** o `proxy.ts` grava o caminho em `x-beltflow-pathname` (sempre sobrescrito) para o layout responder 404 em páginas que o papel não vê; cada página confere o papel de novo.

## Assinaturas da BeltFlow (Sprint 09a)
- **Duas cobranças separadas:** a Sprint 05 é a academia cobrando o aluno; a 09a é a BeltFlow cobrando a academia (tabelas `platform_*`). Cobrança **manual** (a equipe gera a fatura e registra o pagamento); nenhum gateway, nenhum cartão. O gateway fica para a 09b, depois do piloto.
- **Situação efetiva calculada:** `private.platform_effective_status` deriva "Atrasada" das faturas vencidas além da carência; "Suspensa" e "Encerrada" são atos da plataforma, com motivo, e levam `academies.status` junto na mesma transação (`private.platform_set_status`).
- **Somente leitura:** o banco recusa a escrita da academia suspensa (`academy_suspended`). No app, o layout passa `readOnly` às telas: as ações de criar somem e os botões que gravam viram o aviso (`src/components/app/academy-read-only.tsx`).
- **Leitura:** `src/lib/data/platform-billing.ts` e `subscription.ts` validam o retorno das RPCs com Zod; o cliente vai sem tipo (`untyped`) nessas chamadas por causa dos auxiliares genéricos, com a validação no lugar.

## Pronto para o piloto (Sprint 10a)
- **Importar alunos:** o navegador manda o CSV; o servidor lê (`src/lib/import/csv.ts`, leitor próprio, até 1 MB, 1.000 linhas e 100 colunas), liga as colunas e normaliza (`src/lib/import/students.ts`), e o banco valida tudo de novo em `import_students`. A mesma função faz a prévia (`p_commit = false`, nada gravado) e a gravação (uma transação, trava por academia). O arquivo nunca é guardado. Desde a Sprint 16, a prévia também lê quem já usa os e-mails da planilha (`listKnownGuardians`, `listKnownStudents`, `listTeamEmails`), e os avisos da linha, do filtro "Com aviso" e dos arquivos baixados saem de uma conta só (`src/components/import/sheet-checks.ts`).
- **Exportar dados:** `export_academy_data` (só o dono, também na suspensa) devolve um JSON por assunto; o servidor monta os CSVs (`src/lib/export/csv.ts`, `;`, UTF-8 com BOM, proteção contra fórmula, tudo com vírgula entre aspas) e um ZIP próprio (`src/lib/export/zip.ts`, método STORE), entregue pela rota `POST /app/<slug>/settings/export/download` com `no-store`. Nenhuma biblioteca nova.
- **Portas de papel:** `private.require_role` (grava, com o guarda da suspensa), `require_read_role` (lê), `require_privacy_role` (pedidos LGPD) e, na 10a, `require_unguarded_role` (exportar, mandar mensagem e dispensar os primeiros passos, que valem também na suspensa). O espelho de papéis (`tests/unit/db-mirror.test.ts`) compara as quatro com `can.*`.
- **Limite de tentativas:** `private.consume_rate_limit` (janela fixa no banco, sem serviço externo).
- **CSP:** nonce por requisição no `src/proxy.ts` (`src/lib/http/csp.ts`), `script-src 'self' 'nonce-…' 'strict-dynamic'`; por isso todo o app é dinâmico (`export const dynamic = "force-dynamic"` no layout raiz). O Zod roda em modo `jitless` no navegador (`src/instrumentation-client.ts`, que roda antes da hidratação) para o teste de eval dele não gerar violação. Os E2E falham em qualquer violação (`tests/e2e/fixtures.ts`).
- **Erros:** `src/instrumentation.ts` (`onRequestError`) registra o código do erro (o `digest` do Next), o método, o caminho sem query e o tipo; as telas de erro mostram o mesmo código e abrem o "Fale com a BeltFlow".

## Chamada: gravação otimista com fila (Sprint 03)
A chamada é a tela mais usada no tatame, com conexão ruim. O desenho:
1. **Cada toque aparece na hora** (estado otimista) e entra numa fila de envio no navegador (`createRollSender`, em `src/components/classes/roll-state.ts`, sem React e testado à parte). A fila manda **uma requisição por vez**, como o Next faz com as Server Actions; o que chega durante um envio sai junto no próximo, até 300 marcações.
2. **O último toque vence:** cada linha guarda o número da última requisição que mexeu nela. Uma resposta antiga nunca muda o que a tela mostra; se deu certo, só atualiza o que o banco tem.
3. **Falha nunca some em silêncio:** a linha volta ao que o banco tem e diz o que não foi salvo, com "Tentar de novo". A RPC grava tudo ou nada; quando um aluno derruba o lote (erro por aluno), a fila reenvia em metades até isolar a linha do problema. Erros da aula inteira (prazo, aula cancelada, sem permissão) e de rede falham o lote todo. **Recusa × sem resposta:** só a recusa do banco, com a chave do erro, garante que nada foi gravado. Uma requisição sem resposta (conexão caída ou o tempo-limite de 20 s por tentativa) pode ter gravado: a linha fica **em dúvida** (`unsureAfter`, "Sem confirmação: Falta."), a falha não sai nem quando a tela já mostra a marcação pedida, e tocar na marcação mostrada reenvia. A dúvida acaba com uma gravação confirmada ou com um retrato da página feito depois da requisição sem resposta; um retrato velho (cache de voltar e avançar) não a encerra. **Requisição presa:** a gravação é um `fetch` próprio (`roll-send.ts`). Passou de 20 segundos, é cortada e conta como sem resposta: com o Wi-Fi ligado e sem internet, o navegador a seguraria por minutos. O corte não tira do servidor a que já tinha chegado; quem cuida da ordem é o número de sequência da aba, no banco. Uma falha sem resposta nunca some só na tela (tocar na marcação mostrada reenvia). Um avulso cuja remoção foi confirmada deixa uma lápide (`removedAt`): um retrato mais velho não o traz de volta. **Teste de modelo** (`tests/unit/attendance-roll-model.test.ts`, com o mundo falso em `tests/unit/support/roll-world.ts`): o código real da fila e do redutor contra um banco falso que se comporta como o `record_attendance`, a fila de Server Actions do Next, tempo-limite, respostas perdidas, navegação, retratos do cache, aula cancelada e outro aparelho, com sementes fixas; ele confere a cada passo que a tela nunca mostra como salvo algo diferente do banco. A resposta perdida com o servidor fora de ordem é defendida no banco (`docs/sprints/ATTENDANCE_ORDERING.md`).
4. **A gravação não revalida a página** (senão cada toque recarregaria a chamada). Por isso, quando a chamada sai de cena, a fila termina o que tem e a página de destino é atualizada (`router.refresh()`): sem isso, o cache de voltar e avançar do Next 16 mostraria contagens velhas.
5. **Sair com gravação pendente ou com falha:** o estado de cada chamada e a fila de envio dela moram num registro da aba, fora do React (`src/components/classes/roll-store.ts`, por aula). Sair da tela desmonta só a visualização: as gravações continuam e as respostas chegam. Um link para dentro da academia só pergunta com falha na tela; para fora dela, pergunta também com gravação a caminho; ir para a própria chamada nunca pergunta. A regra fica em `leave-guard.ts` e a pergunta, no aviso do layout da academia (que lê se a chamada ainda está na tela). Recarregar, fechar a aba e "Sair" avisam em qualquer página (`beforeunload` em `unsaved-rolls-guard.tsx`, no layout raiz). A memória é por usuário, a gravação leva o usuário que fez a chamada, como fechar, cancelar, reabrir e trocar o professor (o servidor recusa outra conta), e "Sair" é um POST nativo para `/auth/sign-out` (Route Handler, fora da fila de Server Actions): a página recarrega e a memória some. O voltar do navegador não pode ser interrompido com segurança (o roteador do Next recarrega a página em entradas de histórico que ele não criou): o que falhar depois de sair aparece no topo da academia (`unsaved-rolls-notice.tsx`), com o aluno, a matrícula, a marcação e o link de volta. De volta à chamada, o estado se reconstrói sobre o retrato novo do banco, e a linha volta com "Tentar de novo". Os números de requisição crescem na aba inteira, então uma resposta antiga sempre cai na linha certa.
6. **O banco é a autoridade:** quem é avulso, quem leva falta ao fechar, a janela de 48 h do professor e a unicidade da marcação são decididos pelas RPCs. A tela só organiza o que mostrar; quando o servidor manda um retrato novo, a chamada se reconstrói sem perder o que está a caminho ou com falha (`rebase`). Retrato e gravação são ordenados pelo relógio do servidor: a ação devolve o instante depois de gravar (`at`), a página o instante em que foi montada (`renderedAt`), e vale o mais novo. A memória da aba só existe no navegador; no servidor ela nunca guarda nada (seria compartilhada entre requisições).
7. **Formulário sem resposta não derruba a página:** o `useActionState` relança uma ação que rejeitou para o error boundary. Todos os formulários do app usam `settledAction` (que embrulha `settleFormAction`, em `src/lib/forms.ts`; o React 19 ainda reenvia um envio feito antes de a página carregar), e os da chamada (abrir, aula extra, fechar, cancelar, trocar professor) usam `settleFormAction` (`src/lib/forms.ts`), que transforma a falta de resposta no erro de conexão e mantém os valores; `redirect()` e `notFound()` seguem para o Next. O erro aparece dentro do próprio formulário, e o foco vai para o campo ou para a mensagem (`useFormError`, em `src/components/forms/form-parts.tsx`). Um erro inesperado em qualquer página da academia cai em `src/app/app/[academySlug]/error.tsx`, que troca só o conteúdo e mantém cabeçalho, menu e aviso; ele e o `src/app/error.tsx` usam o mesmo `PageError` (`src/components/app/page-error.tsx`).
8. **O que ficou parado sai sozinho, com uma trava (Sprint 16, D-S16-3):** toda leitura que dá certo (`roll-refresh.ts`) prova internet e sessão, e manda o que ficou sem resposta, depois de 3 segundos sem toque na lista, até 5 vezes por marcação e até 12 horas do toque. **A trava:** cada marcação guarda, no toque, o que o banco tinha daquele aluno até onde a tela sabia (`tap.before`, em `roll-tab.ts`), e uma leitura posterior nunca mexe nisso. Só sai sozinha a de quem continua como no toque, com a chamada aberta e a aula sem mudança desde o toque (`changedAt`: aula cancelada e reaberta no meio espera a pessoa), e só depois de uma leitura que voltou em até 2 segundos: a mais lenta já ficou velha para dizer que ninguém mudou (duas lentas seguidas, com o aluno igual nas duas, também servem: senão, num 3G lento, nada sairia nunca). A marcação que esperou mais do que isso na fila, atrás de uma requisição presa ou lenta, e as de "Marcar todos presentes" passam pela mesma conferência antes do primeiro envio, numa leitura feita pela própria fila (`check`, em `roll-store.ts`; a regra é `checkQueued`, em `roll-state.ts`): enquanto isso, a linha continua em "Salvando…", e vale também com a pessoa já fora da chamada. Sem ela, uma Falta das 19h05 apagaria sozinha o Presente que outra pessoa marcou às 19h20, inclusive ao recarregar a página. O aluno que mudou mostra o que está no sistema, e a linha pergunta. "Tentar de novo" também lê o banco antes. "Tentar todas" só troca a falta que nasceu do fechamento (`fromClosing`), nunca a que alguém marcou. Para não confundir a marcação desta própria aba, que chegou sem resposta, com a de outra pessoa, a leitura traz o último número de sequência que o banco aplicou dela (`?tab=`). Recusa do banco, "Desfazer" e "Remover avulso" sem resposta nunca saem sozinhos. **A lista não anda debaixo do dedo:** leitura e envio com marcação parada, aviso que chega ou some e aluno que entra ou sai esperam 3 segundos depois de o dedo subir ou a página parar de rolar (`heldForCalm`); e, no segundo depois de as linhas andarem sozinhas, só marca o toque num ponto que já era daquele botão, e a tela avisa do que não contou (`touches.strays`). **Fechar com marcação parada** pede resposta do banco: sem ela, a chamada fica aberta. **Tudo o que a chamada pede sozinha, a busca de avulso e "Fechar chamada"** têm caminho próprio (`marks`, `drop-ins` e `close`), com corte de 10 ou 20 segundos: uma Server Action presa seguraria as outras na fila do Next. **Limite:** entre ler e gravar sobram até 2 segundos; se outra pessoa marcar o mesmo aluno aí, vale a que chegar por último, e fechar isso pede mudança no banco.

## Ambientes e CI
Dev local/sintético, homologação isolada, produção isolada. GitHub Actions (`.github/workflows/ci.yml`): job **app** (npm ci, lint, typecheck, unit, mutação do `db-mirror`, build) e job **database** (Supabase local, migrations + seed, pgTAP, ensaio da cópia da nuvem, sabotagens do pgTAP, `db lint`). E2E: `.github/workflows/browser.yml` roda a suíte inteira do Playwright a cada PR com mudança de código, em quatro partes ao mesmo tempo no Chromium e uma no motor do Safari, cada uma com o próprio Supabase local e o seed fictício (não é check obrigatório do merge); também roda localmente (`npm run test:e2e`). Preview não usa dados de produção. Backup e teste de restauração antes de lançamento. Monitoramento de erros sem dados pessoais.

## Integrações
Campeonatos: cadastro manual e links oficiais primeiro; buscar parceria IBJJF, CBJJ, CBJJE, AJP Tour e federações estaduais. Não presumir APIs. Pagamentos: avaliar Asaas/Mercado Pago, modelo de conta por academia e responsabilidades. E-mail e WhatsApp com consentimentos e limites. Certificados: PDF inicial, editor com templates versionados e QR público mínimo posteriormente.
