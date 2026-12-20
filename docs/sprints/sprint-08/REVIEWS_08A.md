# Sprint 08a: achados das revisões e o que corrigir (20/12/2026)

Três revisões independentes rodaram ao mesmo tempo, depois da integração (E2E 187 passaram e 15 pulados, duas vezes):
- **Segurança:** nenhum crítico nem alto.
- **Banco adversarial:** nenhum crítico e nada vazando entre academias, mas 4 altos.
- **UX:** 136 capturas em `captures-08a/`.

Todos os itens abaixo entram na rodada de correções. Onde havia escolha, o coordenador decidiu, já que o fundador autorizou seguir o plano sem consulta durante a noite. As decisões vão para o `docs/DECISIONS.md`, seção "Sprint 08a — revisões", para o fundador confirmar.

## Banco e segurança (frente FIX-BANCO)
Migration nova `20261228000400_actions_review_fixes.sql`; nunca editar as já commitadas.

### Altos
1. **Escalada e dispensa (BD-A1):** o leve que sobe para "possível abandono" sobe também se estiver dispensado, voltando a `open` com evento `reopen`. O silenciado que sobe de nível acorda (volta a `open`). Turma: a chave ganha o episódio (por exemplo, a data em que abriu), para que um aviso novo nasça depois de uma recuperação de verdade. Na reabertura de `done` ou `resolved` num episódio novo, nasce um aviso novo, sem herdar `opened_at` nem ações. Mensalidade e interessado dispensados continuam dispensados (é o mesmo fato).
2. **Ausência depois de afastamento ou ativação (BD-A2):** contar os dias a partir de `greatest(última presença, última mudança para active)`, tirada de `student_status_events`. Sem presença depois da ativação, o aviso não abre antes do prazo contado da ativação.
3. **Turma "recuperada" (BD-A3):** fecha como `class_recovered` só com `sessions >= mínimo and rate >= limite`. Com poucas aulas ou sem chamada, o aviso continua aberto.
4. **Testes fracos (BD-A4):** acrescentar casos exatamente na borda de cada prazo (mensalidade, interessado, certificado e a janela de 90 dias, turma), um teste com `p_graduation = false` (o caminho de 10 minutos não fecha "pronto para avaliação" sem motivo), um pagamento anterior ao lembrete e a inadimplência na borda (teste 35), e as sabotagens correspondentes no grupo `08a`. Todas as mutações listadas na revisão têm que ser pegas.

### Médios
5. **Notas de interessado apagado ou anonimizado (SEG-M1, BD-M6):** `delete_lead` e `anonymize_stale_leads` também apagam a nota dos eventos dos avisos daquele interessado. A guarda de `alert_events` ganha uma exceção controlada, só para anular `note`, como a do `actor_id`. Na tela, o campo de nota avisa: "Não escreva dados de saúde."
6. **Desempenho (BD-M1, M2):**
   - **A atualização da abertura de página:** fica abaixo de 500 ms na escala do teste. A elegibilidade, que é cara, sai do caminho da requisição: em produção roda na rodada da madrugada (`pg_cron`). No local, roda quando o dono ou um aprovador abre a página de Ações uma vez por dia; na Visão geral e no menu, nunca. Uma rodada só por requisição: o layout e a página não podem chamar as duas.
   - **`list_alerts`:** reescrita numa consulta única com junções (sem as quatro funções por linha), com `p_limit` e `p_offset`. A Visão geral pede só o mais urgente.
   - **O script de desempenho:** reprova as duas rodadas.
7. **Retenção e novas matrículas (BD-M3, M7):**
   - Aluno arquivado sai da retenção na data do arquivamento.
   - **Decisão do coordenador:** a volta de afastamento **não** é matrícula nova. A volta de inativo ou cancelado conta, como rematrícula.
8. **Graduação anulada (BD-M4):** fecha como `expired`, com o motivo `graduation_voided`, nunca como `graduated` com a evidência da graduação anterior.
9. **Lista de prova com valores (BD-M5, UX-3):** `academy_results_rows` devolve também `num_weight` e `den_weight` (centavos quando o indicador é em dinheiro) e a data relevante (vencimento ou pagamento). A tela soma e mostra o total.
10. **Janela de 14 dias (BD-M8):** ações com menos de 14 dias ficam fora do denominador e aparecem como "em observação" na lista.

### Baixos
11. **Aviso de outra academia (SEG-B1):** `get_alert` e `alert_history` recebem `p_academy_id`; o aviso de outra academia dá `alert_not_found`. As Server Actions passam a academia da URL.
12. **Matrícula futura (SEG-B2, BD-B8):** `alert_in_scope` exige `starts_on <= hoje`.
13. **Atualização forçada (SEG-B3):** `p_force` só uma vez por minuto.
14. **Caracteres (SEG-B4):** banco e app aceitam os mesmos (recusar `\t`, `\r`, U+2028 e U+2029 nos dois lados, ou aceitar nos dois). Use uma lista só e um teste de espelho.
15. **Data na chave (BD-B1):** a chave usa `to_char(..., 'YYYY-MM-DD')`, independente do `DateStyle`.
16. **Falha da atualização (BD-B2):** registra `last_refresh_error_at` e não repete a rodada pesada a cada página por 1 minuto.
17. **Evidências (BD-B3, B4):** o arquivamento aponta para o evento certo (ou `{"type":"archived"}`). `not_eligible` não finge ser um registro.
18. **TRUNCATE (BD-B5):** gatilho que impede `TRUNCATE` em `alert_events`, como o de `certificates`.
19. **Corridas (BD-B6, B7, B9):**
    - a atualização não regrava `last_refreshed_at` depois de um `save_alert_settings` concorrente;
    - `close_alert` vê a ação gravada na reconferência;
    - `alert_row` confere a academia antes do `FOR UPDATE`.
20. **Purga (BD-B10):** Resultados de meses além da guarda mostram "Dados de avisos apagados após 13 meses" em reengajamento e recebido após lembrete.
21. **Corrida no script (BD-B11):** o script de desempenho também testa "a segunda sessão vê a primeira e sai".
22. **Último contato no aviso (UX-2):** `list_alerts` devolve `last_action` (`{at, channel, outcome, actor_name}`).
23. **Resultado "Mensagem enviada" (UX-12):** novo resultado `message_sent` na lista fechada (CHECK). O "Sim, mandei" grava `whatsapp` com `message_sent`.
24. **Contagem que não bate (UX-16):** 12 "Prontos" nas Ações contra 11 no cartão de Graduação. Descobrir a causa e alinhar (mesma data de referência e mesmo filtro), ou explicar na tela.
25. **Documentação (SEG-B5):** `docs/SECURITY.md` (seção 08a), `docs/DATABASE.md` e `docs/DEPLOYMENT.md` (agendar `refresh` de madrugada e `purge_old_alerts`).

## Telas (frente FIX-TELAS)
26. **Alcance por papel (UX-1):** a pílula "Meus avisos" vira "Todos", com uma linha por papel sob o título:
    - **professor:** "Você vê as ausências dos alunos das suas turmas e os certificados pendentes.";
    - **financeiro:** "Você vê as mensalidades vencidas.";
    - **aprovador:** acrescenta "e quem está pronto para avaliação";
    - **admin:** "Você vê tudo, menos quem está pronto para avaliação (só o mestre e os aprovadores)".
27. **Último contato no cartão (UX-2):** "Último contato: hoje, WhatsApp, Mestre Demo", com `last_action` (item 22).
28. **Lista de prova (UX-3):** colunas de valor e vencimento ou pagamento, total no rodapé e o nome como link para a ficha.
29. **Ordem (UX-4):** a lista é ordenada pela data do fato (vencimento, última presença, data do pedido ou da graduação), a mais antiga primeiro. O texto diz "Os mais antigos primeiro", e o cartão mostra a data do fato, não "Aberto hoje". O destaque da Visão geral segue a mesma ordem.
30. **Grade (UX-5):** `items-start` na grade, para o cartão vizinho não esticar.
31. **Pílulas (UX-6):** quebram linha a partir de `lg`. A pílula selecionada fica sempre à vista no celular (rola até ela).
32. **Cartão enxuto (UX-7):** à mostra, só o botão principal e "Registrar contato". "Ligar", "Ver a ficha", "Lembrar depois", "Dispensar" e "Histórico" vão para um menu "Mais" acessível.
33. **Mensagens (UX-8):** um texto padrão para o aluno ("Oi, {nome}! Sentimos sua falta no treino…") e outro para o responsável ("Oi, {nome}! Sentimos falta de {aluno} no treino…"). Para isso, o campo `{aluno}` entra nos modelos, e o app escolhe pelo `contact.target`. Os modelos do dono continuam editáveis (um por tipo, com os dois campos).
34. **Palavra "piloto" (UX-9):** sai dos textos. No lugar, "Desde quando a academia usa o BeltFlow" e "Antes do BeltFlow".
35. **Interruptor (UX-10):** vira uma caixa "Não contatar pelo app (mensagem ou ligação)". **Decisão do coordenador:** a ligação também conta, como já funciona.
36. **"Mandou a mensagem?" (UX-11):** a pendência fica no `sessionStorage` e a pergunta volta quando a aba recarrega.
37. **Histórico (UX-12):** "Mensagem enviada pelo WhatsApp" (item 23).
38. **Página do aviso no celular (UX-13):** o histórico vem antes, o formulário fica recolhido, e sai o link para a própria página.
39. **Resultados no celular (UX-14):** "Como é calculado" fica num bloco que abre e fecha.
40. **Português (UX-15):** sem traço solto nem ponto duplo no vazio da lista de registros.
41. **Baixos da UX:**
    - destaque com título de ação ("Mensalidade vencida da Isabela");
    - ícone das Ações diferente do de Frequência;
    - contador do menu em tom neutro;
    - rótulos sem unidade repetida;
    - o texto da configuração para o admin diz que só o dono muda;
    - Resultados com "mês em andamento" e frases naturais;
    - "Observação, não causa" uma vez só por cartão;
    - o painel da ficha sem repetir nome e avatar;
    - o cartão de turma com ícone de turma;
    - Resultados para quem não pode ver respondendo **HTTP 404** (`notFound()`), não 200.

## Verificação ao fim de cada frente
`npm run check`, `test:db`, sabotagens e mutações (todas pegas), `db lint`, desempenho dentro da meta. O E2E completo e as capturas `-depois` ficam com a frente que terminar por último, em acordo com o coordenador.
