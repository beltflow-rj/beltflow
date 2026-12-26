# Problemas do cadastro (rodada 0)

Capturas em `ensaio/cadastro/telas/`. Caminhos de código a partir de `s18a/`.

## Impede
Nenhum.

## Atrapalha

### 1. Ligar o plano de novo, para dar o desconto, perde o dia do vencimento e volta a data para hoje (app e documento)
- **Passos:** ficha de quem tem desconto → Anular ligação → Ligar a um plano.
- **Vi:** o formulário abre vazio: plano em branco, "Começa em" com 19/12/2026 (hoje) e vencimento em branco. Antes era 01/01/2027 e dia 15. Aconteceu com os 7 alunos.
- **Risco:** esquecer a data faz a cobrança começar em dezembro; esquecer o dia muda o vencimento para o padrão (10) sem aviso. Aqui, 5 dos 7 tinham outro dia. A tela e o `ASSISTED_SETUP.md` (3.5) falam só da data de início, nunca do vencimento.
- **Esperado:** o formulário vir com o plano, a data e o vencimento da ligação anulada; ou poder dar o desconto sem anular. No mínimo, o texto citar o vencimento.
- **Captura:** 65-desconto. **Código:** src/components/finance/student/plan-fields.tsx:68 e 148; subscription-controls.tsx; texto em src/components/import/student-import-flow.tsx:1447 e 1457.

### 2. O mestre não consegue confirmar a faixa do próprio filho, e o documento não avisa (documento)
- **Passos:** Graduações → Conferir faixas, como Raul.
- **Vi:** "É o seu registro ou o de um filho. Outra pessoa autorizada confirma." Sobra 1 aluno na lista. A regra está certa; falta o caminho.
- **O que resolveu:** Lia aceitou o convite, o mestre ligou a ficha dela ao acesso, ligou "Aprova graduações" em Equipe, e ela confirmou. Sem outro professor autorizado, a faixa do filho fica parada.
- **Esperado:** `ASSISTED_SETUP.md` (3.6 e 4) e `PILOT_TRAINING.md` (1.6) dizerem isso, e a folha da conversa perguntar quem confirma a do filho.
- **Captura:** 71-faixas-fim, 88-lia-aprova. **Código:** src/lib/graduation/starting-belts.ts:215.

### 3. "Mãe" cadastrada pela ficha não vira responsável legal (app)
- **Passos:** ficha do Heitor → Cadastrar novo responsável → parentesco "Mãe" → Cadastrar e vincular, sem tocar na caixa "É responsável legal".
- **Vi:** salva, mas o aviso continua "Menor de 18 anos sem responsável legal... vincule o responsável legal", como se nada tivesse sido feito, e "Ativo" segue bloqueado. A caixa que falta fica escondida em "Mudar parentesco". Repetiu ao ligar a Vera ao Pedro. Na planilha, "Mãe" já conta como legal.
- **Esperado:** a caixa vir marcada para mãe, pai e responsável legal, ou o aviso dizer "Luciana está ligada, mas sem a marca de responsável legal".
- **Captura:** 48-heitor-sem-caixa, 49-mudar-parentesco. **Código:** src/app/app/[academySlug]/students/[studentId]/guardians-section.tsx, por volta da linha 313.

### 4. Pai e mãe com o mesmo e-mail: a mãe fica como "pai" (app)
- **Passos:** irmãos, um com o pai e outro com a mãe, os dois com o mesmo e-mail.
- **Vi na prévia:** "Responsável: Vera Bastos Lemos (pai)". O app troca o nome, mas mantém o parentesco da linha do Paulo. Pelo código, grava assim. **Não gravei:** corrigi a planilha antes, como a tela manda.
- **Esperado:** não herdar o parentesco de outra pessoa, ou avisar na mesma linha.
- **Captura:** 33-filtro-Comaviso4. **Código:** src/lib/import/guardians.ts:407 e supabase/migrations/20270101001100_import_classes_plans.sql:543.

## Pequeno

5. **O mestre responde de novo todas as turmas ao mandar a mesma planilha.** 8 nomes, 12 escolhas, e só 1 aluno ganhou turma. As respostas da primeira pessoa não ficam. Captura 64-mestre-4-turmas.
6. **Coluna "Último grau" não liga sozinha e a tela pula a etapa 2.** Só na prévia aparece, no meio das colunas não usadas. Quem não notar importa sem as datas (dá para reenviar depois: a tela diz que elas entram se faltam na ficha; não testei). É escolha registrada no código (src/lib/import/students.ts, campo degree_since); uma pergunta própria resolveria.
7. **Nome em maiúsculas entra em maiúsculas.** 5 alunos (ARTHUR CARDOSO PINTO...). Vai para a chamada e, pelo mesmo campo, para o certificado (não emiti nenhum). A prévia não avisa.
8. **Turma "Todas as idades, 5 a 12 anos".** Quem não mexe em "Público" fica com uma frase que se contradiz, também na página pública (Juvenil e Feminino). Não há opção para jovens. Captura 74-site-publico.
9. **"Oss, mestre Caio!"** para professor faixa-marrom, e "mestre Lia". No Jiu-Jitsu, mestre é outra coisa. src/app/app/[academySlug]/home-highlight.ts:42.
10. **Telefone com e sem +55 misturado.** 10 alunos aparecem como "+55 (21)" e os outros como "(21)". O número está certo.
11. **51 de 90 "prontos para avaliação" no primeiro dia.** Acontece quando falta a data do último grau: conta desde a entrada na faixa. Depende dos meus dados, mas uma lista real também terá datas faltando. Vale avisar o mestre.

## Onde o documento não bate ou falta
- `ASSISTED_SETUP.md` não cita **Colocar em piloto** (está em CLOUD_RUNBOOK 6.5b e PILOT_TRAINING). Sem isso, a academia fica "Em teste", no plano de 50 alunos.
- 2.4 não lembra de escolher o **Público** da turma.
- 2.5 não diz que corrigir a lista toma tempo e pede perguntas ao mestre: aqui, 11 linhas com erro em 92.
- 2.5 não ensina o caminho do **menor sem responsável** (vincular, marcar a caixa, mudar para Ativo); ele está só no PILOT_TRAINING, e sem a caixa.
- 3.5 não cita o vencimento (problema 1); 3.6 não cita o filho do mestre (problema 2).
- Convites da equipe e a ligação das fichas dos outros professores não têm passo no roteiro, só uma frase em 3.1.
- Mensagem ao mestre: pedir **celular com DDD**, um só por célula, e **ano com quatro dígitos**. Foram 7 dos 11 erros, contando as datas de faixa só com mês ou ano.

## Erros dos meus scripts (não são do app)
Procurei "Criar academia" na tela errada; esqueci o Público das turmas; não confirmei o "Ligar" da Lia; uma busca de campo errada parou no 7º desconto. Todos refeitos pelas telas.
