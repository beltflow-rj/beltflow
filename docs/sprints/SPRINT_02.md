# Sprint 02 — Alunos, responsáveis, professores e configurações: relatório
**Data:** 18/12/2026. **Branch:** `feature/sprint-02-students`, publicada, com o PR #4 para `develop`. **Status:** concluída e verificada localmente, em revisão no PR #4. As decisões aguardam a confirmação do fundador.

## Objetivo
Uma academia cadastra e mantém, sem SQL e pelo celular, os alunos (status, matrícula e histórico), os responsáveis (com vínculo verificado), os professores e as configurações básicas. Tudo com isolamento entre academias comprovado por testes. Plano aprovado: `docs/sprints/SPRINT_02_PLAN.md`.

## Critérios de aceitação
| Critério do plano | Status | Evidência |
|---|---|---|
| Dono e admin cadastram, editam, mudam o status e arquivam. O professor cadastra, edita e muda o status, sem cancelar nem arquivar | ✅ | pgTAP `07_students_roles`; unit `students-permissions`; E2E `students.spec.ts` (professor cadastra; dono arquiva e desarquiva) |
| O financeiro vê a lista e os contatos, mas não lê observações privadas | ✅ | pgTAP `07` (policy); E2E "financeiro vê a ficha sem observações, sem foto e sem ações de edição" |
| Matrícula sequencial e única por academia, inclusive em cadastros simultâneos | ✅ | `academy_counters` com lock de linha (`UPDATE ... RETURNING` serializa); pgTAP `08` (sequência, independência entre academias, tentativa recusada não consome número) |
| Toda mudança de status gera evento imutável com autor, data e motivo | ✅ | pgTAP `08` (imutável até para superusuário); E2E (histórico "Experimental para Ativo" com motivo) |
| Menor sem responsável legal não fica ativo (banco e interface) | ✅ | pgTAP `08` e `10`; E2E (opção "Ativo" desabilitada; ativa depois do vínculo; único responsável legal sem botão de desvincular) |
| Vínculo responsável–aluno impossível entre academias, mesmo com IDs conhecidos | ✅ | FKs compostas; pgTAP `06`, `08` e `10` |
| A academia A não lê nem escreve dados da B (alunos, responsáveis, professores, observações, fotos, configurações) | ✅ | pgTAP `06_students_isolation` e `09_student_photos` |
| Foto só por URL assinada a membros; tipo e tamanho validados | ✅ | Bucket privado e policies (pgTAP `09`); URL assinada de 5 min; tipo, tamanho e **assinatura do arquivo** checados no servidor (unit `detectImageType`); E2E (envio pelo dono, financeiro sem foto) |
| Busca ignora acentos e a lista pagina no servidor | ✅ | `unaccent` + trigram; E2E ("joao" encontra "João"; matrícula "0007") |
| Fuso da academia configurável e usado nas datas | ✅ | Configurações (E2E); `formatDateTimeBR` e `todayIn` no fuso da academia (unit) |
| Formulários com validação em português, erros acessíveis, estados de vazio, carregando e erro, e 375 px | ✅ | unit `students-validations` (todos os schemas contra os CHECKs do banco); E2E `responsive.spec.ts` (9 telas da academia em 375 px); capturas abaixo |
| Lint, typecheck, unitários, pgTAP, E2E e build verdes no CI; revisão de segurança; documentação | ✅ local / ⏳ CI | Tudo verde localmente (números abaixo). O CI só roda depois do push, que depende da autorização do fundador |

## Testes executados (resultado final, 18/12/2026)
- `npm run lint`: 0 problemas. `npm run typecheck`: ok. `npm run build`: ok (23 rotas, 7 novas na academia).
- `npx vitest run`: **451/451** em 7 arquivos (44 da Sprint 01 + 407 da Sprint 02). Cobrem:
  - domínio (idade, fuso, faixas, telefone, máscara, caminho de retorno, assinatura de imagem);
  - todos os schemas contra os CHECKs do banco;
  - a matriz `can.*` e as transições de status por papel;
  - a regravação da foto;
  - `db-mirror`, que reconstrói o estado final de todas as migrations e confere enums, fusos, UFs, papéis das RPCs, policies, CHECKs e as traduções de todo erro lançado.
- `npm run test:db`: **190/190** asserções pgTAP em 12 arquivos (56 da Sprint 01 + 134 da Sprint 02), também depois de um `db:reset` limpo.
- `npm run test:e2e`: **18/18** (desktop e celular). Fluxos por papel:
  - professor cadastra um menor;
  - dono vincula o responsável, ativa o aluno e envia a foto;
  - edição do responsável com retorno à ficha;
  - financeiro sem observações, foto, motivos ou edição;
  - arquivar e desarquivar;
  - busca sem acento e por matrícula;
  - página fora do intervalo;
  - professores;
  - configurações;
  - 9 telas da academia em 375 px.
- **Sabotagens comprovadas** (sempre em transação descartada):
  - sem a checagem de papel em `create_and_link_guardian`, 4 das 14 asserções do arquivo 10 falham;
  - com as cinco proteções do endurecimento desfeitas, 33 das 60 asserções do arquivo 11 falham;
  - alterando 7 pontos de uma cópia da migration, o `db-mirror` acusa os 7.
- `supabase db lint` (public, private): sem erros. `npm audit --omit=dev`: 0 vulnerabilidades.

## O que foi entregue
- **Telas:**
  - **Início:** card "Alunos ativos" com os experimentais e o atalho "Cadastrar aluno".
  - **Alunos:** busca sem acento, filtros, paginação e arquivados.
  - **Cadastro e edição do aluno:** React Hook Form, aviso de menor, faixa e grau, ciência de uso dos dados.
  - **Ficha do aluno:**
    - foto e dados;
    - status, com motivo e sem pré-seleção;
    - arquivar;
    - responsáveis: vincular, cadastrar e vincular, editar, desvincular, com a trava do único responsável legal;
    - observações privadas;
    - histórico;
    - registro de ciência.
  - **Edição do responsável:** retorno seguro à ficha.
  - **Professores:** lista, cadastro, edição e ligação ao acesso da equipe.
  - **Configurações:** nome, fuso, telefone, cidade e UF.
- **Banco:** migrations `20261219000100` (modelo, RLS, RPCs, Storage), `20261219000200` (cadastrar e vincular atômico) e `20261219000300` (endurecimento da revisão de segurança).
- **Componentes:** `PhoneField` (máscara BR), `TextareaField`, `Textarea` e `NativeSelect` no padrão dos campos; menu do celular numa linha, com a seção atual marcada.
- **Marca:** identidade v3 (Tatame azul, Manrope), status sempre com ícone e texto, faixas com contorno, sem os sinais de design genérico, claro e escuro.

## Evidências visuais
Capturas do build de produção com os dados fictícios do seed e dos testes, em `docs/sprints/sprint-02/`:
- `d03-ficha-dono.png`: ficha completa vista pelo dono (desktop).
- `m02-ficha-dono.png` e `m01-alunos.png`: ficha e lista em 375 px.
- `d07-ficha-financeiro.png`: a mesma ficha vista pelo financeiro (sem foto, observações, motivos ou edição).
- `d08-ficha-professor-escuro.png`: visão do professor, no modo escuro.
- `d04-cadastro-menor.png`, `d05-professores.png`, `d06-configuracoes.png`.

## Revisão de segurança
Feita em 4 lentes (autorização e isolamento; entradas, upload e web; privacidade e LGPD; regras e concorrência), com sondas reais no app e no banco locais e um verificador adversarial por lente. Detalhes em `docs/SECURITY.md`; decisões em `docs/DECISIONS.md`.
- **1 médio:** open redirect no `next` do login (código da Sprint 01). **Corrigido.**
- **Baixos e informativos, corrigidos:**
  - motivo do status visível ao financeiro;
  - caminho da foto aceitava `..` e objetos inexistentes;
  - sobrescrita da foto direto no Storage;
  - fotos órfãs;
  - EXIF mantido quando o navegador era pulado;
  - foto de menor sem responsável legal;
  - injeção em `mailto:`;
  - versão de ciência em texto livre;
  - grau sem faixa e matrícula antes do nascimento;
  - professor ligado a acesso do financeiro;
  - responsável legal marcado por padrão;
  - diretório de responsáveis enviado à página;
  - página fora do intervalo;
  - telefones sintéticos possivelmente reais.
- **Verificação das correções:** as 14 decisões foram verificadas de novo de forma adversarial e todas se sustentam.
- **Riscos aceitos e documentados:** diferença entre "sem permissão" e "não encontrado" para UUID de outra academia; cascata ao excluir aluno pelo Studio; dados pessoais em `audit_logs`; nome do aluno na URL da busca; `create_guardian` aberto ao professor.

## Problemas encontrados e como foram resolvidos
1. **Aviso do React Compiler com `watch()` do React Hook Form:** trocado por `useWatch` e `getValues`.
2. **Server Action aceita só 1 MB:** a foto passou a ser reduzida no navegador e regravada no servidor, com limite de 900 KB e o corpo no padrão de 1 MB (ADR-0009).
3. **O Zod aceitava datas impossíveis** (o JavaScript "rola" 30/02), além de nascimento antes de 1900, cidade com 1 letra e mensagens em inglês: corrigido, com testes.
4. **"Salvando…" nunca aparecia** no formulário com React Hook Form (envio após validação assíncrona): passou a usar o `isPending` do `useActionState`.
5. **`<select>` nativo voltava à opção inicial depois de um erro** (o React 19 reseta o formulário): `key` derivada do valor.
6. **Cadastrar e vincular responsável em duas chamadas deixava órfãos:** RPC atômica.
7. **Botões fadados ao erro** (desvincular o único responsável legal; status pré-marcado): escondidos ou trocados por explicação.
8. **Menu do celular quebrava em 3 a 4 linhas; o botão de arquivo aparecia em inglês:** menu com rolagem lateral; botão próprio "Escolher foto".
9. **Itens da revisão de segurança:** ver a seção anterior.

## Decisões para o fundador confirmar
Estão em `docs/DECISIONS.md`, nas seções "Decisões de implementação da Sprint 02" e "Decisões da revisão de segurança da Sprint 02". As principais:
- formulário de responsável sem React Hook Form (regra do `CLAUDE.md`), mas com a máscara de telefone pedida;
- foto de menor só com responsável legal;
- motivo do status só para a equipe;
- "Responsável legal" desmarcado por padrão;
- status sem pré-seleção;
- `create_guardian` continua aberto ao professor.

## Riscos e pendências
- **CI da Sprint 02:** passou no PR #4, no commit `a936afd`, nos jobs `app` e `database`. O job de banco aplica as 4 migrations do zero.
- **Check da Vercel:** falha no PR #4. A causa provável é a falta das variáveis públicas do Supabase no projeto da Vercel ligado ao repositório; localmente, um build sem elas falha. Os logs da Vercel não foram lidos. Detalhes em `docs/DEPLOYMENT.md`.
- **Orientação de fotos de retrato:** a regravação no servidor aplica o EXIF, mas falta testar em aparelho real (Android e iOS).
- **Entrevista com o mestre (D10):** pode mudar status, faixas e a regra do menor.
- **Revisão jurídica:** texto de ciência (provisório), autorização de imagem de menores e exclusão a pedido do titular (fluxo auditado futuro).
- **Pendências do piloto:** CSP, rate limiting (inclui o envio de foto), SMTP próprio e repositório privado antes de dados reais.
- **Débito técnico pequeno:**
  - cabeçalho, link de voltar e avisos repetidos em cada página, à espera de componentes comuns (`PageHeader`, `BackLink`, `Callout`);
  - a ficha carrega até 50 eventos e 50 observações, sem "ver mais";
  - uma asserção pgTAP depende do schema interno do Storage local.

## Próximos passos
1. **Fundador:** revisar as decisões marcadas para confirmação e testar no celular (ver a seção 3 da memória do projeto para subir o ambiente).
2. **Fundador:** autorizar o push da branch e o PR para `develop`. O CI roda nesse momento.
3. **Sprint 03 (turmas e frequência):** reavaliar a D-S2-1 (professor ver só os próprios alunos) e criar os componentes comuns de página.
