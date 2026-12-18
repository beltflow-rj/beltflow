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
| D2 | Conta de escrita no GitHub | — | **Pendente**: a conta `telesouttax` tem só leitura em `vertionstack-art/beltflow` | Sem push até resolver |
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
| D-S2-7 | Foto do aluno já nesta sprint, privada e opcional | Deixar para depois | Ajuda o professor a reconhecer o aluno | Bucket privado, URL assinada curta, financeiro sem acesso |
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
| D-S3-4 | O professor corrige a chamada até 48 h depois da aula; depois disso, só dono ou admin, com auditoria | Sem limite, ou só no dia | Corrige esquecimentos sem deixar o registro aberto para sempre | Regra no banco, testada no pgTAP |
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
| Grau sem faixa; matrícula antes do nascimento | Recusados pelo banco. A matrícula no futuro é recusada na ação, no fuso da academia |
| "Responsável legal" ao vincular | Começa desmarcado: a pessoa precisa afirmar que quem está vinculando é responsável legal |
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
| Arredondamento da frequência | Para o inteiro mais próximo (199 presenças e 1 falta dão 100%) | Regra comum. Se 100% deve significar "nenhuma falta", basta arredondar para baixo |

### Decisões da revisão adversarial do banco da Sprint 03 (2026-12-18, para confirmação do fundador)
A revisão encontrou 1 achado médio e 5 baixos ou informativos. Todos foram corrigidos, e cada correção tem teste pgTAP que falhava antes dela.

| Tema | Decisão |
|---|---|
| Financeiro remontando a chamada pelo resumo (médio) | O financeiro só pede o resumo dos últimos 30 dias até hoje. Com o período livre, janelas de um dia (ou a diferença entre janelas que deslizam) remontavam a chamada dia a dia, o detalhe que a D-S3-10 esconde dele. Dono, admin e professor continuam escolhendo o período. **Confirmar:** isso estreita a D-S3-10 como implementada; a alternativa é uma função separada que devolva só o percentual |
| Troca do fuso da academia | A aula da grade vale pelo horário e pela data local. Mudar o fuso não cria uma segunda aula para um horário já aberto |
| Hora 24:00 | Recusada na grade e na aula extra. O tipo `time` aceita 24:00, que cairia no dia seguinte |
| Datas fora do razoável | Aula só com data finita, de 2000-01-01 até hoje. O período do resumo também precisa de datas finitas |
| Correção de quem saiu | Corrigir ou apagar uma marcação que já existe vale mesmo se o aluno saiu depois (cancelado, inativo ou arquivado). Marcação nova continua exigindo aluno elegível. Sem isso, uma falta errada ficaria presa na frequência |
| Avulso com falta | Recusado também por um CHECK na tabela, além da função |
| Aceito e documentado | Quem consulta o percentual de 30 dias todo dia ainda percebe as variações ao longo do tempo. É inerente a mostrar um percentual |
