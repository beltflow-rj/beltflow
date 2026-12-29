# Página "em construção" do beltflowjj.com.br

> Pedido do fundador em 29/12/2026: pôr a página da BeltFlow no domínio, deixando claro que está em construção.

Página estática, sem formulário, sem cookie, sem biblioteca e sem chamada a outro site. As telas são da Academia Demo, com dados fictícios. Não tem preço nem "Entrar": a página de vendas completa é a da Sprint 21d (PR #81).

- **Ver no computador:** `python -m http.server 3102 --bind 127.0.0.1` nesta pasta, e abra `http://localhost:3102`.
- **Publicada em 29/12/2026,** com o "pode" do fundador, no GitHub Pages: repositório público `beltflow-rj/beltflow-site`, que só tem esta pasta. Mudou aqui, copie para lá e faça o push; a página troca em poucos minutos.
- **DNS (Hostinger):** quatro registros A na raiz (`185.199.108.153` a `185.199.111.153`, TTL 300). O `www` é um CNAME para `beltflow-rj.github.io` (antes seguia a raiz): sem isso, o cadeado não vale para ele. Antes, a raiz era `2.57.91.91`, a página padrão da Hostinger. `loja`, `pagamento`, os três do Resend e o DMARC não foram tocados.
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

## O WhatsApp
Os três botões abrem a conversa com o número que o fundador passou em 29/12/2026, com a mensagem já escrita. Para trocar, mude `wa.me/55...` nos três links do `index.html`.
