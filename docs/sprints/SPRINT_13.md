# Sprint 13 — Três versões visuais

> 24/12/2026. Plano aprovado pelo fundador com todas as recomendações: `docs/sprints/SPRINT_13_PLAN.md`. Sem migration.

## O que entrou
Em **Minha conta → Aparência**, a pessoa escolhe entre três cartões com miniatura:

- **Claro:** fundo branco de verdade, linhas finas. É o que aparece para quem nunca escolheu.
- **Escuro:** grafite, sem azul no fundo.
- **Azul:** o azul-marinho que o app mostrava quando o aparelho estava no modo escuro.

A cor muda na hora e a escolha fica no aparelho, inclusive na tela de entrada. Vale para equipe, alunos, responsáveis e Plataforma. O modo do aparelho não decide mais. O site público da academia fica sempre no Claro, os certificados não mudam, e o papel impresso sai no Claro.

## Como funciona
- `src/lib/theme.ts` (lista, cookie), `theme-server.ts` (leitura) e `data-theme` no `<html>`, escrito pelo servidor: a página já chega na cor certa.
- As cores ficam em `src/app/globals.css`. O Escuro parte do Azul e troca os fundos. `dark:` vale nos dois.
- O cookie `beltflow-theme` aceita só três valores; qualquer outro cai no Claro. Não guarda nada da pessoa e não decide acesso. Entrou no inventário de dados e no anexo 3 do advogado.

## Verificação
- Contraste de texto medido com o axe-core nas telas do dono, do aluno e da plataforma, nas três versões, no computador e no celular simulado: 390 medições, 0 problemas. Uma cor estragada de propósito dá 53 erros. Para repetir: `node docs/design/temas/check.mjs`.
- Testes no navegador: escolher, recarregar, sair, falha ao guardar, dois cliques com internet lenta, outra aba, impressão e saída do site público. Largura e área de toque das telas também passaram.
- **Duas revisões separadas, só de leitura.** A primeira, no código: 4 achados médios e 6 baixos. A segunda olhou as telas nas três versões e tentou derrubar as correções: 13 achados confirmados, nenhum alto. O maior: com o fundo branco, os cartões de turmas, aulas, chamada e site público perdiam o contorno; todos têm agora, e um teste cobra. Também: a prévia do site e a miniatura do certificado ficam sempre no Claro. Ficaram dois, abaixo.

## Limites
- A escolha é por aparelho: no celular, escolhe-se de novo.
- **Bordas dos campos** têm contraste baixo (1,5 a 1,9:1) nas três versões. Já era assim no desenho aprovado; engrossar muda a aparência, e é decisão do fundador.
- Dois cliques seguidos com a internet muito lenta, saindo da tela antes de guardar, podem deixar a primeira escolha. Outro clique resolve.
- Quem usava o app no modo escuro do aparelho passa a ver o Claro até escolher.
- Não provado em aparelhos de verdade. Capturas em `docs/design/temas/`, com a Academia Demo.
