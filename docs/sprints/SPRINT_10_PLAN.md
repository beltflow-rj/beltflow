# Sprint 10 — Plano: prontidão para o piloto

**Status:** **aprovado pelo fundador em 20/12/2026, com todas as recomendações da seção 9.** A 10a está em andamento na `feature/sprint-10a-pilot-ready`; a 10b fica para a semana antes do piloto.
**Base:** `develop` em `f83c506` (Sprints 01 a 09a integradas). Branch proposta: `feature/sprint-10a-pilot-ready`.
**Por que agora:** as 9 sprints do roteiro estão no `develop`. O que ficou de fora delas é a 09b (gateway), o editor avançado e a avaliação técnica, e os três ficam para depois do piloto (D-S9-10 e D-S9-14). O próximo marco do `docs/ROADMAP.md` é o **gate do piloto**: "autorização de dados, treinamento, backup, feedback e baseline". O `docs/PILOT.md` pede também "exportação/saída".

## Resumo para o fundador (uma página)
- **Proposta: dividir em duas entregas.**
  - **10a, "Pronto para o piloto" (agora, só no computador):** o que a academia do mestre precisa no primeiro dia e o que falta de segurança. Não precisa de conta nova nem de nuvem.
  - **10b, "Subir para a nuvem" (uma semana antes do piloto, com você):** criar o Supabase da BeltFlow, configurar a Vercel, levar o app ao `main` e testar e-mails, login e backup no ambiente real. Cada passo exige sua ação ou autorização (`docs/DEPLOYMENT.md`). Fica para quando você marcar a data.
- **O que entra na 10a:**
  1. **Importar alunos por planilha.** Hoje a academia teria de cadastrar aluno por aluno. O dono baixa um modelo, preenche (ou cola a planilha que já usa), vê uma **prévia** com os erros linha por linha e só então confirma. Nada é gravado antes da confirmação, e nada é duplicado.
  2. **Exportar os dados da academia.** O dono baixa um arquivo com alunos, responsáveis, presenças, graduações e mensalidades. Serve para a saída do piloto e para o direito de portabilidade da LGPD.
  3. **Primeiros passos.** Uma lista na tela inicial de uma academia nova: configurar a academia, criar as turmas, importar os alunos, convidar a equipe. Cada item fica marcado sozinho quando é feito de verdade e some quando a lista termina.
  4. **Fale com a BeltFlow.** Um botão para a equipe da academia mandar sugestão ou relatar problema. Chega na área da plataforma, com a tela de onde veio. É o canal de feedback que o piloto pede.
  5. **Segurança que estava pendente:** política de conteúdo (CSP), limite de tentativas nas ações sensíveis e a revisão humana de segurança antes do piloto (`docs/SECURITY.md`).
  6. **Backup testado:** um roteiro de cópia e restauração testado no banco local, para repetir na nuvem na 10b.
- **O que fica de fora:** gateway, editor avançado, avaliação técnica, aplicativo de celular, várias unidades. Também não entra nenhuma ferramenta externa de monitoramento de erros, porque exigiria conta nova (D-S10-7).
- **O que preciso de você:** aprovar o plano e a divisão, e responder às decisões da seção 9. As que mais pesam: o formato da planilha (D-S10-1), o que fazer com aluno menor sem responsável na planilha (D-S10-2) e quem pode importar e exportar (D-S10-3).
- **Pendência que segura o piloto, não esta sprint:** a entrevista com o mestre (D10, `docs/PILOT.md`). Ela define o baseline e pode mudar faixas, status e a regra do menor. Se a planilha dele tiver outro formato, a importação aceita mapear as colunas (seção 3).

## 1. Objetivo
1. **10a:** deixar a academia do piloto entrar, colocar os próprios dados, sair com eles e falar com a BeltFlow, com os controles de segurança que faltavam e um backup testado. Tudo no Supabase local, com dados sintéticos.
2. **10b:** pôr o app no ar no ambiente da BeltFlow, com o banco na nuvem, e repetir ali as verificações principais. Só com as contas criadas por você e cada passo autorizado.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Gateway de pagamento | 09b, depois do piloto (D-S9-10) |
| Editor avançado de certificados e avaliação técnica | Sprints próprias, depois do piloto (D-S9-14) |
| Importar presenças antigas, histórico de graduações e mensalidades antigas | Depois; a 10a importa só o cadastro e a faixa atual (D-S10-4) |
| Importar planilha do Excel (`.xlsx`) | A 10a aceita CSV, que o Excel e o Google Planilhas salvam; `.xlsx` exigiria biblioteca nova (D-S10-1) |
| Monitoramento de erros externo (Sentry ou parecido) | Exige conta; decisão D-S10-7 |
| Autocadastro de academia | Depois do lançamento; hoje a academia nasce pela plataforma (D5) |
| Tornar o repositório privado, proteção de branches | Ação sua no GitHub (`docs/DEPLOYMENT.md`); entra no checklist da 10b |
| Treinamento e acompanhamento semanal do piloto | Seu, com o mestre; a 10a entrega o roteiro de treinamento em `docs/` |

## 3. Importar alunos (10a)
- **Quem:** dono e administrador (D-S10-3). Nova tela em **Alunos → Importar planilha**.
- **Passos:**
  1. Baixar o modelo CSV (colunas em português, com uma linha de exemplo sintética).
  2. Enviar o arquivo (até 1 MB e 1.000 linhas por vez). Se as colunas tiverem outros nomes, a tela pede para ligar cada coluna ao campo certo.
  3. **Prévia:** cada linha mostra "Será criado", "Já existe (pulado)" ou o erro em português ("Data de nascimento inválida", "Faixa desconhecida"). Nada foi gravado ainda.
  4. Confirmar. A importação grava tudo **numa transação só**: ou entram todas as linhas válidas, ou nenhuma. O resultado diz quantos entraram e quantos foram pulados, e pode ser baixado.
- **Campos:** nome, data de nascimento, telefone, e-mail, data de matrícula, situação, faixa e grau atuais (como "declarados", igual ao cadastro de hoje) e, para menores, nome, telefone, e-mail e parentesco do responsável.
- **Duplicados:** mesmo nome e mesma data de nascimento na academia contam como o mesmo aluno e são pulados, nunca sobrescritos (D-S10-5).
- **Ciência dos dados (D-S2-9):** quem importa confirma, uma vez, que a academia avisou os alunos e responsáveis, com a mesma versão do texto do cadastro. Fica registrado por aluno, como hoje.
- **Segurança:** a academia vem da sessão (`requireAcademy`), nunca do arquivo; o banco valida o papel; o arquivo é lido no servidor e não é guardado; células que começam com `=`, `+`, `-` ou `@` são tratadas como texto (injeção de fórmula na exportação); a importação entra no histórico de alterações (06b) como um evento com a contagem, sem copiar os dados; academia suspensa não importa (09a).
- **Limite do plano (09a):** passar do limite de alunos ativos só gera o aviso que já existe, como no cadastro manual.

## 4. Exportar os dados (10a)
- **Quem:** só o dono (D-S10-3), em **Configurações → Exportar dados**. Também na academia suspensa, porque o dado é dela.
- **O que vem:** um `.zip` com um CSV por assunto: alunos, responsáveis e vínculos, turmas, presenças, graduações, mensalidades e pagamentos, certificados emitidos (lista, não os PDFs), interessados do CRM. Um `LEIAME.txt` explica cada arquivo e a data da exportação.
- **O que não vem:** fotos e PDFs (D-S10-6, para manter o arquivo pequeno; ficam para depois), senhas, dados de outras academias, histórico de alterações técnico.
- **Segurança:** gerado na hora e entregue direto, sem ficar guardado; `no-store`; células protegidas contra fórmula; registrado no histórico de alterações ("Dados exportados por Fulano"); limite de 3 exportações por hora por academia.

## 5. Primeiros passos (10a)
- Aparece na tela inicial para o dono e o administrador de uma academia com menos de 30 dias ou com algum passo por fazer.
- Passos, cada um com um link para a tela certa e marcado pelo dado real, sem botão de "marcar como feito": dados da academia preenchidos; pelo menos uma turma com horário; pelo menos um aluno; pelo menos mais uma pessoa na equipe; regra de graduação revisada; primeira chamada feita.
- Dá para esconder a lista ("Não mostrar mais"), e a escolha fica salva por pessoa.

## 6. Fale com a BeltFlow (10a)
- Botão no menu do app para toda a equipe da academia. Formulário curto: tipo (sugestão, problema, dúvida), texto (até 2.000 caracteres) e a página de onde veio, preenchida sozinha.
- Chega em **Plataforma → Mensagens**, com academia, pessoa, data e situação (nova, vista, resolvida). A equipe da academia vê as próprias mensagens e a situação.
- **Aviso na tela:** "Não escreva dados de alunos aqui". Sem anexo na 10a.
- Tabela nova com RLS, grants explícitos e teste negativo entre academias, como toda tabela.

## 7. Segurança e operação (10a)
- **CSP:** política com `nonce` por requisição pelo `proxy.ts`, conforme a documentação do Next 16 instalada em `node_modules/next/dist/docs/`. Começa em modo de relatório (`Report-Only`) nos testes, e o E2E falha se a página registrar violação. Depois vira a política de verdade.
- **Limite de tentativas:** contador no banco (sem serviço externo) para importar, exportar, enviar mensagem, convidar pessoas e reenviar convite. O login e a recuperação de senha já têm o limite do Supabase Auth; a 10a documenta os números e confere no local.
- **Revisão de segurança antes do piloto:** a revisão estática e a adversarial do banco que fazemos em toda sprint, agora sobre o app inteiro, mais um checklist de LGPD (`docs/legal/DATA_INVENTORY.md`) atualizado com importação, exportação e mensagens.
- **Backup:** script `scripts/backup-local.mjs` (cópia do banco local com `pg_dump`) e roteiro de restauração em `docs/OPERATIONS.md`, testados: faz a cópia, apaga o banco, restaura e confere a contagem das tabelas. Na 10b, o mesmo roteiro com o backup do Supabase na nuvem.
- **Erros:** hoje a tela de erro só mostra o Beltinho triste, sem nenhum código. A 10a passa a mostrar um código curto de referência (o `digest` do Next, que não revela detalhe técnico) e a registrar no log do servidor esse código, a rota e a academia, sem dados pessoais. Assim, quando alguém mandar o código pelo "Fale com a BeltFlow", dá para achar o erro.
- **Roteiro de treinamento** em `docs/PILOT_TRAINING.md`: o que mostrar ao mestre, ao professor e ao financeiro no primeiro dia.

## 8. Critérios de aceite da 10a
1. Um CSV com 500 alunos sintéticos (adultos e menores com responsável) entra em menos de 10 segundos no local; a prévia mostra os erros de um arquivo com linhas ruins, e nada é gravado sem a confirmação.
2. Importar o mesmo arquivo duas vezes não cria nenhum aluno novo na segunda.
3. O professor, o financeiro e uma pessoa de outra academia não conseguem importar nem exportar, testado no banco (pgTAP) e na tela (E2E).
4. A exportação de uma academia não traz nenhuma linha de outra academia (teste com duas academias e conferência linha a linha).
5. Uma célula `=HYPERLINK(...)` no nome do aluno sai como texto no CSV exportado.
6. Os primeiros passos são marcados só pelos dados reais e somem quando a lista termina.
7. A mensagem enviada pela academia aparece para a plataforma, e nenhuma outra academia a lê.
8. A CSP está ativa e nenhuma página do E2E registra violação.
9. O roteiro de backup e restauração roda do começo ao fim no local, e as contagens batem.
10. `npm run check`, `test:db`, sabotagens, mutações, `db lint` e o E2E duas vezes, todos verdes; revisões de segurança, banco e UX com capturas, e a rodada de correções.

## 9. Decisões para o fundador
| # | Decisão | Opções | Recomendação | Bloqueia a 10a? |
|---|---|---|---|---|
| D-S10-0 | Divisão e ordem | 10a agora e 10b uma semana antes do piloto; tudo junto | **10a agora, 10b com a data do piloto marcada** | Sim |
| D-S10-1 | Formato da planilha | CSV com modelo e ligação de colunas; também `.xlsx` | **CSV com modelo e ligação de colunas** (o Excel e o Google Planilhas salvam CSV; nada de biblioteca nova) | Sim |
| D-S10-2 | Aluno menor sem responsável na planilha | Recusar a linha; importar como "inativo" até ter responsável | **Importar como inativo**, com aviso na prévia, porque a regra D-S2-4 só deixa menor ativo com responsável | Sim |
| D-S10-3 | Quem importa e quem exporta | Importar: dono e administrador. Exportar: só o dono; ou dono e administrador | **Importar: dono e administrador. Exportar: só o dono** (a exportação leva tudo de todos) | Sim |
| D-S10-4 | O que a importação traz | Só cadastro e faixa atual; também histórico | **Só cadastro e faixa atual** na 10a | Não |
| D-S10-5 | Aluno duplicado | Pular; atualizar | **Pular, nunca sobrescrever**, e listar os pulados | Não |
| D-S10-6 | Fotos e PDFs na exportação | Fora agora; dentro | **Fora na 10a**; entram depois se o piloto pedir | Não |
| D-S10-7 | Monitoramento de erros | Só log do servidor agora; Sentry (conta sua) | **Só log agora**; reavaliar na 10b, com a conta criada por você | Não |
| D-S10-8 | Mensagens do "Fale com a BeltFlow" | Só a plataforma lê; também aviso por e-mail | **Só a plataforma lê na 10a**; e-mail depois do SMTP próprio (10b) | Não |

## 10. Riscos
- **A planilha do mestre pode ser diferente do modelo.** A ligação de colunas cobre nomes diferentes; formatos de data diferentes (`dd/mm/aaaa` e `aaaa-mm-dd`) são aceitos; o resto aparece como erro na prévia.
- **CSP pode quebrar algo que os testes não cobrem** (PDF, fontes, imagens do site). Por isso começa em modo de relatório e só vira política depois do E2E limpo duas vezes.
- **Limite de tentativas no banco** é simples e suficiente para o piloto; um serviço dedicado fica para o lançamento.
- **A 10b depende de você:** criar o Supabase e a conta de e-mail, configurar a Vercel e autorizar o deploy. Sem isso, a 10a fica pronta no local e o piloto não começa.

## 11. Método
O mesmo das Sprints 08 e 09 (`docs/PROJECT_MEMORY.md`, seção 0.6): contrato com os nomes fixados, frentes BANCO, APP e TELAS em paralelo com um só agente no banco, integração, revisões de segurança, banco e UX com capturas, rodada de correções, E2E duas vezes, relatório e memória. Push, PR e merge só com a sua autorização.
