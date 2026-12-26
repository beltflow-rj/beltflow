# Sprint 19 — O dinheiro do dia e os dias sem aula

> Plano: `docs/sprints/SPRINT_19_PLAN.md` (T1 a T6 aprovadas). Contrato do banco: `docs/sprints/sprint-19/CONTRACT.md`.

## 19b — Os dias da academia (telas, 26/12/2026)
O banco entrou antes, com as migrations `20270101002200` a `20270101002500`. Esta parte é só tela: **sem migration e sem dependência nova**. As escolhas Z9 a Z20 esperam a confirmação do fundador (`docs/DECISIONS.md`).

### O que existe
| # | O quê | Onde |
|---|---|---|
| 1 | **Dias sem aula:** de um dia a outro, a academia toda ou algumas turmas, motivo só da equipe, lista e desfazer. Antes de gravar, diz quantas aulas saem e quantas já têm chamada. Depois, oferece o recado do Mural já escrito | `/classes/no-class-days`, a partir de Turmas, Frequência e Aulas sem chamada |
| 2 | O dia sai da Agenda, do destaque, da Frequência, de Aulas sem chamada e do aviso de sumiço que fala delas. Abrir uma chamada nesse dia avisa antes e pede confirmação | Visão geral, Frequência e aula extra |
| 3 | **Ausência combinada:** "Volta em tal dia", trocar e tirar | Ficha; no aviso, **Mais → Avisou quando volta**. Aparece na turma, na chamada e na semana |
| 4 | **Sua semana:** aulas dadas, presença, quem faltou a todas, quanto entrou e o pendente, com a semana anterior. O professor vê só as aulas dele, sem dinheiro | Cartão na Visão geral e `/week` |
| 5 | **Ainda não vieram** usa a conta do banco e ganhou Abrir WhatsApp | Ações |
| 6 | **Experimental hoje**, com nome e idade. Interessados pede a turma e diz por quê | Chamada e Interessados |
| 7 | **Portal:** a parada, o próximo treino de verdade e o telefone da academia | Início, Horários e Mensalidades |
| 8 | **Convite:** com a conta errada, a tela diz e oferece sair, no lugar do botão de aceitar | Convite da equipe e do portal |
| 9 | Fechamentos novos no histórico, e a mensagem de sumiço sem os dias que não tiveram aula | Ações |
| 10 | Guias do mestre, do professor e do portal, com o mesmo número de páginas, e `docs/PILOT_TRAINING.md` | `docs/guides/` |

### Toques medidos
Um recesso de 14 aulas, de Frequência até "Registrado", com o motivo: **5 toques** no contador dos testes, que conta cada campo como um. No celular, o calendário do aparelho pede mais dois por data: são **9**, ou **8** sem o motivo. No ensaio, 13 aulas custaram 31 toques e 13 motivos escritos.

### Segurança
- A academia vem sempre de `requireAcademy`. O registro e o aluno do `bind` são conferidos na ação e de novo no banco.
- O financeiro não recebe a ausência combinada nem a semana. O professor não recebe dinheiro. O portal não recebe o motivo. A chamada não recebe o contato do interessado. Os quatro foram conferidos no HTML que o servidor manda.
- "Não quer mensagens" e menor sem responsável legal: sem link, e o telefone não sai da leitura.

### Para unir com a 19a
`receivedBetween`, em `src/lib/data/week.ts`, soma os pagamentos do período pelo dia do pagamento, sem os estornados. Se o Caixa tiver a mesma leitura, vale trocar por ela.

### Provas
Ver "Provas da 19b", no fim deste arquivo.

### Provas da 19b
Tudo no Supabase do ensaio, com academias criadas pelos próprios testes e dados fictícios. A Tatame Azul não foi mudada.

- **Unitários:** 7.624 passaram e 4 são pulados. Novos: `days-domain`, `days-actions` e `week`. Os de `never-came` deixaram de conferir a consulta antiga, porque a conta agora é do banco (pgTAP), e passaram a conferir o pedido, o contato e a mensagem.
- **Navegador, no build de produção:** `tests/e2e/days-off.spec.ts`, com 7 cenários, no computador e no celular. Com ele, os das telas tocadas: aulas sem chamada, ainda não vieram, dia a dia, Mural, convites do portal, portal, Interessados, Ações, turmas, chamada no celular, alunos, graduação, primeira semana, cadastros, telas estreitas e áreas de toque.
- **O que os testes antigos pegaram, e foi corrigido:** o link de Dias sem aula empurrava o botão da chamada para fora da primeira tela e entrava antes dele no teclado. Os dois links desceram para depois das listas.
- **O que as capturas pegaram:** em 320 px, o selo da ausência cortava a data. Agora o texto quebra a linha, com teste.
- **Capturas olhadas** em 390 e 320 px, no Claro e no Escuro.

### Não provado
- iPhone (motor do Safari), leitor de tela e o WhatsApp abrindo de verdade.
- Academia com mais de 90 alunos em Sua semana.
- As duas mensagens novas ainda não passaram pelo advogado.
- Em Horários, no portal, a parada vem de uma segunda leitura do Início. Se ela falhar, a grade aparece sem o aviso.
