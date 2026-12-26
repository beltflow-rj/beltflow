# Levar o repositório para a conta da BeltFlow no GitHub

> Pedido do fundador em 23/12/2026. **Transferido no mesmo dia:** passos 1 a 6 feitos. Regras conferidas nas páginas oficiais do GitHub e da Vercel nesse dia.

> **Situação em 23/12/2026, à noite:** o fundador criou a conta `beltflow-rj` (caminho A). O repositório vazio que ele tinha criado nela foi apagado, e o nome `beltflow` está livre lá. O código, as branches e os 42 PRs chegaram. O PR #43 passou no CI da conta nova e foi mergeado, e a proteção das branches foi ligada (passo 10). O fundador removeu a conta antiga (passo 8). **Falta só o 9 (privado, com o Pro), antes dos dados reais.** Não criar outro `beltflow` na conta antiga.
>
> **Conta gratuita por enquanto** (decisão dele: "vamos usar gratuita a conta do github por enqaunto"). Ele foi avisado da regra da conta única, abaixo. Na gratuita, dá para proteger as branches só com o repositório público. O Pro entra **antes** de tornar o repositório privado, o que vem antes de qualquer dado de aluno.

## Antes de criar a conta: uma regra do GitHub
Os termos do GitHub (seção B.3) permitem **só uma conta gratuita por pessoa ou empresa**, e o fundador já tem uma. Dois caminhos ficam dentro da regra:

| | A. Conta nova da BeltFlow, no plano Pro (**recomendado**) | B. Organização da BeltFlow, dentro da conta atual |
|---|---|---|
| Login | Separado da outra empresa | O mesmo de hoje |
| Regra da conta única | A nova é paga, então não é uma segunda gratuita (leitura nossa do texto) | Não cria outra conta |
| Proteger o `main` e o `develop` com o repositório privado | O Pro inclui | Precisa do plano Team |
| Vercel gratuita com o repositório privado | Aceita, se quem faz o commit for o dono da conta da Vercel | Não aceita; só com a Vercel Pro |
| Custo | O do Pro, que já estava previsto para o piloto (preço em github.com/pricing) | Nada até precisar do Team |

O plano Pro já estava na lista do piloto (`docs/FOUNDER_CHECKLIST.md`, item 8). O caminho A só o adianta.

## O que vai junto e o que muda
- **Vai junto:** código, branches, histórico, PRs, issues e segredos do CI (hoje não há nenhum).
- **Endereço antigo:** redireciona para o novo. **Nunca criar outro repositório `beltflow` na conta antiga:** isso apaga o redirecionamento.
- **Conta antiga:** vira colaboradora e **continua com acesso**, até ser removida (passo 8).
- **Só neste computador:** as branches que nunca foram enviadas não mudam.
- **Vercel:** não achei na documentação se a ligação sobrevive. O fundador decidiu não publicar nada por enquanto; o check "Vercel" pode mudar ou sumir, e isso não atrapalha.

## Passo a passo

### Preparar
1. **Você:** criar a conta com o e-mail da BeltFlow, ligar a verificação em duas etapas, guardar os códigos de recuperação fora do computador e, quando o repositório for ficar privado, assinar o Pro. Mandar ao Claude só o **nome de usuário**.
2. **Claude:** conferir que não há PR aberto nem trabalho pela metade, e avisar as outras sessões para não enviar nada.

### Transferir
3. **Você, na conta antiga:** repositório → Settings → General → Danger Zone → **Transfer ownership**, com o nome da conta nova.
4. **Você, na conta nova:** aceitar pelo e-mail **em até 1 dia**; depois disso o pedido vence.

### Religar este computador
5. **Você, no seu terminal:** `gh auth login`, escolhendo GitHub.com, HTTPS e o navegador **com a conta nova aberta**.
6. **Claude, com o seu "pode":** apontar a pasta para o endereço novo, trocar o nome e o e-mail dos commits (o endereço "noreply" da conta nova, para o seu não ficar público) e conferir que as branches batem. A pasta do Instagram usa a mesma ligação e muda junto.
7. **Claude:** trocar a conta citada no `CLAUDE.md`, `docs/DEPLOYMENT.md`, `docs/PROJECT_MEMORY.md` e `docs/legal/DATA_INVENTORY.md`, e abrir um PR. Ele é o teste: CI verde na conta nova.

### Fechar
8. **Você, na conta nova, só depois do CI verde:** Settings → Collaborators → **remover a conta antiga**.
9. **Você, em 11/01/2027, com o termo do piloto assinado e antes do primeiro dado real, nesta ordem:**
   1. assinar o Pro;
   2. pôr o teto de gasto ("O que você decide", abaixo);
   3. tornar o repositório privado: na página dele, Settings → General → Danger Zone → **Change visibility** → private, e confirmar;
   4. **avisar o Claude na mesma hora.** Dali em diante, os testes gastam os minutos do plano e devem mudar sozinhos. Ele confere se mudaram mesmo.
10. ~~Proteger o `main` e o `develop`~~ (`docs/CLOUD_RUNBOOK.md`, seção 8). **Feito em 23/12/2026** pelo Claude, com o "Pode ligar" do fundador. Ao tornar privado sem o Pro, a proteção para de valer: assine antes.

**Voltar atrás:** até o passo 8, a conta nova pode transferir de volta pelo mesmo caminho.

## Os minutos dos testes
Hoje o repositório é público, e os testes do GitHub são de graça: tudo roda em toda mudança do app. Privado, cada minuto sai do plano. O Pro dá US$ 18 por mês, que são **3.000 minutos**. Quando acabam, o GitHub cobra o que passar, até o teto de gasto que você puser. No teto, os testes param até o mês virar ou até você aumentar o valor. Sem eles, nada entra no app, nem uma correção urgente.

**No dia em que ficar privado, os testes passam sozinhos a rodar só o que a mudança pode ter quebrado:**
- **Só documento:** nada é testado, menos a busca de senhas e chaves, que roda sempre.
- **Tela:** só os testes do código. Os do banco rodam quando muda o banco ou um script.
- **No navegador,** a parte mais cara: antes de publicar, sempre; no dia a dia, só quando alguém pede.
- **Depois do merge:** não se repete o que acabou de passar.
- **Na dúvida, roda tudo.**

| O que entra | Minutos sem o ajuste | Minutos com o ajuste |
|---|---|---|
| Só documento | 36 a 63 | 5 |
| Tela | 84 a 147 | 10 a 15 |
| Banco | 84 a 147 | 21 a 35 |
| Publicação no `main` | 36 a 63, sem os testes no navegador | 85 a 148, com eles |

*Um envio e o merge dele. O número menor é a média medida em 25/12/2026. O maior é uma estimativa do pior caso: privado, o GitHub empresta uma máquina com metade dos processadores.*

**Quanto dura:** no ritmo da semana de 18 a 24/12, com 91 envios e 60 merges, os 3.000 minutos acabariam em 2 a 4 dias sem o ajuste, e em 12 a 18 com ele. Privado em 11/01, com as últimas sprints ainda entrando, o ritmo pode continuar alto: a cota pode acabar ainda em janeiro. Por isso o teto vem antes.

### O que você decide: o teto de gasto
Assinar o Pro deixa a sua forma de pagamento na conta. Dali em diante, cada minuto além dos 3.000 custa US$ 0,006, e quem segura a conta é o teto que você puser. **Ponha logo depois de assinar, antes de tornar o repositório privado:** ele só vale para o gasto feito depois de criado.
- **US$ 10 por mês (recomendo):** são mais uns 1.600 minutos. Em mês calmo, não cobra nada.
- **Nada a mais:** teto zero, se a página aceitar (a documentação não diz). Acabou a cota, tudo para até o mês virar ou até você aumentar o teto.

**Os cliques, na ordem:**
1. Abra github.com/settings/billing e toque em **Budgets and alerts**.
2. **Primeiro, o aviso da cota.** Em "Included usage alerts", marque **Receive alerts when my included usage reaches 90% and 100%**: o e-mail chega antes de começar a cobrança.
3. Toque em **New budget**. Em "Budget Type", escolha **Product-level budget** e, na lista, **Actions**.
4. Em "Budget scope", escolha a conta inteira, e não um repositório.
5. Em "Budget", digite o valor em dólares: 10, se ficar com o recomendado.
6. Marque **Stop usage when budget limit is reached**. Sem isso, o teto só avisa, e a conta continua subindo.
7. Em "Alerts", marque **Receive budget threshold alerts**: avisa em 75%, 90% e 100% do teto.
8. Toque em **Create budget**. O teto tem de aparecer na lista.

**O teto chegou e uma correção urgente ficou parada?** Na mesma página, toque nos três pontinhos ao lado do teto, em **Edit**, e aumente o valor. O GitHub libera os testes; peça ao Claude para rodar de novo os que pararam.

### Para o Claude
- **Quem decide** é `scripts/ci-plan.mjs`, no começo de cada trabalho, pela visibilidade que vem no evento. Cada rodada diz o motivo. As regras estão em `scripts/lib/ci-plan.mjs`, com a tabela de casos em `tests/unit/ci-plan.test.ts` (decisões Q1 a Q7).
- **Testes no navegador num PR para o `develop`:** rode antes neste computador, que não gasta minutos. Para rodar no GitHub, ponha a etiqueta: `gh pr edit N --add-label browser-tests`. Enquanto ela estiver no PR, cada envio roda a suíte de novo: tire quando não precisar.
- **PR para o `main`:** o GitHub não exige os testes no navegador para o merge. Só peça o "pode" com os cinco verdes.
- **Trocou o destino de um PR aberto?** Isso não roda os testes de novo: feche e reabra antes do merge. A rodada feita contra outra branch não vale como prova, e os testes rodam depois do merge.
- **Dependabot:** ligue só os alertas. Os PRs automáticos dele vão para a branch padrão, o `main`, e cada um rodaria a suíte inteira.
- **No dia, logo depois de privado:**
  1. criar a etiqueta: `gh label create browser-tests --description "Roda os testes no navegador neste PR"`;
  2. num PR só de documento (menos o `CLOUD_RUNBOOK.md`, que um teste lê), os três trabalhos terminam em menos de 1 minuto, dizendo que não precisam rodar; depois do merge, os dois também;
  3. num PR de tela, o do banco termina em segundos. Com a etiqueta, conferir se os testes no navegador passam na máquina menor. Depois do merge, se o `develop` não andou nesse meio-tempo, os dois do CI terminam em menos de 1 minuto, dizendo que o PR já passou;
  4. trocar os números da tabela pelos medidos.
- **Dá para provar antes, de graça:** num repositório privado de rascunho, na mesma conta, com uma cópia do código. O plano gratuito dá 2.000 minutos por mês, e o ensaio gasta uns 150. Pede o "pode" do fundador, porque cria algo no GitHub.

*Preços e regras conferidos em 25/12/2026 em docs.github.com: `billing/concepts/product-billing/github-actions`, `billing/reference/actions-runner-pricing`, `billing/how-tos/set-up-budgets` e `actions/reference/runners/github-hosted-runners`.*
