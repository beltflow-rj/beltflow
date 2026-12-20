# Sprint 08b — Campeonatos: relatório

**Data:** 20/12/2026. **Branch:** `feature/sprint-08b-championships`, a partir da `feature/sprint-08a-actions` concluída.
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR (ordem: 08a → 08b). Ela foi feita durante a noite, com a autorização dele para seguir o plano sem consulta. Nada foi enviado ao GitHub.
**Plano:** `docs/sprints/SPRINT_08_PLAN.md`, aprovado em 20/12/2026 "como está".
**Contrato:** `docs/sprints/sprint-08/CONTRACT_08B.md`.
**Revisões e decisões:** `docs/sprints/sprint-08/REVIEWS_08B.md`.

## Objetivo
- A academia acompanha os campeonatos dos alunos:
  - **catálogo da BeltFlow**, mantido pela equipe da plataforma, com os eventos das federações;
  - **eventos próprios** da academia;
  - inscrição dos alunos por categoria, resultados e quadro de medalhas por ano;
  - histórico na ficha do aluno e no portal do aluno e do responsável.
- **Sem inscrição nem pagamento pelo app (D-S8-11).** O link oficial é sempre a fonte e é só aberto, nunca buscado pelo servidor.
- **Nenhum peso medido (D-S8-10):** guardamos só o nome da categoria.

## Como foi feito
- **Três frentes em paralelo, pelo contrato:**
  - banco: migrations, seed, pgTAP, sabotagens e mutações, permissões, erros e tipos;
  - app: domínio, DAL, ações e portal;
  - telas: campeonatos, quadro de medalhas, plataforma, ficha do aluno, portal e E2E.
- **Três revisões independentes:** segurança (só leitura), banco adversarial (transações com rollback) e UX (202 capturas).
- **Uma rodada de correção em duas frentes:**
  - FIX-BANCO: migration `20261229000300`, pgTAP 38;
  - FIX-TELAS: telas, E2E e 46 capturas `-depois`.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| C1 | O catálogo BeltFlow só é escrito pela plataforma; o evento da academia só é visto por ela | ✅ | pgTAP 36 e 38; isolamento por UUID conhecido na revisão de banco; E2E da plataforma |
| C2 | Link oficial recusado sem `https://`; aberto com `noopener noreferrer`; nenhuma busca externa | ✅ | CHECK, Zod e `isSafeOfficialUrl` com a mesma regra; teste estático `championships-no-fetch`; E2E |
| C3 | Inscrição única por evento, aluno e categoria; resultado só para inscrição da mesma academia; nada de peso medido | ✅ | Índices únicos normalizados (BD-M1); recusa de kg, quilo e lb com normalização NFKC nos dois lados; pgTAP 36 e 38 |
| C4 | Quadro de medalhas e ficha do aluno batem com os resultados; o portal mostra só os do próprio aluno ou do filho com vínculo conferido | ✅ | pgTAP (soma do quadro, `count(distinct)`, ano, cancelado); E2E do portal com aluno e responsável |
| C5 | Papéis e isolamento | ✅ | Financeiro sem campeonatos (404 e sem SELECT); professor só mexe nos alunos das turmas dele (`can_manage`); espelho SQL e TS (`db-mirror`) |
| G1 | check, `test:db`, sabotagens, mutações, `db lint`, E2E duas vezes | ✅ local / ⏳ CI | seção abaixo |
| G2 | Documentos | ✅ | DATABASE, SECURITY, DATA_INVENTORY, DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY |
| G3 | Três revisões e rodada de correções | ✅ | `REVIEWS_08B.md` |

## Testes executados (verificação final, 20/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` (lint, typecheck, unitários, build) | verde; 3068 unitários em 122 arquivos |
| pgTAP (`npm run test:db`) | 2561 asserções em 39 arquivos, todas passaram (36: 135; 38: 94) |
| Sabotagens (`scripts/pgtap-sabotage.mjs`) | 458 pegas (S348 a S458 da 08b), 0 pendentes, schema intacto |
| Mutações (`scripts/db-mirror-mutations.mjs`) | 238 pegas (M01 a M38 da 08b), nenhuma escapou |
| `supabase db lint` | só o erro interno conhecido `extensions.apply_pg_net_grants` |
| Desempenho (revisão de banco, 558 eventos e 24.851 inscrições) | `list_championships` 6 ms, `medal_board` 4 ms, `student_competitions` 10 ms |
| E2E completo (`next build` + `next start`, banco resetado antes de cada rodada, depois da última mudança de código) | rodada 1: 198 passaram, 15 pulados; rodada 2: 198 passaram, 15 pulados; nenhuma falha |

Os pulados são testes restritos a um tamanho de tela, de propósito.

## O que foi entregue
- **Banco** (migrations `20261229000100` a `000300`):
  - tabelas `championships` (`academy_id` nulo = catálogo), `competition_entries` e `competition_results`, com listas em CHECK nomeado e auditoria no histórico da 06b, com o assunto;
  - 15 funções públicas: listar, ver, salvar e arquivar (academia e plataforma), inscrever, excluir, registrar e limpar resultado, candidatos, inscrições do evento, histórico do aluno, quadro de medalhas e `portal_competitions`;
  - `academy_results_rows` passou a devolver o aluno, e a lista de prova da 08a agora leva à ficha.
- **Telas:**
  - **Campeonatos** (`/app/<slug>/championships`): filtros de UF, organizador, mês e passados (recolhidos em "Filtrar" no celular), o aviso "Datas e regras podem mudar. Confira sempre no site oficial." e "Conferido em" destacado quando a conferência tem mais de 30 dias;
  - **ficha do evento:** link oficial em aba nova; atletas com resultado; inscrição com faixa e matrícula no seletor; depois do início do evento, atletas primeiro;
  - **quadro de medalhas** por ano;
  - **novo e editar evento da academia;**
  - **plataforma:** catálogo em `/platform/championships`;
  - **ficha do aluno:** seção Campeonatos;
  - **portal:** aba Campeonatos, com um cartão por evento.
- **De carona:** os formulários "Novo interessado" e "Agendar aula" da 07b passaram a manter as escolhas depois de um erro (UX-A1).

## Revisões
- **Segurança:** nada crítico nem alto.
  - O médio era o link de evento arquivado, que continuava ativo sem como corrigir; agora some.
  - Seis baixos corrigidos: trava, caracteres invisíveis e peso, financeiro lendo o catálogo, candidatos do professor, exclusão em evento arquivado, data de evento com resultado.
- **Banco adversarial:** isolamento sem falhas e desempenho bom. Quatro médios corrigidos:
  - inscrição duplicada com maiúsculas;
  - evento cancelado depois do resultado ainda dava medalha;
  - data do evento movida para o futuro com resultado;
  - histórico sem "sobre quem".

  Também sete baixos e seis lacunas de teste: três baixos mantidos por decisão (ver abaixo); as lacunas viraram pgTAP e sabotagens.
- **UX:** um alto (o formulário da 07b) e seis médios corrigidos: mensagem técnica, ordem na ficha do evento já começado, nota para o professor, rótulo cortado, filtros no celular, nomes iguais no seletor.

## Evidências visuais
`docs/sprints/sprint-08/captures-08b/`: 202 capturas da revisão e 46 `-depois`, a 1440x900 e 375x812, com os scripts e as observações automáticas.

## Decisões para o fundador confirmar
Estão em `docs/DECISIONS.md`, seção "Sprint 08b". As principais:
- **Catálogo:** só a equipe e a plataforma leem direto. O portal só vê os eventos dos próprios resultados.
- **Professor:** vê todas as inscrições da academia, mas só mexe nas dos alunos das turmas dele.
- **Evento arquivado:** continua no histórico, sem o link oficial.
- **Evento com resultado:** não pode ser cancelado nem adiado; é preciso apagar os resultados antes.
- **Peso sem unidade** ("-76") é aceito como nome de categoria; só peso com unidade é recusado.
- **Prazo de inscrição** é só informativo.
- **Faixa e divisão de idade** são declaradas, não conferidas com o cadastro.
- **Rótulos das divisões de idade:** "Kids", "Infantil", "Juvenil", "Adulto", "Master 1" a "Master 7".

## Riscos e pendências
- **Catálogo vazio em produção:** a equipe BeltFlow precisa cadastrar os eventos reais e conferir as datas. O seed só tem eventos fictícios em domínios `.test`.
- **Texto livre das notas:** pode conter dado de peso ou de saúde. O resíduo está registrado em `docs/SECURITY.md`, e a tela avisa.
- **Status 404:** em `/championships/<evento do catálogo>/edit`, a tela é "não encontrada", mas o status HTTP é 200 por causa do streaming. Só a página sabe se o evento é do catálogo.

## Próximos passos
1. O fundador aprova a 08a e a 08b, confirma as decisões e autoriza o push e os PRs (`feature/sprint-08a-actions` → `develop`, depois `feature/sprint-08b-championships`).
2. Sprint 09 (evolução comercial), depois de um plano aprovado.
