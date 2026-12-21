# Sprint 10a — Pronto para o piloto: relatório

**Data:** 20 e 21/12/2026. **Branch:** `feature/sprint-10a-pilot-ready`, a partir do `develop` (`f83c506`).
**Status:** concluída localmente, sem push. O PR para `develop` espera a autorização do fundador. As decisões tomadas sem ele estão em `docs/DECISIONS.md` ("Sprint 10a — pronto para o piloto") e esperam a confirmação.
**Plano:** `docs/sprints/SPRINT_10_PLAN.md`, aprovado em 20/12/2026 com todas as recomendações da seção 9.
**Contrato:** `docs/sprints/sprint-10/CONTRACT_10A.md`.
**Revisões e decisões da rodada de correção:** `docs/sprints/sprint-10/REVIEWS_10A.md`.

## Objetivo
Deixar a academia do piloto entrar, colocar os próprios dados, sair com eles e falar com a BeltFlow, com os controles de segurança que faltavam e um backup testado. Tudo no Supabase local, com dados sintéticos. A nuvem (Supabase, Vercel, `main`) é a 10b, uma semana antes do piloto, com o fundador.

## Como foi feito
- **Três frentes em paralelo pelo contrato:** banco (migration, limite de tentativas, importação, exportação, primeiros passos, mensagens, seed, pgTAP, sabotagens, mutações, perf, tipos), app (permissões, leitor e escritor de CSV, ZIP, ações, rota de download, CSP, log de erros) e telas (importação, exportação, primeiros passos, "Fale com a BeltFlow", Plataforma → Mensagens, código do erro, E2E e o fixture de CSP).
- **Coordenador:** scripts de backup e restauração, `docs/OPERATIONS.md`, `docs/PILOT_TRAINING.md`, integração e verificação.
- **Três revisões independentes:** segurança (só leitura do código), banco adversarial (transações desfeitas e duas conexões de verdade para a concorrência) e UX (152 capturas a 1440x900 e 375x812).
- **Uma rodada de correção em duas frentes:** FIX-BANCO (migration `20261231000200`, pgTAP 45) e FIX-TELAS. O coordenador corrigiu antes os dois médios da segurança e, na integração, a CSP barrando o teste de eval do Zod e a restauração que esbarrava nos dados de referência das migrations.

## Critérios de aceitação (plano, seção 8)
| # | Critério | Status | Evidência |
|---|---|---|---|
| 1 | 500 alunos em menos de 10 s; prévia com erros linha por linha; nada gravado sem confirmar | ✅ | `supabase/tests/perf/student_import.mjs`: 500 linhas em ~0,2 s, 1.000 em ~0,4 s; pgTAP 42 e 45; E2E `pilot` |
| 2 | Reimportar o mesmo arquivo não cria ninguém | ✅ | pgTAP 42; E2E `pilot` |
| 3 | Professor, financeiro e outra academia não importam nem exportam | ✅ | pgTAP 42 e 43; E2E `pilot` |
| 4 | A exportação não traz linha de outra academia | ✅ | pgTAP 43; E2E `pilot` (abre o ZIP); revisões de segurança e do banco |
| 5 | `=HYPERLINK(...)` sai como texto | ✅ | `tests/unit/export-csv-zip.test.ts`; E2E `pilot` |
| 6 | Primeiros passos marcados só pelos dados reais e somem no fim | ✅ | pgTAP 44; E2E `pilot` |
| 7 | Mensagem chega à plataforma e nenhuma outra academia lê | ✅ | pgTAP 44 e 45; E2E `pilot` |
| 8 | CSP ativa e nenhuma violação no E2E | ✅ | `tests/e2e/fixtures.ts` em todos os specs; E2E duas vezes |
| 9 | Backup e restauração do começo ao fim, contagens iguais | ✅ | `scripts/backup-local.mjs` e `restore-local.mjs` (números abaixo) |
| 10 | check, test:db, sabotagens, mutações, db lint, E2E duas vezes; revisões e correções | ✅ | Seção seguinte e `REVIEWS_10A.md` |

## Testes executados (verificação final, 21/12/2026)
| Comando | Resultado |
|---|---|
| `npm run check` | verde: lint sem erro (2 avisos fora do app: um script da pasta `brand/social/BeltFlow_Social` do fundador e um script de captura da 09a), typecheck, **3.592 testes unitários em 140 arquivos**, build |
| `npm run test:db` | **3.221 asserções em 46 arquivos** |
| `node scripts/pgtap-sabotage.mjs` | **614 sabotagens**, todas pegas, schema intacto (num banco com o seed) |
| `node scripts/db-mirror-mutations.mjs` | **279 mutações**, nenhuma escapou |
| `npx supabase db lint` | só o erro interno aceito `extensions.apply_pg_net_grants` |
| Perf (`supabase/tests/perf/`) | importar 1.000 linhas ~0,44 s (prévia ~0,19 s), 500 linhas ~0,22 s; exportar 500 alunos e 50 mil presenças ~0,9 s; fronteira da exportação: 300 mil presenças ~5 s, 400 mil esgota o tempo de 8 s |
| Backup e restauração | `backup-local.mjs`: 97 tabelas, 3.116 linhas; `restore-local.mjs`: as 97 tabelas com as mesmas contagens; depois, login e cadastro de alunos pelo E2E (`foundation` e `students`, 14 passaram) no banco restaurado |
| E2E (`npm run test:e2e`, duas vezes no mesmo servidor, reset antes de cada uma, com o fixture que falha qualquer violação de CSP) | **213 passaram e 17 pulados nas duas rodadas** (desktop e celular), depois da última mudança de código do app |

Duas falhas apareceram na integração e foram corrigidas antes desta verificação: a CSP barrava o teste de eval do Zod em quase toda página (o modo `jitless` passou para `src/instrumentation-client.ts`, que roda antes da hidratação), e a restauração esbarrava nos dados de referência que as migrations já gravam e nas tabelas do Storage (agora esvazia as tabelas do backup e carrega como `supabase_admin`, na mesma transação). Numa rodada feita logo depois de uma restauração que falhou, a sabotagem S101 escapou porque o banco tinha ficado sem o seed; num banco com o seed ela é pega.

## O que foi entregue
- **Importar planilha** (Alunos → Importar planilha; dono e admin): modelo para baixar, ligação de colunas, prévia com faixa, grau, situação e responsável de cada linha, "Repetido na planilha" separado de "Já cadastrado", a linha de exemplo do modelo ignorada, menor sem responsável legal entrando inativo, gravação numa transação só e o resultado em CSV. O arquivo não é guardado.
- **Exportar dados** (Configurações → Exportar dados; só o dono, também na suspensa): ZIP com 11 arquivos (alunos, responsáveis, vínculos, turmas e horários, presenças, graduações, mensalidades, pagamentos, certificados, interessados e o `LEIAME.txt`), valores em reais e datas `dd/mm/aaaa`, protegido contra fórmula, 3 por hora.
- **Primeiros passos** no início (dono e admin): 6 passos marcados pelos dados reais, "Não mostrar mais".
- **Fale com a BeltFlow** no menu (todos os papéis, também na suspensa) e **Plataforma → Mensagens** com o e-mail de quem mandou para responder.
- **Código do erro** nas telas de erro e no log do servidor, sem dado pessoal.
- **Segurança:** CSP com nonce em todo o app; limite de tentativas no banco (importar, exportar, mensagens, convites).
- **Operação:** backup e restauração do banco local testados; `docs/OPERATIONS.md` e `docs/PILOT_TRAINING.md`.
- **Banco:** tabelas `student_imports`, `data_exports`, `onboarding_dismissals`, `support_messages` e `private.action_rate_limits`; migrations `20261231000100` e `000200`. **Seed:** Academia Começo (`nova.dono@beltflow.test`), sem nenhum passo feito.

## Revisões
- **Segurança:** 0 alto, 2 médios (CSV de 1 MB derrubando o servidor; proteção contra fórmula contornada por vírgula) e 6 baixos. Todos corrigidos, menos SEG-B3 (limite de corpo global de 3 MB) e SEG-B4 (janela fixa do limite), aceitos e documentados.
- **Banco adversarial:** 0 alto, 1 médio (espaços estranhos no nome passavam na prévia e abortavam a gravação com erro cru), 7 baixos e 12 lacunas de teste. Corrigidos e cobertos pelo pgTAP 45, menos o tamanho da exportação (BD-B2), aceito para o piloto.
- **UX:** 3 altos (arquivo sumindo depois de conferir, linha de exemplo importada como aluno, prévia sem faixa nem responsável), 8 médios e 9 baixos. Corrigidos na FIX-TELAS.

## Decisões tomadas sem o fundador (para confirmar)
Em `docs/DECISIONS.md` ("Sprint 10a — pronto para o piloto"). As que mais pesam:
- **Resposta às mensagens:** a equipe BeltFlow vê o e-mail de acesso de quem mandou e responde por e-mail, fora do app.
- **Responsável legal na planilha:** só mãe, pai e responsável legal contam; com avô, avó ou outro parentesco, o menor entra inativo.
- **Tamanho da exportação:** até cerca de 300 mil presenças; acima disso, exportar por partes depois do piloto.

## Riscos e limites conhecidos
- **A planilha do mestre** pode ter formato diferente: a ligação de colunas e as datas em dois formatos cobrem o comum; o resto aparece como erro na prévia.
- **CSP:** todo o app ficou dinâmico (nada pré-gerado no build), e os estilos ficam com `'unsafe-inline'`. A proteção contra XSS está no `script-src`.
- **Páginas "não encontrada" respondem HTTP 200** quando a página já começou a ser enviada (comportamento do Next com `loading.tsx`); levam `noindex`.
- **A 10b depende do fundador:** criar o Supabase e a conta de e-mail, configurar a Vercel e autorizar o deploy (`docs/DEPLOYMENT.md`, itens 1 a 13).

## Próximos passos
1. O fundador revisa a 10a, confirma as decisões e autoriza o PR para `develop`.
2. A 10b quando a data do piloto estiver marcada.
3. A entrevista com o mestre (`docs/PILOT.md`), que define o baseline e pode mudar faixas, status e a regra do menor.
