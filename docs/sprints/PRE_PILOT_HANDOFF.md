# Retomada: revisão antes do piloto e Sprint 10d

> Escrito em 22/12/2026, por volta das 10h30, a pedido do fundador, antes de limpar o chat. Apagar este arquivo quando a revisão e a 10d estiverem integradas.
> **Só commits locais.** Push, PR, merge e deploy esperam o "pode" do fundador. Ele autorizou seguir o trabalho sem perguntar e implementar a 10d com as opções recomendadas, tudo registrado.

## 1. Onde está cada coisa
| Pasta | Branch local | Commit | O que tem |
|---|---|---|---|
| `C:\Users\lucas\beltflow` | `fix/pre-pilot-review` | `be511ee` + esta memória | Chave de serviço com menos poder; `docs/sprints/SPRINT_10D_PLAN.md` ainda fora do Git aqui (está na branch da 10d) |
| `C:\Users\lucas\beltflow-fix` | `fix/pre-pilot-fixes` | `f1b0808` | A revisão inteira: migrations `20270101000200` a `000920`, telas, testes e documentos |
| `C:\Users\lucas\beltflow-10d` | `feature/sprint-10d-batch-enrollment` | `a99d1d5` | Faixas em lote (migration `20270101001000`, pgTAP 60) |
| `C:\Users\lucas\beltflow-10d-import` | `wip/10d-import` | `8c1e8ed` | Planilha com turma, plano e faixa (migration `20270101001100`, pgTAP 61) |
| (só Git) | `wip/handoff` | `8c50359` | Roteiros, achados e relatos que estavam em pasta temporária: 180 arquivos |

- Os três commits são **pontos de salvamento** ("wip: checkpoint..."). Antes de pedir o push, desfazer (`git reset --soft` para o pai) e refazer por assunto com `final/commitar.py`.
- Para ter os roteiros: `git archive wip/handoff | tar -x -C <pasta temporária>`. Ficam em `docs/sprints/pre-pilot-review/handoff/`. Os originais estavam em `C:/Users/lucas/AppData/Local/Temp/claude/s/855376267564/scratchpad` (`S`), e vários roteiros têm esse caminho escrito dentro.
- `C:\Users\lucas\beltflow-e2e` (segunda pilha: app 3100, banco 56322, Mailpit 56324) e `S/juncao` são ensaios: podem ser refeitos e saem no fim.
- **Nunca enviar:** `wip/*`, `refs/backup/*`, `backup/10b1-before-key-removal`. Não mexer em `beltflow-06b` nem em `beltflow-social`.
- O banco na porta **54322 é de outro projeto**. O da BeltFlow é o 55322. Cópias `bf_*` são desta revisão, só com dados fictícios.
- Nenhum agente nem servidor nosso ficou rodando. Os dois grupos de agentes relançados às 09:55 foram parados às 10:00, antes de entregar relato.

## 2. O que foi conferido em 22/12, 10h
- `beltflow-fix`: tipos, eslint e prettier limpos. Suíte unitária inteira no commit `f1b0808`: 4.629 de 4.629.
- Banco num clone com as migrations `000200` a `000920`: **60 arquivos, 4.151 asserções, 0 falhas**.
- `beltflow-10d`: tipos limpos, 3.728 testes unitários verdes.
- `scan-secrets` na branch da revisão: nenhum segredo.
- **Não rodado com o código atual:** build, E2E, Safari, sabotagens completas, `db-mirror-mutations.mjs`, `db lint`; na `beltflow-10d-import`, só os tipos foram conferidos (limpos).

## 3. Frentes
| Frente | Estado |
|---|---|
| cobranca, plano-aluno, resultados, detalhes, nuvem, testes, entrada, faixas-banco | Prontas, revisadas e ajustadas |
| **alunos** | **Fechada em 22/12 às 10h**: os 4 pontos do revisor resolvidos, com teste. O ajuste não passou por segunda revisão |
| graduacao | Parte do ajuste feita (seção 4) |
| acesso | Só o ponto das páginas da Plataforma feito (seção 4) |
| privacidade | Ajuste não começou (seção 4) |
| dinheiro | Banco pronto (`000700`, pgTAP 54); **telas e ações por fazer** (seção 4) |
| chamada, avisos | Construídas; **sem revisor independente** |
| importacao-app, importacao-banco | Construídas; **sem revisor independente** |
| faixas-app | Ajuste perto do fim; conferir (seção 4) |

Achados e relatos: `revisao/achados/*.json` (`corrigir-`, `revisar-`, `ajustar-`) e `revisao/lote2/*.json`, na `wip/handoff`. Contratos: `docs/sprints/pre-pilot-review/CONTRACT.md` e `CONTRACT_LOT2.md` (na `beltflow-fix`) e `docs/sprints/sprint-10d/CONTRACT_10D.md` (na `beltflow-10d`).

## 4. O que falta em cada frente
**graduacao** (`revisar-graduacao.json`)
- Feito: justificativa que some, texto do certificado, `hasProfile` em `getTeamGraduationInfo`.
- Falta: usar `beltBefore` (já escrita em `src/lib/graduation/student-view.ts`, ainda sem uso) com `exceptionLabel` em `students/[studentId]/graduation-section.tsx`, com teste; dois casos em `tests/e2e/graduation.spec.ts` (aluno que faz 16 no ano com data de dezembro anterior; azul com menos de 24 meses trocando a exceção); no teste unitário, o botão `disabled` durante a espera; `failedReadMessage` em `approve-form.tsx`; `FormPending` em `graduation/certificates/page.tsx`.

**acesso** (`revisar-acesso.json`)
- Feito: as três páginas de `/platform/academies` usam `checkPlatformAdmin()`; `platform-guard.test.ts` percorre as páginas.
- Falta: `create_invitation` travando o vínculo de quem convida (texto provado em `revisao/provas/acesso-cetico/create_invitation.proposta.sql`); menor com conta bloqueada = "Acesso suspenso" (`portal-access/view.ts`, `portal-access-panel.tsx`); chave própria em `accept_portal_invitation` para academia suspensa ("Este convite não pode ser aceito agora. Ele continua valendo: fale com a academia e tente de novo mais tarde."); contrato encerrado na lista da Plataforma; link morto em `create-academy-form.tsx`; `revalidatePath` nas recusas de `features/team/actions.ts` e `features/platform/actions.ts`; convite de equipe vencido → "peça outro à academia"; dizer que só o dono revoga; aviso em `team/page.tsx` para professor com `hasProfile` falso. Manter `OtherAccountNotice`.

**privacidade** (`revisar-privacidade.json`), na `20270101000910_privacy.sql`
- Não apagar o motivo fixo: `update public.student_status_events e set reason = null where e.student_id = v_s.id and e.reason not in ('Cadastro', 'Importação de planilha')`, com asserção no 57 de que "Novas matrículas" não muda (R8).
- `db lint` falha porque a função cita `student_declared_belt_dates` (só existe na 10d): usar `execute format('delete from %s d where d.student_id = $1', to_regclass('public.student_declared_belt_dates')::text) using v_s.id` quando não for nulo, e trocar os `v_report jsonb := '[]'::jsonb`.
- Aviso do responsável já desvinculado que fica cadastrado; travar em ordem de id graduations, invoices, competition_entries, alerts e leads; aluno apagado não pede certificado (Ações e candidatos); `EXPORT_EXCLUDED` sem aulas canceladas, professor da aula e planos com preços; textos do portal em `frequencia/page.tsx` ("O percentual conta só as aulas com a chamada fechada.").

**dinheiro** (contrato do lote 2, `revisao/recado-dinheiro.md` e `ajustar-cobranca.json`)
- Telas, ações e testes de: mensalidade que nascia vencida; cancelada que trava o mês (gerar de novo com confirmação à parte); aluno que saiu e segue cobrado; resposta perdida que gravava duas vezes; gravação dupla na Plataforma.
- O id da tentativa só troca depois de sucesso ou de `payment_request_mismatch`, e nesse erro a lista não se atualiza com a folha aberta.
- `record_payment` ignora o estorno: ler `reversed_at is not null into v_id, v_reversed` e, se estornado, `raise exception 'payment_request_mismatch'` antes do `if found`. Conferir se a `000700` já traz isso.
- Plano com tela velha recusado (`stale_record`); `{ saves: false }` na prévia de `sheet-forms.tsx`; textos do painel ("chamadas fechadas") em `dashboard/model.ts` e `data/dashboard.ts`; sabotagens S840 a S849.

**faixas-app** (`revisar-faixas-app.json`): conferir o toque duplo em "Confirmar N faixas" (~600 ms), a lista velha ("Nada foi gravado agora...") e os três baixos.

**chamada, avisos, importacao-app, importacao-banco:** revisar com olhar de quem quer quebrar. Os pontos de ataque estão nos `args` descritos em `RETOMADA.md` e no roteiro `revisao/retomada.js`.

## 5. O que o coordenador ainda aplica
1. Professor sem ficha ligada, na página do campeonato (`championships/[championshipId]/page.tsx`, com `hasInstructorProfile`) e em `athlete-row.tsx`.
2. Tema escuro: `integracao/escuro.py` em `finance/`, `graduation/` e `portal-access/`, nas duas branches.
3. Migration `20270101001200_review_texts.sql`, teste 62 e sabotagens `review-texts.mjs`, junto com `legal-site.py`.
4. `coalesce(p.proconfig ..., false)` em `29_portal.sql` e `31_crm_site.sql`; na 10d, as linhas dos testes 40 e 59 de `import_students(uuid, jsonb, text, boolean, date)` e `confirm_starting_belts`.
5. Sabotagens que faltam em `scripts/sabotages/`: dinheiro, textos, faixas-banco e importacao-banco. `node scripts/pgtap-sabotage.mjs --apply` depois de cada migration.
6. `titulos.py`; E2E `batch-enrollment.spec.ts` (rascunho em `integracao/`).
7. Documentos: notas (`docs_notes`, `product_decisions`) de chamada, avisos e importação; CHANGELOG ("Sair" pergunta antes, ferramentas); decisões D-10d (`relatorio/decisoes-10d.md`); relatórios da revisão e da 10d com os rascunhos de `relatorio/`.

## 6. Ordem para terminar
1. Fechar graduacao, acesso, privacidade, dinheiro e faixas-app; revisar as quatro sem revisor.
2. Aplicar a seção 5 e refazer os commits por assunto.
3. Juntar a 10d: `fix/pre-pilot-fixes` na `feature/sprint-10d-batch-enrollment` (`juntar-faixas.py`), depois a importação (`git cherry-pick --no-commit`, `juntar-importacao.py`). A pasta principal ganhou um commit de memória: `fix/pre-pilot-fixes` precisa juntar `fix/pre-pilot-review` antes (conflito esperado em `PROJECT_MEMORY.md` e `CLAUDE.md`).
4. Verificação completa: `db:reset`, tipos regenerados, `security-advisor.mjs --write` (o documento atual está velho), pgTAP, sabotagens, mutações, `db lint`, build, E2E no computador e no celular, Safari, contraste, ensaio do primeiro dia, `scan-secrets`.
5. Relatórios, memória, página de acompanhamento e a lista do fundador. Remover cópias, clones, `wip/*` e `refs/backup/*`.

## 7. Para contar ao fundador no fim
- O limite de uso derrubou 10 agentes às 06:28 de 22/12.
- Um agente tentou conectar na porta 54322 (banco de outro projeto): recusado na senha, nada lido nem alterado. O revisor da privacidade leu a lista de bancos no `postgres` local; nada gravado.
- Decisões **R1 a R19** e perguntas **P1 a P7** estão em `docs/DECISIONS.md` e `docs/PENDING_DECISIONS.md` da `beltflow-fix`; as **D-10d** em `relatorio/decisoes-10d.md`. A lista do que depende dele é `docs/FOUNDER_CHECKLIST.md`, também lá.
- Legenda do carrossel de 23/12: confirmar "Foi ouvindo um mestre falar dessas perguntas que a BeltFlow começou" ou usar "Foi de uma conversa com um mestre que a BeltFlow começou". Quem publica é ele; as telas estão em `C:\Users\lucas\Downloads\CARROSSEL 23-12 - FIXAR`.
