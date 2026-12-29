# Página "em construção" do beltflowjj.com.br

> Pedido do fundador em 29/12/2026: pôr a página da BeltFlow no domínio, deixando claro que está em construção. **Ainda não publicada:** espera o "pode" dele.

Página estática, sem formulário, sem cookie, sem biblioteca e sem chamada a outro site. As telas são da Academia Demo, com dados fictícios. Não tem preço nem "Entrar": a página de vendas completa é a da Sprint 21d (PR #81).

- **Ver no computador:** `python -m http.server 3102 --bind 127.0.0.1` nesta pasta, e abra `http://localhost:3102`.
- **Onde publicar (proposta):** GitHub Pages, num repositório público separado da conta `beltflow-rj`, só com esta pasta. É grátis e não toca no app nem na Vercel.
- **Endereço (proposta):** no DNS da Hostinger, trocar só o registro da raiz e o `www`. Não mexer em `loja`, nos registros do Resend nem no DMARC.
- **No dia da subida (08/01/2027):** o domínio passa a ser do app. Trocar os registros da raiz para a Vercel (roteiro, seção 12) e, na mesma hora, tirar o domínio do GitHub Pages.

## Movimento (segunda versão, 29/12/2026)

O fundador achou a primeira fraca e pediu movimento, com o Beltinho animado no Grok e a mecânica de um exemplo que ele mandou (o personagem segue o mouse, o texto se escreve e os botões respondem). Do exemplo veio só a ideia: a fonte e o vídeo dele são de terceiros.

- **`img/olhar/`:** 73 quadros do Beltinho virando a cabeça, ampliados com o Upscayl (modelo `ultrasharp-4x`), porque o vídeo do Grok sai em 1280 × 704. `g` é a tela grande e `p`, o celular, com metade dos quadros. `app.js` escolhe o quadro pela posição do ponteiro.
- **`video/faixa.mp4` e `video/joinha.mp4`:** tocam só quando aparecem na tela.
- **Origem:** imagens do kit (`brand/mascot/beltinho/02_PNG_Transparente`) sobre o azul `#1b3a6b`, animadas no Grok Imagine com a conta da BeltFlow.
- **Quem pede menos movimento no aparelho** vê a página parada, com todo o conteúdo.
- **A ordem da página:** dor (as quatro tarefas riscadas pela faixa preta), solução (as telas no aparelho) e benefícios (mestre, professor, aluno e família).
- **Um aparelho só:** fica preso na tela, gira para um lado em cada tela (`rotate`, em `app.js`) e troca de tela quando passa de frente. Vale no computador e no celular.
- **`img/iphone.webp`:** moldura gerada no ChatGPT, recortada e esticada para a proporção real. As telas são do app local, na Academia Demo, em 402 × 874.

## Antes de publicar

**Falta o número do WhatsApp.** Os três links estão como `https://wa.me/?text=...`, que abre o WhatsApp sem destinatário. Trocar por `https://wa.me/55DDDNUMERO?text=...` nos três, com um número só da BeltFlow, porque ele fica público.
