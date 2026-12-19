# Certificado de graduação: especificação de layout (render_version 1)

A frente PDF implementa a partir daqui. Os números saem de `layouts.js` (fonte única das maquetes) e o algoritmo de `certificate.js`. Se os dois divergirem deste texto, o código das maquetes manda e este arquivo deve ser corrigido.

## 1. Convenções
- **Página:** A4 deitado, 297 × 210 mm (841,89 × 595,28 pt). Uma página por certificado.
- **Coordenadas:** em mm, origem no **canto superior esquerdo**, y para baixo. No PDF (origem embaixo): `x_pt = x_mm × 72 / 25,4` e `y_pt = (210 − y_mm) × 72 / 25,4`.
- **Texto:** todo `y` de texto é a **linha de base**. Tamanhos em pt. 1 pt = 0,3528 mm.
- **Alinhamento:** "centro" = `x − largura / 2`; "fim" = `x − largura`. A largura vem de `font.widthOfTextAtSize(texto, pt)`, **sem kerning e sem ligaduras** (as maquetes medem assim).
- **Fonte:** só Manrope estática: Regular (400), SemiBold (600) e Bold (700). Sem espaçamento entre letras, sem itálico.
- **Margem de impressão:** nada a menos de 10 mm da borda (impressora doméstica). Sem sangria, sem degradê, sem sombra, sem imagem de fundo.
- **Fundo:** branco, sem desenho (não precisa pintar).

## 2. Cores
| Nome | Hex | Uso |
|---|---|---|
| tinta | `#0E1726` | título, nome, faixa conferida, cidade e data, nomes das assinaturas, linhas de assinatura, contorno da faixa |
| cinza | `#4A5568` | texto editável, linhas abaixo dos nomes, rodapé |
| borda | `#D5DBE4` | fio do rodapé (moderno e mínimo) |
| destaque | `accent_color` do snapshot | molduras e ornamentos sempre; **texto** (nome da academia, linhagem) só se o contraste com o branco for ≥ 4,5:1, senão usa a tinta |

Contraste WCAG: `L = 0,2126 R + 0,7152 G + 0,0722 B` (canais linearizados: `c ≤ 0,03928 ? c / 12,92 : ((c + 0,055) / 1,055)^2,4`), contraste com o branco `= 1,05 / (L + 0,05)`. Na maquete do mínimo, o `#E45735` (3,6:1) cai para a tinta na linhagem.

## 3. Textos montados (iguais nos 3 modelos)
- **Faixa:** `faixa <rótulo em minúsculas>` + `, Nº grau` quando houver grau. Rótulos de `BELTS` (`src/lib/students/domain.ts`): "faixa azul, 2º grau", "faixa cinza e branca", "faixa coral (vermelha e preta)".
- **Linha fixa:** `conferida a <faixa>`.
- **Data por extenso:** `D de <mês> de AAAA`, mês em minúsculas; o dia 1 vira "1º" ("1º de dezembro de 2026"). Datas do snapshot (`graduated_on`, `issued_on`), sem conversão de fuso.
- **Cidade e data:** `<cidade>, <data da graduação>`; sem cidade, só a data.
- **Texto editável:** `body` com `{nome}`, `{faixa}` (o texto da faixa acima), `{data}`, `{cidade}` (vazio quando não há) e `{academia}`; depois, espaços repetidos viram um só e as pontas são aparadas.
- **Assinatura principal** (sempre a primeira, da esquerda para a direita): `approver_name`; embaixo, `Faixa <rótulo em minúsculas>[, Nº grau]` (omitida se `approver_belt` for nulo) e `Aprovou a graduação`.
- **Assinaturas extras:** `name`; embaixo, `role`.
- **Rodapé:** `Certificado nº AAAA-NNNN` | `Emitido em <issued_on por extenso>` | `Gerado pelo BeltFlow`.

## 4. Regras de quebra e de encolher
- **Encolher numa linha** (título, linhagem): do tamanho máximo ao mínimo em passos de 0,5 pt, o primeiro que couber na largura máxima. Se nem o mínimo couber, fica o mínimo (com os limites do banco isso não acontece: título ≤ 60 e linhagem ≤ 120 caracteres cabem, conferido na maquete "limite").
- **Nome do aluno** (Bold, tinta):
  1. do máximo ao mínimo em passos de 1 pt, uma linha, o primeiro que couber;
  2. senão, duas linhas **equilibradas**: entre todos os espaços, escolha o corte que deixa a linha mais larga o menor possível; do mínimo até 16 pt em passos de 1 pt, o primeiro em que a linha mais larga caiba;
  3. entrelinha = `pt × lead` do modelo; o bloco fica centrado na vertical na caixa do nome.
- **Texto editável** (Regular, cinza): quebra gulosa por palavras na largura máxima. Tente os passos do modelo em ordem (tamanho, entrelinha, máximo de linhas) e use o primeiro em que as linhas caibam no máximo. Com 400 caracteres o segundo passo basta nos 3 modelos.
- **Linhas de base de um bloco** com `n` linhas, entrelinha `lead` (mm), tamanho `pt`, numa caixa `[top, top + h]`:
  - topo do bloco = `top` (alinhado em cima) ou `top + (h − n × lead) / 2` (no meio);
  - base da linha `i` (a partir de 0) = topo do bloco `+ i × lead + lead / 2 + 0,36 × pt × 0,3528`. O 0,36 é metade da altura das maiúsculas da Manrope (0,72 em).
- **Assinaturas:** nome em SemiBold 9,5 pt na base `lineY + 5`. Se não couber na largura da vaga, quebra gulosa em SemiBold 8,5 pt, no máximo 2 linhas (60 caracteres cabem), com 3,8 mm entre as bases. Cada linha de baixo (Regular 8 pt, cinza) desce 3,6 mm e quebra gulosa na largura da vaga (40 caracteres cabem numa linha).
- Palavra sozinha maior que a largura: não acontece com os limites atuais; se acontecer, o PDF deve recusar com erro em vez de sair do papel.

## 5. A faixa desenhada (os 3 modelos)
Retângulo `x, y, w, h` (medidas no modelo):
1. corpo: retângulo cheio na cor principal da faixa (`BELTS[belt].colors[0]`);
2. tarja das faixas de duas cores (`colors[1]`): retângulo `x, y + h/3, w, h/3`, a faixa inteira;
3. ponteira (todas, menos `red`, `red_black` e `red_white`): retângulo `x + 0,70 w, y, 0,22 w, h`, preta `#111111`; na faixa preta, vermelha `#C1121F`;
4. graus (só onde há ponteira): tarjas brancas `#FFFFFF` de `0,018 w` × `h`. A tarja `i` (a partir de 0) começa em `x + 0,92 w − 0,015 w − 0,018 w − i × 0,032 w`, da direita para a esquerda (cabem os 6 graus da preta);
5. contorno do retângulo inteiro: tinta, 0,75 pt, desenhado por último.

## 6. Logo da academia
- Opcional (PNG ou JPG do snapshot). Cabe **inteiro** na caixa do modelo, mantendo a proporção (`contain`), alinhado em cima, centrado (clássico e mínimo) ou à direita (moderno).
- Sem logo: nada é desenhado no lugar; só o nome da academia muda de linha (`yNoLogo`) nos modelos centrados.

## 7. Modelo `classic` (clássico)
Moldura dupla, cantos com quadrados cheios e arcos, tudo centrado em `x = 148,5`. Maquete com destaque `#1D4ED8` (o padrão).

| Elemento | Geometria (mm) | Texto |
|---|---|---|
| Moldura externa | retângulo 10, 10, 277 × 190; traço destaque 1,5 pt | |
| Moldura interna | retângulo 13,5, 13,5, 270 × 183; traço destaque 0,5 pt | |
| Quadrados dos cantos | 3,5 × 3,5 cheios no destaque, em (10, 10), (283,5, 10), (10, 196,5), (283,5, 196,5) | |
| Arcos dos cantos | quarto de círculo r = 9, centro em cada canto da moldura interna, voltado para dentro; traço destaque 0,5 pt | |
| Logo | caixa 40 × 16 centrada, topo 22 | |
| Academia | base 45 (sem logo: 38), centro | SemiBold 10, destaque |
| Título | base 60, centro, largura máx. 230 | Bold 26 → 16, tinta |
| Divisor | linhas 0,6 pt destaque de 118,5 a 145,5 e de 151,5 a 178,5 em y 66,5; losango cheio centro (148,5, 66,5), meia diagonal 1,8 | |
| Nome | caixa topo 72, altura 20, largura máx. 240, no meio | Bold 34 → 22 numa linha; 2 linhas de 22 → 16; entrelinha 1,18 × pt |
| Faixa + "conferida a…" | grupo centrado: faixa 40 × 6 com centro em y 100,5, 4 de espaço, texto com base `100,5 + 0,36 × 13 × 0,3528` | SemiBold 13, tinta |
| Texto editável | caixa topo 108, altura 26, largura máx. 215, no meio, centro | Regular 12/17 pt (4 linhas) → 10,5/15 (5) → 9,5/13,5 (6), cinza |
| Linhagem | base 141,5, centro, largura máx. 230 | SemiBold 9,5 → 8, destaque |
| Cidade e data | base 148,5, centro | Regular 11, tinta |
| Assinaturas | linha em y 170, vaga de 62, traço tinta 0,6 pt; centros: 1 → 148,5; 2 → 103,5 e 193,5; 3 → 70,5, 148,5 e 226,5; texto centrado na vaga | ver seção 4 |
| Rodapé | base 191,5: início em x 25; centro em 148,5; fim em x 272 | Regular 7,5, cinza |

## 8. Modelo `modern` (moderno)
Barra lateral cheia no destaque e texto alinhado à esquerda em `x = 38`. Maquete com destaque `#1B3A6B`.

| Elemento | Geometria (mm) | Texto |
|---|---|---|
| Barra lateral | retângulo cheio 10, 10, 12 × 190, destaque | |
| Logo | caixa 44 × 20, canto superior direito em (277, 18), alinhado à direita e em cima | |
| Academia | base 24, x 38 (com ou sem logo) | SemiBold 10, destaque |
| Título | base 42, x 38, largura máx. 190 (não invade o logo) | Bold 28 → 16, tinta |
| Fio de destaque | retângulo cheio 38, 48, 22 × 1,2 | |
| Nome | caixa topo 58, altura 22, largura máx. 239, no meio, x 38 | Bold 38 → 24 numa linha; 2 linhas de 24 → 16; entrelinha 1,15 × pt |
| Faixa + "conferida a…" | faixa 56 × 7 em x 38 com centro em y 88; texto em x 99 (38 + 56 + 5), base `88 + 0,36 × 14 × 0,3528` | SemiBold 14, tinta |
| Texto editável | caixa topo 98, altura 28, largura máx. 200, **em cima**, x 38 | Regular 12/17 (4) → 10,5/15 (5) → 9,5/13,5 (6), cinza |
| Linhagem | base 134, x 38, largura máx. 239 | SemiBold 9,5 → 8, destaque |
| Cidade e data | base 141, x 38 | Regular 11, tinta |
| Assinaturas | linha em y 168, vaga de 64, traço tinta 0,6 pt; início das vagas: 1 → 38; 2 → 38 e 114; 3 → 38, 114 e 190; texto alinhado à esquerda da vaga | ver seção 4 |
| Fio do rodapé | linha de 38 a 277 em y 188,5, borda 0,5 pt | |
| Rodapé | base 194,5: número em x 38; "Emitido em…" **começando** em x 120; "Gerado pelo BeltFlow" terminando em x 277 | Regular 7,5, cinza |

## 9. Modelo `minimal` (mínimo)
Sem moldura; um fio curto de destaque, a faixa como única cor forte, tudo centrado em `x = 148,5`. Maquete com destaque `#E45735` (mostra a troca para a tinta no texto).

| Elemento | Geometria (mm) | Texto |
|---|---|---|
| Logo | caixa 36 × 14 centrada, topo 18 | |
| Academia | base 39 (sem logo: 36), centro | Regular 9,5, cinza |
| Fio de destaque | linha de 138,5 a 158,5 em y 44,5, destaque 1 pt | |
| Título | base 57, centro, largura máx. 220 | SemiBold 20 → 14, tinta |
| Nome | caixa topo 64, altura 22, largura máx. 230, no meio | Bold 34 → 22 numa linha; 2 linhas de 22 → 16; entrelinha 1,18 × pt |
| Faixa | 56 × 6, centrada, topo 92 | |
| "conferida a…" | base 107, centro | Regular 12, tinta |
| Texto editável | caixa topo 112, altura 26, largura máx. 200, no meio, centro | Regular 11/16 (4) → 10/14,5 (5) → 9/13 (6), cinza |
| Linhagem | base 145, centro, largura máx. 230 | Regular 9 → 8, destaque |
| Cidade e data | base 151,5, centro | Regular 10,5, tinta |
| Assinaturas | linha em y 170, vaga de 60, traço tinta 0,5 pt; centros: 1 → 148,5; 2 → 108,5 e 188,5; 3 → 78,5, 148,5 e 218,5; texto centrado | ver seção 4 |
| Fio do rodapé | linha de 30 a 267 em y 190, borda 0,4 pt | |
| Rodapé | base 196: início em x 30; centro em 148,5; fim em x 267 | Regular 7, cinza |

## 10. Espaço para assinar
A linha de assinatura fica pelo menos 18 mm abaixo da cidade e data nos 3 modelos (clássico 21,5; moderno 27; mínimo 18,5), o bastante para assinar à mão. O bloco de assinatura mais alto (nome em 2 linhas + 2 linhas de baixo) termina em `lineY + 16` e não encosta no rodapé.

## 11. Certificado cancelado (sugestão para a frente PDF)
O contrato pede a marca "CANCELADO". Sugestão, sem maquete: texto Bold 72 pt em `#B42318` com 25% de opacidade, girado 30° no sentido anti-horário, centrado em (148,5, 105), desenhado por último.

## 12. Casos conferidos nas maquetes
| Caso | O que prova | Resultado medido (nome / texto) |
|---|---|---|
| adulto | faixa azul com grau, logo, linhagem, 3 assinaturas | clássico 34 pt / 12 pt em 2 linhas; moderno 38 / 12; mínimo 34 / 11 |
| infantil | faixa cinza e branca, "Maria Conceição de Albuquerque Figueiredo Müller", sem logo, sem linhagem, só a assinatura principal | clássico 27 pt numa linha; moderno 27; mínimo 26 |
| limite | nome de 70 caracteres, título de 59, academia longa, texto de 400, linhagem de 120, nomes de 60 e funções de 40, preta 6º grau, dia 1º | nome em 2 linhas (22 / 24 / 22 pt); texto em 5 linhas (10,5 / 9,5 / 10 pt) |

As medidas acima usam a Manrope variável do navegador nos pesos 400, 600 e 700. A estática do PDF pode diferir em décimos de mm; as regras de encolher absorvem isso.
