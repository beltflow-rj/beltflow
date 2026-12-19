# Sprint 07a — Portais do aluno e do responsável: relatório

**Data:** 19/12/2026. **Branch:** `feature/sprint-07a-portals`, a partir da `feature/design-v2` (que fica em cima da 06a), com a 06b mergeada localmente.
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR (ordem: 06a → 06b → design v2 → 07a).
**Plano:** `docs/sprints/SPRINT_07_PLAN.md`, aprovado em 19/12 com as decisões D-S7-0 a D-S7-17 como recomendadas. **O contrato entre as frentes** é `docs/sprints/sprint-07/CONTRACT_07A.md`.

## Objetivo
O aluno adulto e o responsável legal de um aluno menor entram num portal próprio (`/portal`), separado da área da equipe, e veem só o que é deles:
- a faixa e o tempo nela;
- a frequência recente;
- as mensalidades;
- os certificados, em PDF;
- os horários das turmas.

O acesso nasce de um convite da academia, preso ao e-mail do cadastro. Para o responsável, ele depende de uma conferência presencial do vínculo. Nenhum menor de 18 anos tem conta no piloto (D-S7-2).

## Como foi feito
Quatro frentes trabalharam em paralelo seguindo o contrato: banco, app, telas do portal e telas da equipe. O coordenador integrou o trabalho. Depois, também em paralelo:
- **E2E** (`tests/e2e/portal.spec.ts`, `portal-mobile.spec.ts`, `portal-helpers.ts`);
- **revisão de segurança**;
- **revisão adversarial do banco**, com ataques reais em `BEGIN … ROLLBACK`;
- **revisão de UX com capturas**, no computador e no celular.

Vieram em seguida duas rodadas de correção:
- banco e app (migration `20261226000300`);
- UX (12 itens e os ajustes menores).

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| P1 | Acesso próprio. Dão 404: outro aluno, outra academia, slug de outra academia e UUID conhecido | ✅ | pgTAP 29 e 30 (UUID conhecido em todas as RPCs `portal_*`); E2E no computador e no celular |
| P2 | O responsável vê só os filhos menores com vínculo de responsável legal **conferido**. Não vê nada sem conferência, com vínculo comum, depois dos 18 anos, com aluno cancelado ou arquivado, ou depois da troca de e-mail | ✅ | pgTAP com as datas limite (17 anos e 364 dias, 18 anos, 29/02); E2E com um responsável não conferido e um caso de 18 anos criado pelo teste |
| P3 | Menor não ganha conta; o convite usa só o e-mail do cadastro; ninguém confere o próprio vínculo, **nem antes de ligar a conta** | ✅ | pgTAP; sabotagens; E2E (a ficha do menor não oferece convite) |
| P4 | Token de 256 bits guardado só em hash, de uso único, válido por 7 dias, preso ao e-mail confirmado e revogável; revogar corta o acesso na hora; `next` do login sem redirecionamento aberto | ✅ | pgTAP; unitário `safeNextPath`; E2E do aceite completo (cadastro, Mailpit, termos, portal, token reutilizado, revogação) |
| P5 | A conta do portal lê zero linhas em todas as tabelas de `public` e nenhuma RPC da equipe funciona para ela | ✅ | pgTAP; confirmado de novo pela revisão do banco, com ataques |
| P6 | Só o mínimo vai para o navegador | ✅ | pgTAP das chaves exatas; `src/lib/data/portal.ts` escolhe os campos um a um; as duas revisões conferiram |
| P7 | O certificado baixado pelo portal tem o mesmo `sha256` da rota da equipe; cancelado e de outro aluno dão 404 | ✅ | E2E (sha256 e `no-store`) |
| P8 | No celular, a faixa e a mensalidade aparecem sem tocar em nada; o certificado sai em 2 toques | ✅ | E2E no projeto mobile (375 px) |
| P9 | A matriz vale nos dois lados; conferência, convites e revogações ficam auditados; o responsável não aprova nem emite nada para o filho (também o professor que é pai, sem conta ligada) | ✅ | pgTAP, db-mirror, mutações, sabotagens |
| P10 | Isolamento entre academias da equipe | ✅ | pgTAP por UUID conhecido; quem é de fora recebe "não encontrado" |
| G1 | Lint, tipos, unitários, build, pgTAP, `db lint`, mutações, sabotagens, E2E duas vezes no mesmo servidor e as três revisões | ✅ local / ⏳ CI | seções abaixo |

## Testes executados (verificação final, 19/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` | lint ok, tipos ok, **2181 testes unitários** em 88 arquivos, build ok |
| `npm run test:db` | **1666 asserções pgTAP** em 31 arquivos (29: 159; 30, novo, das correções: 56) |
| `npx supabase db lint` | só a função interna do Supabase `extensions.apply_pg_net_grants` (não é nossa) |
| `node scripts/db-mirror-mutations.mjs` | **151 mutações**, 0 escaparam (P01 a P10 do portal) |
| `node scripts/pgtap-sabotage.mjs` | **164 sabotagens**, todas pegas, schema intacto (S107 a S164 da 07a) |
| `npx playwright test`, duas vezes seguidas no mesmo servidor, depois de `db:reset` | **147 passaram e 15 pulados** em cada rodada (162 testes; os pulados são de propósito: specs de um projeto só) |

## O que foi entregue
- **Banco** (migrations `20261226000100` a `000300`):
  - `portal_invitations`;
  - `student_guardians.verified_by/at`;
  - índices únicos de `profile_id`;
  - `private.portal_can_see_student`;
  - RPCs da equipe (convidar, revogar convite, revogar acesso, conferir vínculo), do convite (prévia e aceite com a versão dos termos) e do portal (contextos, início, graduação, frequência, mensalidades, certificados, PDF, horários);
  - `cannot_graduate_self` também para o responsável;
  - seed com `demo.aluno@` e `demo.responsavel@beltflow.test`.
  - Detalhes em `docs/DATABASE.md`.
- **Portal** (`/portal`, `/portal/<academia>/…`):
  - pílulas no topo e o seletor "Acompanhando:" para quem tem mais de um filho;
  - Início com a faixa desenhada, o tempo na faixa e a mensalidade mais próxima, sem botão de pagar;
  - Graduação, Frequência (até 90 dias), Mensalidades, Certificados com PDF e Horários;
  - aviso "Pronto, acesso liberado" depois do aceite;
  - 404 com "Voltar ao portal";
  - "Minha conta" na moldura do portal para quem só tem portal.
- **Convite** (`/invite/portal/<token>`):
  - "Criar conta" como ação principal;
  - termos provisórios em linguagem simples (versão `2026-12-portal-provisorio-2`);
  - aviso e "Sair e entrar com outra conta" quando o e-mail conectado é outro.
- **Equipe:**
  - "Acesso ao portal" na ficha do aluno e na do responsável: convidar mostrando antes o e-mail de destino, copiar o link e a mensagem pronta (com o e-mail mascarado e a validade), revogar;
  - "Confirmar vínculo" com o e-mail inteiro e confirmação em dois passos;
  - filtro "Acesso ao portal" na lista de alunos (convite vencido conta como "sem acesso");
  - "Acompanhado pelo responsável" para o menor;
  - histórico de alterações (06b) no visual v2.

## Revisões
- **Segurança:** 1 achado alto e 2 baixos, todos corrigidos.
  - Alto: um admin sozinho cadastrava a si mesmo como responsável de um menor, conferia o vínculo antes de aceitar o convite e continuava vendo o menor depois de sair da equipe.
  - Baixo: a conferência sobrevivia à revogação.
  - Informativo: o token passa pela URL, como o convite da equipe (ADR-0005), com `no-referrer`.
- **Banco adversarial:** 2 achados médios e 2 baixos, todos corrigidos.
  - O mesmo caminho do próprio vínculo.
  - Depois da troca de e-mail, conferir de novo devolvia o acesso à conta antiga.
  - Os erros revelavam a existência de um id em outra academia.
  - A frequência aceitava qualquer período passado.
  - Também aplicadas as sugestões: certificados de graduação anulada, professor que é pai sem conta, índice para a regra do logo.
- **E2E:** achou o bug do responsável que caía em 404 logo depois de aceitar (corrigido: o aceite vai para `/portal`) e um texto de responsável mostrado ao aluno revogado (corrigido: aviso neutro).
- **UX:** 3 itens altos, 9 médios e 10 baixos, todos feitos (ver acima), exceto o Beltinho duas vezes no Início, que fica para o fundador.

## Evidências visuais
Em `docs/sprints/sprint-07/captures/`, a 1440x900 e a 375x812: as da revisão (sem sufixo) e as depois das correções (`-depois`). O script fica em `capture-ux-depois.mjs`.

## Decisões para o fundador confirmar (`docs/DECISIONS.md`, seção "Sprint 07a")
1. Ninguém confere o próprio vínculo, nem antes de ligar a conta.
2. Quem criou o convite não pode aceitá-lo: um dono que é aluno ou pai precisa ser convidado por outra pessoa.
3. Trocar o e-mail do cadastro desliga a conta.
4. Revogar o acesso do responsável apaga a conferência.
5. O professor que é pai, mesmo sem conta, não aprova nem emite nada para o filho.
6. Quem é de outra academia recebe "não encontrado".
7. A frequência mostra só o período recente.
8. O aceite leva sempre a `/portal`.
9. O Beltinho aparece duas vezes no Início.
10. A mensagem pronta do convite mostra o e-mail **mascarado** (o plano dizia "sem e-mail").
11. A versão dos termos mudou junto com o texto.

## Riscos e pendências
- **Antes de dado real:** os textos jurídicos do portal (termos e aceite) são provisórios e dependem do advogado (D-S7-16).
- **No Supabase de produção:**
  - a confirmação de e-mail tem de ser obrigatória, e a **troca de e-mail também** (a garantia de "e-mail confirmado" depende disso). Entrar no checklist de `docs/DEPLOYMENT.md` quando o projeto existir;
  - o SMTP próprio é necessário para o e-mail de confirmação da conta.
- **Sem e-mail automático:** o convite do portal sai só por link e mensagem copiados pela equipe (seção 4.4 do plano); e-mail automático é integração para decidir depois.
- **Commits intermediários:** alguns commits da rodada de UX não passam nos testes sozinhos; o conjunto final passa.
- **Professor lê os convites:** pela seção 6 do plano, o professor lê os convites da academia (`seePortalAccess`). Não é escalada.

## Próximos passos
1. O fundador aprova e autoriza push e PRs na ordem 06a → 06b → design v2 → 07a.
2. Sprint 07b (site `/a/<slug>` e CRM de interessados): contrato pronto em `docs/sprints/sprint-07/CONTRACT_07B.md`.
