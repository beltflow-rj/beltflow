# Sprint 11a — Várias fotos de uma vez

> 24/12/2026. Plano aprovado pelo fundador ("Aprovo com todas"): `docs/sprints/SPRINT_11_PLAN.md`. Sem migration.

## O que entrou
Alunos → **Enviar fotos** (`/app/<slug>/students/photos`), para dono, administrador e professor. Até 200 arquivos por vez, ligados ao aluno pelo nome completo ou pela matrícula no nome do arquivo, com miniatura para conferir. Nenhuma imagem é analisada.

| Situação | O que a tela faz |
|---|---|
| Homônimos ou nome incompleto | Sugere; a pessoa escolhe |
| Duas fotos para o mesmo aluno | As duas esperam |
| Menor sem responsável legal | Não vai; link para vincular e "Conferir de novo" |
| Aluno já com foto | Só troca se a pessoa marcar, mesmo que a foto chegue com a tela aberta |
| "Trocar aluno" aberto | A foto não vai até a pessoa decidir |
| Envio sem resposta | O reenvio reconhece a foto que já chegou; se a pessoa trocou o aluno, avisa em quem ela pode ter ficado |
| Dois envios seguidos sem resposta, sessão acabada ou academia suspensa | O lote para e as fotos continuam na tela |

## Arquivos
`src/lib/students/{photo-batch,shrink-photo}.ts`, `src/components/students/photo-batch.tsx`, `uploadBatchPhotoAction` em `src/features/students/actions.ts`, `listPhotoTargets` em `src/lib/data/students.ts` e a página. Capturas em `docs/sprints/sprint-11/captures-11a/`, feitas antes das correções da revisão: hoje o que falta resolver vem todo no topo.

## Verificação
- Unitários: 5.051 passaram, 2 pulados. Lint, tipos e build sem erros.
- Navegador, no computador e no celular simulado: 96 fotos numa passada, mais homônimo e troca, cada uma conferida pela cor no aluno certo; rede caindo; sessão acabando; foto de outra pessoa; professor, financeiro e academia suspensa; botões de 44 px.
- **Revisão separada, só de leitura:** 2 achados altos e 5 médios, todos corrigidos com teste, menos o rótulo para leitor de tela, corrigido sem teste próprio. Nenhum entre academias nem de papel.

## O que não foi provado
- Aparelhos de verdade. Duzentas fotos grandes num iPhone antigo podem pesar: comece com lotes menores.
- Fotos HEIC do iPhone: o seletor pede JPG, PNG ou WebP. No aparelho o Safari costuma converter; do computador, a tela recusa o que não consegue ler.

## Pendências resolvidas depois (24/12/2026)
- `set_student_photo` recusa foto nova em aluno arquivado, também pela ficha (`20270101001600_archived_student_photo.sql`).
- Arquivo que sobe e o servidor cai antes de gravar na ficha ainda fica sem dono no Storage, mas agora aparece em `supabase/production/05_orphan_photos.sql`, para apagar no painel uma vez por mês.
