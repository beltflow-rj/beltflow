# Sprint 02 — Plano: alunos, professores, responsáveis e configurações

**Status:** planejamento, aguardando aprovação do fundador. Nenhum código escrito.
**Branch:** `feature/sprint-02-students` (a partir de `develop` + memória).
**Janela do roadmap:** 01–07/01/2027, junto com a Sprint 03 (turmas e frequência).

## 1. Objetivo
Uma academia consegue cadastrar e manter, sem SQL e pelo celular:
- os **alunos**, com status, matrícula e histórico;
- os **responsáveis**, com vínculo verificado com alunos menores;
- os **professores**;
- as **configurações básicas** da academia (fuso horário e contato).

Tudo com isolamento entre academias comprovado por testes. Aceite do roadmap: *"CRUD validado, vínculo verificado, permissões."*

## 2. Fora do escopo (e onde entra)
| Item | Onde |
|---|---|
| Turmas, horários, matrícula em turma, presença | Sprint 03 |
| Sistema de faixas, critérios e graduação | Sprint 04 (aqui só "faixa declarada", ver D-S2-6) |
| Planos, mensalidades, CPF para cobrança | Sprint 05 |
| Portal do aluno e do responsável, login do responsável | Sprint 07 |
| Leads e "interessados" (CRM) | Sprint 07 |
| Importação de planilha de alunos | Proposta: antes do piloto, depois da entrevista (D-S2-8) |

## 3. Modelo de dados (migration nova, versionada)
| Tabela | Campos principais | Observações |
|---|---|---|
| `academy_settings` | `academy_id` (PK), `timezone` (padrão `America/Sao_Paulo`), `phone`, `city`, `state` | 1:1 com a academia, criada junto com ela |
| `students` | `id`, `academy_id`, `profile_id` (nulo até o portal), `full_name`, `birth_date`, `email`, `phone`, `status`, `registration_number`, `enrolled_on`, `declared_belt`, `declared_degree`, `photo_path`, `archived_at` | `unique(academy_id, id)` para chaves compostas; `unique(academy_id, registration_number)` |
| `student_status_events` | `academy_id`, `student_id`, `from_status`, `to_status`, `reason`, `changed_by`, `changed_at` | base da retenção e das coortes (OUTCOMES); nunca editado |
| `student_notes` | `academy_id`, `student_id`, `body`, `author_id`, `created_at` | observações privadas, separadas para o financeiro **não** ler |
| `guardians` | `id`, `academy_id`, `profile_id` (nulo até o portal), `full_name`, `email`, `phone` | `unique(academy_id, id)` |
| `student_guardians` | `academy_id`, `student_id`, `guardian_id`, `relationship`, `is_legal_guardian`, `linked_by`, `linked_at` | **chave composta** `(academy_id, student_id)` e `(academy_id, guardian_id)`: impossível ligar pessoas de academias diferentes, mesmo por ID |
| `instructors` | `id`, `academy_id`, `membership_id` (opcional), `full_name`, `belt_label`, `active` | professor com ou sem login no app |
| `academy_counters` | `academy_id`, `next_registration` | número de matrícula sequencial por academia, sem corrida (lock de linha) |

- **Status do aluno:** `experimental`, `active`, `on_leave` (afastado), `inactive`, `cancelled`. O "interessado" do PRD fica para o CRM (D-S2-3).
- **Mudança de status:** só pela RPC `change_student_status`, que grava o evento.
- **Exclusão:** nunca física pela interface. "Arquivar" preserva o histórico. A exclusão definitiva, por pedido LGPD do titular, terá um fluxo próprio auditado depois.
- **Busca:** por nome sem acento, com as extensões `unaccent` e `pg_trgm` e índice. Listas paginadas no servidor.
- **Foto:** bucket **privado** `student-photos`, caminho `academy_id/student_id`. Políticas de Storage por vínculo com a academia, URL assinada curta, só JPEG/PNG/WebP de até 2 MB (D-S2-7).

## 4. Permissões (proposta, espelhada em SQL e TS com testes)
| Ação | Dono | Admin | Professor | Financeiro |
|---|---|---|---|---|
| Ver lista e ficha do aluno (dados cadastrais) | ✅ | ✅ | ✅ | ✅ (só nome, status, contato e responsáveis) |
| Ver e criar observações privadas | ✅ | ✅ | ✅ | ❌ |
| Cadastrar e editar aluno | ✅ | ✅ | ✅ | ❌ |
| Mudar status (ativar, afastar, cancelar) | ✅ | ✅ | ✅ (exceto cancelar) | ❌ |
| Arquivar aluno | ✅ | ✅ | ❌ | ❌ |
| Cadastrar e editar responsável | ✅ | ✅ | ✅ | ❌ |
| **Vincular e desvincular responsável e aluno** | ✅ | ✅ | ❌ | ❌ |
| Cadastrar e editar professor | ✅ | ✅ | ❌ | ❌ |
| Configurações da academia | ✅ | ✅ | ❌ | ❌ |

- Todas as tabelas com RLS deny-by-default, grants explícitos e escrita sensível por RPC.
- O `academy_id` nunca vem do formulário: sai de `requireAcademy(slug)`.
- Visibilidade do professor (D-S2-1): por enquanto vê todos os alunos da academia. A partir da Sprint 03 ele pode ser limitado às próprias turmas, se você quiser.

## 5. Regras de negócio
1. **Menor de 18 anos** só fica **ativo** com pelo menos um responsável legal vinculado. O banco recusa, e a tela explica o motivo (D-S2-4).
2. Para o menor, o contato principal é o do responsável. Telefone e e-mail do próprio aluno ficam opcionais.
3. A matrícula é gerada automaticamente (0001, 0002…), por academia, e nunca reaproveitada.
4. Mudança de status sempre grava quem mudou, quando e o motivo (opcional).
5. **Minimização (LGPD):** sem CPF, RG, dados médicos, gênero ou endereço do aluno nesta sprint (D-S2-5). A foto é opcional.
6. **Registro de ciência** (D-S2-9): ao cadastrar, a academia confirma que o aluno ou o responsável foi informado do uso dos dados. Grava-se a versão do texto, quem confirmou e quando. O texto final depende da revisão jurídica.

## 6. Telas (mobile primeiro, seguindo a skill `beltflow-brand`)
- **Alunos:** lista com busca, filtro por status e paginação; botão "Cadastrar aluno"; estados de vazio, carregando e erro.
- **Ficha do aluno:**
  - dados, foto, faixa declarada e status (com o botão "Mudar status");
  - responsáveis (vincular, desvincular);
  - observações;
  - histórico (eventos de status e auditoria).
- **Formulários** de aluno e de responsável com React Hook Form e Zod, validados também no servidor. Máscara de telefone BR e data no formato dd/mm/aaaa.
- **Professores:** lista e cadastro, com opção de ligar a um membro da equipe com login.
- **Configurações da academia:** nome, fuso horário, telefone, cidade e UF.
- **Navegação da academia:** Início, Alunos, Professores, Equipe, Configurações (cada item visível conforme o papel).

## 7. Critérios de aceitação
- [ ] Dono e admin cadastram, editam, mudam o status e arquivam alunos. O professor cadastra, edita e muda o status, sem cancelar nem arquivar.
- [ ] O financeiro vê a lista e os contatos, mas **não** lê observações privadas (testado no banco).
- [ ] O número de matrícula é sequencial e único por academia, inclusive com dois cadastros simultâneos.
- [ ] Toda mudança de status gera um evento imutável com autor, data e motivo.
- [ ] Um menor sem responsável legal não pode ficar ativo (banco e interface).
- [ ] O vínculo entre responsável e aluno é impossível entre academias diferentes, mesmo com IDs conhecidos (chave composta e pgTAP).
- [ ] Usuário da academia A não lê nem escreve alunos, responsáveis, professores, observações, fotos ou configurações da academia B (pgTAP e Storage).
- [ ] A foto só é acessível por URL assinada a quem é membro da academia. Tipo e tamanho são validados.
- [ ] A busca por nome ignora acentos ("joao" encontra "João") e a lista pagina no servidor.
- [ ] O fuso horário da academia é configurável e usado na exibição de datas.
- [ ] Formulários com validação em português, erros acessíveis, estados de vazio, carregando e erro, e funcionamento em 375 px.
- [ ] Lint, typecheck, unitários, pgTAP, E2E e build verdes no CI. Revisão de segurança. `DATABASE`, `SECURITY`, `DECISIONS`, `CHANGELOG`, `PROJECT_MEMORY` e relatório da sprint atualizados.

## 8. Testes planejados
- **pgTAP:** negativos entre academias em todas as tabelas novas; matriz de papéis da tabela acima; regra do menor; chave composta; matrícula concorrente; imutabilidade dos eventos; políticas do Storage.
- **Vitest:** schemas (nome, data de nascimento, telefone BR, faixa declarada), cálculo de idade com fuso, permissões em TS.
- **Playwright:**
  - professor cadastra um aluno menor;
  - dono vincula o responsável e ativa;
  - financeiro não vê as observações;
  - busca sem acento;
  - responsivo.
- **Seed sintético:** academia de demonstração com cerca de 30 alunos fictícios para desenvolvimento.

## 9. Ordem de execução
1. Migration com as tabelas, RLS, RPCs e Storage, mais os testes pgTAP. Começa pelos testes negativos.
2. Tipos gerados, DAL e Server Actions com Zod.
3. Telas: alunos, ficha, responsáveis, professores, configurações.
4. Testes E2E, seed sintético, revisão de segurança, documentação e relatório.

## 10. Riscos
- **Prazo:** a janela 01–07/01 cobre as Sprints 02 e 03. Se apertar, foto e professores passam para o começo da Sprint 03, sem afetar o aceite principal.
- **A entrevista com o mestre (D10) ainda não aconteceu.** Lista de status, faixas declaradas e regra do menor podem mudar. Por isso esses pontos ficam configuráveis ou isolados.
- **LGPD de menores:** o texto de ciência e a base legal dependem de revisão jurídica antes de dados reais. Até lá, só dados sintéticos.

## 11. Decisões para o fundador (com recomendação)
| ID | Pergunta | Recomendação |
|---|---|---|
| D-S2-1 | O professor vê todos os alunos ou só os das suas turmas? | **Todos por enquanto**; reavaliar na Sprint 03 |
| D-S2-2 | Quem cadastra alunos? | **Dono, admin e professor**. Financeiro só leitura |
| D-S2-3 | Tirar "interessado" dos status do aluno e deixar para o CRM? | **Sim** |
| D-S2-4 | Menor de 18 só ativo com responsável legal vinculado? | **Sim** |
| D-S2-5 | Sem CPF, RG, dados médicos, gênero e endereço do aluno agora? | **Sim** (minimização; CPF volta no financeiro se for necessário) |
| D-S2-6 | Guardar a faixa e o grau declarados no cadastro (até a Sprint 04)? | **Sim**, porque o piloto precisa cadastrar quem já treina |
| D-S2-7 | Foto do aluno já nesta sprint? | **Sim** (privada, opcional) |
| D-S2-8 | Importação de planilha nesta sprint? | **Não**; antes do piloto, depois da entrevista |
| D-S2-9 | Registro mínimo de ciência de uso dos dados no cadastro? | **Sim**, com texto provisório marcado como pendente de revisão jurídica |
