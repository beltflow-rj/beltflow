# Problemas do financeiro (Bete)

Capturas em `ensaio/financeiro-familia/telas/`. Código a partir de `s18a/`.

## Rodada 1, seg 21/12, 18h50

### Impede
Nenhum erro do app. O caso 1 e o caso 2 param a Bete por falta de orientação.

### Atrapalha

**1. Mensalidade de dezembro do caderno: não há onde registrar, e nada diz isso (documento e tela).**
- Passos: Financeiro (dezembro) e "Registrar vários pagamentos"; ficha do Adriano, em Mensalidades.
- Vi: "Nenhuma mensalidade a receber." e "Nenhuma mensalidade gerada ainda.", sem explicação nem próximo passo. O pagamento só entra em mensalidade gerada, e os planos começam em 01/01/2027. "Trocar de plano" com 01/12/2026 não resolve: a dica pede data depois de 01/01/2027.
- Caminho que sobra (lido no formulário e no SQL, NÃO executado): anular a ligação, ligar de novo com início em 01/12, gerar dezembro e registrar. Mexe no cadastro para anotar um recibo.
- Esperado: o guia dizer "o que é de antes do primeiro mês cobrado fica no caderno", e a tela vazia explicar que os planos começam em janeiro.
- Capturas: r1-02, r1-04. Código: src/components/finance/payments/batch-payments.tsx:407; docs/guides/guia-financeiro.html (passos 3 e 4).

**2. Janeiro adiantado: só gerando janeiro para todos, e o guia não fala disso (documento; decisão de produto).**
- Passos: ficha do Júlio, em Mensalidades; Financeiro, Janeiro de 2027.
- Vi: a ficha não tem como gerar a dele. O app deixa gerar o mês seguinte, mas de todos (81). NÃO gerei.
- Depois de gerar, trocar plano ou desconto de janeiro pede cancelar a mensalidade antes. Quem entrar depois só entra gerando de novo (não duplica).
- Esperado: o guia ter "Pagou adiantado?"; ou gerar uma mensalidade só, pela ficha.
- Captura: r1-09. Código: função SQL `generate_invoices` (gera a academia toda); docs/guides/guia-financeiro.html, passo 3.

**3. Trocar de plano antes do primeiro mês: o botão certo não funciona e o erro aponta para o caminho caro (app).**
- Passos: ficha da Lorena (Mensal desde 01/01/2027) → Trocar de plano → Família → Salvar, com a data que vem.
- Vi: "Começa em" vem com 21/12/2026, data que a própria tela não aceita. O erro diz "Escolha uma data mais à frente". Pela dica da tela, isso deixa janeiro no Mensal: R$ 180 em vez de R$ 120. O caminho que serve é anular a ligação, mas o texto só o indica para "ligado errado".
- Esperado: com o plano ainda não começado, a troca valer desde o início dele; no mínimo, o erro dizer "o plano ainda não começou: anule e ligue ao novo".
- Capturas: r1-12, r1-13. Código: src/components/finance/student/subscription-controls.tsx (SubscribeForm, `current ? today`); src/lib/finance/form-data.ts:80.

**4. Anular e ligar de novo perde o vencimento e a data (app; é o problema 1 do cadastro, repetido).**
- Vi na Lorena e na Fernanda: vem plano vazio, 21/12/2026 e vencimento vazio; as duas eram dia 15. Salvar com 21/12 cobraria dezembro cheio.
- Dar desconto custa 12 ações, e o guia não ensina: diz só "Confira o desconto na ficha".
- Capturas: r1-13-lorena-form, r1-14-fernanda-form. Código: src/components/finance/student/view.ts:107 e 684.

**5. "1 mensalidade será gerada" e não diz de quem (app).**
- Passos: abrir o Financeiro em dezembro.
- Vi: botão laranja, "1 mensalidade, R$ 180,00, vence 28/12". O nome não aparece nem na confirmação. Achei pelo banco: Jonas Teixeira Brum, aluno novo, plano desde hoje. Pagaria R$ 180 em 28/12 e outros R$ 180 em 10/01.
- Risco: a Bete, que espera cobrar só em janeiro, confirma sem saber quem é, ou não confirma e o Jonas fica sem cobrança.
- Esperado: mostrar os nomes quando forem poucos.
- Captura: r1-08. Código: src/components/finance/invoices/generate-invoices.tsx:177-217.

**6. Em Alunos, não se acha o aluno pelo nome da mãe (app).**
- Passos: buscar "claudia peixoto", "CLÁUDIA", "claudia", "luciana queiroz".
- Vi: 0 alunos em todas. O campo diz "nome ou matrícula", então não promete; mas o vazio só diz "Confira a busca". Não é questão de acento.
- A busca por responsável existe no código das listas do Financeiro, que estão vazias hoje. Testar na rodada 6.
- Captura: r1-06-busca-claudiapeixoto. Código: src/lib/data/students.ts:137-149.

### Pequeno
7. **"Entrou há 1019 dias" num experimental** (Cecília; Flávio, 551). A conta usa a data de matrícula da planilha; aqui é o dado do ensaio, mas numa lista real vai parecer erro. Captura r1-08.

### O que está certo
- A prévia de janeiro bate com a conta à mão, antes e depois das mudanças.
- O financeiro pode trocar plano e dar desconto: não precisa chamar o mestre.
- Bloqueados para ela: detalhe da chamada, graduação, certificados, editar aluno, aluno novo, configurações, interessados e foto. Observações não aparecem na ficha. A recusa diz "não existe ou você não tem acesso", sem dizer quem pode.

### Erros do meu script (não são do app)
Nome errado do botão "Confirmar anulação" (nada gravado, refeito). Testei também endereços que não existem (/graduations, /certificates); não contam como prova de bloqueio.

## Rodada 2, ter 22/12, 19h05

### Atrapalha

**8. Bete não consegue fechar o caixa do dia (app).**
- Passos: depois de 6 pagamentos, procurar "o que entrou hoje, por quem e como".
- Vi: não há lista por dia. O Financeiro abre em dezembro com tudo vazio e a Visão geral diz "Nenhuma mensalidade gerada", porque o dinheiro de hoje conta em janeiro, o mês da mensalidade. O melhor que ela tem é Janeiro → Pagas: mostra "Paga em 22/12/2026", mas sem a forma e sem filtro de dia. As duas partes do Everton (dinheiro e Pix) só aparecem na ficha dele.
- Um aluno que pagasse só uma parte não estaria em "Pagas": estaria em "Parciais".
- Quem consegue ver é o dono: Configurações → Histórico → Pagamentos, um a um, com forma e hora, sem total. Para a Bete, essa tela não abre.
- Esperado: "Recebido hoje" no Financeiro, com total por forma de pagamento.
- Capturas: r2-21-pagas, r2-23-home-fim, r2-24-mestre-settings-history.

**9. Não há relatório para o contador que a Bete possa tirar (app; decisão de produto).**
- Vi: exportar é só do dono, e vem tudo num .zip (alunos, contatos, presenças). Imprimir a tela pelo navegador sai com o menu e o mascote, sem a forma de pagamento.
- No arquivo do dono, pagamentos.csv vem com "cash" e mensalidades.csv com "open", códigos em inglês; o LEIAME.txt avisa que são códigos do sistema. Valores e datas estão certos.
- Capturas: r2-22-imprimir, r2-24-mestre-settings-export. Código: src/lib/export/academy.ts.

**10. Aluno que sai depois de gerado o mês: o Financeiro não avisa (app).**
- Passos: gerar janeiro; o mestre muda Vinícius para Afastado e Priscila para Cancelado; abrir Financeiro, janeiro.
- Vi: os dois seguem com R$ 180 em aberto. O cartão do mês não diz nada. (Corrigido na rodada 3: a linha da Priscila diz "aluno cancelado"; a do Vinícius não diz que está afastado.) Antes de gerar, ela lista "Afastados"; depois, não.
- A ficha avisa bem ("cancele a mensalidade de janeiro e depois use Anular ligação"), mas a Bete só chega lá se alguém contar.
- Risco: em 11/01 e 16/01 viram "vencidos" e pedem cobrança a quem saiu.
- Esperado: o cartão do mês listar quem parou e ainda tem mensalidade em aberto.
- Captura: r2-30-gerado-irmaos. Código: src/lib/finance/domain.ts:365 (leftToCancel só vale quando há mensalidade de um mês mais à frente).

**11. Gerar adiantado cria trabalho até 01/01, e nada lembra a Bete (app e documento).**
- Quem entra depois só é cobrado se alguém voltar a janeiro e gerar de novo. O aviso é só o cartão da tela de janeiro, e o Financeiro abre em dezembro.
- Quem troca de plano: a ficha recusa a data de antes. Pelo código, com janeiro já gerado, o plano novo só vale a partir de fevereiro. Para valer em janeiro: cancelar a mensalidade, anular a ligação, ligar ao novo e gerar de novo. A sequência não foi executada.
- Esperado: o guia dizer "gerou antes? No dia 1º, abra o mês e gere de novo".

**5b. Confirmado: outro caso do problema 5.** Clarice entrou hoje com plano desde 22/12. Dezembro voltou a oferecer "1 mensalidade, R$ 120,00", sem nome. Os dois irmãos começam em 01/01.

### O que está certo
- Portal, Ações e Visão geral: nada mudou na conta do Raul, a única do portal. O Miguel é bolsista, então o cartão de mensalidade de quem paga **não foi visto na tela**. Pelo código, quem entrar no portal já vê a de janeiro ("Vence em 10/01/2027"). O app não envia nada sozinho.
- Busca pela mãe, sem acento, funciona no Financeiro: "claudia peixoto" achou a Lívia, "sandra" achou os dois filhos.
- R$ 1.800 no lugar de R$ 180 é recusado. R$ 108 passa como Parcial, e o estorno conserta e guarda o motivo.
- Um Pix para dois irmãos: "Registrar vários", buscar a mãe, marcar os dois, conferir R$ 240,00.
- Gerar de novo criou só os 3 irmãos.

## Rodada 3, qua 23/12, 19h20

### Atrapalha

**12. Não dá para tirar a lista de quem paga no dia 5, nem avisar antes do vencimento (app).**
- Passos: Financeiro, Janeiro, "A receber".
- Vi: a lista vem em ordem de vencimento, então os do dia 5 ficam no topo (11 depois dos pagamentos de hoje). Não há filtro por dia, telefone na linha, cópia nem exportação para a Bete.
- WhatsApp: o botão com mensagem pronta só existe em Ações, para mensalidade JÁ vencida. Na ficha, o telefone é link de ligar, não de WhatsApp. Ela abre 11 fichas, copia o número e escreve do zero.
- Esperado: "Vence nos próximos dias", com Abrir WhatsApp e texto pronto.
- Capturas: r3-06-areceber, r3-07-ficha-telefone. Código: src/lib/actions/domain.ts (só `invoice_overdue`); src/app/app/[academySlug]/students/[studentId]/contact-links.tsx.

**13. Não existe recibo (app; decisão de produto).**
- Vi: nenhuma tela gera recibo e o guia não fala disso. A ficha mostra data, forma, valor e quem registrou, mas sem nada para copiar ou enviar. Print da ficha leva outros dados do aluno.
- O que a Bete manda: uma mensagem escrita à mão. Quem tem portal vê o pagamento lá (pelo código; não visto na tela).
- Captura: r3-09-recibo-everton.

**14. Preço novo só para quem entra: a tela não ensina o caminho (app e documento).**
- Vi: editar o Mensal diz "Mudar o valor vale para as próximas mensalidades. As que já foram geradas não mudam". Pelo texto e pelo código, as de janeiro ficam em R$ 180 e os 52 alunos passam a R$ 190 no próximo mês gerado. Não salvei.
- Caminho certo: criar outro plano. Criei "Mensal 2027", R$ 190; ninguém mudou.
- Sobra um risco: o Mensal de R$ 180 segue na lista de quem cadastra, e só dá para arquivar tirando os 52 alunos dele.
- Esperado: a edição avisar "vale para os 52 alunos; só para os novos, crie outro plano"; e poder fechar um plano para novos.
- Capturas: r3-08-editar-mensal, r3-10-plano-novo. Código: src/components/finance/plans/plan-form.tsx:90.

**15. Tirar a cobrança de um aluno custa 11 toques, em duas telas (app).**
- Vinícius 11, Priscila 11, Clarice 20 (cancelar, anular, religar, gerar de novo). O mesmo motivo é digitado duas vezes.
- Quando o Vinícius voltar, em fevereiro, alguém terá de religar o plano.
- Esperado: "Parar de cobrar", fazendo os dois passos.
- Capturas: r3-01, r3-02.

**5c. De novo sem nome:** depois da Clarice, a tela ofereceu "2 mensalidades, R$ 260,00". A segunda era do Otto, matriculado hoje. Só soube pelo banco.

### Pequeno
16. **Pai que não está no cadastro:** "SERGIO ANTUNES LEAL" não acha ninguém. A busca não tem outra pista (valor, por exemplo), e a Bete não pode cadastrar o pai: precisa perguntar e pedir ao mestre.

### O que está certo
- 12 pagamentos de uma vez: 32 toques, 126 letras. O total que não batia (10 de 12) mostrou na hora que faltavam dois.
- A busca aceita nome abreviado do banco ("marcos s reis", "claudia p ramos") e sem acento. As marcas ficam ao trocar de busca.
- Janeiro cancelado sai do previsto e fica na lista com o motivo.

### Erros do meu script (não são do app)
Nome errado do botão de cancelar, uma leitura antes de a tela carregar, e duas buscas curtas demais ("hugo", "otavio v"). Refeitos; nada gravado errado.

## Rodada 6, sex 01/01/2027, 9h
**17. O dinheiro de dezembro aparece como recebido em janeiro (app; mesma raiz do 8).** Atrapalha.
- Vi: às 9h de 1º/01, sem entrar nada, Visão geral e Financeiro dizem "Recebido R$ 2.502,00". São os 17 pagamentos de 22 e 23/12. Dezembro diz "Nenhuma mensalidade". A tela não explica que conta o mês da mensalidade, não o dia do pagamento.
- Fechar dezembro: só pelo arquivo do dono (pagamentos.csv), somando à mão: 22/12 Pix 500 e dinheiro 280; 23/12 Pix 1.722. Total R$ 2.502,00, sem o estorno de 108. Capturas r6-01-home, r6-05-dez.

**12, de novo:** 11 alunos vencem em 4 dias. Continua sem filtro, telefone na lista ou WhatsApp. Ações diz "Nada pedindo ação agora".

**10, de novo:** a Mônica saiu em 28/12 e o cartão do mês não avisou; só a linha dela ("aluno cancelado") e a ficha.

**Certo:** nada a gerar, nenhuma duplicada; previsto, recebido, a receber, vencido e inadimplência batem à mão.
