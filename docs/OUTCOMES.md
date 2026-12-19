# OaaS — BeltFlow Intelligence
A arquitetura é SaaS; o posicionamento é OaaS quando entregamos ações e medimos resultados, não apenas funcionalidades. Cinco pilares: crescimento, rentabilidade, retenção, evolução e produtividade.

| Sinal | Ação | Indicador |
|---|---|---|
| 7 dias sem treino | Sugerir contato | Retorno após contato |
| 15 dias sem treino | Alerta de possível abandono | Retenção/coortes |
| Mensalidade vencida | Lembrete aprovado | Valor recebido após ação |
| Lead sem atendimento | Notificar responsável | Conversão lead/matrícula |
| Elegibilidade | Solicitar revisão do mestre | Avaliações realizadas |
| Turma com baixa frequência | Revisar horários | Frequência por sessão |
| Queda de matrículas | Revisar funil | Novas matrículas |
| Certificado pendente | Lembrar responsável | Tempo até emissão |

Prazos configuráveis, regras determinísticas primeiro. Registrar sinal, ação, responsável, data, status, resultado e evidência. Deduplicar alertas, permitir silenciar e respeitar consentimentos. Não enviar mensagens externas automaticamente sem autorização e integração adequada. IA futura para recomendações e relatórios, sem decisão automática de graduação.

## Métricas
Frequência = presenças / sessões esperadas elegíveis; definir ausências justificadas. Inadimplência = valor vencido em aberto / valor vencido no período. Conversão = matrículas / leads da mesma coorte. Retenção = alunos da coorte inicial ainda ativos / alunos da coorte inicial. Reengajamento = alunos ausentes que retornaram após ação, sem alegar causalidade. Tempo economizado = diferença entre tempos medidos antes/depois para tarefas equivalentes. Registrar baseline antes do piloto, janela, fonte e denominador. Relatório mensal diferencia observação, estimativa e atribuição comprovada.

**Frequência como implementada na Sprint 03 (D-S3-3, 18/12/2026):** presenças ÷ (presenças + faltas) nas aulas não canceladas do período, arredondada para o inteiro mais próximo. A falta justificada sai do denominador; a presença avulsa conta como presença; quem estava afastado não leva falta ao fechar a chamada; sem presença nem falta no período, não há percentual. O cálculo fica no banco (`private.attendance_rate`, devolvido por `student_attendance_summary`); a ficha do aluno mostra os últimos 30 dias.
