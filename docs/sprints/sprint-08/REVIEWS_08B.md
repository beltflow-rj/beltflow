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
