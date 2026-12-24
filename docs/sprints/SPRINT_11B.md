# Sprint 11b — Desfazer uma importação

> 24/12/2026. Plano aprovado pelo fundador: `docs/sprints/SPRINT_11_PLAN.md`. Migration `20270101001500_undo_student_import.sql`.

## O que entrou
Depois de importar, **Desfazer a importação**; e, em Alunos → Importar planilha, **Desfazer uma importação recente**. Dono e administrador, em até 7 dias. A tela mostra quem sai, quem fica e por quê; nada é apagado antes de confirmar, e só sai quem estava na lista.

**Fica** quem tem presença ou falta, mensalidade, faixa confirmada, foto, convite ou conta do portal, campeonato, observação, contato feito pela equipe, origem em interessado, ou qualquer mudança feita por uma pessoa: ficha, situação, responsável, turma ou plano ligado à mão. Quem alguém está usando no mesmo instante também fica.

**Sai junto:** a turma e o plano que vieram de planilha, os avisos que o sistema abriu sozinho e o responsável nascido numa planilha que ficou sem nenhum aluno. O número de matrícula não é reaproveitado.

## Diferenças do plano
- **Sem tabela nova.** A importação grava tudo num instante só, e o evento de nascimento diz "Importação de planilha": isso identifica os alunos, inclusive os de importações antigas.
- **Turma e plano ligados à mão prendem.** O plano não dizia; a revisão mostrou que o administrador apagaria planos lançados pelo financeiro.

## Verificação
- Banco: 4.646 asserções em 66 arquivos, sem falha; 47 só desta função. 46 sabotagens novas, todas pegas.
- Duas conexões ao mesmo tempo: a presença marcada durante o desfazer não se perde, e nada trava.
- 1.000 alunos com turma e responsável: 0,2 s (o limite é 8 s).
- 5.066 unitários, 284 mutações, lint, tipos e build. Jornada completa no computador e no celular simulado: importar, usar um aluno, desfazer, importar de novo, Histórico, outra academia, professor e financeiro.
- **Revisão separada, só de leitura:** 1 achado alto e 4 médios, corrigidos. Dos baixos, ficou um: um impasse raro com matrícula de data passada no mesmo instante; o banco recusa uma das duas ações, e nada se corrompe.

## LGPD
O Histórico guarda a cópia de quem saiu, como em toda exclusão. Como a ficha some, o roteiro de exclusão a pedido não a acharia mais: ganhou o passo 6 (`supabase/production/03_erase_student.sql` e `docs/OPERATIONS.md`, seção 8).

## O que não foi provado
Na nuvem e em aparelhos de verdade. Capturas em `docs/sprints/sprint-11/captures-11b/`, feitas antes de o título depois de desfazer virar "Ninguém mais para sair".
