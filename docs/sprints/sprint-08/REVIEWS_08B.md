# Revisões da Sprint 08b — Campeonatos

## 1. Segurança (revisão independente, só leitura, 20/12/2026)
Nada crítico nem alto. Isolamento entre academias, catálogo só da plataforma, filtro do professor, portal e link externo conferidos e corretos.

| # | Nível | Achado | Correção decidida |
|---|---|---|---|
| SEG-M1 | Médio | Evento arquivado continua mostrando o link oficial (ficha, ficha do aluno, portal) e ninguém consegue corrigir o link depois de arquivar | Devolver `official_url` nulo quando arquivado nas funções de leitura e esconder o link na tela |
| SEG-B1 | Baixo | `private.competition_entry_row` não confere `found` depois do `for update` (corrida com exclusão vira erro de FK) | `not_found` depois da trava |
| SEG-B2 | Baixo | Peso medido e caracteres invisíveis com brechas (U+200B, dígitos de largura total, "libras", NBSP) | Recusar toda a categoria `Cf` e normalizar (NFKC) antes do teste de peso, nos dois lados; texto livre das notas registrado como resíduo no SECURITY |
| SEG-B3 | Baixo | O financeiro lê o catálogo direto pela API (`is_team_member`) | Filtrar dono, admin e professor |
| SEG-B4 | Baixo | Lista de candidatos do professor não segue a regra do banco (`championship-candidates.ts`) | RPC de candidatos usando `competition_can_manage` |
| SEG-B5 | Baixo | `delete_competition_entry` não confere evento arquivado | Mesma checagem de `record_`/`clear_competition_result` |
| SEG-B6 | Baixo | A plataforma muda nome e data de evento que já tem resultados | Congelar `starts_on` (não pode ir para depois de um resultado lançado); o nome segue editável e auditado |

Decisões da frente BANCO avaliadas: catálogo sem SELECT para contas do portal (correta), professor lê todas as inscrições e mexe só nas dele (aceitável), arquivado visível (correta, com o SEG-M1).

## 2. Banco adversarial (revisão independente, transações com rollback, 20/12/2026)
Isolamento por UUID conhecido sem falhas (portal, outra academia, plataforma). Desempenho bom: com 558 eventos e 24.851 inscrições, `list_championships` 6 ms, `medal_board` 4 ms, `student_competitions` 10 ms. Confirmou SEG-B5, SEG-B6 (também no evento da academia) e parte do SEG-B2 (largura total, "libras" e U+200B passam; NBSP já é recusado).

| # | Nível | Achado | Correção decidida pelo coordenador |
|---|---|---|---|
| BD-M1 | Médio | Inscrição "única" quebra com maiúsculas ("Leve", "leve", "LEVE") e permite dois absolutos; o quadro infla | Único normalizado (minúsculas, espaços colapsados); no absoluto, único por evento, aluno e divisão de idade, ignorando a categoria de peso |
| BD-M2 | Médio | Evento cancelado depois do resultado continua dando medalha e aparecendo no portal; o resultado não é mais corrigível; `record_competition_result` não trava o evento | **Recusar cancelar evento com resultado lançado** (limpe os resultados antes); `record_competition_result` e `save_competition_entry` travam o evento (`for share`); quadro e portal ignoram evento cancelado por garantia |
| BD-M2b | Médio | Mudar `starts_on` para o futuro com resultado lançado (academia e plataforma) | Recusar quando houver resultado (`championship_not_editable`) |
| BD-M3 | Médio | Histórico (06b) sem "sobre quem" nas três tabelas novas | `private.audit_subject`: inscrição e resultado → aluno; campeonato → nome |
| BD-B1 | Baixo | Aluno cancelado ou inativo pode ser inscrito | Inscrição nova só para `experimental`, `active` e `on_leave` |
| BD-B2 | Baixo | Aluno arquivado aceita resultado mas não deixa desistir | Sempre permitir mudar para `withdrew` e excluir; resultado continua permitido (histórico) |
| BD-B3 | Baixo | Resultado em inscrição `interested` | Resultado só para `registered` ou `confirmed` |
| BD-B4 | Baixo | Peso sem unidade ("-76", "76,5") passa | **Mantido**: pode ser o nome oficial da divisão; o que se proíbe é peso medido (com unidade). Para o fundador confirmar |
| BD-B5 | Baixo | `registration_deadline` não é aplicado | **Mantido**: é informativo (o link oficial manda); documentar |
| BD-B6 | Baixo | Faixa e divisão de idade declaradas não conferem com o aluno | **Mantido**: dado declarado, como no regulamento de cada evento |
| BD-B7 | Baixo | `competition_results` sem índice com `academy_id`; `athletes_count` calculado para todo o catálogo antes de filtrar | Índice `(academy_id, entry_id)`; filtrar antes de contar |
| BD-T1–T6 | Lacunas | Mutações que passariam: filtro de ano do `medal_board`, cancelado no `record_`, cancelado no portal, `count(distinct)`, arquivado no `clear_`, `audit_subject` | pgTAP e sabotagens novas para cada uma |

## 3. UX (revisão independente com 202 capturas em `captures-08b/`, 20/12/2026)
Sem rolagem lateral em 375 px, no máximo uma ação laranja por tela, 404 corretos por papel. Bons: aviso de conferência calmo, recusa de peso e de `http://` bem explicada, portal claro para um pai, formulários da 08b mantêm os valores depois de erro.

| # | Nível | Achado | Correção decidida |
|---|---|---|---|
| UX-A1 | Alto | "Novo interessado" (07b) perde Turma, Período e Como chegou depois de um erro | Remontar o formulário com os valores devolvidos (`key={formKey(state)}`), como na 08b; E2E |
| UX-M1 | Médio | Inscrição sem aluno mostra "Identificador inválido." | "Escolha o aluno." |
| UX-M2 | Médio | Evento já começado: o laranja continua sendo "Inscrever aluno" e o formulário vem antes dos atletas | Depois do início, atletas e resultados primeiro; inscrição recolhida e sem laranja |
| UX-M3 | Médio | Professor não entende por que alguns atletas não têm controles | Nota curta na linha: "Aluno de outra turma: só a equipe dele muda" |
| UX-M4 | Médio | "Participações" cortado no quadro em 375 px; rótulo diferente de "Participou" | Um rótulo só, sem corte |
| UX-M5 | Médio | No celular, o primeiro evento só aparece no fim da primeira tela | Filtros recolhidos em "Filtrar (n)" no celular |
| UX-M6 | Médio | Nomes iguais no seletor de alunos | Faixa e número de matrícula ao lado do nome (com a lista de candidatos vinda do banco, SEG-B4) |
| UX-B1 | Baixo | Alvos pequenos: nome do atleta (23 px) e links da lista de prova | 44 px |
| UX-B2 | Baixo | Lista de prova: o link leva o nome da turma junto; "Presenças: sim" | Link só no nome; rótulo natural |
| UX-B3 | Baixo | Portal: mesmo evento em dois cartões (peso e absoluto); "Kids" em inglês | Agrupar por evento; manter "Kids" (nome usado nas federações), revisto pelo fundador |
| UX-B4 | Baixo | Ficha do aluno sem link para o evento | Link para a ficha do evento |
| UX-B5 | Baixo | Subtítulo "Outro. Já realizado." seco | Frase natural |
