# Sprint 07 — Plano: portais do aluno e do responsável (07a), site da academia e CRM (07b)

**Status:** **aprovado pelo fundador em 19/12/2026**, com todas as decisões da seção 9 como recomendadas, D-S7-0 (07a portais primeiro), D-S7-2 (nenhuma conta antes dos 18) e D-S7-6 (o site é editado pela equipe BeltFlow, e o dono publica) incluídas.
**Começa quando:** o fundador aprovar a 06a, a 06b e o design v2 (com os merges em `develop`), aprovar este plano e responder às decisões da seção 11 marcadas "antes de começar".
**Base:** `develop` depois dos merges da 06a, da 06b e do design v2. A 07 usa os componentes do v2, o PDF da 06a e o mapa de campos da auditoria da 06b. Branches: `feature/sprint-07a-portals` e depois `feature/sprint-07b-site-crm`.
**Aceite do roadmap:** "acesso próprio, vínculo responsável, página publicada, lead no funil". PRD: o portal do aluno mostra faixa, grau, tempo, frequência, horários, certificados e mensalidades; o portal do responsável mostra os filhos vinculados; o site tem página por academia com horários e formulário; o CRM vai de interessado a matrícula. Fluxo essencial do PRD: "aluno/responsável consulta apenas seus registros; visitante envia interesse para CRM. Cadastro público de menor é iniciado pelo responsável e não concede acesso automático a dados privados." O ROADMAP põe esta sprint **durante** o piloto (17/01 a 15/02).

## Resumo para o fundador (uma página)
- **Proposta: dividir em duas entregas**, cada uma com relatório e PR, de porte parecido com a 06a:
  - **07a, portais:** o aluno adulto e o responsável pelo menor entram no app com a própria conta e veem só os próprios dados (ou os do filho): faixa e histórico, frequência, mensalidades, horários e certificados em PDF. A academia manda um **link de convite** pelo WhatsApp, como já faz com a equipe.
  - **07b, CRM e site:** a recepção registra cada interessado num **funil** (novo, contatado, aula agendada, virou aluno ou perdido) e o transforma em aluno com um toque. Cada academia ganha uma página pública (`/a/<slug>`) com horários e contato tirados do app, e um formulário de aula experimental que cai no mesmo funil.
- **Ordem recomendada: portais primeiro** (cumprem as duas primeiras partes do aceite e criam a base de contas e convites). Uma alternativa boa é começar pelo CRM interno, que gera a linha de base da conversão desde o primeiro dia do piloto: depende do que a academia do mestre quer primeiro (D-S7-0).
- **Menores (LGPD, art. 14), proposta para o piloto:** **nenhuma conta antes dos 18 anos**; quem acompanha o menor é o responsável legal, e só depois que a academia **confere o vínculo pessoalmente** e registra no app. Aos 18, o acesso do responsável acaba sozinho e o aluno pode ganhar conta própria. Contas para adolescentes de 12 a 17 ficam para depois do parecer do advogado (D-S7-2).
- **Nada sai do app sem a sua decisão:** sem e-mail próprio, sem WhatsApp integrado, sem CAPTCHA de terceiros. O convite é um link que a academia copia; o contato com o interessado é registrado à mão, com botões que só abrem o telefone ou o WhatsApp do próprio aparelho (D-S7-12).
- **Três mudanças de arquitetura que precisam do seu sim:** (1) o formulário público grava pelo servidor do app com a **chave de serviço**, isolada num arquivo e numa única função, para o limite de tentativas não poder ser contornado (D-S7-8); (2) o site público continua **sem cache compartilhado** no piloto, como o resto do app (ADR-0003; D-S7-7); (3) se a equipe BeltFlow editar os textos do site (sua decisão de 18/12), ela ganha uma porta de escrita só nesse conteúdo, auditada (D-S7-6).
- **Textos jurídicos provisórios:** aviso de privacidade do site, aceite do formulário e termos da conta seguem a regra do texto de ciência do aluno (versão provisória guardada em cada registro). Nada com dado real antes da revisão do advogado (portão do piloto).
- **O que preciso de você antes de começar:** aprovar o plano e a divisão, e responder as decisões marcadas "antes de começar" (seção 11). As que mais pesam: a ordem (D-S7-0), os menores (D-S7-2), quem edita o site (D-S7-6) e a chave de serviço no formulário (D-S7-8).

## 1. Objetivo
1. **07a:** aluno adulto e responsável têm **acesso próprio**, por convite da academia, a uma área separada da área da equipe (`/portal`), onde enxergam só os registros deles ou dos filhos menores com **vínculo de responsável conferido**, sem nenhuma permissão nova nas tabelas da equipe.
2. **07b:** a academia trabalha os interessados num **funil** com histórico e conversão em aluno, e tem uma **página publicada** gerada a partir dos dados dela, sem nenhum dado de aluno, cujo formulário cria o **lead no funil** com consentimento, proteção contra abuso e prazo de guarda.

Para o OaaS (OUTCOMES): a 07b cria a base dos sinais "Lead sem atendimento → Notificar responsável → Conversão lead/matrícula" e "Queda de matrículas → Revisar funil", com origem, datas de cada etapa e o aluno ligado ao lead, guardados mesmo depois da anonimização. A **conversão** segue a definição do OUTCOMES (matrículas ÷ leads da mesma coorte): conta como matrícula a passagem do aluno ligado ao lead para `active` em `student_status_events`, não a criação do cadastro experimental (D-S7-15). A 07a reduz perguntas repetidas à recepção ("quanto devo?", "qual é a minha faixa?"), o que entra no "tempo economizado" só quando medido antes e depois no piloto.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| E-mail transacional (convite, aviso de lead novo), WhatsApp integrado, SMS, notificação push | Decisão do fundador; depois do SMTP próprio (pendência antes do piloto) |
| Conta própria para menores de 18 (inclusive adolescentes de 12 a 17) | Depois do parecer do advogado (D-S7-2) |
| Avisos da academia no portal (mural; PRD "avisos") | Sprint 08, com os alertas |
| Autorizações no portal do responsável (PRD) | Depois do piloto, com a tabela de consentimentos |
| Pagamento pelo portal (Pix, cartão) | Sprint 09 (cobrança integrada) |
| Aluno ou responsável editando os próprios dados pelo portal | Depois do piloto; no MVP o titular pede à academia (direito de correção atendido por ela) |
| Exportação dos dados pelo titular (portabilidade) | Etapa LGPD própria antes do piloto, junto da exclusão a pedido |
| Elegibilidade e observações da graduação no portal | Fora de propósito (D-S7-3): elegibilidade não é aprovação |
| Fotos, equipe, história longa, cores próprias e modalidades no site (PRD "Sites") | Depois do piloto, com o material e as autorizações de imagem (D-S7-14) |
| Domínio próprio da academia | Fora do MVP (PRD) |
| Página pública de verificação de certificado (QR) | Depois do piloto (D-S6-5) |
| CAPTCHA de terceiros (Turnstile ou outro) | Só com decisão do fundador (D-S7-9) |
| Cadastro público de aluno com conta (autocadastro) | Fora: conta só por convite da academia |
| Agendamento automático da aula experimental pelo visitante | Depois do piloto: o visitante sugere o período, a academia confirma |
| Colunas do funil no computador, painel de conversão por período, agendamento automático da anonimização | Depois do piloto (corte de escopo da revisão): a lista por etapa, o contador e a função de anonimização com teste bastam no piloto; 180 dias não passam durante o piloto, e o agendador entra com o Supabase de nuvem |

**Mudança no PRD a registrar:** o status "interessado" do aluno (PRD, módulo Alunos) passa a ser a tabela `leads`: o interessado não é aluno até a conversão.

## 3. Contas de aluno e de responsável (07a)
### 3.1 Como a pessoa ganha acesso
1. A equipe (dono ou admin, D-S7-4) abre a ficha do aluno adulto ou do responsável e toca em **"Convidar para o portal"**. O convite vai para **o e-mail que está no cadastro** (`students.email` ou `guardians.email`); sem e-mail no cadastro, a equipe preenche o cadastro primeiro (a edição já é auditada). Não há campo livre de e-mail no convite.
2. O app gera um **link de uso único** (token de 256 bits, só o SHA-256 no banco, válido por 7 dias, preso ao e-mail), igual ao convite da equipe (ADR-0005). A equipe copia o link ou a **mensagem pronta** ("Oi! A <academia> te convidou para acompanhar seus treinos na BeltFlow: <link>", sem outro dado pessoal) e manda pelo canal que preferir.
3. A pessoa cria a conta (ou entra na que já tem), confirma o e-mail e aceita, vendo os termos de uso e a política de privacidade da BeltFlow (versão provisória registrada no aceite). O banco confere que o e-mail **confirmado** da conta é o do convite e grava `students.profile_id` ou `guardians.profile_id`.
4. **Trocar o e-mail do cadastro** revoga os convites pendentes desse cadastro e, no responsável, apaga a conferência dos vínculos (3.2). A conta já ligada continua ligada até alguém revogar o acesso.
5. Uma conta serve para tudo: a mesma pessoa pode ser aluna na academia A, responsável na B e professora na C. Depois do login, quem só tem portal vai para `/portal`; quem tem os dois escolhe.
6. **O aceite fica fora do prefixo protegido:** `/invite/portal/[token]`, ao lado do convite da equipe, com `referrer: no-referrer`; o anônimo vai ao login e volta pelo `next`, já protegido por `safeNextPath` (teste de redirecionamento aberto incluído).

### 3.2 Como saber que o responsável é quem diz ser
- **O vínculo é conferido pela academia, pessoalmente**, e registrado: `student_guardians` ganha `verified_by` e `verified_at` (migration que só acrescenta colunas). O dono ou o admin toca em **"Confirmar vínculo"**, com a pergunta: "Você conferiu pessoalmente quem é esta pessoa, a relação com o aluno e o e-mail <e-mail mascarado>?". **Nenhum documento é copiado ou guardado** (minimização); o app guarda só quem conferiu e quando.
- **Ninguém confere o próprio vínculo:** `verify_guardian_link` recusa quando o responsável está ligado à conta de quem confere (`cannot_verify_own_link`).
- **O responsável só enxerga um aluno quando valem ao mesmo tempo:** conta ligada ao cadastro dele, vínculo marcado como **responsável legal**, vínculo **conferido** e aluno menor de 18. Avó ou "outro" sem a marca de responsável legal não veem nada.
- Mudar o vínculo (desvincular, trocar a marca de responsável legal ou a relação) ou o e-mail do responsável apaga a conferência; o acesso cai na hora.
- A conferência é auditada. Esse é o "vínculo verificável" do CLAUDE.md, sem integração externa.
- **Dois responsáveis legais:** cada um é conferido e convidado à parte; os dois veem o mesmo filho.

### 3.3 Menores e outras situações (proposta para o piloto; a validar pelo advogado, D-S7-2 e D-S7-5)
| Situação (idade no fuso da academia, `private.is_minor`) | Conta própria | Quem vê no portal |
|---|---|---|
| Menor de 18 | **Não.** O banco recusa o convite (`portal_minor_no_account`) | Só o responsável legal conferido |
| 18 ou mais | Sim | Só o aluno. **O acesso do responsável acaba no dia do aniversário de 18 anos**, calculado no banco, sem rotina |
| Aluno ativo, afastado, experimental ou inativo | Acesso mantido | — |
| Aluno cancelado ou arquivado | **O acesso cai na hora** (conta e responsável); o pedido de acesso aos dados (LGPD) é atendido pela academia | — |
| Responsável de aluno adulto (ex.: pai que paga) | — | Nada; acesso de terceiro a adulto só com o consentimento dele, depois do piloto |
- **Data de nascimento mudada** num aluno com conta ou com responsável no portal muda o acesso na hora: a tela pede confirmação explícita ("isto muda quem vê os dados no portal") e a auditoria registra.
- Sem foto do aluno no portal nesta sprint (a base legal da foto ainda é pendência do inventário).
- **Se o advogado aprovar contas de 12 a 17** (depois do piloto): tabela `consents` (quem autorizou, versão do texto, revogação), autorização que cobre também a conta e os termos da BeltFlow (capacidade civil abaixo de 16), qualquer responsável conferido revoga na hora, a autorização morre com o vínculo, o adolescente não vê mensalidades e pagamentos, e textos em linguagem adequada à idade (art. 14, §6º).

### 3.4 O que o portal mostra (mínimo necessário)
| Página | Mostra | Não mostra |
|---|---|---|
| Início | Nome, faixa e grau atuais (desenho da faixa do v2), tempo na faixa, frequência dos últimos 30 dias, semanas seguidas com treino (só se calculado dos dados reais), próximo horário das turmas em que está matriculado, mensalidade mais próxima | Elegibilidade, critérios, observações |
| Graduação | Histórico de faixas e graus não anulados: data, faixa, grau, quem aprovou (nome e faixa da cópia do histórico) | Observação, justificativa, motivo de anulação, passos anulados |
| Frequência | Percentual de 30 e 90 dias e a lista das aulas (data, turma, presente, falta, falta justificada) dos últimos 90 dias | Quem marcou, outros alunos, aulas de outras turmas |
| Mensalidades | Competência, vencimento, valor, situação, pagamentos (data, valor, forma) | Referência do pagamento, motivos de cancelamento e estorno, observação da assinatura, desconto em detalhe (só o valor final) |
| Certificados | Certificados ativos com número e data; "Baixar PDF" (o mesmo PDF da 06a, mesmos bytes) | Cancelados |
| Horários | Grade das turmas em que está matriculado | Outras turmas, outros alunos |

## 4. CRM e site público (07b)
### 4.1 Funil e conversão
- **Etapas:** `new` (novo) → `contacted` (contatado) → `trial_scheduled` (aula agendada) → `converted` (virou aluno) ou `lost` (perdido). Pular etapa é permitido para frente (quem chega na recepção já com aula marcada); `lost` exige motivo de lista fechada (preço, horário, distância, sem resposta, outro) e pode ser reaberto para `contacted`; `converted` é final e só nasce da conversão.
- **Origem:** `site`, `walk_in` (recepção), `instagram`, `referral` (indicação), `phone`, `other`. A recepção cria o lead à mão (`create_lead`), com o aviso na tela para informar a pessoa sobre o uso dos dados; o site cria pelo formulário (4.3).
- **Histórico do lead** (`lead_events`): mudança de etapa, tentativa de contato (canal: WhatsApp, telefone, presencial, Instagram, outro; resultado; nota curta de até 300 com o aviso "não escreva dados de saúde"), aula agendada (data e turma), novo pedido pelo site (4.3, deduplicação) e quem fez cada coisa.
- **Lead sem atendimento:** a Visão geral mostra, para quem vê o CRM, "N interessados novos" e há quanto tempo chegou o mais antigo sem contato, só com dados reais. "Aulas experimentais de hoje" no topo da lista.
- **Conversão ("Virou aluno"):** abre o cadastro de aluno já preenchido (nome, telefone, e-mail; para menor, o primeiro nome e o pedido do cadastro do responsável, como já é a regra do menor). Ao salvar, `convert_lead_to_student` cria o aluno com as mesmas regras de `create_student` (ciência do uso dos dados confirmada; situação `experimental` ou `active`, à escolha da equipe) e liga o lead (`converted_student_id`) na mesma transação. O lead convertido perde os dados de contato (já estão no aluno) e guarda origem, etapas e datas para a métrica.
- **Prazo de guarda (D-S7-10):** lead não convertido sem atividade há 180 dias é **anonimizado** por `anonymize_stale_leads()`: saem nome, contato, primeiro nome do participante, mensagem e notas; ficam a etapa, a origem, a idade e as datas, para a métrica. No piloto a função existe e é testada com relógio fixo; o agendamento (`pg_cron`, conferir na documentação oficial) entra com o Supabase de nuvem.
- **Exclusão a pedido:** o dono apaga um lead na hora ("Excluir dados deste interessado"), com confirmação. Lead não é registro imutável.
- **Auditoria sem guardar o que o prazo apaga:** hoje o `private.audit_row` grava a linha inteira, e a 06b mascara só na exibição (`audit_feed`). Por isso `leads` e `lead_events` usam um gatilho novo, `private.audit_row_masked(colunas)`, que grava no `audit_logs` os campos pessoais (nome, telefone, e-mail, primeiro nome do participante, mensagem, notas) como "alterado", sem conteúdo. As tabelas novas auditadas (`leads`, `lead_events`, `academy_sites`, `portal_invitations`) ganham entrada no mapa de campos da 06b (o teste estático da 06b exige).

### 4.2 Site da academia
- **Endereço:** `/a/<slug da academia>` (D-S7-13). Academia sem site publicado, suspensa ou inexistente: o mesmo 404 (não revela qual existe).
- **Conteúdo gerado dos dados:** nome, cidade e UF (`academy_settings`), horários da grade das turmas ativas marcadas para aparecer no site (nome da turma, público, faixa etária, dia, hora de início e duração) e o conteúdo do site (chamada curta, texto "sobre", endereço, WhatsApp da academia, Instagram, e-mail de contato, logo). Botão principal "Agendar aula experimental".
- **Nada de dado de aluno, de professor ou da equipe:** o professor padrão da turma **não** aparece. A leitura pública passa por uma única função (`public_site`), que devolve uma lista fechada de campos (pgTAP confere as chaves exatas); a página nunca lê tabela da equipe. **O nome da turma é texto livre** ("Turma do Mestre X"): ao ligar "aparece no site", a tela avisa que o nome fica público.
- **Turmas no site:** cada turma ganha `show_on_site`, padrão desligado: a turma de competição ou a particular não aparece sem alguém ligar.
- **Publicar e despublicar** gravam quem e quando; despublicar tira a página na hora. Antes de publicar há uma prévia dentro do app.
- **Sem sessão e sem cache (D-S7-7):** as páginas `/a/*` usam um cliente Supabase **sem cookies** (sempre como `anon`, inclusive para um membro da equipe logado que abra o site), ficam fora da renovação de sessão no proxy (nenhum `Set-Cookie` na resposta), são renderizadas a cada pedido (`dynamic = "force-dynamic"` ou `connection()`, conferido em `node_modules/next/dist/docs/`) e respondem `Cache-Control: no-store`. Esta regra entra nas convenções do CLAUDE.md.
- **Aviso de privacidade** em `/a/<slug>/privacidade`: quem é a controladora (a academia), para que serve o formulário, por quanto tempo o dado fica e como pedir a exclusão (contato da academia). Texto provisório versionado até o advogado.
- **Busca e redes:** página publicada pode ser indexada (D-S7-17); o aviso responde `noindex`. Sem analytics, sem pixel, sem fonte externa (a Manrope já é servida pelo app), então sem banner de cookies.
- **Logo:** bucket público `site-assets` (o conteúdo é público), só PNG ou JPEG até 1 MB, tipo conferido pelo conteúdo, **sem SVG**, regravado no servidor sem metadados (como a foto do aluno); trocar o logo apaga o anterior; o `anon` não lista os objetos do bucket.

### 4.3 Formulário de aula experimental
- **Campos:** nome (2 a 120), telefone ou e-mail (pelo menos um), "a aula é para mim / para meu filho ou filha", idade de quem vai treinar (3 a 99), turma de interesse (opcional, da lista publicada), período preferido (manhã, tarde, noite, opcional), mensagem (até 500, com o aviso "não escreva dados de saúde").
- **Menor de idade:** se a aula é para um filho, quem preenche declara ser o responsável, e o formulário pede **só o primeiro nome e a idade** da criança. Quem marca "para mim" com idade abaixo de 18 recebe "peça para o seu responsável preencher" e nada é gravado. Um lead nunca dá acesso a nada (PRD).
- **Consentimento LGPD:** caixa **desmarcada** "Li o aviso de privacidade e aceito ser contatado pela academia sobre a aula experimental", obrigatória; o lead guarda a versão do texto e o instante. Base legal sugerida: procedimentos preliminares a pedido do titular (art. 7º, V), com o aceite como registro; o advogado confirma.
- **Proteção contra abuso (sem terceiros):**
  1. **Honeypot:** um campo escondido de quem usa leitor de tela e do teclado (`aria-hidden`, `tabindex=-1`, fora da tela); preenchido, a resposta é a mesma de sucesso e nada é gravado.
  2. **Tempo mínimo:** envio em menos de 3 s depois da montagem é tratado como o honeypot. É só um filtro de robô simples (não é assinado).
  3. **Limite de tentativas no banco** (vale em qualquer servidor da Vercel): por IP, 5 envios em 10 minutos e 20 por dia; o IPv6 conta pelo prefixo /64. O IP nunca é guardado em claro, só um HMAC com segredo do servidor, e as janelas vencidas são apagadas. O cabeçalho de IP da Vercel a usar é conferido na documentação oficial antes do deploy; fora da Vercel (local, testes) vale um IP fixo. Acima do limite: "Muitas tentativas agora. Tente de novo mais tarde ou chame a academia no WhatsApp."
  4. **Teto por academia sem derrubar os leads reais:** acima de 200 envios por dia na academia, o pedido não é recusado: entra em **quarentena** (`suspected_spam`, fora da lista principal, até 500 guardados, apagados em 7 dias se ninguém revisar), e a Visão geral avisa "formulário recebendo envios demais".
  5. **Deduplicação que não deixa um estranho mexer no lead de outro:** o mesmo telefone ou e-mail num lead aberto da mesma academia em 24 h **não sobrescreve nada**: vira um evento "novo pedido pelo site" no histórico, com a mensagem nova à parte, e a resposta é idêntica à do sucesso (não revela que o contato já existia).
  6. Conferência de origem (403 para outro site), só POST, corpo de até 16 KB, Zod estrito, `Cache-Control: no-store`, resposta que nunca repete o que foi digitado. **A rota nunca registra em log o corpo nem o IP.**
- **Como grava (D-S7-8):** o formulário posta para uma rota do servidor (Node), que aplica 1 a 6 e chama `submit_public_lead`. Essa função **só pode ser executada pela chave de serviço** (`SUPABASE_SECRET_KEY`, nome já previsto no `.env.example`), usada num único arquivo `server-only` (`src/lib/public/lead-intake.ts`), com cliente sem sessão (`persistSession: false`, `autoRefreshToken: false`, sem cookies). Um teste estático falha se outro arquivo usar a chave ou se esse arquivo chamar qualquer coisa além de `.rpc("submit_public_lead")`. O visitante anônimo continua sem nenhum privilégio de escrita no banco.

### 4.4 Integrações externas: o que dá para fazer só dentro do app
| Precisa | Dentro do app, sem integração | Integração (só com decisão) |
|---|---|---|
| Entregar o convite do portal | Link e mensagem pronta para copiar, como o convite da equipe | E-mail automático (SMTP/Resend) |
| Avisar de lead novo | Contador na Visão geral e na lista do CRM | E-mail ou WhatsApp para a recepção |
| Falar com o interessado | Botões "Ligar" (`tel:`) e "Abrir WhatsApp" (`https://wa.me/<número>`, sem texto pronto) que só abrem o app do aparelho; o contato é registrado à mão (D-S7-12). O link leva o telefone do lead ao WhatsApp pelo aparelho da equipe: entra no inventário como compartilhamento feito pelo próprio usuário | WhatsApp Business API |
| Lembrar a aula experimental | "Aulas experimentais de hoje" no CRM | Mensagem automática |
| Confirmar e-mail da conta | Confirmação do Supabase Auth que já existe (local: servidor de teste; produção: SMTP próprio, pendência antes do piloto) | — |

## 5. Modelo de dados (migrations novas, versionadas, sem nada destrutivo)
### 07a
| Tabela ou mudança | Campos principais | Observações |
|---|---|---|
| `portal_invitations` | `academy_id`, `kind` (`student`, `guardian`), `student_id` ou `guardian_id` (FK compostas; um dos dois, CHECK nomeado), `email` (cópia do cadastro, minúsculo), `token_hash`, `expires_at` (7 dias), `created_by`, `accepted_at/by`, `accepted_terms_version`, `revoked_at/by` | Um convite pendente por cadastro (índice parcial). SELECT para dono e admin **sem** `token_hash` (como `academy_invitations`). Escrita só por RPC. Auditada sem o hash |
| `students.profile_id`, `guardians.profile_id` (já existem, vazios) | — | Índice único parcial `(academy_id, profile_id)` em cada tabela: uma conta é no máximo um aluno e um responsável por academia. Escrita só pelas RPCs do portal |
| `student_guardians` + `verified_by`, `verified_at` | — | Conferência do vínculo (3.2). Trigger apaga a conferência quando muda `relationship` ou `is_legal_guardian`; a troca de e-mail do responsável também apaga |

- **Nenhuma policy nova nas tabelas da equipe.** O portal lê **só por RPCs `SECURITY DEFINER`** (`portal_*`), que conferem `private.portal_can_see_student(academy, student)` e devolvem a lista fechada da seção 3.4. pgTAP prova que uma conta de aluno ou responsável lê **zero linhas** por SELECT direto em todas as tabelas privadas.
- **`private.portal_can_see_student(academy, student)`:** o aluno precisa ser **da academia da URL** (o slug vai para toda RPC do portal; `/portal/A/<aluno da B>` dá 404) e não estar arquivado nem cancelado; e (a) o aluno está ligado à conta e tem 18 anos ou mais; ou (b) a conta é de um responsável com vínculo de responsável legal **conferido** e o aluno é menor de 18 no fuso da academia.
- **RPCs (escrita, equipe):** `create_portal_invitation(kind, target_id)` (usa o e-mail do cadastro; devolve o token uma vez; recusa menor), `revoke_portal_invitation(id)`, `revoke_portal_access(kind, target_id)`, `verify_guardian_link(student_id, guardian_id)`.
- **RPCs (convite):** `get_portal_invitation_preview(token)` (nome da academia, tipo, e-mail mascarado), `accept_portal_invitation(token, terms_version)` (e-mail confirmado igual, uso único, regras da seção 3.3 conferidas de novo).
- **RPCs (leitura do portal):** `portal_contexts()` (academias e alunos que a conta vê, com a relação "eu" ou "responsável"), `portal_overview(academy, student)`, `portal_graduations(academy, student)`, `portal_attendance(academy, student, from, to)` (até 90 dias), `portal_invoices(academy, student)`, `portal_certificates(academy, student)`, `portal_certificate_snapshot(academy, certificate)` (para o PDF; só ativo), `portal_schedule(academy, student)`.
- **Mudanças em RPCs existentes:** `unlink_guardian`, `update_guardian` (e-mail) e a troca da marca de responsável legal apagam a conferência e revogam convites pendentes; `update_student` (e-mail) revoga convites pendentes. A regra `cannot_graduate_self` (Sprint 04 e 06a) passa a valer também para **quem é responsável do aluno** (`guardians.profile_id`): o professor que é pai não aprova, não anula, não emite nem cancela o certificado do filho. pgTAP das Sprints 02, 04 e 06a rodam de novo.
- **Seed sintético:** `demo.aluno@beltflow.test` (adulto com conta), `demo.responsavel@beltflow.test` (responsável legal conferido de uma criança de 9 anos e de um adolescente de 14), um responsável com vínculo **não conferido** (vê nada), um aluno de 17 anos e 364 dias e um de 18 completos, um nascido em 29/02, um convite pendente e um vencido. **Datas de nascimento calculadas a partir de `current_date`**, para o seed não envelhecer. Só nomes com "(fictício)" e e-mails `@beltflow.test`.

### 07b
| Tabela ou mudança | Campos principais | Observações |
|---|---|---|
| `leads` | `academy_id`, `full_name`, `phone`, `email` (pelo menos um), `for_minor`, `participant_first_name` (só quando menor), `participant_age` (3–99), `class_id` (FK composta, opcional), `preferred_period`, `message` (até 500), `source`, `stage`, `trial_on`, `trial_class_id`, `lost_reason`, `consent_text_version`, `consent_at` (obrigatórios quando `source = site`), `suspected_spam`, `converted_student_id` (FK composta), `last_activity_at`, `anonymized_at`, `created_by` (nulo quando veio do site) | CHECKs nomeados (contato quando não anonimizado; motivo quando perdido; aluno quando convertido). SELECT por dono e admin (D-S7-11). Escrita só por RPC. Auditada com máscara |
| `lead_events` | `lead_id` (FK composta), `kind` (`stage_change`, `contact_attempt`, `trial_scheduled`, `site_request`, `note`), `from_stage`, `to_stage`, `channel`, `outcome`, `note` (até 300), `actor_id`, `created_at` | Imutável, exceto a anonimização (que limpa `note`). Auditada com máscara |
| `academy_sites` | `academy_id` (PK), `headline` (até 80), `about` (até 1500), `address_line`, `whatsapp` (só dígitos, com DDI), `instagram` (só o usuário), `contact_email`, `logo_path`, `published_at/by`, `unpublished_at/by`, `privacy_text_version`, `updated_by` | Escrita por RPC, por quem a D-S7-6 decidir. SELECT pela equipe da academia; o anônimo nunca lê a tabela. Auditada |
| `classes.show_on_site` | boolean, padrão `false` | Escrita pela RPC da turma |
| `public_rate_limits` | `bucket` (`lead_ip`, `lead_academy`), `key_hash`, `window_start`, `count` | RLS ligada, sem grant e sem policy (zero acesso para `anon` e `authenticated`); só `submit_public_lead` usa, com a linha travada. Limpeza das janelas vencidas na mesma função |
| Bucket `site-assets` (público, só leitura) | `<academy_id>/logo-<uuid>.png\|jpg` | Regras na seção 4.2. Escrita só por quem edita o site (D-S7-6). O bucket privado `academy-assets` da 06a continua privado |

- **RPCs:** `public_site(slug)` (**única** função executável pelo `anon`; lista fechada de campos, só de academia ativa com site publicado), `submit_public_lead(slug, payload, ip_hash)` (**só `service_role`**), `create_lead(...)`, `update_lead_stage(lead, stage, trial_on, trial_class, lost_reason)`, `add_lead_event(lead, ...)`, `convert_lead_to_student(lead, dados do aluno, versão da ciência)`, `delete_lead(lead)` (só o dono), `release_spam_lead(lead)` e `discard_spam_leads(academy)` (quarentena), `anonymize_stale_leads()` (sem grant para `authenticated`), `save_academy_site(...)` (dono ou, pela D-S7-6, `platform_save_academy_site(slug, ...)`, só para `platform_admins`, que toca apenas `academy_sites` e o `site-assets` daquela academia, auditada com o ator), `set_site_published(academy, published)` (só o dono).
- **Grants e uma armadilha conhecida:** quase toda migration do projeto repete `revoke execute on all functions in schema public from public, anon`, o que tiraria o `public_site` do `anon` sem aviso. Por isso: cada migration nova que tiver esse `revoke` devolve o grant explicitamente, e um pgTAP **positivo** ("o `anon` executa `public_site`") quebra se alguma migration futura tirar o direito, junto com o pgTAP negativo que lista os privilégios do `anon` e falha com qualquer outro.
- **Seed sintético:** site publicado da Academia Demo com textos fictícios, três turmas no site e uma fora; uma segunda academia com site **não** publicado (teste do 404); leads em todas as etapas, um perdido, um convertido, um anonimizado e um em quarentena.

## 6. Permissões (proposta)
| Ação | Dono | Admin | Professor | Financeiro | Equipe BeltFlow | Aluno (portal) | Responsável (portal) |
|---|---|---|---|---|---|---|---|
| Convidar para o portal, revogar convite e acesso (`managePortalAccess`) | ✅ | ✅ | ❌ (D-S7-4) | ❌ | ❌ | — | — |
| Ver a situação do acesso ao portal (`seePortalAccess`) | ✅ | ✅ | ✅ | ❌ | ❌ | — | — |
| Confirmar vínculo do responsável (`verifyGuardianLink`) | ✅ | ✅ | ❌ | ❌ | ❌ | — | — |
| Ver os próprios dados no portal (seção 3.4) | — | — | — | — | ❌ | ✅ (18 ou mais) | ✅ (filhos menores conferidos) |
| Baixar o certificado pelo portal | — | — | — | — | ❌ | ✅ | ✅ |
| Ver e trabalhar os leads, converter (`seeLeads`, `manageLeads`) | ✅ | ✅ | ❌ (D-S7-11) | ❌ | ❌ | — | — |
| Excluir lead, liberar ou descartar a quarentena (`deleteLead`) | ✅ | ❌ | ❌ | ❌ | ❌ | — | — |
| Turma aparece no site (`showOnSite`) | ✅ | ✅ | ❌ | ❌ | ❌ | — | — |
| Editar o conteúdo do site e o logo (`editSite`) | D-S7-6 | ❌ | ❌ | ❌ | D-S7-6 (pgTAP prova que ela continua lendo zero linhas nas outras tabelas da academia) | — | — |
| Publicar e despublicar o site (`publishSite`) | ✅ | ❌ | ❌ | ❌ | ❌ | — | — |

A matriz entra nos dois lados (`roles.ts` e SQL) com o db-mirror (os nomes entre parênteses) e as mutações. O portal não usa a matriz da equipe: tem um `requirePortal(slug)` próprio, que nunca devolve uma membership.

## 7. Regras
1. **Duas portas separadas:** `/app/[academySlug]` continua só para a equipe (`requireAcademy`); `/portal/[academySlug]` só para aluno e responsável (`requirePortal`). Quem é das duas usa cada uma com o seu papel. O proxy barra anônimos também em `/portal` (o aceite do convite fica em `/invite/portal/[token]`, fora do prefixo) e deixa `/a/*` fora da renovação de sessão.
2. **O tenant vem da URL e o aluno vem do banco:** o portal nunca aceita `academy_id`; o slug da URL e o `student_id` (o responsável com vários filhos) são conferidos juntos por `portal_can_see_student` em toda RPC, e a página responde 404 a qualquer recusa.
3. **Nada de dado de terceiro no portal:** nem nome de colega de turma, nem quem marcou a presença, nem textos livres da equipe.
4. **Certificado no portal:** a rota do PDF do portal reaproveita o desenho da 06a, a partir do snapshot devolvido por `portal_certificate_snapshot`; `no-store`; mesmos bytes da rota da equipe na mesma `render_version`.
5. **Ninguém decide sobre si nem sobre o filho:** `cannot_graduate_self` vale para a conta do aluno e para a do responsável (5, 07a).
6. **Site gerado dos dados:** horário mudou na grade, o site muda na próxima visita. O site nunca mostra número de alunos, preço ou professor.
7. **Lead e aluno são coisas diferentes:** o lead não aparece na chamada nem nas listas de alunos até a conversão. Quem vai fazer a aula experimental na chamada é convertido antes, com a situação `experimental` que já existe; a métrica de conversão só conta quando o aluno passa a `active` (D-S7-15).
8. **Datas no fuso da academia:** idade, 18 anos, "hoje" do CRM e prazo de 180 dias.
9. **Erros:** chaves novas (`portal_minor_no_account`, `portal_invitation_*`, `cannot_verify_own_link`, `guardian_link_not_verified`, `lead_*`, `site_*`, `rate_limited`) traduzidas em `src/lib/errors.ts`, com teste.

## 8. Telas (mobile primeiro, visual v2)
### 07a
- **Portal** (`/portal/[academySlug]`), seguindo a referência **ref-v2-04**: navegação em **pílulas no topo** (Início, Graduação, Frequência, Mensalidades, Certificados, Horários), o logotipo, cartões grandes. Início com o **cartão de destaque** ("Oss, <primeiro nome>!", a faixa desenhada com os graus, tempo na faixa) e o **Beltinho** na pose "Faixa"; "semanas seguidas" só com o número calculado dos dados (sem número, sem cartão). Mensalidade em aberto com a pose "Guarda" e sem botão de pagar (não existe pagamento pelo app). Estado vazio com a pose "Dúvida".
- **Responsável:** seletor dos filhos em pílulas acima das abas; sem filho conferido, uma tela explicando "a academia ainda precisa confirmar o seu vínculo".
- **`/portal`:** lista de academias e de alunos quando há mais de um; com um só, vai direto.
- **Aceite do convite** (`/invite/portal/[token]`): como o da equipe, com os termos e a política da BeltFlow à vista.
- **Equipe — ficha do aluno:** seção "Acesso ao portal" (`SectionCard`): situação (sem acesso, convite pendente com validade, ativo desde), "Convidar", "Copiar link", "Copiar mensagem", "Revogar"; para menor, a frase "Menores não têm conta: quem acompanha é o responsável".
- **Equipe — ficha do responsável:** "Acesso ao portal" e, em cada vínculo, "Confirmar vínculo" com a pergunta da seção 3.2.
- **Equipe — lista de alunos:** filtro "Acesso ao portal" (sem acesso, convite pendente, ativo), para convidar a turma inteira sem abrir ficha por ficha.
### 07b
- **Interessados** (`/app/[slug]/leads`, item "Interessados" no grupo Academia): lista com pílulas por etapa e o contador de cada uma, "Aulas experimentais de hoje" no topo e a quarentena à parte (dono). Cartão do lead com nome, idade, há quanto tempo, próxima ação; "Registrar contato" em até 2 toques a partir da lista; "Ligar" e "Abrir WhatsApp" (D-S7-12).
- **Lead** (`/app/[slug]/leads/[leadId]`): linha do tempo, mudar etapa, agendar aula (data e turma), "Virou aluno" (vai para o cadastro preenchido), "Perdido" com motivo, "Excluir dados" (dono).
- **Site** (`/a/[slug]`), fora da barra do app, num layout próprio sem sessão: topo com o logo e o nome, chamada, botão laranja "Agendar aula experimental", horários por dia da semana em cartões (no celular, um dia por vez em pílulas), endereço, WhatsApp e Instagram da academia, formulário, rodapé "Feito com BeltFlow" e o link do aviso de privacidade. Página de confirmação sem repetir o que foi digitado.
- **Site da academia** (`/app/[slug]/settings/site`): prévia, publicar e despublicar (dono), turmas no site com o aviso do nome público; o editor de conteúdo fica onde a D-S7-6 decidir (painel da plataforma ou aqui).
- **Visão geral:** `StatCard` "Interessados" com os novos e o mais antigo sem contato; aviso da quarentena quando houver.

## 9. Critérios de aceitação
### 07a
| # | Critério | Prova |
|---|---|---|
| P1 | **Acesso próprio:** o aluno adulto com conta vê só os próprios dados; outro aluno, outra academia, slug de outra academia e UUID conhecido dão 404 | pgTAP por UUID conhecido nas RPCs `portal_*`; E2E desktop e celular com o id de outro aluno e de outra academia |
| P2 | **Vínculo responsável:** o responsável vê só os filhos menores com vínculo de responsável legal **conferido**; sem conferência, com vínculo comum, depois dos 18, com o aluno cancelado ou arquivado, ou depois de trocar o e-mail, nada | pgTAP com as datas do seed (17 anos e 364 dias, 18 anos, 29/02); E2E com o responsável não conferido |
| P3 | Menor não ganha conta (convite e aceite recusados); o convite usa só o e-mail do cadastro; ninguém confere o próprio vínculo | pgTAP; sabotagens (tirar a checagem de idade, aceitar e-mail livre, tirar o `cannot_verify_own_link`) |
| P4 | Convite: token de 256 bits só em hash, uso único, 7 dias, preso ao e-mail confirmado, revogável; revogar o acesso corta na hora; `next` do login sem redirecionamento aberto | pgTAP (como o 04 dos convites); unit `safeNextPath`; E2E do aceite |
| P5 | Conta do portal lê **zero linhas** por SELECT direto em todas as tabelas privadas e não executa nenhuma RPC da equipe com sucesso | pgTAP que percorre as tabelas de `public` e as RPCs da equipe com a conta do aluno e a do responsável |
| P6 | O mínimo vai para o navegador: nada da coluna "não mostra" da seção 3.4 no payload das **6 páginas** do portal | teste das RPCs (chaves exatas) e sonda do payload RSC, como na Sprint 03 |
| P7 | Certificado pelo portal: mesmo `sha256` da rota da equipe; cancelado e de outro aluno dão 404 | unitário e E2E |
| P8 | No celular, a faixa e a mensalidade mais próxima aparecem no início, sem toque depois de entrar; baixar o certificado em 2 toques | E2E no projeto mobile |
| P9 | Matriz da seção 6 nos dois lados; conferência do vínculo, convites e revogações auditados; responsável não aprova nem emite para o filho | pgTAP, db-mirror, mutações, sabotagens |
| P10 | **Isolamento entre academias da equipe:** dono e admin da academia B não leem nem escrevem `portal_invitations` e `student_guardians.verified_*` da A, e `create_portal_invitation`, `revoke_portal_access` e `verify_guardian_link` recusam ids da A | pgTAP por UUID conhecido |
### 07b
| # | Critério | Prova |
|---|---|---|
| S1 | **Página publicada:** o anônimo abre `/a/<slug>` com os horários das turmas marcadas; despublicada, suspensa ou inexistente dá o mesmo 404; despublicar tira do ar sem reiniciar o servidor; um membro da equipe logado vê a mesma página; a resposta não traz `Set-Cookie` e traz `no-store` | E2E sem login e com login (publicar, abrir, despublicar, 404); pgTAP **positivo** de `public_site` para o `anon` |
| S2 | Nenhum dado de aluno, professor ou equipe no site: o HTML não contém nenhum nome de aluno, responsável ou professor do seed; `public_site` devolve exatamente as chaves previstas | sonda do HTML contra a lista de nomes do seed (alunos, responsáveis e `instructors`); pgTAP das chaves |
| S3 | `anon` só executa `public_site`; `submit_public_lead` só pela chave de serviço; só um arquivo usa a chave, e só para essa função | pgTAP dos privilégios; teste estático; sabotagem (grant ao `anon`) |
| S4 | **Lead no funil:** o envio válido cria um lead "novo" com a versão do consentimento e aparece na lista da equipe | E2E do formulário até a lista do CRM |
| S5 | Proteção: honeypot e envio rápido não gravam e respondem como sucesso; o limite por IP recusa com a mensagem; acima do teto da academia vai para a quarentena; a repetição em 24 h vira evento, **sem mudar nenhum campo** do lead, com resposta idêntica; nenhum log com corpo ou IP | unitário da rota (inclusive a busca por `console.*` com o pedido), pgTAP de `submit_public_lead` (limite, janela, IPv6 /64, quarentena, deduplicação), E2E |
| S6 | Menor: "para mim" com menos de 18 não grava; "para meu filho" guarda só primeiro nome e idade | unitário (Zod) e pgTAP (CHECK) |
| S7 | Funil: transições válidas, motivo do perdido obrigatório, histórico registrado; a conversão cria o aluno com as regras do `create_student` e liga o lead na mesma transação; o lead convertido fica sem contato | pgTAP e E2E da conversão |
| S8 | Prazo de guarda e auditoria: `anonymize_stale_leads` limpa o lead parado há 180 dias, inclusive as notas; o `audit_logs`, lido direto como `postgres`, não tem nome, telefone, e-mail, mensagem nem nota de nenhum lead | pgTAP com relógio fixo; teste estático do mapa da 06b com as tabelas novas |
| S9 | Isolamento entre academias em `leads`, `lead_events`, `academy_sites`, no bucket `site-assets` e nas RPCs do CRM; `public_rate_limits` sem acesso para `anon` e `authenticated`; a equipe BeltFlow, pela porta do site, não lê nada além do conteúdo do site | pgTAP por UUID conhecido; E2E |
| S10 | Lista do CRM abre em menos de 300 ms com 10 mil leads na academia | medição no banco local, como na Sprint 04 |
### As duas
| # | Critério | Prova |
|---|---|---|
| G1 | Lint, tipos, unitários, build, pgTAP, `db lint`, mutações, sabotagens, `npm audit`, E2E duas vezes no mesmo servidor; revisões de segurança (com foco no anônimo, no portal e na chave de serviço), de banco e de UX com capturas | saída dos comandos e relatório |
| G2 | Documentos: tipos regenerados; `DATABASE.md`; `SECURITY.md` (a frase "nenhuma chave secreta usada" muda, superfícies novas); `ARCHITECTURE.md` (`/portal`, `/a`, `/invite/portal`, chave de serviço isolada); `DEPLOYMENT.md` e `.env.example` (`SUPABASE_SECRET_KEY`, segredo do HMAC do IP, cabeçalho de IP da Vercel, `pg_cron` na nuvem); `DECISIONS.md` (ADRs da chave de serviço, do cache do site e, se for o caso, da porta da equipe BeltFlow no site); `PRD.md` (interessado vira `leads`; itens do site e do portal que ficaram fora); `legal/DATA_INVENTORY.md` (seções 2, 3, 4.5, 4.11 e as novas: contas, conferência, leads, IP em hash, link do WhatsApp, logs da hospedagem com URL e IP do POST); CLAUDE.md (convenção do site sem cookies e do grant do `public_site`; "Estado atual"); CHANGELOG, ROADMAP e memória | diff dos documentos |

## 10. Riscos
- **Menores e LGPD:** mesmo sem conta de menor, o responsável vê dados de criança; a regra, o texto do aceite e a conferência presencial são propostas técnicas que o advogado valida antes de dado real. Se ele pedir outra regra, a mudança fica em `portal_can_see_student` e nos textos versionados.
- **Termos da conta:** hoje o cadastro não registra aceite de termos nem de política (a BeltFlow é controladora da conta, inventário, seção 2). O aceite do convite passa a registrar a versão; o aceite no cadastro da equipe vira portão do piloto.
- **A chave de serviço é nova no app:** hoje nenhuma chave secreta é usada (SECURITY). Mitigação: função com `execute` só para `service_role`, um arquivo `server-only`, cliente sem sessão, teste estático, variável só no servidor, nunca em log, e a ADR. Se vazar, ela ignora o RLS em tudo: por isso a alternativa de menor privilégio está na D-S7-8.
- **IP atrás da Vercel:** o limite por IP depende do cabeçalho que a Vercel define; localmente qualquer um forja. A deduplicação, a quarentena e o teto por academia seguram o pior caso; conferir o cabeçalho na documentação oficial antes do deploy.
- **Ataque ao formulário (corrigido depois da revisão de 19/12):** um atacante com muitos IPs consegue pôr até ~200 pedidos falsos por dia na lista principal antes do teto da academia; acima dele, a quarentena guarda os 500 mais recentes (um pedido real no meio da enchente pode ser empurrado para fora antes de o dono revisar). Limites por IP e por bloco IPv6 /48 seguram o caso comum. Se acontecer, o CAPTCHA (Turnstile) é a próxima camada, com decisão.
- **E-mail de confirmação:** a conta do aluno depende da confirmação do Supabase Auth, que em produção precisa do SMTP próprio (pendência antes do piloto). Localmente usa o servidor de teste.
- **Cache do site (ADR-0003):** sem cache, cada visita consulta o banco. Para o piloto é pouco; se pesar, a D-S7-7 já diz o caminho.
- **Grant do `public_site` sumindo:** coberto pelo pgTAP positivo e pela convenção no CLAUDE.md (seção 5).
- **Agendamento (`pg_cron`):** conferir se o Supabase local e o de produção oferecem a extensão; até lá, a anonimização roda pela equipe BeltFlow.
- **Repositório público (D11):** nada de texto jurídico real ou dado real; tornar privado antes do piloto.
- **Tamanho:** se apertar, na 07a sai primeiro o filtro "Acesso ao portal" da lista de alunos e a aba "Horários"; na 07b, a quarentena vira recusa simples e o S10 cai para 2 mil leads. Isolamento, regras dos menores, consentimento, prazo de guarda, auditoria mascarada e testes não saem.
- **Dependências:** 06a, 06b e v2 ainda não estão em `develop`; a 07 começa depois dos merges, para não carregar três branches. A auditoria mascarada depende do mapa da 06b já integrado.

## 11. Decisões para o fundador (com recomendação)
| ID | Pergunta | Alternativas | Recomendação | Quando |
|---|---|---|---|---|
| D-S7-0 | Dividir e em que ordem? | Uma sprint só; CRM interno primeiro (gera a linha de base da conversão desde o início do piloto), depois portais, por último o site com formulário (quando o texto jurídico estiver pronto) | **Dividir em 07a (portais) e 07b (CRM e site), nesta ordem**, cada uma com relatório e PR, de porte parecido com a 06a. Se a academia do mestre quiser antes captar alunos que mostrar dados aos alunos, inverta: o plano já separa as duas | Antes de começar |
| D-S7-1 | Como conferir que o responsável é quem diz ser? | Foto de documento no app; só o convite por e-mail | **Conferência presencial registrada pelo dono ou admin (pessoa, relação e e-mail; sem guardar documento) + convite só para o e-mail do cadastro, preso ao e-mail confirmado** | Antes de começar |
| D-S7-2 | Contas de menores | 12 a 17 com conta própria e autorização registrada do responsável; conta para todo menor com o responsável | **No piloto, nenhuma conta antes dos 18; o responsável conferido vê; o acesso dele acaba aos 18.** Contas de 12 a 17 depois do parecer do advogado (seção 3.3 já descreve como) | Antes de começar |
| D-S7-3 | O que o portal mostra | Mostrar também a elegibilidade ("pronto para avaliação") | **Só o da seção 3.4, sem elegibilidade**: elegibilidade não é aprovação, e mostrar ao aluno cria pressão sobre o mestre | Antes de começar |
| D-S7-4 | Quem convida para o portal | Também o professor | **Dono e admin** | Antes de começar |
| D-S7-5 | Acesso conforme a situação do aluno | Manter por 90 dias depois do cancelamento | **Ativo, afastado, experimental e inativo mantêm; cancelado e arquivado perdem na hora**; responsável de aluno adulto não vê nada | Antes de começar |
| D-S7-6 | Quem edita o site (texto e logo) | O dono edita tudo (exceção à decisão de 18/12, como no certificado) | **Seguir a decisão de 18/12: a equipe BeltFlow edita texto e logo por uma porta só desse conteúdo, auditada e com ADR; o dono publica e despublica; dono e admin escolhem as turmas (turma nova fica fora do site).** Se você preferir a exceção, o editor vai para o dono e a porta da plataforma não existe | Antes de começar a 07b |
| D-S7-7 | Cache do site público (ADR nova, complemento da ADR-0003) | Cache curto na CDN (60 s); página estática revalidada ao publicar | **Sem cache compartilhado no piloto** (cliente sem cookies, renderização a cada pedido, `no-store`). Quando pesar, a única exceção possível é o site, só com `public_site`, revalidado ao publicar | Antes de começar a 07b |
| D-S7-8 | Como o formulário grava | (a) O `anon` chama a função direto: o limite por IP dependeria dos cabeçalhos repassados ao banco pelo Supabase, que quem chama a API direto pode controlar (a confirmar na documentação oficial); (b) um papel do Postgres só com `execute` nessa função, com conexão direta do servidor (menor privilégio, mas é outro segredo e outra conexão a cuidar) | **Chave de serviço isolada num arquivo e numa função** (ADR nova), com o teste estático da seção 4.3 | Antes de começar a 07b |
| D-S7-9 | CAPTCHA | Cloudflare Turnstile já no lançamento | **Não agora:** honeypot, tempo mínimo, limite no banco e quarentena; Turnstile só se houver abuso, com a sua decisão | Pode ser depois |
| D-S7-10 | Prazo de guarda do lead não convertido | 90 dias; 1 ano; apagar em vez de anonimizar | **180 dias sem atividade, anonimizando** (a métrica de conversão continua), a validar pelo advogado | Antes de começar a 07b |
| D-S7-11 | Quem vê o CRM | Também o professor (aulas experimentais da turma dele) | **Dono e admin**; o professor entra depois, se a academia pedir | Antes de começar a 07b |
| D-S7-12 | Botões "Ligar" e "Abrir WhatsApp" | Nenhum botão; integração real | **Sim, como links que só abrem o app do aparelho**, sem mensagem pronta e sem integração | Antes de começar a 07b |
| D-S7-13 | Endereço do site | `/<slug>` na raiz; subdomínio | **`/a/<slug>`**, com o mesmo slug da academia (não colide com as rotas do app) | Pode ser depois |
| D-S7-14 | Fotos, equipe, cores e modalidades no site | Já na 07b | **Depois do piloto**, com o material e as autorizações de imagem | Pode ser depois |
| D-S7-15 | Quando o lead conta como matrícula | Quando o cadastro de aluno é criado | **O lead "vira aluno" quando o cadastro é criado (experimental ou ativo), mas a conversão do OUTCOMES só conta quando esse aluno passa a ativo** | Antes de começar a 07b |
| D-S7-16 | Textos jurídicos (aviso do site, aceite do formulário, termos da conta) | Esperar o advogado para começar | **Começar com textos provisórios versionados** (como o D-S2-9); nada com dado real antes do texto do advogado | Antes de começar |
| D-S7-17 | Site aparece no Google | `noindex` até o lançamento | **Indexável quando publicado** | Pode ser depois |

## 12. Revisão independente (19/12/2026)
Um crítico independente leu o plano contra o CLAUDE.md, os documentos de `docs/` e o código (migrations, proxy, `.env.example`, a branch da 06b), em três frentes: regras do projeto, segurança e LGPD, escopo e valor para o piloto.
- **Obrigatórios, todos incorporados:** `public_site` protegido do `revoke` em massa das migrations e lido sem cookies, com o proxy fora de `/a/*` (seções 4.2 e 5, S1); "sem cache" garantido de fato e testado ao despublicar (4.2, S1); deduplicação que não sobrescreve o lead de outra pessoa (4.3, S5); convite só para o e-mail do cadastro, conferência que inclui o e-mail e ninguém confere o próprio vínculo (3.1, 3.2, P3); isolamento entre academias da equipe nas tabelas novas do portal (P10) e em `public_rate_limits` (S9); auditoria mascarada por um gatilho novo, porque a 06b só mascara na exibição (4.1, S8); termos da conta e capacidade civil dos adolescentes (3.1, 3.3, riscos); lista de documentos completa (G2, PRD); porta da equipe BeltFlow no site especificada (5, 6, D-S7-6).
- **Recomendados incorporados:** alternativa de menor privilégio e afirmação sobre o IP marcada "a confirmar" (D-S7-8); aceite do convite fora do prefixo protegido (3.1); slug da URL nas RPCs do portal (5, regra 2); inconsistências de abas, de quem escolhe as turmas e dos nomes do db-mirror; **nenhuma conta antes dos 18 no piloto** (D-S7-2); regras para situações do aluno e responsável de adulto (D-S7-5); métrica de conversão pela passagem a ativo (D-S7-15); IPv6 por /64 e cabeçalho da Vercel (4.3); quarentena em vez de recusa no teto da academia (4.3); regras do logo (4.2); nada de corpo ou IP em log (4.3, S5); aviso do nome da turma (4.2, S2); ordem alternativa com o CRM primeiro (D-S7-0); cortes de escopo como versão base (seção 2); filtro e mensagem pronta para convidar muitos (8, 3.1).
- **Opcionais incorporados:** seed com datas relativas e 29/02; link do WhatsApp no inventário; responsável que é professor não aprova nem emite para o filho; confirmação ao mudar a data de nascimento de quem tem acesso.
- **Não incorporado:** a estimativa em dias por parte (o plano dá o porte relativo, como a 06a; o ritmo depende da autorização de cada etapa).
