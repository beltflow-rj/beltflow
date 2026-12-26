# Contrato da Sprint 20a: o aplicativo da academia

> 26/12/2026. Plano: `docs/sprints/SPRINT_20_PLAN.md`, parte 20a. Um sistema só, instalado pelo navegador com o nome, o ícone e a cor de cada academia. Sem loja.

## 1. Dados e quem faz o quê
`academy_app_looks` guarda uma linha por versão: nome debaixo do ícone (2 a 12 letras), nome completo (2 a 60), cor, pasta do ícone, situação, quem mandou, quem aprovou e quando.

| Passo | Quem | Função |
|---|---|---|
| Preparar | Equipe BeltFlow | `platform_save_academy_app_look` |
| Mandar ao dono | Equipe BeltFlow | `platform_submit_academy_app_look` |
| Aprovar | **Só o dono** | `approve_academy_app_look`, com a versão que ele viu |
| Voltar ao ícone da BeltFlow | Equipe BeltFlow | `platform_withdraw_academy_app_look` |
| Ler sem conta | Visitante | `public_app(slug)`: nome da academia, nomes, cor e pasta do ícone |

- A versão publicada continua valendo enquanto a nova espera o dono. Mudou algo depois do pedido: volta a rascunho.
- Sem aparência publicada, tudo funciona igual, com o nome e o ícone da BeltFlow (PG0).
- Os arquivos ficam no bucket público `app-icons`: original limpo, 192, 512, mascarável de 512 e 180 do iPhone. O servidor gera com o `sharp`, que o projeto já usa.

## 2. Endereços
| Endereço | O que é |
|---|---|
| `/a/<slug>/aplicativo` | Página "Baixe o aplicativo", sem sessão, sem cache, fora dos buscadores |
| `/a/<slug>/aplicativo?para=equipe` | A mesma, para quem trabalha na academia (só muda no Android e no computador) |
| `/a/<slug>/aplicativo/manifest` | O manifest da academia |
| `/a/<slug>/aplicativo/folha` | Folha A4 com o QR Code |
| `/portal/<slug>/abrir` | A porta do aplicativo: equipe vai ao painel, aluno e responsável ao portal, quem é os dois escolhe |
| `/app/<slug>/students/app` | Para o mestre: aprovar, link, mensagem, QR Code e folha |
| `/platform/academies/<slug>/app` | Para a equipe BeltFlow: material, preparo e prévia |

## 3. Duas academias no mesmo celular
**O problema.** No mesmo domínio, um aplicativo que cobre o site inteiro impede o Chrome de oferecer o segundo, e abre dentro dele os links do outro ([web.dev, vários PWAs no mesmo domínio](https://web.dev/articles/building-multiple-pwas-on-the-same-domain)). Eles recomendam um endereço próprio para cada um; sem isso, áreas que não se cruzam.

**A escolha, por aparelho,** decidida no manifest pelo navegador que pede:

| Aparelho | Área (`scope`) | Efeito |
|---|---|---|
| iPhone, iPad e Safari do Mac | O site inteiro | Um aplicativo só para aluno e equipe, sem barra de endereço em lugar nenhum. O iPhone aceita vários do mesmo site |
| Android e Chrome, aluno e responsável | `/portal/<slug>` | O portal abre em tela cheia. Fora dele (login, conta), aparece uma barra fina com o endereço |
| Android e Chrome, equipe | `/app/<slug>` | O painel abre em tela cheia. É o mesmo ícone, instalado pelo link da equipe |

- Cada aplicativo tem o seu `id`: `/a/<slug>/aplicativo`, e no Android o da equipe tem outro.
- O manifest geral da BeltFlow deixa de ser instalável no Chrome: ele cobriria o de todas as academias.
- **Limite:** a área é comparada letra por letra ([MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/scope)). Duas academias com um endereço que começa igual (`gb` e `gb-centro`) se cruzam no Android.
- **Se um dia incomodar:** um endereço por academia (`academia.beltflow...`) resolve os dois casos. Pede domínio próprio.

## 4. O que a documentação diz
Conferido em 26/12/2026.

| Afirmação | Fonte |
|---|---|
| No iPhone não há botão de instalar: a pessoa usa Compartilhar, Adicionar à Tela de Início | [web.dev, instalação](https://web.dev/learn/pwa/installation) |
| Os nomes dos botões em português: "Adicionar à Tela de Início", "Abrir como App da Web", "Adicionar". No Safari com a barra compacta, Compartilhar fica no menu da página | [Apple, guia do iPhone](https://support.apple.com/pt-br/guide/iphone/iphea86e5236/ios) |
| Desde o iOS 16.4, outros navegadores também podem oferecer isso; e o iPhone separa os aplicativos pelo nome junto com o `id` | [WebKit, iOS 16.4](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| O `apple-touch-icon` vale mais que o ícone do manifest | A mesma |
| No iOS 26, todo site da tela inicial abre como aplicativo | [WebKit, Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) |
| No iPhone, cada aplicativo instalado tem armazenamento só dele | [web.dev, instalação](https://web.dev/learn/pwa/installation) |
| No Android, ele divide os cookies com o Chrome | [web.dev, WebAPK](https://web.dev/articles/webapks) |
| O Chrome pede HTTPS, nome, ícones de 192 e 512, `start_url`, `display`, um toque e 30 segundos na página | [web.dev, critérios](https://web.dev/articles/install-criteria) |
| Service worker não é mais exigido para instalar (Chrome 108 no celular, 112 no computador) | [Chrome](https://developer.chrome.com/blog/update-install-criteria) |
| `beforeinstallprompt` não existe em todos os navegadores | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event) |
| Ícone mascarável: o desenho cabe num círculo com raio de 40% da largura, e o fundo é opaco | [web.dev, ícone mascarável](https://web.dev/articles/maskable-icon) |
| No Android, nome e ícone novos chegam a quem já instalou, em dias. No Chrome do computador, o ícone não muda | [web.dev, mudanças no manifest](https://web.dev/articles/manifest-updates) |

**A provar no aparelho** (`PHONE_TEST.md`), porque a documentação não diz:
- se o iPhone leva a sessão do Safari para o aplicativo na hora de instalar. Aqui se conta que não;
- se o iPhone troca o ícone de quem já instalou. Aqui se conta que não;
- se o iPhone corta ou escurece o ícone de 180 (Apple não escreve o tamanho na página que lemos);
- como fica a barra de endereço no Android fora da área, e em Samsung Internet, Edge e Firefox.

## 5. Sessão e links de e-mail
- **iPhone:** o link do e-mail abre no Safari, e o aplicativo continua sem sessão. A página do link diz isso: confirme aqui, volte ao aplicativo e entre com e-mail e senha. O convite segue o mesmo caminho.
- **Android:** a sessão é a mesma do Chrome.
- Sair, no aplicativo, leva ao login dentro dele.

## 6. Sem internet
`public/sw.js` só mostra a tela "Sem internet" quando uma página não abre. **Não guarda nada:** nem página, nem resposta, nem dado de aluno (ADR-0003). Só o aplicativo instalado a liga. No Android e no computador ela passa a valer também nas abas do mesmo Chrome, porque o service worker é um só e não sabe qual das duas janelas pediu a página; no iPhone, o aplicativo é separado do Safari. Só entra em página que se abre: não toca nas gravações da chamada, que continua funcionando com a página aberta. A 20b acrescenta nele as notificações.

## 7. Depois: os R$ 100 na primeira fatura (4c, não construído)
- `platform_invoices` tem um valor só por mês. Entra uma tabela `platform_invoice_extras`: fatura, texto ("Personalização do aplicativo"), valor em centavos, quem lançou e quando. Só acrescenta, nunca edita.
- O total da fatura passa a ser a mensalidade mais os extras. A mensalidade do plano não muda, e a segunda fatura volta a R$ 79,90.
- Quem lança é a equipe BeltFlow, na tela da assinatura, com a fatura ainda sem pagamento, e **uma vez só por academia** (trava no banco).
- Grátis no piloto e nos planos de R$ 149,90 e R$ 299,90: a tela não oferece o lançamento.
- O dono vê a linha com o motivo na própria fatura. A 09b leva a mesma linha para a Stripe.
- **A decidir então:** quem muda de plano depois de pagar recebe de volta? E quem já tem a primeira fatura paga, cobra na seguinte?
