# Sprint 06 — Plano: certificados básicos (06a) e auditoria (06b)

**Status:** **proposta, aguardando a aprovação do fundador.** Nenhum código escrito. Escrita em 19/12/2026, de madrugada, enquanto o fundador dormia, e revista por um crítico independente (regras do projeto, domínio do Jiu-Jitsu e escopo): 4 pontos obrigatórios e 15 recomendados, todos incorporados abaixo. Nada desta sprint começa antes da aprovação dele.
**Começa quando:** o fundador aprovar a defesa da chamada e a Sprint 05, aprovar este plano e responder às decisões da seção 9 marcadas "antes de começar".
**Base:** `develop` depois dos merges da defesa da chamada e da Sprint 05. Branches: `feature/sprint-06a-certificates` e depois `feature/sprint-06b-audit`.
**Aceite do roadmap:** "PDF válido, acesso restrito, testes, build, revisão de segurança". PRD: "certificado é emitido com snapshot dos dados"; "PDF válido e fiel ao modelo"; no MVP, certificados com logo, cores, textos, assinaturas e campos dinâmicos; o editor livre, o QR e a verificação pública vêm depois. É a última sprint do MVP.

## Resumo para o fundador (uma página)
- **Proposta: dividir em duas entregas**, cada uma com o seu relatório e o seu PR. A soma é maior que as Sprints 04 e 05.
  - **06a, certificados:** depois de aprovar uma troca de faixa, o mestre emite o certificado e baixa o PDF (A4 deitado), pronto para imprimir e assinar à mão. No dia de graduação, emite e baixa todos de uma vez num PDF só.
  - **06b, auditoria:** o dono vê o "Histórico de alterações" em português (quem registrou o pagamento, quem corrigiu a chamada, quem aprovou a graduação), com filtros.
- **O certificado não muda depois de emitido:** ele guarda uma cópia dos dados do dia. Um certificado errado se cancela com motivo e se emite de novo.
- **Sua decisão de 18/12 vale aqui também:** quem aplica o logo, as cores e os textos do certificado é a equipe BeltFlow, no painel da plataforma. O dono vê a prévia, sem editar. A assinatura principal é sempre a de quem aprovou a graduação, como já é no histórico.
- **Antes de qualquer código:** uma maquete do certificado (adulto e infantil), feita com a marca BeltFlow, para você aprovar.
- **Fora desta sprint:** editor livre, QR e página pública de verificação, certificados de campeonato, envio por WhatsApp ou e-mail.
- **O que preciso de você antes de começar:** aprovar o plano e a divisão, e responder D-S6-1 a D-S6-5 (seção 9). As principais: quais passos ganham certificado (troca de faixa e também graus?) e se o histórico de alterações fica só para o dono.

## 1. Objetivo
1. **06a:** toda troca de faixa aprovada no app pode virar um certificado em PDF fiel à maquete aprovada, emitido só por quem aprova graduação, com os dados copiados no dia e acesso restrito à equipe certa, um por um ou em lote no dia de graduação.
2. **06b:** o dono enxerga o histórico de alterações da academia sem SQL, com textos legíveis e sem expor o que a RLS esconde.

Para o OaaS (OUTCOMES), a 06a entrega a base do sinal "Certificado pendente → Lembrar responsável → Tempo até emissão": a data da graduação e a data da emissão ficam no banco, e a lista de pendentes conta só os passos que ganham certificado.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Editor livre de modelo (arrastar, fontes, fundos, posições) | Depois do piloto (PRD: evolução) |
| QR e página pública de verificação | Depois do piloto (ARCHITECTURE); o número já sai no PDF para a verificação futura |
| Assinatura em imagem | Depois do piloto; no MVP o PDF é impresso e assinado à mão |
| Certificado no portal do aluno e do responsável | Sprint 07 |
| Lembrete de certificado pendente | Sprint 08 |
| Certificados de campeonato, seminário ou evento | Sprint 08 ou depois |
| Exclusão a pedido do titular (LGPD) | Etapa própria antes do piloto com dados reais; esta sprint acrescenta o que ela precisa cobrir (seção 8) |
| Filtro da auditoria por aluno e exportação em CSV ou PDF | Depois do piloto, se pedirem |

## 3. Modelo de dados (migrations novas, versionadas)
### 06a
| Tabela | Campos principais | Observações |
|---|---|---|
| `academy_branding` | `academy_id`, `version`, `logo_path` (Storage privado, opcional), `accent_color`, `certificate_title`, `certificate_body` (texto com campos como `{nome}`, `{faixa}`, `{data}`, `{cidade}`), `lineage_line` (equipe ou linhagem, opcional), `extra_signatures` (até 2 linhas: nome e função), `degree_certificates` (bool, D-S6-2), `updated_by` | **Só a equipe BeltFlow escreve**, por RPC de Super Admin (sua decisão de 18/12). Cada gravação cria uma versão nova. Academia nova nasce com a versão 1 do modelo BeltFlow. Auditada pelo `audit_row`. RLS: a equipe da academia que vê certificados lê a versão atual |
| `certificate_counters` | `academy_id`, `year`, `last_number` | Sem grant para `authenticated`, RLS ligada; só a RPC de emissão usa, com a linha travada (`FOR NO KEY UPDATE`). Ano = ano da emissão no fuso da academia |
| `certificates` | `academy_id`, `graduation_id` (FK composta), `branding_version`, `render_version`, `number` ("2026-0001"), `snapshot` (jsonb: nome, faixa e grau com o texto do app, data da graduação, cidade e nome da academia, aprovador com faixa e grau, linhas extras), `issued_by/at`, `request_id` (idempotência), `revoked_by/at`, `revocation_reason` | **Imutável:** só o cancelamento, uma vez, com motivo. Um ativo por graduação (índice parcial). **Sem arquivo guardado:** o PDF é gerado na hora a partir do snapshot (seção 5, regra 3) |

- Escrita só por RPC `SECURITY DEFINER` com `search_path = ''`, papel conferido e trava da linha; RLS só de SELECT; grants explícitos; auditoria; CHECKs com nome; pgTAP negativo entre academias para toda tabela e RPC.
- **RPCs:** `issue_certificate(graduation_id, request_id)` (reserva o número, grava o snapshot; reenvio com o mesmo `request_id` devolve o certificado já emitido), `issue_certificates_for_date(academy, date, request_id)` (lote do dia de graduação, mesma regra), `revoke_certificate(certificate_id, reason)`, `save_academy_branding(academy, ...)` (só Super Admin).
- **Mudança em RPC existente:** `void_graduation` passa a cancelar, na mesma transação, o certificado ativo da graduação anulada, com `revoked_by` = quem anulou e o motivo "Graduação anulada: <motivo>" (exceção à regra "o professor só cancela os que emitiu"). Os pgTAP 16 a 19 e as mutações da Sprint 04 rodam de novo; mutações novas: tirar a cascata; cascata alcançando graduação de outra academia.
- **Storage:** só o logo, no bucket privado `academy-assets` (`academy_id/logo.png`), escrito pelo servidor numa função isolada com a chave de serviço (ADR nova, como manda a ARCHITECTURE: "service role excepcional e isolada"), depois de conferir que quem pede é Super Admin. Sem policy de escrita para `authenticated`.
- **Seed sintético:** branding v1 da Academia Demo, dois certificados emitidos (adulto e infantil) e um cancelado (só linhas no banco; o PDF sai na hora).

### 06b
- **Leitura do `audit_logs` só pela RPC `audit_feed`:** a migration tira o SELECT direto do `authenticated` e a policy `audit_logs_select` (hoje dono e admin leem as linhas inteiras pela API, com observações, motivos e e-mails). pgTAP prova que um SELECT direto do admin e do dono não devolve nada.
- **`audit_feed(academy, period, actor, type, cursor)`:** 50 por página, ordem por data e id; devolve quando, quem (nome do perfil, "Sistema" quando não há ator, ou "conta removida"), a ação e a entidade traduzidas e um resumo do que mudou, montado no banco por um mapa de campos por tabela.
- **Mapa com negação por padrão:** tabela ou coluna fora do mapa aparece como "alterado", sem conteúdo. Campos sensíveis (observações, justificativas, motivos, telefones, e-mails, endereços) nunca mostram conteúdo. Um teste estático falha se uma tabela com o trigger `audit_row` não tiver entrada no mapa, como o db-mirror.
- **Índices:** `(academy_id, created_at desc)` (existe) e `(academy_id, actor_id, created_at desc)` (novo).

## 4. Permissões (proposta)
| Ação | Dono | Admin | Professor | Professor que aprova | Financeiro | Equipe BeltFlow |
|---|---|---|---|---|---|---|
| Ver e baixar certificados | ✅ | ✅ | ✅ | ✅ | ❌ (D-S4-13) | ❌ (só excepcional e auditado) |
| Emitir certificado (um ou em lote) | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Cancelar certificado, com motivo | ✅ | ❌ | ❌ | ✅, só os que emitiu (a anulação da graduação é exceção) | ❌ | ❌ |
| Logo, cores e textos do certificado | prévia | prévia | ❌ | ❌ | ❌ | ✅ (sua decisão de 18/12) |
| Ver o histórico de alterações | ✅ | D-S6-4 | ❌ | ❌ | ❌ | ❌ |

A matriz entra nos dois lados (`roles.ts` e SQL) com o db-mirror (`issueCertificate`, `revokeCertificate`, `seeCertificates`, `seeAudit`) e as mutações.

## 5. Regras
1. **Passos com certificado:** troca de faixa aprovada no app (inclusive a passagem do infantil para o adulto) e não anulada. Graus só se a academia tiver `degree_certificates` ligado (D-S6-2). A confirmação da faixa de partida não gera certificado (D-S6-6).
2. **Snapshot na emissão:** o certificado guarda os dados daquele dia. Corrigir o nome do aluno depois exige cancelar e emitir de novo, com motivo.
3. **PDF gerado na hora, não guardado:** com o snapshot, a versão do branding e a versão do layout (`render_version`, a biblioteca e o desenho) congelados, o PDF sai igual a cada download. Isso evita guardar arquivo, URL assinada e o problema de numerar o certificado numa transação e gravar o arquivo em outra. A geração fica numa rota do Node (não no edge, não numa Server Action, que não devolve arquivo binário), com `Cache-Control: no-store`, depois de conferir o papel.
4. **Número** sequencial por academia e ano da emissão, reservado na mesma transação da emissão (contador travado); emitir é idempotente pelo `request_id`, como o pagamento da Sprint 05. Se o banco recusar, nada é numerado.
5. **Layout** (a maquete aprovada manda): A4 deitado; nome e logo da academia (quando houver), título, nome do aluno, "conferida a faixa X" (e o grau, quando houver), data da graduação por extenso no fuso da academia, cidade, linha de equipe ou linhagem quando houver; assinatura principal = quem aprovou (nome, faixa e grau do snapshot, não editável, na linha do S4-SEC-01); até 2 linhas extras do branding; no rodapé, o número e a data da emissão. Faixa e grau com o mesmo texto do app (`src/lib/graduation/domain.ts`), testado para todas as cores, inclusive as faixas infantis de duas cores e os graus da preta. Sem foto do aluno.
6. **Fontes:** Manrope estática (Regular e Bold, com latim estendido, licença OFL) acrescentada em `brand/fonts/`; a variável em WOFF2 que existe hoje não serve para PDF. Se faltar um caractere do nome, o PDF é recusado com mensagem, em vez de sair com quadradinhos. Testes com "João", "Conceição", "Müller" e "Łukasz".
7. **Lote do dia de graduação:** "Emitir todos os pendentes desta data" e "Baixar para imprimir" (um PDF com uma página por aluno).
8. **Menores:** o certificado é privado (não há página pública nesta sprint), então o nome aparece. Quando a verificação pública vier, ela não mostra o nome de menores por padrão (SECURITY.md).
9. **Auditoria (06b):** filtros por período (padrão: últimos 30 dias), pessoa e tipo (pagamentos, graduações e certificados, chamada, alunos, equipe, configurações). A lista abre em menos de 300 ms com 100 mil linhas da academia no `audit_logs`, medido no banco local.

## 6. Telas (mobile primeiro; visual v2 se já aprovado, senão o atual)
- **Passo 0 (06a):** maquete do certificado, adulto e infantil, com a skill `beltflow-brand`, em `docs/design/certificado/`, aprovada pelo fundador antes do código.
- **Ficha do aluno, seção "Graduação":** em cada troca de faixa, "Emitir certificado" (quem pode) ou "Baixar certificado" e "Cancelar certificado" (com motivo); cancelados riscados, com o motivo.
- **Graduação → Certificados** (`/graduation/certificates`): emitidos (número, aluno, faixa, data, quem emitiu, situação), filtro por período e busca; "Graduações sem certificado" (só os passos da regra 1); lote por data.
- **Modelo do certificado** (`/settings/certificate`): prévia com dados fictícios, só leitura, com o aviso de que a equipe BeltFlow aplica o material da academia.
- **Painel da plataforma (Super Admin):** "Material da academia": logo, cor, textos e linhas extras, com a prévia.
- **Histórico de alterações (06b):** linha do tempo com filtros e "Carregar mais", no menu de quem pode ver.

## 7. Critérios de aceitação
| # | Critério | Prova |
|---|---|---|
| C1 | PDF válido: abre, A4 deitado, uma página por aluno, fontes embutidas, texto pesquisável com nome, faixa, data e número | `qpdf --check` e um leitor de PDF num script `docs/sprints/sprint-06/check-pdf.mjs` (fontes embutidas = `FontFile2` ou `FontFile3` em toda fonte), mais teste unitário que gera e lê o PDF |
| C2 | Fiel à maquete: o mesmo snapshot gera o mesmo texto e a mesma estrutura, e o mesmo `sha256` na mesma `render_version` | Teste unitário (texto, estrutura e hash); comparação visual pelo fundador com as capturas em `docs/sprints/sprint-06/` |
| C3 | Só os passos da regra 1 geram certificado; um ativo por graduação; anular a graduação cancela o certificado | pgTAP e sabotagens; pgTAP 16 a 19 e mutações da Sprint 04 verdes |
| C4 | Snapshot e certificado imutáveis; cancelamento único, com motivo, quem e quando; emissão idempotente | pgTAP (UPDATE e DELETE recusados, reenvio devolve o mesmo) |
| C5 | Acesso restrito: matriz da seção 4 nos dois lados; financeiro e quem é de outra academia não baixam | pgTAP, db-mirror, mutações e E2E (baixa quem pode, 404 para quem não pode) |
| C6 | Isolamento entre academias nas tabelas, nas RPCs, na rota do PDF e no bucket do logo | pgTAP por UUID conhecido e E2E com o id de outra academia |
| C7 | Numeração sem repetição com duas emissões ao mesmo tempo | pgTAP com duas conexões, como a Sprint 03 |
| C8 | No celular, a partir da ficha: emitir em até 2 toques mais a confirmação; baixar em 1 toque | E2E no projeto mobile |
| C9 | (06b) Auditoria legível, paginada, filtrável, sem conteúdo de campo sensível, só para quem pode; SELECT direto no `audit_logs` não devolve nada | pgTAP da RPC e do grant, teste estático do mapa e E2E |
| C10 | (06b) Lista da auditoria em menos de 300 ms com 100 mil linhas | medição no banco local, como na Sprint 04 |
| C11 | Lint, tipos, testes, build, revisões de segurança e de UX; chaves de erro novas em `src/lib/errors.ts` com teste; tipos regenerados; `DATABASE.md`, `SECURITY.md`, `DECISIONS.md`, CHANGELOG, memória e "Estado atual" do CLAUDE.md | saída dos comandos e relatório |

## 8. Riscos
- **Biblioteca de PDF e a Vercel:** a rota precisa das fontes no pacote da função (`outputFileTracingIncludes` no `next.config`), conferido no `next build`; tempo de geração e tamanho medidos na build local (a Vercel é do fundador). Versão e licença da biblioteca conferidas na documentação oficial antes de entrar no lockfile.
- **Bytes estáveis:** dependem de fixar datas e identificadores do PDF e de um recorte de fontes determinístico; uma atualização da biblioteca muda os bytes (por isso a `render_version`).
- **Modelo do mestre:** a academia do piloto pode ter um certificado próprio; a entrevista (D10) pode pedir textos diferentes. Texto é dado do branding, sem migration.
- **LGPD:** o snapshot é uma cópia nova e imutável do nome de alunos, inclusive menores. A pendência do fluxo de exclusão no `SECURITY.md` passa a incluir `certificates.snapshot` e as cópias no `audit_logs`.
- **Auditoria tirando o acesso direto:** a mudança de grant do `audit_logs` é uma mudança de segurança em tabela antiga; os testes da fundação e da Sprint 02 que leem auditoria passam a usar a RPC.
- **Prazo:** se apertar, sai primeiro o lote do dia de graduação (fica a emissão um a um) e depois a tela "Certificados" (a emissão pela ficha fica); PDF válido, acesso restrito e testes não saem.

## 9. Decisões para o fundador (com recomendação)
| ID | Pergunta | Alternativas | Recomendação | Quando |
|---|---|---|---|---|
| D-S6-0 | Dividir em 06a (certificados) e 06b (auditoria)? | Uma sprint só, cortando o lote e os filtros | **Dividir**, cada uma com relatório e PR | Antes de começar |
| D-S6-1 | Como gerar o PDF? | Componentes React próprios para PDF; navegador sem tela no servidor | **Biblioteca de PDF em JavaScript puro**, desenhando por coordenadas: leve, sem navegador no servidor, bytes estáveis para testar. Escolha final com a documentação oficial, antes do código | Antes de começar |
| D-S6-2 | Quais passos ganham certificado? | Também os graus, para todas as academias | **Troca de faixa (inclusive infantil para adulto); graus só se a academia pedir**, ligado pela equipe BeltFlow. Na maioria das academias o grau é dado no tatame, sem certificado | Antes de começar |
| D-S6-3 | O dono edita os textos do certificado? | Sim, os textos e as linhas extras (exceção à decisão de 18/12) | **Não: a equipe BeltFlow aplica tudo (logo, cor e textos), como você decidiu em 18/12; o dono vê a prévia.** Se você quiser a exceção, é só os textos | Antes de começar |
| D-S6-4 | Quem vê o histórico de alterações? | Dono e admin | **Só o dono no MVP**; o admin entra depois, se você quiser. Em qualquer caso, a leitura passa a ser só pela tela, com campos sensíveis sem conteúdo | Antes de começar |
| D-S6-5 | Verificação pública (QR) agora? | Página pública mínima, sem nome de menor | **Depois do piloto**, com o número já no PDF | Pode ser depois |
| D-S6-6 | Certificado da faixa de partida (quem chegou graduado)? | Permitir com "graduação anterior à BeltFlow" | **Não nesta sprint** | Pode ser depois |
