# Design v2 — relatório da aplicação no app

**Data:** 19/12/2026. **Branch:** `feature/design-v2`, a partir da `feature/sprint-06a-certificates`. **Status:** concluído localmente, **esperando o fundador**.
**Direção:** `docs/design/DESIGN_V2.md`, tirada das 5 referências do fundador (`docs/design/referencias-v2/`) e do kit do Beltinho. As 4 escolhas foram confirmadas pelo fundador em 19/12/2026: barra lateral, nomes do menu das referências, rótulo em caixa-alta e laranja `#E45735`. Ele pediu "seja criativo, use as skills instaladas".

## Como foi feito
1. **Fundação**, por um agente:
   - tokens (fundo névoa, cartões de raio 24 px com sombra suave, azul-marinho `#1B3A6B`, laranja `#E45735`);
   - `AppShell` com a barra lateral branca, que vira folha abaixo de 1024 px;
   - `PageHeader` e `ActionLink`, `HighlightCard` com o Beltinho, `StatCard`, `Beltinho`, `Sheet` e `Button variant="action"`.
   - A Visão geral serviu de vitrine.
2. **Cinco frentes de tela em paralelo**, cada uma com os seus arquivos (`docs/design/v2-implementation/BRIEF_TELAS.md`):
   - Alunos;
   - Turmas e Frequência;
   - Graduações e Certificados;
   - Financeiro e o painel da Visão geral;
   - Configurações, equipe, plataforma, conta, telas de entrada e páginas de erro.
3. **Passada das peças compartilhadas:**
   - faixa única com a ponteira e os graus;
   - `SubmitButton` em pílula;
   - `SectionCard` e `StatusPill`;
   - `HighlightCard` com os tamanhos `compact` e `orange`;
   - `PageHeader` que quebra linha no celular;
   - interruptor único;
   - revisão de consistência entre as telas.

Skills usadas pelos agentes: `beltflow-brand`, `impeccable`, `high-end-visual-design` e `emil-design-eng`.

## O que muda para quem usa
- **Navegação:** barra lateral com três grupos:
  - **Academia:** Visão geral, Alunos, Turmas, Frequência, Graduações e Financeiro;
  - **Ferramentas:** Certificados;
  - **Configurações:** Professores, Equipe e Configurações.
  - Cada papel vê só o que pode, como antes. No celular, um cabeçalho compacto abre o menu numa folha.
- **Cada tela tem:**
  - título grande e, no máximo, uma ação principal em laranja;
  - um cartão de destaque azul-marinho com o Beltinho quando a mensagem pede, com a pose ligada ao assunto:
    - Faixa na graduação;
    - Guarda para chamar à ação;
    - Oss ou Piscada quando está tudo em dia;
    - Vitória nos certificados pendentes;
    - Dúvida em estado vazio;
    - Tristeza no erro.
- **Faixa desenhada igual em todo o app:** ponteira preta (vermelha na preta), até 6 tarjas de grau, faixas infantis de duas cores e a coral.
- **Telas de entrada:** duas colunas, com o painel azul-marinho, o Beltinho e o formulário.

## Regras mantidas
- **Nada inerte:** a busca Ctrl K, o sino, Campeonatos, Relatórios e Ajuda não aparecem. "Salvar chamada" também não entrou, porque cada toque já grava.
- **Números só reais.** Ficaram de fora, por falta de dado no banco:
  - as formas de pagamento;
  - os gráficos históricos e "em relação ao mês anterior";
  - as colunas "Frequência %" e "Treinos";
  - "Ações do dia";
  - a faixa de cada aluno na lista da chamada.
- **A lógica de dados, as permissões e as Server Actions não mudaram.** A chamada mantém a fila de marcações, o `tab_id`/`seq` e o retry.
- **Contraste AA:**
  - o branco sobre `#E45735` dá 3,68:1, então o botão laranja usa texto grande e em negrito, coberto por `tests/unit/design-v2-contrast.test.ts`;
  - o destaque laranja usa um tom mais escuro;
  - os selos de situação mantêm o texto na cor normal.

## Decisões tomadas pelos agentes (para o fundador conferir; `docs/DECISIONS.md`)
- A barra lateral vira folha abaixo de 1024 px (celular e tablet).
- **Saudação:**
  - "Oss, mestre <nome>!" para o dono e o professor;
  - "Oss, <nome>!" para o admin e o financeiro.
- **O botão do destaque da Visão geral segue as aulas reais de hoje:**
  - "Continuar chamada";
  - "Abrir chamada";
  - "Ver a frequência";
  - "Turmas" quando não há aula na grade;
  - as mensalidades para o financeiro.
- **Graduações:** não tem ação laranja, porque a graduação começa sempre a partir de um aluno.
- **"Status" continua "Status"** na ficha do aluno.
- **Telas de entrada:** usam a pose Oss, porque não existe a pose "Saudação" no kit.
- **Financeiro:** no anel do resumo, verde quer dizer pago, azul a receber e vermelho vencido. O laranja fica reservado à ação principal.
- **Tema escuro:** fica para depois. Os tokens novos só têm valores mínimos.

## Verificação (19/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` | lint e tipos ok, **1956 testes unitários** em 76 arquivos, build ok |
| `npx playwright test`, duas vezes seguidas no mesmo servidor, depois de `db:reset` | **120 passaram e 1 pulado** em cada rodada ; depois da troca dos blocos escuros por claros, de novo 120 passaram e 1 pulado em cada rodada (1958 unitários) |

Os specs E2E foram ajustados aos rótulos novos ("Visão geral", "Frequência", "Graduações", "Novo aluno") e à folha do menu no celular (helper `openAppMenu`). O teste da fundação passou a aceitar o nome da academia duas vezes na página de convite.

## Evidências visuais
- **Por frente:** antes e depois, no computador e no celular, em `docs/design/v2-implementation/<frente>/`:
  - `alunos`;
  - `frequencia`;
  - `graduacoes`;
  - `financeiro`;
  - `configuracoes`.
- **App inteiro depois da passada final:** `docs/design/v2-implementation/compartilhado/`.

## Pendências
- Tema escuro, com o Financeiro como na referência 2.
- Portal do aluno com pílulas no topo (Sprint 07).
- A faixa de cada aluno na chamada, que pede a faixa no DAL da chamada.
- **Tela do histórico de alterações (06b):** usa o visual antigo e ganha o v2 quando as duas branches se juntarem.
- Componentes que dependem de dados novos, quando eles existirem:
  - formas de pagamento;
  - séries históricas;
  - "Ações do dia".
