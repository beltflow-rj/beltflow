# Registro de decisões
Formato: data, contexto, alternativas, escolha, motivo, consequências e aprovação.

## Decisões do planejamento original (kit 0.0.1)
- Nome aprovado pelo fundador: BeltFlow (substitui o nome anterior).
- Stack: Claude, GitHub, Vercel, Supabase; Hostinger futuramente conforme necessidade.
- Arquitetura SaaS multi-tenant; posicionamento OaaS; academia do mestre como piloto.
- Propostas mantidas: identidade preto/laranja, planos e metas do planejamento, MVP modular, graduação humana, pagamentos manuais primeiro.

## Decisões aprovadas em 2026-12-18 (auditoria inicial — "aprovo como proposto")
| ID | Decisão | Alternativas | Motivo | Consequência |
|---|---|---|---|---|
| D1 | Repositório mantém o nome `beltflow` (não `beltflow-platform`) | Renomear | Já criado; nome curto | Docs atualizados |
| D2 | Conta de escrita no GitHub | — | **Pendente**: a conta logada nesta máquina, de outra empresa, tem só leitura no repositório | Sem push até resolver |
| D3 | npm como gerenciador de pacotes | pnpm | Já instalado; sem dependência extra | `package-lock.json` versionado |
| D4 | Login somente e-mail + senha no MVP | Magic link, Google | Menor superfície; uso simples | Senha ≥ 10 com letras e números; confirmação de e-mail obrigatória |
| D5 | Piloto sem autocadastro de academia: Super Admin cria academia + convite do dono | Autosserviço | Controle no piloto; sem cobrança ainda | `create_academy` exige `platform_admins` |
| D6 | Uma membership por (academia, usuário), papel principal + permissões extras explícitas | Múltiplos papéis por usuário | Simples, auditável; cobre "professor autorizado a graduar" | Coluna `permissions text[]` com lista fechada |
| D7 | Banco local com Docker é o padrão de desenvolvimento e testes | Projeto remoto de dev | Testes de RLS rápidos e sem dados reais | Supabase CLI em `devDependencies` |
| D8 | Planos pagos (GitHub Pro, Vercel Pro, Supabase Pro) antes do piloto com dados reais | Free | Uso comercial, backups, proteção de branch | Custo ≈ US$ 50/mês a aprovar na contratação |
| D9 | Convites dentro da Sprint 01 | Sprint 02 | Fluxo "dono convida professor" é fundação | Implementado |
| D10 | Entrevista com o mestre | — | **Pendente** (data a definir) | Bloqueia regras de graduação (Sprint 04) e baseline OaaS |
| D11 | Repositório **público** temporariamente | Privado | Decisão do fundador para agilizar | Nunca commitar segredos/dados reais; tornar privado antes de dados reais ou do piloto |

Resolução das inconsistências da auditoria (A1–A10): ver `docs/DATABASE.md` → "Decisões de modelagem".

## Decisões da Sprint 02 (aprovadas em 2026-12-18 — "como proposto")
Plano: `docs/sprints/SPRINT_02_PLAN.md`, seção 11.

| ID | Decisão | Alternativas | Motivo | Consequência |
|---|---|---|---|---|
| D-S2-1 | O professor vê todos os alunos da academia | Só os das próprias turmas | Turmas só existem na Sprint 03 | Reavaliar na Sprint 03 |
| D-S2-2 | Dono, admin e professor cadastram e editam alunos; o financeiro só lê | Só dono e admin | O professor está no tatame quando o aluno chega | Matriz em SQL (`create_student`, `update_student`) e em `can.editStudents` |
| D-S2-3 | "Interessado" fica fora dos status do aluno | Status `lead` no aluno | Lead é assunto do CRM (Sprint 07) | Status: `experimental`, `active`, `on_leave`, `inactive`, `cancelled` |
| D-S2-4 | Menor de 18 anos só fica ativo com responsável legal vinculado | Só aviso na tela | Proteção de menores (LGPD) e cobrança correta | Regra no banco, calculada no fuso da academia; a tela explica e desabilita a opção |
| D-S2-5 | Sem CPF, RG, dados médicos, gênero e endereço do aluno | Cadastro completo | Minimização (LGPD) | O CPF pode voltar no financeiro, se for necessário para cobrança |
| D-S2-6 | Faixa e grau **declarados** no cadastro até a Sprint 04 | Esperar o módulo de graduação | O piloto precisa cadastrar quem já treina | Campo `declared_belt`/`declared_degree`; não é graduação oficial |
| D-S2-7 | Foto do aluno já nesta sprint, privada e opcional | Deixar para depois | Ajuda o professor a reconhecer o aluno | Bucket privado, URL assinada curta (desde 22/12/2026, rota do próprio app sem link: na nuvem a rede de entrega podia manter a cópia além do prazo), financeiro sem acesso |
| D-S2-8 | Importação de planilha fica para antes do piloto, depois da entrevista | Fazer agora | O formato da planilha do mestre ainda é desconhecido (D10) | Fora do escopo da Sprint 02 |
| D-S2-9 | Registro mínimo de ciência de uso dos dados no cadastro | Termo completo | O texto final depende da revisão jurídica | Grava versão, autor e data; texto atual marcado como provisório (`2026-12-provisorio`) |

**Ajuste de implementação comunicado ao fundador (2026-12-18):** o plano dizia que o financeiro veria "só nome, status, contato e responsáveis". Na prática, ele lê todas as colunas do cadastro do aluno, inclusive a data de nascimento.
- **Motivo:** permissão por coluna no Postgres vale por perfil de banco (`authenticated`), não por papel do app. Restringir colunas exigiria views ou RPCs de leitura para cada tela.
- **O que segue protegido:** observações (tabela separada com policy própria) e fotos (bucket com policy própria). Detalhes em `SECURITY.md`.
- **Reavaliar** na Sprint 05 (financeiro), quando o papel ganhar telas próprias.

## Decisões da Sprint 03 (aprovadas em 2026-12-18 — "como proposto")
Plano: `docs/sprints/SPRINT_03_PLAN.md`, seção 11.

| ID | Decisão | Alternativas | Motivo | Consequência |
|---|---|---|---|---|
| D-S3-1 | O professor continua vendo todos os alunos na lista geral; a chamada mostra só a turma | Só os alunos das turmas dele | O professor cobre colegas e recebe alunos novos no tatame | Mantém D-S2-1; reavaliar no piloto |
| D-S3-2 | O professor matricula e desmatricula alunos na turma, assim como o dono e o admin | Só dono e admin | É o professor quem conhece a turma | Matriz em SQL e em `can.*`, com testes |
| D-S3-3 | A falta justificada sai do denominador da frequência | Contar como falta | Não pesar contra o aluno | Frequência = presenças ÷ (aulas realizadas em que estava matriculado − justificadas) |
| D-S3-4 | O professor corrige a chamada até 48 h depois da aula (72 h desde a T6, em 26/12/2026); depois disso, só dono ou admin, com auditoria | Sem limite, ou só no dia | Corrige esquecimentos sem deixar o registro aberto para sempre | Regra no banco, testada no pgTAP |
| D-S3-5 | A aula é criada na hora, ao tocar em "Abrir chamada", e há "aula extra" manual | Rotina agendada que cria as aulas da grade | Sem rotina de servidor e sem aulas vazias | Abertura idempotente: tocar de novo devolve a mesma aula |
| D-S3-6 | A faixa etária da turma só gera aviso na matrícula | Bloquear a matrícula | Academias pequenas misturam idades | Aviso na tela; o banco não bloqueia |
| D-S3-7 | Sem check-in do próprio aluno (QR) nesta fase | Fazer agora | Fora do MVP (PRD) | Portal do aluno na Sprint 07 |
| D-S3-8 | Capacidade da turma é um campo opcional, só informativo | Bloquear a lotação | O mestre ainda não disse como lida com lotação (D10) | Sem trava no banco |
| D-S3-9 | Um professor responsável por aula, que pode ser trocado | Vários professores por aula | Simplicidade no MVP | Assistentes ficam para depois |
| D-S3-10 | O financeiro vê só o percentual de frequência de cada aluno, sem o detalhe das presenças | Ver o detalhe | Minimização (LGPD) | O detalhe fica fora do alcance do financeiro no banco |

## Decisões técnicas (ADRs)
### ADR-0001 — Tenant explícito na URL (2026-12-18)
- **Contexto:** usuário pode pertencer a várias academias. **Alternativas:** cookie de "academia ativa"; subdomínio.
- **Escolha:** `/app/[academySlug]/...`; o servidor resolve slug → academia via `requireAcademy`, exigindo membership ativa (RLS). Sem vínculo → 404.
- **Consequências:** links compartilháveis, sem estado oculto; o `academy_id` nunca vem do cliente. Aprovado no plano da Sprint 01.

### ADR-0002 — Escrita sensível somente por funções SQL (2026-12-18)
- **Contexto:** regras como "admin não promove a admin" e "ninguém altera o dono" são difíceis de expressar com policies de UPDATE.
- **Escolha:** `authenticated` não tem INSERT/DELETE em nenhuma tabela; memberships e convites mudam só via RPC `SECURITY DEFINER` com `search_path = ''`, verificação de `auth.uid()` e papel. Leituras continuam com RLS.
- **Consequências:** regra centralizada e testável (pgTAP); RLS segue como defesa em profundidade.

### ADR-0003 — `cacheComponents` desativado (2026-12-18)
- **Contexto:** o Next.js 16 gerou o projeto com Cache Components ligado. **Alternativa:** adotar `use cache: private` e Suspense por rota.
- **Escolha:** desativado; todas as páginas autenticadas são dinâmicas.
- **Motivo:** dados são por tenant/usuário; elimina risco de cache compartilhado entre academias e simplifica a fundação. Reavaliar quando houver gargalo de performance medido.

### ADR-0004 — TypeScript 5.x (2026-12-18)
- **Contexto:** TypeScript 7.1 (nativo) é o mais recente no npm, mas o `create-next-app` 16.5.3 fixa `^5`.
- **Escolha:** seguir a versão suportada pelo Next. Reavaliar quando o Next declarar suporte.

### ADR-0005 — Convite por link copiável, sem envio de e-mail próprio (2026-12-18)
- **Contexto:** não há provedor de e-mail contratado (Resend previsto).
- **Escolha:** o convite gera um link de uso único (token de 256 bits, armazenado só como SHA-256, validade 7 dias, vinculado ao e-mail). O dono envia o link pelo canal que preferir (ex.: WhatsApp).
- **Consequências:** funcionalidade real, sem simular integração. Envio automático por e-mail entra quando houver SMTP (antes do piloto).

### ADR-0006 — Contraste acessível da marca (2026-12-18)
- Energia `#E45735` sobre branco = 3,68:1 (reprovado AA). No modo claro o primário é `#B93E22` (5,56:1); no escuro, `#E45735` com texto Tatame (5,18:1). Neutro `#858585` reprovado sobre Kimono → texto secundário claro `#5F5F5F`. Detalhes em `DESIGN_SYSTEM.md`.

### ADR-0007 — Portas próprias do Supabase local (2026-12-18)
- Já havia outro stack Supabase usando 54321/54322 na máquina do fundador. O BeltFlow usa a faixa 55320–55329 para não interferir.

## Pendências
Marca/domínio (INPI), entrevista com o mestre (D10), regras de graduação, validação de preços, orçamento real (D8), revisão jurídica (LGPD/termos), integrações, acesso de escrita ao GitHub (D2), tornar o repositório privado antes de dados reais (D11).

### ADR-0008 — Identidade visual v3: rota "Fluxo", tema "Tatame azul" (2026-12-18)
- **Contexto:** o pacote recebido tinha problemas de leitura e construção. Uma v2 ("f" com nó de faixa) foi descartada pelo fundador, que pediu refazer do zero com as 21 referências enviadas e os 6 repositórios de skills (brand-identity, canvas-design, theme-factory, frontend-design, brand-guidelines, tillwell-brand).
- **Processo:** brief estratégico e filosofia visual ("Rigor em Movimento"); lettering próprio, sem fonte; três rotas (Graus no b, Lapela, Fluxo) testadas em 16 px, em uma cor, no teste de apertar os olhos, em ícone de app e em patch; quatro temas de cor com contraste medido.
- **Escolha (fundador):** **Fluxo + Tatame azul**. O "fl" num traço contínuo é o símbolo, e o azul de tatame de competição é a cor da marca.
- **Motivo:** o nome vira desenho (inspirado na referência favorita, a Azara); a marca é única, funciona em uma cor e evita o clichê digital de fundo preto com laranja. As cores das faixas viram o sistema funcional de graduação.
- **Consequências:**
  - Interface em Manrope, família única (Inter e Space Grotesk saem).
  - Tokens claro e escuro em `src/app/globals.css`.
  - Componente `Logo` com os SVGs oficiais; favicon, apple-icon e manifest novos; landing refeita sem os sinais de design genérico.
  - Skill `.claude/skills/beltflow-brand` para manter a marca nas próximas sessões.
  - Exportações `.ai` e PDF pelo Illustrator 2027.

### ADR-0009 — Foto do aluno: reduzida no navegador e regravada no servidor (2026-12-18)
- **Contexto:** fotos de celular têm de 3 a 8 MB, e o Next aceita 1 MB por Server Action por padrão. Fotos de menores pedem cuidado extra: o EXIF pode trazer a localização GPS.
- **Alternativas:**
  - URL assinada de upload direto para o Storage;
  - Route Handler próprio;
  - Server Action com redução no navegador e regravação no servidor.
- **Escolha:** Server Action (`uploadPhotoAction`). Antes do envio, o navegador reduz a foto para no máximo 800 px no maior lado, em JPEG 0,85 (em geral de 100 a 300 KB). O servidor então faz quatro coisas:
  - confere a assinatura do arquivo (JPEG, PNG ou WebP), não só o tipo informado;
  - limita o tamanho a 900 KB;
  - regrava com `sharp`: aplica a orientação, limita a 800 px, gera JPEG e descarta todos os metadados;
  - grava em `academy_id/student_id/<uuid>.jpg`.

  O limite de corpo das Server Actions continua o padrão do Next (1 MB).
- **Motivo:**
  - a localização e os dados do aparelho saem da foto mesmo se o navegador for pulado (app futuro, script, chamada direta);
  - a orientação de fotos de retrato fica certa;
  - nenhuma Server Action aceita corpos grandes;
  - não há token de upload no cliente.
- **Consequências:**
  - `sharp` vira dependência explícita do app (já vinha com o Next).
  - O bucket continua com limite de 2 MB, como defesa em profundidade.
  - A troca de foto passa pela RPC `set_student_photo`, que devolve o caminho anterior para a ação apagar o arquivo exato.

### Decisões de implementação da Sprint 02 (2026-12-18, para confirmação do fundador)
Tomadas durante a implementação, com o fundador ausente. Todas seguem as regras do `CLAUDE.md` e podem ser revistas.

| Tema | Decisão | Motivo |
|---|---|---|
| Cadastrar e vincular responsável | Uma RPC atômica (`create_and_link_guardian`), em migration nova | Antes eram duas chamadas: uma falha no vínculo deixava responsável órfão e duplicava na nova tentativa |
| Desvincular o único responsável legal de um menor ativo | A tela não mostra o botão e explica o motivo (o banco também recusa) | Regra do projeto: nenhum botão fadado ao erro |
| Mudança de status | O seletor começa em "Escolha o novo status", sem destino pré-marcado | Um clique distraído não pode gravar um evento no histórico imutável |
| Formulários de responsável | Server Action + Zod no servidor, sem React Hook Form | Regra do `CLAUDE.md`: React Hook Form só para formulário complexo no cliente. O plano (seção 6) citava React Hook Form também no responsável; a máscara de telefone pedida foi feita |
| Telefone | Máscara enquanto digita, `(21) 99999-0000`. Grava só os dígitos, aceita +55. Texto sem número é recusado, em vez de virar vazio | Pedido do plano, mais a regra de não perder dado em silêncio |
| Links de telefone | `tel:+55...` (formato internacional) | Funciona de qualquer DDD e em qualquer aparelho |
| Professor vendo aluno arquivado na edição | Aviso específico ("fale com o dono ou um administrador") | Ele não pode desarquivar |
| Grau 0 | "Sem grau" no formulário; salvar grava nulo | Os dois significam a mesma coisa e aparecem iguais |
| Formulários de página única | Largura máxima `max-w-2xl` | Leitura confortável no desktop |
| Menu da academia | No celular, uma linha com rolagem lateral; a seção atual fica marcada (`aria-current`) | O menu com 5 itens quebrava em 3 ou 4 linhas |
| Seletor de foto | Botão próprio "Escolher foto" | O botão nativo mostra o idioma do navegador ("Choose File") |

### Decisões da revisão de segurança da Sprint 02 (2026-12-18, para confirmação do fundador)
A revisão em 4 lentes, com verificação adversarial, confirmou 1 achado médio e vários baixos ou informativos (detalhes em `SECURITY.md`). As decisões abaixo foram tomadas com o fundador ausente, pelo caminho mais seguro.

| Tema | Decisão |
|---|---|
| Open redirect no login (`?next=/%09/evil`) | Corrigido em `safeNextPath`: caractere de controle ou barra invertida invalida o destino, e o parser de URL confirma a mesma origem |
| Motivo da mudança de status | Visível só para dono, admin e professor (privilégio por coluna + RPC `student_status_reasons`). A dica avisa para não registrar dados de saúde no motivo |
| Foto de menor sem responsável legal | Não pode ser guardada (`minor_photo_requires_guardian`). A LGPD (art. 14) pede consentimento de um dos pais ou do responsável para dados de crianças; sem responsável cadastrado, ninguém poderia ter consentido |
| Caminho e objeto da foto | `set_student_photo` exige o padrão exato `academia/aluno/<uuid>.jpg` e o objeto existente no Storage, e devolve o caminho anterior. O Storage não permite sobrescrever (sem policy de UPDATE), só aceita nomes no padrão de aluno existente e não apaga a foto atual por fora da RPC |
| Professor ligado a acesso | Só acessos de dono, admin ou professor |
| E-mail | `CHECK` mais estrito, que fecha injeção de parâmetros em links `mailto:` (`?bcc=`), com até 254 caracteres |
| Versão do texto de ciência | Formato curto e controlado, sem texto livre |
| Grau sem faixa; matrícula antes do nascimento | Recusados pelo banco. A matrícula no futuro é recusada na ação, no fuso da academia; na importação, também no banco (revisão geral, 22/12/2026) |
| "Responsável legal" ao vincular | Começa desmarcado: a pessoa precisa afirmar que quem está vinculando é responsável legal. *(Mudou em 25/12/2026: Y2)* |
| Lista de responsáveis enviada à ficha | Só `id` e um rótulo (nome e telefone), não o diretório com e-mails |
| Página da lista além da última | Redireciona para a última página válida, sem erro |
| Telefones sintéticos | DDD 20 (não atribuído no Brasil) no seed e nos testes |
| Aceitos e documentados, sem mudança | Diferença entre "sem permissão" e "não encontrado" para UUID de outra academia (UUID v4 não é adivinhável); cascata de exclusão do aluno (só operadores; o fluxo de exclusão da LGPD vai tratar); `create_guardian` aberto ao professor, como no plano (decisão do fundador); dados pessoais em `audit_logs` (retenção a definir no fluxo de exclusão); nome do aluno na URL da busca |

### Decisões de implementação da Sprint 03 — banco (2026-12-18, para confirmação do fundador)
Tomadas durante a implementação do plano aprovado "como proposto", com o fundador ausente. Seguem o plano e as regras do `CLAUDE.md` e podem ser revistas.

| Tema | Decisão | Motivo |
|---|---|---|
| Turma ativa ou inativa | Sem coluna `active`: a turma arquivada (`archived_at`) é a turma inativa | Um estado só, sem dois campos que possam discordar |
| Grade semanal | Salva junto com a turma (`save_class`), numa transação só. O horário que sai da grade é desativado, nunca apagado | As aulas guardam de qual horário vieram, e nunca fica uma grade pela metade |
| Faltas | Ao fechar a chamada, o banco grava a falta de quem ficou sem marcação. Aluno trancado não leva falta | A frequência sai de linhas gravadas e auditáveis, não de uma conta sobre quem "deveria" estar |
| Aluno avulso | O banco decide quem é avulso (sem matrícula cobrindo a data da aula). O avulso só pode ficar "presente" | O cliente não escolhe quem é avulso, e falta de quem não é da turma não faz sentido |
| Cancelar aula | Só sem marcações, com motivo de 3 a 300 caracteres | Cancelar não pode apagar presenças já registradas |
| Desmatricular | O último dia matriculado é hoje: o aluno ainda aparece na chamada de hoje | O dia de hoje fica coerente com quem estava na turma |
| Professor da aula | Ao abrir a chamada, entra o professor padrão da turma, se ainda estiver ativo | Professor inativo não responde por aula nova; dá para trocar na própria chamada |
| Arredondamento da frequência | Para o inteiro mais próximo (199 presenças e 1 falta dão 100%), calculado no banco (`private.attendance_rate`) | Regra comum. Se 100% deve significar "nenhuma falta", basta arredondar para baixo |

### Decisões da revisão adversarial do banco da Sprint 03 (2026-12-18, para confirmação do fundador)
A revisão encontrou 1 achado médio e 5 baixos ou informativos. Todos foram corrigidos, e cada correção tem teste pgTAP que falhava antes dela.

| Tema | Decisão |
|---|---|
| Financeiro remontando a chamada pelo resumo (médio) | O financeiro só pede o resumo dos últimos 30 dias até hoje. Com o período livre, janelas de um dia (ou a diferença entre janelas que deslizam) remontavam a chamada dia a dia, o detalhe que a D-S3-10 esconde dele. Dono, admin e professor continuam escolhendo o período. Depois, na revisão do app, a RPC passou a devolver **só o percentual** ao financeiro (ver "Decisões das revisões do app da Sprint 03") |
| Troca do fuso da academia | A aula da grade vale pelo horário e pela data local. Mudar o fuso não cria uma segunda aula para um horário já aberto |
| Hora 24:00 | Recusada na grade e na aula extra. O tipo `time` aceita 24:00, que cairia no dia seguinte |
| Datas fora do razoável | Aula só com data finita, de 2000-01-01 até hoje. O período do resumo também precisa de datas finitas |
| Correção de quem saiu | Corrigir ou apagar uma marcação que já existe vale mesmo se o aluno saiu depois (cancelado, inativo ou arquivado). Marcação nova continua exigindo aluno elegível. Sem isso, uma falta errada ficaria presa na frequência |
| Avulso com falta | Recusado também por um CHECK na tabela, além da função |
| Aceito e documentado | Quem consulta o percentual de 30 dias todo dia ainda percebe as variações ao longo do tempo. É inerente a mostrar um percentual |

### Decisões de implementação da Sprint 03 — app (2026-12-18, para confirmação do fundador)
Tomadas durante a implementação das telas, com o fundador ausente. Seguem o plano aprovado, as regras do `CLAUDE.md` e a marca, e podem ser revistas.

| Tema | Decisão | Motivo |
|---|---|---|
| Envio das marcações | Cada toque aparece na hora e entra numa fila que manda uma requisição por vez. Toques que chegam durante um envio vão juntos no próximo (até 300). "Marcar todos presentes" é uma requisição só | O Next despacha uma Server Action por vez. Assim o último toque sempre vence e a tela não espera o servidor |
| Falha de gravação | A linha volta ao que o banco tem e diz o que não foi salvo ("Não salvo: Falta."), com "Tentar de novo". Com várias falhas, um aviso só, com "Tentar todas". Um aluno que derruba o lote é isolado reenviando em metades | Conexão ruim no tatame é o maior risco do plano: nada pode se perder em silêncio |
| Sair da chamada com marcação a caminho ou com falha | O estado de cada chamada e a fila de envio moram numa memória da aba, por aula, fora da tela (`roll-store.ts`): sair desmonta só a visualização e as gravações continuam. Um link para dentro da academia só pergunta com falha na tela; para fora dela (início geral, conta, plataforma, outra academia), pergunta também com gravação a caminho. Recarregar, fechar a aba e "Sair" pedem confirmação (`beforeunload`), em qualquer página da aba. O voltar do navegador (e o gesto do Android) não pode ser interrompido com segurança, então o que falhar depois aparece num aviso no topo da academia, só para quem vê o detalhe das presenças, com o aluno, a matrícula, a marcação e o link de volta para a chamada, onde a linha volta com "Tentar de novo" | O roteador do Next recarrega a página em entradas de histórico que ele não criou: interceptar o voltar quebraria a navegação |
| Retrato da página × gravação | A ação devolve o instante do servidor depois de gravar, e a página, o instante em que foi montada. Ao juntar os dois, vale o mais novo | Um retrato feito antes de uma gravação, mas que chegava depois, desfazia a marcação salva (o E2E achou a corrida) |
| Voltar e avançar do navegador | Quando a chamada sai de cena, a página de destino é atualizada (`router.refresh()`), depois de a fila esvaziar | Uma Server Action que não revalida mantém o cache de voltar/avançar do Next 16: sem isso, a tela mostrava contagens velhas. Um teste E2E falha sem a correção |
| Professor da aula | "Professor: Nome", com "Trocar" ao lado, que abre a lista de professores ativos | Controle raro no tatame. O topo da chamada fica curto no celular, e o primeiro aluno aparece sem rolar |
| Contagens da chamada | Blocos "Presentes", "Faltas", "Justificadas" e "Sem marcação"; a aula cancelada não mostra contagens | A marca não usa ponto médio como separador. Aula que não aconteceu não tem pendência |
| Espaços da chamada no celular | Um pouco menores só no celular (16 para 12 px e 12 para 8 px), no computador nada muda | Com o aviso de aula que ainda não começou, o primeiro aluno continua visível sem rolar em 390×664 |
| Chamadas em aberto | Só na tela de hoje, para quem faz chamada: as dos 7 dias anteriores, acima da lista do dia. Fora do prazo do professor: "Ver chamada" e "Peça ao dono ou a um administrador para fechar." | Pendência de outro dia não passa despercebida |
| Aula fechada que ainda dá para corrigir | "Ver ou corrigir"; quando é só leitura, "Ver chamada" | "Ver" sugeria que não dava mais para corrigir |
| Horário da grade em dias passados | Um horário só vira "Não aberta" a partir do dia em que entrou na grade, no fuso da academia. A aula que existe na data aparece sempre, e o dia vazio explica a regra | Uma turma criada hoje não pode pendurar "Não aberta" nos 30 dias anteriores |
| Card "Chamadas de hoje" | Até 4 aulas: abertas primeiro, depois as em andamento e por vir, depois as passadas, mostradas na ordem do horário | À tarde, as aulas que importam ficavam escondidas atrás de "Ver todas" |
| "N alunos" | Na Chamada, "16 alunos na chamada" (a lista do dia); em Turmas, as matrículas abertas | Cada tela diz o que o número conta |
| Formulário da turma | React Hook Form, com a grade num field array, validado no navegador com o mesmo Zod do servidor. A grade vai só no envio, sem campo oculto | Um envio antes da hidratação não grava a grade antiga junto com os outros campos |
| Arquivar e desarquivar turma | Só arquivar pede confirmação | Mesmo padrão do aluno (Sprint 02) |
| Ficha do aluno | "Turmas" e "Frequência" logo depois de "Dados do aluno". "Remover" vale também para turma arquivada e para aluno inativo ou cancelado, como o banco permite; aluno arquivado fica sem ações de matrícula | Ordem pensada para o celular; regras do banco |
| Aviso de faixa etária | "Fora da faixa etária da turma (6 a 11 anos)." igual em todas as telas, sem bloquear (D-S3-6) | Uma frase só para a mesma regra |
| Remover da turma | "{Nome} sai da turma depois de hoje e ainda aparece na chamada de hoje." | Texto sem pronome de gênero |
| Frequência | Calculada só no banco, para todos os papéis, com o arredondamento para o inteiro mais próximo | Uma regra só, e a D-S3-10 vale também no banco |

### Decisões das revisões do app da Sprint 03 (2026-12-18, para confirmação do fundador)
As revisões de segurança e de UX (detalhes em `SECURITY.md` e em `docs/sprints/sprint-03/ux-review.md`) pediram estas decisões. Foram tomadas pelo caminho mais seguro e reversível, com o fundador ausente.

| Tema | Decisão |
|---|---|
| "Em licença" ou "Afastado" (UX-11) | **"Afastados"** em toda a chamada, como no resto do app desde a Sprint 02. **Confirmar.** A alternativa é trocar o rótulo do status para "Em licença" no app inteiro |
| Abrir a chamada antes de a aula começar (UX-25) | **Sem bloqueio:** a chamada avisa "Esta aula começa às 19:00." e, ao fechar antes do fim, "Esta aula ainda não terminou: vai até 20:30.". **Confirmar.** As alternativas são bloquear a abertura até alguns minutos antes, o que muda a função do banco, ou pedir confirmação ao abrir antes da hora |
| Contagens do financeiro | A RPC do resumo devolve **só o percentual** ao financeiro (as contagens vêm nulas), como diz a D-S3-10 aprovada. Antes, a tela mostrava só o percentual, mas a RPC entregava as contagens a quem a chamasse direto |
| Página bloqueada com HTTP 200 (F6) | Aceito. Com o `loading.tsx`, o Next começa a resposta antes do `notFound()`; nenhum dado vai junto, e a página leva `noindex`. A página de não encontrado agora fica dentro da academia, com o menu |
| Ação da chamada que lança exceção (F8) | A linha mostra a mensagem de conexão (sessão expirada ou acesso removido). Não vaza nada; fica como está |
| Títulos das abas (UX-26) | Continuam genéricos ("Chamada da aula", "Turma") nesta sprint |
| Configurações da academia (código da Sprint 02) | Se a leitura falha, `getAcademySettings` lança erro, em vez de usar São Paulo em silêncio; sem a linha de configurações, continua o padrão |

### Decisões da revisão final do app da Sprint 03 (2026-12-18, para confirmação do fundador)
A revisão final, em 4 lentes (chamada, segurança, páginas e testes), achou 23 problemas, todos confirmados por verificadores independentes e corrigidos com teste (detalhes em `docs/sprints/SPRINT_03.md`). Estas são as decisões que vieram com as correções.

| Tema | Decisão |
|---|---|
| Falha sem resposta × recusa do banco | Só a recusa do banco (com a chave do erro) diz que nada foi gravado. Sem resposta (conexão caída, tempo esgotado), a linha fica **em dúvida**: a marcação pode estar no banco. A falha continua com "Tentar de novo", mesmo que a tela mostre a marcação pedida; tocar na marcação mostrada reenvia; "Remover avulso" de uma inclusão sem resposta vai ao banco. A dúvida acaba com uma gravação confirmada ou com um retrato da página feito depois da requisição sem resposta |
| Tempo-limite da chamada | 20 s por requisição; depois disso, a linha mostra a falha em dúvida. A fila **espera** a requisição presa antes de mandar a próxima (revisto na segunda revisão; antes, a fila andava e uma marcação antiga podia chegar ao banco depois de uma nova) |
| "Sair" | POST nativo para `/auth/sign-out` (Route Handler que confere a origem do pedido), e não Server Action: a página recarrega, a memória da chamada na aba é descartada e o logout não espera uma gravação travada. A memória da chamada também é por usuário: quem entra depois na mesma aba nunca vê as marcações de outro |
| "Cancelar aula" com marcação não salva na tela | Continua oferecido. A falha some quando a aula aparece cancelada; se a marcação sem resposta chegou ao banco, o banco recusa o cancelamento com mensagem na tela. **Confirmar.** A alternativa é esconder "Cancelar aula" com falha na tela e criar "Descartar" na linha sem marcação |
| "Marcar todos presentes" com falha na tela | Não passa por cima de marcação que não foi salva: o botão vira "Marcar restantes como presentes" e, no fim, "Falta só a marcação que não foi salva." |
| Chamada vazia | "Matricular alunos na turma" só na aula de hoje, não cancelada, de turma não arquivada, para quem matricula. Lista vazia: "Nenhum aluno na lista: ninguém leva falta." |
| Erro inesperado numa página da academia | A página de erro da academia troca só o conteúdo: cabeçalho, menu e o aviso de marcação não salva ficam, com "Tentar de novo". Nunca mostra detalhes técnicos |
| Erros do banco no navegador | Só as chaves conhecidas (`RAISE EXCEPTION '<chave>'`) chegam ao navegador; a mensagem bruta de um erro do sistema fica no servidor |
| Id da matrícula | Não vai mais à ficha do aluno: a turma identifica a matrícula aberta |
| Botão de envio (`SubmitButton`) | As props de quem chama vêm antes das calculadas: um `disabled={false}` explícito não destrava o botão durante o envio |
| Botões de 40 px da Sprint 02 | Ficam como estão nesta sprint ("Ver alunos", "Cadastrar aluno", "Ver equipe" e "Convidar" no início; o telefone e o voltar da ficha). O design system aceita 40 a 44 px; **sugestão:** padronizar tudo em 44 px numa próxima sprint |
| Matrícula com data retroativa | Pergunta ao fundador, sem mudança nesta sprint: a matrícula sempre começa hoje, então a chamada de um dia anterior de uma turma recém-cadastrada fica vazia (só entra avulso, como "Presente"). Permitir data retroativa muda o banco e a tela de matrícula |

### Decisões da segunda revisão do app da Sprint 03 (2026-12-18, para confirmação do fundador)
Uma revisão independente das correções acima, em 3 lentes (chamada, segurança, UX e testes), achou 24 problemas, todos confirmados por verificadores independentes. 22 foram corrigidos com teste e prova por mutação; 2 pedem decisão do fundador.

| Tema | Decisão |
|---|---|
| Gravação presa depois do tempo-limite | A fila espera a requisição presa antes de mandar a próxima: o navegador não tem como cancelar uma Server Action, e ela ainda pode gravar. Assim, uma marcação antiga da aba nunca chega ao banco depois de uma nova. Enquanto ela está viva, nada encerra a dúvida da linha. **Consequência:** se a conexão ficar presa por minutos, as marcações seguintes daquela chamada ficam "Salvando…" e "Fechar chamada" espera, até a requisição terminar ou a página ser recarregada (o navegador pergunta antes) |
| Resultado tardio | Vale: sucesso vira "Salvo"; se a tela já tinha outra escolha confirmada, a linha avisa "Uma marcação antiga chegou ao banco depois desta." e oferece "Tentar de novo" com a escolha da tela |
| Defesa no banco contra a inversão | **Fica para depois** (pede migration): um número de sequência da aba por aula e aluno, e o `record_attendance` ignora uma marcação mais velha que a última aplicada. Hoje a ordem é garantida pela fila da aba; a defesa no banco cobriria também uma requisição que o navegador abandonou ao recarregar |
| Avulso removido | A remoção confirmada deixa uma "lápide": um retrato mais velho da página não traz o avulso de volta |
| Sem resposta × recusa | "Sem confirmação: Falta." quando não houve resposta (pode ter sido gravada) e "Não salvo: Falta." quando o banco recusou. O botão marcado ganha borda tracejada enquanto não está confirmado, e a falha entra na descrição dos botões para leitor de tela |
| Perguntas antes de sair | O `beforeunload` vale em qualquer página da aba (layout raiz). A pergunta antes de um link fica no aviso do topo da academia, com uma regra só: dentro da academia, só a falha da chamada na tela; para fora, também o que está a caminho; ir para a própria chamada nunca pergunta. Dois textos: dentro da academia, a falha fica no aviso; para fora, o aviso só aparece nas páginas da academia |
| Aviso de marcação não salva | Compacto: até 3 marcações por chamada; com mais, as 2 primeiras e "E mais N marcações.", com "Voltar para a chamada" logo abaixo |
| Grupo "Afastados" | Abre sozinho quando tem falha e mostra quantas marcações não foram salvas |
| Erros dos formulários da chamada | Aparecem dentro do próprio formulário (fechar, cancelar, trocar professor); "Voltar" dispensa o erro; o foco vai para o campo ou para a mensagem. "Abrir chamada" e "Aula extra" sem conexão mostram o erro no formulário, sem derrubar a página |
| "Tentar de novo" | O mesmo texto e o mesmo ícone (RotateCcw) no app inteiro, inclusive nas mensagens genéricas e de autenticação ("Tente de novo") |
| Botão destrutivo | Fundo de 10% parado e 15% no hover, nos dois temas: o contraste do texto fica em pelo menos 4,5:1 |
| Sessão que acaba no meio da chamada | O proxy não redireciona mais as Server Actions (o redirecionamento virava "sem conexão"); cada ação exige a própria sessão. A marcação sem sessão mostra "Sua sessão expirou. Entre novamente." na linha; fechar, cancelar e trocar o professor levam ao login. Desde a Sprint 16, com marcação parada, fechar mostra o motivo e **Entrar de novo** (G14) |
| Outra conta na mesma aba | A gravação leva o usuário que fez a chamada; com outra conta conectada, o servidor recusa e nada é gravado. Desde a Sprint 16, também ao fechar, cancelar, reabrir e trocar o professor (G14) |
| Cookies de sessão | HttpOnly: o app não tem cliente Supabase no navegador, e um script na página não consegue copiar o token |
| "Sair" com o servidor de autenticação fora | Encerra a sessão deste aparelho mesmo assim (escopo local de reserva) e apaga os cookies de sessão na resposta |
| **Escopo do "Sair" (SEC2-05)** | **Decidido pelo fundador em 18/12/2026: só neste aparelho** (escopo local). Aplicado no código na terceira revisão (`dd9cd17`). O Supabase apaga a sessão local antes de chamar o servidor; a rota espera no máximo 3 s pelo servidor, que só revoga o token de renovação desta sessão, e a resposta apaga os cookies de qualquer jeito. "Sair" no tablet da academia não derruba mais o celular do professor. Um "Sair de todos os aparelhos" na página da conta fica como ideia para depois |
| **Token depois do "Sair" (SEC2-04)** | **Confirmar.** O Supabase não revoga um token de acesso já emitido: uma cópia do cookie vale até 1 h depois do "Sair". Por ora: aceito e documentado, com os cookies HttpOnly. Ao criar o Supabase de produção, avaliar um prazo menor para o token (o custo é renovar com mais frequência) |

### Decisões da terceira revisão do app da Sprint 03 (2026-12-18, para confirmação do fundador)
A terceira revisão (3 lentes, com um teste de modelo de milhões de passos sobre a chamada) achou 30 problemas confirmados. 20 foram corrigidos com prova por mutação; o resto pede decisão ou ficou registrado.

| Tema | Decisão |
|---|---|
| Gravação presa (UX3-01, ROLL3-06) | A fila continua esperando a requisição presa (decisão da segunda revisão), mas agora a tela explica: a linha presa diz que as próximas marcações esperam por ela, saem sozinhas quando a resposta chegar (pode levar minutos) e que recarregar perde as marcações na fila; as de trás mostram "Na fila"; "Tentar de novo" some enquanto ela está no ar; fechar, trocar o professor e incluir avulso esperam, com o motivo na tela |
| Falha sem resposta | Nunca some só na tela: tocar na marcação mostrada reenvia, e um retrato da página não tira a falha de uma requisição ainda no ar |
| Textos | "não foi salva" quando o banco recusou; "está sem confirmação" quando não houve resposta; "Entrar de novo" quando a sessão venceu ou outra conta entrou na aba |
| Formulários sem conexão (todo o app) | Todo formulário guarda o que foi digitado (nunca a senha) e mostra o erro nele mesmo; as páginas de erro da raiz e da academia dizem o mesmo, com "Tentar de novo" e "Voltar ao início" |
| Cookies de sessão | Secure quando o site está em HTTPS (produção); no local, como antes |
| "Sair" sem rede | O app avisa que não conseguiu sair, em vez da página de erro do navegador |
| **Defesa no banco contra a inversão de marcações (ROLL3-02, ROLL3-03, ROLL3-06, UX3-01)** | **Decidido pelo fundador em 18/12/2026: opção A, antes do piloto, numa etapa própria** (depois da Sprint 04). Contexto da recomendação: Os casos que sobraram são raros (resposta perdida com o servidor processando fora de ordem, ou outra conta na mesma aba), mas o resultado é uma marcação errada sem aviso. **Recomendação: opção A antes do piloto**, numa etapa própria: o `record_attendance` recebe um número de requisição por aba e aluno, ignora a marcação mais velha que a última aplicada e devolve esse número no retrato da página. Isso fecha os casos restantes, permite que a fila deixe de esperar a requisição presa e combina com guardar a fila no `sessionStorage` (recarregar não perderia nada). Pede migration e outra rodada de revisão. Opções B (regra só no navegador, mais estrita) e C (manter como está) descritas no relatório |
| Prazo do token de acesso (SEC3-AUTH-09 = SEC2-04) | Continua pendente: decidir ao criar o Supabase de produção |
| Fluxos de e-mail com PKCE (SEC3-AUTH-07) | Sem mudança: a correção depende de uma opção experimental do auth-js; reavaliar quando ela for estável |

## Decisões do fundador de 2026-12-18 (retomada depois da pausa)
| Assunto | Decisão |
|---|---|
| Sprint 03 | **Aprovada.** Push da `feature/sprint-03-classes` e PR para `develop` autorizados (merge só com nova autorização) |
| Defesa no banco contra a inversão de marcações | **Opção A, antes do piloto**, numa etapa própria depois da Sprint 04 (ver a terceira revisão da Sprint 03, acima) |
| Plano da Sprint 04 e D-S4-0 | **Plano aprovado; começar com o padrão IBJJF editável.** As regras de graduação do fundador, quando chegarem, prevalecem sobre o padrão |
| Personalização de cada academia | **A BeltFlow faz a personalização, não a academia.** A academia manda o material (logo, fotos e o resto) e a nossa equipe aplica. Consequência a planejar quando a sprint chegar: um lugar no app para guardar e aplicar esse material, só com acesso da equipe BeltFlow (provavelmente no painel da plataforma, do Super Admin), sem tela de personalização para o dono da academia |
| Ficha de professor de quem aprova (revisão de segurança S4-SEC-01, 19/12/2026; **confirmada pelo fundador em 19/12/2026**) | **Só o dono cria ou altera a ficha de quem aprova graduação** (o dono e os professores com a marca): nome, faixa, grau e vínculo. O admin continua cuidando das fichas de quem não aprova. Motivo: o histórico copia nome e faixa dessa ficha, e o admin (que não aprova) podia fazer uma aprovação parecer do dono ou de um faixa-preta. Muda a D6 da Sprint 02 num ponto: o admin não liga mais uma ficha ao acesso do dono. Alternativa descartada: gravar também o nome do login de quem aprovou e mostrar os dois (deixava a faixa falsificável). Migration `20261221000500_approver_profile_owner_only.sql` |
| Defesa contra a inversão de marcações: caminho das marcações (19/12/2026, **para o fundador confirmar**) | As marcações da chamada deixaram de ir por Server Action e vão por uma rota própria (`POST /app/[slug]/attendance/[sessionId]/marks`), com a mesma lógica e as mesmas checagens (academia e aula pela URL, sessão, papel, Zod, conferência de origem, `no-store`). Motivo: o Next 16 processa as Server Actions uma por vez, então uma marcação presa travaria as seguintes no próprio navegador, e a fila não poderia seguir em frente. A Server Action continua existindo como invólucro fino. O relatório da Sprint 03 já listava "um caminho de rede próprio para a chamada" como pendência |
| "Tentar de novo" e reenvio usam o mesmo número de sequência (19/12/2026, **para o fundador confirmar**) | Um reenvio depois de resposta perdida leva o mesmo `seq`: se a gravação original já chegou, o banco ignora o reenvio e a linha fica em dúvida até um retrato novo da página (em vez de afirmar "Salvo"). Alternativa: `seq` novo no reenvio (aí o reenvio sempre grava, inclusive por cima de uma marcação de outro aparelho) |
| Sprint 04 (graduação) | **Aprovada pelo fundador em 19/12/2026**, com push e PR para `develop` autorizados (merge só com nova autorização) |
| Plano da Sprint 05 (mensalidades e painel) | **Aprovado como proposto em 19/12/2026**: D-S5-1 mês cheio para quem entra no meio (com desconto pontual opcional); D-S5-2 aceita pagamento parcial; D-S5-3 sem multa e juros no MVP; D-S5-4 vencimento padrão da academia com troca por aluno; D-S5-5 só dono e financeiro gravam, admin só consulta; D-S5-6 só mensalidade nesta sprint |
| Troca de plano no meio do mês (revisão do banco da Sprint 05, 19/12/2026, **para o fundador confirmar**) | **Uma mensalidade por aluno e mês, com o plano que estava em vigor no começo do mês** (ou a primeira assinatura de quem entrou no meio). O mês seguinte já vem com o plano novo. Não dá para encerrar nem trocar o plano a partir de um mês já cobrado pelo plano antigo (cancele a mensalidade antes). Consequência a saber: se o plano antigo era bolsa, o mês da troca fica sem mensalidade. Alternativa: cobrar o mês com o plano novo (aí a troca depois da geração exigiria cancelar e gerar de novo). Motivo: a versão anterior podia cobrar o mesmo mês duas ou três vezes |
| Painel do início para o financeiro e o card "Alunos" (Sprint 05, 19/12/2026, **para o fundador confirmar**) | O "Painel da academia" aparece para dono, admin e financeiro (Mensalidades, Alunos e Frequência média, cada número com a fonte e o período). **O financeiro vê só o percentual da frequência da academia**, por uma função nova (`academy_attendance_rate`), sem as contagens, na linha da D-S3-10; "prontos para avaliação" continua fora para ele (D-S4-13). Para esses três papéis, o card "Alunos" do painel substitui o antigo "Alunos ativos"; o professor fica com o início de antes |
| Pagamento idempotente (revisão de segurança da Sprint 05, 19/12/2026) | Cada formulário de pagamento manda um id de envio; reenviar o mesmo formulário devolve o pagamento já gravado em vez de gravar outro. Motivo: dois toques ou uma nova tentativa depois de a resposta se perder gravavam o mesmo pagamento parcial duas vezes |
| Termo "A receber" (revisão de UX da Sprint 05, 19/12/2026) | O total de mensalidades em aberto e parciais se chama "A receber" no resumo, no início e na ficha. "Em aberto" fica só para a situação de uma mensalidade sem pagamento |
| Foto de menor sem responsável legal (inventário de dados, 19/12/2026, **para o fundador confirmar**) | A regra "foto de menor exige responsável legal" (LGPD, art. 14) passa a valer também ao desvincular o último responsável legal e ao mudar a data de nascimento para menor: **a operação é recusada** com a mensagem que já existe, e nada é apagado sozinho (tire a foto antes, ou vincule um responsável). Alternativa: apagar a foto automaticamente. Migration `20261223000500`, pgTAP 25, sabotagens S43 e S44 |
| PRs da defesa da chamada e da Sprint 05 | **Merge autorizado pelo fundador em 19/12/2026**: PR #7 (`d036d2e`) e PR #8 (`ead98c6`) mergeados em `develop`, CI verde |
| Plano da Sprint 06 (D-S6-0, D-S6-2, D-S6-4), 19/12/2026 | **Aprovado pelo fundador:** dividir em 06a (certificados) e 06b (histórico de alterações), cada uma com relatório e PR; certificado na troca de faixa (inclusive infantil para adulto) e nos graus só nas academias que pedirem, ligado pela equipe BeltFlow; histórico de alterações só para o dono no MVP. D-S6-1 (biblioteca de PDF) fica com o Claude, pela recomendação (JavaScript puro, sem navegador no servidor), escolhida pela documentação oficial |
| D-S6-3: modelos do certificado (19/12/2026, **decisão do fundador**) | **A BeltFlow monta vários modelos de certificado e o dono edita por dentro da BeltFlow.** Muda a decisão de 18/12 só para o certificado. Interpretação do Claude, **para o fundador confirmar**: a 06a traz 3 modelos (layouts no código); o dono escolhe o modelo e edita título, texto com campos ({nome}, {faixa}, {data}, {cidade}, {academia}), linha de equipe ou linhagem, até 2 assinaturas extras, a cor de destaque e o logo, com prévia em PDF. O admin vê a prévia sem editar. A assinatura principal continua sendo a de quem aprovou a graduação (não editável, S4-SEC-01). Cada gravação cria uma versão nova, e o certificado guarda a versão usada |
| Maquetes dos 3 modelos do certificado (19/12/2026) | **Aprovadas pelo fundador** (`classic`, `modern`, `minimal`, em `docs/design/certificado/`), por enquanto. **Depois virão mais modelos, totalmente personalizáveis** (texto por texto, linha por linha, logo e estrutura), a partir de exemplos que o fundador vai mandar. Fica fora da 06a; o código da 06a deve deixar fácil acrescentar modelos (um arquivo de layout por modelo e a lista de chaves num lugar só) |
| Certificado de grau depois de desligar "Certificado também nos graus" (revisão do banco da 06a, 19/12/2026, **para o fundador confirmar**) | A marca vale **na hora da emissão**. Desligá-la impede novas emissões de grau, mas **um certificado de grau já emitido continua aparecendo**, para baixar e cancelar. Ligar a marca torna certificáveis também os graus antigos (o dono emite se quiser) |
| Professor que também é aluno e o próprio certificado (revisão do banco da 06a, 19/12/2026, **para o fundador confirmar**) | **Não emite nem cancela o próprio certificado** (`cannot_graduate_self`), como já acontece com aprovar e anular a própria graduação. O dono emite |
| Apagar academia (revisão do banco da 06a, 19/12/2026, **para o fundador confirmar**) | Toda academia nasce com a versão 1 do modelo do certificado, que é imutável; com isso **nenhuma academia pode ser apagada**, nem uma criada por engano. Hoje nada no app apaga academia; a desativação (status) cobre o caso. Se um dia precisar, cria-se uma rotina de exclusão auditada |
| Paleta e cor padrão do certificado (revisão de UX da 06a, 19/12/2026) | O editor oferece 6 cores da identidade (Azul tatame #1B3A6B, Tinta #0E1726, Azul da faixa #1F5FC7, Roxo da faixa #6B3FB8, Marrom da faixa #6E4423, Vermelho da tarja #C1121F) e um campo de código. Academias novas nascem com o azul tatame (#1B3A6B); a Academia Demo e as que já existiam guardam a cor delas. Cor com contraste abaixo de 3:1 no branco é recusada (o texto sumiria no papel); abaixo de 4,5:1 o editor avisa |
| Design v2 (19/12/2026, **decisão do fundador**) | As 4 escolhas de `docs/design/DESIGN_V2.md` confirmadas: **barra lateral** no app da academia (pílulas no topo para o portal do aluno); **nomes do menu das referências** ("Visão geral", "Frequência", "Graduações"), seguindo também as regras do plano (nada inerte, números reais); **rótulo pequeno em caixa-alta** no cartão de destaque, com liberdade criativa e uso das skills de design instaladas; **laranja `#E45735`** como cor da ação principal. O Beltinho entra no cartão de destaque de cada tela |
| Sprint 07, primeiras decisões (19/12/2026, **decisão do fundador**) | **D-S7-0:** dividir; **07a portais** (aluno e responsável) primeiro, depois 07b site e CRM. **D-S7-2:** no piloto, nenhuma conta para menores de 18; o responsável legal conferido vê os dados do menor, e esse acesso acaba aos 18. **D-S7-6:** o site é editado pela equipe BeltFlow, e o dono publica e despublica. As outras (D-S7-1, D-S7-3 a D-S7-5 e D-S7-7 a D-S7-17) **foram aceitas como recomendadas** no plano (`docs/sprints/SPRINT_07_PLAN.md`, seção 9), depois de o fundador ler o resumo. **Plano da Sprint 07 aprovado** |

## Fundação do design v2 (19/12/2026, frente DESIGN-FUNDAÇÃO, **para o fundador confirmar**)
| Tema | Decisão |
|---|---|
| Laranja na ação principal | Branco sobre #E45735 dá 3,68:1 (só passa como texto grande). O botão laranja usa texto de 19 px em negrito (texto grande pela WCAG) e escurece para #C94A26 no hover (4,68:1). Texto laranja sobre branco usa #B8401C (5,5:1). Teste: `tests/unit/design-v2-contrast.test.ts` |
| Rótulo em caixa-alta | Segue a escolha do fundador (só no cartão de destaque), apesar de o manual v3 e a skill de design desaconselharem |
| Menu | Grupos Academia (Visão geral, Alunos, Turmas, Frequência, Graduações, Financeiro), Ferramentas (Certificados) e Configurações (Professores, Equipe, Configurações). Permissões iguais às de antes; Certificados para dono, admin e professor (`can.seeCertificates`). Busca Ctrl K, sino, Campeonatos, Relatórios e Ajuda não entram |
| Celular e tablet | Abaixo de 1024 px: cabeçalho compacto (menu, logotipo, avatar da conta) e a barra lateral numa folha (foco preso, Esc fecha). O "Sair" fica no rodapé da folha |
| Saudação | "Oss, mestre <nome>!" para dono e professor; "Oss, <nome>!" para admin e financeiro. Um título no começo do nome ("Mestre", "Professor") é pulado |
| Ação do cartão de destaque | Só com dados reais: chamada aberta (continuar), próxima aula de hoje (abrir chamada), aulas já passadas (ver a frequência), sem aula (turmas ou alunos); o financeiro vai às mensalidades |
| "Ações do dia" | Não criada: o DAL não tem ausentes nem experimentais por confirmar; a graduação já tem card próprio com números reais |
| Tema escuro | Fica para depois; os tokens novos têm só valores mínimos no escuro |

## Sprint 07a — portais (revisões de 19/12/2026, **para o fundador confirmar**)
| Tema | Decisão |
|---|---|
| Ninguém confere o próprio vínculo, nem antes de ligar a conta | A revisão de segurança provou que um admin sozinho cadastrava a si mesmo como responsável de um menor, conferia o vínculo antes de aceitar o convite e continuava vendo o menor depois de sair da equipe. Agora: a conferência é recusada também quando o e-mail do cadastro do responsável é o e-mail de quem confere; o aceite apaga as conferências feitas pela própria conta; e o portal ignora uma conferência feita pela própria conta ligada. Migration `20261226000300` |
| Quem criou o convite não pode aceitá-lo | Fecha o caminho "trocar o e-mail do aluno adulto pelo próprio, convidar e aceitar". Consequência: um dono que é também aluno ou pai precisa que outra pessoa da academia (admin) o convide. Erro `portal_invitation_own` |
| Trocar o e-mail do cadastro desliga a conta | Vale para aluno e responsável: o acesso cai na hora e a pessoa do e-mail novo precisa de um convite novo (antes, a conta antiga voltava a ver o filho quando alguém conferia de novo). Exceção técnica: se o mesmo UPDATE troca e-mail e conta juntos (só o seed e a manutenção fazem isso), a conta nova fica |
| Revogar o acesso do responsável apaga a conferência | Um convite novo para o mesmo cadastro exige conferir o vínculo de novo (aparelho perdido, disputa de guarda) |
| Professor que é pai, sem conta no portal | Também não aprova graduação nem emite certificado do filho: o banco reconhece o responsável e o aluno pelo e-mail confirmado, além da conta ligada |
| Respostas a quem é de outra academia | `verify_guardian_link` e `revoke_portal_invitation` respondem "não encontrado" a quem não é da academia do registro (não revelam se o id existe); quem é da academia sem o papel certo continua vendo "sem permissão" |
| Frequência no portal | Só o período recente (até 91 dias antes do hoje da academia e até o dia seguinte, a folga do fuso), como diz a seção 3.4 do plano |
| Aceite do convite leva sempre a `/portal` | O responsável cujo vínculo ainda não foi conferido via 404 logo depois de aceitar (achado do E2E); agora vê o aviso de espera. A conta sem nenhum acesso (ex.: aluno revogado) vê um aviso neutro, não o texto do responsável |
| Beltinho duas vezes no Início do portal | Mantido como o plano pediu (Faixa e Guarda); o manual da marca pede uma vez por tela. **O fundador decide** |

## Decisões técnicas da Sprint 07b (ADRs, 19/12/2026)
### ADR-0010 — Chave de serviço isolada para o formulário público (D-S7-8)
- **Contexto:** o formulário de aula experimental do site é anônimo. Se o `anon` gravasse direto, o limite por IP dependeria de cabeçalhos que quem chama a API controla.
- **Decisão:** o formulário posta para uma rota do servidor (`/a/<slug>/interesse`), que aplica honeypot, tempo mínimo, origem, tamanho e Zod, calcula o HMAC do IP (`LEAD_IP_HMAC_SECRET`; IPv6 por /64; na Vercel, `x-real-ip`, como a revisão da 07b fixou) e chama `submit_public_lead`. Essa função só pode ser executada pela `service_role`. A chave (`SUPABASE_SECRET_KEY`) aparece num único arquivo `server-only` (`src/lib/public/lead-intake.ts`), com cliente sem sessão, e só chama essa função. Um teste estático falha se outro arquivo citar a chave ou se o arquivo chamar outra coisa.
- **Consequência:** a frase "nenhuma chave secreta usada" do SECURITY deixa de valer; se a chave vazar, ela ignora o RLS em tudo. Alternativa de menor privilégio (um papel do Postgres só com `execute` nessa função, por conexão direta) fica registrada para quando houver infraestrutura para outra conexão.
- **Atualização (22/12/2026, revisão geral antes do piloto):** a migration `20270101000100` tirou da chave todo acesso a tabelas e deixou só quatro funções. Vazada, ela não lê mais cadastro, presença nem mensalidade pela API de dados, mas ainda abre a administração das contas de login e os arquivos do Storage. A alternativa de menor privilégio continua registrada.

### ADR-0011 — Site público sem sessão e sem cache compartilhado (D-S7-7, complemento da ADR-0003)
- **Decisão:** `/a/*` usa um cliente Supabase sem cookies (sempre `anon`, inclusive para quem da equipe esteja logado), fica fora da renovação de sessão no proxy (nenhum `Set-Cookie`), é renderizado a cada pedido (`connection()`) e responde `Cache-Control: no-store` (`next.config.ts`). A leitura passa só por `public_site`, a única função que o `anon` executa.
- **Consequência:** despublicar tira a página do ar na hora. Cada visita consulta o banco; se pesar, a única exceção possível é cache do próprio site, só com `public_site`, revalidado ao publicar.
- **Armadilha:** toda migration nova que repetir `revoke execute on all functions in schema public from public, anon` devolve o `grant execute on function public.public_site(text) to anon`. O pgTAP positivo quebra se o grant sumir.

### ADR-0012 — Porta da equipe BeltFlow no conteúdo do site (D-S7-6)
- **Decisão:** o texto e o logo do site são editados pela equipe BeltFlow (`platform_admins`) por `platform_save_academy_site`, que toca só `academy_sites` e o logo daquela academia, auditada com o ator. O dono publica e despublica; dono e admin escolhem as turmas que aparecem.

## Sprint 07b — site e CRM (revisões de 19/12/2026, **para o fundador confirmar**)
| Tema | Decisão |
|---|---|
| Inundação do formulário | Acima de 200 pedidos em 24 h por academia, tudo vai para a quarentena, que guarda os **500 mais recentes** (o mais antigo sai; antes, o pedido novo era descartado em silêncio). Pedidos em quarentena não entram no histórico de alterações. **Risco real, corrigido no plano:** um atacante com muitos IPs ainda põe até ~200 pedidos falsos por dia na lista principal; os limites por IP (5 em 10 min, 20 por dia) e por bloco IPv6 /48 (60 por dia) seguram isso. Se acontecer no piloto, o próximo passo é o Turnstile (D-S7-9), com a sua decisão |
| IP do visitante | Na Vercel, `x-real-ip` e depois o primeiro valor de `x-forwarded-for` (a Vercel sobrescreve); o `x-vercel-forwarded-for` não é lido. Fora da Vercel, em produção, o formulário **não grava** sem IP confiável (o IP fixo só vale em desenvolvimento ou com `LEAD_ALLOW_FIXED_IP=1`) |
| Tempo mínimo assinado | O instante em que a página foi montada vem assinado pelo servidor (HMAC); envio sem assinatura válida, com menos de 3 s ou mais de 24 h é tratado como robô (resposta de sucesso, nada gravado) |
| Pedido repetido em 24 h | Só junta ao lead existente quando o contato, "para quem" e o primeiro nome da criança batem; senão cria um lead novo (o pai que pede para si e depois para o filho). O evento guarda os campos não pessoais do pedido novo; no máximo 3 por lead em 24 h; lead em quarentena não junta |
| Versão do aceite | O banco só aceita versões conhecidas do texto de consentimento (`private.site_consent_versions()`); um teste confere que a do app está na lista |
| Caracteres invisíveis | Textos do lead e do site recusam caracteres de controle e de inversão de direção (mensagem, nota e "sobre" aceitam quebra de linha) |
| Perdido reaberto | Volta para "Contatado" sem a aula antiga (data e turma limpas) |
| O usuário logado não executa `public_site` | Só o anônimo; o site usa um cliente sem cookies, e a prévia da equipe lê pelas tabelas da academia |
| Resultado do contato | Lista fechada: "Conversamos", "Não atendeu", "Deixei recado" |
| Conteúdo extra no site | A revisão de UX sugeriu "aula experimental gratuita?", "o que levar", foto do tatame e filiação para dar credibilidade. **Não feito**: D-S7-14 deixou fotos e conteúdo extra para depois do piloto. **O fundador decide** se entra antes |

### Sprint 07b — correções de UX (19/12/2026, **para o fundador confirmar**)
| Tema | Decisão |
|---|---|
| Responsável na conversão de criança | Obrigatório. Aluno, responsável e vínculo legal nascem na mesma transação (`convert_lead_to_student`, migration `20261227000500`), com o contato do lead preenchido e editável; só depois o contato do lead é apagado. Criança "Ativa" exige responsável legal (senão nada é gravado). Em lead de adulto, os campos do responsável são ignorados |
| Lead anonimizado pelo prazo de guarda | Sai das etapas em andamento (lista, contadores, aulas de hoje, Visão geral); continua contando em "Perdidos" e "Viraram alunos" |
| Horários no site | Cada horário uma vez ("07:00 às 08:00") com o nome da turma; público e faixa etária numa linha discreta abaixo |
| Contatos no topo do site | No celular, o cartão de contatos vem logo abaixo dos botões; a seção de contatos separada mais abaixo saiu |
| "Registrar contato" no celular | O botão do cartão mostra "Registrar" para caber na linha em 375 px; o leitor de tela lê o nome completo |
| Ação laranja da ficha | Segue a etapa: novo → "Abrir WhatsApp" (sem telefone, "Registrar contato"); contatado → "Agendar aula"; aula agendada → "Virou aluno"; perdido → nenhuma |

## Sprint 08 — plano aprovado (20/12/2026)
| Tema | Decisão do fundador |
|---|---|
| Plano da Sprint 08 | **Aprovado como está** (`docs/sprints/SPRINT_08_PLAN.md`): dividir em 08a (ações e resultados) e 08b (campeonatos), 08a primeiro |
| D-S8-1 a D-S8-14 | Todas com a recomendação do plano: avisos ao abrir a página (no máximo a cada 10 min) e também de madrugada em produção; prazos 7 e 15 dias sem treino, vencida há 3 dias, interessado novo há 24 h, certificado pendente há 7 dias, turma abaixo de 50% em 4 semanas; quem vê qual aviso pela tabela 6; mensagem só abrindo o app do aparelho, com "Mandou?"; fechamento automático com evidência; indicadores da tabela 3.7; mural no portal e indicação pelo professor depois; catálogo de campeonatos da BeltFlow e eventos locais da academia; resultados no portal sem peso medido; inscrição e pagamento nunca no MVP; contador no menu; avisos fechados guardados 13 meses; textos provisórios editáveis pelo dono |

## Sprint 08a — ações e resultados (decisões tomadas sem o fundador, 20/12/2026, **para o fundador confirmar**)
O fundador autorizou seguir o plano durante a noite sem consulta. Detalhes em `docs/sprints/sprint-08/REVIEWS_08A.md`.
| Tema | Decisão |
|---|---|
| "Não quer mensagens" | Esconde o WhatsApp **e** o "Ligar"; o aviso sugere falar pessoalmente. Na tela vira "Não contatar pelo app (mensagem ou ligação)". Só a equipe (dono e admin) marca |
| "Sim, mandei" | Depois de abrir o WhatsApp, só o "Sim" registra a ação, como "Mensagem enviada pelo WhatsApp" (resultado novo `message_sent`) |
| Textos padrão das mensagens | Provisórios, só o primeiro nome, sem Pix, CPF, faixa ou dado de saúde; um texto para o aluno e outro para o responsável do menor |
| Botão principal dos cartões de aviso | Azul-marinho, não laranja, para manter no máximo uma ação laranja por tela (o plano dizia laranja no cartão) |
| Linha de base dos Resultados | O mês anterior ao início marcado pelo dono ("Desde quando a academia usa o BeltFlow"); a palavra "piloto" saiu da tela |
| Elegibilidade nos avisos | A parte cara (o cálculo da Sprint 04) não roda na abertura de qualquer página: em produção, na rodada da madrugada; no local, uma vez por dia quando o dono ou um aprovador abre as Ações. Um aluno que fica pronto no meio do dia aparece no dia seguinte |
| Certificado pendente | Só para graduações dos últimos 90 dias |
| Um aviso por episódio de ausência | O leve vira "possível abandono" no mesmo aviso; dispensado ou silenciado também sobe e volta a aparecer |
| Dias sem treino | Contam da última presença **ou** da última volta a ativo ou do arquivo, o que for mais recente (a volta de afastamento não abre "possível abandono" na hora) |
| Fechamentos | "Feito" quando houve ação e a condição acabou; "resolvido" sem ação; "expirado" quando o assunto deixou de existir (fatura cancelada, graduação anulada, interessado apagado, turma arquivada); o dispensado não reabre no mesmo fato (mensalidade, interessado) |
| Novas matrículas | A volta de afastamento **não** conta; a volta de inativo ou cancelado conta (rematrícula). A data de quem já entrou ativo passou a ser a da matrícula (R8, revisão geral) |
| Retenção | Aluno arquivado sai na data do arquivamento |
| Reengajamento e recebido após lembrete | Ações com menos de 14 dias ficam "em observação", fora do denominador |
| Ação num aviso de interessado | Não move o interessado no CRM; a etapa continua sendo do CRM |
| Notas dos avisos de interessado | Apagadas junto com "Excluir dados" e com a anonimização de 180 dias; o campo avisa para não escrever dados de saúde |
| Pagamento no celular (F7 da Sprint 05) | Com a 08a, o destaque da Visão geral do financeiro mostra o aviso mais urgente; registrar um pagamento a partir da Visão geral passou de 4 para 5 toques (3 a partir do Financeiro). **O fundador decide** se aceita ou se o destaque mantém um atalho para as mensalidades |
| Reabertura de fechamento desfeito | Pagamento estornado, certificado cancelado ou graduação anulada reabrem **o mesmo** aviso (é o mesmo fato); ausência e turma ganham episódio novo pela data na chave |
| Dispensar com "outro" | Exige nota; quando o interessado é apagado ou anonimizado, a nota vira "Nota apagada com os dados do interessado." |
| Ordem da lista | Por urgência, a mesma nas telas e no banco; para "pronto para avaliação" e turma, a data do fato é o dia em que o aviso abriu |
| Funções de um aviso | Recebem a academia da URL (`get_alert`, `alert_history`, `act_on_alert`, `snooze_alert`, `dismiss_alert`); as versões antigas foram removidas |
| Rodada forçada | No máximo uma por minuto; não calcula a elegibilidade (essa fica na rodada própria) |
| Turma recuperada | Só fecha como recuperada com pelo menos 4 aulas no período e frequência no limite |
| `{nome}` nos textos | Passa a ser quem recebe a mensagem (o responsável, quando o aluno é menor); `{aluno}` é sempre o aluno. Um modelo salvo antes com "falta de {nome}" passa a usar o nome do responsável |
| Títulos sem gênero | "Mensalidade vencida de Isabela" e "cumpre os critérios para avaliação", porque o app não sabe o gênero |
| 404 de verdade em Resultados | O `proxy.ts` grava o caminho pedido em `x-beltflow-pathname` (sempre sobrescrito, nunca vem do cliente) e o layout da academia responde 404 antes do streaming; a página continua conferindo o papel. Na navegação dentro do app, a tela de "não encontrado" ainda sai com 200 |
| Alcance por papel | Sob o título das Ações, uma linha diz o que cada papel vê; a pílula "Meus avisos" virou "Todos" |
| Ações do cartão | À mostra só o botão principal e "Registrar contato"; o resto (Ligar, Ver a ficha, Lembrar depois, Dispensar, Histórico) fica no menu "Mais" |

## Sprint 08b — campeonatos (decisões tomadas sem o fundador, 20/12/2026, **para o fundador confirmar**)
O fundador autorizou seguir o plano durante a noite sem consulta. Contrato `docs/sprints/sprint-08/CONTRACT_08B.md`.
| Tema | Decisão |
|---|---|
| Quem lê o catálogo direto | Só a equipe de alguma academia e a plataforma (o contrato dizia "authenticated"); aluno e responsável veem só pelo portal, para manter a regra da 07a de que a conta do portal não lê tabela nenhuma direto |
| Professor e inscrições | Vê todas as inscrições e resultados da academia (tabela 6: "ver campeonatos e resultados"), mas só inscreve e registra resultado de alunos das turmas dele (`can_manage`) |
| Evento arquivado | Nunca é apagado; sai da lista, mas continua na ficha, nas inscrições, no quadro de medalhas e no portal (quando tem resultado); não recebe inscrição nem resultado novo |
| Categoria de peso | Obrigatória, só o nome ("Leve", "Absoluto"); números com kg, quilo ou lb são recusados |
| Quadro de medalhas | Por ano de início do evento, só eventos com resultado; "Participou" conta só esse resultado |
| Divisões de idade | Rótulos sem idade no nome ("Kids", "Infantil", "Juvenil", "Adulto", "Master 1" a "Master 7"), com a nota de que o regulamento de cada evento manda |
| Link oficial | Só `https://` com domínio de verdade (sem IP nem localhost), até 300 caracteres; o app nunca busca o link, só o abre em aba nova |
| Cancelar ou adiar evento com resultado | Recusado com a mensagem "apague os resultados antes" (chave `championship_has_results`); vale para a academia e para a plataforma |
| Inscrição duplicada | A categoria compara sem maiúsculas e espaços repetidos; no absoluto, uma inscrição por evento, aluno e divisão de idade |
| Quem pode ser inscrito | Aluno experimental, ativo ou afastado; "Desistiu" e excluir sempre aceitos (inclusive aluno arquivado e evento cancelado) |
| Resultado | Só para inscrição "Inscrito" ou "Confirmado" |
| Peso sem unidade ("-76", "76,5") | **Aceito** como nome oficial da categoria; só o peso com unidade (kg, quilo, lb, libra) é recusado. **O fundador confirma** |
| Prazo de inscrição | Informativo, não bloqueia (o site oficial manda) |
| Faixa e divisão de idade da inscrição | Declaradas, não conferidas com o cadastro do aluno |
| Evento arquivado | Continua no histórico, mas sem o link oficial (o domínio pode ter mudado de dono) |
| Formulários da 07b | "Novo interessado" e "Agendar aula" passam a manter as escolhas depois de um erro |
| Evento em andamento ou passado | Atletas e resultados primeiro; a inscrição fica recolhida |

## Sprint 09 — plano aprovado (20/12/2026)
| Tema | Decisão do fundador |
|---|---|
| Plano da Sprint 09 | **Aprovado** (`docs/sprints/SPRINT_09_PLAN.md`) |
| D-S9-0 a D-S9-16 | Todas com a recomendação do plano: dividir em 09a (assinaturas com cobrança manual, agora) e 09b (gateway, depois do piloto); planos Belt Start, Pro e Elite a R$ 79,90 / 149,90 / 299,90 com 50 / 200 / 500 alunos ativos, listando só recursos que existem; teste de 14 dias, extensível pela plataforma até 30 dias por vez; sem multa e juros; carência de 5 dias até "Atrasada", ajustável por academia; academia suspensa fica somente leitura, nada apagado; suspensão sempre manual com motivo; passar do limite de alunos só gera aviso; nenhum recurso bloqueado por plano na 09a; condição de cliente fundador como desconto com data de fim; nenhum gateway por ora; só o dono vê a assinatura; faturas no fuso de São Paulo com vencimento no dia do início, limitado a 28; preço por resultado só como hipótese; editor avançado e avaliação técnica em sprints próprias; instruções de pagamento escritas pelo fundador na plataforma; seed com uma academia em cada situação e a Demo em "piloto" |

## Sprint 09a — assinaturas (decisões tomadas sem o fundador, 20/12/2026, **para o fundador confirmar**)
Contrato `docs/sprints/sprint-09/CONTRACT_09A.md`; revisões e as decisões da rodada de correção em `docs/sprints/sprint-09/REVIEWS_09A.md` (última seção).
| Tema | Decisão |
|---|---|
| Leitura na academia suspensa | Nova porta `private.require_read_role`, sem o guarda; 22 funções de leitura passaram para ela |
| Aceitar convite da equipe | Recusado na academia suspensa (ela não ganha gente nova); o guarda só é checado depois de conferir o convite |
| Foto e logo | O guarda vale também no Storage (enviar e apagar) |
| Teste pago | Teste cujo prazo acabou conta como "Em dia" (entra na receita contratada); estender o teste só enquanto ele está no prazo, e as faturas que venciam no dia seguinte ao fim antigo acompanham |
| Reativar | Volta para piloto, teste (se ainda no prazo) ou em dia, conforme estava antes da suspensão; academia suspensa antes da 09a volta para piloto |
| Fatura zerada | Desconto de 100% gera fatura já paga |
| Início da cobrança | `billing_starts_on`: só gera faturas a partir dele; o mês aceito vai do anterior ao atual até o seguinte |
| Vencimento | Padrão no dia seguinte ao fim do teste (até 28); fatura gerada depois do dia de vencimento vence em hoje + 7 dias |
| Fatura cancelada | Não trava o mês: dá para emitir de novo |
| Plano | Só a versão atual pode ser escolhida; na 09a todos os planos incluem todos os recursos (a tela diz isso) e o Elite soma o suporte prioritário |
| LGPD na suspensa | Os seis pedidos de titular continuam funcionando; descartar spam não |
| Autor apagado | Os registros imutáveis aceitam só o autor indo para nulo quando a conta é apagada (vale também para `lead_events` e `student_status_events`) |
| Histórico do dono | Sem linha vazia nem linha dupla da suspensão; motivo da suspensão com o rótulo |
| Relógio de teste | `private.platform_today()` aceita `beltflow.test_today` só em sessões `postgres`/`supabase_admin` (pgTAP e scripts); a API nunca usa |
| Somente leitura no app | As ações de criar somem e os botões que gravam viram o aviso "Academia suspensa: nada pode ser salvo" (nada de botão desabilitado sem explicação) |
| Gerar faturas | Prévia antes de gravar; "Gerar fatura" por academia só fora do piloto, da suspensa e da encerrada |
| Permissão nova | `can.seeBillingBanner` (todos os papéis), espelho de `academy_billing_banner` |
| Formulários | O app exige motivo de 3 a 300 caracteres, pagamento até hoje e desconto com fim no futuro |

## Sprint 10 — plano aprovado (20/12/2026)
Plano em `docs/sprints/SPRINT_10_PLAN.md`, **aprovado pelo fundador em 20/12/2026 com todas as recomendações** ("Aprovo com todas").
| # | Decisão |
|---|---|
| D-S10-0 a D-S10-8 | Todas com a recomendação do plano: 10a agora no local e 10b (nuvem e `main`) com a data do piloto marcada; importação por CSV com modelo e ligação de colunas, sem `.xlsx`; menor sem responsável na planilha entra como inativo, com aviso na prévia; importar: dono e administrador; exportar: só o dono; a importação traz só cadastro e faixa atual; duplicado (mesmo nome e mesma data de nascimento) é pulado, nunca sobrescrito; fotos e PDFs fora da exportação; monitoramento só pelo log do servidor por ora; mensagens do "Fale com a BeltFlow" lidas só pela plataforma, sem e-mail |

## Sprint 10a — pronto para o piloto (decisões tomadas sem o fundador, 21/12/2026, **para o fundador confirmar**)
| Tema | Decisão |
|---|---|
| Responder o "Fale com a BeltFlow" | A equipe BeltFlow vê o **e-mail de acesso** de quem mandou e responde por e-mail, fora do app; a folha avisa isso. Não há resposta dentro do app na 10a (UX-M7) |
| Responsável legal na planilha | Só "mãe", "pai" e "responsável legal" contam como responsável legal (parentesco vazio também, como diz o modelo). "Avô/avó" e "Outro" são vinculados sem a marca de legal e o menor entra **inativo** (D-S2-4); a prévia explica o motivo |
| Responsável que já existe | Mesmo e-mail (sem maiúsculas) na academia: o responsável é reaproveitado, sem mudar a ficha dele; sem e-mail, a importação cria um novo |
| Linha de exemplo do modelo | Reconhecida (todos os campos iguais aos do modelo) e ignorada, com aviso na prévia |
| "Dados da academia preenchidos" (primeiros passos) | Telefone, cidade e UF nas configurações |
| "Regra de graduação revisada" (primeiros passos) | Quando a regra de faixas foi salva pelo menos uma vez (`belt_systems.reviewed_at`) |
| Valores e datas na exportação | Valores em reais (`150,00`, "Valor (R$)"), datas `dd/mm/aaaa`, data e hora no horário de Brasília; situação, faixa e parentesco saem com o código do sistema (o `LEIAME.txt` explica). Entram também os textos livres que são da própria academia (observação da graduação, referência do pagamento, mensagem do interessado) |
| Tamanho da exportação | Aceito para o piloto: até cerca de 300 mil presenças a exportação sai em menos de 6 s; perto de 400 mil o banco corta pelo tempo (8 s) e a tela pede para falar com a BeltFlow. Exportar por partes fica para depois do piloto |
| Limite de corpo das Server Actions | 3 MB para todas (o Next só tem o limite global), por causa da planilha de 1 MB mais a confirmação; cada ação continua com o próprio teto no esquema (SEG-B3) |
| Limite de tentativas | Janela fixa por hora (SEG-B4): na virada da hora passam até o dobro; tentativa que falha no fim não conta |
| Estilos na CSP | `style-src 'unsafe-inline'` (o React põe `style="…"` e o Radix insere `<style>` sem nonce); a proteção contra XSS fica no `script-src` com nonce e `strict-dynamic` |
| Páginas dinâmicas | Todo o app passa a ser dinâmico (`force-dynamic` no layout raiz), porque a página pré-gerada no build sairia sem o nonce da CSP |
| Zod no navegador | Modo `jitless` (sem eval), para a CSP não registrar violação |
| Página "não encontrada" com HTTP 200 | Aceito: é o comportamento do Next com `loading.tsx` (a resposta começa antes do `notFound()`); a página leva `noindex`, e as travas por papel no layout dão 404 de verdade |

## Confirmação geral do fundador (21/12/2026)
O fundador leu a lista única `docs/PENDING_DECISIONS.md` e respondeu **"Confirmo todas"**, sem pedir mudança em nenhum número.
| Bloco | Resultado |
|---|---|
| B, itens 1 a 32 | **Confirmados como estão.** Isso cobre as decisões das Sprints 02 a 10a, a defesa da chamada, o inventário de dados e o design v2 marcadas acima como "para o fundador confirmar", inclusive a interpretação da D-S6-3 |
| C, confirmar em bloco | **Confirmadas** todas as decisões técnicas e de segurança das Sprints 02, 03, 07a, 07b, 08a, 08b, 09a e 10a e do design v2 |
| A2, A3, A4 | **Confirmadas as recomendações:** o prazo do token fica para a 10b (15 a 30 minutos no Supabase de produção); conteúdo extra do site depois do piloto; Turnstile só se aparecer spam no piloto |
| A1, A5, A6, A7 | **Recomendações aceitas**, e cada uma muda o app: matrícula retroativa até 30 dias (dono e admin), um Beltinho só no Início do portal, atalho "Mensalidades" no destaque do financeiro e botões de 44 px. Entram numa rodada pequena antes do piloto, com plano próprio para aprovar |
| D, fora do código | Continuam com o fundador |

## Sprint 10c — plano aprovado (21/12/2026)
Plano em `docs/sprints/SPRINT_10C_PLAN.md`, **aprovado pelo fundador com todas as recomendações** ("Aprovo com todas").
| # | Decisão |
|---|---|
| D-10c-1 | Matrícula retroativa até 30 dias, só dono e admin, nunca antes da matrícula do aluno na academia nem sobrepondo a matrícula anterior na mesma turma |
| D-10c-2 | Nas aulas já fechadas dentro do período, o aluno aparece "Sem marcação", sem falta automática |
| D-10c-3 | 44 px em todo controle tocável do app, do portal, da plataforma e do site, no celular e no computador (exceção: link dentro de parágrafo, WCAG 2.5.8) |
| D-10c-4 | Uma branch `feature/sprint-10c-pre-pilot`; a A7 numa frente de agente em paralelo; revisão de segurança na A1 e de UX na A6 e na A7 |

## Sprint 10c — ajustes antes do piloto (decisões tomadas sem o fundador, 21/12/2026, **para o fundador confirmar**)
Detalhes em `docs/sprints/SPRINT_10C.md`, seção 3.
| Tema | Decisão |
|---|---|
| Data "A partir de" na busca da turma | Vale para todos os "Matricular" da lista até o dono mudar; a tela mostra "Os próximos alunos entram na turma a partir de…" com "Voltar para hoje". Na ficha do aluno, volta para hoje depois de cada matrícula |
| Página aberta antes da meia-noite | Data não mudada (igual ao "hoje" da página) vale hoje de verdade, no fuso da academia |
| Corrida com "Remover da turma" | O caminho retroativo trava as matrículas do aluno na turma antes de conferir a sobreposição (migration `20261231000400`) |
| Mensagem de sucesso | "Matrícula feita a partir de dd/mm/aaaa." (sem gênero); sem data, continua "Aluno matriculado na turma." |
| Atalho do financeiro | "Ver mensalidades" (o mesmo nome da ação sem aviso), sublinhado, abaixo ou ao lado da pílula "Ver o aviso" |
| Botões compactos | Área de toque invisível de 44 px; precisam de 12 px de espaço lado a lado (8 px empilhados). Nenhuma tela usa esses tamanhos sem 44 px por cima |
| Avulso depois da matrícula retroativa | Continua com o selo "Avulso" na chamada fechada até a próxima marcação; não entra em conta nenhuma |
| Ordem de publicação (10b) | Aplicar as migrations antes de publicar o app |

## Sprint 10b — plano aprovado (21/12/2026)
Plano em `docs/sprints/SPRINT_10B_PLAN.md`, **aprovado pelo fundador com todas as recomendações** ("Aprovo com todas").
| # | Decisão |
|---|---|
| D-10b-1 | Dois projetos no Supabase: `beltflow-prod` (plano pago, backup diário) e `beltflow-dev` (gratuito, prévias da Vercel); preços conferidos no dia. *Nota de 22/12/2026: no Supabase o plano é da organização, então são duas organizações próprias, uma Pro e uma Free. A decisão não muda* |
| D-10b-2 | E-mail pelo Resend com domínio próprio verificado (é preciso um domínio antes do piloto) |
| D-10b-3 | Prazo do token de acesso: 30 minutos |
| D-10b-4 | Monitoramento no piloto: logs da Vercel e o código do erro da 10a, sem conta nova; reavaliar depois do primeiro mês |
| D-10b-5 | PR `develop` → `main`, com proteção nas duas branches; o `main` é só o que está em produção |
| D-10b-6 | Dados reais só depois do `smoke-cloud` verde, do backup testado e do repositório privado, pela importação da 10a |
| D-10b-7 | A 10b-1 (preparação no repositório) agora |

## Sprint 10b, parte 1 — preparação da nuvem (decisões tomadas sem o fundador, 21/12/2026, **para o fundador confirmar**)
Detalhes em `docs/sprints/SPRINT_10B.md`.
| Tema | Decisão |
|---|---|
| Link dos e-mails | ~~Continua o `{{ .ConfirmationURL }}` do Supabase~~. **Superada em 22/12/2026 pela R15** (revisão antes do piloto): os modelos levam o `token_hash` direto para o app, e a página abre em qualquer aparelho com um botão |
| Senhas e dados reais no dia | Os comandos que alcançam o banco e a restauração dos dados reais rodam no terminal do fundador; Claude só lê o resumo. *Nota de 22/12/2026: o CLI usa o login, não a senha; cada sessão termina com `unlink` e `logout`* |
| Restauração de teste | ~~No banco local (que já tem o esquema pelas migrations); se o Auth da nuvem for mais novo, num projeto descartável~~. **Superada em 24/12/2026 pela K1 e pela K2:** num banco descartável, com o esquema da própria cópia. Continua valendo: nunca no `beltflow-dev` |
| Arquivos do Storage | Fora do backup do banco; no piloto, baixar pelo painel uma vez por mês; rotina automática depois |
| Logotipo dos e-mails | PNG de 400 px gerado do SVG oficial (a exportação PNG de `brand/exports/png/` estava quebrada; refeita em 22/12/2026 com `npm run brand:png`) |

## Revisão geral antes do piloto (decisões tomadas sem o fundador, 22/12/2026, **confirmadas pelo fundador no mesmo dia**)
O fundador autorizou seguir sem perguntar ("siga todo o trabalho! sem me pedir permissão para nada"). Relatório e a tabela dos achados: `docs/sprints/PRE_PILOT_REVIEW.md`. **As que mudam o que o mestre e a equipe veem** vêm primeiro.

| # | Tema | Decisão | Por quê | Se você disser não |
|---|---|---|---|---|
| R1 | Frequência | Só conta aula com a **chamada fechada**. As presenças de aula aberta continuam valendo para a graduação e para a última presença | Aula aberta com um presente dava 100% de frequência e escondia quem faltou | Volta a contar aula aberta |
| R2 | Aviso "Sem treinar" | Mantém 7 e 15 dias, e passa a exigir **pelo menos uma aula perdida** da turma do aluno | Quem treina uma vez por semana era avisado toda semana, e no recesso a academia inteira viraria "possível abandono" | Prazo de 8 dias em Configurações, sem a regra nova |
| R3 | Aula cancelada | Dono, administrador e professor (na janela dele) podem **reabrir** | Cancelar por engano não tinha volta, e a aula extra no mesmo horário devolvia a cancelada | Só o texto avisando que não tem volta |
| R4 | Marcações da chamada | Botão **"Desfazer marcações"** na chamada que ainda pode ser editada | Sem ele, aula aberta na turma errada não podia ser cancelada | Desfazer uma a uma |
| R5 | Mensalidade nova | Do mês atual ou do seguinte, **nunca nasce vencida**: se o vencimento já passou, vale 7 dias a partir de hoje, mesmo que caia no começo do mês seguinte | Todo aluno que entrava depois do dia de vencimento já nascia inadimplente. É a regra que você confirmou para as faturas da BeltFlow | Vencer no último dia do mês, sem passar dele |
| R6 | Mensalidade cancelada | Deixa de travar o mês. Gerar de novo para quem teve a do mês cancelada pede **confirmação à parte** | Cancelar uma mensalidade errada impedia cobrar o mês certo | Só criar pela tela do aluno |
| R7 | Plano ligado errado | **Anular a ligação**, com motivo, enquanto não houver mensalidade valendo. Só dono e financeiro. Se só a data saiu errada, corrige-se o **último dia** do plano anterior, sempre para antes | Não tinha conserto no mês em que começou | Continua sem saída |
| R8 | "Novas matrículas" | Contam na **data de matrícula** da ficha; quem veio da planilha **sem** essa data não conta | A importação da base inteira virava "110 matrículas novas" no mês em que o piloto mede o resultado | Voltar a contar pela data do cadastro |
| R9 | Aluno repetido | Cadastro manual e conversão de interessado **avisam** quando já existe ficha com o mesmo nome e nascimento, e pedem confirmação. Não bloqueia | A mesma pessoa ficava com duas matrículas e dois históricos | Sem aviso |
| R10 | Responsável com o mesmo e-mail | É **a mesma pessoa** na academia: vincular o segundo filho reaproveita a ficha | A família não conseguia aceitar o segundo convite do portal | Uma ficha por filho |
| R11 | Parentesco | Dono e administrador **corrigem** o parentesco e a marca de responsável legal | O erro só saía desvinculando, e o último responsável de um menor não pode ser desvinculado | Continua sem edição |
| R12 | Convite do dono | A plataforma pode **gerar outro**, só enquanto a academia não tem dono ativo | Link perdido, vencido ou e-mail errado deixava o mestre do lado de fora, sem saída pelo app | Só pelo banco |
| R13 | Convites pendentes | Os da **equipe** caem quando quem convidou **sai da equipe** (ou é rebaixado, no que não pode mais gerir). Os do **portal** continuam: são presos ao e-mail do cadastro | Um administrador removido voltava pelo convite que ele mesmo criou | Continuam valendo por 7 dias |
| R14 | Portal na academia suspensa ou encerrada | A leitura **continua** | É o que a D-S9-5 aprovou; o código fazia o contrário | Portal fora do ar na suspensão |
| R15 | Link do e-mail | Abre uma página do app com **um botão**, em qualquer aparelho | O link antigo só funcionava no navegador do cadastro, e o antivírus do e-mail podia gastá-lo antes da pessoa | Voltar ao link direto do Supabase |
| R16 | Duas pessoas editando a mesma ficha | Quem salva com a tela velha é **avisado**, e nada é gravado por cima | O e-mail corrigido voltava ao antigo, e a conta do portal era desligada | A última gravação vence |
| R17 | Exclusão a pedido do titular | Existe como **ferramenta de operador**, fora do app: some o que identifica a pessoa, ficam os fatos da academia sem nome. O certificado que valia é cancelado, a mensalidade em aberto fica para a academia decidir, e "Removido a pedido" entra onde o banco exige um motivo. Vira a quarta condição para entrar dado real | Os termos do portal prometem isso desde o primeiro dia | Risco aceito por escrito, com prazo |
| R18 | Academia em piloto | A plataforma ganha **"Colocar em piloto"**: sem cobrança e sem aviso de limite | O plano da 09a previa, e nenhuma academia nova conseguia chegar lá | Teste de 90 dias |
| R19 | Faixa adulta fora de uso | A academia pode tirar uma faixa de uso, mas **pular essa faixa sai da regra da IBJJF**: pede justificativa e leva o selo, e o aluno não aparece como pronto para a seguinte. No infantil nada muda | A ordem das faixas e os tempos mínimos do adulto são da IBJJF; desligar a roxa fazia azul virar marrom "dentro da regra" | Desligar a faixa volta a liberar a seguinte |

**Detalhes de R1 a R8 que o mestre pode notar:**
- **R1:** a aula com a chamada aberta sai dos percentuais até alguém fechar, inclusive nos meses passados. No Início do dono e do administrador, chamadas abertas de outros dias (últimos 7) vêm antes do aviso mais urgente das Ações; a de hoje vem primeiro.
- **R2:** quem ficou sem turma no meio do período passa a valer por qualquer aula da academia a partir do dia seguinte, porque pela turma antiga nunca mais teria aviso. A aula só existe para o aviso quando alguém abre a chamada dela. Desarquivar recomeça a contagem. O aviso dispensado só volta aos 15 dias se o aluno perdeu aula.
- **R3:** o professor reabre até 48 horas depois do fim da aula (72 desde a T6, em 26/12/2026); dono e administrador, sempre. Aula com a chamada fechada continua sem poder ser cancelada.
- **R4:** "Desfazer marcações" vale também na chamada fechada que ainda pode ser corrigida; ela continua fechada, e quem fica sem marcação não leva falta.
- **R6:** "Gerar de novo" vale para todos os que tiveram a mensalidade do mês cancelada, com os nomes na tela; não dá para escolher um só. Vale só para as que a tela mostrou: se outra foi cancelada nesse meio-tempo, nada é gerado e a lista se atualiza.
- **Pagamento enviado de novo** depois de uma resposta perdida diz que já estava registrado e não grava outro. Se o valor mudou ou o primeiro foi estornado, é recusado; fechar e abrir o formulário permite registrar outro.
- **R8:** a data de matrícula igual ao dia da importação também não conta, porque no banco os dois casos são iguais. Corrigir a data na ficha resolve. O cartão Alunos da Visão geral continua mostrando quantas fichas têm data de matrícula no mês, inclusive essas: no mês da importação, ele pode ser maior que o número de Resultados.

**Técnicas e de texto** (nenhuma muda o que o mestre faz):
| Tema | Decisão |
|---|---|
| Chave de serviço | Só alcança quatro funções do banco (ADR-0010, atualização) |
| Data do piloto | É um combinado, não um prazo: quando passa, nada muda sozinho. A equipe BeltFlow vê o aviso na lista e na assinatura, e encerra ou muda a data |
| Piloto e fatura | Não convivem: qualquer fatura não cancelada, mesmo paga, impede pôr em piloto. Estender o teste para outro mês cancela a fatura em aberto do mês anterior; fatura com pagamento é sempre decisão da equipe |
| Gerar faturas, estender o teste e pôr em piloto | Uma espera a outra: as três pegam a mesma trava, uma só para todas as academias. Antes, no mesmo instante, sobrava uma fatura no piloto ou duas mensalidades depois da extensão. Travar só a assinatura também acertava a conta, mas as sessões se travavam entre si (41 impasses em 2.482 transações; com a trava única, nenhum em 8.719) |
| Reenvio de um pagamento da assinatura que já foi cancelado | Recusado. Devolver o cancelado diria "registrado" sem gravar nada, e gravar outro desfaria o cancelamento sem ninguém pedir |
| "Colocar em piloto" numa tela velha | Se a academia já está em piloto com outra data, é recusado, com o pedido de atualizar a página. Com a mesma data, vale como reenvio. Duas pessoas confirmando no mesmo instante ainda podem trocar a data, e o histórico guarda as duas |
| Motivo das mudanças da assinatura | Só a equipe BeltFlow lê. O dono vê no Histórico que houve um motivo, nunca o texto |
| Serviço de login fora do ar | É reconhecido pelo código do erro (sem código, 0, 402 e 5xx). A tela diz que a senha pode estar certa; "Esqueci minha senha" nunca conta se a conta existe, e o motivo vai só para o log |
| Link de confirmação vencido | A saída é "Esqueci minha senha": manda outro link, confirma o e-mail e pede uma senha nova. "Criar conta" de novo também manda outro link, mas o Supabase ignora a senha digitada na segunda vez; por isso, ao confirmar, o app tira de uso a senha do primeiro cadastro, que pode ser de outra pessoa, e pede uma nova. Não há botão de reenviar |
| Cadastro repetido antes de confirmar | O app reconhece pelo intervalo de mais de 10 s entre a criação da conta e o e-mail de confirmação. A pessoa passa por um passo a mais ("crie agora a senha que você vai usar") e recebe dois avisos de senha trocada. Quem se cadastra uma vez só não vê nada disso |
| Limite de e-mails no cadastro | Responde como sucesso, porque só acontece com e-mail sem conta e contaria quem não tem. A frase é a mesma para todos e não promete o e-mail |
| Senha que já vazou em outro site | Com a proteção do Supabase ligada (plano Pro), a tela diz isso, e não que a senha é fraca |
| Mesmo envio de pagamento com outro valor | Recusado, com o pedido de conferir a mensalidade antes |
| Notas do interessado que vira aluno | Somem na matrícula, com aviso antes de salvar: são sobre a conversa da venda e ficavam para sempre |
| Textos provisórios (cadastro, portal e site) | Texto publicado não muda: mudou uma palavra, entra versão nova, e a antiga fica guardada, porque é a que alguém confirmou. Um teste guarda o resumo de cada uma |
| Exportação | Diz tudo o que não vai no arquivo (15 itens). Arquivos novos (turmas, planos, campeonatos) são a pergunta P6 |
| Foto do aluno | Sai por uma rota do app, sem link que outra pessoa possa guardar. Nada fica guardado no aparelho: a foto é baixada de novo a cada visita |
| Casal que divide o e-mail | Mesmo e-mail é a mesma pessoa (R10): a segunda pessoa entra com outro e-mail ou só com o telefone. A tela explica |
| Dois responsáveis do mesmo aluno com nome idêntico | São tratados como reenvio. Se forem pessoas diferentes, completa-se o nome de uma delas |
| Corrigir o parentesco | Desfaz a conferência daquele vínculo: no portal, a pessoa deixa de ver aquele aluno até a academia conferir de novo |
| Graus na branca e nas infantis | De 0 a 10 em todo formulário, o limite do banco. O app aceitava só 4, e a ficha importada com 5 graus travava |
| Cópias de segurança no computador do fundador | Prazo **proposto** de 30 dias (`docs/OPERATIONS.md`) |
| Academia suspensa | Dá para tirar a foto, mas não enviar nem trocar (P7, decidida em 22/12/2026). Desvincular o único responsável legal de um menor **ativo** exige reativar antes; de um menor com foto, basta tirar a foto |
| Exportação | A tela e o LEIAME listam tudo o que não vai no arquivo; CSV novo fica para você decidir. A hora dos arquivos usa o fuso da academia, nunca o do servidor |
| Quarentena do site | "Descartar todos" não é pedido de titular e segue a regra de somente leitura da suspensa. Apagar **um** interessado e desvincular responsável continuam valendo |
| Ligação errada com um plano | Anula-se, não se apaga nem se edita: a linha fica com quem, quando e motivo. Só sem mensalidade viva, para nenhum valor cobrado ou recebido apontar para uma ligação anulada. Anular não reabre o plano que a troca encerrou |
| Último dia de um plano encerrado | Só se antecipa, nunca para antes de um mês já cobrado. Para o aluno ficar mais tempo, liga-se de novo a partir do dia seguinte. A tela só oferece a correção no último plano encerrado e sem plano atual, para não abrir um mês sem plano no meio. As datas continuam sem teto: dá para agendar uma troca mais à frente |
| Nome que assina o certificado | O nome atual da ficha da mesma pessoa, também nos já emitidos (P3, decidida em 22/12/2026). O nome aparece antes de aprovar e de confirmar. Para corrigir um nome errado, o dono acerta a ficha em Professores |
| Certificado com o serviço de arquivos fora do ar | Abre uma página pedindo para tentar em alguns minutos, em vez de sair sem o logotipo da academia |
| Data da graduação no passado | Os destinos, a idade e os selos são os daquela data. O botão espera a conferência; sem resposta, avisa e deixa seguir, e o banco confere no envio |
| Parentesco na planilha | Vale só para quem está na coluna "Responsável". Quem vem das colunas da mãe ou do pai entra como "Responsável legal": o parentesco de uma pessoa não vai para a ficha com o nome ou o telefone de outra |
| Criança que veio de um interessado | Conta em "Novas matrículas" na data de matrícula, como o adulto. Vale a hora dos registros, não o texto do motivo, que a exclusão a pedido apaga |
| Formulário sem resposta do servidor | A tela diz que o envio pode ter sido gravado e pede para conferir antes de repetir, em vez de mandar só tentar de novo |
| App atualizado com a aba aberta | "O BeltFlow foi atualizado. Recarregue a página", em vez de culpar a internet |
| Toque em lista, aba, filtro ou mês | Enquanto a página nova não chega, um fio no alto da tela mostra que o toque pegou (4G fraco) |
| Erro em formulário longo | A tela rola até o primeiro campo com erro ou até a mensagem; antes ela nascia fora da tela do celular |
| Passo de confirmar numa academia suspensa, pelo teclado | O foco vai para o aviso "nada pode ser salvo", em vez de se perder no começo da página |
| Voltar do Android com o menu ou o "Fale com a BeltFlow" aberto | Fecha a folha, sem sair da página. O texto escrito no "Fale com a BeltFlow" fica guardado até ser enviado |
| Site da academia suspensa ou encerrada | A tela do site diz que ele está fora do ar e por quê; antes dizia "No ar" |
| Procura de chaves nos commits | Verificador do próprio repositório (`scripts/scan-secrets.mjs`), num passo do CI, em vez do gitleaks. Não baixa nada e não manda o código a ninguém; a configuração padrão do gitleaks não tem regra para as chaves do Supabase. **Custo:** conhece menos serviços, e serviço novo pede regra nova. O gitleaks, com versão e resumo conferidos, continua possível como segunda camada |
| Chave que entrou num commit | Deixa o CI vermelho até ser trocada no painel do serviço e registrada em `RESOLVED` (`scripts/lib/secret-rules.mjs`), com o motivo |
| Node da produção | Fixo no 24 (`engines: 24.x`), o mesmo do CI. Subir de versão é trocar o `.nvmrc` e o `engines` juntos; um teste cobra |
| Envio de teste do formulário do site | O `cloud:smoke` só manda com `--site`, uma vez, com dados fictícios e para um endereço que não existe: o banco recusa antes de gravar |
| Tema escuro | O app continua seguindo o aparelho, e o desenho próprio do escuro continua para depois. Agora todo texto dá para ler nos dois temas: medido com o axe-core em todas as telas do dono, do aluno, do site e da plataforma |
| Funções abertas pela API | A lista esperada é um arquivo do repositório (`docs/SECURITY_ADVISOR.md`), gerado do banco. O CI compara a cada PR: função aberta por engano aparece pelo nome, e função nova pede regravar o arquivo |
| Função nova que grava | Só passa no CI com um teste em que alguém de outra academia é recusado. Quem cobra é o catálogo do banco, não a lembrança de quem escreveu |

**Perguntas que ficaram para você** (todas respondidas: P3 e P7 em 22/12/2026, já feitas; P1, P2, P4, P5 e P6 em 23/12/2026. Ver "Decisões do fundador" de cada data):
| # | Pergunta | Hoje | Minha recomendação |
|---|---|---|---|
| P1 | **Termos para a equipe.** Professor e recepção criam conta sem ver termo nenhum | Nada | Aceite na tela do convite, com o texto do advogado. No piloto, em papel |
| P2 | **Desfazer uma importação inteira.** Coluna ligada errada em 100 alunos se conserta ficha por ficha | Só um a um | Depois do piloto. Até lá, importar **três alunos primeiro**, conferir as fichas e só então mandar a planilha toda. A prévia passa a mostrar telefone, e-mail e data de matrícula |
| P3 | **Nome que assina o certificado.** Sai como estava no dia da graduação (regra que você aprovou). Corrigir a ficha do professor não muda os certificados antigos | A cópia do dia | Usar o nome atual da ficha da mesma pessoa, mantendo a faixa e o grau do dia |
| P4 | **Sistema mensal de graus infantis** (11 graus), o terceiro que a IBJJF sugere | O app preenche o trimestral e o quadrimestral, e diz que existe o terceiro | Perguntar ao mestre se ele usa |
| P5 | **Novo aceite quando os termos do portal mudarem** | O aceite antigo continua valendo | Decidir com o advogado |
| P6 | **Mais arquivos na exportação** (campeonatos, avisos, histórico) | A tela e o LEIAME dizem o que não vai | Depois do piloto, se a academia pedir |
| P7 | **Tirar a foto de um aluno com a academia suspensa.** Pode ser um pedido do responsável (LGPD) | Recusado; a equipe BeltFlow precisa reativar antes | Aceitar **só a remoção** da foto na suspensa, como já acontece com desvincular o responsável. Mudança pequena no banco |

## Sprint 10d — Turma, plano e faixa a partir da planilha (decisões tomadas sem o fundador, 22/12/2026, **confirmadas pelo fundador no mesmo dia**)
O fundador foi dormir com "siga todo o trabalho! sem me pedir permissão para nada", depois de ler que esta sprint seguiria com as opções recomendadas no plano (`docs/sprints/SPRINT_10D_PLAN.md`). Relatório: `docs/sprints/SPRINT_10D.md`.

| # | Tema | Decisão | Por quê | Se você disser não |
|---|---|---|---|---|
| D-10d-1 | Por onde entram a turma e o plano | Pelas **colunas da planilha**, com a etapa "Turmas e planos", que liga cada nome uma vez | O mestre traduz cinco nomes de turma, e não 120 alunos | Telas de lote na turma e no Financeiro |
| D-10d-2 | Enviar a planilha de novo | **Completa só o que falta** e mostra na prévia; nunca troca o que já existe | Serve para a coluna esquecida, para o administrador (que não liga planos) e para o menor que ganhou responsável depois | Volta a pular quem já existe |
| D-10d-3 | Primeiro mês de cobrança | Uma pergunta por planilha, com **"a partir do mês que vem"** marcado | Quem já pagou este mês não nasce devendo | Cobrar sempre a partir deste mês |
| D-10d-4 | Marcar na lista de faixas | **Um por um**, sem "marcar todos" | Cada faixa é uma decisão do mestre | Botão "Marcar os desta página" |
| D-10d-5 | Data que a planilha não trouxe | O mestre **digita**; o app não sugere nada | Data inventada faria o aluno parecer pronto antes da hora | Usar a data de matrícula |
| D-10d-6 | Quando | **Antes** do dia da nuvem | A importação acontece no primeiro dia do piloto | Fazer à mão no começo do piloto |
| D-10d-7 | "Trancado" na planilha | Entra como **Afastado**, na turma e sem plano | Quem trancou não paga, mas volta para a mesma turma | Entrar como inativo |
| D-10d-8 | Reenviar para quem não tem faixa | Completa a **faixa** de quem não tem e as **datas** só de quem tem a mesma faixa na ficha | Data de uma faixa não vale para outra | Reenvio não mexe em faixa |
| D-10d-9 | Corrigir a faixa na ficha | **Apaga** as datas que vieram da planilha | Elas eram da faixa antiga | Manter as datas |

Da tela **Conferir faixas**:
| Tema | Decisão |
|---|---|
| Dois passos | "Confirmar marcados" só confere e abre a frase final; "Confirmar N faixas" grava. Um Enter a mais não confirma ninguém |
| Tudo ou nada | Um aluno com erro, e nenhuma faixa é gravada. O motivo aparece na linha, e o que foi marcado e digitado continua lá |
| Quem fica de fora | O próprio registro e o de um filho não têm caixa: outra pessoa confirma. Quem precisa de justificativa ou de escolher a faixa vai para a página do aluno |
| 20 por página, 50 por envio | O banco recusa mais de 50 de uma vez |
| Rascunho | O que foi marcado e não gravado vive só na memória da aba: abrir uma ficha e voltar não perde; recarregar perde |
| Ficha mudada | Se a faixa ou o grau mudou depois que a lista abriu, nada é gravado, e a linha pede para conferir de novo |
| Dois toques seguidos | O botão que grava só liga 600 ms depois que a frase final abre |
| Dono sem ficha de professor com faixa | Vê a lista, mas não confirma: a tela manda cadastrar a própria ficha antes |

Da **importação**:
| Tema | Decisão |
|---|---|
| Qual situação vale | A da **ficha**, não a da planilha. Afastado ganha a turma e nunca o plano; quando volta a ativo, reenviar a planilha liga o plano |
| Ficha inativa, cancelada ou arquivada | Com turma ou plano na linha, não recebe nada, e a linha diz por quê |
| Duas fichas iguais | Com o mesmo nome e nascimento, nunca são completadas: o app não escolhe por você |
| Turma ou plano errado em uma linha | Recusa a planilha inteira |
| Desconto e bolsa | A tela lista quem tem valor diferente do preço do plano. Antes de gerar as mensalidades, anule a ligação na ficha e ligue de novo com o desconto |
| Administrador | Importa turma, faixa e datas. Plano, só o dono liga |
| Grau sem data | A data do último grau só entra se o grau da planilha for igual ao da ficha |

## Decisões do fundador de 22/12/2026 (fim da tarde)
| Assunto | Decisão |
|---|---|
| R1 a R19 e D-10d-1 a D-10d-9 | **"Confirmo todas"** |
| P7, foto com a academia suspensa | **Liberar só a remoção.** Dono, administrador e professor tiram a foto; enviar e trocar continuam recusados. O arquivo só pode ser apagado depois que nenhum aluno usa a foto |
| P3, nome no certificado | **Usar o nome atual da ficha da mesma pessoa**, também nos certificados já emitidos, com a faixa e o grau do dia |
| Legenda do carrossel de 23/12 | A frase "Foi ouvindo um mestre falar dessas perguntas que a BeltFlow começou" é verdadeira e fica |

**Escolhas técnicas para cumprir a P3** (migration `20270101001300`):
- A "mesma pessoa" é a mesma conta que aprovou, pela ficha ligada ao acesso dela, ativa ou não. Nunca pela semelhança do nome. Sem ficha ligada, vale o nome gravado no dia.
- O retrato do certificado e o histórico da graduação não mudam. O nome é trocado na leitura: no PDF da equipe, no do portal e na lista "Certificados por data". A ficha do aluno e a linha do tempo do portal são o histórico e continuam com o nome do dia.
- **Só o dono** troca o nome ou o acesso da ficha de quem já aprovou alguma graduação, mesmo que a pessoa não aprove mais. Sem isso, o administrador poderia mudar a assinatura de certificados antigos. Faixa, grau e "ativa" continuam com o administrador.
- **Quem saiu da equipe:** a ficha guarda a ligação com o acesso antigo, e o dono ainda corrige o nome. Antes, salvar a ficha desfazia a ligação, e o certificado voltaria ao nome do dia. Se o dono escolher "Sem acesso ao painel", ou se a **conta** da pessoa for apagada no painel do Supabase, vale de novo o nome gravado no dia.

## Apagar uma academia inteira (E1 a E6, tomadas sem o fundador na madrugada de 23/12/2026 e **confirmadas por ele no mesmo dia**: "Confirmo todas")
Estava marcada para "depois do piloto". Foi adiantada porque o termo do piloto promete apagar os dados da academia que sair, e a revisão já dizia que a ferramenta precisa existir antes desse prazo. O fundador foi dormir com "aprove tudo, faça tudo".
| # | Assunto | Escolha | Por quê |
|---|---|---|---|
| E1 | Quem apaga | Só quem opera o banco, por um roteiro com prévia. Sem botão no app | Não tem volta |
| E2 | Quando pode | Só com o contrato **encerrado**. Suspensa não basta | A suspensa pode voltar |
| E3 | Confirmação | Digitar o endereço da academia | Um id trocado não apaga a academia errada |
| E4 | O que fica | Nome e endereço da academia, faturas, pagamentos e histórico da assinatura com a BeltFlow | São os registros da BeltFlow como empresa. O advogado confirma o prazo |
| E5 | Contas de login | Saem as de quem só usava esta academia, num passo à parte | Quem treina, trabalha ou tem convite aberto em outra academia não pode perder o acesso |
| E6 | Histórico de alterações | Sai junto; fica uma linha sem conteúdo dizendo que a academia foi apagada | Ele guarda cópia de tudo |

## Hospedagem e ambiente de teste (23/12/2026, fim da tarde)
- **Vercel:** o fundador perguntou por uma alternativa grátis e decidiu **ficar com a Vercel** ("vamos ficar com a vercel então"). Olhadas por alto: Netlify (créditos por mês, e o site para quando acabam), Render (o gratuito dorme) e Cloudflare (10 ms de processamento por pedido). O Pro entra no piloto.
- **App no ar para testar:** pedido dele, porque ainda não vende. Proposta em `docs/TEST_ENVIRONMENT.md`: prévia do `develop` com o `beltflow-dev` gratuito e só dados fictícios. Adianta parte do que ele tinha deixado para uma semana antes do piloto; a produção não muda. **Adiado por ele em seguida:** não publica nada na Vercel por enquanto.
- **GitHub:** ele quer tirar o repositório da conta atual e levar para uma conta da BeltFlow. Passo a passo em `docs/GITHUB_TRANSFER.md`. O GitHub só permite uma conta gratuita por pessoa: recomendada a conta nova no plano Pro; a alternativa é uma organização. **Ele criou a conta nova, `beltflow-rj`, e fica na gratuita por enquanto,** avisado da regra. O Pro entra antes de tornar o repositório privado. Transferência feita e testada (PR #43). **Proteção do `main` e do `develop` ligada** com o "Pode ligar" dele, sem exigir aprovação de outra pessoa, porque ele trabalha sozinho.
- **Autorização permanente:** "Todos os PR Mergear, ligar o auto-fix, nao quero que me peça, quero que faça sem me pedir". Vale para push, PR, Auto-fix e merge no `develop`, com os checks verdes. O Claude entendeu que `main`, deploy, nuvem, exclusões, acessos, gastos e decisões de produto continuam de fora, e disse isso a ele.
- **Pasta do cadastro inicial:** Google Drive da BeltFlow, com **7 dias** para apagar depois da conferência ("ok, pode fazer"). Mais espaço, com um plano pago do Google, fica para depois. Como o arquivo é de quem envia, o mestre apaga os dele. Se a conta gratuita basta, o advogado diz.
- **Domínio:** ele pensa em comprar na Hostinger. Serve: o que importa é ter acesso ao DNS.

## Decisões do fundador de 23/12/2026
| Assunto | Decisão |
|---|---|
| E1 a E6 (apagar uma academia) | **"Confirmo todas"** |
| P1, termos para a equipe | **Em papel no piloto**, com o texto do advogado. O aceite na tela do convite vem depois |
| P2, desfazer uma importação inteira | **Depois do piloto.** Até lá, três alunos primeiro e só então a planilha toda |
| P4, graus infantis mensais | **Perguntar ao mestre** (está na folha da conversa) |
| P5, novo aceite quando os termos do portal mudarem | **Decidir com o advogado** (está na mensagem dele) |
| P6, mais arquivos na exportação | **Depois do piloto**, se a academia pedir |
| Prazo das cópias de segurança no computador | **30 dias**, salvo se o advogado pedir outro |
| Cifra do disco | O fundador liga o BitLocker **antes do primeiro dado real**: é pré-requisito da cópia de segurança (`docs/CLOUD_RUNBOOK.md`, passo 0.8) |
| Cadastro inicial feito pela BeltFlow | **Aprovado para o piloto, sem código novo.** O mestre convida uma pessoa da BeltFlow como Administrador; ela cadastra e ele retira o acesso no fim. Planos, regra e confirmação das faixas continuam com o mestre. Alternativa descartada: a Equipe BeltFlow poder entrar em qualquer academia, porque uma conta vazada abriria todas. Passo a passo: `docs/ASSISTED_SETUP.md` |
| Envio de várias fotos de uma vez e preço da implantação | **Depois do piloto**, com o tempo medido na primeira academia |

## Data do piloto (24/12/2026)
- **Primeiro dia: segunda, 15/02/2027** ("Pode ser 15/02"), depois do Carnaval, com a subida para a nuvem em 05/02. É a **data limite**: dando para começar antes, começa. Depende da confirmação do mestre e do prazo do advogado. Os prazos estão em `docs/PILOT_CALENDAR.md`.

## Sprint 11 — cadastro mais rápido (24/12/2026)
- **"Aprovo com todas"** (fundador): D-S11-1 fazer as duas partes agora, antes do piloto (muda o "depois do piloto" de 23/12 para P2 e para as várias fotos); D-S11-2 fotos primeiro; D-S11-3 dono, administrador e professor enviam fotos; D-S11-4 dono e administrador desfazem importação; D-S11-5 em até 7 dias.
- **"Aprovo com todas"** (fundador, 24/12/2026, plano da Sprint 12): D-S12-1 os números de antes entram agora, antes do piloto; D-S12-2 dono e administrador preenchem; D-S12-3 as horas de administração entram, digitadas antes e depois.
- **Decidido na construção da 11a, dentro do plano:** até 200 fotos por vez; nome incompleto só sugere, nunca liga sozinho; duas fotos para o mesmo aluno param as duas; quem ganhou foto com a tela aberta não é trocado sem a pessoa marcar; três falhas seguidas param o envio.

## Sprint 13 — três versões visuais (24/12/2026, "Aprovo com todas")
| # | Decisão | Por quê |
|---|---|---|
| T1 | Quem nunca escolheu vê o **Claro**, em qualquer aparelho | O app seguia o modo do sistema, e o fundador, no modo escuro, nunca tinha visto o claro que pediu em 19/12. Todos veem o mesmo app no primeiro dia |
| T2 | A escolha fica **no aparelho**, num cookie | Vale também na tela de entrada, a página já sai na cor certa e não pede migration. Custo: escolher uma vez em cada aparelho |
| T3 | A versão antiga se chama **Azul** | "Padrão" confundiria, já que o padrão é o Claro |

Substitui as decisões de "tema escuro para depois" e "o app segue o aparelho". O site público fica sempre no Claro e não lê o cookie; os certificados não mudam.

## Correções do ensaio (24/12/2026, tomadas sem o fundador, que pediu para seguir sem perguntar; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| N1 | O nome é obrigatório no aceite do convite quando a conta não tem um | Sem nome, ninguém sabe quem é quem na Equipe, na chamada e nos pagamentos |
| N2 | Sessão encerrada no meio de um envio: a tela avisa, e o digitado não é guardado | Guardar dado de aluno no navegador é pior que digitar de novo |
| N3 | Aula experimental fora do dia da turma: avisa, sem bloquear | Existe aula extra |
| N4 | Chamada aberta confere o banco a cada 45 s, por uma leitura à parte (`GET .../marks`), e não por `router.refresh()` | Com a rede ruim do tatame, o refresh que falha recarrega a aba e pode perder marcação |
| N5 | A lista "Sem passo à frente" só mostra o aluno e o ano da passagem para o adulto | O sistema não sugere nem decide promoção |
| N6 | O 55 entra sozinho no WhatsApp do site; começar com "+" diz que o DDI já está lá | O link abria a conversa com outro número |

## Sprint 14 — Mural de recados (24/12/2026, tomadas sem o fundador, que pediu para seguir construindo; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| M1 | O nome é **Mural**, e cada item é um **recado** | "Aviso" já é o nome dos itens de Ações |
| M2 | Só dono e administrador escrevem; professor e financeiro leem | Fala em nome da academia |
| M3 | Todo recado tem fim: 7 dias por padrão, até 90 | Mural velho ninguém lê |
| M4 | Só no app: nada sai por e-mail, notificação nem WhatsApp automático | Mensagem em massa pede consentimento e canal próprios |
| M5 | A tela pede para não escrever nome, dinheiro nem saúde de ninguém | Todos os alunos leem, e o texto fica no histórico |
| M6 | Não mostra quem leu | Seria mais um dado sobre o aluno, sem uso combinado com o mestre |
| M7 | No portal, os recados vêm antes da mensalidade. Do comprido aparece só o começo, com "Ler o recado inteiro" | "Sábado não tem treino" perde o sentido se ninguém vir. **Custo:** com recado valendo, a mensalidade pode sair da primeira tela no celular (critério P8 da Sprint 07) |
| M8 | Termos do portal em versão provisória nova (`provisorio-4`), que cita os recados | A versão anterior dizia que o portal só mostra treinos e "nada de outros alunos". O advogado revisa o texto junto com o resto |
| M9 | Renovar um recado que já terminou é publicá-lo de novo: volta ao alto da lista, com a data e o autor de agora | Com a data antiga, ele voltava no fim da lista e não aparecia no Início do aluno |
| M10 | O histórico de alterações, que só o dono vê, mostra o título do recado | Sem ele, três recados tirados viravam três linhas iguais. O texto continua aparecendo só como "alterado" |

## Sprint 15 — Da primeira chamada à primeira cobrança (24/12/2026, aprovadas pelo fundador: "Aprovo com todas")
| # | Decisão | Por quê |
|---|---|---|
| D-S15-1 | Esta sprint antes do convite do portal por turma | Protege os dois números que o piloto vai comparar: frequência e inadimplência. O convite só faz falta em 22/02 |
| D-S15-2 | Quem tranca e ainda tem plano: o app avisa, e a pessoa encerra o plano | Plano não se encerra sozinho (Sprint 05), e o mestre pode cobrar uma parte |
| D-S15-3 | "Ainda não vieram" é uma lista, só para dono e administrador, e não um aviso por aluno | Como aviso, seriam dezenas no mesmo dia |

**Tomadas na construção, sem o fundador (a confirmar):**
| # | Decisão | Por quê |
|---|---|---|
| F1 | Em Frequência, as aulas de hoje vêm antes das sem chamada | Na hora do treino, o professor procura a aula de agora. O cartão do dia e a Visão geral levam às outras |
| F2 | Para parar de cobrar quem trancou ou saiu, a tela diz o caminho do plano daquele aluno: encerrar, corrigir o último dia ou anular a ligação. Quando a mensalidade deste mês ainda não saiu, dá as duas saídas: não pagar nem este mês, ou pagar só ele. Quem falta cancelar continua com o nome no Financeiro até a mensalidade ser cancelada ou paga | O mês do último dia é cobrado inteiro (Sprint 05), e "encerre o plano" não resolvia quando ele já tinha fim marcado ou ainda ia começar |
| F3 | Se a conta mudar com a pergunta de confirmação aberta, nada é gerado, e a tela mostra a conta nova | Quem confirmou R$ 15.600 não pode gerar R$ 15.750 |
| F4 | Em "Ainda não vieram", falta antiga conta, mesmo de antes de o aluno voltar à ativa | Quem voltou e continua sem vir é justamente quem a lista procura. Sai no primeiro treino |
| F5 | A aula esquecida continua na lista quando a turma muda de hora, uma vez por dia. Quando não dá para saber se é a mesma aula de uma chamada já feita, ela aparece com um aviso e o motivo de "Não houve aula" pronto. Turma ou horário que saiu da grade e voltou mostra, por até 7 dias, as aulas de quando esteve fora. A tela do dia e a Visão geral usam a mesma conta: a hora corrigida de uma aula que já tem chamada não pede outra. **Na Sprint 16:** a dúvida avisa também antes de a aula acabar, os destaques mandam conferir em vez de abrir, e a hora nova diz "Se for outro treino, abra uma aula extra." | Acertar horários é comum nas primeiras semanas, e a aula sumia sem ninguém resolver. A grade não guarda quando esteve fora, e guardar pede migration. Na dúvida, mostrar: aula escondida vira falta que ninguém vê |
| F6 | Se alguém abre a chamada no mesmo instante em que outra pessoa diz "Não houve aula", ela fica cancelada | São milésimos de segundo, só sem nenhuma marcação, e **Reabrir aula** desfaz |

## Sprint 16 — Do cadastro ao portal (24/12/2026, aprovadas pelo fundador: "Aprovo com todas")
| # | Decisão | Por quê |
|---|---|---|
| D-S16-1 | Quem só treina em alguns dias: perguntar ao mestre e, se houver dias certos, uma turma para cada grupo de dias | O app já aceita, e a frequência, o portal e a comparação com os números de antes ficam certos juntos. Dias na ficha de cada aluno pediriam migration |
| D-S16-2 | Na tela de convites, conferir o vínculo antes de convidar | Quem entra já vê o filho. Custo aceito: com pressa, alguém pode dizer que conferiu sem conferir |
| D-S16-3 | Duas marcações diferentes para o mesmo aluno: vale a que já está no sistema, a tela pergunta, e um toque troca. Chamada fechada nunca muda sozinha | O celular não sabe quem marcou por último. Corrige a decisão 31, que só valia quando a primeira tentativa tinha chegado |
| D-S16-4 | Não guardar marcações no celular depois de fechar o app | Deixaria dado de aluno no aparelho. Rever com a resposta do mestre sobre a internet no tatame |
| D-S16-5 | Frequência de antes: quem só sabe alunos por aula divide pelos matriculados na turma | É a conta que o BeltFlow faz. **Troca** o que a Sprint 12 mandava, que era deixar vazio |

**Tomadas na construção, sem o fundador (a confirmar):**
| # | Decisão | Por quê |
|---|---|---|
| G1 | Se a sessão vence com marcação parada, a chamada pede para entrar de novo, e o que ficou parado sai sozinho na volta | Sem isso, a tela prometeria um envio que nunca aconteceria |
| G2 | "Fechar chamada" manda antes tudo o que ninguém mudou, e "Tentar todas" nunca troca a marcação de outra pessoa | Quem fecha quer a chamada certa. A troca é sempre um aluno por vez, com um toque |
| G3 | Na planilha, só o telefone com ramal é recusado. O que tem um dígito a mais entra, com o pedido de conferir | A regra mais dura deixava criança de fora por causa de "Cel." antes do número |
| G4 | Sem a coluna Parentesco na planilha, ou sem o mesmo sobrenome nas crianças, a tela pergunta uma criança por vez antes de convidar. O mesmo sobrenome é a palavra que fecha o nome de uma delas e está no de todas: "Ana Clara" e "Maria Clara" não são irmãs por isso | "Responsável legal" é o que o BeltFlow preenche quando a planilha não diz, e o mesmo e-mail pode ser de duas famílias: nada disso prova que são irmãos |
| G5 | Na tela de convites, só quem treina e o responsável de quem treina. Quem parou ou foi arquivado não aparece | A tela é para quem está vindo. A criança que entrou inativa por falta de responsável aparece até alguém ativar |
| G6 | O convite feito pela ficha do aluno continua sem exigir a conferência antes | Era assim, e quem entra sem ser conferido não vê nada. Só a tela por turma exige (D-S16-2) |
| G7 | Com 29 convites na última hora, "Criar outro link" espera; a última vaga fica para quem ainda não tem convite | Criar outro derruba o link de antes, e sem vaga a pessoa ficaria sem nenhum |
| G8 | Planilha com uma coluna só de e-mail: a prévia pergunta, uma vez para todas as crianças, se o e-mail é do responsável. A caixa vem desmarcada. Marcada, vale para todos os filhos do mesmo responsável; se ele ficaria com dois e-mails, nenhum muda; e, a partir dos 13 anos, a linha pede para conferir se o e-mail não é do próprio aluno | Criança não tem conta, e sem o e-mail na ficha da mãe ninguém da família seria convidado. O app não adivinha: quem sabe é o mestre |
| G9 | E-mail de alguém da equipe na ficha de um aluno ou responsável avisa, com o nome, e não trava | O mestre que é pai pode estar certo. Com o e-mail da academia em várias fichas, porém, elas pareceriam todas da família dele, e só outra pessoa poderia confirmar a faixa |
| G10 | A mensagem do convite diz o que a pessoa vai acompanhar (frequência, graduação e mensalidades), ainda sem nome de aluno. **Troca** o texto da Sprint 07 | A mãe que nunca ouviu falar do BeltFlow não sabia do que se tratava, e podia tomar por golpe |
| G11 | "Conferiu por engano? Desfazer", para quem ainda não entrou. A pergunta diz tudo o que volta atrás, inclusive o convite aberto, que deixa de valer | Um toque no cartão errado ligava uma criança a quem não devia, e só dava para consertar pela ficha |
| G12 | Enquanto o envio está no ar, os campos e o **Cancelar** (ou **Voltar**) param: nos formulários de dinheiro, também os da plataforma, nos números de antes, na observação do aluno, nas configurações e no convite da equipe. Fechar depois de um erro atualiza a ficha. O modelo do certificado pergunta antes de sair com mudança não salva | Com internet lenta, o valor corrigido durante a espera voltava ao antigo, e o segundo toque registrava o errado. Cancelar parecia desfazer o que já tinha saído. No certificado, a tela dizia "Modelo salvo" do que não foi |
| G13 | Com marcação parada e sem resposta do servidor, "Confirmar e fechar" não fecha: a chamada continua aberta, e a tela diz para confirmar de novo quando o sinal voltar | Fechar com o sinal indo e voltando dava falta a quem o professor já tinha marcado presente |
| G14 | Se outra pessoa entrou com a conta dela no aparelho, fechar, cancelar, reabrir a aula e trocar o professor não valem: a tela explica e mostra **Entrar de novo**. Com marcação parada, a sessão vencida ou o acesso perdido também não deixam fechar | A chamada fechava com faltas erradas, em nome de quem não a fez |
| G15 | Planilha com aspas que abrem e não fecham é recusada, com a linha e a coluna. Texto de mais de 2.000 letras só impede a importação se a coluna for usada, e a tela diz onde está | Aspas soltas levavam os alunos de baixo para dentro de uma célula, e eles sumiam da prévia sem aviso |

## Sprint 17 — Da matrícula ao pagamento
Plano aprovado pelo fundador em 25/12/2026 com as cinco recomendações ("Aprovo com todas"): as duas partes, a 17a primeiro; a situação do aluno novo não vem marcada; a lista mostra todos os experimentais sem plano, com há quantos dias entraram; sem "Marcar todos" nos pagamentos; e os consertos da subida não esperaram a sprint.

Escolhas de detalhe do contrato, tomadas sem ele; **a confirmar**:
| # | Decisão | Por quê |
|---|---|---|
| P1 | Cadastro reenviado em até 30 minutos, igual e pela mesma pessoa, abre a ficha que já existe. Sem resposta do servidor, os campos ficam parados e só o botão volta | Com internet ruim, tentar de novo criava outro aluno |
| P2 | Se uma parte falhar (responsável, turma ou plano), as outras entram, e a ficha diz o que faltou | O banco grava em sequência. "Tudo ou nada" pede migration |
| P3 | O dono e o administrador escolhem no cadastro a partir de quando o aluno está na turma | Depois de matriculado, o banco recusa data anterior |
| P4 | "Há 14 dias", na lista de experimentais, conta da data de matrícula | É a data que a academia conhece |
| P5 | Em Virou aluno, a marca de responsável legal continua vindo marcada | Já é assim, e o banco a exige para criança |
| P6 | Em vários pagamentos de uma vez, não há campo de referência | Uma referência só não serve para vários Pix |
| P7 | Sem resposta do servidor, as duas telas param e só deixam repetir o **mesmo** envio | Trocar o nome ou desmarcar um aluno nessa hora criava outro cadastro, ou escondia um pagamento que já tinha entrado |
| P8 | Refazer o cadastro para trocar o desconto ou o responsável não muda a ficha que já existe, e ela diz isso e onde mudar | Trocar sozinho passaria por cima do que alguém já conferiu |

## Sprint 18 — O primeiro mês sem atrito (25/12/2026, tomadas com a permissão geral do fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| S1 | O aviso respondido descansa **3 dias**, também quando ninguém atendeu, e nunca encurta um prazo maior que alguém escolheu. Muda a Sprint 08 | Os já respondidos ficavam na lista, misturados aos novos |
| S2 | De 30 minutos antes até o fim da aula, a chamada fica na frente do aviso na Visão geral. O professor vê as turmas dele; a de outro nunca toma a frente. Muda a ordem aprovada na Sprint 08 | Na hora do treino, o botão da chamada ficava fora da primeira tela |
| S3 | O convite do portal vale **30 dias** (eram 7, da Sprint 07). O da equipe e o do dono continuam em 7. Convite já criado não ganha prazo | Os convites saem na mesma semana e venciam juntos. Risco aceito: o link fica aberto por mais tempo, mas funciona uma vez, e só para o e-mail confirmado do cadastro |
| S4 | Sem resposta do servidor, o formulário volta em **30 segundos**, com o que foi digitado. Nos envios em lote são 60, e na exportação, 120 | Com o Wi-Fi ruim, a tela ficava presa, e nem o menu funcionava |
| S5 | Toda gravação do Financeiro da academia (pagamento, estorno, gerar mensalidades, planos, vencimento) e a chamada inteira (abrir, marcar, fechar, reabrir) valem só para **a conta que abriu a aba**. Se outra entrou depois, o app recusa e mostra Entrar de novo | O registro sairia no nome de quem não o fez |
| S6 | A cópia da semana só apaga pasta que o `cloud:backup` criou, com "sim" digitado, e só se outra mais nova, do mesmo projeto, passou e continua inteira. A pergunta vem na sexta anterior ao vencimento | Nunca ficar sem uma cópia boa, nem passar dos 30 dias num domingo |
| S7 | Com o BitLocker desligado, o `cloud:weekly` não copia a produção | A cópia tem dados reais de alunos. **Custo:** ele precisa estar ligado antes de 05/02 |
| S8 | O `cloud:weekly` sai da conta do Supabase mesmo que ela já estivesse aberta, e só acredita quando a saída deu certo e o programa responde que não há login | Enquanto o login existe, qualquer programa do computador alcança o banco |
| S9 | **Para completar** conta aluno Ativo sem turma ou sem plano. Turma arquivada não conta como turma, e bolsa conta como plano. O administrador só vê os sem turma | Quem o professor matriculava ficava sem plano até alguém abrir o Financeiro |
| S10 | Quando a confirmação nasce fora da vista, a mesma frase **flutua na tela**, e a página não rola sozinha | Rolar tiraria a pessoa do lugar em que ela está |
| S11 | Professor, interessado, observação, nota, recado e campeonato **iguais em menos de 30 minutos** contam como o mesmo envio | Quem repete um envio que ficou sem resposta gravava duas vezes. **Custo:** dois registros iguais de propósito pedem mudar uma palavra ou esperar |
| S12 | Com aula hoje, o destaque e a agenda vêm **antes de Primeiros passos** na Visão geral. Sem aula hoje, a lista continua na frente | No celular, a lista empurrava o dia para fora da primeira tela, bem no primeiro mês |
| S13 | A marcação recusada **só porque a academia estava suspensa** fica guardada na aba por até 12 horas, e sai quando a academia volta e a chamada é aberta de novo, se ninguém mudou aquele aluno | Antes ela se perdia, e a tela mandava tentar de novo sem adiantar |

## Ensaio do cadastro com 90 alunos (25/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| Y1 | Depois de **Anular ligação**, "Ligar a um plano" traz o plano, a data de início e o vencimento da ligação anulada, e diz que vieram dela. Só da última, por até **7 dias** e sem outra ligação feita depois. O desconto não vem | Em branco, a cobrança começava no dia do cadastro, e o vencimento mudava sem aviso. Depois de uma semana, a data antiga cobraria os meses do meio |
| Y2 | Com **Mãe, Pai ou Responsável legal**, a caixa "É responsável legal" vem marcada, à vista e desmarcável, na ficha e no aluno novo. Quem mexeu nela não vê a escolha mudar. Muda a Sprint 02, em que ela começava sempre desmarcada. Virou aluno fica como estava (P5) | A mãe cadastrada pela ficha não liberava o "Ativo", e a tela não dizia por quê. É a conta que a planilha já fazia |
| Y3 | E-mail de duas pessoas na planilha: a linha diz de quem é o parentesco que fica. Só aviso | Quem fica na ficha é uma pessoa, e o parentesco gravado é o da outra |
| Y4 | Nome **todo** em maiúsculas, ou todo em minúsculas, entra na importação com as iniciais maiúsculas. Nome misto não muda, nem o de quem já está cadastrado | Ele vai para a chamada e para o certificado. **Custo:** sigla e nome estrangeiro podem pedir acerto na ficha |
| Y5 | Turma de todas as idades com idade marcada mostra só a idade | "Todas as idades, 5 a 12 anos" se contradiz |
| Y6 | "Mestre", na saudação, só para o dono. Muda o design v2 | No Jiu-Jitsu, professor nem sempre é mestre |
| Y7 | Telefone daqui aparece sem o +55 em todas as telas. O número gravado não muda, nem ao salvar a ficha, e os links também não | A mesma lista misturava os dois formatos |

## Ensaio da primeira semana: mestre e professores (25/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| W1 | "Pronto para avaliação" nunca é o aviso do destaque nem entra em "mais N avisos": tem uma frase própria na Visão geral e uma linha só em Ações. O contador do menu também não soma; o de Todos, em Ações, soma | Eram 56 no primeiro dia, e o mestre deixava de olhar os outros |
| W2 | Aviso desligado em Prazos e mensagens some na hora, também o já aberto, e volta ao religar | O banco só deixava de abrir novos. O corte é na leitura, e nada é apagado |
| W3 | Aula de hoje que acabou sem chamada vem antes de qualquer aviso e da próxima aula. O professor vê só as dele, e também as de outro dia ainda no prazo dele (72 horas desde a Sprint 19b), com a data. A regra S2 continua na frente. Muda a ordem da Sprint 08 | A frase só aparecia para quem não tinha aviso nenhum |
| W4 | A aula de quem vê vem antes das outras, também para o dono e o administrador que dão aula. A de outro professor leva o nome dele | O botão do dono abria a chamada de outro, sem dizer de quem era |
| W5 | O aviso de sumiço diz quando a turma do aluno tem aula sem chamada no período, por até 30 dias | Quem treinou recebeu "sentimos sua falta" |
| W6 | A busca de Alunos acha pelo nome e pelo telefone do responsável, para os quatro papéis, que já o veem na ficha. Telefone, só com 8 dígitos ou mais | Número curto pode ser a matrícula |
| W7 | **Para completar** inclui o menor sem responsável legal, em qualquer status menos cancelado. O administrador também vê. Muda a S9, que era só o Ativo | Uma criança treinou sem a academia ter para quem ligar. **Custo:** a experimental que não voltou fica na lista até ser arquivada ou cancelada |
| W8 | Novo aluno avisa também com o mesmo nascimento e o mesmo telefone ou e-mail do aluno. Avisa e deixa seguir | O adulto não tem responsável, e só o nome contava |
| W9 | Ao fechar, se quem fecha tem ficha de professor e a aula está no nome de outro, a tela pergunta quem deu a aula. Vale também para o dono. Nunca troca sozinha | A aula do substituto ficava no nome errado |
| W10 | A opção de certificado de grau continua desligada, e a tela diz com quem pedir | É a D-S6-2. Só faltava dizer |
| W11 | **Quem parou e ainda deve:** no mês, um cartão lista afastado, inativo, cancelado e arquivado com mensalidade em aberto. O administrador também vê. Nada é cancelado sozinho | Três pessoas saíram no ensaio, e a cobrança só apareceu para quem abriu a ficha |
| W12 | Trocar um plano que ainda não começou são dois passos guiados: anular e ligar o novo, com o mesmo início e vencimento. O desconto se escolhe de novo | A tela sugeria uma data que ela mesma recusava. **Custo:** quem para no meio deixa o aluno sem plano, e a tela avisa |
| W13 | A prévia de gerar mensalidades mostra os nomes: até 10 à vista, e mais que isso em "Ver nomes" | "1 mensalidade será gerada", sem dizer de quem |
| W14 | No portal, a mensalidade cancelada some quando há outra valendo no mês, e quem tem mais de um filho vê o total em aberto deles | A mãe lia o mesmo mês duas vezes, e somava de cabeça |
| W15 | Depois de criar a conta: "Agora, abra o seu e-mail", igual para quem já tinha conta | A tela não dizia o próximo passo, e não pode revelar quem tem conta |
| W16 | Criar conta e Esqueci minha senha levam **2 segundos ou pouco mais** para todos | O tempo dizia quem tem conta. **Custo:** a espera. Se o e-mail demorar mais que isso, a resposta sai aos 4 segundos |
| W17 | Link de confirmar o e-mail já usado, com uma conta aberta no aparelho: uma tela diz qual é ela, com Continuar e Sair | Seguir calado deixava a pessoa na conta de outra da casa |
| W18 | Ligação anulada com o motivo "Troca de plano…" não traz o plano de volta. Muda a Y1 | Quem parava a troca no meio a desfazia sem ver. Quem escreve outro motivo continua com o plano escolhido: o banco só guarda o motivo |
| W19 | A chamada esquecida de hoje, quando é uma só e sem dúvida, abre direto do destaque | Eram dois passos, e a lista abria em outra aula |

## Sprint 19 — O dinheiro do dia e os dias sem aula (25/12/2026, T1 a T6 aprovadas pelo fundador: "Aprovo com todas")
| # | Decisão |
|---|---|
| T1 | O Caixa é de quem já vê o Financeiro: dono, administrador e financeiro |
| T2 | O recibo é texto, para copiar ou mandar pelo WhatsApp. O PDF fica para depois do piloto |
| T3 | Na matrícula e ao ligar o plano, "Mês que vem" vem marcado. O mestre confirma na conversa |
| T4 | Dia sem aula não conta nos "7 dias sem treinar" (19b) |
| T5 | O professor vê quem vem para a aula experimental: só o nome e a idade, na chamada daquele dia (19b) |
| T6 | O prazo do professor para a chamada passa de 48 para 72 horas (19b) |

### 19a: escolhas tomadas na construção (26/12/2026, **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| T7 | O estorno sai do total do dia em que o dinheiro entrou, mesmo feito depois. Ele aparece nos dois dias, e a tela diz qual total mudou | É a conta que bate com os pagamentos. **Custo:** um dia já fechado pode mudar, e quem devolve em dinheiro precisa lembrar da saída da gaveta |
| T8 | A semana do Caixa começa na segunda-feira e vai até hoje | É como a academia fala da semana |
| T9 | Quem vê o Caixa baixa a planilha dele. O app não anota quem baixou | Anotar pede mudar o banco. São os mesmos dados da tela, sem telefone, e-mail nem motivo do estorno |
| T10 | O recibo diz o que falta **agora**, e não no dia do pagamento, e "Recebido por" é quem registrou. O administrador também tira recibo | É o que a família precisa saber. O app não sabe quem pegou o dinheiro na mão |
| T11 | "Não quer mensagens" tira o Abrir WhatsApp do lembrete e do recibo. O Copiar continua | É a regra dos avisos |
| T12 | O texto de Vence em breve é fixo. O que o dono edita em Prazos e mensagens continua só para as vencidas | Um modelo a mais pede mudar o banco. Dá para mudar o texto no próprio WhatsApp |
| T13 | Vence em breve mostra também quem parou de treinar e ainda deve, com a situação ao lado do nome | A dívida continua. Quem cobra decide se avisa |
| T14 | "Este mês" começa hoje e cobra o mês inteiro. Ele não aparece se o plano de antes acabou neste mês | O mês é do plano de antes, e o banco só gera uma mensalidade por mês |
| T15 | O menu do app não sai mais no papel, em tela nenhuma | No ensaio, a folha impressa vinha com o menu e o mascote |
| T16 | Ao refazer uma ligação anulada, a tela não pergunta "Este mês" ou "Mês que vem": fica a data de lá (Y1). Embaixo da data, ela diz o primeiro mês cobrado, o valor e o vencimento | Quando o plano de antes já acabou, a data sugerida é hoje, e isso cobra este mês. Assim ninguém cobra sem ver |

Os textos do Caixa e do guia do financeiro seguem a PG1: o aluno paga a academia, e a equipe dá baixa.

## Quem pede para ver os próprios dados (25/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| L1 | Quem opera o banco tira a lista, a pedido da academia (`supabase/production/06_subject_access.sql`). Sem botão no app | É raro, e os termos do portal já prometem. O botão para o dono fica para depois |
| L2 | A lista traz **tudo**, inclusive as observações da equipe e o histórico, e marca o que é de outra pessoa e o texto livre. Quem tira, antes de entregar, é a academia. **Uma exceção:** as entradas, o aparelho e o endereço de internet (IP) do responsável não saem na lista do aluno, só na dele | Esconder seria decidir no lugar do advogado: é ele quem diz se as observações entram. As entradas são da pessoa, e não da academia. **Custo:** quem pede os do filho e os próprios recebe duas listas, e a dele ainda passa pela academia. O advogado diz quem responde por esse dado: ela ou a BeltFlow |
| L3 | De quem já foi responsável sai só o nome. Os dados dele são de outro pedido | É outra pessoa |
| L4 | Entra também o interessado que deixou o mesmo telefone ou e-mail, marcado para conferir. Se a pessoa pode ter outra ficha (a de uma importação desfeita, ou a de responsável), a lista não junta: diz com que número rodar de novo | O banco não liga uma coisa à outra. **Custo:** pode ser outra pessoa da família |
| L5 | A lista vai para a academia por uma pasta **nova** do Google Drive, Restrita e só com o e-mail do dono. A pasta é apagada depois da entrega, e a lista sai também do computador | A pasta do cadastro inicial é apagada antes de o portal abrir. **Custo:** o Drive ganha mais um uso, que o termo do piloto e o inventário já dizem |
| L6 | O roteiro usa 15 dias, contados do pedido da pessoa à academia | É o prazo do art. 19, II, da LGPD. O advogado confirma |
| L7 | **Quem pede para sair some também dos outros textos da academia** (passo 8 de `supabase/production/03_erase_student.sql`). Onde há tela, a academia corrige e mantém o resto da frase. Onde não há, como a observação, o pagamento ou a graduação de outro aluno, saem todos os textos daquele registro, e não só o nome | Nos registros que não mudam, o banco só deixa tirar o texto inteiro; nos outros, reescrever a frase à mão no SQL é fácil de errar. **Custo:** a academia pode perder uma observação ou uma justificativa de outro aluno. Por isso o roteiro manda anotar de novo antes, sem o nome |

## WhatsApp automático: em stand-by (24/12/2026)
O fundador quer recados e lembretes de mensalidade saindo pelo WhatsApp, e pediu para deixar parado enquanto resolve por conta própria. Nada foi construído. Pesquisa, comparação e desenho em `docs/WHATSAPP_STANDBY.md`. Até ele retomar, continua valendo a D-S8-4: nenhuma mensagem sai sem a pessoa apertar enviar.

## Conferência da cópia da nuvem (24/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| K1 | A cópia da nuvem é conferida num **banco descartável**, que some sozinho (`scripts/verify-backup.mjs`), e o `restore-local` a recusa | O banco local é o que os testes e as IAs usam. Antes, os dados reais ficavam nele até alguém lembrar do `db:reset`, também quando a conferência falhava |
| K2 | O esquema da conferência vem da **própria cópia** (`schema.sql`), e não das migrations | Não depende da versão do repositório nem da versão do Auth deste computador, e leva junto o que alguém tiver mudado à mão na nuvem. **Custo:** não ensaia o caminho de um projeto novo, que é migrations e depois dados |
| K3 | Cópia que não diz de onde veio vale como real: não entra no banco local | Só as locais de antes de 24/12/2026 não dizem. São de dados fictícios, e refazer leva segundos |
| K4 | A cópia da nuvem fica em `beltflow-copias`, na pasta do usuário, e não mais em `backups/`. O script recusa a pasta do projeto e a do OneDrive | As IAs trabalham na pasta do projeto, e neste computador Documentos, Imagens e Área de Trabalho são do OneDrive: os dados reais iriam para a internet. O `backup-local`, só de dados fictícios, continua em `backups/` |
| K5 | (25/12/2026) **A chave de produção segue a regra da K4.** O arquivo dela nasce em `beltflow-copias`, e o `cloud:preflight` não aceita outro lugar; se ele esteve na pasta do projeto ou no OneDrive, as chaves são trocadas; só o fundador roda os passos que o leem; e o último passo do dia da subida o apaga. A planilha e as fotos que o mestre mandar também ficam ali, em `cadastro`, e saem no prazo de 7 dias | O roteiro criava o arquivo na pasta do projeto, onde as IAs trabalham, e nenhum passo o apagava. Com essa chave, alguém entra como qualquer pessoa e abre todas as fotos. **Custo:** se o arquivo fizer falta depois, é refazer pela seção 1 do roteiro |

## Testes do GitHub dentro da cota (25/12/2026, técnicas, tomadas sem o fundador)
O teto de gasto é dele: `docs/FOUNDER_CHECKLIST.md`, item 8c.

| # | Decisão | Por quê |
|---|---|---|
| Q1 | Quem decide o que roda é um script testado (`scripts/ci-plan.mjs`), pela visibilidade que vem no evento do GitHub. Público, roda tudo, como antes | Muda sozinho no dia em que o repositório ficar privado, e volta sozinho se ele voltar a ser público |
| Q2 | Os dois checks obrigatórios sempre começam e terminam: o que se pula são os passos de dentro | O GitHub deixa o check do workflow pulado esperando para sempre, e conta o trabalho pulado como aprovado |
| Q3 | Documento que um teste lê conta como código, e a lista do Security Advisor conta como banco. Um teste cobra a regra de cada um que o código cita pelo caminho inteiro, em `docs/` ou `brand/` | Sem isso, um PR "só de documento" passaria verde e quebraria o seguinte. **O que esse teste não vê:** `.md` fora dessas pastas (o `CLAUDE.md`, por exemplo), caminho montado com variável e a pasta `docs` ou `brand` lida inteira. Nesses casos, a regra é posta à mão |
| Q4 | A versão do Supabase (`package-lock.json`) também faz o banco ser testado, além de `supabase/`, `scripts/` e do próprio workflow | Trocar a versão muda o banco que os testes sobem |
| Q5 | Depois do merge no `develop`, só não repete se o que entrou é, arquivo por arquivo, o que o PR testou contra o `develop`, e se as duas rodadas de antes passaram. O destino do PR fica no nome da rodada | É o que prova que nada novo entrou. Trocar o destino de um PR não roda os testes de novo. **Custo:** dois merges em cima da hora um do outro podem rodar tudo de novo |
| Q6 | No `main`, a rodada depois do merge continua completa | É o que está no ar. Custa de 18 a 32 minutos por publicação |
| Q7 | O Tailwind lê só `src/`, e não mais o repositório inteiro (`src/app/globals.css`) | Um texto como `bg-[url(...)]` num documento derrubava a montagem do app, e o PR só de documento não a roda. Saíram do CSS nove classes que nenhuma tela usa; o resto ficou igual |

## Publicar com a academia usando (25/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| V1 | O banco novo tem de servir à versão que está no ar. O CI confere: **barra** no PR para o `main` e só avisa nos outros. Exceção, só escrita, com o motivo, e apagada no primeiro PR depois da publicação: o teste cobra | O banco vai antes do app, e nesses minutos todos usam a versão antiga com ele. Quem está com a tela aberta ainda pode ficar nela até ela completar 7 dias de criada, e voltar atrás também volta para ela |
| V2 | Mudança que quebra a versão antiga sai em duas publicações, com 7 dias entre elas: primeiro acrescenta, depois tira o velho | Sete dias é a idade máxima da Skew Protection (passo 4.2b do roteiro), contada da criação da versão, e não da troca. **Custo:** na primeira correção do piloto (subida em 05/02, aula em 15/02) ela já terá vencido, e a tela aberta pode falhar até recarregar. **Alternativa:** aumentar a idade na Vercel, e esta espera junto |
| V3 | Valor novo numa lista e segundo vínculo entre duas tabelas não barram: o teste manda conferir. Vínculo que some, troca de nome ou vira um para um **barra** | Os dois primeiros só quebram se a versão antiga ler aquilo, e o arquivo de tipos não diz se lê. O vínculo perdido é como a coluna perdida: quebra quem o usa |
| V4 | A migration da correção urgente leva um número entre o da última da produção e o da primeira pendente do `develop`, e sai com um teste pgTAP. No mesmo dia, a correção vai também para dentro da pendente que refaz a mesma função. Na produção, `--include-all` nunca | Ensaiado em 25/12/2026: com o número depois, o CLI recusa a do `develop`, e o `--include-all` roda a antiga por cima da correção, sem o CI perceber. E a pendente que refaz a função apaga a correção na publicação seguinte: só o teste pgTAP acusa |

## Os dias da academia no banco (26/12/2026, Sprint 19b, tomadas sem o fundador; **a confirmar**)
T1 a T6 já estão aprovadas (`docs/sprints/SPRINT_19_PLAN.md`). Estas são as que faltavam para construir.

| # | Decisão | Por quê |
|---|---|---|
| Z1 | O dia só sai do prazo quando **todas** as turmas do aluno estão sem aula. Quem não tem turma só para com a academia toda | Com uma turma funcionando, ele podia ter ido |
| Z2 | Chamada aberta ou fechada num dia sem aula vale mais que o registro: o dia volta a contar para aquela turma. Dá para abrir uma chamada nesse dia | A aula aconteceu, e nada dela pode sumir |
| Z3 | Registrar um recesso depois fecha os avisos que não cabem mais e devolve "Possível abandono" para "Sem treinar" | No ensaio, 15 de 16 "sumidos" tinham perdido uma aula só |
| Z4 | Depois da ausência combinada, o prazo começa do último dia fora, e não da última presença | Senão o aviso apareceria no dia seguinte à volta |
| Z5 | O motivo do dia sem aula é só da equipe. A família vê de quando a quando não há aula | O motivo pode falar de alguém |
| Z6 | A ficha arquivada sem presença nem pagamento só sai de Novas matrículas e das saídas se foi arquivada em **até 7 dias depois do cadastro** (mudou na revisão de 26/12; antes, valia a qualquer tempo) | Repetida e engano se percebem logo. Quem se matriculou, nunca veio e foi arquivado depois é saída de verdade, e o mês em que contou não pode mudar sozinho |
| Z7 | A experimental sem turma escolhida não aparece para o professor | Não dá para saber em qual chamada mostrar. A tela de Interessados deve pedir a turma |
| Z8 | A experimental aparece de hoje a 3 dias atrás | É o prazo da chamada. O professor não precisa de mais |

## Os dias da academia nas telas (26/12/2026, Sprint 19b, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| Z9 | A tela pergunta quando o aluno **volta**, e guarda a véspera como último dia fora | É assim que a pessoa avisa: "volto dia 6" |
| Z10 | A ausência combinada também se registra no aviso de sumiço, em **Mais → Avisou quando volta** | O aviso costuma ser a hora em que a pessoa responde. **Custo:** está no menu, e não à vista |
| Z11 | Abrir chamada num dia sem aula pede um segundo toque, **Abrir mesmo assim**, que vale só para aquela turma e aquele dia. Se não der para conferir, a chamada abre | A chamada não pode parar por causa do aviso |
| Z12 | O recado do Mural vem escrito, sem o motivo, e vale até o último dia sem aula. Nada é publicado sozinho, e o que já passou não oferece recado | O motivo é só da equipe (Z5) |
| Z13 | **Sua semana** são os últimos 7 dias, com hoje, e os 7 antes deles, e não de segunda a domingo | A conversa pode cair em qualquer dia |
| Z14 | O professor vê só as aulas que ele deu. Em "Faltaram a todas", quem levou falta numa aula dele. Sem o cadastro ligado ao acesso, a tela diz o que falta | O substituto conta para quem deu a aula |
| Z15 | Quem tem ausência combinada fica no fim de "Faltaram a todas", marcado e sem o botão do WhatsApp | Ele já avisou |
| Z16 | Duas mensagens novas do app: "Ainda não vieram" e "Faltaram a todas". Mudam no próprio WhatsApp, antes de enviar, e não entram em Prazos e mensagens | O banco só guarda modelo de aviso. **Custo:** o dono não troca o texto padrão. O advogado ainda não leu as duas |
| Z17 | Escrever para quem não veio, ou para quem faltou a todas, não fica registrado como contato | Essas listas não são avisos, e o registro é do aviso |
| Z18 | Com a conta errada, o convite não mostra termos nem **Aceitar convite**, só a saída | O banco recusaria o aceite |
| Z19 | Aula experimental sem turma não é mais agendada. A turma de interesse já vem escolhida | Sem ela, o professor não vê quem vem (Z7) |
| Z20 | O telefone da academia aparece no portal só com mensalidade em aberto. O WhatsApp, só se for celular com DDD do Brasil | No fixo, o botão abriria uma conversa que não existe |

## Pagamentos: professor que dá baixa (Sprint 19c)
Pedido do fundador em 26/12/2026: "dono, financeiro e também os professores que o dono liberar". Muda a D-S5-5, em que o professor não vê dinheiro nenhum. PG1 a PG3 são dele, na seção abaixo. As outras foram tomadas ao construir o banco (até PG10) e as telas (de PG11 em diante), sem ele; **a confirmar**:

| # | Decisão | Por quê |
|---|---|---|
| PG4 | A busca que serve para mais de 10 alunos não mostra nenhum e pede o sobrenome | Mostrar os dez primeiros deixaria montar a lista de quem deve, de pedaço em pedaço |
| PG5 | A busca vale pelo começo da palavra e tem limite de 120 por hora, por professor | Dá mais de uma por minuto na troca de turma. **Custo:** "ana" não acha "Mariana" |
| PG6 | O professor não dá baixa na própria mensalidade nem na de filho dele | É a regra da graduação e do certificado. Quem faz é o dono ou o financeiro |
| PG7 | "Recebi hoje" é pela data do pagamento, e não pela hora do registro | É a conta do Caixa: os dois batem |
| PG8 | Desligada a marca, ele deixa de ver também o que já tinha recebido | Desligado é sem valor nenhum. O dono vê no Caixa |
| PG9 | Quem saiu e ainda deve aparece na busca | É de quem mais se recebe atrasado |
| PG10 | O administrador continua sem registrar | Já era assim, e o pedido não fala dele |
| PG11 | A forma de pagamento não vem marcada: o professor escolhe | É ela que faz o acerto do dia bater. Com Pix já marcado, o dinheiro vivo sairia como Pix |
| PG12 | A conferência fica na mesma tela, em cima do botão, que diz o valor. Não há um segundo "Confirmar" | A frase repete nome, mês, valor, forma e dia. Com mais um passo, seriam 7 toques. **Custo:** um toque a menos para se arrepender |
| PG13 | O recibo do professor não diz quanto falta da mensalidade | A função dele não devolve. A tela diz a ele, logo depois de registrar uma parte |
| PG14 | Em "Recebi hoje", dois alunos com o mesmo nome completo: o recibo só se copia | O recibo de um não pode ir para a conversa do outro |
| PG15 | Dono e financeiro não têm "Receber" | O Financeiro já faz isso e mostra mais |
| PG16 | O selo "Registra pagamentos" na lista da equipe aparece para todos. Ligar e desligar, só para o dono | Todos sabem a quem se pode pagar |
| PG17 | Desligada a marca com a tela aberta, ela apaga os valores, avisa e mostra "Voltar ao início" | Voltar sozinha esconderia o aviso |
| PG18 | Pagamento sem resposta trava a busca: só o mesmo envio sai de novo. "Ver em Recebi hoje" fica à mão | Registrar de novo por outro caminho entraria em dobro |
| PG19 | No Caixa, o total por pessoa separa as formas e só aparece com mais de uma pessoa | É a conta do acerto: quanto cada um entrega em dinheiro |

**Depois da revisão de segurança (26/12/2026), também a confirmar:**

| # | Decisão | Por quê |
|---|---|---|
| PG20 | A busca são dois pedidos: o primeiro conta e dá uma senha de 2 minutos; o segundo mostra. Toda busca conta, também a que não acha. A de número 120 vai para o Histórico, sem o que foi procurado | Num pedido só, quem soubesse mexer na API fazia a resposta falhar, via o dado no erro e a busca não contava. **Custo:** uma ida a mais ao servidor |
| PG21 | O professor não troca o e-mail da própria ficha nem da de filho dele. Nem o e-mail da conta, enquanto a ficha só for reconhecida por ele. O dono e o administrador trocam o da ficha | Ele trocava, dava baixa na própria mensalidade e devolvia o e-mail. Vale também para a faixa e o certificado |
| PG22 | Quem muda o próprio nome aparece no Histórico, com o nome de antes e o novo, em toda academia em que está ou já esteve na equipe | O Caixa continua mostrando o nome de quem saiu. Na exclusão dos dados da pessoa, essas linhas saem |
| PG23 | O Financeiro mostra o papel junto do nome. Com dois nomes iguais na equipe, mostra também o e-mail da conta dos dois | O nome cada um escolhe; o papel e o e-mail, não. **Custo:** nesse caso, o financeiro vê o e-mail do colega |
| PG24 | Quem saiu da equipe continua com nome no Financeiro, com "saiu da equipe" | O dono precisa saber com quem acertar. A PG8 continua: quem saiu não vê mais nada |
| PG25 | Logo depois de registrar, a tela diz quanto falta pelo banco. A leitura vale por uma hora | Outra pessoa pode ter recebido uma parte com a tela aberta |
| PG26 | Tela aberta de um dia para o outro: ela se atualiza na volta, e o envio com o dia de ontem é recusado. O envio que ficou sem resposta sai de novo com a data de antes | "Hoje" gravava com a data de ontem. O repetido é o mesmo pagamento, e não um novo |
| PG27 | O Caixa de hoje avisa o que foi registrado hoje com data de outro dia, com o link para cada dia | Já somava no dia certo, mas quem só olha hoje não via |

## Pagamentos (26/12/2026, **decisão do fundador**)
| # | Decisão | O que muda |
|---|---|---|
| PG1 | **A BeltFlow não é meio de pagamento dos alunos.** O dinheiro vai direto para a academia, e a equipe dela dá baixa no app | Sai de cogitação o pagamento de aluno pelo portal. O app não guarda chave Pix para cobrar nem repassa dinheiro |
| PG2 | **A assinatura das academias será cobrada pela Stripe** (Sprint 09b, depois do piloto). Fecha a D-S9-10 | Conta da Stripe só da BeltFlow, criada pelo fundador. A Stripe entra na lista de suboperadores do contrato. **Conferido em 26/12/2026 na documentação dela:** conta brasileira aceita Pix avulso. **Corrigido no mesmo dia:** a documentação não confirma nem exclui o Pix Automático para conta brasileira; só o painel da conta responde (`docs/sprints/SPRINT_21_PLAN.md`). Assinatura que se renova sozinha é no cartão; no Pix, a academia paga cada mês. Taxas a conferir na contratação |
| PG0 | **Personalização do aplicativo: R$ 100, uma vez só,** no plano de R$ 79,90. Grátis nos de R$ 149,90 e R$ 299,90. Quem não quer pagar usa o ícone e o nome da BeltFlow, com os mesmos avisos | Primeira fatura de R$ 179,90 e as outras de R$ 79,90. Pede cobrança avulsa na assinatura (Sprint 20) |
| PG3 | **Quem dá baixa:** o dono, o financeiro **e os professores que o dono liberar** | Muda a regra da Sprint 05 só para o professor liberado. Entra na Sprint 19c: ele registra e vê o que ele mesmo recebeu, sem totais, caixa nem estorno |

## Sprint 20a: o aplicativo da academia (26/12/2026, tomadas sem o fundador; **a confirmar**)
A1 a A9 estão no plano (`docs/sprints/SPRINT_20_PLAN.md`). Contrato com as fontes: `docs/sprints/sprint-20/CONTRACT.md`.

| # | Decisão | Por quê |
|---|---|---|
| A10 | **No iPhone, um aplicativo só para aluno e equipe. No Android, o mesmo ícone por dois links:** o do aluno, em tela cheia no portal, e o da equipe, em tela cheia no painel | No Android, um aplicativo que cobrisse o site inteiro impediria o da segunda academia. **Custo:** quem é da equipe e instala pelo link do aluno vê uma barra fina com o endereço no painel; o aluno a vê só ao entrar e na conta. **Alternativa:** um endereço por academia, quando houver domínio |
| A11 | O manifest geral da BeltFlow deixa de ser instalável no Chrome. Instala-se sempre o de uma academia, mesmo com o ícone da BeltFlow | O geral cobriria os de todas. Quem já o instalou continua com ele |
| A12 | A versão publicada continua valendo enquanto a nova espera o dono, e mudar algo já enviado desfaz o pedido. O dono aprova a versão que viu | Sem isso, mexer na cor tiraria o ícone do ar, ou o dono aprovaria outra coisa |
| A13 | O visitante sem conta passa a executar uma segunda função no banco, `public_app`: só o nome da academia, os nomes do aplicativo, a cor e o ícone. Vale para academia ativa, com ou sem site | É o que a página "Baixe o aplicativo" mostra. **Custo:** quem adivinha o endereço descobre que a academia usa a BeltFlow, mesmo sem site publicado |
| A14 | A tela "Sem internet" só é ligada por quem abre o aplicativo instalado, e nada fica guardado no aparelho | ADR-0003. Quem nunca instalou continua como estava. **Limite:** no Android e no computador, o aplicativo e o navegador são o mesmo Chrome, então depois de instalado uma aba comum sem internet também a mostra, no lugar da tela do Chrome. O service worker não tem como saber qual dos dois pediu a página. No iPhone, só o aplicativo |
| A15 | O iPhone avisa na página do link de e-mail: termine aqui, volte ao aplicativo e entre com a senha | O link abre no Safari, e o aplicativo tem sessão separada |
| A16 | A BeltFlow pode voltar a academia ao ícone da BeltFlow sem o dono; para pôr de novo o dela, o dono aprova | É o caso de quem não quer pagar (PG0) ou de um ícone com problema |
| A17 | A página "Aplicativo da academia" é do dono e do administrador, que já convidam para o portal. Aprovar é só do dono | O professor não convida hoje (D-S7-4) |

**Migration futura:** quem repetir `revoke execute on all functions in schema public from public, anon` devolve ao `anon` a `public_site(text)` **e a `public_app(text)`**. O teste 01 falha se uma sumir.

## Data do piloto, meta mais cedo (26/12/2026)
**Decisão do fundador:** "15 de fevereiro é muito tempo (...) quero botar lá para rodar o mais rápido possível". Troca as datas de 24/12/2026. As decisões antigas que citam 05/02, 15/02 ou 22/02 (D-S15-1, S7 e V2, por exemplo) continuam valendo, com 08/01, 18/01 e 25/01 no lugar.

| # | Decisão | Por quê |
|---|---|---|
| PC0 | **Do fundador:** subida em 08/01/2027 e primeiro dia em 18/01/2027, com 15/02 como limite. Depende do domínio até 29/12, da conversa com o mestre até 08/01 e do termo assinado até 11/01; se um atrasar, a data anda uma semana. A Sprint 20 não atrasa o primeiro dia: se não estiver pronta, entra na semana seguinte. Ele paga o Supabase, a Vercel e o domínio | Começar o mais rápido possível |

**Tomadas para caber na data; a confirmar:**

| # | Decisão | Por quê |
|---|---|---|
| PC1 | O dia da subida usa só dados fictícios. A academia do mestre nasce depois, com o termo assinado e o repositório privado | O termo pode chegar três dias depois da subida, e o e-mail do mestre já é dado real |
| PC2 | GitHub Pro e repositório privado em 11/01, e não antes da subida | Público, os testes são de graça, e a publicação roda a suíte inteira. **Custo:** sobra uma semana, já depois da subida, para ver se os testes funcionam no privado |
| PC3 | Se a data andar, 08/02 fica de fora: de 01/02 vai para 15/02 | É a semana do Carnaval |
| PC4 | Entre a subida e a primeira aula só entram textos do advogado e correções | Novidade nesses dias não teria tempo de teste |
| PC5 | O pedido ao advogado vai em duas partes: até 07/01, o que trava o primeiro aluno; até 15/01, os textos do portal | São 8 dias úteis com o Ano-Novo no meio, e o portal pode abrir depois |

## Avisos no celular e recado para o aluno (26/12/2026, Sprints 20b e 20c)
Tomadas ao construir o banco e o envio, sem o fundador; **a confirmar**. Contrato: `docs/sprints/sprint-20/CONTRACT_20B.md`. Mudam a D-S8-4 (nenhuma mensagem sai sem a pessoa apertar enviar) só para estes avisos, e a PG4 só para a lista de quem atrasou, como ele pediu. O WhatsApp continua com um toque.

| # | Decisão | Por quê |
|---|---|---|
| A20 | O aviso de atraso para o **aluno**, quando a academia liga, sai do 3º ao 7º dia, e uma vez por mensalidade | Quem dá baixa é avisado no 1º dia e tem dois para registrar. Evita cobrar quem já pagou |
| A21 | O aviso de quem atrasou conta só os **atrasos novos**, no máximo um por dia. Dívida com mais de 7 dias não avisa de novo | A mesma conta todo dia viraria ruído, e a pessoa desligaria. A lista mostra todos |
| A22 | Os avisos saem até **19h30**, e o que não chegou até as 20h é descartado | Sem isso, um celular religado de madrugada apitaria. **Custo:** quem ficou sem internet o dia todo só vê no aplicativo |
| A23 | Aceito em um dos aparelhos da pessoa, não tenta de novo nos outros. Sem resposta do serviço, também não | Entre faltar num aparelho e chegar em dobro, melhor faltar |
| A24 | O aparelho vale enquanto existir a sessão que o ligou | Sair da conta, trocar a senha ou encerrar a sessão desliga, mesmo se o celular não avisar. Ao entrar de novo, a pessoa liga outra vez |
| A25 | Até 5 aparelhos por pessoa em cada academia. O sexto toma o lugar do mais antigo | Limite sem mensagem de erro para quem troca de celular |
| A26 | Cifra e assinatura feitas com o crypto do Node, **sem biblioteca** | São cerca de 150 linhas, conferidas byte a byte com o exemplo da norma. A `web-push` (MPL-2.0) faria o mesmo com cinco dependências a mais para vigiar |
| A27 | Quem chama o envio é o **pg_cron com pg_net**, a cada 5 minutos, e não a Vercel | No plano gratuito a Vercel só roda uma vez por dia, e nas prévias não roda. O do Supabase vale nos dois planos |
| A28 | E-mail de reserva: **40 por dia**, no e-mail confirmado da conta | Os 100 do Resend gratuito são também os do cadastro e da senha. Com o Resend Pro, é só mudar o número |
| A29 | "Parar de receber" abre uma página com um botão. O botão do próprio programa de e-mail desliga direto | Antivírus abrem os links sozinhos, e desligariam por engano |
| A30 | Recado para o aluno: até 500 letras, 5 por aluno por dia, com o **nome de quem escreveu** | É pessoal, e a família precisa saber quem falou. No Mural o autor continua sem aparecer |
| A31 | O professor retira só o recado que ele mesmo escreveu; dono e administrador, qualquer um | Um não apaga o que o outro disse |
| A32 | Sem ninguém no portal para ler, o recado não é aceito | Dizer "enviado" sem ninguém ler seria pior |
| A33 | O registro dos avisos sai em 60 dias, sem o texto e sem o endereço do aparelho | Serve para não repetir e para investigar uma reclamação |
| A34 | O administrador configura os avisos, mas não recebe o de atraso nem chama a lista | Ele não dá baixa (PG10) e já lê o Financeiro |
| A35 | **O professor que você liberou para dar baixa passa a ver, de uma vez, todos os alunos que atrasaram:** o nome, o mês, quanto falta e o WhatsApp. Antes, ele procurava um aluno por vez e não conseguia montar essa lista | Foi o seu pedido: ele recebe o aviso e já manda a mensagem. **O que isso quer dizer:** ele fica sabendo quem deve na academia inteira, e não só nas turmas dele. Quem você não liberou continua sem ver nada, e tirar a marca fecha a lista na hora |

### Avisos e recado nas telas (26/12/2026, tomadas sem o fundador; **a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| A36 | O convite **Ligar os avisos** só aparece dentro do aplicativo instalado. "Agora não" vale para sempre naquele aparelho | Insistir a cada visita irrita. Quem muda de ideia acha **Avisos no celular** no fim do portal e em Minha conta |
| A37 | **Trocada pela A47.** A tela da pessoa mostrava e desligava **só o aparelho em que ela está**. Para os outros, a saída é trocar a senha, que encerra as outras sessões | O banco não devolve a lista de aparelhos a ninguém, nem ao dono deles. **Custo:** falta a lista que você pediu. Pede uma função nova no banco, pequena |
| A38 | **Quem atrasou** tem um cartão por aluno. Com um mês, vale o texto que a academia escreveu em Ações; com mais de um, um texto do app que lista todos | O texto da academia só tem lugar para um valor. **Custo:** com dois meses ou mais, o texto dela não é usado |
| A39 | Abrir o WhatsApp em **Quem atrasou** não fica registrado como contato nas Ações | É a regra da Z17: o registro é do aviso das Ações. **Custo:** o aviso de lá continua aberto |
| A40 | Ligar a **Mensalidade em atraso** pede um segundo toque, depois de ler o que acontece | Um toque sem querer cobraria famílias que já pagaram |
| A41 | "Quem recebe" conta **alunos**, e não pessoas. Um aluno conta se alguém que lê por ele recebe | A mãe de dois filhos apareceria duas vezes, e a pergunta do mestre é de quais alunos ele ainda precisa avisar por WhatsApp |
| A42 | O recado fica 7 dias no Início do portal, um cartão por filho. A marca **Novo** sai quando a página de recados é aberta, em cada aparelho. A equipe não vê se foi lido | O banco não guarda leitura. "Lido" para a equipe pediria tabela nova, e viraria cobrança de resposta |
| A43 | Tocar no aviso reaproveita a janela aberta só nas telas de leitura do portal e quando ela já está no lugar certo. Numa chamada ou num formulário, abre outra | Senão, a marca ou o texto por salvar se perderia |
| A44 | **Termos do portal, versão provisória 5.** Quem aceitou a anterior não é chamado de novo: o registro continua com a versão que ele leu | É como já era, e os avisos pedem o toque da própria pessoa. **Só o e-mail de reserva não pede toque nenhum:** pergunta para o advogado. Ninguém de verdade aceitou nenhuma versão ainda |
| A45 | **Entrar com outra conta no mesmo aparelho encerra a sessão da anterior naquele aparelho,** e os avisos dela param de chegar ali. A conta nova não é ligada sozinha | Sem o "Sair", a mãe continuaria recebendo no tablet os avisos do professor. Os outros aparelhos da pessoa anterior continuam |
| A46 | **Só lê um recado quem estava em "Quem vai ler" na hora do envio.** Decidido na revisão de 26/12. Quem ganha acesso depois não vê os antigos, e quem perde o vínculo deixa de ler | A tela mostra a lista antes de enviar, e ela tem de valer. **Custo:** o aluno que faz 18 anos não lê o que foi escrito para a mãe |
| A47 | **A pessoa vê os aparelhos dela** com um nome simples (iPhone, iPad, Android, Computador), desde quando, e desliga qualquer um de longe. Troca a A37 | Era o que você tinha pedido, e serve para o celular perdido. O endereço do aparelho continua sem sair do banco |
| A48 | **Quem atrasou** corta por aluno, e não por mensalidade: quem aparece vem com tudo o que deve | No meio de um aluno, a mensagem pronta diria um valor menor que o devido |
| A49 | O convite **Ligar os avisos** diz só o que a academia usa e a pessoa não desligou. Sem nada ligado, ou com a academia suspensa, ele não aparece | Prometer o que não chega faz a pessoa desistir dos avisos |

## Pacote de vendas (26/12/2026, Sprint 21, **decisões do fundador**: "Aprovo com todas")
| # | Decisão | Observação |
|---|---|---|
| VP1 | Tudo em todos os planos; o preço muda pelo número de alunos (até 50, 200 e 500) | É o que o app já faz. Substitui a lista de recursos por plano |
| VP2 | Passou do limite: avisa o dono e a BeltFlow, e nunca trava o cadastro | — |
| VP3 | A academia começa por uma conversa, e a equipe cria o acesso com 14 dias de teste | Sem cadastro automático no começo |
| VP4 | O dono aceita o contrato no primeiro acesso | Quem está no piloto continua com o termo assinado |
| VP5 | Cartão automático entra por último na 21c | Pode sair depois, sem travar a venda |
| VP6 | Atraso não suspende sozinho | Como hoje |
| VP7 | Quem pagou os R$ 100 e subiu de plano não recebe de volta | Se subir antes de pagar, a linha sai |
| VP8 | Personalizou depois da primeira fatura paga: entra na próxima | — |
| VP9 | Os três preços aparecem na página | — |
| VP10 | Os avisos de erro vão para o e-mail da BeltFlow, só na configuração da nuvem | Nunca no repositório |

### Tomadas na 21a, sem o fundador (**a confirmar**)
| # | Decisão | Por quê |
|---|---|---|
| VP11 | O mesmo erro manda um e-mail até o meio-dia e outro depois; o app inteiro, no máximo 20 por dia. O plano dizia um por hora | Com o banco fora, todas as telas falham juntas. Um por hora daria até 48 por dia e, com os 40 avisos, faltaria e-mail para senha e cadastro. **Custo:** dois erros diferentes podem dividir a mesma vaga (1 em 10), e o segundo só aparece no registro |
| VP12 | O aviso não passa pelo banco: quem segura a repetição é a chave de repetição do Resend | Precisa sair justamente com o banco fora |
| VP13 | Mensagem no Fale com a BeltFlow: um e-mail por academia e por hora, só com o endereço dela | Dez mensagens seguidas não enchem a caixa |
| VP14 | A 21b, a 21c e a 21d ficam fora do `develop` até a subida | O `develop` é o que vai ao ar em 08/01 |
| VP15 | Erro provocado de fora (formulário torto, de outro site ou de página antiga) e dado repetido não viram e-mail | Um robô gastaria as vagas dos erros de verdade. Continuam no registro |

### Textos da página de vendas (26/12/2026, **decisão do fundador**: "Confirmo os dois")
| # | Decisão | Observação |
|---|---|---|
| VP16 | "O teste é grátis e não pede cartão. Se não quiser continuar, é só avisar, e a gente encerra sem cobrar" | Vale também no contrato. Quem encerra é a equipe: o aviso precisa ser lido antes do fim do teste |
| VP17 | "Suporte prioritário: respondemos primeiro", no Belt Elite | Depende de gente: o app não põe a mensagem na frente |

## Domínio (28/12/2026, **decisão do fundador**: "quero beltflow.com.br")
| # | Decisão | Observação |
|---|---|---|
| DM1 | O domínio é o `beltflow.com.br`, e não o `beltflow.app.br` | Só pode ser pedido em 13/01/2027, na liberação do registro.br |
| DM2 | Tudo num endereço só: a página de vendas na entrada, **Entrar** e o app em `/app` | Como já está construído |
| DM3 | Até ele sair, o app fica no endereço da Vercel, e os e-mails de cadastro saem do Gmail da BeltFlow (**confirmado pelo fundador em 28/12: "Pode usar"**) | Só para o mestre e a equipe. O pacote do advogado diz que esses e-mails saem pela Resend: contar a ele que, no começo, saem pelo Google |
| DM4 | **Muda a DM1 e a DM3** (fundador, 28/12, à noite: "não quero esperar até 13/01"): o domínio é o **`beltflowjj.com.br`**, comprado por ele na Hostinger | O app nasce nele em 08/01, e os e-mails saem pelo Resend desde o começo, como diz o pacote do advogado. O Gmail vira plano reserva |
| DM5 | A loja de camisas fica num subdomínio, `loja.beltflowjj.com.br` | Pedido do fundador. O `beltflow.com.br`, em 13/01, é opcional e só levaria ao principal |
| DM6 | Página "em construção" em `beltflowjj.com.br` desde 29/12/2026, com o Beltinho animado, a ordem dor, solução e benefícios e o WhatsApp das conversas | Pedido e "Pode publicar" do fundador. Fica no GitHub Pages, de graça e fora do app, até a subida de 08/01 |
