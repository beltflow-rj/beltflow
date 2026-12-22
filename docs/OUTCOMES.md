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

**Frequência como implementada na Sprint 03 (D-S3-3, 18/12/2026):** presenças ÷ (presenças + faltas) nas aulas do período (desde 22/12/2026, só as de chamada fechada: ver abaixo), arredondada para o inteiro mais próximo. A falta justificada sai do denominador; a presença avulsa conta como presença; quem estava afastado não leva falta ao fechar a chamada; sem presença nem falta no período, não há percentual. O cálculo fica no banco (`private.attendance_rate`, devolvido por `student_attendance_summary`); a ficha do aluno mostra os últimos 30 dias.

**Só conta a chamada fechada (revisão antes do piloto, R1, 22/12/2026):** a aula aberta que ninguém fecha tem só as presenças, porque a falta nasce no fechamento; contada, ela puxava a frequência para 100% e escondia quem faltou. A presença numa aula aberta continua valendo para a graduação e para a última presença do aluno.

**Novas matrículas (R8, 22/12/2026):** contam na data de matrícula da ficha, e não na data em que o cadastro entrou no sistema. Vale também para o interessado que vira aluno já ativo, adulto ou criança. Quem começou como experimental conta no dia em que ficou ativo. Aluno que veio da planilha sem essa data não conta. A volta de quem estava inativo ou cancelado continua contando no dia da volta.
