# Sprint 06 — Plano: certificados básicos e auditoria

**Status:** **proposta, aguardando a aprovação do fundador.** Nenhum código escrito. Escrita em 19/12/2026, de madrugada, enquanto o fundador dormia; nada desta sprint começa antes da aprovação dele.
**Começa quando:** o fundador aprovar a defesa da chamada e a Sprint 05 e aprovar este plano, respondendo às decisões da seção 9 marcadas "antes de começar".
**Base:** `develop` depois dos merges da defesa da chamada e da Sprint 05. Branch: `feature/sprint-06-certificates`.
**Aceite do roadmap:** "PDF válido, acesso restrito, testes, build, revisão de segurança". PRD: "certificado é emitido com snapshot dos dados"; "PDF válido e fiel ao modelo"; certificados com "logo, cores, textos, assinaturas, campos dinâmicos e PDF" no MVP, e o editor livre, o QR e a verificação pública depois. É a última sprint do MVP.

## Resumo para o fundador (uma página)
- **O que muda para a academia:**
  - depois de aprovar uma graduação, o mestre emite o certificado com um botão e baixa o PDF em A4, pronto para imprimir;
  - o certificado guarda uma cópia dos dados do dia (nome, faixa, grau, data, quem aprovou), então mudar a ficha depois não muda o certificado já emitido;
  - um certificado errado não se apaga: é cancelado com motivo e, se for o caso, emitido de novo.
- **Auditoria:** o dono e o admin ganham uma tela "Histórico de alterações" que conta, em português, quem fez o quê e quando (pagamentos, estornos, graduações, chamadas corrigidas, mudanças na equipe), com filtros. Hoje isso já fica gravado no banco, mas ninguém consegue ver sem SQL.
- **Personalização:** pela sua decisão de 18/12, quem aplica o logo e o material da academia é a equipe BeltFlow, não a academia. Proposta: no MVP, um modelo BeltFlow com o nome da academia e, quando houver, o logo que a equipe subir pelo painel da plataforma.
- **O que não faz nesta sprint:** editor livre (arrastar e soltar), QR e página pública de verificação, certificados de campeonato ou de evento, envio por WhatsApp ou e-mail. Ficam para depois do piloto (PRD).
- **O que preciso de você antes de começar:** aprovar este plano e responder D-S6-1 a D-S6-4 (seção 9): a biblioteca do PDF, quem emite, como a equipe aplica o logo e quem vê a auditoria.

## 1. Objetivo
1. Toda graduação aprovada no app pode virar um certificado em PDF fiel ao modelo, emitido só por quem pode aprovar graduação, com os dados copiados no dia da emissão e acesso restrito à equipe certa.
2. O dono e o admin enxergam o histórico de alterações da academia sem SQL, com textos legíveis, sem expor nada a quem não deve ver.

Para o OaaS (OUTCOMES), entrega a base do sinal "Certificado pendente → Lembrar responsável → Tempo até emissão": a data de aprovação e a data de emissão ficam no banco.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Editor livre de modelo (arrastar, fontes, fundos, posições) | Depois do piloto (PRD: evolução) |
| QR e página pública de verificação | Depois do piloto (ARCHITECTURE: "QR público mínimo posteriormente"); ver D-S6-5 |
| Certificado no portal do aluno e do responsável | Sprint 07 |
| Lembrete de certificado pendente | Sprint 08 |
| Certificados de campeonato, seminário ou evento | Sprint 08 ou depois |
| Exclusão a pedido do titular (LGPD), inclusive dos textos no `audit_logs` | Etapa própria antes do piloto com dados reais (SECURITY.md) |
| Exportar a auditoria em CSV ou PDF | Depois do piloto, se pedirem |

## 3. Modelo de dados (migration nova, versionada)
| Tabela | Campos principais | Observações |
|---|---|---|
| `certificate_templates` | `academy_id`, `version`, `title` ("Certificado de Graduação"), `body` (texto com campos como `{nome}`, `{faixa}`, `{grau}`, `{data}`), `signatures` (até 3 linhas: nome e função), `logo_path` (Storage, opcional), `accent_color`, `created_by` | **Versionado:** salvar cria uma versão nova; certificado aponta para a versão usada. Uma academia nova nasce com a versão 1 do modelo BeltFlow. Quem edita: ver D-S6-3 |
| `certificates` | `academy_id`, `graduation_id` (FK composta), `template_id` e `template_version`, `number` (sequencial por academia, "2026-0001"), `snapshot` (jsonb: nome, faixa, grau, data da graduação, academia, assinaturas, aprovador), `file_path` (Storage privado), `file_sha256`, `issued_by/at`, `revoked_by/at`, `revocation_reason` | **Imutável** como o histórico de graduação: só o cancelamento, uma vez, com motivo. Um certificado ativo por graduação (índice parcial). Graduação anulada cancela o certificado na mesma transação, com o motivo da anulação |

- Escrita só por RPC `SECURITY DEFINER` com `search_path = ''`, papel conferido e trava da linha; RLS só de SELECT; grants explícitos; auditoria nas duas tabelas; CHECKs com nome; pgTAP negativo entre academias.
- **RPCs:** `issue_certificate(graduation_id)` (reserva o número e grava o snapshot; o arquivo é gravado logo depois pelo servidor), `attach_certificate_file(certificate_id, path, sha256)` (só uma vez), `revoke_certificate(certificate_id, reason)`, `save_certificate_template(...)`, `audit_feed(academy, filtros, cursor)` (ver seção 5).
- **Storage:** bucket privado `certificates`, caminho `academy_id/certificate_id.pdf`, sem leitura pública; download por URL assinada de curta duração (60 s), gerada no servidor depois de conferir o papel. Logos no bucket privado `academy-assets`, escrita só pela equipe BeltFlow (D-S6-3).
- **Seed sintético:** modelo v1 da Academia Demo, dois certificados emitidos (um adulto, um infantil) e um cancelado.

## 4. Permissões (proposta)
| Ação | Dono | Admin | Professor | Professor que aprova | Financeiro | Equipe BeltFlow |
|---|---|---|---|---|---|---|
| Ver e baixar certificados | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ (só excepcional e auditado) |
| Emitir certificado | ✅ | ❌ | ❌ | ✅ (D-S6-2) | ❌ | ❌ |
| Cancelar certificado, com motivo | ✅ | ❌ | ❌ | ✅, só os que emitiu | ❌ | ❌ |
| Editar textos e assinaturas do modelo | ver D-S6-3 | ❌ | ❌ | ❌ | ❌ | ver D-S6-3 |
| Subir o logo da academia | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (sua decisão de 18/12) |
| Ver o histórico de alterações | ✅ | ✅ (D-S6-4) | ❌ | ❌ | ❌ | ❌ |

O financeiro não vê graduação (D-S4-13), então não vê certificado. A matriz entra nos dois lados (`roles.ts` e SQL) com o espelho e as mutações, como nas sprints anteriores.

## 5. Regras
1. **Só graduação aprovada no app e não anulada** gera certificado. A confirmação da faixa de partida (a faixa que o aluno já tinha) não gera.
2. **Snapshot no momento da emissão:** o PDF e o banco guardam os dados daquele dia. Corrigir o nome do aluno depois exige cancelar e emitir de novo (com motivo), nunca editar.
3. **Número sequencial por academia e ano**, sem buracos visíveis por erro: o número é reservado na mesma transação da emissão; se o PDF falhar, a emissão inteira é desfeita, e o certificado nunca fica sem arquivo.
4. **PDF fiel ao modelo:** A4 retrato, Manrope embutida (licença OFL, em `brand/fonts/`), logo da academia quando houver, senão a marca BeltFlow discreta no rodapé; faixa e grau com o nome por extenso ("Faixa azul, 2º grau"); data por extenso no fuso da academia; até 3 assinaturas (linha, nome e função). Sem foto do aluno.
5. **Menores:** o certificado é privado (não há página pública nesta sprint), então o nome aparece. Quando a verificação pública vier, ela não mostra o nome de menores por padrão (SECURITY.md).
6. **Auditoria legível:** a tela lê o `audit_logs` por uma RPC que devolve, por página (cursor, 50 por vez): quando, quem (nome do perfil, ou "conta removida"), o quê (ação e entidade traduzidas) e um resumo do que mudou, montado no servidor a partir de uma lista fechada de campos por tabela. Os campos sensíveis (observações, justificativas, motivos, telefones, e-mails, CPF quando existir) aparecem como "alterado", sem o conteúdo, para não espalhar dado pessoal. Filtros: período (padrão: últimos 30 dias), pessoa, tipo (pagamentos, graduações, chamada, alunos, equipe, configurações) e aluno.
7. **Desempenho:** a lista da auditoria abre em menos de 300 ms com 100 mil linhas no `audit_logs` da academia (índice existente por academia e data, e um novo por entidade se a medição pedir).

## 6. Telas (mobile primeiro; visual v2 se já aprovado, senão o atual)
- **Ficha do aluno, seção "Graduação":** em cada passo aprovado, "Emitir certificado" (quem pode) ou "Baixar certificado" e "Cancelar certificado" (com motivo); certificados cancelados aparecem riscados, com o motivo.
- **Graduação → Certificados** (`/graduation/certificates`): lista dos emitidos (número, aluno, faixa, data, quem emitiu, situação), filtro por período e busca; e "Graduações sem certificado" (aprovadas e ainda sem emissão), que é a base do sinal do OUTCOMES.
- **Modelo do certificado** (`/settings/certificate`): prévia do PDF com dados fictícios e os campos editáveis conforme a D-S6-3.
- **Histórico de alterações** (`/settings/audit` ou item próprio no menu do dono e do admin): lista em linha do tempo, filtros, "Carregar mais".
- **Painel da plataforma (Super Admin):** "Material da academia": subir e trocar o logo de uma academia, com registro na auditoria da plataforma.

## 7. Critérios de aceitação
| # | Critério | Prova |
|---|---|---|
| C1 | O PDF é válido: abre, A4, uma página, fontes embutidas, texto pesquisável com nome, faixa, grau, data e número | Teste unitário que gera e lê o PDF (parser), e verificação com uma ferramenta externa de validação de PDF na revisão |
| C2 | Fiel ao modelo: o mesmo snapshot gera o mesmo PDF (bytes estáveis, exceto metadados de data fixados) e a prévia bate com o modelo aprovado | Teste de regressão visual da primeira página (imagem) e `sha256` estável |
| C3 | Só graduação aprovada e não anulada gera certificado; um ativo por graduação; anular a graduação cancela o certificado | pgTAP e sabotagens |
| C4 | Snapshot e certificado imutáveis; cancelamento único, com motivo, quem e quando | pgTAP (UPDATE/DELETE recusados) |
| C5 | Acesso restrito: matriz da seção 4 nos dois lados; financeiro e quem é de outra academia não leem nem baixam; URL assinada expira | pgTAP, db-mirror, mutações, E2E (download por quem pode, 404 para quem não pode, URL vencida recusada) |
| C6 | Isolamento entre academias nas tabelas, nas RPCs e no Storage | pgTAP por UUID conhecido e teste das policies do Storage |
| C7 | Auditoria legível, paginada, filtrável, sem conteúdo de campo sensível, só para dono e admin | pgTAP da RPC e E2E |
| C8 | Lista da auditoria em menos de 300 ms com 100 mil linhas | medição no banco local, como na Sprint 04 |
| C9 | No celular, o mestre emite e baixa o certificado em poucos toques | E2E no projeto mobile |
| C10 | Lint, tipos, testes, build, revisões de segurança e de UX, documentação | saída dos comandos e relatório |

## 8. Riscos
- **Biblioteca de PDF:** gerar PDF no servidor da Vercel tem limites de tamanho de função e de tempo. Uma biblioteca em JavaScript puro evita depender de um navegador no servidor (D-S6-1). A versão e a licença serão conferidas na documentação oficial antes de entrar no lockfile.
- **Fontes e acentos:** a Manrope precisa estar embutida com os glifos do português; teste com nomes acentuados ("João", "Conceição", "Müller").
- **Modelo do mestre:** a academia do piloto pode ter um certificado próprio em papel; a entrevista (D10) pode pedir textos diferentes. Tudo que é texto fica no modelo versionado, sem migration.
- **Dados pessoais no `audit_logs`:** a tela não pode virar uma forma de ver o que a RLS esconde (por exemplo, o financeiro vendo presenças). Por isso só dono e admin, e campos sensíveis sem conteúdo.
- **Prazo:** se apertar, sai primeiro a tela "Certificados" da graduação (a emissão pela ficha fica) e depois os filtros avançados da auditoria; PDF válido, acesso restrito e testes não saem.

## 9. Decisões para o fundador (com recomendação)
| ID | Pergunta | Alternativas | Recomendação | Quando |
|---|---|---|---|---|
| D-S6-1 | Como gerar o PDF? | Biblioteca de PDF em JavaScript puro; montar com componentes React próprios para PDF; navegador sem tela no servidor imprimindo uma página | **Biblioteca em JavaScript puro**, desenhando o A4 por coordenadas: leve, sem navegador no servidor, bytes estáveis para testar. Escolha final da biblioteca com a documentação oficial, antes do código | Antes de começar |
| D-S6-2 | Quem emite o certificado? | Só o dono | **O dono e os professores com "Aprova graduações"**, os mesmos que aprovam: quem aprovou já confere os dados | Antes de começar |
| D-S6-3 | Quem mexe no modelo? | A academia edita tudo; só a equipe BeltFlow edita tudo | **Equipe BeltFlow sobe o logo e define cores (sua decisão de 18/12); o dono edita só os textos e as assinaturas**, porque mudam com frequência (nome do mestre, título) e não mexem na identidade visual | Antes de começar |
| D-S6-4 | Quem vê o histórico de alterações? | Só o dono | **Dono e admin**, como já é no banco hoje, com campos sensíveis sem conteúdo | Antes de começar |
| D-S6-5 | Verificação pública (QR) agora? | Página pública mínima com número, faixa e data, sem nome de menor | **Depois do piloto** (ARCHITECTURE), deixando o número no PDF para a verificação futura | Pode ser depois |
| D-S6-6 | Certificado de faixa de partida (quem já chegou graduado)? | Permitir com marcação "graduação anterior à BeltFlow" | **Não nesta sprint:** só graduações aprovadas no app | Pode ser depois |
