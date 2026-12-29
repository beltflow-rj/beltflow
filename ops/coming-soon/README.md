# Página "em construção" do beltflowjj.com.br

> Pedido do fundador em 29/12/2026: pôr a página da BeltFlow no domínio, deixando claro que está em construção. **Ainda não publicada:** espera o "pode" dele.

Página estática, sem script, sem formulário, sem cookie e sem chamada a outro site. As telas são da Academia Demo, com dados fictícios. Não tem preço, "Entrar" nem WhatsApp: a página de vendas completa é a da Sprint 21d (PR #81).

- **Ver no computador:** `python -m http.server 3102 --bind 127.0.0.1` nesta pasta, e abra `http://localhost:3102`.
- **Onde publicar (proposta):** GitHub Pages, num repositório público separado da conta `beltflow-rj`, só com esta pasta. É grátis e não toca no app nem na Vercel.
- **Endereço (proposta):** no DNS da Hostinger, trocar só o registro da raiz e o `www`. Não mexer em `loja`, nos registros do Resend nem no DMARC.
- **No dia da subida (08/01/2027):** o domínio passa a ser do app. Trocar os registros da raiz para a Vercel (roteiro, seção 12) e, na mesma hora, tirar o domínio do GitHub Pages.
