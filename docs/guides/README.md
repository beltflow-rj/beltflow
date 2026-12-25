# Material impresso do primeiro dia do piloto

| Arquivo | Para quem | Páginas |
|---|---|---|
| `guia-mestre` | Mestre (dono) | 2 |
| `guia-professor` | Professor | 2 |
| `guia-financeiro` | Financeiro | 2 |
| `guia-portal` | Aluno adulto e responsável legal | 1 |
| `folha-conversa-mestre` | Fundador, para escrever à mão na conversa com o mestre | 2 |

Cada um tem o `.html` (o texto, para editar) e o `.pdf` (para imprimir).

## Imprimir
Papel A4, em pé, tamanho real (100%). Funciona em preto e branco. Dá para usar frente e verso.

## Mudar o texto
1. Edite o `.html`. O visual fica em `guides.css`.
2. Na raiz do repositório, rode `node docs/guides/render.mjs`. Para gerar só um, coloque o nome no fim: `node docs/guides/render.mjs guia-portal`.
3. Abra os PDFs e olhe todas as páginas.

O `render.mjs` não gera o PDF, e avisa, se o texto passar do rodapé, se faltar uma imagem ou se a fonte não carregar.

## Telas
As imagens de `img/` são recortes do app de verdade, na Academia Demo, com alunos fictícios. Foram feitas em 23/12/2026, no tamanho de celular (a de gerar mensalidades foi refeita em 25/12/2026, numa academia de teste com alunos inventados). Se um botão ou menu mudar de nome, mude o texto e refaça a imagem. Nunca use tela com dados de aluno real.

A ordem dos passos vem de `docs/PILOT_TRAINING.md`. As colunas da planilha vêm de `src/lib/import/students.ts`.
