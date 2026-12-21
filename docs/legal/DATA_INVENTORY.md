# Inventário de dados pessoais (LGPD) — BeltFlow

> **Para quem é este documento:** o fundador, um amigo de confiança e o advogado (OAB) que vai escrever a política de privacidade, os termos de uso e o contrato entre a academia e a BeltFlow.
> **Como foi feito:** lendo o código do repositório (migrations, configuração do Supabase, camada de dados, ações do servidor e fluxo de login) e a documentação do projeto. Cada afirmação aponta o arquivo onde pode ser conferida. Caminhos relativos à raiz do repositório.

---

## 1. Aviso

- **Isto não é parecer jurídico.** É um levantamento técnico do que o sistema guarda, onde, para quê e quem vê. As colunas "base legal" e "papéis" trazem **sugestões para o advogado avaliar**, sempre marcadas como "sugestão a validar". Quem decide é o advogado.
- **Estado em 19/12/2026**, branch `feature/sprint-05-finance` (Sprints 01 a 05 prontas no código; a Sprint 05, mensalidades, ainda aguarda a aprovação do fundador).
- **Ainda não há dado real de ninguém.** O sistema roda só no computador do fundador, com dados inventados (seção 5).
- **O que muda nas próximas sprints** (seção 4.11): certificados em PDF com cópia do nome do aluno (Sprint 06), leitura da auditoria só por uma tela com campos sensíveis ocultos (Sprint 06), portal do aluno e do responsável, site da academia e captação de interessados (CRM) (Sprint 07), alertas de ausência e inadimplência (Sprint 08), e no futuro cobrança por intermediador de pagamento, e-mail transacional próprio e monitoramento de erros. Este inventário precisa ser revisto a cada uma dessas entregas.

## 2. Papéis: quem é controlador e quem é operador (proposta a validar)

| Dados | Proposta | Raciocínio |
|---|---|---|
| Alunos, responsáveis, professores sem conta, turmas, chamada, graduação, mensalidades e observações de cada academia | **A academia é a controladora; a BeltFlow é a operadora** | É a academia que decide matricular, cobrar, graduar e o que anotar. A BeltFlow fornece a ferramenta e trata os dados por conta e ordem dela. No código, cada registro pertence a uma academia (`academy_id`) e só a equipe dela lê (RLS em todas as tabelas; seção 6). A equipe da BeltFlow (Super Admin) não tem acesso a esses dados pelo app (`docs/SECURITY.md`, controles da Sprint 01). |
| Conta de login (e-mail, senha, sessão), perfil (nome) e registros técnicos de acesso | **A BeltFlow é a controladora** | A conta é criada pela própria pessoa na BeltFlow (`src/features/auth/actions.ts`, `signUpAction`) e pode servir a mais de uma academia (`docs/PRD.md`, "Perfis"). A segurança do login e a prevenção de abuso são da plataforma. |
| Dados da academia como cliente da BeltFlow (nome, cidade, telefone, e-mail do dono no convite) e, no futuro, assinatura e cobrança da BeltFlow | **A BeltFlow é a controladora** | Relação comercial entre a BeltFlow e a academia. A cobrança da plataforma ainda **não existe** (`docs/ROADMAP.md`, Sprint 9). |
| Trilha de auditoria (`audit_logs`) | **Ponto para o advogado decidir** | Ela registra as ações feitas na academia (dado da academia), mas também serve à segurança da plataforma. Pode ser tratada como operação para a academia, com uso pela BeltFlow restrito a segurança e incidentes. |
| Métricas de resultado (OaaS) e estudo de caso | **Ponto para o advogado decidir** | O modelo de negócio prevê medir resultados das academias (`docs/OUTCOMES.md`) e fazer estudo de caso autorizado (`docs/BUSINESS.md`). Se a BeltFlow usar dados das academias para fins próprios (relatórios, marketing, melhoria do produto), nesse uso ela deixaria de ser só operadora. Hoje **nada disso está construído**. |
| Interessados (leads) do site e da recepção, e o conteúdo do site da academia (Sprint 07b) | **Proposta: academia controladora, BeltFlow operadora** | A academia decide contatar e matricular; o aviso de privacidade do site (`src/components/site/legal.ts`, provisório) diz isso ao visitante. O texto do site é editado pela equipe BeltFlow a pedido da academia (ADR-0012), por conta dela. |
| Contas de aluno e de responsável no portal e o aceite dos termos (Sprint 07a) | **A BeltFlow é a controladora da conta**; os dados mostrados no portal continuam da academia | O aceite registra a versão dos termos provisórios (`src/components/portal/terms.ts`). |

## 3. Titulares

| Titular | Existe hoje? | Como entra no sistema |
|---|---|---|
| **Aluno adulto** | Sim | Cadastrado pela equipe (dono, admin ou professor) em `create_student` (`supabase/migrations/20261219000100_students.sql`). **Não tem login** hoje (`students.profile_id` fica vazio até o portal). |
| **Aluno menor (criança ou adolescente)** | Sim | Mesmo cadastro. O banco calcula "menor de 18" pela data de nascimento no fuso da academia (`private.is_minor`) e exige responsável legal vinculado para o aluno ficar ativo e para guardar foto. **O sistema não distingue criança (até 12 anos incompletos) de adolescente**: trata todos como "menor". |
| **Responsável legal** | Sim | Cadastrado pela equipe (`create_guardian`, `create_and_link_guardian`). **Não tem login** hoje. |
| **Membro da equipe** (dono, admin, professor, financeiro) | Sim | Cria a própria conta (cadastro aberto, e-mail confirmado) e entra na academia por convite de uso único (`create_invitation`, `accept_invitation`). |
| **Professor sem conta** | Sim | Ficha em `instructors` sem vínculo de acesso (nome, faixa e grau), criada por dono ou admin. |
| **Pessoa convidada que ainda não aceitou** | Sim | Só o e-mail, no convite (`academy_invitations.email`). |
| **Equipe BeltFlow (Super Admin)** | Sim | Conta comum marcada em `platform_admins`, concedida só por SQL administrativo (`docs/DEPLOYMENT.md`, passo 6). |
| **Visitante do site / interessado (lead)** | **Não (futuro)** | Planejado para a Sprint 07 (site da academia e CRM). Hoje a página inicial pública não coleta nada. |

## 4. Inventário por categoria de dado

Legenda de papéis: **Dono**, **Admin**, **Prof.** (professor), **Fin.** (financeiro), **Super** (Super Admin da BeltFlow). "Quem acessa" vem das policies de RLS e das funções do banco; quando o app mostra menos que o banco permite, isso está dito. Escrita é sempre por funções do banco (RPC) que conferem o papel; nenhuma tabela aceita escrita direta pela API.

Todas as bases legais abaixo são **sugestão a validar**. Artigos citados são da Lei 13.709/2018 (LGPD).

### 4.1 Conta e login

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| E-mail, senha (só o hash), data de confirmação, último login | `auth.users` (schema interno do Supabase Auth) | Equipe, Super | Entrar no sistema, confirmar e-mail, recuperar senha | Só a própria pessoa lê o próprio e-mail (`getCurrentUser`, `src/lib/auth/session.ts`). O app não mostra o e-mail de colegas | Execução de contrato (termos de uso da BeltFlow), art. 7º, V | **Sem exclusão pelo app.** Não existe "excluir minha conta". Só um operador apaga pelo painel do Supabase | Senha mínima de 10 caracteres com letras e números; confirmação de e-mail obrigatória; cadastro público aberto; MFA desligado (`supabase/config.jsonc`, linhas 195 a 212 e 352) |
| Nome completo | `profiles.full_name` (cópia inicial em `auth.users.raw_user_meta_data`) | Equipe | Identificar quem fez cada ação | A própria pessoa e quem divide academia com ela (`profiles_select`, `20261218000100_foundation.sql`, linha 284) | Execução de contrato | Apagado em cascata se a conta for apagada pelo operador. **Cópias ficam** no histórico de graduação (`approver_name`, `voider_name`) e na auditoria | A pessoa edita o próprio nome em `/account` (`src/features/account/actions.ts`) |
| Sessão e tokens | Cookies `sb-*` no navegador (HttpOnly; Secure em HTTPS) e tabelas internas do Supabase Auth | Equipe | Manter a pessoa conectada | Só o servidor do app (`src/lib/supabase/cookie-options.ts`) | Execução de contrato; cookie estritamente necessário | Token de acesso vale 1 h; renovação com rotação (`config.jsonc`). "Sair" apaga os cookies deste aparelho (`src/app/auth/sign-out/route.ts`) | Pelas informações públicas do Supabase, as tabelas internas de sessão e de eventos de login podem guardar **IP e navegador (user agent)**. **Confirmar no projeto de nuvem** antes do piloto |
| Links de confirmação e de nova senha | E-mail enviado pelo Supabase Auth | Equipe | Confirmar o e-mail; recuperar a senha | — | Execução de contrato | Validade de 1 h (`config.jsonc`, `otp_expiry`) | Hoje os e-mails ficam presos num servidor de teste local (`local_smtp`), não saem do computador. Antes do piloto: SMTP próprio (`docs/DEPLOYMENT.md`, passo 8) |
| Fila de marcações da chamada ainda não confirmadas | `sessionStorage` da aba do navegador | Alunos | Não perder a chamada com conexão ruim | Só a aba de quem fez a chamada | Legítimo interesse ou execução de contrato (da academia) | Até 12 h; o "Sair" apaga (`src/components/classes/roll-store.ts`, `docs/SECURITY.md`) | Guarda ids de alunos e status; para alunos avulsos, também nome, matrícula e a marca de menor |

### 4.2 Academias, configurações e Super Admin

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Nome e endereço curto da academia (`slug`), situação | `academies` | Academia (pessoa jurídica; pode identificar o dono) | Identificar o cliente e montar os endereços do app | Membros da academia e Super (`academies_select`, foundation, linha 294) | Execução de contrato (academia–BeltFlow) | Sem exclusão pelo app | Super cria a academia (`create_academy`) |
| Telefone, cidade, UF, fuso, dia de vencimento padrão | `academy_settings` | Academia (o telefone pode ser pessoal do dono) | Contato e regras de data e cobrança | Todos os membros | Execução de contrato | Sem exclusão | Auditado |
| Marca de Super Admin | `platform_admins` | Equipe BeltFlow | Criar academias | Ninguém pela API; só funções internas | Execução de contrato / legítimo interesse | Sem exclusão pelo app | Concedida só por SQL; auditada |

### 4.3 Equipe e convites

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Vínculo com a academia: papel, situação, permissão de aprovar graduação, quem convidou | `academy_memberships` | Equipe | Controlar quem vê e faz o quê | Membros da academia; vínculos removidos só Dono e Admin | Execução de contrato (academia) | Remover membro só muda a situação para "removido"; a linha fica | Auditado |
| E-mail do convidado, papel, validade, quem convidou e quem aceitou | `academy_invitations` | Futuro membro | Convidar para a equipe | Dono e Admin (`academy_invitations_select`) | Legítimo interesse ou procedimentos preliminares de contrato, art. 7º, V | **Convites vencidos, revogados e aceitos ficam para sempre** | O token do convite (256 bits) é guardado **só como hash** SHA-256, nunca legível pela API; vale 7 dias; uso único; preso ao e-mail confirmado. A BeltFlow **não envia** o convite: o dono manda o link pelo canal que quiser (ex.: WhatsApp) |
| Ficha de professor: nome, faixa, grau, ativo | `instructors` | Professor (com ou sem conta) | Indicar o professor da turma e da aula; quem aprova graduação | Todos os membros, inclusive Fin. | Legítimo interesse / execução de contrato (academia) | Sem exclusão; desativar é marcar "inativo" | Auditado. Ficha de quem aprova graduação só o dono altera (`20261221000500_approver_profile_owner_only.sql`) |

### 4.4 Alunos

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Nome, data de nascimento, e-mail, telefone, número de matrícula, data de matrícula, situação (experimental, ativo, afastado, inativo, cancelado) | `students` | Aluno | Matrícula, contato, chamada, graduação (idade) e cobrança | **Todos os membros, inclusive Fin.**, todas as colunas (`students_select`, `20261219000100_students.sql`, linha 299; decisão registrada em `docs/DECISIONS.md`, "Ajuste de implementação") | Execução de contrato (aluno–academia), art. 7º, V. Para menores, ver 4.5 e seção 7 | **Nunca apagado pelo app.** "Arquivar" só esconde e pode ser desfeito (`set_student_archived`). A exclusão física por SQL de operador é bloqueada (`on delete restrict`) quando há matrícula em turma, presença, graduação, assinatura ou mensalidade | Minimização por decisão: **sem CPF, RG, endereço, gênero ou dados de saúde** (D-S2-5 em `docs/DECISIONS.md`). E-mail e telefone opcionais. A busca leva o nome digitado na URL (`?q=`), que pode ficar no histórico do navegador e nos logs da hospedagem (risco aceito em `docs/SECURITY.md`) |
| Faixa e grau **declarados** no cadastro | `students.declared_belt`, `declared_degree` | Aluno | Ponto de partida da graduação | Todos os membros | Execução de contrato | Travado depois da primeira graduação registrada | Não é dado sensível |
| Foto | Bucket privado `student-photos` no Storage (`academia/aluno/<uuid>.jpg`); caminho em `students.photo_path` | Aluno | Ajudar o professor a reconhecer o aluno | Dono, Admin e Prof. (policies do bucket, `20261219000300_security_hardening.sql`, linhas 128 a 139). **Fin. não vê.** Exibida por link assinado de 5 minutos (`src/lib/data/students.ts`, linha 219) | **Consentimento** (direito de imagem; para menor, de um dos pais ou do responsável, art. 14, §1º) | Trocar a foto apaga a anterior; "remover foto" apaga o arquivo. **Arquivar o aluno não apaga a foto** | Opcional. O servidor regrava a imagem e descarta EXIF e GPS (`src/lib/students/photo.ts`). Para menor, o banco exige um responsável legal **vinculado** (`minor_photo_requires_guardian`), mas **não registra o consentimento** do responsável. Ver privacidade na seção 7 |
| Registro de ciência do uso dos dados: versão do texto, quem confirmou e quando | `students.data_notice_version`, `data_notice_confirmed_by`, `data_notice_confirmed_at` | Aluno / responsável | Provar que o titular foi informado | Todos os membros | Transparência, art. 9º | Igual ao aluno | **Não é consentimento do titular**: é a equipe declarando que informou o aluno ou o responsável. Texto **provisório** `2026-12-provisorio` em `src/lib/students/domain.ts`, linhas 251 a 253, à espera do texto jurídico (D-S2-9) |
| Histórico de situação: de, para, quem e quando | `student_status_events` | Aluno | Histórico de matrícula | Todos os membros | Execução de contrato / legítimo interesse | **Imutável**: nem funções privilegiadas apagam (`forbid_change`) | — |
| Motivo da mudança de situação (texto livre, até 280) | `student_status_events.reason` | Aluno | Explicar trancamento, cancelamento etc. | Dono, Admin e Prof., só pela função `student_status_reasons`; Fin. não lê | Legítimo interesse | **Imutável** | A tela avisa "não registre dados de saúde" (ver a observação sobre esse aviso na seção 7) |
| Observações (texto livre, até 2000) | `student_notes` | Aluno | Anotações da equipe sobre o aluno | Dono, Admin e Prof.; **Fin. não lê** (`student_notes_select`, students.sql, linha 304) | Legítimo interesse; **se houver dado de saúde, base do art. 11** | **Não há edição nem exclusão** de observação pelo app nem por função do banco | Campo de maior risco de dado sensível (saúde, lesão, situação familiar). **Não é auditado.** Ver seção 7 |

### 4.5 Responsáveis e vínculos

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Nome, e-mail, telefone (ao menos um dos dois) | `guardians` | Responsável | Contato, autorização e cobrança do menor | Todos os membros, inclusive Fin. | Execução de contrato (o responsável contrata pelo menor) / legítimo interesse | **Sem exclusão.** Desvincular apaga o vínculo, não o cadastro | Prof. pode cadastrar responsável solto; vincular é de Dono e Admin |
| Vínculo: parentesco (mãe, pai, responsável legal, avô/avó, outro), se é responsável legal, quem vinculou | `student_guardians` | Aluno e responsável | Regra do menor (ativo e foto só com responsável legal) | Todos os membros | Idem | O desvínculo apaga a linha; a cópia fica na auditoria | O sistema **não verifica** se a pessoa é de fato o responsável legal: confia no que a equipe marca |

### 4.6 Turmas, matrículas, chamada e frequência

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Turma, grade, faixa etária da turma | `classes`, `class_schedules` | — (dado da academia) | Organizar aulas | Todos os membros | — | Arquivar | Não é dado pessoal, exceto o professor padrão |
| Matrícula em turma (início, fim, quem) | `class_enrollments` | Aluno | Saber quem deve estar na chamada | Todos os membros | Execução de contrato | Sem exclusão; desmatricular grava a data de fim | Auditado |
| Aula: data, professor, quem abriu, fechou ou cancelou, motivo do cancelamento (texto livre, 3 a 300) | `class_sessions` | Professor | Registro da aula | Todos os membros | Legítimo interesse | Sem exclusão | Auditado |
| Presença, falta ou falta justificada; avulso; quem marcou e quando | `attendance` | Aluno | Frequência, base da graduação | Dono, Admin e Prof. **Fin. vê só o percentual** dos últimos 30 dias (`student_attendance_summary`, `academy_attendance_rate`) | Execução de contrato / legítimo interesse | Desmarcar apaga a linha (Prof. até 48 h depois da aula; Dono e Admin sem prazo); **a cópia fica na auditoria** | "Justificada" não guarda o motivo |
| Relógio técnico da chamada (aba, sequência, quem aplicou) | `attendance_mark_clock` | Equipe | Evitar inversão de marcações | Ninguém pela API (`20261222000100_attendance_ordering.sql`) | Legítimo interesse (segurança e integridade) | Sem limpeza | Dado técnico |

### 4.7 Graduação

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Critérios da academia por faixa | `belt_systems`, `belt_levels` | — | Calcular elegibilidade | Dono, Admin e Prof. | — | — | Não é dado pessoal |
| Passo de graduação: faixa, grau, data, tipo, exceções oficiais declaradas (ex.: campeão mundial), cópia dos critérios do dia (com a **idade** e as contagens de aulas), justificativa e observação (texto livre, até 500), quem aprovou com **cópia do nome, faixa e grau** de quem aprovou, anulação com motivo e **cópia do nome** de quem anulou | `graduations` | Aluno; professor que aprova ou anula | Histórico oficial de faixas da academia | Dono, Admin e Prof. **Fin. não vê** (só faixa e grau atuais pela função `student_belts`) | Execução de contrato / legítimo interesse | **Imutável**: nunca se apaga; só a anulação, uma vez, com motivo (`graduations_guard`, `20261221000100_graduation.sql`, linhas 766 a 784). As cópias de nomes ficam mesmo se a conta de quem aprovou for apagada | **Elegibilidade é calculada; aprovação é sempre humana**, de quem tem a permissão. Nenhuma IA ou rotina grava graduação. A tela avisa "não registre dados de saúde" nos campos de texto |
| Faixa atual | `student_ranks` | Aluno | Mostrar a faixa vigente | Dono, Admin e Prof.; Fin. pela função `student_belts` | Idem | Recalculada a partir do histórico | — |

### 4.8 Financeiro (Sprint 05, pronto localmente)

Só pagamento **manual**: não há intermediador de pagamento, cartão, boleto nem Pix integrado. Nenhum dado bancário é guardado.

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Planos (nome, valor, descrição) | `membership_plans` | — | Tabela de preços | Dono, Admin e Fin. (Prof. não vê dinheiro) | — | Arquivar | Não é dado pessoal |
| Assinatura do aluno: plano, início e fim, desconto ou **bolsa**, dia de vencimento, observação (texto livre, até 300) | `student_subscriptions` | Aluno | Gerar mensalidades | Dono, Admin e Fin. | Execução de contrato | Sem exclusão | A tela sugere "Ex.: motivo da bolsa" na observação (`src/components/finance/student/subscription-controls.tsx`, linha 355): pode revelar situação socioeconômica |
| Mensalidade: competência, vencimento, valores em centavos, pago, situação, motivo de cancelamento | `invoices` | Aluno (devedor ou o responsável) | Cobrança e inadimplência | Dono, Admin e Fin. | Execução de contrato; obrigação legal (registros contábeis e fiscais, a confirmar) | **Nunca se apaga** (`invoices_no_delete`); cancelar exige motivo | — |
| Pagamento: valor, data, forma (Pix, dinheiro, cartão, transferência, outro), referência (texto livre, até 120), quem registrou, estorno com motivo | `payments` | Aluno / responsável | Baixa de pagamento | Dono, Admin e Fin.; escrevem só Dono e Fin. | Idem | **Imutável**: só o estorno, uma vez, com motivo (`payments_guard`, `20261223000100_finance.sql`, linhas 211 a 227) | A tela orienta "não registre dados bancários" na referência |

### 4.8b Certificados (Sprint 06a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Cópia do dia da emissão: nome do aluno (inclusive menores), faixa e grau, data da graduação, nome e cidade da academia, nome, faixa e grau de quem aprovou, textos e assinaturas extras do modelo | `certificates.snapshot` | Aluno; aprovador; pessoas das assinaturas extras | Emitir e reimprimir o certificado igual ao do dia | Dono, Admin e Professor da academia (o Financeiro não) | Execução de contrato; legítimo interesse | **Imutável e sem exclusão** (`certificates_guard`): só o cancelamento, com motivo. Cópias também no `audit_logs` | O PDF é gerado na hora e **não é guardado**. Sem foto. **O fluxo de exclusão a pedido do titular terá de tratar o snapshot e as cópias no `audit_logs`** (exceção auditada no guard) |
| Modelo do certificado: textos, linhagem, assinaturas extras (nome e função), logo | `certificate_settings` e o bucket privado `academy-assets` | Pessoas das assinaturas extras | Montar o certificado | Dono edita; Dono e Admin veem | Legítimo interesse | Versões imutáveis, sem exclusão | Logos enviados e não usados ficam no bucket (limpeza periódica pendente) |

### 4.9 Auditoria

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Para cada inclusão, alteração ou exclusão: quem fez, quando, tabela, id e **a linha inteira antes e depois** | `audit_logs` (gatilho `private.audit_row`, foundation, linha 235) | Todos os titulares das tabelas auditadas | Rastreabilidade e segurança (art. 46) | **Desde a Sprint 06b, ninguém lê as linhas inteiras pela API** (grant e policy removidos, migration `20261225000100`). **Só o Dono** vê o "Histórico de alterações" (Configurações), pela RPC `audit_feed`: quem, quando, a ação e os campos alterados, com o antes e o depois **só dos campos liberados** no mapa `private.audit_field_map` (negação por padrão). Observações, justificativas, motivos, telefones, e-mails, nomes de pessoas, data de nascimento, foto, referência de pagamento e snapshots aparecem só como "alterado", sem conteúdo. Quem não é da academia (equipe BeltFlow) aparece como "Equipe BeltFlow". Super Admin lê só as linhas sem academia | Legítimo interesse; exercício regular de direitos (art. 7º, VI e IX) | **Sem prazo e sem exclusão**: ninguém tem permissão de apagar pelo app | Tabelas auditadas: academias, configurações, vínculos, convites (sem o hash do token), Super Admin, alunos, responsáveis, vínculos aluno–responsável, professores, turmas, grade, matrículas, aulas, presenças, critérios, graduações, faixa atual, planos, assinaturas, mensalidades, pagamentos, **modelo do certificado e certificados** (Sprint 06a: a linha inteira, com o `snapshot` e o nome do aluno, inclusive menores, entra na emissão e de novo no cancelamento). **Não auditadas:** contador dos certificados, perfis, observações, histórico de situação, relógio da chamada. A auditoria registra **escritas**, não **leituras**. A tela mostra o nome **atual** do aluno (o registro de hoje), nunca o nome antigo guardado na cópia; se o aluno for apagado, o nome some da tela, mas as cópias continuam no `audit_logs` até existir o fluxo de exclusão |

### 4.10 Dados técnicos e de hospedagem

| Dado | Onde fica | Observações |
|---|---|---|
| Logs do servidor do app | Saída do Next.js (local hoje; Vercel no futuro) | O app só escreve no log caminhos de foto (UUIDs) e falhas do "Sair" (`src/features/students/actions.ts`, linha 109; `src/app/auth/sign-out/route.ts`). A hospedagem registra URLs (inclusive o `?q=` da busca, com nome de aluno) e IPs: **a retenção é decisão do deploy** |
| Fontes do site | Manrope via `next/font/google` (`src/app/layout.tsx`) | Baixada no build e servida pelo próprio app: o navegador do usuário não chama o Google |
| Ferramentas externas | — | **Nenhuma** no código hoje: sem analytics, sem rastreadores, sem e-mail de marketing, sem intermediador de pagamento, sem monitoramento de erros, sem IA (conferido em `package.json` e por busca em `src/`). A regra do projeto proíbe enviar dados reais de alunos a IA (`CLAUDE.md`) |
| Assistente de IA do painel local do Supabase | `supabase/config.jsonc`, linha 117 (`openai_api_key`) | É um recurso do painel de desenvolvimento (Studio), não do app, e só funciona se alguém configurar a chave. Recomendação: nunca usar com dados reais |

### 4.10b Portal do aluno e do responsável (Sprint 07a)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Conta ligada ao cadastro (`students.profile_id`, `guardians.profile_id`) | Tabelas do aluno e do responsável | Aluno adulto; responsável | Dar ao titular acesso aos próprios dados e aos do filho menor | Só pelas RPCs `portal_*`; a equipe vê a situação do acesso | Execução de contrato; art. 14 (menor, pelo responsável) | Até revogar, trocar o e-mail do cadastro, o aluno fazer 18 (para o responsável), ser cancelado ou arquivado | Nenhum menor tem conta no piloto |
| Convite do portal: e-mail do cadastro, validade, quem criou, aceite, versão dos termos aceitos, revogação | `portal_invitations` (token só em hash) | Aluno adulto; responsável | Ligar a conta ao cadastro com segurança | Dono, Admin e Professor da academia (sem o hash) | Execução de contrato | Sem exclusão | Auditado sem o hash |
| Conferência presencial do vínculo (quem conferiu e quando) | `student_guardians.verified_by/at` | Responsável; menor | Garantir que o responsável é quem diz ser | Equipe da academia | Legítimo interesse; art. 14 | Apagada ao mudar relação, marca de responsável legal, e-mail ou ao revogar o acesso | Nenhum documento é guardado |

### 4.10c Site da academia e CRM de interessados (Sprint 07b)

| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Interessado: nome, telefone e/ou e-mail, "para mim/para o filho", primeiro nome e idade da criança, turma e período de interesse, mensagem, origem, etapa, aula agendada, motivo da perda, versão e instante do consentimento | `leads` | Interessado; criança (só primeiro nome e idade) | Contato para a aula experimental e matrícula | Dono e Admin da academia (CRM) | Procedimentos preliminares a pedido do titular (art. 7º, V), com o aceite registrado | **Anonimizado após 180 dias sem atividade** (`anonymize_stale_leads`; agendamento com o Supabase de nuvem); o dono apaga na hora a pedido; convertido perde o contato (fica no aluno) | Quarentena (envios demais) apagada em 7 dias |
| Histórico do interessado: tentativas de contato (canal, resultado), notas curtas, mudanças de etapa, quem fez | `lead_events` | Interessado | Acompanhar o atendimento | Dono e Admin | Idem | Notas limpas na anonimização | Aviso "não escreva dados de saúde" |
| Hash do IP de quem envia o formulário (HMAC com segredo do servidor; IPv6 por /64), contagem por janela | `public_rate_limits` | Visitante | Limitar abuso | Ninguém pela API (sem grant) | Legítimo interesse (segurança) | Janelas vencidas apagadas pela própria função | O IP nunca é guardado em claro; a rota nunca registra corpo nem IP em log. **A hospedagem (Vercel) registra URL e IP do POST**: retenção é decisão do deploy |
| Conteúdo do site: chamada, texto, endereço, WhatsApp, Instagram e e-mail **da academia**, logo | `academy_sites`, bucket público `site-assets` | Academia (pode conter nome do mestre no texto livre) | Divulgar a academia | Público (só o publicado, por `public_site`) | Legítimo interesse; consentimento da academia | Até a academia pedir mudança | Nome da turma é texto livre e fica público quando a turma aparece no site (a tela avisa) |
| Link "Abrir WhatsApp" do lead | Aparelho da equipe | Interessado | Falar com o interessado | Equipe | — | — | Leva o telefone do lead ao WhatsApp pelo aparelho da equipe: compartilhamento feito pelo próprio usuário |

**Auditoria do CRM:** `leads` e `lead_events` usam `private.audit_row_masked`: o `audit_logs` guarda os campos pessoais como "oculto"/"alterado", nunca o conteúdo.

### 4.10d Ações e resultados (Sprint 08a)
| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Avisos derivados (aluno sem treinar, mensalidade vencida, interessado novo, pronto para avaliação, certificado pendente, turma em queda): tipo, a quem se refere, datas e detalhes do fato | `alerts` | Aluno, responsável, interessado | Lembrar a equipe de agir (reter, cobrar, contatar, graduar) | Por papel: dono vê todos; admin todos menos "pronto para avaliação"; professor só ausência e certificado (e "pronto para avaliação" se aprova graduação) de alunos com matrícula vigente nas turmas dele; financeiro só mensalidade (`private.alert_kinds_for`) | Legítimo interesse da academia (art. 7º, IX), a confirmar | 13 meses depois de fechado (`purge_old_alerts`, agendar em produção) | **Derivado** de dados que já existem; nenhum dado novo é coletado. Nenhuma decisão automática: o app só sugere, a pessoa decide (graduação continua só por mestre autorizado) |
| Histórico do aviso: ação, canal (WhatsApp, ligação, pessoalmente), resultado, nota livre (até 500), quem e quando | `alert_events` | Idem | Saber o que já foi feito e medir resultado | Quem vê o aviso | Legítimo interesse | Junto com o aviso; só acréscimo | A nota avisa "Não escreva dados de saúde". Notas de aviso de interessado são apagadas com "Excluir dados" e com a anonimização de 180 dias |
| "Não contatar pelo app" | `students.contact_opt_out`, `guardians.contact_opt_out` | Aluno, responsável | Respeitar quem não quer mensagem nem ligação | Todos os membros leem; só dono e admin marcam | Atendimento a pedido do titular | Igual ao cadastro | Esconde WhatsApp e Ligar nos avisos |
| Textos das mensagens | `message_templates` | — (sem dado pessoal; o nome entra só na hora, no aparelho) | Mensagem pronta | Dono edita; equipe usa | — | Até o dono mudar | **Nada é enviado pela BeltFlow**: o app abre o WhatsApp ou o telefone do aparelho com o texto. Menor recebe pelo responsável |
| Indicadores e lista de prova (Resultados) | Calculados na hora (`academy_results`, `academy_results_rows`) | Agregado da academia | Mostrar resultado verificável à academia | Dono e admin | Legítimo interesse | Não guardados | Ainda **não** usados pela BeltFlow para fins próprios (ver seção 2, "Métricas de resultado") |

### 4.10e Campeonatos (Sprint 08b)
| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Catálogo de eventos da BeltFlow (nome, organizador, cidade, datas, link oficial) | `championships` com `academy_id` nulo | — (dado público de evento) | Calendário de competições | Equipe de qualquer academia (dono, admin, professor) e a plataforma; só a plataforma escreve | — | Arquivado, nunca apagado | Sem dado pessoal. O app nunca busca o link, só o abre |
| Eventos próprios da academia | `championships` com `academy_id` | Academia | Calendário interno | Dono, admin e professor da academia | Legítimo interesse | Arquivado, nunca apagado | Nota livre até 300 |
| Inscrição: aluno, faixa e divisão de idade declaradas, nome da categoria de peso, absoluto, situação | `competition_entries` | Aluno | Organizar a participação | Dono, admin e professor (o professor só altera alunos das turmas dele) | Execução de contrato / legítimo interesse; para menor, ver seção 7 | Junto com o aluno | **Nenhum peso medido**: só o nome da categoria; números com kg, quilo ou lb são recusados |
| Resultado (ouro, prata, bronze, participou, desclassificado, não compareceu) e nota | `competition_results` | Aluno | Histórico esportivo e quadro de medalhas | Equipe como acima; **portal**: o aluno adulto e o responsável legal conferido veem só os resultados e as inscrições confirmadas do próprio aluno, sem notas | Legítimo interesse | Junto com o aluno | A nota avisa para não escrever peso nem dado de saúde |

### 4.10f Assinatura da academia com a BeltFlow (Sprint 09a)
| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Plano, preço, desconto, situação, datas de teste e piloto, vencimento, carência, notas | `platform_subscriptions`, `platform_plans` | Academia (pessoa jurídica) | Contrato comercial com a BeltFlow | Equipe BeltFlow; o dono da academia | Execução de contrato | Enquanto houver contrato; fora da 09a a exportação e a remoção na saída | Notas curtas, sem dado de aluno |
| Faturas e pagamentos (valor, competência, vencimento, forma, referência, cancelamentos) | `platform_invoices`, `platform_payments` | Academia | Cobrança e prova de pagamento | Equipe BeltFlow; o dono vê as da própria academia | Execução de contrato; obrigação legal (fiscal) | Nunca apagados (prazo fiscal a definir com o contador) | Nenhum dado de cartão; a referência é texto curto escrito pela equipe |
| Eventos da assinatura (quem, quando, de quê para quê, motivo) | `platform_subscription_events` | Academia; o autor é pessoa da equipe BeltFlow | Registro imutável | Equipe BeltFlow; o dono vê pelo Histórico como "Equipe BeltFlow" | Legítimo interesse | Imutável; o autor vira nulo se a conta for apagada | — |
| Instruções de pagamento e contato de suporte | `platform_settings` | BeltFlow | Dizer ao dono como pagar | Equipe BeltFlow; o dono e a equipe da academia suspensa veem o contato | — | Enquanto valer | Escritas pelo fundador quando a conta da BeltFlow existir |

### 4.10g Pronto para o piloto (Sprint 10a)
| Dado | Onde fica | Titular | Finalidade | Quem acessa | Base legal (sugestão a validar) | Retenção hoje | Observações |
|---|---|---|---|---|---|---|---|
| Planilha de alunos enviada para importar | Só na memória do servidor durante a prévia e a gravação | Alunos e responsáveis | Cadastrar os alunos de uma vez | Dono e administrador | As mesmas do cadastro manual (execução de contrato; responsável pelo menor) | **Não é guardada**: só os alunos criados ficam, como no cadastro manual | A ciência dos dados é confirmada uma vez para a planilha e gravada por aluno, com a versão do texto |
| Registro da importação (quem, quando, quantos criados, inativos, pulados e com erro) | `student_imports` | Pessoa da equipe que importou | Histórico de alterações | Dono e administrador | Legítimo interesse | Imutável | Só contagens; nenhum dado de aluno copiado |
| Arquivo exportado (.zip com CSVs de alunos, responsáveis, turmas, presenças, graduações, mensalidades, certificados e interessados) | Não fica no servidor: é gerado na hora e baixado pelo dono | Alunos, responsáveis, interessados, equipe | Portabilidade e saída da academia (LGPD) | Só o dono | Direito do titular / execução de contrato | Fora da BeltFlow, sob a guarda da academia | Sem fotos, PDFs, tokens, IP nem dados de acesso; células protegidas contra fórmula |
| Registro da exportação (quem e quando) | `data_exports` | Dono | Histórico e limite de 3 por hora | Dono | Legítimo interesse | Imutável | — |
| Mensagens do "Fale com a BeltFlow" (tipo, texto, página de origem, situação) | `support_messages` | Pessoa da equipe da academia | Suporte e feedback do piloto | O autor vê as próprias; a equipe BeltFlow vê todas, com o **e-mail de acesso** do autor para responder | Legítimo interesse / execução de contrato | Sem prazo definido ainda (definir com o advogado) | A tela pede para não escrever dados de alunos; texto livre pode conter mesmo assim |
| Primeiros passos dispensados | `onboarding_dismissals` | Pessoa da equipe | Preferência de tela | A própria pessoa | Legítimo interesse | Enquanto a conta existir | — |
| Contadores do limite de tentativas | `private.action_rate_limits` | Academia ou pessoa (só o id) | Segurança | Ninguém pela API | Legítimo interesse | Só a janela atual | Sem IP |
| Log de erros do servidor | Saída do servidor (Vercel na nuvem) | — | Achar a causa de um erro | Equipe BeltFlow | Legítimo interesse | Conforme o provedor | Só o código do erro, método, caminho sem query e tipo do erro; nenhum dado pessoal |

### 4.11 Planejado, ainda não construído (futuro)

| Item | Sprint | Dados pessoais novos | Ponto de atenção |
|---|---|---|---|
| Alertas e inteligência | 08 | Sinais derivados (7 e 15 dias sem treinar, mensalidade vencida) | Mensagens externas só com autorização e integração adequadas (`docs/OUTCOMES.md`). IA futura "sem decisão automática de graduação" |
| Avaliação técnica | Evolução | Avaliações e "observações privadas" de desempenho | Nova categoria; avaliar necessidade |
| Cobrança integrada (Asaas ou Mercado Pago), e-mail transacional (Resend), monitoramento de erros (Sentry) | Evolução / antes do piloto | Dados enviados a terceiros | Cada um vira um suboperador a listar no contrato (`docs/ARCHITECTURE.md`) |

## 5. Onde os dados ficam fisicamente

- **Hoje:** só no **Supabase local**, em contêineres Docker no computador do fundador (portas 55320 a 55329, `supabase/config.jsonc`). Não existe projeto Supabase na nuvem: o fundador decidiu criá-lo uma semana antes do piloto (`CLAUDE.md`, `docs/DEPLOYMENT.md`). `npm run db:reset` apaga tudo e recria com dados inventados. E-mails de login ficam presos no servidor de teste local.
- **Vercel:** existe o projeto https://beltflow-theta.vercel.app/, mas ele publica a branch `main`, que **ainda não tem o app** (só a documentação de planejamento). Nenhum dado pessoal passa pela Vercel hoje.
- **Planejado (decisão a tomar):** Supabase na região **South America (São Paulo)** e funções da Vercel em **`gru1` (São Paulo)** (`docs/DEPLOYMENT.md`). Mesmo com servidores no Brasil, Supabase e Vercel são empresas estrangeiras: suporte, backups, logs, CDN e subcontratados podem envolver **transferência internacional** (arts. 33 a 36). O advogado deve confirmar nos termos e no DPA de cada fornecedor e definir o mecanismo.
- **GitHub:** o repositório `vertionstack-art/beltflow` é **público** (conferido em 19/12/2026; decisão temporária D11, tornar privado antes de dados reais). Conferi o `supabase/seed.sql`: só dados inventados (nomes com "(fictício)" ou "(teste)", e-mails `@beltflow.test`, telefones com DDD 20, que não existe, e prefixos 2099, 2098, 2097 e 2030). As capturas de tela em `docs/sprints/` vêm desse seed. As maquetes de design em `docs/design/referencias-v2/` mostram nomes e rostos que parecem ilustrativos; **o fundador deve confirmar que não são pessoas reais**.

## 6. Medidas de segurança existentes

Resumo de `docs/SECURITY.md` (cada controle tem teste ou revisão citados lá):

1. **Isolamento entre academias (multi-tenant):** RLS ligada em 100% das tabelas, negando tudo por padrão; a academia vem sempre do endereço da página e é conferida no servidor (`requireAcademy`, `src/lib/data/academies.ts`), nunca do formulário; chaves compostas `(academy_id, ...)` impedem ligar dados de academias diferentes mesmo por SQL. Testes negativos entre academias em `supabase/tests/database/02`, `06`, `12`, `16` e `21`.
2. **Matriz de papéis** duplicada no banco (`private.can_manage_role`, `private.require_role`) e no app (`src/lib/permissions/roles.ts`), testada nos dois lados. Exemplos de minimização: o financeiro não lê observações, fotos, detalhe da chamada nem graduação; o professor não vê dinheiro.
3. **Escrita só por funções do banco** (`SECURITY DEFINER`, `search_path` vazio) que conferem o usuário e o papel; nenhuma tabela aceita INSERT, UPDATE ou DELETE direto pela API. O visitante anônimo não tem acesso a nada.
4. **Auditoria** por gatilho em 22 tabelas (seção 4.9).
5. **Históricos imutáveis:** situação do aluno, graduações e pagamentos não se apagam nem se alteram (só anulação ou estorno com motivo).
6. **Fotos:** bucket privado, link assinado de 5 minutos, imagem regravada sem EXIF e GPS, sem sobrescrita.
7. **Login:** sessão validada no servidor (`getClaims`); cookies HttpOnly e Secure; senha forte; e-mail confirmado; mensagens que não revelam se o e-mail existe; convites com token guardado só como hash.
8. **Erros:** o banco devolve chaves, traduzidas em `src/lib/errors.ts`; o usuário nunca vê erro bruto.
9. **Cabeçalhos:** HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy (`next.config.ts`).
10. **Limite de tentativas:** só os limites do Supabase Auth (login, cadastro, e-mails; `config.jsonc`). **Não há** limite próprio para outras ações.
11. **Prova dos testes:** sabotagens propositais do banco e mutações do código, que os testes pegam (`scripts/pgtap-sabotage.mjs`, `scripts/db-mirror-mutations.mjs`), e revisões de segurança independentes a cada sprint.

**Pendências já conhecidas** (`docs/SECURITY.md`): sem CSP; sem backup e restauração testada (depende do plano pago); token de acesso copiado vale até 1 h depois do "Sair"; cadastro público aberto sem CAPTCHA; revisão humana de segurança antes do piloto.

## 7. Lacunas e decisões para o jurídico (em ordem de prioridade)

1. **Exclusão a pedido do titular (art. 18, VI) — não existe.** O app só arquiva. Bloqueios técnicos que o fluxo precisa resolver: graduações e pagamentos imutáveis, mensalidades que não se apagam, chaves `on delete restrict`, observações sem exclusão e **cópias completas na auditoria**. Também não há correção que limpe o valor antigo (art. 18, III): a auditoria guarda o antes. Decisão jurídica: o que se apaga, o que se anonimiza e o que fica por obrigação legal ou defesa de direitos. Depois, construir uma função própria e auditada antes do piloto (`docs/SECURITY.md`, "Riscos e pendências").
2. **Retenção e prazos.** Hoje nada expira: alunos arquivados, convites vencidos, auditoria, fotos de alunos arquivados, contas sem academia. Definir prazos por categoria (ex.: depois do cancelamento da matrícula, depois do fim do contrato com a academia) e o que a lei obriga a guardar no financeiro.
3. **Dados de menores e consentimento do responsável (art. 14).** O sistema exige responsável legal **vinculado** para menor ativo e para foto, mas: não registra o consentimento em si (quem, quando, para quê); não verifica a identidade nem a condição de responsável; trata criança e adolescente igual. O advogado deve definir a base legal (considerando o Enunciado CD/ANPD nº 1/2023), o que registrar e se o cadastro precisa de uma etapa do responsável.
4. **Foto do aluno.** Definir a base (consentimento e direito de imagem), a forma de colher e de revogar, e o que acontece com a foto quando o aluno sai. Hoje, arquivar não apaga a foto.
5. **Observações livres e risco de dado sensível (art. 11).** O modelo evita dados de saúde, mas há campos de texto livre: observações (2000), motivo de situação (280), justificativa e observação da graduação (500), motivo de anulação, de cancelamento de aula e de mensalidade, referência de pagamento, observação da assinatura. Os campos de graduação e de motivo avisam "não registre dados de saúde"; **o campo de observações não avisa nada**, e o aviso do motivo de situação diz para registrar a saúde nas observações (seção "Possíveis falhas de privacidade" abaixo). Decidir: proibir dado de saúde no app, ou permitir com base do art. 11, aviso e controles próprios.
6. **Acesso excepcional da equipe BeltFlow.** Pelo app, o Super Admin não vê dados das academias. Mas quem opera o banco (painel do Supabase, SQL, chave de serviço) vê tudo, e **leituras não são auditadas**. Definir no contrato quando a BeltFlow pode acessar (suporte, incidente), com que autorização da academia e como fica registrado.
7. **Acesso e portabilidade para o titular (art. 18, I, II e V).** Não há portal nem exportação. Até a Sprint 07, o atendimento seria manual pela academia. Definir prazo, formato e quem responde (a academia, como controladora, com apoio da BeltFlow).
8. **Incidente de segurança (art. 48).** Não há plano escrito: quem detecta, quem avisa a academia, em quanto tempo, e quem comunica a ANPD e os titulares. Precisa constar no contrato academia–BeltFlow.
9. **Contrato academia–BeltFlow (DPA / acordo de tratamento).** Papéis (seção 2), instruções, sigilo, suboperadores (Supabase, Vercel, GitHub e, no futuro, e-mail, pagamento e monitoramento), apoio aos direitos dos titulares, devolução e eliminação dos dados no fim do contrato (não existe exportação nem exclusão de academia hoje), uso de dados para métricas OaaS e estudo de caso.
10. **Transferência internacional.** Regiões a escolher na criação do Supabase e da Vercel de produção; avaliar os termos dos fornecedores (seção 5).
11. **Registro das operações (ROPA, art. 37).** Este inventário pode servir de base; precisa ganhar as bases legais e os prazos decididos pelo advogado e ser mantido a cada sprint.
12. **Encarregado (DPO, art. 41).** Definir quem será o encarregado da BeltFlow (avaliar a dispensa para agentes de pequeno porte, Resolução CD/ANPD nº 2/2022) e orientar as academias sobre o delas.
13. **Cookies.** Hoje só os cookies de sessão do login (`sb-*`, necessários) e o `sessionStorage` da chamada. Sem analytics nem publicidade. Um banner de consentimento não parece necessário agora, mas a política precisa descrevê-los; volta a ser tema se entrarem analytics, site público ou CRM.
14. **Texto de ciência do cadastro.** Substituir o texto provisório (`src/lib/students/domain.ts`, linha 252) pelo texto jurídico. O sistema já guarda a versão confirmada em cada aluno.

### Possíveis falhas de privacidade encontradas no código (não corrigidas)

Registradas aqui para o fundador decidir; nenhuma expõe dados entre academias.

1. **O aviso do motivo de situação manda dado de saúde para as observações.** `src/app/app/[academySlug]/students/[studentId]/status-form.tsx`, linha 63: "Não registre dados de saúde; use as observações." As observações (`src/app/app/[academySlug]/students/[studentId]/note-form.tsx`) não têm aviso, não podem ser editadas nem apagadas por ninguém (não há função no banco; `20261219000100_students.sql`, linhas 96 a 105 e 453 a 469) e não são auditadas. Na prática, o app orienta a guardar dado sensível justamente no campo que não dá para corrigir nem apagar.
2. **A regra "foto de menor só com responsável legal" só vale no envio da foto.** `unlink_guardian` (`20261219000100_students.sql`, linhas 525 a 541) deixa tirar o único responsável legal de um menor que não está ativo sem olhar a foto, e `update_student` (`20261221000100_graduation.sql`, linhas 1304 a 1335) deixa mudar a data de nascimento para menor de idade sem conferir a foto. Nos dois casos, a foto de um menor fica guardada sem responsável vinculado.
3. **A auditoria entrega a dono e admin linhas inteiras, com valores antigos.** `audit_logs_select` (`20261218000100_foundation.sql`, linha 322) com `private.audit_row` (linha 235): um telefone ou e-mail corrigido, um vínculo de responsável desfeito ou uma presença apagada continuam legíveis para sempre pelo admin, pela API. Já está no plano da Sprint 06b (leitura só por função, com campos sensíveis ocultos).
4. **Informativo:** `audit_logs.academy_id` usa `on delete set null` (foundation, linha 105). Se uma academia um dia for apagada por um operador, as cópias da auditoria dela perdem a academia e passam a ser lidas pelo Super Admin (mesma policy, condição `academy_id is null`). Hoje apagar academia é praticamente impossível (outras tabelas usam `on delete restrict`), mas o fluxo de encerramento de contrato precisa tratar isso.
