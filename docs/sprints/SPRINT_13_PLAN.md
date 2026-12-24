# Sprint 13 — três versões visuais (plano)

> Pedido do fundador em 24/12/2026: "deixar o mais claro, usar mais branco, está quase tudo azul (...) criar 3 versões visuais pro usuário escolher, a escura, a clara e padrão que é essa atual". **Aprovado em 24/12/2026 com todas as recomendações.** Relatório: `docs/sprints/SPRINT_13.md`.

## O que foi descoberto
O app já tem um tema claro e um escuro, e escolhe sozinho pelo modo do aparelho. O Windows do fundador está no modo escuro: ele vê o escuro mínimo, azul-marinho, que o Design v2 deixou para depois. O claro que ele pediu em 19/12/2026 existe, mas nunca aparece para quem usa o aparelho no modo escuro.

## As três versões
Prévias em `docs/design/temas/` (`comparacao.png`), com as telas de verdade e os dados fictícios. Mudam as cores, nunca o desenho.

| Versão | Como é |
|---|---|
| **Claro** | Fundo branco de verdade (hoje é cinza-azulado), linhas finas, azul só nos botões |
| **Escuro** | Grafite, sem azul no fundo, como na referência do Financeiro |
| **Azul** | O azul-marinho que ele vê hoje, sem mudança |

## O que entra
1. **Minha conta → Aparência:** três cartões com miniatura. A troca vale na hora.
2. A escolha fica guardada **no aparelho** (cookie). Assim vale também na tela de entrada, não pisca ao abrir e não mexe no banco.
3. Equipe, alunos e responsáveis (portal) e a Plataforma têm a escolha.
4. O site público da academia e os certificados não mudam com a escolha: o site fica sempre no claro.

## Decisões do fundador
| # | Pergunta | Recomendação |
|---|---|---|
| T1 | O que aparece para quem nunca escolheu? | **Claro**, para todo mundo ver o mesmo app no primeiro dia, seja qual for o aparelho |
| T2 | Onde guardar a escolha? | **No aparelho.** Na conta, a escolha seguiria para o celular, mas pede migration |
| T3 | Nome da versão atual | **Azul.** "Padrão" confundiria, se o padrão for o Claro |

## Critérios de aceitação
- Cada versão troca na hora, continua depois de sair e entrar, e não pisca ao abrir a página.
- Sem escolha, vale o que a T1 decidir, com o aparelho no claro ou no escuro.
- Valor inválido no cookie não quebra nada: cai no padrão.
- Todo texto com contraste AA nas três, medido nos testes de cor e com o axe-core nas telas do dono, do aluno e da plataforma.
- Cores de faixa com contorno visível nas três.
- Sem migration. CSP sem exceção nova.

## Fora
Cor própria por academia, mudar de versão por horário e a versão que segue o aparelho.
