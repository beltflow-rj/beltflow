# Beltinho • O Casca-Grossa

**BeltFlow | Kit do mascote 1.0**

Abra o [manual ilustrado](01_Manual/Beltinho_Manual.pdf) para conhecer o desenho, as medidas e os exemplos de uso. A referência principal é a [arte original aprovada](06_Originais/Heroi.png). O pacote foi preparado com as ilustrações disponíveis nesta conversa.

## Qual arquivo abrir

| Se você quer… | Comece por aqui |
|---|---|
| Compor uma peça no Photoshop, Canva ou Figma | [Beltinho sem fundo](02_PNG_Transparente/00_Beltinho.png) |
| Mudar cores ou redesenhar formas | [SVG com 25 camadas](03_SVG_Editavel/00_Beltinho.svg) |
| Trocar a pose inteira no Photoshop | [PSD das 14 poses](07_PSD/Beltinho_Posicoes.psd). Oculte a camada atual antes de mostrar outra. Cada pose mantém a resolução do recorte e os pés ficam alinhados. |
| Animar em 2D | [PSD dividido em 25 partes](07_PSD/Beltinho_Articulado.psd) ou [partes em PNG](07_PSD/Partes_1800/) |
| Animar em 3D | [Cena do Blender](04_Blender/Beltinho.blend) e [prévia da saudação](04_Blender/Beltinho_Saudacao.mp4) |
| Conferir a cor | [Amostras Adobe ASE](01_Manual/Beltinho.ase) ou [paleta GPL](01_Manual/Beltinho.gpl) |

## Como o personagem foi criado

As ilustrações iniciais foram geradas em 3D estilizado a partir das referências visuais e da direção de Lucas Teles. Entre três conceitos, Lucas escolheu o monstrinho laranja. A arte frontal orientou as pranchas de ângulos, vistas e expressões. Removemos o fundo das pranchas e separamos as poses. Por ser uma remoção assistida por geração de imagem, há pequenas variações de textura e contorno em relação aos originais.

Os SVGs foram redesenhados com curvas, elipses, degradês e grupos independentes. A cena do Blender foi modelada de novo a partir das vistas. A geometria, a textura e a iluminação têm pequenas diferenças em relação às ilustrações. Para reproduzir exatamente a arte aprovada, consulte o PNG com fundo em 06_Originais. A subpasta Processo guarda os dois conceitos descartados e a prancha anterior à correção da ponteira.

## Mapa de produção

- **00** é a imagem principal. Os arquivos 01 a 03 correspondem aos três ângulos, 04 a 07 às vistas e 08 a 13 às expressões. Os perfis são nomeados pela direção do olhar na imagem.
- Cada PNG individual tem pelo menos uma versão em SVG com o mesmo nome. O PNG mantém o acabamento ilustrado. O SVG usa uma leitura gráfica simplificada.
- A subpasta **05_Pranchas** reúne as três montagens transparentes. Para fundo azul, use as pranchas de **06_Originais**.
- **L** e **R** nos controles ou partes seguem a esquerda e a direita do personagem. Na frente, a presa, a falha da sobrancelha e a barra vermelha ficam à direita do observador.

## Animação 2D

1. No After Effects, importe Beltinho_Articulado.psd como composição com a tela completa de 1800 × 1800. Se preferir, empilhe os 25 PNGs na ordem numérica, com 01 no fundo. Todas as partes compartilham a origem.
2. Abra [Pivos.csv](07_PSD/Pivos.csv) com separador de ponto e vírgula. As coordenadas são absolutas a partir do canto superior esquerdo. As colunas svg_x e svg_y usam a grade de 1000 × 1000. As colunas png_x e png_y usam 1800 × 1800. Se o aplicativo recortar a camada, desconte do pivô o deslocamento da camada.
3. Use a ferramenta de ponto de ancoragem para posicionar cada pivô mantendo o desenho no lugar. Vincule cada peça à camada indicada em parent. Quadril é a raiz. Regule a rotação da manga primeiro e da mão depois.
4. Para uma piscada, comprima a escala vertical do olho por dois quadros e volte. A pupila acompanha o olho quando as camadas estão vinculadas. O PSD de partes representa a pose frontal da versão vetorial. Desenhe áreas de sobreposição extras para rotações extremas.

## Animação 3D

A cena foi salva e reaberta no Blender 4.3.2. Todas as malhas, curvas, luzes e materiais procedurais estão dentro do arquivo. O vídeo de conferência usa um fundo azul. A cena abre com saída PNG RGBA transparente.

1. Abra o .blend. Pressione Espaço para reproduzir a ação de saudação. Os quadros 1 a 72 formam um ciclo de 3 segundos a 24 fps. O quadro 73 repete a pose inicial.
2. Selecione **Beltinho | POSE** no Outliner, ative as sobreposições da viewport e entre em Pose Mode. Os controles são ossos FK com peças vinculadas. Pressione R para girar e I para inserir chaves. Na câmera Saudacao, o punho elevado cabe no quadro.
3. Para começar uma ação sua, salve uma cópia, volte ao quadro 1 e desvincule ou duplique a ação no Action Editor. No modo Pose, Alt+R, Alt+G e Alt+S restauram rotação, posição e escala dos ossos selecionados.
4. Mova Pupila.L e Pupila.R por distâncias curtas. Use Olho.L e Olho.R para piscar. A sobrancelha e a boca têm controles próprios. A boca move como uma peça, sem formas fonéticas. As expressões da prancha são referências de atuação e não estão vinculadas a controles automáticos.
5. Mova o braço, o punho, a perna, o pé e as pontas da faixa com rotações moderadas. Cotovelos, joelhos e dedos acompanham as peças principais. Lutas com pegadas, dobras completas dos membros e fala exigem controles e deformações adicionais.
6. Para renderizar, escolha a câmera, confira o caminho de saída e use F12 para uma imagem. O preset usa Cycles em 1200 × 1200. Os cinco estudos de vista medem 900 × 900 cada. A prévia MP4 tem 480 × 480.

Os PSDs foram conferidos por leitura de camadas e composição. Os SVGs foram renderizados em Inkscape. A cena e a prévia foram testadas no Blender. Photoshop e After Effects não foram usados nos testes.
