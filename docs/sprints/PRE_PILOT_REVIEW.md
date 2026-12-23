# Revisão geral antes do piloto

> De 21 a 22/12/2026, com o fundador ausente na maior parte do tempo ("siga todo o trabalho! sem me pedir permissão para nada"). Branch `feature/sprint-10d-batch-enrollment`, com a Sprint 10d. Integrada em `develop` pelo PR #27 em 22/12/2026.
> Decisões tomadas sem ele: `docs/DECISIONS.md`, "Revisão geral antes do piloto", R1 a R19 e as perguntas P1 a P7.

## Por que esta revisão

O `docs/PILOT.md` manda priorizar defeitos e problemas de uso antes de recursos novos. Cada sprint tinha sido revisada sozinha; ninguém tinha olhado o sistema **inteiro**, do jeito que uma academia vai usar: importar a base, abrir turmas, fazer chamada por semanas, cobrar, graduar, suspender, voltar.

## Como foi feita

1. **Prova de fuso.** Servidor em outro fuso (Tóquio e Pago Pago), porque a Vercel roda em UTC: 916 páginas visitadas e a suíte de telas inteira.
2. **Ensaio do primeiro dia.** Uma academia vazia, 111 alunos fictícios numa planilha, turmas, chamada, planos e graduação, medindo toques e tempo.
3. **Duas rodadas de revisores**, cada um com um olhar diferente: vida do aluno, vida da equipe, primeiro mês, dinheiro, concorrência, falhas de rede e de banco, desfazer, celular, linguagem, regra da IBJJF, LGPD, nuvem, volume, redefinição de funções, testes que dependem do calendário.
4. **Um verificador por revisor**, com a tarefa de derrubar cada achado. Só o que sobreviveu foi corrigido.
5. **Correção por frentes**, cada uma dona dos seus arquivos e com um banco só dela. Depois, um revisor cético tentou quebrar a correção, e outra rodada resolveu o que ele provou.
6. **Conferência de tudo junto**, do banco às telas (seção "Evidências").

### Duas interrupções

O limite de uso da conta derrubou dez agentes às 06:28 de 22/12. As frentes foram retomadas às 10h do ponto em que pararam, conferindo item por item o que já estava feito. Depois disso, **todas as frentes tiveram um revisor separado de quem escreveu**. O que não teve uma segunda revisão foi o ajuste feito em resposta a ele: ficou com os testes de quem ajustou e a conferência do conjunto.

## Os números

- **119 achados** de 16 revisores. 107 passaram por um verificador: **101 confirmados, 6 confirmados em parte, nenhum refutado**. Os outros 12 foram direto ao primeiro lote. A tabela agrupa os que tinham a mesma causa.
- Os revisores das correções acharam mais problemas antes de qualquer envio, todos corrigidos. Os que mais importavam: importar a planilha e ligar um plano pela ficha no mesmo instante podia derrubar uma das duas gravações; "Gerar de novo" podia cobrar quem alguém tinha acabado de cancelar; a edição do responsável com a tela velha devolvia o e-mail antigo; o portal mostrava "0% de presença" ao lado de "1 presença".
- A última rodada de telas pegou mais um, criado por um dos ajustes do dia: um erro antigo continuava ao lado de "Chamada fechada". Corrigido, com teste.

## O que foi achado e corrigido

A gravidade é a que o verificador confirmou.

### Primeiro dia da academia

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Importar a planilha transformava a base antiga inteira em "Novas matrículas" do mês (99 no ensaio) | A conta usa a data de matrícula; aluno da planilha sem data não conta, e a prévia avisa quantos são |
| Alta | A academia do piloto nascia "Em teste", com preço e limite de 50 alunos, e nada a colocava em "Piloto" | "Colocar em piloto", na assinatura da academia: sem cobrança e sem limite de alunos, com a data combinada e um aviso quando ela passa |
| Alta | Link do convite do dono perdido, vencido ou com e-mail errado deixava o mestre do lado de fora | A Plataforma mostra "Donos que ainda não entraram", com "Gerar novo convite" e o e-mail corrigível; o link antigo cai na hora |
| Alta | O link do e-mail só funcionava no navegador do cadastro, e o antivírus do e-mail podia gastá-lo antes | O link abre uma página do app com um botão, em qualquer aparelho; só o toque no botão gasta o link |
| Alta | Criança importada sem responsável ficava inativa para sempre, sem a tela dizer o que faltava | A importação, a resposta ao vincular o responsável legal e a ficha dizem para mudar o status para Ativo, com atalho; nada muda sozinho |
| Alta | Importação errada não tem desfazer | Não foi feito agora: a prévia mostra tudo antes de gravar, e reenviar não duplica (pergunta P2) |
| Média | As dicas dos "Primeiros passos" não diziam o que marca cada passo | Cada dica diz o que marca o passo: telefone, cidade e UF pelo nome, e a planilha já no primeiro aluno |
| Baixa | A importação mandava escolher no Excel uma opção que não existe em português | A tela cita a opção com o nome que o Excel em português mostra |

### Chamada e frequência

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Chamada que ninguém fecha contava só as presenças: a frequência ia para 100% e quem faltou sumia | Só conta aula com a chamada fechada, em todas as telas, no portal e nos Resultados. O Início mostra ao dono as chamadas abertas de outros dias |
| Média | Aula cancelada por engano não voltava, e a tela não avisava | "Reabrir aula", com confirmação; o professor, até 48 horas depois da aula |
| Média | Aula aberta na turma errada não podia ser desfeita depois da primeira marcação | "Desfazer marcações", inclusive com outro aparelho marcando ao mesmo tempo |
| Média | Sem sinal, sair da chamada perdia o aviso de marcação não salva | O aviso sobrevive à recarga da página, e "Sair" pergunta antes de apagar o que não foi salvo |
| Baixa | Fechar chamada atrasada dava falta a quem estava afastado no dia da aula | A falta exige que o aluno estivesse ativo ou experimental na hora da aula |
| Baixa | A busca de avulso dizia "Nenhum aluno encontrado" para a criança importada que estava inativa | A busca manda conferir a lista da turma e os Afastados, e diz quem ativa o aluno inativo |

### Dinheiro

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Mensalidade gerada depois do dia de vencimento já nascia vencida, com cerca de 100 avisos de cobrança na primeira semana | A mensalidade nova nunca nasce vencida: se o dia já passou, vence 7 dias depois de hoje |
| Alta | Mensalidade cancelada travava o mês do aluno, e o mês todo cancelado aparecia como "pago" | A cancelada não trava mais o mês. "Gerar de novo" pede confirmação à parte e só vale para quem a tela mostrou. Mês todo cancelado não aparece como pago |
| Alta | Plano, desconto ou vencimento ligado errado não tinha conserto no mês em que começou | "Anular ligação", com motivo, enquanto não há mensalidade valendo; depois, liga de novo no mesmo dia |
| Média | Quem saiu continuava sendo cobrado, sem aviso a quem gera o mês | "Gerar mensalidades" lista quem saiu e ainda seria cobrado, com o link para a ficha |
| Média | Resposta perdida: a tela mandava tentar de novo, e o pagamento entrava em dobro ou com o valor errado | O segundo envio diz que o pagamento já estava registrado e não grava outro; valor diferente é recusado |
| Baixa | O mesmo problema na cobrança da BeltFlow | O mesmo conserto na fatura da BeltFlow; estender o teste com a tela velha é recusado |

### Avisos e Resultados

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | "Está sem treinar" abria para quem não perdeu aula nenhuma: a turma inteira depois do Carnaval, e toda semana quem treina uma vez por semana | O aviso só abre para quem perdeu pelo menos uma aula da turma |
| Média | Professor convidado sem ligação com a ficha não recebia aviso nenhum, e a tela dizia que estava tudo em dia | Ações, Campeonatos e Equipe dizem o que falta ligar e a quem pedir |
| Média | "Antes do BeltFlow" mostrava 0 e R$ 0,00 num mês em que a academia nem existia no sistema | Mês de antes do BeltFlow sem registro mostra "Sem dados" |
| Baixa | Desarquivar um aluno abria "possível abandono" no mesmo dia e mudava a retenção de meses passados | Desarquivar recomeça a contagem dos dias. A retenção dos meses em que ele esteve arquivado volta a contá-lo (limite registrado) |

### Graduação e certificados

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Ao confirmar a primeira faixa, o app mandava o próprio dono "pedir ao dono", sem dizer que faltava ligar a ficha de professor | O dono lê o caminho dele: abrir (ou cadastrar) a própria ficha em Professores e escolher o seu nome em "Acesso ao painel" |
| Alta | O portal dizia "Aprovado por" na faixa que o aluno já tinha, quando a pessoa só confirmou o ponto de partida | O ponto de partida diz "Faixa que o aluno já tinha, confirmada por"; "Aprovado por" ficou só para as graduações dadas na academia |
| Média | Marcar a exceção oficial não mudava a prévia: a tela pedia justificativa para uma graduação que o banco grava dentro da regra | Marcar a exceção tira o selo da IBJJF da prévia e deixa a justificativa opcional; se ela não cobrir o que falta, o banco pede |
| Média | Na roxa, a exceção "cinza, amarela ou laranja" era lida como laranja e liberava a marrom sem o tempo mínimo | Na roxa, a caixa diz "Foi faixa laranja no infantil (antes do app)"; nas outras faixas continua como era |
| Média | Na virada do ano, a graduação de dezembro não oferecia as faixas infantis a quem ainda tinha 15 anos na data | Com data passada, a tela mostra os destinos, a idade e os selos daquela data |
| Média | A confirmação de anular dizia que "a faixa volta à anterior" mesmo na faixa recém-confirmada, e não avisava que o certificado é cancelado junto | A confirmação diz o que acontece com a faixa (inclusive "volta para Faixa a confirmar") e que o certificado é cancelado junto |
| Média | Nome do mestre errado na assinatura não se corrigia cancelando e emitindo de novo, como a tela mandava | As telas dizem o caminho certo (corrigir a ficha, anular e aprovar de novo) e mostram quem assina antes de aprovar. Mudar a regra é pergunta P3 |
| Baixa | Com uma faixa adulta fora de uso, pular a etapa saía como dentro da regra oficial | Pular a faixa desligada leva o selo da IBJJF e pede justificativa, no banco e na tela (R19) |
| Baixa | A prévia de faixa pulada no adulto errava o selo no fim da ordem oficial | A prévia usa a mesma ordem do banco: os selos mostrados são os que ficam no registro |
| Baixa | As faixas do 7º ao 10º grau apareciam com "Sem graus" sob o título "Regra da IBJJF" | As telas dizem a que graus da preta cada faixa equivale (7º; 8º; 9º e 10º), e a ficha de professor só oferece esses |
| Baixa | A tela de critérios citava dois sistemas de graus infantis, e a versão 3.3 sugere três | O texto cita os três e diz que o mensal, de 11 graus, não está disponível (pergunta P4) |
| Baixa | Com o armazenamento fora do ar, o certificado saía sem o logo e sem aviso | Falha do serviço de arquivos abre um aviso para tentar de novo, em vez de um certificado sem o logotipo |

### Equipe, convites e portal

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | Suspender a academia tirava o portal do ar, embora a decisão aprovada diga que ele continua legível | A leitura do portal continua com a academia suspensa ou encerrada; convite e aceite novos continuam recusados |
| Média | O convite criado por quem foi removido da equipe continuava valendo por até 7 dias, e a pessoa voltava por ele | Os convites pendentes da equipe caem com quem sai ou é rebaixado, e a lista mostra quem convidou |
| Média | Link do convite da equipe perdido dava "já existe um convite pendente" e mais nada | A tela avisa que o link só aparece na criação e manda revogar e criar outro; o convite pendente já aparece com o botão |
| Média | As telas diziam que o convite "foi enviado" por e-mail, e o app não manda e-mail de convite | Todas as telas dizem que o BeltFlow não manda o convite por e-mail: quem cria copia o link e envia |
| Baixa | "Remover" não dizia que o acesso acaba na hora, e "Revogar" agia no primeiro toque | Remover e revogar pedem confirmação e dizem antes o que acontece; trocar o papel avisa o que a pessoa perde |
| Baixa | Aceitar de novo depois de perder a resposta, revogar no instante do aceite e trocar o e-mail ao mesmo tempo davam resposta errada ou travavam | Aceitar de novo entra na academia sem gravar nada; revogar espera o aceite; as travas seguem uma ordem só |
| Baixa | A ficha dizia "Acesso ativo" para aluno cancelado, quando o portal já o bloqueou | A ficha diz "Acesso suspenso" e o que acontece se o aluno voltar |

### Alunos e responsáveis

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | Corrigir um dígito no meio do telefone jogava o cursor para o fim e gravava outro número | O cursor fica depois do mesmo dígito, em todas as telas com telefone |
| Média | Reenviar um cadastro depois de perder a resposta criava a ficha em dobro, e aluno repetido não tinha aviso | Aluno com o mesmo nome e nascimento gera um aviso com a ficha que já existe, antes de gravar; o responsável repetido é reaproveitado. Interessado, professor e evento ainda podem repetir: a mensagem de resposta perdida manda conferir antes |
| Média | O segundo irmão criava outra ficha do mesmo responsável, e o convite do portal dela era recusado | O mesmo e-mail na academia é a mesma pessoa: o segundo filho usa a ficha que já existe (R10) |
| Média | Salvar uma tela aberta antes gravava por cima do que outra pessoa mudou | Aluno, responsável, turma e professor recusam a tela velha, sem perder o que foi digitado |
| Média | Branca e cinza e branca vão até o 5º grau no app, mas a ficha só aceitava até o 4º | A ficha aceita o limite do banco (10) na branca e nas infantis, e grau antigo não trava a edição |
| Média | "Matrícula" era o número do aluno e também a entrada na turma | O cadastro diz "número de matrícula" e que o próximo passo é colocar o aluno numa turma |
| Baixa | O parentesco do único responsável legal de um menor ativo não podia ser corrigido | "Mudar parentesco" corrige o parentesco e a marca de responsável legal, com as mesmas travas de antes |
| Baixa | Na academia suspensa, desvincular o responsável não funcionava, embora seja um pedido de titular | A confirmação funciona na suspensa, como o banco já aceitava; com foto de menor, a tela diz o que fazer antes |
| Baixa | Em produção, o link de 5 minutos da foto da criança podia continuar abrindo depois de vencer | A foto sai por uma rota do app que confere o papel, sem link e sem ficar guardada |

### Celular

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | Nos formulários longos, o erro aparecia fora da tela, e parecia que o botão não fez nada | A tela rola até o primeiro campo com erro, ou até a mensagem |
| Média | Com sinal fraco, tocar numa aba, num aluno ou numa aula não mostrava nada até o servidor responder | O item tocado mostra um fio de carregamento |
| Média | Depois de uma publicação, a aba aberta dizia "confira a conexão" em todo formulário | A mensagem diz que o app foi atualizado e manda recarregar; a chave dos formulários deixou de mudar a cada 14 dias |
| Baixa | No Android, voltar com o menu aberto trocava a página por baixo dele ou saía do app | Voltar fecha a folha primeiro (Chrome e Edge) |
| Baixa | O texto do "Fale com a BeltFlow" sumia ao fechar a folha | O texto fica até ser enviado |
| Baixa | Os atalhos paravam com o título escondido atrás do cabeçalho | O título aparece inteiro |
| Baixa | Com "reduzir movimento" ligado, os esqueletos piscavam sem parar | Ficam parados |
| Baixa | Login, portal e site baixavam na primeira visita código que a tela não usa | A tela de login e o site deixaram de baixar o que só serve depois de entrar |

### Entrada e conta

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Quem chegava por um link de convite não conseguia sair: "Pedido recusado", e a sessão continuava aberta no aparelho | O "Sair" funciona em qualquer tela, inclusive logo depois de aceitar o convite |
| Média | Com o serviço de login fora do ar, a senha certa recebia "E-mail ou senha inválidos" | A tela diz que o serviço de login não respondeu e que a senha pode estar certa |
| Média | "Esqueci minha senha" e "Criar conta" prometiam um e-mail que podia nem ter saído | As duas telas só prometem o que aconteceu: serviço fora é dito, e quem já tem conta recebe a saída certa |
| Média | Quando o banco falhava, o app dizia que a página, o aluno ou o convite não existe | Falha de leitura mostra a tela de erro, com "Tentar de novo" |
| Média | A conta de login não tinha caminho de exclusão nem termos para a equipe | A exclusão a pedido diz qual conta de login falta apagar, com o passo no roteiro. Os termos para a equipe esperam o advogado (P1) |

### LGPD e exportação

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Alta | Apagar um aluno a pedido do titular era obrigatório antes do piloto, não existia e tinha sumido da lista do que falta | O operador apaga a pedido com um roteiro que mostra antes o que muda; o nome e os contatos somem, os fatos da academia ficam sem nome. Voltou a ser condição para dado real |
| Média | As notas sobre a criança ficavam para sempre no interessado que virou aluno | As notas somem na hora da matrícula, e a tela avisa antes; as de quem já tinha virado aluno foram limpas |
| Média | A exportação deixava assuntos de fora sem avisar | A tela e o LEIAME listam o que não vai no arquivo (15 itens), e um teste acusa dado de aluno que não esteja em nenhuma das listas |
| Média | Trocar os textos provisórios pelos do advogado deixava quem já aceitou sem aviso e sem novo registro | Cada versão dos textos fica guardada; o portal ganhou "Termos e privacidade" com as anteriores, e a ficha mostra o texto que a pessoa confirmou. Pedir novo aceite é pergunta P5 |
| Baixa | Os textos pararam antes de foto, certificado e campeonato, e prometiam avisar quando mudassem, sem ter como | Os textos do portal e do cadastro citam certificados, campeonatos e contato, em versão nova, e não prometem mais aviso. A foto continua à parte (consentimento) |
| Baixa | O código do IP de quem usa o formulário só era apagado quando chegava outro pedido | A rotina diária apaga o código em no máximo dois dias |
| Baixa | Com a sessão encerrada, exportar dizia "tente em alguns minutos", o que nunca funcionaria | A tela diz que a sessão expirou, com o link para entrar de novo e voltar à exportação |

### Nuvem e roteiro da subida

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | O roteiro não trazia os limites de e-mail nem os dados do SMTP: o 31º cadastro da hora seria recusado | Números e campos no roteiro (0.2, 3.4 e 3.6) |
| Média | O roteiro contava com um pedido de senha do banco que o CLI não faz: o login dá acesso ao banco inteiro | Cada sessão termina com `unlink` e `logout` |
| Média | Nenhum passo enviava o formulário do site, e um segredo errado passaria com tudo verde | Entrou na conferência do dia (6.6) |
| Média | A lista esperada do Security Advisor estava errada: seriam cerca de 146 avisos, não um | Lista gerada do banco em `docs/SECURITY_ADVISOR.md`, que o CI confere a cada PR |
| Média | O inventário que vai ao advogado estava velho e não citava as cópias que só existem na nuvem | Reescrito, com o prazo de cada cópia |
| Média | "Voltar atrás" existia em duas etapas só | Existe em todas |
| Baixa | O roteiro mandava arquivar academia e misturar plano pago e gratuito na mesma organização, e nenhum dos dois existe | Corrigido no roteiro (6.8 e 0.3) |
| Baixa | A Vercel usaria o Node 26, as prévias ficariam com o banco vazio e o Secret scanning não existe em repositório privado de conta pessoal | Node fixo no 24, um banco e um roteiro próprios para as prévias, e o CI procura chaves em todos os commits |

### Testes

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | Os 2 testes da assinatura no celular nunca rodavam, e eram citados como prova | Roda no projeto do celular, e um teste cruza a configuração com os arquivos para nenhum outro ficar de fora |
| Média | 12 funções que gravam não tinham teste com alguém de outra academia | pgTAP 59 cobre 21 funções (o conserto achou mais nove) e lê o catálogo do banco: função nova sem teste entre academias deixa o CI vermelho |
| Média | Um teste do banco venceria em 15/07/2027 e deixaria o CI vermelho | As datas do teste acompanham o dia em que ele roda |
| Baixa | Dois testes de tela falhavam em dias certos do calendário (31/12 e dia 1º) | As datas partem da conta que o teste usa, e o texto do mês vazio também passa |

### Achados durante as correções

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Média | Com o celular no modo escuro, o texto sobre o azul claro quase sumia (abas, filtros, dia escolhido), e as medalhas ficavam ilegíveis | A cor do texto acompanha o tema; medido de novo nos dois temas, sem nenhuma falha |
| Média | Um link armado (`next=/.//site`) levava a pessoa a outro site depois do login | Fechado, com cinco variações no teste |

### Textos

| Gravidade | O que estava errado | O que foi feito |
|---|---|---|
| Baixa | A mesma coisa tinha nomes diferentes em telas diferentes; a tela Frequência era chamada de "Chamada" em vários botões | "Frequência" é a tela; "chamada" é a lista de presença de uma aula |

## O que ficou de fora, e por quê

- **Desfazer uma importação inteira** (P2). Precisa de regra para o que já foi usado depois: chamada, mensalidade, faixa. Até lá: importar três alunos primeiro, conferir as fichas e só então mandar a planilha toda.
- **Trocar o nome que assina os certificados antigos** (P3). Hoje fica a cópia do dia da graduação, regra que o fundador aprovou.
- **Termos para a equipe** (P1) e **novo aceite quando os termos mudarem** (P5). Esperam o texto do advogado.
- **Mais arquivos na exportação** (P6). A tela e o LEIAME agora dizem tudo o que não vai.
- **Apagar uma academia inteira.** A exclusão a pedido vale para um aluno, um responsável ou um interessado. Encerrar uma academia e apagar tudo ainda não tem ferramenta: precisa existir antes do prazo que o termo do piloto prometer. **Feita em 23/12/2026:** `docs/OPERATIONS.md`, seção 10.
- **Tema escuro com desenho próprio.** Agora tudo dá para ler, mas o desenho pensado para o escuro continua para depois, como o fundador decidiu.
- **CAPTCHA no cadastro aberto.** Continua para antes do lançamento.

## Evidências

### Antes de corrigir (código do `develop`, `c6e9d0f`, mais a chave de serviço, `be511ee`)

| Prova | Resultado |
|---|---|
| Servidor em Tóquio, 916 visitas com cinco papéis | Nenhuma página com erro, nenhuma data no dia errado |
| Suíte de telas com o servidor em Pago Pago | 224 passaram, 17 pulados por projeto, 0 falhas |
| Ensaio do primeiro dia, academia vazia e 111 alunos fictícios | Importação gravada em 259 ms; 2 toques e 12 teclas por aluno para matricular; 7 toques por aluno para ligar o plano. Virou a Sprint 10d |
| Testes de celular no motor do Safari (WebKit, iPhone 13) | 81 testes: 64 passaram, 14 só rodam no computador e 3 falharam por um atropelo do próprio Playwright; os 3 passaram na repetição (6 de 6) |
| Acessibilidade medida com o axe-core, tema claro, 356 visitas com oito papéis, menus e folhas abertos | 0 falhas de contraste |
| O mesmo no tema escuro, celular | 186 falhas, todas de duas causas: branco sobre o azul claro e as medalhas. Corrigidas |
| Procura de chaves em todos os commits das 21 branches do GitHub | Nenhum segredo |
| Chave de serviço, depois da `20270101000100` | Tabela por REST: recusada (403). Login e arquivos: continuam funcionando |

### Depois de corrigir

Medido em 22/12/2026, com a revisão e a Sprint 10d juntas, que é como as duas vão para o `develop`.

| Prova | Resultado |
|---|---|
| Tipos, lint e build | Limpos |
| Testes unitários | 4.994 passaram, 2 pulados de propósito |
| Banco (pgTAP) | 63 arquivos, 4.512 asserções, 0 falhas. Só com a revisão: 61 arquivos, 4.197, 0 falhas |
| Sabotagens do banco (o teste tem de pegar o defeito posto de propósito) | 1.036, todas pegas |
| Mutações do espelho SQL e TypeScript | 283, todas pegas |
| Telas, computador e celular | 263 passaram, 15 pulados por projeto, 0 falhas |
| Motor do Safari (WebKit, iPhone 13) | 86 testes no aparelho simulado, todos passaram; 14 só valem no computador. Três testes liam a tela antes de a lista chegar e foram corrigidos; o último foi repetido sozinho |
| Contraste com o axe-core | 0 falhas: 212 telas no celular escuro e 233 no computador claro, com oito papéis, mais menus e folhas abertos. A medição para em 170 segundos por grupo, então algumas telas repetidas (outros alunos, outros meses) ficaram de fora |
| Lint do banco, lista do Security Advisor e SQL de produção | Conferidos, sem erro nem aviso |

O axe ainda aponta três avisos de estrutura, sem impacto no contraste: o número de avisos ao lado do item do menu não está no texto lido do mesmo jeito que na tela, os menus que abrem por cima ficam fora das regiões da página, e o atalho "Pular para o conteúdo" continua no documento com uma folha aberta. Ficam para depois do piloto.

### O que não foi provado

- Nada rodou na nuvem: o Supabase e a Vercel da BeltFlow só entram no dia da subida. O roteiro (`docs/CLOUD_RUNBOOK.md`) confere lá o que só dá para conferir lá, inclusive o cabeçalho de IP do formulário do site e o tamanho do arquivo de exportação de uma academia grande.
- Nenhum aparelho de verdade: iPhone e Android foram simulados. O motor do Safari é o do Playwright, não o do iPhone.
- Nenhum leitor de tela: a medição de acessibilidade é automática e não substitui uma pessoa usando.
- A revisão foi feita por agentes. A revisão humana de segurança continua pendente (`docs/SECURITY.md`).
- As perguntas jurídicas estão todas em `docs/legal/DATA_INVENTORY.md`, seção 7. Este relatório não é parecer.
