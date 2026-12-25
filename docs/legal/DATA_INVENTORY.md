# Inventário de dados pessoais (LGPD) — BeltFlow

> **Para quem é este documento:** o fundador e o advogado (OAB) que vai escrever a política de privacidade, os termos de uso e o contrato entre a academia e a BeltFlow.
> **Como foi feito:** lendo o código do repositório (migrations, configuração do Supabase, camada de dados, ações do servidor e fluxo de login) e a documentação do projeto. Em 22/12/2026, as 59 tabelas que o banco tinha foram conferidas uma a uma, coluna por coluna, com as regras de leitura e as funções de cada uma. As três que vieram depois entraram aqui quando foram criadas, fora dessa conferência: `reported_baselines` (Sprint 12), `announcements` e `announcement_classes` (Sprint 14). A lista das 62 está na seção 4.17. O texto aponta a tabela, a função ou o arquivo para conferir. Caminhos relativos à raiz do repositório.
> **Por onde começar:** a seção 7 tem as decisões que esperam o advogado, em ordem de prioridade. As seções 2 e 3 dizem quem é quem. A seção 4 é o detalhe, para consulta.

---

## 1. Aviso

- **Isto não é parecer jurídico.** É um levantamento técnico do que o sistema guarda, onde, para quê e quem vê. As colunas "base legal" e "papéis" trazem **sugestões para o advogado avaliar**, sempre marcadas como "sugestão a validar". Quem decide é o advogado.
- **Estado em 24/12/2026**, branch `develop`. As Sprints 01 a 14 e a preparação da nuvem (10b-1) estão prontas no código. Falta a 10b-2, o dia em que a produção sobe para a nuvem.
- **Ainda não há dado real de aluno nem de academia.** O sistema roda no computador do fundador e, desde 24/12/2026, também num ambiente de teste na nuvem, os dois com dados inventados. A única conta de uma pessoa de verdade é a do próprio fundador, no ambiente de teste (seção 5). Dado real só entra depois de quatro condições: a conferência da produção passou, a cópia de segurança foi restaurada num teste, o repositório está privado e a exclusão a pedido do titular foi ensaiada (`docs/CLOUD_RUNBOOK.md`, seção 9). A revisão jurídica vem antes disso tudo (passo 0.6 do mesmo roteiro).
- **O que ainda vem** (seção 4.11): antes do piloto, a produção na nuvem (Supabase e Vercel) e os e-mails de acesso pelo Resend; depois dele, a cobrança por intermediador de pagamento e, se for preciso, o monitoramento externo de erros. Este inventário precisa ser revisto a cada uma dessas entregas.

### Palavras técnicas usadas aqui

- **Tabela:** uma lista dentro do banco de dados (alunos, pagamentos). Cada linha é um registro, e cada coluna, um dado.
- **Regra de leitura (RLS):** o próprio banco confere, linha por linha, quem pode ler. Vale mesmo que uma tela tenha erro.
- **Função do banco:** um passo programado dentro do banco, que confere a conta e o papel da pessoa antes de mostrar ou gravar.
- **API:** a porta por onde o app fala com o banco. Quem tem conta também consegue chamar essa porta sem passar pelas telas; por isso as regras ficam no banco.
- **Migration:** um arquivo numerado que muda o banco. O número dá a ordem, não a data.
- **Código embaralhado (hash):** um código calculado a partir do dado. Serve para comparar, sem guardar o dado.
- **Texto livre:** campo em que a pessoa escreve o que quiser. É onde pode aparecer um dado que não deveria estar ali.
- **Storage e bucket:** o serviço que guarda os arquivos (fotos e logos) e cada pasta dele.
- **Auditoria:** a cópia automática do registro, antes e depois de cada mudança.
- **IP:** o endereço da conexão de internet de quem acessa. IPv4 e IPv6 são os dois formatos dele.
- **Lead e CRM:** a pessoa interessada em treinar, e a área do app que acompanha o contato com ela.
- **OaaS:** o modelo de negócio da BeltFlow, orientado a resultados (`docs/BUSINESS.md`).
- **Sprint e branch:** uma etapa de trabalho do projeto, e a versão do código em que ela está.
- **Quem opera o banco:** a pessoa que entra no painel do Supabase com a conta da BeltFlow. Pelo roteiro, é o fundador. Não confundir com a "operadora" da LGPD.
- **Códigos como D-S7-2, D-10b-3 ou P1:** decisões registradas em `docs/DECISIONS.md` e nos planos de `docs/sprints/`.

## 2. Papéis: quem é controlador e quem é operador (proposta a validar)

| Dados | Proposta | Raciocínio |
|---|---|---|
| Alunos, responsáveis, professores sem conta, turmas, chamada, graduação, certificados, campeonatos, mensalidades e observações de cada academia | **A academia é a controladora; a BeltFlow é a operadora** | É a academia que decide matricular, cobrar, graduar e o que anotar. A BeltFlow fornece a ferramenta e trata os dados por conta e ordem dela. No sistema, cada registro pertence a uma academia (`academy_id`). Só a equipe dela lê, e o aluno adulto ou o responsável vê a sua parte pelo portal (4.10b). A Equipe BeltFlow não tem acesso a esses dados pelo app, salvo quando o dono convida uma pessoa dela para o cadastro inicial (seção 7, item 6): recebe só a contagem de alunos ativos de cada academia (`platform_academies_overview`). Quem opera o banco é um caso à parte (seção 7, item 6). |
| Conta de login (e-mail, senha, sessão), perfil (nome) e registros técnicos de acesso, da equipe, do aluno adulto e do responsável | **A BeltFlow é a controladora** | A conta é criada pela própria pessoa na BeltFlow (`src/features/auth/actions.ts`, `signUpAction`) e pode servir a mais de uma academia (`docs/PRD.md`, "Perfis"). A segurança do login e a prevenção de abuso são da plataforma. |
| Dados da academia como cliente da BeltFlow (nome, cidade, telefone, e-mail do dono no convite), assinatura e cobrança da BeltFlow, e mensagens do "Fale com a BeltFlow" | **A BeltFlow é a controladora** | Relação comercial entre a BeltFlow e a academia. A assinatura existe desde a Sprint 09a, com cobrança manual: a Equipe BeltFlow registra a fatura e o pagamento (4.10f). |
| Trilha de auditoria (`audit_logs`) | **Ponto para o advogado decidir** | Ela registra as ações feitas na academia (dado da academia), mas também serve à segurança da plataforma. Pode ser tratada como operação para a academia, com uso pela BeltFlow restrito a segurança e incidentes. |
| Métricas de resultado (OaaS) e estudo de caso | **Ponto para o advogado decidir** | A tela Resultados (Sprint 08a) mostra os números ao Dono e ao Admin da própria academia. O modelo de negócio também prevê a BeltFlow medir resultados (`docs/OUTCOMES.md`) e fazer estudo de caso autorizado (`docs/BUSINESS.md`). Se ela usar dados das academias para fins próprios (relatórios, marketing, melhoria do produto), nesse uso deixaria de ser só operadora. **Esse uso não existe hoje.** |
| Interessados (leads) do site e da recepção, e o conteúdo do site da academia (Sprint 07b) | **Proposta: academia controladora, BeltFlow operadora** | A academia decide contatar e matricular; o aviso de privacidade do site (`src/components/site/legal.ts`, provisório) diz isso ao visitante. O texto do site é editado pela Equipe BeltFlow a pedido da academia (ADR-0012), por conta dela. |
| Contas de aluno e de responsável no portal e o aceite dos termos (Sprint 07a) | **A BeltFlow é a controladora da conta**; os dados mostrados no portal continuam da academia | O aceite grava a versão dos termos provisórios (`src/components/portal/terms.ts`) e a data. Os termos em vigor e os anteriores ficam em "Termos e privacidade", no rodapé de todas as telas do portal. |

## 3. Titulares

| Titular | Existe hoje? | Como entra no sistema |
|---|---|---|
| **Aluno adulto** | Sim | Cadastrado pela equipe: um a um (dono, admin ou professor), por planilha ou a partir de um interessado (dono e admin). Funções `create_student`, `import_students` e `convert_lead_to_student`. **Pode ter conta no portal**, por convite. |
| **Aluno menor (criança ou adolescente)** | Sim | Mesmo cadastro. O banco calcula "menor de 18" pela data de nascimento no fuso da academia (`private.is_minor`) e exige responsável legal vinculado para o aluno ficar ativo e para guardar foto. **Menor nunca tem conta no piloto** (D-S7-2). **O sistema não distingue criança (até 12 anos incompletos) de adolescente**: trata todos como "menor". |
| **Responsável legal** | Sim | Cadastrado pela equipe (`create_guardian`, `create_and_link_guardian`) ou pela planilha. **Pode ter conta no portal**, por convite, e só vê o filho depois que a equipe confere o vínculo pessoalmente. |
| **Membro da equipe** (dono, admin, professor, financeiro) | Sim | Cria a própria conta (cadastro aberto, e-mail confirmado) e entra na academia por convite de uso único (`create_invitation`, `accept_invitation`). |
| **Professor sem conta** | Sim | Ficha em `instructors` sem vínculo de acesso (nome, faixa e grau), criada por dono ou admin. |
| **Pessoa convidada que ainda não aceitou** | Sim | Só o e-mail, no convite da equipe (`academy_invitations.email`) ou do portal (`portal_invitations.email`; neste caso, já é aluno ou responsável). |
| **Equipe BeltFlow (Super Admin)** | Sim | Conta comum marcada em `platform_admins`, concedida só por comando no banco (`supabase/production/02_first_super_admin.sql`). |
| **Visitante do site / interessado (lead)** | Sim, desde a Sprint 07b | Preenche o formulário do site da academia, ou é cadastrado à mão por dono ou admin (`leads`). |
| **Criança citada no pedido de um adulto** | Sim | Só o primeiro nome e a idade, escritos pelo adulto que pede a aula (`leads`). |
| **Pessoas das assinaturas extras do certificado** | Sim | Nome e função, escritos pelo dono no modelo (`certificate_settings`). |

## 4. Inventário por categoria de dado

Legenda de papéis: **Dono**, **Admin** (administrador da academia), **Prof.** (professor), **Fin.** (financeiro) e **Equipe BeltFlow** (o Super Admin do sistema). "Membros" são os quatro primeiros, com o vínculo ativo.

- **Quem acessa** vem das regras de leitura e das funções do banco; quando o app mostra menos que o banco permite, isso está dito. Para não repetir em cada linha: quem opera o banco alcança tudo, e a chave de serviço alcança as contas e os arquivos (4.16).
- **Gravação:** quase tudo é gravado por funções do banco que conferem o papel. A API só aceita gravação direta em dois campos: o próprio nome (`profiles.full_name`) e o nome da academia (`academies.name`, por Dono e Admin, com a academia não suspensa). Os arquivos têm regras próprias (4.12).
- **Academia suspensa:** a equipe continua vendo tudo, mas quase nada pode ser gravado. Continuam valendo os pedidos ligados à privacidade: o Dono exporta os dados e apaga os de um interessado; Dono e Admin marcam "não contatar", desvinculam responsável e revogam o acesso ao portal. A equipe também consegue escrever para a BeltFlow.
- **Retenção:** "apagado" quer dizer apagado do banco em uso. A auditoria guarda uma cópia do que mudou (4.9), e as cópias de segurança seguem o prazo delas (4.15).

Todas as bases legais abaixo são **sugestão a validar**. Artigos citados são da Lei 13.709/2018 (LGPD).

### 4.1 Conta e login

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| E-mail, senha (só o código embaralhado), data de confirmação, último login | `auth.users` e as tabelas vizinhas (área interna do serviço de login do Supabase) | Equipe, aluno adulto e responsável com portal, Equipe BeltFlow | Entrar no sistema, confirmar e-mail, recuperar senha | A própria pessoa lê o próprio e-mail (`src/lib/auth/session.ts`). A Equipe BeltFlow vê o e-mail de quem escreve no "Fale com a BeltFlow" (4.10g). O app não mostra a um colega o e-mail da conta do outro; Dono e Admin veem o e-mail do convite (4.3) | Execução de contrato (termos de uso da BeltFlow), art. 7º, V | **Sem prazo.** Não existe "excluir minha conta" no app: só quem opera o banco apaga, a pedido (`docs/OPERATIONS.md`, seção 9) | Senha mínima de 10 caracteres com letras e números; confirmação de e-mail obrigatória; cadastro aberto, sem teste contra robô (CAPTCHA); verificação em duas etapas desligada (`supabase/config.jsonc`). O app não tem tela para trocar o e-mail de acesso |
| Nome completo | `profiles.full_name` (o nome digitado no cadastro também fica em `auth.users`) | Quem tem conta | Identificar quem fez cada ação | A própria pessoa e os colegas de equipe da mesma academia (`profiles_select`, `private.shares_academy_with`). Quem só usa o portal não é colega de ninguém | Execução de contrato | Apagado junto com a conta. **Cópias ficam** no histórico de graduação (`approver_name`, `voider_name`), no certificado e na auditoria | A pessoa edita o próprio nome em "Minha conta" (`src/features/account/actions.ts`) |
| Sessão | Cookies `sb-*` no navegador (4.13) e tabelas internas do serviço de login | Quem tem conta | Manter a pessoa conectada | Só o servidor do app lê o cookie (`src/lib/supabase/cookie-options.ts`) | Execução de contrato; cookie estritamente necessário | A credencial de acesso vale 1 h no ambiente local e valerá **30 min na produção** (D-10b-3); ela se renova sozinha. A sessão **não tem prazo máximo** nem cai por falta de uso. "Sair" encerra a sessão daquele aparelho e apaga os cookies (`src/app/auth/sign-out/route.ts`) | As tabelas internas têm campo para **IP e navegador** (`auth.sessions`) e para o IP de cada evento de login (`auth.audit_log_entries`). Como o login passa pelo servidor do app, o IP gravado tende a ser o do servidor. **A conferir no projeto de nuvem**, antes do piloto |
| E-mails de confirmação, de senha nova, de troca de e-mail e o aviso de senha trocada | Enviados pelo serviço de login (`supabase/templates/`) | Quem tem conta | Confirmar o e-mail; recuperar a senha; avisar da troca | Quem recebe | Execução de contrato | O link vale 1 h (`otp_expiry`) e uma vez só | O e-mail leva o endereço da pessoa (na troca, também o novo) e o link, sem nome. O link abre uma página do app com um botão, e só o botão o usa (`src/app/auth/confirm/route.ts`). Hoje os e-mails ficam presos num servidor de teste no computador; na produção saem pelo Resend (4.14 e 4.15) |
| Código da conta de quem fez cada registro | Colunas como `created_by`, `recorded_by`, `invited_by`, `approved_by` e `actor_id`, na maioria das tabelas | Quem tem conta | Saber quem cadastrou, cobrou, aprovou ou convidou | Quem lê a tabela. O código sozinho não diz quem é; a tela troca pelo nome quando a pessoa é colega | Legítimo interesse (rastreabilidade) | Se a conta é apagada, o código vira vazio na maior parte das tabelas. **Fica, sem ligação com conta nenhuma**, em certificados, modelo do certificado, graduações, pagamentos, relógio da chamada e auditoria | Vínculos com a academia, marca de Super Admin e preferências de tela são apagados junto com a conta |

A fila de marcações da chamada, que fica no navegador, está em 4.13.

### 4.2 Academias, configurações e Super Admin

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Nome e endereço curto da academia (`slug`), situação | `academies` | Academia (pessoa jurídica; pode identificar o dono) | Identificar o cliente e montar os endereços do app | Membros da academia e Equipe BeltFlow. **Público** quando o site está no ar (4.10c) | Execução de contrato (academia–BeltFlow) | A academia não se apaga pelo app: fica suspensa ou com o contrato encerrado | A Equipe BeltFlow cria a academia (`create_academy`). O nome também sai no certificado |
| Telefone, cidade, UF, fuso, dia de vencimento padrão | `academy_settings` | Academia (o telefone pode ser pessoal do dono) | Contato e regras de data e cobrança | Todos os membros. A cidade e a UF saem no site; a cidade, também no certificado | Execução de contrato | Sem exclusão pelo app | Auditado |
| Marca de Super Admin | `platform_admins` | Equipe BeltFlow | Dar acesso ao painel da BeltFlow | Ninguém pela API; só funções internas | Execução de contrato / legítimo interesse | Some junto com a conta; fora isso, só quem opera o banco tira | Concedida só por comando no banco; auditada |

### 4.3 Equipe e convites

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Vínculo com a academia: papel, situação, permissão de aprovar graduação, quem convidou | `academy_memberships` | Equipe | Controlar quem vê e faz o quê | Membros da academia; vínculos removidos só Dono e Admin | Execução de contrato (academia) | Remover membro muda a situação para "removido" e zera as permissões; a linha fica. Some se a conta for apagada | Auditado |
| E-mail do convidado, papel, validade, quem convidou e quem aceitou | `academy_invitations` | Futuro membro | Convidar para a equipe | Dono e Admin (`academy_invitations_select`). Quem abre o link já logado vê só o nome da academia, o papel e o e-mail quase todo escondido (`get_invitation_preview`) | Legítimo interesse ou procedimentos preliminares de contrato, art. 7º, V | **Convites vencidos, revogados e aceitos ficam para sempre** | O código do convite é guardado **só embaralhado (hash)**, nunca legível pela API; vale 7 dias, uma vez, e só para a conta com aquele e-mail confirmado. A BeltFlow **não envia** o convite: quem convida manda o link pelo canal que quiser (ex.: WhatsApp). O convite do primeiro dono é criado pela Equipe BeltFlow, que vê o e-mail e a validade dele só enquanto a academia não tem dono ativo |
| Ficha de professor: nome, faixa, grau, ativo e ligação com o acesso à equipe | `instructors` | Professor (com ou sem conta) | Indicar o professor da turma e da aula; quem aprova graduação | Todos os membros, inclusive Fin. | Legítimo interesse / execução de contrato (academia) | Sem exclusão; desativar é marcar "inativo" | Auditado. Ficha de quem aprova graduação só o dono altera (`20261221000500_approver_profile_owner_only.sql`) |

### 4.4 Alunos

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Nome, data de nascimento, e-mail, telefone, número de matrícula, data de matrícula, situação (experimental, ativo, afastado, inativo, cancelado) | `students` | Aluno | Matrícula, contato, chamada, graduação (idade) e cobrança | **Todos os membros, inclusive Fin.**, todas as colunas (`students_select`; decisão registrada em `docs/DECISIONS.md`, "Ajuste de implementação"). No portal, o aluno adulto e o responsável veem o nome, sem contato nem nascimento | Execução de contrato (aluno–academia), art. 7º, V. Para menores, ver 4.5 e seção 7 | **Nunca apagado pelo app.** "Arquivar" só esconde e pode ser desfeito (`set_student_archived`). O banco recusa a exclusão direta quando há presença, matrícula em turma, graduação, faixa, plano, mensalidade, inscrição em campeonato ou aviso, ou quando o aluno veio de um interessado. A exclusão a pedido do titular é feita por quem opera o banco (seção 7, item 1) | Minimização por decisão: **sem CPF, RG, endereço, gênero ou dados de saúde** (D-S2-5). E-mail e telefone opcionais. Trocar o e-mail do cadastro derruba o convite pendente do portal e desliga a conta |
| Cópia do nome sem acento, para a busca | `students.search_name` (e `guardians.search_name`) | Aluno; responsável | Achar a pessoa pelo nome | Igual ao nome | Igual ao nome | Igual ao nome: muda e sai com ele | A busca leva o nome digitado no endereço da página (`?q=`), nas telas Alunos, Financeiro e Graduação. Ele pode ficar no histórico do navegador e nos registros da hospedagem (4.15; risco aceito em `docs/SECURITY.md`) |
| Faixa e grau **declarados** no cadastro | `students.declared_belt`, `declared_degree` | Aluno | Ponto de partida da graduação | Todos os membros | Execução de contrato | Travado depois da primeira graduação registrada | Não é dado sensível |
| Datas da faixa **declarada**: desde quando tem a faixa e o último grau | `student_declared_belt_dates` | Aluno | Já vir preenchidas quando o mestre confirma a faixa atual | Dono, Admin e Prof.; Fin. não lê | Execução de contrato | Saem quando a faixa declarada muda e na exclusão a pedido do titular | Vêm da planilha de importação. São auditadas |
| Foto | Arquivo na pasta privada `student-photos` (4.12); caminho em `students.photo_path` | Aluno | Ajudar o professor a reconhecer o aluno | Dono, Admin e Prof. **Fin. não vê**, e o portal não mostra. A foto sai por uma rota do próprio app (`students/[studentId]/photo`), sem link e sem ficar guardada: quem não entrou ou não tem o papel não a vê | **Consentimento** (direito de imagem; para menor, de um dos pais ou do responsável, art. 14, §1º) | Trocar ou remover a foto apaga o arquivo anterior. **Arquivar o aluno não apaga a foto.** Com a academia suspensa, dá para tirar, mas não para trocar | Opcional. O servidor regrava a imagem e descarta os dados escondidos no arquivo, como o local onde foi tirada (`src/lib/students/photo.ts`). Para menor, o banco exige um responsável legal **vinculado**, mas **não registra o consentimento** dele. Ver seção 7, item 4 |
| Registro de ciência do uso dos dados: versão do texto, quem confirmou e quando | `students.data_notice_version`, `data_notice_confirmed_by`, `data_notice_confirmed_at` | Aluno / responsável | Provar que o titular foi informado | Todos os membros | Transparência, art. 9º | Igual ao aluno | **Não é consentimento do titular**: é a equipe declarando que informou. Texto **provisório** (`2026-12-provisorio-2`, em `src/lib/students/domain.ts`; D-S2-9): "Confirmo que o aluno (ou o responsável, se menor de idade) foi informado de que a academia usará estes dados para matrícula, presença, graduação, certificados, campeonatos, cobrança e contato." Ele **não cita** foto (que depende de consentimento próprio) nem o portal. O banco guarda o nome da versão; o app guarda o texto de cada uma e mostra, na ficha, o que a pessoa confirmou |
| Histórico de situação: de, para, quem e quando | `student_status_events` | Aluno | Histórico de matrícula | Todos os membros | Execução de contrato / legítimo interesse | Não se altera nem se apaga; só sai se o aluno inteiro for apagado (`private.student_status_events_guard`) | — |
| Motivo da mudança de situação (texto livre, até 280) | `student_status_events.reason` | Aluno | Explicar trancamento, cancelamento etc. | Dono, Admin e Prof., só pela função `student_status_reasons`; Fin. não lê | Legítimo interesse | Idem | A tela avisa: "Fica no histórico e não pode ser apagado. Não registre dados de saúde." |
| Observações (texto livre, até 2000) | `student_notes` | Aluno | Anotações da equipe sobre o aluno | Dono, Admin e Prof.; **Fin. não lê** (`student_notes_select`) | Legítimo interesse; **se houver dado de saúde, base do art. 11** | **Não há edição nem exclusão** de observação, pelo app ou por função do banco; só sai se o aluno inteiro for apagado | Campo de maior risco de dado sensível (saúde, lesão, situação familiar). A tela avisa: "Fica na ficha e não pode ser editada nem apagada. Não registre dados de saúde." **Não é auditado.** Ver seção 7, item 5 |

### 4.5 Responsáveis e vínculos

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Nome, e-mail, telefone (ao menos um dos dois contatos) | `guardians` | Responsável | Contato, autorização e cobrança do menor | Todos os membros, inclusive Fin. | Execução de contrato (o responsável contrata pelo menor) / legítimo interesse | **Sem exclusão pelo app.** Desvincular apaga o vínculo, não o cadastro. A pedido, quem opera o banco apaga: junto com o aluno, se só tinha aquele, ou sozinho, se não tem mais nenhum | Cadastram e corrigem: Dono, Admin e Prof. Trocar o e-mail derruba o convite pendente do portal, desliga a conta e apaga a conferência do vínculo |
| Vínculo: parentesco (mãe, pai, responsável legal, avô/avó, outro), se é responsável legal, quem vinculou e quando | `student_guardians` | Aluno e responsável | Regra do menor (ativo e foto só com responsável legal) | Todos os membros | Idem | Dono e Admin vinculam e desvinculam. O desvínculo apaga a linha; a cópia fica na auditoria | O sistema **não verifica** se a pessoa é de fato o responsável legal: confia no que a equipe marca. A conferência pessoal só é exigida para o portal (4.10b) |

### 4.6 Turmas, matrículas, chamada e frequência

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Turma, público, idades, horários e professor padrão | `classes`, `class_schedules` | Professor | Organizar aulas | Todos os membros. **Público** quando a turma é marcada para o site, sem o professor | Legítimo interesse | Arquivar; sem exclusão | O nome da turma é texto livre e pode ficar público |
| Matrícula em turma (início, fim, quem matriculou e quem encerrou) | `class_enrollments` | Aluno | Saber quem deve estar na chamada | Todos os membros | Execução de contrato | Sem exclusão; desmatricular grava a data de fim | Auditado |
| Aula: data, professor, quem abriu, fechou ou cancelou, motivo do cancelamento (texto livre, 3 a 300) | `class_sessions` | Professor | Registro da aula | Todos os membros | Legítimo interesse | Sem exclusão. Reabrir a aula limpa o motivo; a cópia fica na auditoria | Auditado. O campo do motivo não avisa para não escrever dado de saúde |
| Presença, falta ou falta justificada; avulso; quem marcou e quando | `attendance` | Aluno | Frequência, base da graduação | Dono, Admin e Prof. **Fin. vê só o percentual** dos últimos 30 dias (`student_attendance_summary`, `academy_attendance_rate`). No portal, o aluno adulto e o responsável veem as do próprio aluno, dos últimos 91 dias | Execução de contrato / legítimo interesse | Desmarcar apaga a linha (Prof. até 48 h depois da aula; Dono e Admin sem prazo); **a cópia fica na auditoria** | "Justificada" não guarda o motivo |
| Relógio técnico da chamada: código do aluno, da aba e de quem marcou, e número de ordem | `attendance_mark_clock` | Aluno; equipe | Evitar inversão de marcações | Ninguém pela API (`20261222000100_attendance_ordering.sql`) | Legítimo interesse (segurança e integridade) | Sem limpeza; sai junto com a aula ou com o aluno | Dado técnico, sem nome |

### 4.7 Graduação

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Critérios da academia por faixa, e quem os revisou | `belt_systems`, `belt_levels` | Quem revisou (só o código da conta) | Calcular elegibilidade | Dono, Admin e Prof. | Legítimo interesse | Sem prazo | Fora o código de quem revisou, não é dado pessoal |
| Passo de graduação: faixa, grau, data, tipo, exceções oficiais declaradas (ex.: campeão mundial), cópia dos critérios do dia (com a **idade** e as contagens de aulas), justificativa e observação (texto livre, até 500), quem aprovou com **cópia do nome, faixa e grau** de quem aprovou, anulação com motivo (10 a 300) e **cópia do nome** de quem anulou | `graduations` | Aluno; professor que aprova ou anula | Histórico oficial de faixas da academia | Dono, Admin e Prof. **Fin. não vê** (só faixa e grau atuais pela função `student_belts`). No portal aparecem as graduações não anuladas, com nome, faixa e grau de quem aprovou, sem os textos | Execução de contrato / legítimo interesse | **Imutável**: nunca se apaga; só a anulação, uma vez, com motivo (`graduations_guard`). As cópias de nomes ficam mesmo se a conta de quem aprovou for apagada | **Elegibilidade é calculada; aprovação é sempre humana**, de quem tem a permissão. Nenhuma IA ou rotina grava graduação. A tela avisa "Não registre dados de saúde" nos campos de texto |
| Faixa atual | `student_ranks` | Aluno | Mostrar a faixa vigente | Dono, Admin e Prof.; Fin. pela função `student_belts`; o aluno adulto e o responsável, no portal | Idem | Recalculada a partir do histórico | — |

### 4.8 Financeiro (Sprint 05)

Só pagamento **manual**: não há intermediador de pagamento, cartão, boleto nem Pix integrado. Nenhum campo pede dado bancário.

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Planos (nome, valor, descrição em texto livre, até 300) | `membership_plans` | — | Tabela de preços | Dono, Admin e Fin. (Prof. não vê dinheiro) | — | Arquivar | Não é dado pessoal, salvo o código de quem criou |
| Plano do aluno: início e fim, desconto ou **bolsa**, dia de vencimento, observação (texto livre, até 300), anulação com motivo (3 a 300) | `student_subscriptions` | Aluno | Gerar mensalidades | Dono, Admin e Fin.; anulam só Dono e Fin. | Execução de contrato | Sem exclusão. Plano ligado por engano é anulado, e a linha fica (`20270101000300_void_subscription.sql`) | A tela sugere "Ex.: motivo da bolsa." na observação (`src/components/finance/student/subscription-controls.tsx`): pode revelar situação socioeconômica |
| Mensalidade: competência, vencimento, valores em centavos, pago, situação, motivo de cancelamento (texto livre, 3 a 300) | `invoices` | Aluno (devedor ou o responsável) | Cobrança e inadimplência | Dono, Admin e Fin. No portal, o aluno adulto e o responsável veem as do próprio aluno, sem o motivo | Execução de contrato; obrigação legal (registros contábeis e fiscais, a confirmar) | **Nunca se apaga** (`invoices_no_delete`); cancelar exige motivo | O motivo não avisa para não escrever dado de saúde |
| Pagamento: valor, data, forma (Pix, dinheiro, cartão, transferência, outro), referência (texto livre, até 120), quem registrou, estorno com motivo (10 a 300) | `payments` | Aluno / responsável | Baixa de pagamento | Dono, Admin e Fin.; escrevem só Dono e Fin. No portal aparecem data, valor e forma, sem a referência | Idem | **Imutável**: só o estorno, uma vez, com motivo (`payments_guard`) | A tela diz "Não registre dados bancários." na referência. O motivo do estorno não avisa sobre saúde |

### 4.8b Certificados (Sprint 06a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Cópia do dia da emissão: nome do aluno (inclusive menores), faixa e grau, data da graduação, nome e cidade da academia, nome, faixa e grau de quem aprovou, textos, logo e assinaturas extras do modelo, número e data | `certificates.snapshot` | Aluno; aprovador; pessoas das assinaturas extras | Emitir e reimprimir o certificado. O nome de quem aprovou sai como está hoje na ficha dele; o resto, como no dia | Dono, Admin e Prof. da academia (o Fin. não). No portal, o aluno adulto e o responsável abrem o certificado que está valendo | Execução de contrato; legítimo interesse | **Imutável e sem exclusão** (`certificates_guard`): só o cancelamento, com motivo. Outra cópia fica na auditoria | O PDF é gerado na hora e **não é guardado** (4.14). Sem foto. **A exclusão a pedido do titular terá de tratar esta cópia e as da auditoria** |
| Quem emitiu, quem cancelou e o motivo do cancelamento (texto livre, 3 a 300) | `certificates` | Equipe; aluno | Responder pela emissão | Dono, Admin e Prof. | Legítimo interesse | Idem | A tela avisa "Não registre dados de saúde" no motivo |
| Modelo do certificado: textos, linhagem, assinaturas extras (nome e função), logo | `certificate_settings` e a pasta privada `academy-assets` (4.12) | Pessoas das assinaturas extras | Montar o certificado | Dono edita; Dono e Admin veem | Legítimo interesse | Versões imutáveis, sem exclusão | Logos enviados e não usados ficam guardados (limpeza periódica pendente) |

### 4.9 Auditoria

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Para cada inclusão, alteração ou exclusão: quem fez, quando, tabela, código do registro e **a linha inteira antes e depois** | `audit_logs` (gatilhos `private.audit_row` e `private.audit_row_masked`) | Todos os titulares das tabelas auditadas | Rastreabilidade e segurança (art. 46) | **Ninguém lê as linhas inteiras pela API** (migration `20261225000100`). **Só o Dono** vê o "Histórico de alterações", pela função `audit_feed`, com os campos sensíveis escondidos. A Equipe BeltFlow vê só as linhas que não são de academia nenhuma | Legítimo interesse; exercício regular de direitos (art. 7º, VI e IX) | **Sem prazo e sem exclusão**: ninguém apaga pelo app | Ver a lista abaixo |

- **O que entra:** 44 das 62 tabelas (coluna "Auditoria" da seção 4.17). Em 42 delas, a linha inteira, menos o código dos convites. Nas duas de interessados (`leads` e `lead_events`), o nome, os contatos, o primeiro nome da criança, a mensagem, as notas e o resultado do contato entram escondidos.
- **O que não entra:** nome da conta (`profiles`), observações, histórico de situação, avisos e o histórico deles, mensagens de suporte, eventos da assinatura, relógio da chamada, contadores e preferências de tela.
- **Certificados:** a linha inteira, com o nome do aluno, inclusive menor, entra na emissão e de novo no cancelamento.
- **O Dono vê só como "alterado", sem o conteúdo:** nomes de pessoas, contatos, data de nascimento, foto, textos livres escritos pela equipe (menos os do próximo item), motivos, justificativas, referência de pagamento, cópia do certificado, assinaturas extras, conta ligada e contatos do site (menos o Instagram).
- **O Dono vê com o valor:** situação, faixa, datas, valores, número de matrícula, parentesco, idade e período do interessado, divisão de idade e categoria de peso da inscrição em campeonato. Também estes textos: nome e cidade da academia, nome da turma, do plano e do campeonato, modelo do certificado (título, texto e linhagem), chamada, texto e Instagram do site e mensagens prontas. Do recado do Mural, o título aparece inteiro, para dizer de qual recado se trata (próximo item); o texto, só como "alterado".
- **De quem é o registro:** a tela mostra o nome **atual** do aluno, nunca o antigo guardado na cópia. No recado do Mural é igual: a linha mostra o título de **hoje**, com a palavra "hoje" na frente se na época era outro, nunca o antigo. Se o cadastro for apagado, o nome some da tela, mas as cópias continuam no banco.
- **Quem fez:** aparece como o nome da pessoa, "Sistema", "Conta removida", "Aluno (portal)", "Responsável (portal)" ou "Equipe BeltFlow".
- **Registra escritas, não leituras.** O sistema não sabe dizer quem abriu uma ficha.

### 4.10 Dados técnicos e de hospedagem

| Dado | Onde fica | Observações |
|---|---|---|
| Registros (logs) escritos pelo próprio app | Saída do servidor (no computador e, na nuvem, na Vercel) | Só o código do erro, o método, a rota sem o endereço concreto, o tipo do erro e o endereço curto da academia (`src/lib/http/request-error-log.ts`); o caminho de uma foto ou logo que não deu para apagar (só códigos); e frases fixas ou códigos do login, do formulário do site e da exportação. Nunca nome, e-mail, telefone, IP nem o que foi digitado. O que a hospedagem registra por conta própria está em 4.15 |
| Fontes do site | Manrope via `next/font/google` (`src/app/layout.tsx`) | Baixada na montagem do app e servida por ele: o navegador do usuário não chama o Google |
| Ferramentas externas | — | **Nenhuma** no código hoje: sem analytics, sem rastreadores, sem e-mail de marketing, sem intermediador de pagamento, sem monitoramento externo de erros, sem IA (conferido em `package.json` e por busca em `src/`). Na nuvem entram o Supabase e a Vercel, que já servem o ambiente de teste (seção 5), e, na produção, o Resend (4.15). O Google Drive entra só no cadastro inicial (4.15) e, a confirmar, na entrega da lista de quem pede os próprios dados (4.14), sempre fora do app. O app só abre endereço de fora quando a pessoa toca: o WhatsApp, o Instagram da academia no site e o link oficial de um campeonato. A regra do projeto proíbe enviar dados reais de alunos a IA (`CLAUDE.md`) |
| Assistente de IA do painel local do Supabase | `supabase/config.jsonc` (`openai_api_key`) | É um recurso do painel de desenvolvimento (Studio), não do app, e só funciona se alguém configurar a chave. Recomendação: nunca usar com dados reais |

### 4.10b Portal do aluno e do responsável (Sprint 07a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Conta ligada ao cadastro (`students.profile_id`, `guardians.profile_id`) | Tabelas do aluno e do responsável | Aluno adulto; responsável | Dar ao titular acesso aos próprios dados e aos do filho menor | Os membros veem que há acesso; o conteúdo do portal, só a conta ligada, pelas funções `portal_*` | Execução de contrato; art. 14 (menor, pelo responsável) | A ligação sai quando a equipe revoga o acesso ou troca o e-mail do cadastro. O acesso também para quando o aluno faz 18 (para o responsável), é cancelado ou é arquivado | Nenhum menor tem conta no piloto. O portal continua aberto, só para leitura, com a academia suspensa ou encerrada |
| O que o portal mostra | Calculado na hora | Aluno | Transparência com o titular | Aluno adulto, só a própria ficha; responsável, só a do menor com vínculo legal já conferido | Idem | Não guardado | Mostra nome, faixa, graduações não anuladas, presenças, horários, mensalidades e pagamentos, certificados que estão valendo, campeonatos (4.10e) e os recados do Mural (4.10g). **Não mostra** foto, contatos, nascimento, observações, motivos, referência de pagamento nem quem marcou a presença. Antes da conferência do vínculo, o responsável vê só o nome da academia |
| Convite do portal: e-mail do cadastro, validade, quem criou, conta que aceitou, versão dos termos aceitos, revogação | `portal_invitations` (código só embaralhado) | Aluno adulto; responsável | Ligar a conta ao cadastro com segurança | Dono, Admin e Prof. da academia (sem o código) | Execução de contrato | Sem exclusão pelo app; sai se o cadastro do aluno ou do responsável for apagado | Vale 7 dias. Auditado sem o código |
| Conferência pessoal do vínculo (quem conferiu e quando) | `student_guardians.verified_by`, `verified_at` | Responsável; menor | Garantir que o responsável é quem diz ser | Todos os membros leem; Dono e Admin conferem, e ninguém confere o próprio vínculo | Legítimo interesse; art. 14 | Apagada ao mudar o parentesco, a marca de responsável legal ou o e-mail, ou ao revogar o acesso | Nenhum documento é guardado |

### 4.10c Site da academia e CRM de interessados (Sprint 07b)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Interessado: nome, telefone e/ou e-mail, "para mim/para o filho", primeiro nome e idade da criança, turma e período de interesse, mensagem (texto livre, até 500), origem, etapa, aula agendada, motivo da perda (lista fixa), versão do aviso e instante do aceite | `leads` | Interessado; criança (só primeiro nome e idade) | Contato para a aula experimental e matrícula | Dono e Admin da academia (CRM) | Procedimentos preliminares a pedido do titular (art. 7º, V), com o aceite registrado | **Não virou aluno: anonimizado após 180 dias sem atividade** (`anonymize_stale_leads`; D-S7-10). Saem nome, contatos, primeiro nome da criança e mensagem. **Virou aluno:** os mesmos dados saem do pedido na conversão, e o nome e o contato seguem na ficha do aluno ou do responsável. O Dono apaga tudo na hora em "Excluir dados deste interessado" | Depois da anonimização **ficam** a idade, "para o filho", a turma, o período, a origem, a etapa, as datas, o motivo da perda e o registro do aceite |
| Pedido em quarentena (os que chegam depois de 200 em 24 h na mesma academia, até 500 guardados) | `leads.suspected_spam` | Visitante | Separar abuso de pedido real | Na tela, só o Dono, que libera ou descarta. A regra do banco deixa o Admin ler | Legítimo interesse | 7 dias. Sai no próximo pedido feito à mesma academia, na rotina diária ou quando o Dono descarta | Não entra na auditoria |
| Histórico do interessado: tentativas de contato (canal, resultado), notas (texto livre, até 300; até 500 quando a pessoa repete o pedido pelo site), mudanças de etapa, quem fez | `lead_events` | Interessado | Acompanhar o atendimento | Dono e Admin | Idem | As notas e os resultados saem na anonimização, e tudo sai com "Excluir dados". De quem virou aluno, saem na hora da matrícula | A tela avisa "Não escreva dados de saúde." |
| Código do IP de quem envia o formulário, calculado com um segredo do servidor (IPv4 inteiro; IPv6 por bloco), e contagem por minuto | `public_rate_limits` | Visitante | Limitar abuso: 5 pedidos em 10 min e 20 em 24 h por conexão, e 60 em 24 h por bloco maior de endereços IPv6 | Ninguém pela API | Legítimo interesse (segurança) | Conta por 24 h. A rotina diária apaga a contagem com mais de 25 h: o código dura no máximo cerca de 49 h | O IP nunca é guardado em claro. Mas quem tiver o segredo do servidor consegue testar se um IP gerou aquele código: parece dado pseudonimizado, e não anônimo (a validar). A hospedagem pode registrar a página e o IP (4.15) |
| Conteúdo do site: chamada, texto, endereço, WhatsApp, Instagram e e-mail **da academia**, logo; quem publicou, tirou do ar ou alterou | `academy_sites`, pasta pública `site-assets` (4.12) | Academia (pode conter nome do mestre no texto livre) | Divulgar a academia | Rascunho: membros e Equipe BeltFlow. Publicado: qualquer pessoa (`public_site`) | Legítimo interesse; consentimento da academia | Até a academia pedir mudança; tirar do ar esconde o site e não apaga o texto | A Equipe BeltFlow escreve e o Dono publica. O site mostra também cidade, UF e as turmas marcadas, sem nome de aluno nem de professor. O nome da turma é texto livre e fica público (a tela avisa) |
| Botões "Ligar" e "Abrir WhatsApp" do interessado | Aparelho da equipe | Interessado | Falar com o interessado | Dono e Admin | — | — | Leva o telefone ao WhatsApp pelo aparelho da equipe: compartilhamento feito pelo próprio usuário (4.14) |

**Auditoria do CRM:** `leads` e `lead_events` usam `private.audit_row_masked`: a auditoria guarda os campos pessoais como "oculto"/"alterado", nunca o conteúdo. A idade e as preferências (turma, período) entram com o valor.

**Rotinas diárias:** a anonimização, a limpeza da quarentena e a limpeza dos avisos antigos (4.10d) só rodam sozinhas na produção, depois do dia da subida (`supabase/production/01_schedules.sql`).

### 4.10d Ações e resultados (Sprint 08a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Avisos derivados (aluno sem treinar, mensalidade vencida, interessado novo, pronto para avaliação, certificado pendente, turma em queda): tipo, a quem se refere, datas e detalhes do fato | `alerts` | Aluno, responsável, interessado | Lembrar a equipe de agir (reter, cobrar, contatar, graduar) | Por papel (`private.alert_kinds_for`, `private.alert_in_scope`). **Dono:** todos. **Admin:** todos menos "pronto para avaliação". **Prof.:** ausência, só dos alunos com matrícula vigente nas turmas dele; certificado pendente, da academia toda; e "pronto para avaliação", se aprova graduação. **Fin.:** só mensalidade | Legítimo interesse da academia (art. 7º, IX), a confirmar | Aberto, sem prazo. Fechado, 13 meses (`purge_old_alerts`; D-S8-13) | **Derivado** de dados que já existem; nenhum dado novo é coletado. Guarda códigos, datas, valores, faixa e percentual, não o nome. Nenhuma decisão automática: o app só sugere, a pessoa decide (graduação continua só por mestre autorizado) |
| Histórico do aviso: ação, canal (WhatsApp, ligação, pessoalmente), resultado, nota livre (até 300), quem e quando | `alert_events` | Idem | Saber o que já foi feito e medir resultado | Quem vê o aviso | Legítimo interesse | Sai junto com o aviso; antes disso, só acréscimo. A nota de aviso de interessado é apagada com "Excluir dados" e com a anonimização de 180 dias. A de quem virou aluno sai na matrícula | A tela avisa "Não escreva dados de saúde." |
| "Não contatar pelo app" | `students.contact_opt_out`, `guardians.contact_opt_out` | Aluno, responsável | Respeitar quem não quer mensagem nem ligação | Todos os membros leem; só Dono e Admin marcam | Atendimento a pedido do titular | Igual ao cadastro | Esconde WhatsApp e Ligar nos avisos |
| Textos das mensagens prontas | `message_templates` | — (sem dado pessoal; o nome entra só na hora) | Mensagem pronta | Dono edita; todos os membros leem | — | Até o Dono mudar | **Nada é enviado pela BeltFlow**: o app abre o WhatsApp ou o telefone do aparelho com o texto (4.14). Menor recebe pelo responsável legal. Os textos padrão são provisórios |
| Prazos dos avisos, e quem os mudou | `alert_settings` | Quem mudou (só o código da conta) | Ajustar os avisos | Todos os membros | — | Enquanto a academia existir | Fora o código, não é dado pessoal |
| Indicadores e lista de prova (Resultados) | Calculados na hora (`academy_results`, `academy_results_rows`) | Agregado da academia; a lista de prova traz nomes de alunos e de interessados | Mostrar resultado verificável à academia | Dono e Admin | Legítimo interesse | Não guardados | **Não** usados pela BeltFlow para fins próprios (ver seção 2, "Métricas de resultado") |

### 4.10e Campeonatos (Sprint 08b)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Catálogo de eventos da BeltFlow (nome, organizador, cidade, datas, link oficial) | `championships` com `academy_id` nulo | — (dado público de evento) | Calendário de competições | Dono, Admin e Prof. de qualquer academia e a Equipe BeltFlow; só ela escreve | — | Arquivado, nunca apagado | Sem dado pessoal. O app nunca busca o link, só o abre |
| Eventos próprios da academia | `championships` com `academy_id` | Academia | Calendário interno | Dono, Admin e Prof. da academia | Legítimo interesse | Arquivado, nunca apagado | Nota livre até 300 |
| Inscrição: aluno, faixa e divisão de idade declaradas, nome da categoria de peso, absoluto, situação | `competition_entries` | Aluno | Organizar a participação | Dono, Admin e Prof., pelas funções do banco (o Prof. só altera alunos das turmas dele). No portal: a inscrição confirmada ou com resultado | Execução de contrato / legítimo interesse; para menor, ver seção 7 | Sem prazo. A equipe pode apagar a inscrição sem resultado (`delete_competition_entry`); a cópia fica na auditoria | **Nenhum peso medido**: só o nome da categoria; números com kg, quilo ou lb são recusados, e a tela avisa |
| Resultado (ouro, prata, bronze, participou, desclassificado, não compareceu) e nota (texto livre, até 300) | `competition_results` | Aluno | Histórico esportivo e quadro de medalhas | Equipe como acima. No portal, o aluno adulto e o responsável legal conferido veem só a colocação do próprio aluno, sem a nota | Legítimo interesse | Sem prazo. A equipe pode limpar o resultado (`clear_competition_result`); a cópia fica na auditoria | **O campo da nota não avisa** para não escrever peso nem dado de saúde: diz só o tamanho e "Só a equipe vê." |

### 4.10f Assinatura da academia com a BeltFlow (Sprint 09a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Plano, preço, desconto, situação, datas de teste e piloto, vencimento, carência, motivo da suspensão, observação interna (texto livre, até 300) | `platform_subscriptions`, `platform_plans` | Academia (pessoa jurídica) | Contrato comercial com a BeltFlow | Equipe BeltFlow. O Dono vê a assinatura da própria academia (`my_platform_subscription`), sem a observação interna | Execução de contrato | Enquanto houver contrato; não há rotina de remoção na saída | Notas curtas, sem dado de aluno |
| Faturas e pagamentos (valor, competência, vencimento, forma, referência, cancelamentos com motivo) | `platform_invoices`, `platform_payments` | Academia | Cobrança e prova de pagamento | Equipe BeltFlow; o Dono vê as da própria academia, com a referência (`my_platform_invoices`) | Execução de contrato; obrigação legal (fiscal) | Nunca apagados (prazo fiscal a definir com o contador) | Nenhum dado de cartão; a referência é texto curto escrito pela Equipe BeltFlow |
| Eventos da assinatura (quem, quando, de quê para quê, motivo) | `platform_subscription_events` | Academia; o autor é pessoa da Equipe BeltFlow | Registro imutável | Só a Equipe BeltFlow. O Dono vê as mudanças da assinatura pelo Histórico, como "Equipe BeltFlow" | Legítimo interesse | Imutável; o autor vira vazio se a conta for apagada | Texto livre até 300 no motivo |
| Instruções de pagamento e contato de suporte | `platform_settings` | BeltFlow | Dizer ao dono como pagar | Equipe BeltFlow e o Dono. A equipe da academia suspensa ou encerrada vê só o contato (`academy_billing_banner`) | — | Enquanto valer | Escritas pelo fundador quando a conta da BeltFlow existir |

### 4.10g Pronto para o piloto (Sprint 10a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje e como sai | Observações |
|---|---|---|---|---|---|---|---|
| Planilha de alunos enviada para importar: nome, nascimento, e-mail, telefone, data de matrícula, situação, faixa e grau, datas da faixa e do último grau, turma, plano e dia de vencimento; do responsável, nome, e-mail, telefone e parentesco | Só na memória da página e do servidor, durante a prévia e a gravação | Alunos e responsáveis | Cadastrar os alunos de uma vez | Dono e Admin | As mesmas do cadastro manual (execução de contrato; responsável pelo menor) | **Não é guardada**: ficam só os alunos criados e o que ela completou em fichas que já existiam | A ciência dos dados é confirmada uma vez para a planilha e gravada em cada aluno, com a versão do texto |
| Registro da importação (quem, quando, quantos criados, completados, inativos, pulados e com erro, e quantas ligações a turma e a plano) | `student_imports` | Pessoa da equipe que importou | Histórico de alterações | Dono e Admin | Legítimo interesse | Imutável | Só contagens; nenhum dado de aluno copiado |
| Arquivo exportado (.zip) | Não fica no servidor: é gerado na hora e baixado pelo Dono | Alunos, responsáveis, interessados, equipe | Portabilidade e saída da academia (LGPD) | Só o Dono | Direito do titular / execução de contrato | Fora da BeltFlow, sob a guarda da academia | O que vai e o que não vai está em 4.14 |
| Registro da exportação (quem e quando) | `data_exports` | Dono | Histórico e limite de 3 por hora | Dono | Legítimo interesse | Imutável | — |
| Mensagens do "Fale com a BeltFlow" (tipo, texto livre até 2000, página de origem, situação) | `support_messages` | Pessoa da equipe da academia | Suporte e feedback do piloto | O autor vê as próprias; a Equipe BeltFlow vê todas, com o nome e o **e-mail de acesso** do autor para responder. O Dono não vê as dos outros | Legítimo interesse / execução de contrato | Sem prazo definido ainda (definir com o advogado) | A tela diz "Não escreva dados de alunos aqui. Nada de nome completo, telefone, documento ou saúde."; o texto livre pode conter mesmo assim. A página de origem pode trazer o código de uma ficha |
| Números de antes do BeltFlow (frequência, inadimplência, alunos ativos, saídas, matrículas e horas de administração, em totais), com o período e a origem em texto livre curto | `reported_baselines` | Pessoa da equipe que informou | Comparar os resultados da academia | Dono e Admin | Legítimo interesse | Enquanto a academia usar; o Dono ou o Admin apaga na tela | Só totais; a tela pede para não escrever nomes de alunos na origem. O texto livre aparece no histórico só como alterado |
| Recados do Mural (Sprint 14): título e texto livres, turmas, último dia, quem publicou e quem alterou | `announcements`, `announcement_classes` | Pessoa da equipe que escreveu; quem for citado no texto livre | Avisar alunos e responsáveis | Todos os membros leem; Dono e Admin escrevem. No portal, o aluno adulto e o responsável conferido leem só os que valem e são da academia toda ou da turma do aluno, sem o autor | Legítimo interesse / execução de contrato | Sai do portal no fim do último dia ou quando é tirado. O último dia pode ser marcado até 90 dias à frente e adiado de novo a cada edição: não há um teto. **O registro fica guardado** até a academia ser apagada | Texto livre da academia: a tela pede para não escrever nome, dinheiro nem saúde de ninguém. O BeltFlow não envia o recado a ninguém. No histórico, que só o Dono lê, o título identifica o recado, o texto aparece só como alterado, e a cópia da linha fica no registro (4.9) |
| Primeiros passos dispensados | `onboarding_dismissals` | Pessoa da equipe | Preferência de tela | A própria pessoa | Legítimo interesse | Enquanto a conta existir | — |
| Contadores do limite de tentativas | `private.action_rate_limits` | Academia ou pessoa (só o código) | Segurança | Ninguém pela API | Legítimo interesse | A última contagem de cada academia ou pessoa fica até o próximo uso | Sem IP |

### 4.11 Planejado, ainda não construído (futuro)

| Item | Sprint | Dados pessoais novos | Ponto de atenção |
|---|---|---|---|
| Produção na nuvem: Supabase (banco, contas e arquivos) e Vercel (app). O ambiente de teste já existe (seção 5) | 10b-2, na semana da subida (05/02/2027) | Os mesmos de hoje, agora reais e fora do computador do fundador; cópias e registros técnicos novos (4.15) | Contratos com os fornecedores e transferência internacional (seção 5) |
| E-mails de acesso pelo Resend | 10b-2 | E-mail de quem tem conta e o conteúdo da mensagem | Mais um suboperador, com registros nos Estados Unidos (4.15) |
| Planilha e fotos do cadastro inicial pelo Google Drive | No piloto | Os dados e as fotos dos alunos, por poucos dias, fora do app | Mais um suboperador, sem escolha de país (4.15) |
| Cobrança integrada (Asaas ou Mercado Pago) | 09b, depois do piloto | Dados de cobrança enviados a terceiros | Mais um suboperador a listar no contrato (`docs/ARCHITECTURE.md`) |
| Monitoramento externo de erros | A reavaliar depois do primeiro mês (D-10b-4) | Dados técnicos do erro | Mais um suboperador, se entrar |
| Avaliação técnica | Evolução | Avaliações e "observações privadas" de desempenho | Nova categoria; avaliar necessidade |
| Inteligência artificial | Sem data | Nenhum definido | Graduação nunca é automática, e dado real de aluno não vai a IA (`CLAUDE.md`) |

### 4.12 Arquivos (Storage)

| Pasta (bucket) | O que guarda | Titular | Quem vê | Quem envia e apaga | Retenção hoje e como sai |
|---|---|---|---|---|---|
| `student-photos` (privada) | Foto do aluno, até 2 MB, com nome de arquivo aleatório | Aluno, inclusive menor | Dono, Admin e Prof. | Os mesmos. Foto em uso não se apaga por fora da ficha | Trocar ou remover apaga o arquivo antigo. Se essa limpeza falhar, sobra um arquivo sem uso, a apagar à mão (o caminho vai para o registro do servidor). Arquivar o aluno não apaga |
| `academy-assets` (privada) | Logo do certificado, até 1 MB | Academia | Dono, Admin e Prof.; no portal, só o logo do certificado que está valendo | Só o Dono; logo em uso não se apaga | Logos não usados ficam (limpeza pendente) |
| `site-assets` (**pública**) | Logo do site, até 1 MB | Academia | Qualquer pessoa que tenha o endereço | Só a Equipe BeltFlow | Trocar o logo apaga o anterior; falhou, sobra para apagar à mão |

O serviço de arquivos guarda também o código da conta de quem enviou e a data. O PDF do certificado não é guardado: é montado na hora (4.14).

### 4.13 O que fica no navegador

| O quê | O que guarda | Quem vê | Quanto tempo fica |
|---|---|---|---|
| Cookies de sessão `sb-*` | A credencial da sessão, com o e-mail e o nome da própria pessoa | Só o servidor do app: o cookie é fechado a programas da página (HttpOnly) e, na produção, só viaja por conexão segura (Secure) | "Sair" apaga. Sem "Sair", o cookie dura até 400 dias, contados de novo a cada renovação da sessão |
| Cookie de aparência `beltflow-theme` | Só a versão visual escolhida (`light`, `dark` ou `blue`); nada sobre a pessoa | O servidor do app, para a página já sair na cor certa. Também HttpOnly e, na produção, Secure | Nasce só quando a pessoa escolhe em Minha conta e dura 1 ano, contado de novo a cada escolha. "Sair" não apaga: é uma preferência do aparelho |
| Marcações da chamada ainda não confirmadas (memória da aba, `sessionStorage`) | Código do aluno, marcação e número de ordem; para aluno avulso, também nome, matrícula e a marca de menor; e o rótulo da aula (turma, dia e horário). Serve para não perder a chamada com conexão ruim | Só a aba de quem fez a chamada | Até 12 h; some ao fechar a aba; "Sair" apaga (`src/components/classes/roll-store.ts`) |
| Pergunta "Mandou?" depois de abrir o WhatsApp (memória da aba, `sessionStorage`) | Só o código do aviso, sem nome nem contato | Só aquela aba | Some quando a pessoa responde ou fecha a aba; o "Sair" não apaga |
| Histórico do navegador | O endereço das páginas, com o código da ficha, o nome digitado na busca (`?q=`) e o código de um convite ou link de e-mail, que vale uma vez | Quem usa o mesmo aparelho | Conforme o navegador |
| Arquivos baixados | O `.zip` da exportação, os certificados e as planilhas da importação (4.14) | Quem usa o mesmo aparelho | Até a pessoa apagar |

O site público da academia não usa cookies. O app não guarda mais nada no navegador (nem `localStorage`, nem banco local, nem funcionamento sem internet). Base legal (sugestão a validar): para os cookies de sessão, execução de contrato, por serem estritamente necessários; para o de aparência, legítimo interesse, porque só existe a pedido da própria pessoa; para a memória da aba, legítimo interesse ou execução de contrato da academia.

### 4.14 O que sai do sistema

| Saída | O que leva | Quem gera | Para onde vai | Observações |
|---|---|---|---|---|
| Exportação da academia (`.zip` com doze planilhas) | **Alunos** (nome, nascimento, e-mail, telefone, situação, matrícula, faixas, "não contatar" e ciência), **responsáveis**, **vínculos**, **turmas** (com o professor padrão), **presenças**, **graduações** (com a observação e o nome de quem aprovou), **mensalidades** (com o motivo do cancelamento), **pagamentos** (com a referência e o motivo do estorno), **certificados** (só a lista) e **interessados** (contato, mensagem, primeiro nome e idade da criança, inclusive os pedidos em quarentena), mais os **números de antes** e os **recados** do Mural (com os vencidos e os tirados, sem o autor) | Só o Dono, até 3 por hora por academia, também com a academia suspensa (D-S10-3) | O aparelho do Dono | A BeltFlow não guarda o arquivo, só quem exportou e quando. Células protegidas contra fórmula escondida. O que não vai está abaixo |
| Certificado em PDF | Nome do aluno, faixa e grau, data, nome e cidade da academia, nome, faixa e grau de quem aprovou, textos e assinaturas extras | Dono, Admin e Prof., um a um ou todos os de um dia; no portal, o aluno adulto e o responsável, só o que está valendo | Abre no navegador; quem abre pode salvar e imprimir | Montado na hora e não guardado. Sem foto. O cancelado sai marcado como cancelado |
| E-mails de acesso | O endereço da pessoa e um link de uso único (4.1) | O serviço de login, quando a pessoa cria a conta, pede senha nova ou troca a senha | Hoje, um servidor de teste no computador. Na produção, o Resend | São os únicos e-mails do sistema. A BeltFlow não envia convite, cobrança nem aviso |
| WhatsApp, ligação e e-mail pelo aparelho | No interessado, só o telefone. No aviso, o telefone e um texto com o primeiro nome de quem recebe, o primeiro nome do aluno, o nome da academia, os dias sem treino ou de atraso, o valor e o vencimento (`src/lib/actions/messages.ts`). Na ficha, o telefone ou o e-mail. No recado do Mural, o título, as turmas e o texto, copiados para a pessoa colar onde quiser | A pessoa da equipe, ao tocar no botão | O aplicativo do aparelho dela. No WhatsApp, o número e o texto passam pela Meta | **Quem envia é a pessoa, não a BeltFlow.** Os convites da equipe e do portal também são links que a pessoa copia e manda |
| Planilhas da importação | Linha, nome completo, data de nascimento, resultado e motivo (`previa-importacao-alunos.csv` e `resultado-importacao-alunos.csv`) | Dono e Admin | O aparelho de quem importou | Montadas no navegador; a BeltFlow não guarda |
| Site da academia | O conteúdo publicado (4.10c) | A Equipe BeltFlow escreve; o Dono publica | Qualquer pessoa na internet | Sem nome de aluno |
| Lista de quem pede para ver os próprios dados (`.csv`) | Tudo o que o banco guarda de um aluno e dos responsáveis dele, inclusive observações, histórico e registro de acessos, com o que é de outra pessoa marcado. Sem senha, códigos nem a foto (só o caminho) | Quem opera o banco, a pedido da academia (`supabase/production/06_subject_access.sql`) | O computador de quem opera, a academia, por uma pasta do Google Drive (a confirmar), e quem pediu | Fora do app. Apagada quando a academia confirma a entrega (`docs/OPERATIONS.md`, seção 8) |

**O que a exportação não leva hoje:** matrículas em turma; o plano de cada aluno, com início, fim, desconto ou bolsa e a observação (a mensalidade leva só o nome do plano e o valor descontado); campeonatos; observações da equipe; histórico de situação e motivos; histórico do interessado; avisos e contatos feitos; justificativa, critérios, exceções e motivo de anulação da graduação; auditoria; fotos; PDFs; senhas e dados de acesso. A tela e o arquivo LEIAME listam os 17 itens que ficam de fora (`EXPORT_EXCLUDED`, em `src/lib/export/academy.ts`), e um teste acusa tabela com dado de aluno que não esteja nem na exportação nem nessa lista.

### 4.15 Cópias de segurança e registros técnicos

**Nenhuma destas cópias existe hoje com dado de aluno.** A tabela diz o que passa a existir quando a produção subir para a nuvem; o ambiente de teste (seção 5) só tem dados inventados e a conta do fundador. Os prazos dos fornecedores vêm das páginas oficiais deles, lidas em 22/12/2026, e precisam ser conferidos de novo no plano contratado.

| Cópia ou registro | O que carrega | Onde fica e quem acessa | Prazo e como sai |
|---|---|---|---|
| Cópia diária do Supabase | O banco inteiro, com as contas de login. Fotos e logos não entram | No Supabase; quem opera o banco | 7 dias no plano Pro (https://supabase.com/docs/guides/platform/backups); vence sozinha |
| Cópia própria, pasta `beltflow-copias` | O banco inteiro, com as contas de login (`scripts/backup-cloud.mjs`). **O programa não cifra o arquivo** | No computador do fundador, fora do repositório e fora do OneDrive: o programa recusa os dois | **30 dias, confirmados pelo fundador em 23/12/2026** (`docs/OPERATIONS.md`, seção 1). Sai apagando a pasta à mão |
| Pasta de fotos baixada pelo painel, uma vez por mês | Fotos de alunos, inclusive de menores, e logos | No mesmo computador, junto da cópia do banco | O mesmo prazo de 30 dias. Sai à mão |
| Planilha e fotos que a academia manda para o cadastro inicial | Nome, nascimento, contatos, responsável, turma, plano, faixa e fotos de alunos, inclusive de menores | Numa pasta do **Google Drive da BeltFlow** (conta gratuita), compartilhada só com o dono da academia, e no computador do fundador. Não se escolhe o país | **7 dias depois que a academia confere, escolhidos pelo fundador em 23/12/2026.** Sai à mão, e cada um apaga o que enviou: o arquivo é de quem o pôs na pasta, e a lixeira do Drive guarda 30 dias se ninguém esvaziar (https://support.google.com/drive/answer/2375102) (`docs/ASSISTED_SETUP.md`) |
| Banco descartável durante a conferência da cópia | Tudo o que a cópia tem | No mesmo computador, separado do banco dos testes. Nem durante a conferência outro programa vê uma linha | Alguns segundos: some sozinho no fim, dando certo ou errado (`scripts/verify-backup.mjs`) |
| Registros técnicos (logs) do Supabase | Consultas do app: o endereço, que traz o nome buscado, e o IP e o navegador (nesse caso, os do servidor do app). Login: e-mail e IP. Arquivos: o caminho da foto ou do logo, com o IP e o navegador de quem abriu | No Supabase; quem opera o banco | 7 dias no plano Pro (https://supabase.com/docs/guides/telemetry/logs); a conferir no plano contratado. Vencem sozinhos |
| Registros técnicos (logs) da Vercel | O endereço da página, com o código da ficha e o que vem depois de `?` (o nome buscado), o navegador e as linhas escritas pelo app (4.10). O IP passa pela hospedagem | Na Vercel; quem tem acesso à conta da BeltFlow | 1 dia no plano Pro, ou 30 dias com o adicional Observability Plus (https://vercel.com/docs/logs/runtime); a conferir no plano contratado. Vencem sozinhos |
| Registros do Resend | O endereço de quem recebe e o conteúdo de cada e-mail de acesso, inclusive o link. Ficam nos **Estados Unidos**, qualquer que seja a região de envio (https://resend.com/docs/dashboard/domains/regions) | No Resend; quem tem acesso à conta da BeltFlow | 30 dias (https://resend.com/docs/knowledge-base/account-quotas-and-limits); a conferir no plano contratado. Vencem sozinhos |

Base legal (sugestão a validar): legítimo interesse, para a segurança e a recuperação dos dados (art. 46).

**Restaurar uma cópia traz de volta o que foi apagado.** Por isso o roteiro manda anotar cada pedido de exclusão fora do banco, só com a data e o código do cadastro, e refazer as exclusões antes de reabrir o app (`docs/OPERATIONS.md`, seções 1 e 8).

### 4.16 Chave de serviço e acesso direto ao banco

Dois caminhos não passam pelas regras de leitura:

1. **A chave de serviço do Supabase.** É uma senha do servidor, que o app usa num único lugar: gravar o pedido do formulário do site (`src/lib/public/lead-intake.ts`). Desde a migration `20270101000100`, ela **não lê nem grava nenhuma tabela pela API**: só executa quatro funções (gravar o pedido do site, anonimizar interessados antigos, apagar avisos antigos e fazer a rodada noturna dos avisos). **Ela ainda alcança** as contas de login (listar os e-mails e gerar um link que entra como qualquer pessoa) e todos os arquivos, inclusive as fotos. Na produção, ficará guardada como segredo na hospedagem. Se vazar, o roteiro está em `docs/OPERATIONS.md`, seção 6.
2. **O painel do Supabase e os comandos diretos no banco.** Quem opera o banco vê e muda tudo: dados das academias, contas, arquivos e auditoria. **O sistema não registra o que foi lido por esse caminho.** Ver seção 7, item 6.

### 4.17 Conferência tabela por tabela

As 62 tabelas do banco da BeltFlow, para o advogado ver que cada uma foi olhada. "Quem lê direto" é quem consegue ler a linha pela API. "Só por função" quer dizer que a tabela é fechada e uma função mostra a parte que cabe a cada papel. Nas tabelas com autor, ele é o código da conta (4.1). Ficaram de fora só os códigos internos que não apontam para pessoa, como o que evita gravar o mesmo pagamento duas vezes.

| Tabela | O que tem de pessoal | Quem lê direto | Auditoria | Seção |
|---|---|---|---|---|
| `academies` | Nome da academia, autor | Membros e Equipe BeltFlow | Sim | 4.2 |
| `academy_counters` | Sem dado pessoal (contador do número de matrícula) | Ninguém | Não | — |
| `academy_invitations` | E-mail do convidado, papel, quem convidou e quem aceitou | Dono e Admin, sem o código do convite | Sim, sem o código | 4.3 |
| `academy_memberships` | Conta, papel, permissões, quem convidou | Membros; removidos, só Dono e Admin | Sim | 4.3 |
| `academy_settings` | Telefone, cidade e UF da academia | Membros | Sim | 4.2 |
| `academy_sites` | Contatos, textos livres e logo; quem publicou, tirou do ar ou alterou | Membros e Equipe BeltFlow; o publicado é público | Sim | 4.10c |
| `alert_events` | Nota livre, canal, resultado, autor | Só por função | Não | 4.10d |
| `alert_settings` | Só o autor da mudança | Membros | Sim | 4.10d |
| `alerts` | Código do aluno, da mensalidade ou do interessado, e o fato | Só por função | Não | 4.10d |
| `announcement_classes` | Sem dado pessoal (as turmas de cada recado) | Membros | Sim | 4.10g |
| `announcements` | Título e texto livres, quem publicou e quem alterou | Membros | Sim | 4.10g |
| `attendance` | Presença do aluno, quem marcou | Dono, Admin e Prof. | Sim | 4.6 |
| `attendance_mark_clock` | Código do aluno, da aba e de quem marcou | Ninguém | Não | 4.6 |
| `audit_logs` | Cópia das linhas das tabelas auditadas, quem mudou | Só por função | É o próprio histórico | 4.9 |
| `belt_levels` | Sem dado pessoal (faixas e critérios) | Dono, Admin e Prof. | Sim | 4.7 |
| `belt_systems` | Só quem revisou os critérios | Dono, Admin e Prof. | Sim | 4.7 |
| `certificate_counters` | Sem dado pessoal (contador do número do certificado) | Ninguém | Não | — |
| `certificate_settings` | Nome e função de quem assina, textos livres, autor | Dono e Admin | Sim | 4.8b |
| `certificates` | Cópia do dia com o nome do aluno e de quem aprovou; motivo livre do cancelamento; quem emitiu e quem cancelou | Dono, Admin e Prof. | Sim | 4.8b |
| `championships` | Nota livre, autor (o autor não é legível) | Catálogo: Dono, Admin e Prof. de qualquer academia e Equipe BeltFlow. Eventos próprios: Dono, Admin e Prof. da academia | Sim | 4.10e |
| `class_enrollments` | Aluno, datas, quem matriculou e quem encerrou | Membros | Sim | 4.6 |
| `class_schedules` | Sem dado pessoal (dias e horários) | Membros | Sim | 4.6 |
| `class_sessions` | Professor da aula, quem abriu, fechou ou cancelou, motivo livre | Membros | Sim | 4.6 |
| `classes` | Professor padrão, nome livre da turma, autor | Membros | Sim | 4.6 |
| `competition_entries` | Aluno, faixa, divisão de idade, nome da categoria de peso, autor | Só por função | Sim | 4.10e |
| `competition_results` | Colocação do aluno, nota livre, autor | Só por função | Sim | 4.10e |
| `data_exports` | Quem exportou e quando | Dono | Sim | 4.10g |
| `graduations` | Aluno, faixa, idade no dia, textos livres, nome de quem aprovou e de quem anulou | Dono, Admin e Prof. | Sim | 4.7 |
| `guardians` | Nome, nome para busca, e-mail, telefone, conta ligada, "não contatar", autor | Membros | Sim | 4.5 |
| `instructors` | Nome, faixa e grau do professor | Membros | Sim | 4.3 |
| `invoices` | Mensalidade do aluno, motivo livre do cancelamento, quem gerou e quem cancelou | Dono, Admin e Fin. | Sim | 4.8 |
| `lead_events` | Notas livres, resultado do contato, idade da criança, autor | Dono e Admin | Sim, com notas e resultado escondidos | 4.10c |
| `leads` | Nome, contatos, mensagem livre, primeiro nome e idade da criança, aceite, autor | Dono e Admin | Sim, com nome, contatos e mensagem escondidos | 4.10c |
| `membership_plans` | Descrição livre, autor | Dono, Admin e Fin. | Sim | 4.8 |
| `message_templates` | Texto livre, autor | Membros | Sim | 4.10d |
| `onboarding_dismissals` | Código da conta | A própria pessoa | Não | 4.10g |
| `payments` | Pagamento do aluno, referência livre, motivo do estorno, quem registrou e quem estornou | Dono, Admin e Fin. | Sim | 4.8 |
| `platform_admins` | Código da conta da Equipe BeltFlow | Ninguém | Sim | 4.2 |
| `platform_invoices` | Fatura da academia, motivo livre, autor | Só por função | Sim | 4.10f |
| `platform_payments` | Pagamento da academia, referência e motivo livres, autor | Só por função | Sim | 4.10f |
| `platform_plans` | Só o autor | Só por função | Sim | 4.10f |
| `platform_settings` | Instruções de pagamento e contato da BeltFlow, autor | Só por função | Sim | 4.10f |
| `platform_subscription_events` | Autor, motivo livre | Só por função | Não | 4.10f |
| `platform_subscriptions` | Observação interna livre, motivo da suspensão, autor | Só por função | Sim | 4.10f |
| `portal_invitations` | E-mail do cadastro, conta que aceitou, versão dos termos, quem criou e quem revogou | Dono, Admin e Prof., sem o código do convite | Sim, sem o código | 4.10b |
| `profiles` | Nome de quem tem conta | A própria pessoa e os colegas de equipe | Não | 4.1 |
| `public_rate_limits` | Código do IP do visitante | Ninguém | Não | 4.10c |
| `reported_baselines` | Quem informou, e a origem dos números em texto livre | Dono e Admin | Sim | 4.10g |
| `student_guardians` | Quem é responsável por quem, parentesco, quem vinculou e quem conferiu | Membros | Sim | 4.5 e 4.10b |
| `student_declared_belt_dates` | Datas da faixa e do grau declarados, autor | Dono, Admin e Prof. | Sim | 4.4 |
| `student_imports` | Quem importou, com as contagens | Dono e Admin | Sim | 4.10g |
| `student_notes` | Observação livre sobre o aluno, autor | Dono, Admin e Prof. | Não | 4.4 |
| `student_ranks` | Faixa e grau atuais do aluno | Dono, Admin e Prof. | Sim | 4.7 |
| `student_status_events` | Situação do aluno, motivo livre, autor | Membros, sem o motivo | Não | 4.4 |
| `student_subscriptions` | Plano do aluno, desconto ou bolsa, observação e motivo livres, autores | Dono, Admin e Fin. | Sim | 4.8 |
| `students` | O cadastro do aluno, inclusive nascimento, contatos, caminho da foto, conta ligada e ciência | Membros | Sim | 4.4 |
| `support_messages` | Texto livre, página de origem, autor | Só por função | Não | 4.10g |
| `private.action_rate_limits` | Código da academia ou da conta | Ninguém | Não | 4.10g |
| `private.audit_entities` | Sem dado pessoal (lista das tabelas auditadas) | Ninguém | Não | — |
| `private.audit_field_map` | Sem dado pessoal (o que o Histórico pode mostrar) | Ninguém | Não | — |
| `private.audit_value_labels` | Sem dado pessoal (nomes dos valores na tela) | Ninguém | Não | — |
| `private.official_belt_rule_rows` | Sem dado pessoal (a regra oficial de faixas) | Ninguém | Não | — |

Além destas, o Supabase tem as próprias tabelas: as contas e sessões (4.1) e a lista dos arquivos (4.12).

## 5. Onde os dados ficam fisicamente

- **No computador do fundador:** o **Supabase local**, em contêineres Docker (portas 55320 a 55329, `supabase/config.jsonc`). `npm run db:reset` apaga tudo e recria com dados inventados. E-mails de login ficam presos no servidor de teste local.
- **No ambiente de teste na nuvem, desde 24/12/2026** (`docs/TEST_ENVIRONMENT.md`): o projeto `beltflow-dev` no Supabase (plano gratuito, São Paulo, organização BeltFlow Teste) e a prévia da branch `develop` na Vercel (plano gratuito, fechada pelo login dela). Só há dados inventados e a conta do próprio fundador, e a regra é nunca pôr ali um aluno de verdade.
- **Produção: ainda não existe.** O projeto `beltflow-prod` nasce na semana da subida (05/02/2027), e até lá https://beltflow-wheat.vercel.app/ publica a branch `main`, que **não tem o app** (só a documentação de planejamento). O planejado, aprovado em 21/12/2026: Supabase na região **South America (São Paulo)** e Vercel, os dois em plano pago; funções da Vercel em **`gru1` (São Paulo)**; e-mails de acesso pelo **Resend** (`docs/CLOUD_RUNBOOK.md`). Mesmo com servidores no Brasil, os três são empresas estrangeiras: suporte, cópias, registros, rede de entrega e subcontratados podem envolver **transferência internacional** (arts. 33 a 36). O Resend guarda os registros nos Estados Unidos (4.15). No cadastro inicial, a planilha e as fotos passam também pelo **Google Drive**, outra empresa estrangeira, sem escolha de país (4.15). O advogado deve confirmar nos termos e no contrato de tratamento de dados (DPA) de cada fornecedor e definir o mecanismo.
- **GitHub:** o repositório `beltflow-rj/beltflow` é **público** (conferido em 23/12/2026; decisão temporária D11, tornar privado antes de dados reais). O `supabase/seed.sql` só tem dados inventados (nomes com "(fictício)" ou "(teste)", e-mails `@beltflow.test`, telefones com DDD 20, que não existe). As capturas de tela em `docs/sprints/` vêm desses dados. As maquetes de design em `docs/design/referencias-v2/` mostram nomes e rostos que parecem ilustrativos; **o fundador deve confirmar que não são pessoas reais**.

## 6. Medidas de segurança existentes

Resumo de `docs/SECURITY.md` (cada controle tem teste ou revisão citados lá):

1. **Isolamento entre academias (multi-tenant):** as 57 tabelas que a API poderia alcançar têm a regra de leitura (RLS) ligada e negam tudo por padrão. Das 5 internas, 4 também têm; a quinta guarda só a regra oficial de faixas e não é acessível pela API. A academia vem sempre do endereço da página e é conferida no servidor (`requireAcademy`, `src/lib/data/academies.ts`), nunca do formulário; chaves compostas `(academy_id, ...)` impedem ligar dados de academias diferentes mesmo por comando direto. Testes negativos entre academias em `supabase/tests/database/` (por exemplo `02`, `06`, `12`, `16`, `21`, `29`, `31` e `36`).
2. **Matriz de papéis** duplicada no banco (`private.can_manage_role`, `private.require_role`) e no app (`src/lib/permissions/roles.ts`), testada nos dois lados. Exemplos de minimização: o financeiro não lê observações, fotos, detalhe da chamada nem graduação; o professor não vê dinheiro.
3. **Escrita por funções do banco** que conferem o usuário e o papel, com as duas exceções da legenda da seção 4 (o próprio nome e o nome da academia). O visitante sem conta não lê tabela nenhuma: só executa uma função, a que devolve o site publicado (`public_site`). O pedido do formulário é gravado pelo servidor do app.
4. **Auditoria** automática em 44 tabelas (4.9).
5. **Históricos imutáveis:** situação do aluno, graduações, certificados e pagamentos não se apagam nem se alteram pelo app (só anulação, cancelamento ou estorno, com motivo).
6. **Fotos:** pasta privada, entregues por uma rota do app que confere quem pediu (sem link), imagem regravada sem os dados escondidos do arquivo, sem sobrescrita.
7. **Login:** sessão validada no servidor (`getClaims`); cookies HttpOnly e Secure; senha forte; e-mail confirmado; mensagens que não revelam se o e-mail existe; convites com o código guardado só embaralhado.
8. **Erros:** o banco devolve chaves, traduzidas em `src/lib/errors.ts`; o usuário nunca vê erro bruto.
9. **Proteções do navegador:** HSTS, X-Frame-Options, nosniff, Referrer-Policy e Permissions-Policy (`next.config.ts`), e a política de segurança de conteúdo (CSP), que limita o que a página pode carregar (`src/lib/http/csp.ts`).
10. **Limite de tentativas:** os do serviço de login (login, cadastro, e-mails) e os próprios. Por academia e por hora: 20 importações, 60 prévias, 3 exportações e 30 convites. "Fale com a BeltFlow": 10 por hora por pessoa. Formulário do site: por conexão e por academia (4.10c).
11. **Prova dos testes:** sabotagens propositais do banco e mutações do código, que os testes pegam (`scripts/pgtap-sabotage.mjs`, `scripts/db-mirror-mutations.mjs`), e revisões de segurança independentes a cada sprint.
12. **Cópia e restauração ensaiadas:** testadas no computador, com dados inventados. No ensaio do programa que copia a nuvem, em 21/12/2026, 97 tabelas e 3.143 linhas voltaram iguais (`docs/OPERATIONS.md`, seção 1). O teste com a nuvem de verdade é no dia da subida.

**Pendências já conhecidas** (`docs/SECURITY.md`): credencial de acesso copiada vale até vencer, mesmo depois do "Sair" (1 h no local, 30 min na produção); cadastro público aberto sem CAPTCHA; verificação em duas etapas desligada; revisão humana de segurança antes do piloto. Deste inventário: a cópia no computador do fundador não é cifrada pelo programa, e o disco ainda precisa ser cifrado (BitLocker, item 17 da seção 7).

## 7. Lacunas e decisões para o jurídico (em ordem de prioridade)

1. **Exclusão a pedido do titular (art. 18, VI).** O app só arquiva; o interessado, o Dono apaga na hora. Para aluno e responsável existe uma função que só quem opera o banco executa, a pedido, com prévia (`supabase/production/03_erase_student.sql`). Ela apaga o que identifica a pessoa, inclusive nas cópias da auditoria, e mantém, sem nome, os fatos da academia (aulas dadas, faixas, valores pagos). **Ainda ficam, sem nome:** número e data de matrícula; idade em anos e faixa declarada dentro dos critérios de cada graduação; e a idade informada pelo interessado de origem. A foto e a conta de login saem à mão, no painel, e as cópias de segurança no prazo delas. O nome escrito num texto livre que não é da ficha, como um recado do Mural, quem opera procura e tira à mão, seguindo o roteiro. O PDF de certificado já baixado está com quem baixou. **Decisão jurídica:** o que se apaga, o que pode ficar sem nome e o que fica por obrigação legal ou defesa de direitos.
2. **Retenção e prazos.** No banco, só quatro coisas têm prazo hoje: interessado sem atividade (180 dias), pedido em quarentena (7 dias), aviso fechado (13 meses) e contagem por IP (24 h, com a ressalva de 4.10c). As rotinas que apagam os três primeiros só passam a rodar sozinhas na produção. **O resto não expira:** alunos cancelados ou arquivados e as fotos deles, observações, convites vencidos, auditoria, mensagens de suporte, contas sem academia e tudo da academia que encerrou o contrato. Definir prazos por categoria (ex.: depois do cancelamento da matrícula, depois do fim do contrato com a academia) e o que a lei obriga a guardar no financeiro.
3. **Dados de menores e consentimento do responsável (art. 14).** O sistema exige responsável legal **vinculado** para menor ativo e para foto, mas: não registra o consentimento em si (quem, quando, para quê); não verifica a condição de responsável no cadastro (a conferência pessoal só é exigida para o portal, e não guarda documento); trata criança e adolescente igual. O advogado deve definir a base legal (considerando o Enunciado CD/ANPD nº 1/2023), o que registrar e se o cadastro precisa de uma etapa do responsável.
4. **Foto do aluno.** Definir a base (consentimento e direito de imagem), a forma de colher e de revogar, e o que acontece com a foto quando o aluno sai. Hoje, arquivar não apaga a foto. Com a academia suspensa, a equipe ainda consegue tirá-la. Com a produção no ar, uma cópia irá para o computador do fundador uma vez por mês (4.15).
5. **Texto livre e risco de dado sensível (art. 11).** O modelo evita dados de saúde, mas há campos em que a pessoa escreve o que quiser.
   - **Avisam para não escrever dado de saúde:** observações, motivo de situação, textos da graduação, motivo de cancelamento do certificado, motivo de anulação do plano, notas de interessado e de aviso, mensagem do formulário do site, "Fale com a BeltFlow" e o recado do Mural (que avisa também sobre nome e dinheiro).
   - **Não avisam:** motivo de cancelamento da aula, motivo de cancelamento da mensalidade, motivo do estorno, observação do plano do aluno, e notas de campeonato e de resultado. A referência do pagamento avisa só sobre dado bancário.
   - **Decidir:** proibir dado de saúde no app, ou permitir com base do art. 11, aviso e controles próprios. Observação e motivo de situação não têm correção nem exclusão.
6. **Acesso da equipe BeltFlow.** No **cadastro inicial**, uma pessoa da BeltFlow entra como Administrador, por convite do dono, e vê e altera os dados até o dono retirar o acesso (`docs/ASSISTED_SETUP.md`). As alterações ficam no histórico com o nome dela; as leituras, não. Fora disso, pelo app, a Equipe BeltFlow não vê dados das academias. Mas quem opera o banco vê tudo, e **leituras não são registradas** (4.16). O rascunho do termo do piloto propõe avisar a academia antes e anotar o que foi feito (`docs/legal/PILOT_TERMS_DRAFT.md`, seção 6). Definir no contrato quando a BeltFlow pode acessar (suporte, incidente, exclusão a pedido), com que autorização da academia e como fica registrado.
7. **Acesso e portabilidade para o titular (art. 18, I, II e V).** O portal mostra uma parte dos dados ao aluno adulto e ao responsável (4.10b), e o Dono exporta os da academia (4.14). Para a cópia completa de uma pessoa só, quem opera o banco tira, a pedido da academia, uma lista de tudo o que o banco guarda do aluno e dos responsáveis dele, ou só de um responsável (`supabase/production/06_subject_access.sql`). Ela só lê e **marca o que é de outra pessoa**: o outro responsável, quem escreveu, registrou ou aprovou, e os textos livres. A academia confere e tira antes de entregar (`docs/OPERATIONS.md`, seção 8). **Fica de fora:** a foto e o PDF do certificado, que são arquivos à parte; o apelido ou só o primeiro nome escrito num texto livre, e o nome escrito na ficha de outro aluno, que o banco não sabe de quem são. **Decisão jurídica:** o prazo (o roteiro usa 15 dias, do art. 19, II) e desde quando se conta; o formato (hoje, uma planilha); o texto que diz para que cada dado serve e com que critério, que o mesmo artigo pede e a lista não traz; se as observações da equipe, o nome de quem registrou e o histórico de alterações entram; e quem responde: a academia, como controladora, com apoio da BeltFlow, e a BeltFlow pela conta de acesso.
8. **Incidente de segurança (art. 48).** Há um roteiro técnico para chave vazada (`docs/OPERATIONS.md`, seção 6), mas não um plano de aviso: quem detecta, quem avisa a academia, em quanto tempo, e quem comunica a ANPD e os titulares. Precisa constar no contrato academia–BeltFlow.
9. **Contrato academia–BeltFlow (DPA / acordo de tratamento).** Papéis (seção 2), instruções, sigilo, suboperadores (Supabase, Vercel, Resend e, no cadastro inicial, Google; no futuro, pagamento e monitoramento; o GitHub guarda só o código, sem dado real), apoio aos direitos dos titulares, uso de dados para métricas OaaS e estudo de caso, e devolução e eliminação dos dados no fim do contrato. A devolução existe (a exportação do Dono). A eliminação também, desde 23/12/2026: quem opera o banco apaga todos os dados de uma academia com o contrato encerrado (`supabase/production/04_erase_academy.sql`). Ficam o nome e o endereço dela no sistema, e a assinatura com a BeltFlow (faturas, pagamentos e histórico). As contas de login e as pastas de arquivos saem no painel, e as cópias de segurança, no prazo delas. **Falta decidir:** o prazo, e o que a academia ou a BeltFlow precisa guardar antes de apagar.
10. **Transferência internacional.** As regiões já foram escolhidas (São Paulo), mas os três fornecedores são estrangeiros, e o Resend guarda os registros nos Estados Unidos. O Google Drive, usado no cadastro inicial, também é estrangeiro, e o contrato de tratamento de dados do Google é o dos serviços para empresas: a página dele não fala da conta gratuita (https://cloud.google.com/terms/data-processing-addendum, lida em 23/12/2026). Avaliar os termos de cada um e definir o mecanismo (seção 5).
11. **Registro das operações (ROPA, art. 37).** Este inventário pode servir de base; precisa ganhar as bases legais e os prazos decididos pelo advogado e ser mantido a cada sprint.
12. **Encarregado (DPO, art. 41).** Definir quem será o encarregado da BeltFlow (avaliar a dispensa para agentes de pequeno porte, Resolução CD/ANPD nº 2/2022) e orientar as academias sobre o delas.
13. **Cookies.** Hoje só os cookies de sessão do login (`sb-*`, necessários), o de aparência (`beltflow-theme`, só quando a pessoa escolhe uma cor) e dois usos da memória da aba do navegador (4.13). O site público da academia não usa cookies. Sem analytics nem publicidade. Um banner de consentimento não parece necessário agora, mas a política precisa descrevê-los; volta a ser tema se entrar analytics.
14. **Texto de ciência do cadastro.** Substituir o texto provisório (`src/lib/students/domain.ts`) pelo texto jurídico. O banco guarda o nome da versão confirmada em cada aluno, e o app guarda o texto de cada versão. O de hoje cita matrícula, presença, graduação, certificados, campeonatos, cobrança e contato. **Decisão jurídica:** se deve falar da foto.
15. **Textos provisórios que prometem demais ou contam de menos.**
    - **Portal** (`src/components/portal/terms.ts`, versão `2026-12-portal-provisorio-4`): já cita campeonatos, os recados do Mural e o último acesso, e não promete mais avisar quando mudar. Os recados são texto livre da academia e podem falar de outro aluno: ver se a frase sobre isso basta. Ainda não cita o IP e o navegador que o serviço de login pode guardar.
    - **Site** (`src/components/site/legal.ts`, versão `2026-12-site-provisorio-2`): já diz o que fica depois de 180 dias e que as cópias de segurança vencem depois. Ainda não cita que ficam também a origem do pedido e se era para o filho, nem que as notas de quem virou aluno são apagadas na matrícula. Diz que o código do IP "não volta ao endereço original"; ver a ressalva em 4.10c.
    - **Mensagens prontas** (`src/lib/actions/messages.ts`): os textos de ausência e de cobrança esperam a mesma revisão.
    - **Novo aceite:** quem aceitou uma versão antiga não é chamado a aceitar a nova (P5). Decidir quando é preciso pedir de novo.
16. **Equipe da academia sem termos.** Dono, admin, professor e financeiro criam a conta sem ver termo de uso nem política de privacidade (P1). Definir o texto e a forma do aceite.
17. **Cópias de segurança.** Um pedido de exclusão não alcança as cópias já feitas (4.15). Decidir se basta esperar que vençam (7 dias as do Supabase, 30 dias as do computador) e o que responder ao titular. Decidir também se a cópia no computador do fundador é aceitável como está: ela tem o banco inteiro e fotos de menores, sem cifra do programa. O fundador decidiu cifrar o disco (BitLocker) antes do primeiro dado real.

### Falhas de privacidade encontradas no código

As três primeiras estavam abertas na primeira versão deste documento (19/12/2026) e foram corrigidas no mesmo dia; ficam aqui como histórico. A quarta foi resolvida em 23/12/2026. Nenhuma expunha dados entre academias.

1. **O aviso do motivo de situação mandava dado de saúde para as observações.** Corrigida na tela (`status-form.tsx` e `note-form.tsx`, em `src/app/app/[academySlug]/students/[studentId]/`): os dois campos agora dizem que o texto não pode ser apagado e pedem para não registrar dados de saúde. Continua valendo que observação não se edita nem se apaga (itens 1 e 5 acima).
2. **A regra "foto de menor só com responsável legal" só valia no envio da foto.** Corrigida na migration `20261223000500_minor_photo_guardian.sql`: o banco recusa tirar o único responsável legal de um menor com foto, e recusa a troca da data de nascimento que deixaria um menor com foto e sem responsável.
3. **A auditoria entregava a dono e admin linhas inteiras, com valores antigos.** Corrigida na migration `20261225000100_audit_feed.sql`: ninguém mais lê a tabela pela API, e o Dono vê só os campos liberados (4.9).
4. **O histórico de uma academia apagada ficava sem dono e aparecia para a Equipe BeltFlow.** Resolvida na migration `20270101001400_erase_academy.sql`: a exclusão apaga o histórico da academia junto, e fica só uma linha sem conteúdo dizendo que ela foi apagada.
