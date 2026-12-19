# Design v2 — direção a partir das referências do fundador (19/12/2026)

**Fonte da direção:** as 5 telas que o fundador mandou em 19/12/2026 (`docs/design/referencias-v2/`), descritas por ele como "as melhores referências de design", e o kit do mascote Beltinho (`brand/mascot/beltinho/`, manual 1.0). A direção é **fixada pelo fundador**: o app segue essas telas. Substitui a proposta v1 (`docs/design/proposta/`), que o revisor mandou refazer.

## O que as referências definem
| Elemento | Como é | Onde aparece |
|---|---|---|
| Fundo e cartões | Fundo névoa claro; cartões brancos, raio grande (~24 px), sombra suave, bastante respiro | todas as telas claras |
| Navegação | **Barra lateral branca** com o logotipo e o slogan, seletor da academia no topo, grupos de menu, item ativo em pílula azul-marinho cheia, usuário no rodapé | Visão geral, Graduações |
| Cabeçalho da página | Título grande em Manrope (~40 px, 800), busca "Buscar na academia" com atalho Ctrl K, sino de avisos e a ação principal em **laranja** com "+" | todas |
| Cartão de destaque | Um por tela: fundo azul-marinho em degradê (ou foto escura do tatame, ou laranja), data em caixa-alta pequena, título grande ("Oss, mestre Rafael!", "12 alunos para avaliar"), uma frase e um botão branco em pílula com seta; **o Beltinho à direita** | Visão geral, Graduações, Financeiro, portal do aluno, Chamada |
| Indicadores | Cartão com ícone em quadradinho colorido, rótulo, número grande e a variação curta embaixo ("+12 alunos no mês") | Visão geral |
| Faixa como informação | A faixa desenhada com a ponteira preta e as tarjas de grau, em todas as listas | Graduações, Chamada, portal |
| Tabelas | Avatar redondo, nome em destaque, colunas leves, ações em botão suave ("Avaliar ↗"), paginação simples | Graduações, Financeiro, Chamada |
| Chamada | Agenda da semana com a aula selecionada em azul-marinho, lista com "Presente" (verde) e "Falta" (laranja) lado a lado, contagens em pílula, "Salvar chamada" | Chamada da turma |
| Cores | Azul-marinho da marca (ativo, destaque), **laranja BeltFlow `#E45735`** (ação principal, destaque, gráficos), verde (presença, pago), cores de faixa só onde há graduação | todas |
| Tema escuro | Mesmo layout em fundo grafite com brilho laranja | Financeiro |
| Portal do aluno | Navegação em pílulas no topo, logotipo laranja, cartões grandes e "semanas seguidas" | portal (Sprint 07) |

## O Beltinho
- Aparece **no cartão de destaque**, uma vez por tela, sempre com a margem de 8% da altura em volta (manual, p. 8), em pose que conversa com a mensagem: **Faixa** para graduação e início, **Oss/Piscada** para dinheiro em dia e chamada concluída, **Guarda** para chamar à ação, **Vitória** para conquista, **Dúvida** para estado vazio, **Tristeza** para erro (manual, p. 6 e 7).
- Fala como um colega de treino: frases curtas que incentivam uma ação (manual, p. 8).
- No celular, pose frontal e menor, ou fora do cartão quando a mensagem precisa do espaço.
- Arquivos: as 14 poses em WebP 320 e 640 px, geradas do PNG transparente do kit, em `public/brand/beltinho/`.

## O que fica fora (regras que continuam valendo)
- **Nada inerte:** itens de menu das telas que ainda não existem (Certificados, Campeonatos, Relatórios, Ajuda) **não aparecem** até a sprint deles; a busca Ctrl K e o sino só entram quando funcionarem de verdade.
- **Números de verdade:** tendências e minigráficos só com dados reais do banco (sem "+8,2%" inventado). Onde ainda não há histórico, o cartão mostra o número sem a tendência.
- **Fotos de pessoas:** o app usa a foto que a academia enviou ou as iniciais; nunca rosto gerado.

## Escolhas para o fundador confirmar
1. **Barra lateral** como navegação do app da academia (duas das três telas de gestão usam), e a navegação em pílulas no topo para o portal do aluno.
2. **Nomes do menu como nas referências:** "Visão geral" (hoje "Início"), "Frequência" (hoje "Chamada"), "Graduações" (hoje "Graduação"). "Professores" e "Equipe" continuam, no grupo de configurações.
3. **Rótulo pequeno em caixa-alta** acima do título do cartão de destaque (como nas referências), que o manual da marca v3 desaconselhava: segue a referência do fundador.
4. **Laranja `#E45735`** (o "BeltFlow" da paleta do Beltinho) como a cor da ação principal, no lugar do `#F26A1B` da proposta v1.
