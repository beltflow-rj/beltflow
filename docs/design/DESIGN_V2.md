# Design v2 — direção a partir das referências do fundador (19/12/2026)

**Fonte da direção:** as 5 telas que o fundador mandou em 19/12/2026 (`docs/design/referencias-v2/`), descritas por ele como "as melhores referências de design", e o kit do mascote Beltinho (`brand/mascot/beltinho/`, manual 1.0). A direção é **fixada pelo fundador**: o app segue essas telas. Substitui a proposta v1 (`docs/design/proposta/`), que o revisor mandou refazer.

## Três versões visuais (Sprint 13, 24/12/2026)
A pessoa escolhe em Minha conta → Aparência: **Claro** (branco, o padrão), **Escuro** (grafite) ou **Azul** (o azul-marinho que o modo escuro do aparelho mostrava). As cores ficam em `src/app/globals.css`, por `data-theme`; o modo do sistema não decide mais. `dark:` vale no Escuro e no Azul. Cor nova: pôr nas três e deixar `tests/unit/design-v2-contrast.test.ts` passar; depois, `node docs/design/temas/check.mjs` mede as telas de verdade. Onde este documento diz "tema escuro para depois", vale esta seção.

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

## Fundação implementada (19/12/2026, branch `feature/design-v2`)
A fundação do v2 está no código. As próximas frentes aplicam o v2 tela a tela com estes tokens e componentes (capturas do antes e depois em `docs/design/v2-implementation/`, geradas por `capture.mjs`).

### Tokens (`src/app/globals.css`)
| Token (classe Tailwind) | Valor (claro) | Uso |
|---|---|---|
| `bg-background` | branco #FFFFFF (era a névoa #F4F6F9 até a Sprint 13) | fundo do app |
| `bg-card` + `rounded-(--radius-card)` + `shadow-card` | branco, 24 px, sombra suave com deslocamento | todo `Card` (o componente já aplica) |
| `shadow-raised` | sombra maior | cartão de destaque, folha do celular |
| `bg-brand` | azul tatame #1B3A6B | acentos pequenos: botão do destaque, selos, abas, dia escolhido, rótulo do destaque |
| `bg-sidebar-active`, `text-sidebar-active-foreground`, `ring-sidebar-active-border` | #E8EEF7, #1B3A6B (9,7:1), #D3DEEF | item ativo claro da barra lateral (v2 "claro") |
| `--navy-deep` | #0F2548 | hover do botão azul-marinho |
| `--highlight`, `--highlight-tint`, `border-highlight-border`, `--highlight-line` | #FFFFFF, #E6EEFA, #D3DEEF, #1B3A6B a 8% | superfície clara do destaque, do painel de entrada e da página inicial (degradê, contorno e linhas finas) |
| `--highlight-warm`, `border-highlight-warm-border`, `--highlight-warm-line` | #FDE6DC, #F3CDBD, #C94A26 a 10% | o mesmo, no tom laranja ("Chamada em dia") |
| `bg-action`, `hover:bg-action-hover` | #E45735, #C94A26 | **só** a ação principal (variante `action` do `Button`) |
| `text-action-ink` | #B8401C | texto/link laranja sobre branco ou névoa (5,5:1) |
| `bg-action-soft`, `bg-brand-soft`, `bg-success-soft`, `bg-warning-soft`, `bg-info-soft` | tons suaves | quadradinhos de ícone, fundos de apoio |
| `text-success` | verde #1F7A3D | presença e pago |
| `bg-sidebar` | branco | barra lateral |

**Contraste do laranja:** branco sobre #E45735 dá 3,68:1, que só passa como texto grande. Por isso a variante `action` usa texto de 19 px em negrito (texto grande pela WCAG) e escurece para #C94A26 no hover (4,68:1). Teste: `tests/unit/design-v2-contrast.test.ts`. O tema escuro do v2 fica para depois: só há valores mínimos para nada sumir.

### Componentes
| Componente | Arquivo | Props |
|---|---|---|
| `AppShell` | `src/components/app/app-shell.tsx` | `navLabel`, `sections: NavSection[]` (`{ key, label, items: { href, label, icon, exact?, except? }[] }`; grupo vazio some), `academy?: { name, switchHref? }`, `user`, `roleLabel?`, `isPlatformAdmin`, `notice?`, `children`. Barra lateral a partir de 1024 px; abaixo, cabeçalho compacto e folha (`MobileNav`). Também exporta `InitialsAvatar({ name, tone?: "muted" \| "brand" })` e `SIGN_OUT_PATH` |
| `PageHeader` | `src/components/app/page-header.tsx` | `title` (é o h1), `description?`, `action?`, `className?` |
| `ActionLink` | idem | `href`, `children`, `icon?` (padrão "+"), `className?`: o link laranja da ação principal. Uma por tela |
| `HighlightCard` | `src/components/app/highlight-card.tsx` | `eyebrow?` (escrito normal; o CSS põe em caixa-alta), `title`, `description?`, `action?`, `beltinho?: { pose, alt?, decorative? }`, `mobileBeltinho?: "small" \| "hidden"`, `headingLevel?: 1 \| 2` (padrão 2), `className?`. É uma `section` com o título como nome (região) e `data-slot="highlight-card"` |
| `HighlightLink` | idem | `href`, `children`: a pílula azul-marinho com a seta (era branca até o v2 "claro"). Para formulário, `highlightButtonClass` + `<HighlightArrow />` no `SubmitButton` |
| `StatCard` | `src/components/app/stat-card.tsx` | `title` (h3; `headingLevel?: 2 \| 3`), `icon`, `tone?: "navy" \| "green" \| "orange" \| "amber" \| "purple"`, `value?`, `valueLabel?` (vira dt/dd), `unit?` (na linha do número), `support?`, `description?` (fonte e período), `children?`, `actions?`, `className?`. É um `Card` |
| `StatIcon` | idem | `tone?`, `children`: o quadradinho colorido sozinho |
| `Beltinho` | `src/components/app/beltinho.tsx` | `pose: BeltinhoPose` (as 14 de `BELTINHO_POSES`, os arquivos de `public/brand/beltinho/`), `size?` (px da caixa com a margem de 8%; sem `size`, use a classe `[--beltinho-size:…]`), `decorative?`, `alt?`, `priority?`, `className?`. Alt padrão por pose em `BELTINHO_ALT` |
| `Sheet` | `src/components/ui/sheet.tsx` | Sheet do shadcn sobre o Dialog do Radix: `Sheet`, `SheetTrigger`, `SheetContent` (`side?`, `closeLabel?`), `SheetTitle`, `SheetDescription`, `SheetClose` |
| `NavLink` | `src/components/app/nav-link.tsx` | `href`, `exact?`, `except?` (sub-rotas com item próprio), `icon?`, `children` |
| `Button variant="action"` | `src/components/ui/button.tsx` | a ação principal laranja em pílula, 48 px |

**Faixa desenhada:** um desenho só, em `src/components/students/belt-chip.tsx` (ver abaixo).

### Peças compartilhadas da passada final (19/12/2026)
| Peça | Arquivo | Uso |
|---|---|---|
| `BeltGraphic` / `BeltChip` / `BeltInfo` | `src/components/students/belt-chip.tsx` | Um desenho em SVG para todas as telas: corpo na cor da faixa, tarja do meio nas infantis de duas cores, ponteira preta (vermelha na preta) com uma tarja branca por grau (até 6), blocos alternados na coral, sem ponteira na vermelha; contorno de 1,5 px na cor do texto. `BeltGraphic({ belt, degree?, size?: "sm" \| "md" })` é decorativo. `BeltChip` (listas e fichas; `compact` deixa só o desenho à vista) e `BeltInfo` (destaque, com `note?`) escrevem o texto `beltLabel()` ("Azul, 2º grau"), que os E2E procuram |
| `SubmitButton` | `src/components/forms/form-parts.tsx` | Pílula de 44 px; `variant="action"` é o laranja de 48 px. Laranja só no envio principal (cadastro em página própria, aprovar graduação, confirmar faixa), um por tela; os salvar de dentro das telas ficam azul-marinho |
| `Button` | `src/components/ui/button.tsx` | Todo botão é pílula (os tamanhos `xs` e `sm` mantêm o canto curto) |
| `SectionCard` | `src/components/app/section-card.tsx` | `title`, `icon`, `tone?`, `description?`, `action?`, `id?` (âncora), `headingLevel?`, `roomy?` (respiro dos formulários de página), `contentClassName?`. Seções da ficha do aluno e formulários de aluno, responsável, turma e plano |
| `StatusPill` | `src/components/app/status-pill.tsx` | `tone: "active" \| "inactive" \| "paused" \| "danger" \| "info"`, `icon?`. Também é a base do status do aluno e da mensalidade |
| `HighlightCard` | `src/components/app/highlight-card.tsx` | Novos: `size?: "default" \| "compact"` (coluna estreita, como na chamada) e `tone?: "navy" \| "orange"` (laranja escuro, #C94A26 a #A8391A, AA para texto pequeno; só para a conquista do momento, "Chamada em dia") |
| `PageHeader` | `src/components/app/page-header.tsx` | As ações quebram linha no celular (sem `shrink-0`) |
| `SwitchTrack` | `src/components/ui/switch-track.tsx` | O desenho do interruptor ("Aprova graduações" e "Certificado também nos graus"); quem usa é um botão com `role="switch"` |
| Textos de erro | `src/components/errors/error-text.ts` | `PAGE_ERROR_TITLE` e `PAGE_ERROR_TEXT` (o `PageError` sem uso foi apagado) |

Revisão geral: títulos de seção num tamanho só (20 px, 800), seletores com 44 px, colunas de formulário alinhadas pelo topo. Script e capturas em `docs/design/v2-implementation/compartilhado/`.

### v2 "claro" (19/12/2026, pedido do fundador)
O fundador pediu que as partes escuras ficassem brancas, "com traços", para um ar mais limpo. Os blocos grandes em azul-marinho chapado viraram claros; o azul-marinho ficou só nos acentos pequenos e o laranja continua só na ação principal.

| Peça | Antes | Agora |
|---|---|---|
| `HighlightCard` (tom `navy`) | degradê azul-marinho, texto branco, pílula branca | degradê do branco ao azul bem claro (#E6EEFA), contorno fino (#D3DEEF), linhas diagonais finíssimas em azul a 8%, brilho azul atrás do Beltinho; título em tinta, frase em cinza, rótulo em caixa-alta em azul tatame; botão em pílula azul-marinho com texto branco (11,3:1) e hover #0F2548 |
| `HighlightCard` (tom `orange`) | laranja escuro, texto branco | do branco ao laranja bem claro (#FDE6DC), contorno #F3CDBD, linhas em laranja a 10%; rótulo em `text-action-ink` (4,6:1); mesmo botão azul-marinho |
| `NavLink` ativo | pílula azul-marinho cheia, texto branco | pílula azul bem clara (#E8EEF7) com contorno fino de 1 px, texto e ícone em azul tatame (9,7:1, negrito) e um traço vertical curto (3 × 20 px) à esquerda |
| `AuthFrame` (painel da marca) | azul-marinho com texto branco | o mesmo claro do destaque, com borda à direita (computador) ou embaixo (celular); logotipo azul; slogan em tinta e frase em cinza |
| Página inicial (`/`) | azul tatame chapado | fundo do app (branco desde a Sprint 13) com o grafismo névoa (`public/brand/beltflow-grafismo-nevoa.svg`), título em tinta, "Entrar" em azul-marinho e "Criar conta" em contorno |

Ficam azuis (pequenos, ajudam a leitura): o dia escolhido na faixa de dias, as abas e filtros escolhidos, o avatar de iniciais `brand`, a barrinha da aula aberta. Contraste dos pares novos em `tests/unit/design-v2-contrast.test.ts`. Na versão Azul, as superfícies claras viram o azul-noite (#121E33 a #172A48); no Escuro, o grafite (#1F2125 a #2A2D32), com o texto claro de sempre. Capturas em `docs/design/v2-implementation/claro/` (`capture.mjs`).

### Decisões desta fundação
- O menu tem três grupos: **Academia** (Visão geral, Alunos, Turmas, Frequência, Graduações, Financeiro), **Ferramentas** (Certificados) e **Configurações** (Professores, Equipe, Configurações). As permissões são as de antes (`can.*`); Certificados segue `can.seeCertificates`. Com Certificados à vista, o item Graduações não acende dentro de `/graduation/certificates`.
- O cartão da academia no topo da barra só vira "Trocar de academia" quando há para onde trocar (mais de uma academia, ou Super Admin); senão é só o cartão.
- No celular, o cabeçalho compacto tem o botão de menu, o logotipo e o avatar da conta; o "Sair" fica no rodapé da folha.
- As páginas fora da academia (lista, conta, plataforma) usam a mesma barra, com "Minhas academias" e "Minha conta".
- Visão geral: saudação "Oss, mestre <nome>!" para dono e professor e "Oss, <nome>!" para admin e financeiro (um título no começo do nome, como "Mestre", é pulado). A frase e a ação vêm das aulas de hoje: chamada aberta (continuar), próxima aula (abrir chamada), aulas já passadas (ver a frequência) ou sem aula (turmas ou alunos); o financeiro vai às mensalidades. A ação principal laranja é "Novo aluno" para quem cadastra aluno.
- "Ações do dia" **não** foi criada: além da graduação (que já tem o próprio card, com números reais), o DAL não tem ausentes nem aulas experimentais por confirmar. Fica para quando houver dados.
- O título "Agenda de hoje" substitui "Chamadas de hoje"; a agenda mostra o professor da aula. Os títulos de página das outras telas (ex.: "Chamada") mudam nas frentes de cada tela.
