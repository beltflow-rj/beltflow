# Sprint 06a — Certificados: relatório

**Data:** 19/12/2026. **Branch:** `feature/sprint-06a-certificates`, a partir do `develop` com os PRs #7 (defesa da chamada) e #8 (Sprint 05).
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR.
**Plano:** `docs/sprints/SPRINT_06_PLAN.md`, com as respostas do fundador de 19/12 registradas em `docs/DECISIONS.md`. **O contrato entre as frentes**, em `docs/sprints/sprint-06/CONTRACT_06A.md`, manda sobre o plano.

## Objetivo
Uma troca de faixa aprovada no app vira um certificado em PDF, que:
- usa um dos 3 modelos aprovados;
- é emitido só por quem aprova graduação;
- guarda uma cópia dos dados do dia;
- só é visto pela equipe certa;
- pode ser emitido um por um ou em lote no dia de graduação.

O dono escolhe e edita o modelo por dentro da BeltFlow (D-S6-3).

## Como foi feito
Foram cinco frentes em paralelo, cada uma com os seus arquivos, seguindo o contrato:
- **design:** as maquetes e as medidas;
- **PDF:** a biblioteca, as fontes e o desenho;
- **banco;**
- **app:** permissões, leitura de dados, ações e rotas;
- **telas.**

Depois da integração vieram, também em paralelo:
- os testes de ponta a ponta;
- a revisão de segurança;
- a revisão adversarial do banco;
- a revisão de UX e marca.

Cada revisão teve uma rodada de correção.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| C1 | PDF válido: abre, A4 deitado, uma página por aluno, fontes embutidas, texto pesquisável com nome, faixa, data e número | ✅ | `docs/sprints/sprint-06/check-pdf.mjs`; unitários do PDF (lidos com o pdfjs); E2E baixa o PDF e confere o texto e as N páginas do lote |
| C2 | Fiel à maquete; o mesmo snapshot gera o mesmo arquivo, byte a byte, na mesma `render_version` | ✅ | Unitários (sha256 estável nos 3 modelos, com logo e cancelado); capturas `p01` a `p05` comparadas às maquetes aprovadas pela revisão de UX |
| C3 | Só a troca de faixa gera certificado (o grau, só com a marca da academia); um ativo por graduação; anular a graduação cancela o certificado | ✅ | pgTAP 26 e 27 (regra de certificável com as passagens do infantil para o adulto, o mesmo dia e a troca anulada); sabotagens; E2E da anulação |
| C4 | Snapshot e certificado imutáveis; cancelamento único, com motivo, quem e quando; emissão idempotente | ✅ | pgTAP (UPDATE, DELETE e TRUNCATE recusados; reenvio); E2E do duplo toque |
| C5 | Acesso restrito, com a matriz nos dois lados | ✅ | pgTAP, db-mirror, mutações C01 a C24, E2E por papel (o financeiro recebe 404; o professor sem a marca só baixa; o admin só vê a prévia) |
| C6 | Isolamento entre academias nas tabelas, nas RPCs, na rota do PDF e no bucket do logo | ✅ | pgTAP por UUID conhecido; E2E com outra academia e um dono de verdade |
| C7 | Numeração sem repetição com emissões ao mesmo tempo | ✅ | `supabase/tests/concurrency/certificate_numbering.mjs` e `certificate_review.mjs` (conexões reais); sem a trava, o script falha |
| C8 | No celular: emitir em 1 toque mais a confirmação; baixar em 1 toque | ✅ | E2E no projeto mobile (alvos de 44 px, sem rolagem horizontal) |
| C11 | Lint, tipos, testes, build, revisões de segurança e de UX, documentação | ✅ local / ⏳ CI | seções abaixo; o CI roda no push |

(C9 e C10 são da 06b.)

## Testes executados (verificação final, 19/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` | lint sem problemas, tipos ok, **1914 testes unitários** em 69 arquivos, build ok |
| `npm run test:db` | **1378 asserções pgTAP** em 28 arquivos (26 e 27 são novos: 184 e 71) |
| `npx supabase db lint --schema public,private --level warning --fail-on error` | nenhum erro |
| `node scripts/db-mirror-mutations.mjs` | **130 mutações**, 0 escaparam (24 novas, C01 a C24) |
| `node scripts/pgtap-sabotage.mjs` | **81 sabotagens**, todas pegas, schema intacto (37 novas, S45 a S81) |
| Concorrência (`supabase/tests/concurrency/*.mjs`) | numeração de 0001 a 0008 sem repetição nem buraco; anulação durante o lote e emissão dupla sem certificado ativo em graduação anulada |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `npx playwright test`, duas vezes seguidas no mesmo servidor, depois de `db:reset` | **120 passaram e 1 pulado** em cada rodada (121 testes; 14 novos dos certificados, no computador e no celular) |

## O que foi entregue
- **Banco** (migrations `20261224000100` a `20261224000500`):
  - `certificate_settings`, com versões imutáveis: cada gravação cria uma versão nova, e toda academia nasce com a versão 1;
  - `certificate_counters`;
  - `certificates`, imutável, com o snapshot do dia;
  - `academies.degree_certificates`;
  - a regra única `private.graduation_certifiable`;
  - 6 RPCs, mais a cascata no `void_graduation`;
  - o bucket privado `academy-assets` para o logo, com as mesmas políticas das fotos dos alunos, sem chave de serviço;
  - auditoria e seed sintético.
  - Detalhes em `docs/DATABASE.md`.
- **PDF** (`src/lib/certificates/**`):
  - pdfkit 0.21, com a escolha explicada em `docs/sprints/sprint-06/PDF_LIBRARY.md`;
  - Manrope estática (Regular, SemiBold e Bold, OFL) em `brand/fonts/`;
  - 3 modelos, um arquivo por modelo, com uma lista única e peças reaproveitáveis (faixa, assinaturas, rodapé e o ajuste do texto ao espaço), prontos para os modelos personalizáveis que vêm depois;
  - o PDF é gerado na hora e nunca guardado;
  - a marca "CANCELADO";
  - um erro claro quando falta uma letra na fonte ou quando o texto não cabe.
- **Telas:**
  - **Ficha do aluno:** emitir, baixar e cancelar com motivo; o cancelado aparece riscado, com quem cancelou e o motivo.
  - **Graduação → Certificados:** "Sem certificado" e "Emitidos" por data, "Emitir todos desta data" e "Baixar para imprimir", com a confirmação num lugar fixo.
  - **Configurações → Certificado de graduação:**
    - o dono escolhe o modelo, a cor (paleta da marca, com aviso de contraste), o título, o texto com os campos e a prévia ao vivo, a linhagem, até 2 assinaturas extras e o logo, e vê a prévia em PDF;
    - o admin só vê a prévia.
  - **Plataforma:** o interruptor "Certificado também nos graus" por academia.

## Revisões
- **Segurança** (revisor independente): nenhum achado alto.
  - **Médio, corrigido:** o logo PNG pequeno em bytes e enorme em pixels ("decompression bomb") podia travar o servidor ao gerar o PDF. Agora o limite é de 2000 × 2000 pixels, e o PNG entrelaçado é recusado, no envio e de novo antes de desenhar.
  - **Baixos:**
    - número repetido com uma mensagem própria (corrigido);
    - a cópia do nome do menor no `audit_logs`, registrada no inventário LGPD e no fluxo de exclusão pendente;
    - logos órfãos no bucket (limpeza pendente).
- **Banco** (revisor adversarial independente): nenhum achado alto. Os 2 médios e 6 baixos foram corrigidos na migration `20261224000300`, com o pgTAP 27:
  - o lote do dia percorre só as graduações travadas;
  - o certificado de grau continua visível depois que a marca é desligada;
  - o reenvio de um cancelado é recusado;
  - duas gravações do modelo ao mesmo tempo não colidem;
  - o TRUNCATE é bloqueado;
  - quem é aluno não emite nem cancela o próprio certificado;
  - a consulta da ficha usa o índice do aluno.
  - **Ficou como está:** o oráculo de existência de id (o mesmo padrão do projeto). E nenhuma academia pode mais ser apagada (decisão abaixo).
- **UX e marca** (revisor independente, com as capturas): 2 altos, 10 médios e 10 baixos, todos corrigidos. Os altos eram a confirmação da emissão na página de certificados, que sumia. Entre os médios e baixos:
  - prévia ao vivo do texto;
  - campo desconhecido avisado no próprio campo;
  - contraste da cor;
  - nome visível das cores e paleta da marca;
  - "Anular graduação" separado do certificado;
  - texto padrão mais natural;
  - nomes acessíveis;
  - interruptor com contraste;
  - captura com logo;
  - PDF em nova aba.
- **E2E:** achou e corrigiu 3 bugs:
  - o build quebrado pela leitura do cabeçalho do logo;
  - a confirmação do cancelamento, que sumia;
  - o certificado cancelado pela anulação, que não aparecia na ficha.

## Evidências visuais
- **Maquetes aprovadas:** `docs/design/certificado/png/`.
- **Capturas da sprint:** `docs/sprints/sprint-06/captures/`, geradas por `capture.mjs`:
  - telas no computador e no celular;
  - a primeira página dos PDFs dos 3 modelos, com e sem logo.

## Decisões para o fundador confirmar (`docs/DECISIONS.md`)
1. **D-S6-3, como interpretei:** 3 modelos; o dono escolhe e edita título, texto, linhagem, até 2 assinaturas extras, cor e logo; o admin só vê a prévia; a assinatura principal é sempre a de quem aprovou.
2. **Marca de graus:** vale na hora da emissão. Desligar não esconde os certificados de grau já emitidos.
3. **Quem é aluno**, professor ou dono, não emite nem cancela o próprio certificado.
4. **Apagar academia:** deixa de ser possível, porque a versão 1 do modelo é imutável. A desativação cobre o caso.
5. **Paleta e cor padrão:** azul tatame. Cor ilegível no papel é recusada.

## Riscos e pendências
- **LGPD:** o snapshot e as cópias no `audit_logs` guardam o nome de alunos, inclusive menores, sem exclusão. O fluxo de exclusão a pedido do titular, que é uma etapa própria antes do piloto, terá de tratá-los (`docs/legal/DATA_INVENTORY.md`, 4.8b).
- **Logos órfãos:** o dono pode enviar arquivos direto ao Storage sem salvar o modelo. É preciso uma limpeza periódica.
- **Vercel:** as fontes vão junto com as rotas por `outputFileTracingIncludes`, conferido no `next build` local. O tempo de geração na Vercel ainda não foi medido: localmente, um certificado leva menos de 0,1 s e um lote de 30 menos de 2 s.
- **Modelos personalizáveis** (texto por texto, linha por linha, logo e estrutura): etapa futura, a partir dos exemplos do fundador.
- **Campo de data nas capturas:** aparece como mm/dd/aaaa por causa do Chromium sem interface. Num celular em pt-BR, sai dd/mm/aaaa.
- **Fora da 06a:** QR e verificação pública, certificado no portal do aluno (Sprint 07) e lembrete de certificado pendente (Sprint 08).

## Próximos passos
1. O fundador aprova a 06a, confirma as decisões e autoriza o push e o PR para `develop`.
2. **06b, histórico de alterações:**
   - leitura do `audit_logs` só pela RPC `audit_feed`, só para o dono (D-S6-4);
   - mapa de campos com negação por padrão;
   - meta de menos de 300 ms com 100 mil linhas.
