# PRD — BeltFlow
## Visão
Ecossistema digital para academias de Jiu-Jitsu: gestão, crescimento, evolução, rentabilidade, retenção e produtividade. Missão: reduzir burocracia para que mestres ensinem. Visão: referência brasileira, expansão internacional futura. Academia do mestre como piloto, não cliente exclusivo.

## Perfis
Super Admin da plataforma; dono/mestre; administrador; professor; financeiro; aluno; responsável legal. Uma conta pode ter vínculos em múltiplas academias. Responsável pode acompanhar vários filhos.

## Módulos
| Módulo | Escopo | Fase |
|---|---|---|
| Fundação | Login, onboarding, academia, memberships, RBAC, RLS, auditoria | MVP |
| Alunos | Foto, contatos, nascimento, matrícula, turma, professor, plano, responsável, histórico; status interessado, experimental, ativo, afastado, inativo, cancelado | MVP |
| Turmas | Horários, sessões, chamada mobile, presença/falta, histórico e frequência | MVP |
| Graduação | Faixas adultas e infantis, graus, tempo de faixa, critérios configuráveis, histórico, elegibilidade, aprovação humana, cerimônias em lote posteriormente | MVP |
| Financeiro | Planos, bolsas, descontos, vencimentos, mensalidades, pagamentos manuais, receitas previstas/recebidas, inadimplência | MVP |
| Certificates | Logo, cores, textos, assinaturas, campos dinâmicos e PDF; depois editor drag-and-drop, fontes, fundos, posições, QR e verificação | MVP / evolução |
| Dashboard | Alunos ativos, receitas, inadimplência, frequência, crescimento, ações | MVP / evolução |
| Portal aluno | Faixa, grau, tempo, frequência, horários, certificados, mensalidades, avisos | Piloto |
| Portal responsável | Filhos vinculados, frequência, pagamentos, avisos, certificados e autorizações | Piloto |
| Sites | Página por academia, logo, cores, fotos, equipe, endereço, horários, modalidades, história, WhatsApp, redes e formulário | Piloto |
| CRM | Interessados, contatos, aula agendada, realizada, matrícula, conversão e histórico | Piloto |
| Avaliação técnica | Critérios configuráveis, histórico, metas e observações privadas; defesa, guarda, finalizações, raspagens, controle, disciplina, condicionamento | Evolução |
| Championships | Calendário por local/federação, links oficiais, equipes, categorias, resultados, medalhas | Evolução |
| Intelligence | Alertas, ações e relatórios de impacto | Evolução |
| Super Admin | Academias, planos, assinaturas, trials, cupons, suporte, feature flags, logs, métricas, eventos, status | Fundação / evolução |

## Fluxos essenciais
Dono cria academia e convida professor; professor cadastra aluno e turma, abre sessão e registra chamada; mestre revisa elegibilidade e aprova graduação; certificado é emitido com snapshot dos dados; financeiro registra mensalidade e pagamento; aluno/responsável consulta apenas seus registros; visitante envia interesse para CRM. Cadastro público de menor é iniciado pelo responsável e não concede acesso automático a dados privados.

## Critérios de aceite MVP
Uma academia consegue completar todos os fluxos administrativos sem SQL manual. Interface desktop/mobile, validação de campos, estados de erro/vazio/loading, permissões verificadas, testes de isolamento e build aprovados. Graduação não automática. Pagamentos manuais auditáveis. PDF válido e fiel ao modelo. Nenhum erro crítico conhecido. Portal completo e editor livre não bloqueiam o MVP.

## Fora do MVP
Aplicativos nativos, QR check-in temporário, integrações de federações, cobrança automática, editor avançado, IA generativa, múltiplas unidades avançadas, domínio personalizado e automações externas. Não prometer antes de validar.

## Notas de implementação da Sprint 07 (19/12/2026)
- **Interessado** deixou de ser uma situação do aluno: virou o **lead** do CRM (`leads`), com funil próprio (novo, contatado, aula agendada, virou aluno, perdido). O aluno nasce na conversão, como `experimental` ou `active`; a conversão do OUTCOMES conta quando ele passa a ativo (D-S7-15).
- **Portal do aluno:** faixa, grau, tempo na faixa, frequência dos últimos 90 dias, horários, certificados e mensalidades. **Ficou fora:** elegibilidade à graduação (D-S7-3). Os avisos entraram na Sprint 14, como recados do Mural.
- **Portal do responsável:** filhos menores com vínculo legal conferido. **Ficaram fora:** autorizações e pagamento pelo app (não existe pagamento online).
- **Site da academia** (`/a/<slug>`): gerado dos dados, com formulário de aula experimental. **Ficaram fora:** fotos, equipe, cores e modalidades (D-S7-14).
- Nenhuma conta para menores de 18 no piloto (D-S7-2).
