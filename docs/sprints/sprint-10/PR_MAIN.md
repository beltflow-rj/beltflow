# Texto do PR `develop` → `main` (Sprint 10b-2, passo 5 do `docs/CLOUD_RUNBOOK.md`)

> Só abrir no dia da subida, com a autorização do fundador (D-10b-5). Título: **"Produção: BeltFlow para o piloto"**.

---

## Produção: BeltFlow para o piloto

Leva ao `main` tudo o que está no `develop`, para a Vercel publicar a primeira versão de produção da BeltFlow.

### O que entra
- Sprints 01 a 10a, 10c e 10d (relatórios em `docs/sprints/`): fundação multi-tenant, alunos e responsáveis, turmas e chamada, graduação, mensalidades e painel, certificados, histórico de alterações, portais do aluno e do responsável, site da academia e interessados, Ações e Resultados, campeonatos, assinaturas com cobrança manual, importação e exportação, primeiros passos, Fale com a BeltFlow, CSP, limites de tentativas, backup, ajustes antes do piloto, turma, plano e faixa pela planilha.
- Revisão do sistema inteiro antes do piloto (`docs/sprints/PRE_PILOT_REVIEW.md`).
- Sprints 11 a 14: várias fotos de uma vez, desfazer importação, os números de antes, três versões visuais e o Mural de recados.
- Sprints 15 a 19: da primeira chamada à primeira cobrança, a semana do piloto, o caixa e os dias da academia.
- Sprint 20: aplicativo da academia, avisos no celular (desligados até a seção 6b do roteiro) e recado para o aluno.
- Sprint 21a: e-mail à equipe quando o sistema dá erro (desligado até a seção 6c).
- Preparação da nuvem (10b-1): e-mails do login em português, SQL de produção, `cloud-preflight`, `smoke-cloud`, backup da nuvem e o roteiro do dia.

### O que fica de fora, de propósito
- Contrato aceito no app (PR #82), faturas automáticas (PR #84), página de vendas (PR #81) e pagamento online: só depois da subida.

### Antes do merge (conferido no dia)
- [ ] `npm run cloud:preflight -- --env-file "$HOME\beltflow-copias\.env.cloud.local"` verde, rodado pelo fundador: variáveis certas e as migrations já aplicadas no `beltflow-prod` (as migrations vão antes do app).
- [ ] Variáveis de Production e Preview na Vercel; Preview aponta para o `beltflow-dev`.
- [ ] `npm run cloud:preflight -- --env-file .env.preview.local --preview <ref-do-beltflow-dev>` verde: as prévias não alcançam o banco de produção.
- [ ] CI deste PR verde (`Lint, typecheck, unit tests, build` e `Database`) e os cinco `Browser tests` também: o GitHub não os exige para o merge, e é aqui que a suíte inteira do navegador tem de passar.

### Depois do merge
- [ ] `npm run cloud:smoke -- https://beltflow-wheat.vercel.app` verde.
- [ ] Com o site da academia de teste publicado (roteiro, 6.7): `npm run cloud:smoke -- https://beltflow-wheat.vercel.app --site <slug>` verde, com o formulário do site conferido.
- [ ] Proteção das branches `main` e `develop` aplicada (`docs/CLOUD_RUNBOOK.md`, seção 8).

### Voltar atrás
Vercel → Deployments → Instant Rollback (detalhes em `docs/CLOUD_RUNBOOK.md`, seção 5). O banco não volta junto: antes de voltar, vale ver se a versão anterior funciona com ele (seção 11, caso 3). Nesta primeira publicação a anterior é só o kit: o caminho é corrigir e publicar de novo.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
