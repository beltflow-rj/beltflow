# Sprint 07b — Site da academia e CRM de interessados: relatório

**Data:** 19/12/2026. **Branch:** `feature/sprint-07b-site-crm`, a partir da `feature/sprint-07a-portals` concluída.
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR (ordem: 06a → 06b → design v2 → 07a → 07b).
**Plano:** `docs/sprints/SPRINT_07_PLAN.md`, aprovado em 19/12 (D-S7-6 a D-S7-17 como recomendadas). **O contrato entre as frentes** é `docs/sprints/sprint-07/CONTRACT_07B.md`.

## Objetivo
- Cada academia tem um site público em `/a/<slug>`, gerado dos dados dela: nome, cidade, horários das turmas escolhidas e contatos. Ele tem um formulário de aula experimental protegido contra abuso e com consentimento LGPD.
- Os pedidos entram num CRM de interessados para o dono e o admin. O funil vai de novo, contatado e aula agendada até virou aluno ou perdido, com histórico, quarentena, exclusão a pedido e anonimização em 180 dias.

## Como foi feito
- **Quatro frentes em paralelo, pelo contrato:** banco, app (rota do formulário, chave de serviço isolada, leitura pública, permissões, DAL e ações), telas do site e telas do CRM.
- **Depois da integração:** E2E (`site.spec.ts`, `leads.spec.ts`, `site-mobile.spec.ts`), revisão de segurança com foco no anônimo e na chave de serviço, revisão adversarial do banco e revisão de UX com capturas.
- **Duas rodadas de correção:**
  - revisões de segurança e de banco: migration `20261227000400`;
  - UX: migration `20261227000500`.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| S1 | Página publicada para o anônimo; despublicada, suspensa ou inexistente dão o mesmo 404; despublicar tira do ar na hora; equipe logada vê a mesma página; sem `Set-Cookie`, com `no-store` | ✅ | E2E com e sem login; pgTAP positivo de `public_site` para o `anon` |
| S2 | Nenhum nome de aluno, responsável, professor ou equipe no HTML; `public_site` com as chaves exatas | ✅ | Sonda do HTML contra os nomes do banco (todas as academias); pgTAP das chaves |
| S3 | O `anon` só executa `public_site`; `submit_public_lead` só pela chave de serviço; a chave em um arquivo só | ✅ | pgTAP de privilégios; teste estático `lead-intake-static`; sabotagens |
| S4 | Envio válido cria lead "novo" com a versão do consentimento e aparece no CRM | ✅ | E2E com e sem JavaScript |
| S5 | Honeypot e envio rápido não gravam; limite por IP; quarentena; repetição em 24 h vira evento sem mudar o lead; nada em log | ✅ | pgTAP 31 e 32 (enchente com 701 hashes), unitários da rota, E2E |
| S6 | "Para mim" com menos de 18 não grava; "para meu filho" guarda só primeiro nome e idade | ✅ | Zod, CHECK no banco, E2E |
| S7 | Funil, motivo do perdido, histórico; conversão pelas regras do `create_student` na mesma transação; lead convertido sem contato (a criança ganha o responsável com o contato) | ✅ | pgTAP 31 e 33, E2E |
| S8 | Anonimização em 180 dias, inclusive notas; `audit_logs` sem dado pessoal de lead | ✅ | pgTAP com relógio fixo; teste estático do mapa; conferido nas duas revisões |
| S9 | Isolamento entre academias em tudo; `public_rate_limits` sem acesso; a porta da equipe BeltFlow só no site | ✅ | pgTAP por UUID conhecido; E2E de permissões |
| S10 | Lista do CRM em menos de 300 ms com 10 mil leads | ✅ | `supabase/tests/perf/crm_leads.mjs`: 154 ms abrindo a lista (mediana) |
| G1 | Lint, tipos, unitários, build, pgTAP, `db lint`, mutações, sabotagens, E2E duas vezes, as três revisões | ✅ local / ⏳ CI | seção abaixo |
| G2 | Documentos | ✅ | ADRs 0010 a 0012, SECURITY, ARCHITECTURE, DEPLOYMENT, `.env.example`, PRD, DATA_INVENTORY, DATABASE, CLAUDE.md |

## Testes executados (verificação final, 19/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` (lint, typecheck, unitários, build) | verde; 2615 unitários em 107 arquivos |
| pgTAP (`npm run test:db`) | 1979 asserções em 34 arquivos, todas passaram (31: 202; 32: 68; 33: 43) |
| Sabotagens (`scripts/pgtap-sabotage.mjs`) | 246 pegas (S165 a S246 da 07b), 0 pendentes, schema intacto |
| Mutações (`scripts/db-mirror-mutations.mjs`) | 169 pegas (L01 a L18 da 07b), nenhuma escapou |
| `supabase db lint` | só o erro interno conhecido `extensions.apply_pg_net_grants` (não é nosso) |
| S10 (desempenho com 10 mil leads, `supabase/tests/perf/crm_leads.mjs`) | 154 ms (medido na integração) |
| E2E completo (`next build` + `next start`, mesmo servidor) | rodada 1: 171 passaram, 16 pulados; rodada 2: 171 passaram, 16 pulados; nenhuma falha |

Os pulados são testes restritos a um tamanho de tela (computador ou celular), de propósito.

## O que foi entregue
- **Banco** (migrations `20261227000100` a `000500`):
  - `leads`, `lead_events`, `academy_sites`, `public_rate_limits`, `classes.show_on_site`, bucket público `site-assets`;
  - auditoria mascarada (`private.audit_row_masked`);
  - `public_site` (única função do `anon`) e `submit_public_lead` (só `service_role`);
  - RPCs do funil, conversão, exclusão, quarentena, anonimização, site e turmas no site;
  - seed sintético. Detalhes em `docs/DATABASE.md`.
- **Site** (`/a/<slug>`, `/privacidade`, `/obrigado`, 404 próprio):
  - logo ou iniciais, chamada e botão "Agendar aula experimental";
  - horários por dia (pílulas no celular), endereço e contatos;
  - formulário acessível que funciona sem JavaScript;
  - aviso de privacidade provisório (`2026-12-site-provisorio`).
- **Formulário:** rota do servidor com:
  - origem, só POST, 16 KB em stream e Zod estrito;
  - honeypot e tempo mínimo assinado;
  - HMAC do IP (/64 e /48 no IPv6);
  - chave de serviço isolada (`src/lib/public/lead-intake.ts`);
  - nunca registra corpo nem IP em log.
- **CRM** (`/app/<slug>/leads`):
  - pílulas por etapa, "Aulas experimentais de hoje" e quarentena (dono);
  - "Registrar contato" em 2 toques, "Ligar" e "Abrir WhatsApp" como links;
  - ficha com linha do tempo e ação principal conforme a etapa;
  - "Virou aluno" com o cadastro preenchido (criança: o responsável com o contato do lead);
  - "Excluir dados" (dono).
- **Configurações → Site:** prévia com os mesmos componentes do site, link completo com "Copiar", publicar e despublicar (dono) e turmas no site com o aviso do nome público.
- **Plataforma:** editor do conteúdo e do logo pela equipe BeltFlow (`/platform/academies/<slug>/site`).
- **Visão geral:** cartão "Interessados" e aviso de envios demais.

## Revisões
- **Segurança:** nenhum caminho para o anônimo além de `public_site` e nenhum vazamento da chave de serviço.
  - Achado médio, corrigido: uma enchente apagava pedidos reais em silêncio e enchia a lista.
  - Achados baixos, corrigidos: um estranho escrevia no histórico de outro lead; a auditoria crescia com spam.
  - Suspeitas, corrigidas: cabeçalho de IP da Vercel, IP fixo em produção, corpo sem `Content-Length`.
- **Banco adversarial:** nada crítico nem alto.
  - Médio, corrigido: a deduplicação misturava pessoas diferentes (pai e filho).
  - Baixos, corrigidos: versão de aceite qualquer, caracteres invisíveis, erros brutos na conversão, deadlock possível na limpeza.
- **E2E:** achou a rolagem horizontal do site em 375 px (corrigida).
- **UX:** 2 altos (rolagem no celular; a conversão de criança perdia o contato do responsável) e 8 médios, corrigidos. Novos campos de credibilidade do site ficaram para o fundador (D-S7-14).

## Evidências visuais
`docs/sprints/sprint-07/captures-07b/` (revisão e `-depois`), a 1440x900 e a 375x812.

## Decisões para o fundador confirmar (`docs/DECISIONS.md`, seção "Sprint 07b")
- Comportamento na inundação e o risco real.
- IP do visitante e produção fora da Vercel.
- Tempo mínimo assinado.
- Regra do pedido repetido.
- Versões de aceite conhecidas.
- Caracteres invisíveis.
- Perdido reaberto.
- Resultado do contato em lista fechada.
- Conteúdo extra do site.
- Correções de UX: responsável obrigatório na conversão de criança, lead anonimizado fora das etapas em andamento, horários e contatos no site, "Registrar" no celular, ação laranja por etapa.

## Riscos e pendências
- **Antes de publicar qualquer site real:**
  - agendar `anonymize_stale_leads` (e a limpeza da quarentena), porque o aviso promete 180 dias;
  - texto jurídico do advogado.
- **Deploy:** `SUPABASE_SECRET_KEY` e `LEAD_IP_HMAC_SECRET` na Vercel; conferir no preview que `x-real-ip` e `x-forwarded-for` não aceitam valor forjado.
- **Enchente:** até ~200 pedidos falsos por dia na lista com muitos IPs; Turnstile se acontecer (D-S7-9).
- **Teste intermitente antigo:** `responsive.spec.ts:231` ("Chamadas em aberto") falhou uma vez numa rodada e passou ao repetir. Não é da 07b.

## Próximos passos
1. O fundador aprova e autoriza push e PRs na ordem 06a → 06b → design v2 → 07a → 07b.
2. Sprint 08 (inteligência e campeonatos), depois de plano aprovado.
