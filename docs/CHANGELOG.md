# Changelog

## 29/12/2026 — Vence em breve na virada do mês
### Corrigido
- **Financeiro:** num mês ainda sem nenhuma mensalidade, os filtros sumiam, e com eles o "Vence em breve", mesmo com o que vence nos dias seguintes, já no mês que vem.

## 29/12/2026 — Página "em construção" no domínio
> `ops/coming-soon/README.md`. Fora do app: repositório `beltflow-rj/beltflow-site`.
### Adicionado
- **`beltflowjj.com.br`** abre a página da BeltFlow, com o aviso de que está em construção e o botão do WhatsApp.

## Não lançado — Rápido também depois de um ano
> 28/12/2026. Medidas: `docs/research/YEAR_SPEED_28_12_2026.md`.
### Corrigido
- **No Safari, com resposta muito rápida,** a mensagem de erro de um formulário não recebia o foco do teclado.
- **Convidar para o portal:** quem tocava em "Conferiu por engano?" logo depois de criar o convite via a pergunta abrir e se fechar sozinha.
- **Visão geral e Sua semana** ficavam mais lentas a cada mês de aulas, até 2 segundos com um ano. Agora, 0,3.

## Não lançado — Pronto para o domínio próprio
> 28/12/2026. Roteiro: `docs/CLOUD_RUNBOOK.md`, seção 12.
### Adicionado
- **O endereço antigo leva ao novo,** na mesma página. Só liga quando o site passar para o domínio próprio.

## Não lançado — Financeiro logo depois da planilha
> 27/12/2026. Medidas: `docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md`.
### Corrigido
- **Visão geral e Frequência também demoravam** nesse primeiro minuto: de 2 a 2,6 segundos para 0,2 a 0,3, com 500 alunos.
- **Numa academia grande, o Financeiro podia dar erro no primeiro minuto depois da importação.** Contar as mensalidades ficou de 30 a 50 vezes mais rápido, sem mudar o que aparece.

## Não lançado — Segundo ensaio do dia da subida
> 27/12/2026. Resultado: `docs/sprints/SPRINT_10B.md`.
### Corrigido
- **Roteiro da subida:** faltava preencher o contato de suporte, que nasce vazio na produção (passo 6.3b).
- **Testes no navegador:** as variáveis de ambiente valem mais que o `.env.local`, e os testes ficam na pilha escolhida.

## Não lançado — Valores inteiros na mesma linha
> 26 e 27/12/2026.
### Corrigido
- **Em celular muito estreito (320 px),** o mesmo acontecia no resumo do Financeiro, no Caixa, na ficha, no portal, em Receber, no histórico de alterações e no da assinatura, no Super Admin.
- **No celular, "R$" ficava numa linha e o número na outra** no Caixa (registrados com data de outro dia), nas mensalidades com desconto e nos Resultados, inadimplência.

## Não lançado — Conserto na chamada
> 26/12/2026.
### Corrigido
- **Outra conta no mesmo aparelho, com a chamada aberta:** o aviso "Outra conta entrou neste aparelho" sumia se a página se atualizasse logo depois, e a tela mandava esperar o sinal por até 45 segundos. Nada era gravado no nome errado.

## Não lançado — Sprint 21a: saber do erro antes do mestre
> 26/12/2026. Relatório: `docs/sprints/SPRINT_21.md`.
### Adicionado
- **E-mail quando o sistema dá erro,** à equipe BeltFlow: academia, tela, tipo e código, sem repetir o mesmo erro. Sai mesmo com o banco fora do ar, e inclui gravação recusada e parte de página que não abriu.
- **E-mail quando alguém escreve no Fale com a BeltFlow,** sem o texto, um por academia e por hora.
- **O vigia** (`ops/uptime`), para rodar noutro repositório: confere de fora o app e o banco a cada 15 minutos.

## Não lançado — Sprints 20b e 20c: avisos no celular e recado para o aluno (telas)
> 26/12/2026. Relatório: `docs/sprints/SPRINT_20.md`. Escolhas A36 a A49 em `docs/DECISIONS.md`.
### Adicionado
- **Ligar os avisos,** no Início do portal e na Visão geral de quem dá baixa, só no aplicativo instalado. O celular só pergunta depois do toque.
- **Avisos no celular:** cada pessoa escolhe quais quer, liga e desliga o aparelho em que está e religa o e-mail. No fim do portal e em Minha conta.
- **Configurações, Avisos no celular:** a academia liga e desliga cada um, lê o que aparece na tela bloqueada e vê quem ainda não recebe.
- **Quem atrasou:** um cartão por aluno, com o mês, quanto falta, há quantos dias, o WhatsApp pronto e Receber. Também para o professor liberado.
- **Recado para o aluno,** na ficha: quem vai ler, escrever, os enviados e retirar. No portal, em Recados e no Início, por filho.
### Mudou
- **Só o WhatsApp não sai sozinho:** os textos que prometiam que nada saía foram corrigidos no app, nos guias e no treinamento.
- **Equipe, Registra pagamentos:** o texto diz que o professor passa a ver quem atrasou na academia inteira.
- **Termos do portal:** versão provisória 5, com o que os avisos guardam e por onde passam.
- **Observações** da ficha viraram **Observações da equipe**, com "O aluno nunca vê".
- **Sair** desliga os avisos daquele aparelho. **Entrar com outra conta** também desliga os da anterior.
- **Recado para o aluno:** só lê quem estava em "Quem vai ler" na hora do envio.
- **Avisos no celular:** a lista dos aparelhos da pessoa, com Desligar.

## Não lançado — Sprints 20b e 20c: avisos no celular e recado para o aluno (banco e envio)
> 26/12/2026. Contrato: `docs/sprints/sprint-20/CONTRACT_20B.md`. Migrations `20270101002800` e `20270101002900`. **Sem as chaves, tudo fica desligado.**
### Adicionado
- **Avisos no celular:** quem atrasou (para quem dá baixa), mensalidade perto de vencer ou em atraso, dia sem aula, recado do Mural, grau ou faixa nova e recado para o aluno. O banco decide quem recebe na hora de enviar.
- **E-mail de reserva** para mensalidade e dia sem aula, com "Parar de receber" sem login.
- **Recado para o aluno,** separado das observações da equipe, com um arquivo a mais na exportação (`recados-para-alunos.csv`).
- **Quem atrasou:** a lista com o contato certo, também para o professor com "Registra pagamentos".
- `scripts/generate-vapid-keys.mjs`, `supabase/production/07_notices.sql` e a seção 6b de `docs/CLOUD_RUNBOOK.md`.

## Não lançado — Sprint 19: consertos do segundo ensaio
> 26/12/2026. Relatório: `docs/sprints/SPRINT_19.md`. Sem migration.
### Corrigido
- **Ainda não vieram:** quem veio da planilha, ou tem mais de 30 dias de matrícula, recebe "Sentimos a sua falta", e não o convite do primeiro treino.
- **Registrar pagamento numa lista filtrada:** a linha sumia sem aviso. Agora fica no lugar dela "Pagamento registrado", com o nome, o mês e o valor.
- **Receber:** "100.5" dizia "maior que zero". Agora diz como escrever o valor.
- **Portal:** com um filho em dia e o irmão em aberto, o total vem com o telefone da academia.
### Adicionado
- **Vence em breve e Ainda não vieram:** "Aberto hoje às 10:32" depois de abrir o WhatsApp, só naquele aparelho, por 24 horas.
- **Dias sem aula:** desfazer explica como voltar só alguns dias, e as datas antigas voltam ao formulário.
- **Sua semana:** diz a quantas aulas cada um faltou, e as aulas canceladas uma a uma aparecem.
### Documentos
- Guia do financeiro: depois de estornar num mês fechado, baixar a planilha de novo.

## Não lançado — Sprint 19c: correções da revisão de segurança
> 26/12/2026. Escolhas PG20 a PG27 em `docs/DECISIONS.md`. Na própria migration `20270101002600`, que ainda não saiu daqui.
### Corrigido
- **Limite de buscas:** valia só pela tela. Pela API, dava para ver quanto alguém deve sem contar.
- **A própria mensalidade:** o professor trocava o e-mail da ficha e dava baixa. Valia também para a faixa e o certificado.
- **Nome trocado:** o professor aparecia como o dono no Caixa. Agora vem o papel, e a troca fica no Histórico.
- **Quem saiu da equipe** continua com nome no Caixa, na planilha, na ficha e no recibo.
- **Quanto falta,** depois de registrar, vem do banco.
- **Tela aberta de um dia para o outro:** "Hoje" não grava mais com a data de ontem.
- **Marca desligada** com o envio na fila: não entra.
### Adicionado
- **Caixa de hoje:** o que foi registrado hoje com data de outro dia, com o link.
- **Histórico:** quem chegou ao limite de buscas e quem mudou o próprio nome.

## Não lançado — Sprint 19c: professor que dá baixa em pagamentos (telas)
> 26/12/2026. Relatório: `docs/sprints/SPRINT_19.md`. Escolhas PG11 a PG19 em `docs/DECISIONS.md`. Sem migration nova.
### Adicionado
- **Equipe → Quem registra pagamentos:** o dono liga e desliga por professor, e lê antes o que ele passa a ver e o que não vê. A lista da equipe mostra quem está liberado.
- **Receber,** no menu, na Visão geral e na ficha do aluno, só para o professor liberado: busca, confere, registra e dá o recibo.
- **Recebi hoje:** o que ele mesmo registrou, com o total de cada forma, até 7 dias atrás.
- **Caixa:** o total de cada pessoa que registrou, quando foi mais de uma.
### Mudou
- **Trocar o papel** de um professor liberado avisa que a marca é desligada.
### Documentos
- Guias do professor e do mestre, treinamento e roteiro de testes.

## Não lançado — Sprint 19c: professor que dá baixa em pagamentos (banco)
> 26/12/2026. Contrato: `docs/sprints/sprint-19/CONTRACT_19C.md`. Migration `20270101002600`.
### Adicionado
- **Registra pagamentos:** o dono libera por professor. Ele busca o aluno, vê o que falta pagar, registra e dá o recibo.
- **Recebi hoje:** só o que a própria pessoa registrou, com o estornado à parte.
### Mudou
- **Aprova graduações** e **Registra pagamentos** são independentes: ligar uma não mexe na outra.

## Não lançado — Sprint 19b: os dias da academia (telas)
> 26/12/2026. Relatório: `docs/sprints/SPRINT_19.md`. Escolhas Z9 a Z20 em `docs/DECISIONS.md`. Sem migration.
### Adicionado
- **Dias sem aula:** registrar de um dia a outro, com a conta das aulas que saem, o recado do Mural já escrito e desfazer.
- **Ausência combinada** na ficha e na resposta do aviso de sumiço. Aparece na turma e na chamada.
- **Sua semana:** a tela da conversa semanal e o cartão na Visão geral. A do professor não tem dinheiro.
- **Abrir WhatsApp** em "Ainda não vieram" e em quem faltou a todas.
- **Experimental hoje**, na chamada, com o nome e a idade.
- **Portal:** até quando não há aula e o telefone da academia.
### Mudou
- **Agenda, Frequência, destaque e Aulas sem chamada** não pedem chamada em dia sem aula. Abrir uma nesse dia avisa antes.
- **Interessados** pede a turma ao agendar a experimental.
- **Convite com a conta errada:** a tela diz e oferece sair, antes de a pessoa tentar aceitar.
- **A mensagem do aviso de sumiço** não conta os dias que não tiveram aula.
### Corrigido na revisão independente
- **Ausência combinada** acaba quando o aluno treina de novo, e a ficha diz quando ele voltou. Tirar uma já vencida não deixa mais dois avisos.
- **Desfazer dias sem aula** diz quais continuam parados por outro registro.
- **Portal:** com recessos seguidos, acha o próximo treino depois do último.
- **Agendar experimental** num dia sem aula avisa.

## Não lançado — Sprint 19b: os dias da academia (banco)
> 26/12/2026. Contrato: `docs/sprints/sprint-19/CONTRACT.md`. Migrations `20270101002200` a `20270101002500`. As telas vêm depois.
### Adicionado
- **Dias sem aula** e **ausência combinada**, com as funções, as permissões e o Histórico.
- **Aula experimental do dia** para o professor: só o nome e a idade.
- **Portal:** o telefone da academia, para a família saber com quem falar para pagar.
- **Convite:** a prévia diz se a conta conectada é outra, sem mostrar o e-mail do convite.
- **Quem faltou a todas** as aulas do período e **Ainda não vieram** por função.
- Dois arquivos na exportação: `dias-sem-aula.csv` e `ausencias-combinadas.csv`.
### Mudou
- **O professor mexe na chamada até 72 horas** depois do fim da aula (eram 48).
- **O aviso de sumiço** não conta os dias sem aula nem os da ausência combinada.
- **O portal** não anuncia treino em dia sem aula.
- **Novas matrículas** não conta a ficha repetida, arquivada em até 7 dias depois do cadastro, nem quem saiu e voltou no mesmo dia; a retenção também não conta a repetida como saída.
- **Scripts do banco:** cada branch pode ter o seu molde (`BF_TEMPLATE`, `node scripts/db-clones.mjs branch-template`).

## Não lançado — Sprint 20a: o aplicativo da academia
> 26/12/2026. Relatório: `docs/sprints/SPRINT_20.md`. Escolhas A10 a A17 em `docs/DECISIONS.md`. Migration `20270101002700`.
### Adicionado
- **Cada academia vira um aplicativo no celular,** sem loja, com o nome, o ícone e a cor dela. Sem aparência própria, vale a da BeltFlow, com tudo igual.
- **Plataforma, Aplicativo:** pedido de material pronto, nome curto, cor, logo, prévia com o corte de cada celular e o que falta. **O dono aprova** antes de valer.
- **Página "Baixe o aplicativo"** (`/a/<academia>/aplicativo`): reconhece o aparelho, mostra os passos e o botão Instalar quando o navegador deixa. Folha A4 com QR Code para o mural.
- **Alunos, Convidar para o portal, Aplicativo da academia:** link, mensagem para o grupo, WhatsApp, QR Code e o link da equipe.
- **Pelo ícone,** a equipe cai no painel, o aluno e o responsável no portal, e quem é os dois escolhe.
- **Tela "Sem internet"** no aplicativo instalado. Nada fica guardado no aparelho.
- **"Feito com BeltFlow"** no rodapé do portal.
### Mudou
- O navegador não oferece mais instalar a BeltFlow geral, só o aplicativo de uma academia.
- A política de segurança das páginas diz de onde vêm o manifest e o service worker: só do próprio site.
### Corrigido na revisão (26/12/2026)
- **Dentro do Instagram ou do WhatsApp no iPhone,** a página mostra os passos do iPhone e manda abrir no Safari. O aviso continua ao trocar de aba. iPad e navegador da Samsung têm os textos deles.
- **Abrir Alunos** voltou a fazer 5 consultas ao banco; o ícone e o nome da academia tinham levado a 25.
- **O ícone de uma academia, com a conta de outra pessoa aberta,** diz "Esta conta não é da…", com Sair e Continuar.
- **Voltar ao ícone da BeltFlow** apaga também os arquivos do ícone da academia.
- **Logo pequeno no meio de uma imagem grande** é recusado, em vez de sair borrado.

## Não lançado — Sprint 19a: o dinheiro do dia
> 26/12/2026. Relatório: `docs/sprints/SPRINT_19.md`. Escolhas T7 a T16 em `docs/DECISIONS.md`. Sem migration.
### Adicionado
- **Caixa,** no Financeiro: quanto entrou hoje, na semana, no mês ou entre duas datas, pelo dia do pagamento, com o total de cada forma, quem pagou e quem registrou. Baixa em planilha e imprime.
- **Vence em breve,** nas mensalidades: quem vence em até 7 dias, de qualquer mês, com o WhatsApp e a mensagem prontos.
- **Recibo** em cada pagamento, na ficha e no Caixa: copiar ou abrir no WhatsApp.
- **Primeira mensalidade:** "Este mês", "Mês que vem" ou outra data, com o valor e o vencimento de cada uma, em Novo aluno, Virou aluno e Ligar a um plano.
### Mudou
- **A cobrança do aluno novo** começa no mês que vem, se ninguém mudar. Antes começava no dia do cadastro.
- **No papel,** o menu do app não sai mais.
- **A data de início do plano** é obrigatória: em branco, a tela recusa. Antes valia hoje, e cobrava este mês sem ninguém escolher.
- **O Caixa de um período longo** abre em cerca de 1 segundo. O total conta tudo, a tela mostra os 200 pagamentos mais recentes, e a planilha traz todos.
### Documentos
- Guia do financeiro: fechar o caixa, avisar antes de vencer e o recibo. Guia do mestre: quando começa a cobrança.

## Não lançado — Calendário do piloto com meta mais cedo
> 26/12/2026. Só documentos. Decisões PC0 a PC5 em `docs/DECISIONS.md`.
### Mudou
- **Meta:** subida em 08/01/2027 e primeiro dia em 18/01/2027. 15/02 continua como data limite.
- **`docs/PILOT_CALENDAR.md`** refeito: a lista do que é do fundador, o que foi apertado, o que acontece se atrasar e quando pagar cada coisa.
- **Repositório privado e academia do mestre** passam para depois da subida, em 11/01, com o termo assinado.

## Não lançado — Revisão dos consertos do ensaio
> 26/12/2026. Escolhas W16 a W19 em `docs/DECISIONS.md`. Sem migration.
### Mudou
- **Link do e-mail já usado, com uma conta aberta no aparelho:** a tela diz qual é a conta, com Continuar e Sair.
- **O destaque da Visão geral** abre a chamada esquecida, ou a única do dia, em vez da lista.
- **Ações:** o título conta só o que pede ação, o mesmo número do menu, e diz os prontos para avaliação à parte.
- **Ficha de quem parou** diz a mensalidade em aberto antes de mandar encerrar o plano.
### Corrigido
- **Ligar de novo depois de anular um plano antigo** não sugere mais uma data que já passou.
- **Troca de plano parada no meio:** o plano antigo não vem mais escolhido.
- **Fechar a chamada** espera a troca de professor, e a falha dela fica à vista.
- **Criar conta e Esqueci minha senha** respondem no mesmo tempo para quem tem conta e para quem não tem.
- **Agenda de hoje** não esconde mais a aula esquecida nem a que está acontecendo.
- **WhatsApp de fora do Brasil,** no site, não aparece mais como número daqui.
- **Quem parou e ainda deve** aparece também com a busca de uma letra.

## Não lançado — Consertos do ensaio da primeira semana
> 25/12/2026. Relatório: `docs/sprints/PILOT_WEEK_REHEARSAL.md`. Escolhas W1 a W15 em `docs/DECISIONS.md`. Sem migration.
### Adicionado
- **A busca de Alunos** acha pelo nome e pelo telefone do responsável, e diz por quem achou.
- **Ao fechar a chamada de outro professor,** a tela pergunta quem deu a aula, com um toque para trocar.
- **Busca de avulso sem resultado:** "Primeira vez? Cadastrar como experimental".
- **Quem parou e ainda deve,** no Financeiro do mês.
- **Os nomes** em Gerar mensalidades.
- **O total em aberto dos filhos,** no portal.
- **Parar as próximas mensalidades,** logo depois de cancelar a de quem saiu.
### Mudou
- **A aula de hoje sem chamada** vem antes dos avisos na Visão geral. O professor vê também as de outro dia, com o prazo.
- **O dono que dá aula** vê a aula dele primeiro, e a dos outros com o nome do professor.
- **Prontos para avaliação** numa linha só, fora do destaque.
- **Para completar** inclui o menor sem responsável legal.
- **Novo aluno** avisa também quando o nascimento e o telefone ou e-mail são os de outro aluno.
### Corrigido
- **Aviso desligado** em Prazos e mensagens some na hora, e volta ao religar.
- **Aviso de sumiço** diz quando a turma tem aula sem chamada.
- **Remover da turma** não manda mais marcar Justificada em quem já está presente.
- **Trocar de plano** antes do primeiro mês não sugere mais uma data que a tela recusa.
- **Portal:** a mensalidade cancelada some se há outra valendo no mês.
- **Criar conta** diz para abrir o e-mail, e o link reaberto não manda entrar de novo.
- **Certificados** diz que grau não gera certificado, e com quem pedir.
### Documentos
- Guias do mestre e do professor: a chamada, Justificada, troca de turma, substituto e aluno que ninguém conhece. Guia do financeiro: pagamento adiantado e o de antes do primeiro mês.

## Não lançado — Consertos do ensaio do cadastro
> 25/12/2026. Escolhas Y1 a Y7 em `docs/DECISIONS.md`. Sem migration.
### Mudou
- **Ligar a um plano depois de anular** já vem com o plano, a data de início e o vencimento da ligação anulada.
- **Mãe, pai e responsável legal** já vêm com a caixa "É responsável legal" marcada, na ficha e no aluno novo.
- **Nome todo em maiúsculas ou em minúsculas** na planilha entra com as iniciais maiúsculas, e a prévia diz quantos mudaram.
- **"Mestre"** na saudação só para o dono.
- **Telefone daqui** sempre como "(21) 98888-7777".
### Corrigido
- **Aviso do menor** diz quem já está na ficha sem a marca de responsável legal, e onde marcar.
- **E-mail de duas pessoas na planilha:** a linha diz de quem é o parentesco que fica.
- **Turma com idade marcada** não diz mais "Todas as idades".
### Documentos
- `docs/ASSISTED_SETUP.md`, `docs/PILOT_TRAINING.md`, a folha da conversa e o guia do mestre, com o que o ensaio mostrou.

## Não lançado — Sprint 18: o primeiro mês sem atrito
> 25/12/2026. Relatório: `docs/sprints/SPRINT_18.md`. Migration `20270101002100`.
### Adicionado
- **Alunos para completar,** na Visão geral, e o filtro **Para completar** em Alunos.
- **`npm run cloud:weekly`:** a cópia de segurança da semana num comando só. `-- --dev` ensaia com o banco de teste.
### Mudou
- **Aviso respondido** vai sozinho para **Lembrar depois** por 3 dias.
- **Na hora da aula,** a Visão geral abre a chamada, e o aviso fica no link ao lado.
- **O convite do portal vale 30 dias.** O da equipe continua em 7.
- **O "Salvo" aparece onde a pessoa está,** também em formulário comprido.
- **A busca do Financeiro** acha pelo responsável, e a página fica na lista.
- **Com aula hoje,** a Visão geral mostra o dia antes de Primeiros passos.
- **"Silenciado"** passou a se chamar "Lembrar depois" em todo o app.
### Corrigido
- **Sem resposta do servidor,** o formulário volta em 30 segundos, com o que foi digitado, e o menu funciona.
- **A chamada e o Financeiro** não gravam mais no nome de quem entrou depois no mesmo aparelho.
- **Repetir um cadastro** que ficou sem resposta não grava duas vezes.
- **Marcar todos presentes** não pergunta de quem já estava marcado.
- **Academia suspensa:** a chamada aberta fica só para ver.
- **"Pagou outro valor"** parava no alto da ficha para o dono.
- **Aluno novo** demorava uns 35 segundos para sair quando uma página do menu não chegava (PR #69).
- **Busca do Financeiro:** ao voltar no navegador, o campo podia ficar com um nome que a lista não usava (PR #69).
- **Aluno novo sem resposta** não dizia por que os campos ficavam parados.
- **Cópia da nuvem interrompida** não deixa mais um programa lendo o banco no Docker.

## Não lançado — Sprint 17: da matrícula ao pagamento
> 25/12/2026. Relatório: `docs/sprints/SPRINT_17.md`. Sem migration.
### Adicionado
- **Aluno novo num formulário só:** responsável, turma e plano no mesmo envio. **Virou aluno** também.
- **Registrar vários pagamentos,** no Financeiro, com o extrato na mão.
- **Experimentais sem plano,** em Gerar mensalidades.
- **O que falta em cada aluno,** no alto da ficha: turma, plano ou responsável legal.
- **"Paga em 10/12/2026"** na lista de mensalidades.
### Mudou
- **A situação do aluno novo não vem marcada:** a pessoa diz se ele já se matriculou ou veio experimentar. Antes, todos nasciam Experimentais e não eram cobrados.
- **Aviso de repetido** também quando o nascimento e o responsável são os mesmos e o nome é outro.
- **Sair com o cadastro preenchido** pergunta antes.

## Não lançado — Academia nova sem lentidão
> 25/12/2026. Migration `20270101002000`, já no banco de teste. Estudo: `docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md`.
### Corrigido
- **A academia que chegasse depois de outras ficaria lenta por semanas:** com 500 alunos, Turmas e o Financeiro levariam de 2 a 4 segundos, e um relatório nem abriria. Agora o banco se ajusta em cerca de um minuto. O piloto não seria atingido.

## Não lançado — Sprint 16: do cadastro ao portal
> 25/12/2026. Relatório: `docs/sprints/SPRINT_16.md`. Sem migration.
### Adicionado
- **Alunos → Convidar para o portal:** por turma, quem está sem e-mail, quem falta conferir, quem falta convidar e quem já entrou. Cria o link e abre o WhatsApp com o texto pronto.
- **Chamada sem sinal:** o que ficou parado sai sozinho quando a internet volta, sem passar por cima do que outra pessoa marcou.
- **Prévia da importação:** avisa do e-mail repetido, do telefone com ramal ou com dígito a mais e do responsável de quem já é adulto.
### Corrigido
- **Hora da turma corrigida depois da chamada:** a tela pedia a chamada de novo, na hora nova. Agora diz que é a mesma aula ou, na dúvida, manda conferir. Se foram dois treinos, leva à aula extra. A turma cadastrada na noite do treino passa a aparecer em **Aulas sem chamada**.
- **Toque no aluno errado:** quando a lista anda na hora do toque, a marcação não vale, e a tela pede para tocar de novo.
- **Internet lenta nos formulários:** o valor corrigido durante a espera voltava ao antigo, sem aviso, e **Cancelar** parecia desfazer o que já tinha saído. Agora os dois param até a resposta: nos de dinheiro, na observação do aluno, nas configurações e no convite da equipe.
- **Resposta perdida ao ligar ou encerrar um plano:** a ficha continuava como antes. Agora se atualiza quando o formulário fecha.
- **Conta de outra pessoa no mesmo aparelho:** a chamada fechava em nome dela, com faltas erradas. Agora a tela explica e mostra **Entrar de novo**.
- **Duas ações seguidas com internet lenta:** confirmar "Não houve aula" em duas aulas e sair da tela perdia a segunda, sem aviso.
- **Planilha com milhares de espaços numa célula** prendia o servidor. E a que tem aspas abertas perdia alunos sem aviso: agora diz a linha e a coluna.
- **Folha da plataforma** aberta de novo no meio de um envio: fechava sozinha.
- **Equipe na tela de 320 px:** botões e textos saíam cortados.
- **Campos desalinhados no computador:** o campo sem dica ficava uns pixels abaixo do vizinho com dica, como o Horário da aula extra.
- **Marcação antiga por cima da nova:** ao recarregar a chamada, a marcação guardada na aba trocava o que outra pessoa tinha marcado depois.
- **Dois responsáveis viravam um só, sem aviso,** quando a planilha repetia o e-mail.
- **Requisição presa:** com Wi-Fi ligado e sem internet, a chamada esperava minutos. Agora corta aos 20 segundos.
- **Planilha salva por cima** depois de escolhida: a tela culpava a conexão.
### Mudou
- **Alunos → "Sem acesso"** lista só adultos: criança entra pelo responsável.
- **Nova turma** avisa que quem está na turma leva falta em toda aula dela.

## Não lançado — Chave de produção fora da pasta do projeto
> 25/12/2026. Roteiro: `docs/CLOUD_RUNBOOK.md`, seções 1 e 8b. Sem mudança no app.
### Corrigido
- **A chave de produção nascia na pasta do projeto**, onde as IAs trabalham, e nenhum passo a apagava. Agora o arquivo fica em `beltflow-copias`, na pasta do usuário, e some no último passo do dia da subida.
- **A recusa do projeto e do OneDrive, que já protegia a cópia da nuvem, tinha três furos:** o atalho de pasta (junction), o nome curto do Windows (8.3) e as outras pastas em que o repositório está aberto (worktrees), onde também há IAs.
- **O modelo do roteiro, sem preencher, saía como "Pronto para publicar".** Agora reprova, e a chave do Supabase cortada também.
### Mudou
- **`cloud:preflight`** só aceita o arquivo de produção no lugar certo. Em outro, recusa sem abrir e mostra o que fazer. Se ele esteve no projeto ou no OneDrive, manda trocar as chaves antes de rodar de novo. O das prévias continua como estava.
- **Sem conferir as migrations** (`--skip-migrations`), ele termina em "Variáveis certas", e não em "Pronto para publicar".
- **O fim do dia da subida** fecha também o login do Supabase, e dado real só entra depois dele.
- **Os passos que leem a chave** são do fundador, no terminal dele.
- **Cadastro feito pela BeltFlow:** o roteiro diz em que pasta ficam a planilha e as fotos recebidas, até saírem no prazo de 7 dias.

## Não lançado — Publicar uma correção com a academia usando
> 25/12/2026. Roteiro: `docs/CLOUD_RUNBOOK.md`, seção 11. Sem mudança no app nem no banco.
### Corrigido
- **O roteiro dizia que voltar atrás é seguro porque "as migrations só acrescentam".** Não é o que está no repositório: 26 vezes uma função foi apagada e refeita, em 17 das 65 migrations, e cinco delas passaram a recusar a chamada antiga.
### Adicionado
- **`npm run db:api-compat`** diz o que o banco novo quebra na versão que está no ar: parâmetro, coluna, retorno e vínculo entre duas tabelas. No PR para o `main`, barra; nos outros, avisa no resumo. Busca o GitHub antes de responder e mostra a data dos dois lados. Exceção só por escrito, em `supabase/api-compat-exceptions.json`, e o teste reprova a que sobrar depois da publicação.
- **Roteiro de quatro casos:** só tela, tela e banco, voltar atrás e correção urgente com o `develop` pela metade. Em cada um, primeiro o que o fundador faz, com os comandos prontos; o que o Claude confere fica no fim.
### Mudou
- **CI:** confere que o `src/types/database.ts` é o que as migrations geram. Esquecer de regravar o arquivo passava sem ninguém ver.

## Não lançado — Sprint 15: da primeira chamada à primeira cobrança
> 25/12/2026. Relatório: `docs/sprints/SPRINT_15.md`. Sem migration.
### Adicionado
- **Frequência → Aulas sem chamada:** as da grade dos últimos 7 dias que ninguém abriu, com **Abrir chamada** e **Não houve aula**. A Visão geral diz quantas são.
- **Ações → Ainda não vieram:** aluno ativo que já levou falta e nunca treinou. Dono e administrador.
- **Financeiro → Gerar mensalidades:** antes de confirmar, o total, os vencimentos, os afastados que serão cobrados e os ativos sem plano, com nome e link.
### Corrigido
- **Quem trancou continuava sendo cobrado sem ninguém notar.** A ficha, o Mudar status e o Financeiro agora avisam e dão a mesma instrução para parar.
- **A importação e o guia diziam que afastado não é cobrado.** Só vale para quem já veio trancado na planilha.
- **Total que muda na hora de confirmar:** se alguém mexer num plano com a pergunta aberta, nada é gerado, e a tela mostra a conta nova.
- **Rede lenta:** a resposta de um envio não tira mais do campo quem já digita em outro, nem quando dá certo. No pagamento, "150,00" virava "15".
- **Quem parou e teve a mensalidade gerada** sumia da tela logo depois de gerar. Agora fica em **Falta cancelar a mensalidade**.

## Não lançado — Formulários e servidor de teste
> 24/12/2026. Sem migration.
### Corrigido
- **Teclado e leitor de tela:** depois de um envio recusado, o foco vai para o primeiro campo com erro ou para a mensagem. Antes caía no começo da página. Quem já está digitando em outro campo não é interrompido.
### Mudou
- **Folha da conversa com o mestre:** pergunta se o aluno vem em todos os dias da turma e como é a internet no tatame. A mensagem do cadastro pede um e-mail por pessoa.
- **Falha ao salvar deixa rastro:** o log do servidor guarda o código do erro do banco, sem nenhum dado da pessoa. Antes, só a frase genérica aparecia na tela, e não havia como investigar.
- **`scripts/watch-server.mjs`** sobe o app de novo quando o Node cai no Windows e avisa se a versão tem o defeito (`docs/research/NODE_CRASH_24_12_2026.md`).

## Não lançado — Testes do GitHub dentro da cota
> 25/12/2026. Nenhuma tela muda. A conta dos minutos: `docs/GITHUB_TRANSFER.md`.
### Corrigido
- **Uma frase num documento podia derrubar a montagem do app:** o Tailwind lia o repositório inteiro. Agora lê só `src/`.
### Adicionado
- **Quando o repositório ficar privado, os testes passam sozinhos a rodar só o que a mudança pode ter quebrado.** Quem decide é `scripts/ci-plan.mjs`, com uma tabela de casos, e na dúvida roda tudo. Enquanto for público, os testes são os mesmos.
- **Etiqueta `browser-tests`:** pede os testes no navegador num PR.
### Mudou
- **Os testes no navegador rodam também no PR para o `main`**, o da publicação. Antes, só nos do `develop`.
- **Trabalho travado para sozinho:** gastaria 6 horas da cota.

## Não lançado — Quem pede para ver os próprios dados
> 25/12/2026. Roteiro: `docs/OPERATIONS.md`, seção 8. Sem mudança no app e sem migration.
### Corrigido
- **O nome de quem pediu para sair ficava em outros textos da academia e nas cópias deles no Histórico:** motivo de aula cancelada, campeonato, plano, turma, site e ficha de outro aluno. O passo 8 de `supabase/production/03_erase_student.sql` acha, diz em que tela se corrige e limpa o resto.
### Adicionado
- **`supabase/production/06_subject_access.sql`:** com a matrícula do aluno, lista por assunto tudo o que o banco guarda dele e dos responsáveis, pronto para baixar no SQL Editor. Com o código do responsável, só o dele. Só lê, marca o que é de outra pessoa e o texto livre, e diz quantas linhas é preciso ler. Avisa quando a pessoa tem outra ficha, como a de uma importação desfeita. Os termos do portal prometiam, e só existia o roteiro para apagar.
- **Mensagem pronta para o dono da academia:** como abrir a lista, o que tirar e como entregar.
- **Uma pergunta a mais para o advogado** (`docs/legal/lawyer/MESSAGE.md`, item 11), e a entrega da lista no rascunho do termo do piloto.
- **Tabela nova com dado do aluno que fique fora da lista para o CI** (`tests/unit/subject-access.test.ts`).
### Mudou
- **`npm run db:verify-production`** confere tudo numa cópia descartável do banco. Só os agendamentos continuam no banco local. Antes, a conferência travava por instantes o banco que os outros testes usam.

## Não lançado — Conferência da cópia da nuvem
> 24/12/2026. Roteiro: `docs/OPERATIONS.md`, seção 1. Sem mudança no app.
### Corrigido
- **Dado real no banco local:** conferir uma cópia da nuvem apagava o banco dos testes e deixava os dados dos alunos nele. Agora ela é remontada num banco descartável, que some sozinho, e o `restore-local` recusa a cópia da nuvem.
- **Linha de aluno no registro do servidor:** uma falha de carga escrevia a linha em `docker logs`, mesmo com a tela mostrando só o código.
- **A conferência da produção não passaria:** a cópia de um banco com os agendamentos (pg_cron) parava na primeira tabela que não existe no banco local. E parava também quando o repositório tinha uma migration a mais.
- **Cópia cortada ou estragada passava como boa:** agora ela é recusada, na hora de copiar e na hora de conferir.
- **Cópia que para no meio não deixa mais dados para trás**, também com Ctrl+C.
- **Falta de disco ou Docker parado** não é mais contado como defeito da cópia.
- **`supabase logout --yes`** em todos os roteiros: sem o `--yes`, o Enter deixava o acesso ao banco aberto.
### Adicionado
- **`node scripts/verify-backup.mjs <pasta>`**, a conferência, e **`node scripts/rehearse-backup.mjs`**, o ensaio dela com dados fictícios.
### Mudou
- **`cloud:backup`** grava também o esquema (`schema.sql`), e as cópias dizem de onde vieram.
- **A cópia da nuvem fica em `beltflow-copias`**, na pasta do usuário. O script recusa a pasta do projeto, onde as IAs trabalham, e o OneDrive.
- **CI:** o ensaio da cópia roda a cada PR.

## Não lançado — Sprint 14: Mural de recados
> 24/12/2026. Relatório: `docs/sprints/SPRINT_14.md`. Migration `20270101001900_announcements.sql`.
### Adicionado
- **Mural:** a academia escreve recados para todos ou para turmas escolhidas, com data para sair do ar. O aluno e o responsável leem no Início do portal.
- **Copiar para o WhatsApp:** o texto pronto para colar no grupo da turma.
- **Exportação:** `recados.csv`.
### Mudou
- **Planilha de alunos fictícios:** telefones com DDD 20, que não existe. Os de antes, com (21), podiam ser de alguém.

## Não lançado — Correções do ensaio
> 24/12/2026. Relatório: `docs/sprints/REHEARSAL_24_12.md`. Migration `20270101001800_rehearsal_fixes.sql`.
### Corrigido
- **40 problemas** achados usando o app em todos os papéis. Os maiores: conta sem nome, quem pagou continuava como devedor por até 10 minutos, dois aparelhos na mesma chamada, graduação aprovada sem confirmação, telefone com zero antes do DDD e sessão encerrada no meio do cadastro.
### Adicionado
- **`docs/TEST_SCRIPT.md`:** roteiro de cerca de 1 hora para o fundador testar o app no ar.

## Não lançado — Sprint 13: três versões visuais
> 24/12/2026. Relatório: `docs/sprints/SPRINT_13.md`. Sem migration.
### Adicionado
- **Minha conta → Aparência:** Claro, Escuro e Azul, para equipe, alunos, responsáveis e Plataforma. A troca vale na hora e fica guardada no aparelho.
### Mudou
- **O Claro ficou branco de verdade** e é o que aparece para quem nunca escolheu. O modo do aparelho não decide mais.

## Não lançado — Banco de teste na nuvem
> 24/12/2026. Roteiro: `docs/TEST_ENVIRONMENT.md`.
### Corrigido
- **`security-advisor.mjs --compare`** não reconhecia as funções no formato que a nuvem manda e acusava todas como fora da lista. No dia da subida, isso faria parar sem motivo.

## Não lançado — Sprint 12: os números de antes
> 24/12/2026. Relatório: `docs/sprints/SPRINT_12.md`. Migration `20270101001700_reported_baselines.sql`.
### Adicionado
- **Resultados → Números de antes:** a academia informa como ia antes do BeltFlow, e cada número aparece ao lado do medido, sempre como "informado pela academia". Dono e administrador.
- **Exportação:** `numeros-de-antes.csv`.
### Mudou
- **Folha da conversa com o mestre:** pede também quantas mensalidades venceram no mês.
- **Histórico:** número com casa decimal aparece com vírgula.

## Não lançado — Pontas soltas das fotos
> 24/12/2026. Migration `20270101001600_archived_student_photo.sql`.
### Mudou
- **Aluno arquivado não recebe foto nova**, nem pela ficha: a tela diz para desarquivar antes. Tirar a foto continua valendo.
### Adicionado
- **`supabase/production/05_orphan_photos.sql`**: lista as fotos que ficaram guardadas sem dono, sem apagar nada (`docs/OPERATIONS.md`, seção 11).

## Não lançado — Sprint 11b: desfazer uma importação
> 24/12/2026. Relatório: `docs/sprints/SPRINT_11B.md`. Migration `20270101001500_undo_student_import.sql`.
### Adicionado
- **Desfazer a importação** de planilha em até 7 dias, para dono e administrador, com a lista de quem sai e de quem fica e por quê. Só sai o aluno que ninguém usou nem mudou.

## Não lançado — Sprint 11a: várias fotos de uma vez
> 24/12/2026. Plano: `docs/sprints/SPRINT_11_PLAN.md`. Sem migration.
### Adicionado
- **Alunos → Enviar fotos:** até 200 fotos por vez, ligadas ao aluno pelo nome do arquivo ou pela matrícula, com a miniatura para conferir antes. Na dúvida, a pessoa escolhe; sem reconhecimento de rosto.

## Não lançado — Testes com o calendário adiantado
> 24/12/2026. Sem mudança no app.
### Adicionado
- **`node scripts/db-clock.mjs <data>`** e **`BELTFLOW_TEST_NOW`**: rodam os testes do banco e os unitários como se fosse outro dia, para achar o que quebra na virada do mês, do ano ou em 29 de fevereiro. Nada quebrou nas cinco datas testadas.
- **`node scripts/db-clock.mjs --months`**: os mesmos dados de 28/12 a 1º/03, com mensalidades, chamada, avisos e faturas.
### Mudou
- **CI:** as mutações do espelho rodam em quatro partes ao mesmo tempo.

## Não lançado — Ambiente de teste
> 23/12/2026. Proposta adiada: `docs/TEST_ENVIRONMENT.md`. Sem mudança no app.
### Adicionado
- **Planilha de alunos fictícios** (`docs/test-data/alunos-ficticios.csv`), com um teste que garante que ela continua entrando na importação.

## Não lançado — Cadastro feito pela BeltFlow
> 23/12/2026. Roteiro: `docs/ASSISTED_SETUP.md`. Sem mudança no app.
### Adicionado
- **Teste no navegador** do roteiro inteiro, do convite do mestre à remoção do acesso (`tests/e2e/assisted-setup.spec.ts`).

## Não lançado — Apagar uma academia que saiu
> 23/12/2026. Decisões E1 a E6 em `docs/DECISIONS.md`. Migration `20270101001400_erase_academy.sql`.
### Adicionado
- **Apagar todos os dados de uma academia** com o contrato encerrado, só para quem opera o banco: `supabase/production/04_erase_academy.sql`, com prévia e confirmação pelo endereço (`docs/OPERATIONS.md`, seção 10).

## Não lançado — Foto na academia suspensa e nome no certificado
> 22/12/2026. Decisões do fundador (P3 e P7) em `docs/DECISIONS.md`. Migration `20270101001300_photo_removal_and_approver_name.sql`.
### Mudou
- **Certificado:** o nome de quem aprovou acompanha a ficha em Professores, também nos já emitidos. A faixa e o grau continuam os do dia.
- **Foto do aluno:** com a academia suspensa, dá para tirar a foto (pedido do titular). Enviar e trocar continuam bloqueados.
- **Ficha de quem já aprovou graduações:** só o dono troca o nome ou o acesso ao painel.
- **Ficha de quem saiu da equipe:** salvar não desfaz mais a ligação com o acesso antigo.
- **PDF que não sai** por causa de um nome: a mensagem agora cita também o de quem aprovou.
- **Testes no navegador:** jornadas da foto na suspensa e do nome no certificado; uma rodada do Playwright não fecha mais o servidor que outra está usando.

## Não lançado — Sprint 10d: turma, plano e faixa pela planilha
> 22/12/2026. Relatório: `docs/sprints/SPRINT_10D.md`. Decisões D-10d-1 a D-10d-9 em `docs/DECISIONS.md`.
### Adicionado
- **Importar alunos** lê turma, plano, vencimento e datas da faixa, e aceita alunos afastados. A etapa "Turmas e planos" liga cada nome da planilha uma vez só (migration `20270101001100_import_classes_plans.sql`).
- **Enviar a mesma planilha de novo** completa o que falta em quem já está cadastrado, sem trocar o que existe.
- **Conferir faixas:** o mestre confirma a faixa atual de vários alunos de uma vez, marcando um por um, com as datas da planilha já preenchidas (migration `20270101001000_starting_belt_batch.sql`).
- **Próximos passos** no fim da importação: conferir faixas, gerar mensalidades e quem precisa de atenção.
### Corrigido
- **Planilha que passa do limite de tempo do banco** mostrava só um erro geral. Agora a tela diz que nada foi gravado e pede para dividir o arquivo.
- **"Conferir faixas" vazia** não explicava por quê quando a planilha só completou a faixa de inativos. Agora diz que inativo e cancelado aparecem quando voltarem.
- Em "Confirmar faixa atual", trocar a trilha e voltar deixava o seletor mostrando uma faixa diferente da que seria gravada.
### Mudou
- **CI do banco:** as sabotagens do pgTAP rodam em paralelo, cada grupo numa cópia do banco (`scripts/db-clones.mjs`).

## Não lançado — Revisão geral antes do piloto
> 22/12/2026. O sistema inteiro revisto do jeito que uma academia vai usar. Tabela dos achados, vereditos e evidências: `docs/sprints/PRE_PILOT_REVIEW.md`. Decisões para o fundador confirmar: R1 a R19 em `docs/DECISIONS.md`.
### Corrigido
- **Plano ligado errado ao aluno** (plano, bolsa, desconto ou vencimento) não tinha conserto no mês em que começava. Dono e financeiro agora **anulam a ligação**, com motivo, e ligam de novo no mesmo dia (migration `20270101000300_void_subscription.sql`).
- **Troca de plano ou encerramento com a data errada**, com o plano antigo já cobrado, não tinha conserto: a mensalidade seguinte saía pelo preço antigo. Dono e financeiro agora **corrigem o último dia** em "Planos anteriores" (só para antes, e nunca antes de um mês já cobrado), e a tela diz a partir de que data ligar de novo.
- **Mensalidade de quem entrou depois do dia de vencimento** nascia vencida. Agora vence 7 dias depois de hoje (migration `20270101000700_invoice_due_dates.sql`).
- **Mensalidade cancelada** impedia cobrar o mês certo. "Gerar mensalidades" agora mostra quem teve a do mês cancelada e gera de novo com uma confirmação à parte. Mostra também quem saiu e ainda seria cobrado.
- **Pagamento com a resposta perdida** podia ser gravado em dobro no segundo toque, na academia e na BeltFlow. Agora o segundo envio diz que já estava registrado.
- **Plano aberto numa tela velha** não grava por cima do preço novo, e mês com tudo cancelado não aparece mais como pago.
- **Ficha do aluno** dizia "Sem plano: o aluno não recebe mensalidade" com o plano antigo ainda valendo e cobrando. Agora diz até quando ele vale.
- **Pelo teclado**, um erro em "Ligar a um plano", "Trocar de plano", "Encerrar plano" ou "Registrar pagamento" jogava o foco para o começo da página. Agora vai para o campo com erro.
- **"Novas matrículas"** contava a base inteira importada no mês da importação (99 no ensaio). Agora conta pela data de matrícula da ficha (migration `20270101000400_enrollment_dates.sql`).
- **Importação de alunos:** recusa data de matrícula no futuro, confere o tamanho do arquivo antes de enviar, avisa quantas linhas estão sem a data, reconhece mais nomes de coluna (inclusive os da mãe e do pai) e não confunde mais "Matrícula" (o número) com a data.
- **Exclusão de dados a pedido (LGPD):** os termos já prometiam, e não existia. Agora quem opera o banco apaga aluno e responsável com um roteiro que mostra antes o que muda; os fatos da academia ficam sem nome.
- **Notas sobre o interessado que vira aluno** ficavam para sempre. Somem na matrícula, e a tela avisa antes. O código do IP de quem usa o formulário do site também passou a sair pela rotina diária.
- **Termos e privacidade** no portal, com as versões anteriores; a ficha do aluno mostra o texto que a pessoa confirmou. O texto do cadastro passou a citar certificados, campeonatos e contato.
- **Aluno apagado a pedido** não aparece mais em Ações nem em Certificados, e não muda "Novas matrículas".
- **Exportação:** a tela e o LEIAME dizem tudo o que não vai no arquivo (também as aulas canceladas e os planos com preços), as colunas começam por nome e matrícula, e a sessão vencida pede para entrar de novo em vez de "tente em alguns minutos".
- **Convite do dono perdido, vencido ou no e-mail errado** deixava o mestre do lado de fora. A Plataforma ganhou "Donos que ainda não entraram", com "Gerar novo convite".
- **Quem saiu da equipe voltava** pelo convite que tinha criado. Os convites pendentes da equipe agora caem com quem sai ou é rebaixado, e a lista mostra quem convidou.
- **Portal com a academia suspensa ou encerrada:** a leitura continua, como a decisão da 09a já dizia.
- **Convites:** aceitar de novo depois de perder a resposta não dá mais erro; revogar não atropela um aceite; aceitar no portal e editar o cadastro ao mesmo tempo não trava mais. Nenhuma tela diz mais que o convite foi por e-mail.
- **Convite criado no mesmo instante em que a pessoa sai da equipe** também cai. Quando a Equipe ou a Plataforma recusa uma ação porque a lista mudou, a lista se atualiza e a mensagem continua na tela. "Acesso suspenso" aparece também para o menor com conta, e o convite de equipe vencido manda pedir outro à academia.
- **Remover da equipe e revogar convite** pedem confirmação e dizem antes o que acontece. A ficha do aluno cancelado mostra "Acesso suspenso".
- **Falha do banco** nas páginas de convite e da Plataforma mostra "Tentar de novo", e não mais "não encontrado".
- **Segundo filho com o mesmo responsável** criava outra ficha da mãe ou do pai, e o convite do portal era recusado. O mesmo e-mail agora reaproveita a ficha.
- **Frequência** contava a aula com a chamada aberta, que ainda não tem as faltas, e puxava o número para 100%. Agora só conta chamada fechada, em todas as telas e em Resultados: **o número pode mudar no dia da atualização** (migration `20270101000500_attendance_truth.sql`).
- **Aula cancelada por engano** pode ser reaberta, e **"Desfazer marcações"** limpa a chamada feita na turma errada. Fechar com atraso não dá falta a quem estava afastado no dia.
- **Chamadas abertas de outros dias** aparecem no Início do dono e do administrador.
- **Turma aberta numa tela velha** não grava por cima. O aviso de marcação não salva sobrevive à recarga, e **"Sair"** pergunta antes de apagar marcações que não foram salvas.
- **"Sem treinar"** abria no recesso para quem não tinha perdido aula, e "possível abandono" no dia em que o aluno saía do arquivo. Agora exige aula perdida, e desarquivar recomeça a contagem (migration `20270101000600_alerts_and_results.sql`).
- **Resultados:** mês de antes do BeltFlow sem registro diz "Sem dados"; importado sem data de matrícula não conta em "Novas matrículas".
- **Professor cuja ficha não está ligada ao acesso** via Ações e Campeonatos vazios, como se estivesse tudo certo. Agora a tela diz o que falta e a quem pedir.
- **Histórico de alterações** diz "reabriu uma aula cancelada" e o que mudou no parentesco; o aviso de privacidade do site lista tudo o que fica depois de 180 dias (migration `20270101001200_review_texts.sql`).
- **Aluno repetido:** o cadastro e a conversão de interessado avisam quando já existe ficha com o mesmo nome e nascimento, mostram a ficha e pedem confirmação.
- **Parentesco errado** não tinha conserto quando era o único responsável de um menor. "Mudar parentesco" corrige, junto com a marca de responsável legal.
- **Duas pessoas editando a mesma ficha:** quem salva com a tela velha é avisado, e nada é gravado por cima (aluno e responsável).
- **Menor importado sem responsável:** depois de vincular o responsável legal, a ficha lembra de mudar o status para Ativo, com atalho.
- **Telefone:** corrigir um dígito no meio jogava o cursor para o fim. **Ficha com 5 graus** na branca ou nas infantis voltou a ser editável.
- **Foto do aluno** sai por uma rota do app: antes, um link copiado abria a foto sem login por alguns minutos.
- **Graduação com data passada:** a tela mostrava os destinos e a idade de hoje, e não dava para registrar um passo do infantil de quem já fez 16. Agora mostra os daquela data.
- **Selos na tela de aprovar** iguais aos que ficam no registro: pulo de faixa no adulto leva os dois, a exceção oficial marcada tira o da IBJJF, e a faixa roxa pede "Foi faixa laranja no infantil".
- **Faixa adulta fora de uso** deixava a seguinte aparecer como dentro da regra da IBJJF. Agora pular a faixa leva o selo e pede justificativa (migration `20270101000920_graduation_rules.sql`).
- **Graduação:** o histórico mostra a exceção oficial com o nome que o mestre marcou, e a tela avisa quando a justificativa não vai ficar guardada.
- **Portal do aluno** dizia "Aprovado por" até para a faixa que ele já tinha antes do app. Agora diz "confirmada por".
- **Certificado em PDF** saía sem o logotipo quando o serviço de arquivos falhava. Agora abre um aviso para tentar de novo.
- **Ficha de professor** aberta há tempo não grava mais por cima da correção de outra pessoa.
- **Campeonatos:** "Apagar resultado" apagava com um toque só, com a observação junto. Agora pede confirmação.
- **Convite da equipe aberto com a conta errada:** a tela só tinha "Aceitar convite", que era recusado, e nenhum jeito de sair. Agora avisa e oferece "Sair e entrar com outra conta", como o convite do portal já fazia. O convite cancelado ou vencido ganhou o caminho para o painel.
- **Resultados, "Ver os registros"** parava em 1.000 linhas; agora lê o mês inteiro, em páginas de 50, e cada indicador diz a sua frase quando o mês está vazio.
- **Exportação:** a hora dos arquivos do ZIP saía 3 horas à frente num servidor em UTC (a Vercel); arquivo sem linhas saía vazio, sem o cabeçalho.
- **Caixa "Fale com a BeltFlow" da equipe:** uma mensagem sem página de origem derrubava a lista inteira.
- **Link do e-mail** (criar conta, senha nova, trocar e-mail) só funcionava no navegador que fez o pedido, e o antivírus do e-mail podia gastá-lo antes da pessoa. Agora abre em qualquer aparelho, numa página com um botão.
- **Entrar com o serviço de login fora do ar** dizia "senha errada". Agora diz que o serviço não respondeu. Cadastro com e-mail que já tem conta aponta a saída, em vez de prometer um e-mail que não vem.
- **"Esqueci minha senha" no meio de um convite** perdia o convite. Agora, depois da senha nova, "Voltar ao convite" leva de volta a ele.
- **Cadastro feito duas vezes antes de confirmar:** o Supabase guardava a senha da primeira vez, que podia ser de outra pessoa. Agora o app tira essa senha de uso ao confirmar o e-mail e pede uma nova. Tocar duas vezes em "Criar conta" também não revela mais quem tem conta.
- **"Fale com a BeltFlow":** fechar a folha perdia o texto, e o segundo envio depois de um erro saía sem o tipo escolhido. Agora o rascunho fica, e quem fecha no meio do envio não manda a mesma mensagem duas vezes.
- **Falha do banco** numa página da academia, do portal ou da plataforma aparecia como "página não encontrada". Agora mostra a tela de erro, com "Tentar de novo".
- **"Sair" logo depois de aceitar um convite** era recusado.
- **Assinatura da academia na BeltFlow:** estender o teste para outro mês deixava duas mensalidades cheias, e gerar as faturas no mesmo instante de estender ou de pôr em piloto deixava uma sobrando; reenviar o pagamento gravava em dobro, e reenviar um pagamento já cancelado dizia "registrado" sem gravar; "Colocar em piloto" numa tela velha apagava a data combinada por outra pessoa; o aviso de limite de alunos aparecia para quem está em piloto; e o campo Motivo dizia que o dono lia o texto, quando só a equipe BeltFlow lê. A folha de estender o teste agora avisa quando há fatura paga em parte (migration `20270101000200_platform_billing_review.sql`).
- **Academia suspensa:** "Desvincular responsável" não confirmava, embora o banco aceite (pedido do titular); "Descartar todos" da quarentena, "Aparece no site", "Salvar modelo" do certificado e "Enviar foto" só avisavam da suspensão depois do envio; a tela do site dizia "No ar" com o endereço fora do ar; no teclado, o foco se perdia no passo de confirmar; e a recusa de desvincular o único responsável de um menor com foto falava de outra coisa.
- **Celular:** o erro de um formulário longo nascia fora da tela; o gesto de voltar do Android com o menu aberto saía da página; tocar numa lista, aba, filtro ou mês não dava sinal nenhum até a página nova chegar; as âncoras paravam embaixo da barra do topo.
- **Celular no modo escuro:** o texto sobre o azul claro quase sumia (abas, filtros, o dia escolhido na Frequência), e as medalhas de ouro, prata e bronze ficavam ilegíveis.
- **Formulário sem resposta do servidor:** a tela mandava tentar de novo mesmo quando o envio podia ter sido gravado. Agora pede para conferir antes. App atualizado com a aba aberta diz para recarregar, em vez de culpar a internet.
- **Formulário do site com chave faltando ou errada na Vercel:** todo interessado recebia erro e nada avisava. Agora o log traz uma frase fixa com a causa, sem dado da pessoa, e `npm run cloud:smoke -- <url> --site <slug>` confere o formulário na URL publicada, sem gravar nada.
- **Node da produção:** o `package.json` aceitava o 26, e a Vercel usaria esse, que não passou pelos testes. Agora é o 24, o mesmo do CI.
- **Prévias e backup da nuvem:** `cloud:preflight --preview <ref-do-beltflow-dev>` confere as prévias sem religar a pasta; `cloud:backup` mostra e grava de qual projeto é a cópia, e para se a pasta não estiver ligada a nenhum. O preflight confere também a `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`.
### Adicionado
- **"Colocar em piloto"** e **"Mudar a data do piloto"** na assinatura da academia (plataforma): sem cobrança e sem limite de alunos, com aviso quando a data passa.
### Mudado
- **Convite da equipe** destaca "Criar conta"; os **primeiros passos** pedem telefone, cidade e UF e oferecem a planilha já no primeiro aluno.
- **Primeira visita mais leve:** a tela de login não baixa mais o que só serve depois de entrar, e o Beltinho pequeno usa o arquivo pequeno.
### Segurança
- **A chave de serviço só alcança quatro funções do banco** (migration `20270101000100_service_key_least_privilege.sql`, ADR-0010): antes lia e gravava qualquer tabela.
- **Um link armado podia levar a pessoa a outro site depois do login** (`next=/.//site`). Fechado.
- **O CI procura chaves e senhas em todos os commits** (`scripts/scan-secrets.mjs`), porque o GitHub não faz isso em repositório privado de conta pessoal. Rode também antes do `git push`.
- **O CI confere a lista das funções abertas pela API** (`docs/SECURITY_ADVISOR.md`): uma porta aberta por engano aparece pelo nome. No dia da subida, a mesma lista é comparada com o Security Advisor da nuvem, que mostra mais de cem avisos.
### Testes
- As sabotagens novas do pgTAP moram em `scripts/sabotages/`, um arquivo por assunto; `node scripts/pgtap-sabotage.mjs revisao` roda todas as desta revisão.
- **`node scripts/db-clones.mjs`** (novo): cópias do banco local para testar migrations e rodar as sabotagens em paralelo, sem tocar no banco do app.
- `cloud-scripts` roda os três scripts da nuvem inteiros, com um CLI e um app de mentira; `secret-scan` prova o verificador num repositório temporário, com chaves falsas de cada tipo.
- **`npm run test:e2e:safari`** (novo): os testes de celular no motor do Safari.
- **Funções que gravam, entre academias:** pgTAP 59 (75 asserções) e sabotagens S915 a S939. Tirando a conferência de academia de cada função, 21 não tinham teste que percebesse.
- **`billing-mobile` nunca rodava** (o desktop pulava e o celular não o escolhia), embora a Sprint 09a o citasse como prova. Agora roda no celular, os 2 testes passaram na primeira vez, e `e2e-projects` impede que outro arquivo fique de fora. Dois testes de tela deixam de depender do dia do mês.

## Não lançado — Imagens da marca
### Corrigido
- **Favicon e ícones do app** (`favicon.ico`, `apple-icon.png` e os dois do manifest) e as 24 exportações de `brand/exports/png/`: tinham o desenho de imagem quebrada do navegador no lugar da marca. Refeitos dos SVGs oficiais. O ícone do iPhone agora tem fundo cheio, porque o iOS pinta de preto o que é transparente.
### Adicionado
- **`npm run brand:png`** (`brand/scripts/export-png.mjs`), com `--check`, e o teste `brand-exports`, que compara cada imagem com o SVG.

## Não lançado — Sprint 10b, parte 1: preparação da nuvem
### Adicionado
- **E-mails do login em português**, com a marca (`supabase/templates/`, ligados no `supabase/config.jsonc`): confirmação de cadastro, senha nova, troca de e-mail e aviso de senha trocada.
- **SQL de produção** em `supabase/production/` (agendamentos do `pg_cron` e o primeiro Super Admin), conferido por `npm run db:verify-production`.
- **`npm run cloud:preflight`** (variáveis e migrations antes de publicar, sem imprimir valores), **`npm run cloud:smoke`** (conferência da URL publicada) e **`npm run cloud:backup`** (cópia da nuvem com a contagem tirada do dump).
- **`docs/CLOUD_RUNBOOK.md`**: o roteiro do dia da subida; `docs/sprints/sprint-10/PR_MAIN.md`: o texto do PR `develop` → `main`.
### Mudado
- `backup-local`, `restore-local` e os scripts novos chamam o CLI do Supabase pelo node, sem shell; a restauração mostra só o código do erro e ignora as tabelas de versão do Auth e do Storage quando o backup não as traz.

## Não lançado — Sprint 10c: ajustes antes do piloto
### Adicionado
- **Matrícula com data retroativa** (A1): dono e admin escolhem "A partir de" ao matricular na turma (página da turma e ficha do aluno), até 30 dias para trás, para lançar aulas que já aconteceram. O professor continua matriculando a partir de hoje. Nas chamadas já fechadas do período, o aluno aparece sem marcação; nenhuma falta é gravada sozinha.
- **Atalho "Mensalidades"** (A6) no destaque da Visão geral do financeiro, ao lado do aviso urgente: registrar um pagamento volta a 4 toques.
### Mudado
- **Um Beltinho só** no Início do portal (A5): sai o Beltinho em Guarda do cartão da mensalidade.
- `enroll_student` ganhou o argumento opcional `p_starts_on` (migration `20261231000300_enrollment_backdate.sql`); a chamada de dois argumentos continua igual.
### Testes
- pgTAP 46, sabotagens S615 a S623, mutações M80 a M83, unitário `enrollment-backdate`, E2E da matrícula retroativa, do Beltinho do portal e dos 4 toques do financeiro.

## Não lançado — Sprint 10a: pronto para o piloto
### Adicionado
- **Importar planilha de alunos** (`/app/<slug>/students/import`, dono e admin): modelo CSV, ligação de colunas, prévia linha por linha (faixa, grau, situação, responsável, repetidos, erros), gravação numa transação só e resultado em CSV. O arquivo não é guardado.
- **Exportar os dados da academia** (`/app/<slug>/settings/export`, só o dono, também na suspensa): ZIP com os CSVs e o `LEIAME.txt`, valores em reais e datas `dd/mm/aaaa`, 3 por hora.
- **Primeiros passos** no início para dono e admin de uma academia nova.
- **Fale com a BeltFlow** no menu do app e **Plataforma → Mensagens** (`/platform/messages`).
- **Código do erro** nas telas de erro e no log do servidor (`src/instrumentation.ts`).
- **Operação:** `scripts/backup-local.mjs` e `scripts/restore-local.mjs`, `docs/OPERATIONS.md`, `docs/PILOT_TRAINING.md`.
- **Banco:** `student_imports`, `data_exports`, `onboarding_dismissals`, `support_messages`, `private.action_rate_limits`; migrations `20261231000100` e `000200`; seed com a Academia Começo (`nova.dono@beltflow.test`).
### Mudado
- Todo o app é renderizado na hora (`force-dynamic`), por causa do nonce da CSP; o Zod roda sem eval no navegador (`src/instrumentation-client.ts`).
- O limite de corpo das Server Actions passou de 1 MB para 3 MB (importação).
- `create_invitation` e `create_portal_invitation` ganharam limite de 30 convites por hora por academia.
### Segurança
- **CSP** com nonce por requisição e `strict-dynamic`; o modo de relatório não vale na produção da Vercel.
- **Limite de tentativas** no banco; leitor de CSV com teto de tamanho, linhas e colunas; CSV exportado protegido contra fórmula; exportação só pelo dono, por POST do próprio site, sem fotos, tokens nem IP.
### Testes
- pgTAP 42 a 45 (e o 40 com as exceções novas), sabotagens S541 em diante, mutações M62 em diante, `supabase/tests/perf/student_import.mjs` e `data_export.mjs`, E2E `pilot` e `pilot-mobile`, e o fixture que falha qualquer spec com violação de CSP. Relatório: `docs/sprints/SPRINT_10A.md`.

## Não lançado — Sprint 09a: assinaturas da BeltFlow com cobrança manual (integrada em `develop` pelo PR #17, 20/12/2026)
### Adicionado
- **Planos** Belt Start, Pro e Elite (R$ 79,90 / 149,90 / 299,90; 50 / 200 / 500 alunos ativos), versionados; a assinatura guarda o preço contratado.
- **Situação da academia:** piloto, em teste (14 dias), em dia, atrasada (calculada, carência de 5 dias), suspensa e encerrada, com histórico imutável.
- **Plataforma:** `/platform/academies` (receita mensal contratada, recebido no mês, em aberto, testes acabando, filtros e "Gerar faturas do mês" com prévia), `/platform/academies/<slug>/subscription` (plano, teste, desconto, vencimento, faturas, pagamentos parciais, suspender, reativar, encerrar), `/platform/plans` e `/platform/billing-settings`.
- **Dono:** Configurações → Assinatura (plano, situação, uso do limite, faturas, em aberto e "Como pagar"); faixa de aviso no topo do app.
- **Banco:** `platform_plans`, `platform_subscriptions`, `platform_invoices`, `platform_payments`, `platform_subscription_events`, `platform_settings`; migrations `20261230000100` a `000300`.
### Mudado
- **Academia suspensa ou encerrada fica somente leitura:** o banco recusa toda gravação (`academy_suspended`) e o app troca os botões que gravam pelo aviso. Os pedidos de titular da LGPD continuam.
- `create_academy` cria a assinatura em teste; as academias que já existiam entram como piloto.
### Segurança
- Guarda de escrita em todas as portas, verificado por teste de catálogo; cobrança só pela plataforma; o dono lê só a própria assinatura; plataforma sem dado de aluno; nenhum gateway nem botão "Pagar".
### Testes
- pgTAP 39, 40 e 41, sabotagens S459 em diante, mutações M39 em diante, `supabase/tests/perf/platform_overview.mjs` e `billing_concurrency.mjs`, E2E `billing` e `billing-mobile` (este só passou a rodar na revisão antes do piloto). Relatório: `docs/sprints/SPRINT_09A.md`.

## Não lançado — Sprint 08b: campeonatos
### Adicionado
- **Campeonatos** (`/app/<slug>/championships`): catálogo BeltFlow e eventos da academia, filtros, aviso "Confira sempre no site oficial", "Conferido em", ficha do evento com link oficial, inscrição por categoria, resultados e **quadro de medalhas** por ano.
- **Plataforma:** catálogo em `/platform/championships` (só a equipe BeltFlow escreve).
- **Ficha do aluno** e **portal** (aluno adulto e responsável conferido): histórico de campeonatos.
- **Resultados (08a):** a lista de prova leva à ficha do aluno.
- **Banco:** `championships`, `competition_entries`, `competition_results` e 15 funções. Migrations `20261229000100` a `000300`.
### Corrigido
- "Novo interessado" e "Agendar aula" (07b) mantêm as escolhas depois de um erro.
### Segurança
- Nada de peso medido (só o nome da categoria; kg, quilo e lb recusados com normalização NFKC); link oficial só `https://`, nunca buscado pelo servidor; evento arquivado sem link; financeiro e portal sem leitura direta do catálogo.
### Testes
- pgTAP 36 e 38, sabotagens S348 a S458, mutações M01 a M38, E2E `championships` e `championships-mobile`. Relatório: `docs/sprints/SPRINT_08B.md`.

## Não lançado — Sprint 08a: ações e resultados
### Adicionado
- **Ações** (`/app/<slug>/actions`): avisos de aluno sem treinar (7 dias) e possível abandono (15), mensalidade vencida há 3 dias, interessado novo sem contato há 24 h, aluno que cumpre os critérios para avaliação, certificado pendente há 7 dias e turma abaixo de 50% em 4 semanas. Grupos por urgência, último contato no cartão, "Registrar contato", menu "Mais" (Ligar, Ver a ficha, Lembrar depois, Dispensar, Histórico) e página do aviso com histórico.
- **Mensagens** só pelo WhatsApp ou telefone do aparelho, com "Mandou a mensagem?" para registrar; menor recebe pelo responsável; "Não contatar pelo app" na ficha; textos do aluno e do responsável editáveis em Configurações → Ações.
- **Resultados** (`/app/<slug>/results`): indicadores do mês contra "Antes do BeltFlow", "Como é calculado" e lista de prova com os registros e totais de cada número.
- **Integrações:** destaque do aviso mais urgente na Visão geral, contador no menu, avisos na ficha do aluno e do interessado.
- **Banco:** `alert_settings`, `alerts`, `alert_events`, `message_templates`, `contact_opt_out`; rodadas leve, de elegibilidade (diária) e noturna; `academy_results` e `academy_results_rows`; `purge_old_alerts` (13 meses). Migrations `20261228000100` a `000400`.
### Segurança
- Cada papel vê só os seus avisos (professor só de alunos com matrícula vigente nas turmas dele); as funções de um aviso recebem a academia da URL; notas de interessado somem com a exclusão e a anonimização; `alert_events` só aceita acréscimo.
### Testes
- pgTAP 34, 35 e 37, sabotagens S247 a S347, mutações K01 a K31, desempenho `supabase/tests/perf/actions_refresh.mjs`, E2E `actions` e `actions-mobile`. Relatório: `docs/sprints/SPRINT_08A.md`.

## Não lançado — Sprint 07b: site da academia e CRM de interessados
### Adicionado
- **Site da academia** (`/a/<slug>`): logo ou iniciais, chamada, "Agendar aula experimental", horários por dia, endereço e contatos, aviso de privacidade provisório, `/obrigado` e 404 próprio. Sem cookies, sem cache, renderizado a cada visita; o anônimo só executa `public_site`.
- **Formulário de aula experimental:** rota do servidor (`/a/<slug>/interesse`) com origem, só POST, 16 KB, Zod estrito, honeypot, tempo mínimo assinado, limites por IP em HMAC (IPv6 por /64 e /48) e quarentena acima de 200 pedidos por dia; funciona sem JavaScript.
- **CRM** (`/app/<slug>/leads`): etapas em pílulas, "Aulas experimentais de hoje", "Registrar contato" em 2 toques, "Ligar" e "Abrir WhatsApp", ficha com linha do tempo e ação laranja por etapa, "Virou aluno" (criança: aluno, responsável e vínculo na mesma transação), "Excluir dados" e quarentena (dono).
- **Configurações → Site:** prévia com os componentes do site, link com "Copiar", publicar e despublicar, turmas no site. **Plataforma:** editor do texto e do logo pela equipe BeltFlow.
- **Banco:** `leads`, `lead_events`, `academy_sites`, `public_rate_limits`, bucket `site-assets`, auditoria mascarada e anonimização em 180 dias. Migrations `20261227000100` a `000500`.
### Segurança
- A chave de serviço aparece num único arquivo (`src/lib/public/lead-intake.ts`, teste estático) e só chama `submit_public_lead`. Corpo e IP nunca vão para log; spam não entra na auditoria; textos recusam caracteres invisíveis.
### Testes
- pgTAP 31 a 33, sabotagens S165 a S246, mutações L01 a L18, E2E `site`, `leads` e `site-mobile`. Relatório: `docs/sprints/SPRINT_07B.md`.

## Não lançado — Sprint 07a: portais do aluno e do responsável
### Adicionado
- **Portal** (`/portal`): o aluno adulto e o responsável legal conferido de um menor veem a faixa e o tempo nela, a frequência recente, as mensalidades (sem pagamento pelo app), os certificados em PDF e os horários. Pílulas no topo, seletor "Acompanhando:" para quem tem mais de um filho, Beltinho, mobile primeiro.
- **Convite do portal** (`/invite/portal/<token>`): a equipe convida pela ficha do aluno adulto ou do responsável; o link é de uso único, vale 7 dias e só funciona com a conta do e-mail do cadastro, confirmado. Termos provisórios aceitos e registrados com a versão.
- **Equipe:** "Acesso ao portal" nas fichas (convidar, copiar link e mensagem, revogar), "Confirmar vínculo" do responsável (conferência presencial), filtro "Acesso ao portal" na lista de alunos; o histórico de alterações (06b) no visual v2.
- **Banco:** `portal_invitations`, conferência do vínculo em `student_guardians`, `private.portal_can_see_student` e as RPCs da equipe, do convite e do portal. Migrations `20261226000100` a `000300`.
### Segurança
- Nenhum menor de 18 anos tem conta; o acesso do responsável acaba aos 18. Ninguém confere o próprio vínculo (nem antes de ligar a conta); quem criou o convite não o aceita; trocar o e-mail do cadastro desliga a conta; revogar corta na hora. Quem é aluno ou responsável (também o professor que é pai) não aprova graduação nem emite certificado para si ou para o filho.
### Testes
- pgTAP 29 e 30 (215 asserções), sabotagens S107 a S164, mutações P01 a P10, E2E `portal.spec.ts` e `portal-mobile.spec.ts`. Relatório: `docs/sprints/SPRINT_07A.md`.

## Não lançado — Design v2 (referências do fundador e o Beltinho)
### Alterado
- **Todas as telas no v2** (Alunos, Turmas, Frequência e chamada, Graduações, Certificados, Financeiro e Planos, Configurações, Professores, Equipe, plataforma, conta, telas de entrada e páginas de erro): título grande com no máximo uma ação laranja, cartão de destaque com o Beltinho na pose do assunto, listas leves com avatar e faixa desenhada (ponteira e graus) igual em todo o app, botões em pílula, "Chamada em dia" em laranja. Relatório: `docs/sprints/DESIGN_V2_REPORT.md`.
- **Moldura do app:** barra lateral branca com o logotipo, o cartão da academia, os grupos Academia, Ferramentas e Configurações e, no rodapé, a conta e o "Sair". Item ativo em pílula azul-marinho. No celular, cabeçalho compacto e o menu numa folha. Rótulos novos: "Visão geral", "Frequência", "Graduações"; "Certificados" entra no menu. As rotas não mudaram.
- **Visão geral:** título grande, "Novo aluno" em laranja, cartão de destaque com a saudação, a data e a ação do momento (com o Beltinho), "Agenda de hoje" com o professor de cada aula, e os indicadores no novo cartão (ícone, rótulo e número grande), com os mesmos dados de antes.
- **Tokens:** cartões de 24 px com sombra suave, laranja #E45735 na ação principal, tons suaves dos ícones.
### Adicionado
- Componentes `PageHeader`, `ActionLink`, `HighlightCard`, `HighlightLink`, `StatCard`, `Beltinho`, `Sheet` e `AppShell` (ver `docs/design/DESIGN_V2.md`).
### Testes
- Unitários novos de contraste do v2, saudação e cartão de destaque; E2E atualizados para o menu novo (119 passando e 1 pulado na suíte toda; o único que falhou foi corrigido e passou ao rodar de novo o arquivo dele).

## Não lançado — Sprint 06b: histórico de alterações
### Adicionado
- **Histórico de alterações** (Configurações → Histórico de alterações, `/settings/history`), **só para o dono**: linha do tempo por dia com quem, quando, a ação ("registrou um pagamento", "anulou uma graduação") e o que mudou; filtros de período (padrão: 30 dias; até 1 ano), pessoa e tipo; "Carregar mais"; estado vazio; no celular, os filtros numa folha.
- **Banco:** RPCs `audit_feed` e `audit_actors`, o mapa de campos com negação por padrão e o índice `(academy_id, actor_id, created_at desc)`. Migration `20261225000100`.
### Segurança
- O `audit_logs` deixou de ser lido direto pela API (antes, dono e admin liam as linhas inteiras, com observações, motivos e e-mails). Campos sensíveis aparecem só como "alterado". Quem é de fora da academia aparece como "Equipe BeltFlow".
### Testes
- pgTAP 28 (72 asserções), sabotagens S82 a S106, mutações A01 a A11, teste estático do mapa, script de desempenho (~9 ms com 100 mil linhas; meta 300 ms) e E2E `audit.spec.ts`. Relatório: `docs/sprints/SPRINT_06B.md`.

## Não lançado — Sprint 06a: certificados
### Adicionado
- **Certificado de graduação em PDF:** emitir, baixar e cancelar com motivo pela ficha do aluno. Na Graduação → Certificados, a emissão e a impressão em lote por data. O PDF é gerado na hora, a partir da cópia dos dados do dia, e sai em A4 deitado com fontes embutidas e texto pesquisável.
- **3 modelos (Clássico, Moderno e Minimalista):** o dono escolhe e edita título, texto com campos e prévia ao vivo, linhagem, até 2 assinaturas extras, cor da paleta da marca e logo, com a prévia em PDF. O admin vê a prévia.
- **Plataforma:** interruptor "Certificado também nos graus" por academia.
- **Banco:** `certificate_settings` (versões), `certificate_counters`, `certificates` (imutável), `academies.degree_certificates`, 6 RPCs, a cascata no `void_graduation`, o bucket privado `academy-assets` e o seed sintético. Migrations `20261224000100` a `20261224000500`.
### Segurança
- O logo é limitado a 2000 × 2000 pixels e o PNG entrelaçado é recusado, no envio e antes de desenhar ("decompression bomb").
- Revisão do banco: lote do dia sem certificado em graduação anulada, TRUNCATE bloqueado, ninguém emite o próprio certificado, número repetido com chave própria.
### Testes
- 1914 unitários, 1378 asserções pgTAP (arquivos 26 e 27), 130 mutações e 81 sabotagens, todas pegas, scripts de concorrência e E2E. Relatório: `docs/sprints/SPRINT_06A.md`.

## Não lançado — Sprint 05: mensalidades e painel da academia
### Adicionado
- **Financeiro (`/finance`):** mês, resumo (previsto, recebido, a receber, vencido e inadimplência com a fórmula), filtros, busca por nome ou matrícula, lista com a situação em ícone e texto, registrar pagamento (inteiro ou parcial) numa folha no celular, cancelar com motivo e gerar as mensalidades do mês com a contagem antes.
- **Planos (`/finance/plans`):** criar, editar, arquivar e desarquivar; vencimento padrão da academia.
- **Ficha do aluno:** seção "Mensalidades" com o plano atual, totais, últimas mensalidades com pagamentos e estornos e planos anteriores; ligar, trocar e encerrar o plano (desconto percentual, fixo ou bolsa, vencimento próprio), registrar pagamento e estornar com motivo.
- **Início:** "Painel da academia" para dono, admin e financeiro (Mensalidades, Alunos e Frequência média, cada número com a fonte e o período; o financeiro vê só o percentual da frequência). Item "Financeiro" no menu.
- **Banco:** 4 tabelas (`membership_plans`, `student_subscriptions`, `invoices`, `payments`), 10 RPCs, `academy_attendance_rate`, pagamentos imutáveis com estorno, auditoria e seed sintético. Migrations `20261223000100` a `20261223000400`.
### Segurança
- Uma mensalidade por aluno e mês, sem assinaturas sobrepostas; a geração não trava mais a academia inteira (revisão do banco, H1 e H2).
- Pagamento idempotente pelo id do envio do formulário; totais do aluno lidos por inteiro (revisão da camada do app).
### Testes
- 1659 unitários, 1116 asserções pgTAP (arquivos 21 a 24), 106 mutações e 42 sabotagens, todas pegas, e E2E com 107 passando e 1 pulado, duas vezes. Relatório: `docs/sprints/SPRINT_05.md`.

## Não lançado — Defesa no banco contra a inversão de marcações da chamada
### Alterado
- **Chamada:** uma marcação antiga que chega atrasada nunca passa por cima de uma nova da mesma aba. Uma conexão presa não trava mais as marcações seguintes, e recarregar a página não perde o que estava na fila.
- **Marcações** passam a ir por uma rota própria (`POST /app/[slug]/attendance/[sessionId]/marks`), com conferência de origem, só JSON e corpo até 128 KB.
- **Banco:** tabela técnica `attendance_mark_clock` e `record_attendance` com `tab_id` e `seq` por marcação. Outra conta na mesma aba é recusada. Migration `20261222000100`.
### Segurança
- O "Sair" apaga o que a chamada guardou na aba (SEC-AO-01). Limite de 128 KB no corpo da rota (SEC-AO-02).
### Testes
- 1454 unitários, 990 asserções pgTAP, 31 sabotagens e 99 mutações, todas pegas. E2E 84 passaram e 1 pulado duas vezes. Relatório: `docs/sprints/ATTENDANCE_ORDERING.md`.

## 0.5.0 — 2026-12-19 — Sprint 04: graduação
### Adicionado
- **Graduação (`/graduation`):** cinco listas ("Passagem para o adulto", "Prontos para avaliação", "Próximos", "Sem critério definido" e "Faixa a confirmar"), com filtro de trilha e busca; um cartão por aluno com a faixa atual, os passos e cada critério com a origem (IBJJF ou academia). Elegibilidade não é aprovação: o app mostra quem está pronto; quem gradua é o mestre.
- **Aprovar graduação** (dono e professores com "Aprova graduações"): destino já no próximo passo, data (a situação é recalculada nessa data), exceções oficiais que valem para o passo, observação, justificativa e selos separados ("Fora da regra da IBJJF", "Fora do critério da academia"), avisos do aprovador e confirmação.
- **Confirmar faixa atual:** o ponto de partida do histórico, com a faixa declarada já preenchida; a declarada trava na primeira confirmação.
- **Ficha do aluno:** seção "Graduação" com a faixa atual, os passos, o histórico com quem aprovou e os selos, e "Anular" só no passo mais recente, com motivo.
- **Critérios de graduação:** abas Infantil e Adulto, regra oficial só para leitura e critérios da academia editáveis pelo dono, com as sugestões da IBJJF (trimestral e quadrimestral).
- **Equipe:** "Aprova graduações" com interruptor para o dono; aviso quando falta a ficha de professor com faixa.
- **Lista de alunos, cabeçalho da ficha e início:** faixa atual (ou a declarada, com o rótulo "declarada"); card "Graduação" no início e item no menu.
- **Banco:** 4 tabelas (`belt_systems`, `belt_levels`, `graduations`, `student_ranks`), regras oficiais da IBJJF v3.3 em tabela privada, 7 RPCs, histórico imutável, trigger do aprovador e seed com o login `demo.aprovador@beltflow.test`. Migrations `20261221000100` a `20261221000500`.
### Segurança
- Só o dono altera a ficha de professor de quem aprova graduação (S4-SEC-01).
### Desempenho
- Elegibilidade de 500 alunos com 20 mil presenças em cerca de 190 ms no banco local (eram 4,3 s na primeira versão).
### Testes
- 1399 unitários, 966 asserções pgTAP (446 novas), 83 E2E (26 novos da graduação, computador e celular), 99 mutações e 28 sabotagens, todas pegas. Relatório: `docs/sprints/SPRINT_04.md`.

## 0.4.0 — 2026-12-18 — Sprint 03: turmas, horários, aulas e frequência
### Adicionado
- **Chamada (`/attendance`):**
  - as aulas do dia no fuso da academia, da grade e extras, cada uma com status e a ação certa (abrir, continuar, ver ou corrigir);
  - "Chamadas em aberto" dos 7 dias anteriores, "Aula extra" e consulta dos últimos 30 dias.
- **Chamada da aula, pensada para o celular:**
  - Presente, Falta e Justificada com 56 px, gravando a cada toque, sem recarregar a página;
  - "Marcar todos presentes" (ou "Marcar restantes", que nunca passa por cima de marcação não salva), contagens ao vivo, matrícula em cada linha, menor e experimental sinalizados, "Afastados" à parte e inclusão de avulso;
  - fechar com confirmação (quem ficou sem marcação leva falta), cancelar com motivo e trocar o professor da aula;
  - falha de gravação visível e recuperável: "Não salvo: Falta.", "Tentar de novo", "Tentar todas" e aviso no topo da academia se a falha acontecer depois de sair da chamada (também pelo voltar do navegador), com o link de volta;
  - gravação sem resposta (conexão caída, 20 s sem resposta) deixa a linha em dúvida ("Sem confirmação: Falta.") até o banco confirmar, porque a marcação pode ter sido gravada; a fila espera a gravação presa, e uma marcação antiga nunca vence uma nova;
  - formulários da chamada sem conexão mostram o erro e mantêm a chamada na tela; o foco vai para o próximo controle depois de "Tentar de novo", "Tentar todas" e "Marcar todos";
  - janela de 48 h do professor, com aviso; dono e admin corrigem sem prazo;
  - aviso de aula que ainda não começou ("Esta aula começa às 19:00.") e, ao fechar antes do fim, de aula que ainda não terminou, sem bloquear.
- **Turmas:** lista e arquivadas; cadastro e edição com a grade semanal (React Hook Form); página da turma com matrículas, busca com aviso de faixa etária, grade e últimas aulas.
- **Ficha do aluno:** seções "Turmas" (matricular e remover) e "Frequência" (percentual dos últimos 30 dias, contagens e últimas aulas para a equipe; só o percentual para o financeiro).
- **Início e menu:** card "Chamadas de hoje", com os outros cards numa coluna ao lado no computador, e os itens "Chamada" e "Turmas".
- **Banco:**
  - 5 tabelas (`classes`, `class_schedules`, `class_enrollments`, `class_sessions` e `attendance`) com RLS, grants explícitos, FKs compostas e auditoria;
  - 10 RPCs, com abertura de aula idempotente, registro único por aluno e aula e falta gravada ao fechar;
  - migration `20261220000100`; seed com 3 turmas, grade, matrículas, 18 aulas e 161 presenças fictícias.
- **Testes:** 1225 unitários (774 novos, inclusive um teste de modelo da chamada), 520 asserções pgTAP (330 novas) e 58 E2E (40 novos, desktop e celular; o do aviso de aula que ainda não começou só roda antes das 22:30).
- **Scripts de verificação:** `scripts/db-mirror-mutations.mjs` (52 mutações, todas pegas) e `scripts/pgtap-sabotage.mjs` (12 sabotagens, todas pegas), também no CI. Os scripts das capturas das Sprints 02 e 03 também estão no repositório.
- **Documentação:** relatório `docs/sprints/SPRINT_03.md` com capturas, contratos da sprint, revisão de UX, decisões de implementação e das revisões, DATABASE e SECURITY atualizados.

### Segurança
- Revisão adversarial do banco: 1 achado médio (o financeiro remontava a chamada pelo resumo) e 5 baixos ou informativos, todos corrigidos com teste.
- Revisão de segurança do app: 3 achados baixos e 5 informativos, corrigidos ou aceitos e documentados; toda ação confere o id contra a academia da URL antes da RPC.
- O financeiro recebe só o percentual de frequência também no banco (D-S3-10).
- Revisão final em 4 lentes (chamada, segurança, páginas e testes): 23 achados, todos confirmados por verificadores independentes e corrigidos com teste. Entre eles: "Sair" é um POST nativo para `/auth/sign-out`, que confere a origem e recarrega a página (a marcação não salva de um usuário nunca passa para quem entra depois na mesma aba); só chaves de erro conhecidas chegam ao navegador; o id da matrícula não vai mais à ficha do aluno.
- Segunda revisão das correções, em 3 lentes: 24 achados confirmados, 22 corrigidos com prova por mutação e 2 para decisão. "Sair" nunca falha aberto (com o servidor de autenticação fora, a sessão sai deste aparelho mesmo assim); cookies de sessão HttpOnly; o proxy não redireciona Server Actions e cada ação exige a própria sessão; a gravação da chamada recusa outra conta conectada na mesma aba.
- Terceira revisão, com um teste de modelo de milhões de passos sobre a chamada: 30 achados confirmados, 20 corrigidos com prova por mutação. "Sair" encerra só a sessão deste aparelho (decisão do fundador), apaga os cookies de verdade e espera no máximo 3 s pelo servidor de autenticação; cookies de sessão Secure em HTTPS; a troca de senha exige sessão. Fica para decisão do fundador a defesa no banco contra a inversão de marcações.

### Alterado
- Menu, botões do cabeçalho e logotipo com 44 px de altura; página de não encontrado dentro da academia, com o menu.
- `getAcademySettings` lança erro quando a leitura falha, em vez de usar o fuso de São Paulo em silêncio.
- Erro inesperado numa página da academia troca só o conteúdo (cabeçalho, menu e aviso ficam), com "Tentar de novo".
- Horários ("10:00–11:00") nunca quebram no travessão; textos de arquivar turma dizem que as aulas já abertas continuam na Chamada.
- `SubmitButton` não destrava durante o envio quando recebe `disabled={false}`.
- "Tentar de novo" (e "Tente de novo") com o mesmo ícone em todo o app; botão destrutivo com contraste de pelo menos 4,5:1 também no hover.
- Recarregar ou fechar a aba pergunta antes em qualquer página quando há marcação de chamada não salva; o aviso do topo da academia mostra até 3 marcações por chamada.
- Todo formulário do app, sem conexão, mostra o erro nele mesmo e guarda o que foi digitado (nunca a senha); as páginas de erro dizem o mesmo, com "Tentar de novo" e "Voltar ao início".
- Gravação presa na chamada: a tela explica a espera, as marcações seguintes aparecem "Na fila", e fechar a chamada espera com o motivo.

## 0.3.0 — 2026-12-18 — Sprint 02: alunos, responsáveis, professores e configurações
### Adicionado
- **Alunos:**
  - lista com busca sem acento (também por matrícula), filtros de status, paginação e arquivados;
  - cadastro e edição com React Hook Form, aviso de menor, faixa e grau declarados e registro de ciência de uso dos dados;
  - ficha completa: foto, dados, status com motivo, arquivar, responsáveis, observações privadas, histórico e ciência.
- **Responsáveis:** vincular existente, cadastrar e vincular numa transação só, editar com retorno à ficha e desvincular (o único responsável legal de um menor ativo fica travado, com explicação).
- **Professores:** lista, cadastro, edição, ativo ou inativo, e ligação ao acesso de um membro da equipe.
- **Configurações da academia:** nome, fuso horário (16 fusos do Brasil), telefone, cidade e UF.
- **Início:** card "Alunos ativos", com os experimentais, e o atalho "Cadastrar aluno".
- **Banco:**
  - 8 tabelas novas com RLS, enums de status, parentesco e faixas, busca com `unaccent` e `pg_trgm`;
  - 14 RPCs, matrícula sequencial e histórico de status imutável;
  - bucket privado de fotos com policies por papel;
  - migrations `20261219000100`, `20261219000200` e `20261219000300`.
- **Componentes:** `PhoneField` (máscara BR), `TextareaField`, `Textarea`; menu da academia com a seção atual marcada e, no celular, numa linha com rolagem lateral.
- **Testes:** 451 unitários (407 novos), 190 asserções pgTAP (134 novas) e 18 E2E (12 novos), com sabotagens comprovadas.
- **Documentação:** relatório `docs/sprints/SPRINT_02.md` com capturas, decisões D-S2-1 a D-S2-9, ADR-0009, decisões de implementação e da revisão de segurança, DATABASE e SECURITY atualizados.

### Segurança
- Revisão em 4 lentes com verificação adversarial. Corrigidos:
  - open redirect no `next` do login (Sprint 01);
  - motivo do status só para a equipe;
  - foto com caminho estrito, sem sobrescrita, regravada no servidor (sem EXIF/GPS) e só com responsável legal para menores;
  - injeção em `mailto:`;
  - CHECKs mais estritos;
  - professor só ligado a acessos de equipe.
- O arquivo de foto é conferido pela assinatura dos bytes, não pelo tipo informado.

### Alterado
- `<select>` nativo com o visual dos campos de texto; caixa de marcação com área de toque de 44 px; página de Equipe no mesmo padrão de cabeçalho.
- `sharp` vira dependência explícita (já vinha com o Next).
- Telefones fictícios do seed passam para o DDD 20, não atribuído no Brasil.

## 0.2.0 — 2026-12-18 — Identidade visual v3
### Adicionado
- Identidade v3 do zero: brief, filosofia visual, lettering próprio "beltflow", símbolo "fl", ícones de app, favicon, patches, grafismo "linha de fluxo", templates e tokens.
- Manual de marca v3 (PDF, 12 páginas).
- Exportações pelo Adobe Illustrator: 21 arquivos `.ai` e 21 PDFs vetoriais. PNGs de 16 a 2400 px.
- Prancha de conceitos (3 rotas, 4 temas) como registro da decisão.
- Skill do projeto `beltflow-brand` (logo, cores, tipografia, voz, imagem e movimento).
- App:
  - tema "Tatame azul" claro e escuro;
  - fonte Manrope;
  - logotipo oficial;
  - `favicon.ico`, `icon.svg`, `apple-icon.png` e `manifest`;
  - landing nova;
  - tokens de faixa e de estado;
  - `prefers-reduced-motion` global.

## 0.1.0 — 2026-12-18 — Sprint 01: Fundação
### Adicionado
- Aplicação Next.js 16 (App Router, TypeScript strict, Tailwind 4, shadcn/ui) com identidade BeltFlow (claro/escuro, Space Grotesk + Inter, contraste AA).
- Autenticação por e-mail e senha: cadastro com confirmação, login, logout, recuperação e troca de senha.
- Modelo multi-tenant: `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`, com RLS em todas as tabelas e escrita sensível só por funções SQL.
- Área do Super Admin para criar academia e gerar convite do dono (piloto sem autocadastro).
- Convites por link de uso único (hash SHA-256, 7 dias, preso ao e-mail confirmado); aceite, revogação.
- Gestão de equipe: listar membros, alterar papel, remover membro, convites pendentes.
- Auditoria automática de academias, vínculos, convites e Super Admins.
- Testes: 56 asserções pgTAP (RLS, isolamento, papéis, convites), 44 testes unitários (Vitest), 6 testes E2E (Playwright, desktop e celular).
- CI no GitHub Actions (lint, typecheck, unit, build, pgTAP, db lint).
- Documentação: DECISIONS (D1–D11, ADR-0001 a 0007), DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, relatório da sprint.

### Segurança
- Cabeçalhos HTTP de segurança; proteção contra open redirect; mensagens sem enumeração de contas; privilégios padrão revogados para tabelas futuras.

## 0.0.1 — 2026-12-17
- Kit de planejamento inicial BeltFlow.
- PRD, negócio, outcomes, arquitetura, banco, segurança, design, roadmap, piloto e instruções Claude.
- Nenhum código de aplicação implementado ou testado.
