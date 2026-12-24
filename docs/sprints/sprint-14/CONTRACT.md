# Contrato da Sprint 14 (Mural)

## Banco — `supabase/migrations/20270101001900_announcements.sql`
- `public.announcements`: `id`, `academy_id`, `title` (3 a 80), `body` (1 a 1000), `audience` (`all` ou `classes`), `expires_on date`, `published_at`, `edited_at`, `withdrawn_at`, `created_by`, `updated_by`, `created_at`, `updated_at`; única `(academy_id, id)`. Textos sem caracteres de controle, fora a quebra de linha no `body`.
- `public.announcement_classes`: `academy_id`, `announcement_id`, `class_id`; chaves compostas com `academy_id` para as duas pontas.
- RLS ligada nas duas: SELECT para a equipe ativa da academia (os quatro papéis), como as tabelas vizinhas. Sem INSERT, UPDATE nem DELETE direto. O portal nunca lê as tabelas.
- `public.save_announcement(p_academy_id uuid, p_id uuid, p_title text, p_body text, p_class_ids uuid[], p_expires_on date, p_seen_at timestamptz) returns uuid`. Dono e administrador. `p_id` nulo cria. `p_class_ids` nulo ou vazio: toda a academia. Erros: `announcement_invalid` (textos), `announcement_expiry` (antes de hoje, ou mais de 90 dias à frente, no fuso da academia), `announcement_class_invalid` (turma de outra academia, repetida ou arquivada; na edição, turma arquivada que já estava no recado continua valendo), `announcement_changed` (`p_seen_at` diferente do `updated_at`), `announcement_not_found` (outra academia, inexistente ou já tirado), `announcement_limit` (mais de 20 valendo). Editar grava `edited_at` e não mexe em `published_at`.
- `public.withdraw_announcement(p_academy_id uuid, p_id uuid, p_seen_at timestamptz) returns void`. Dono e administrador. Repetir não é erro. `announcement_changed` quando o recado mudou depois que a página abriu.
- `public.portal_announcements(p_academy_slug text, p_student_id uuid) returns table (id uuid, title text, body text, class_names text[], published_at timestamptz, edited_at timestamptz, expires_on date)`. As mesmas conferências das outras `portal_*`. Só os que valem hoje: não tirados, `expires_on >= hoje` no fuso da academia, e `all` ou de turma não arquivada com matrícula do aluno valendo hoje. `class_names`: só as turmas DESTE aluno entre as do recado; nulo para `all`. Mais novos primeiro.
- Academia suspensa: escrita recusada pelo mecanismo que as outras gravações usam.
- Entram em `private.erase_academy`, no mapa da auditoria (o título de hoje identifica o recado, com "hoje" quando ele mudou; o texto aparece só como alterado), em `export_academy_data` (assunto `announcements`) e nos testes que listam assuntos, tabelas e funções.

## App
- Domínio `src/lib/announcements/domain.ts`, dados `src/lib/data/announcements.ts`, ações `src/features/announcements/{schemas,actions}.ts`, telas `src/app/app/[academySlug]/announcements/` e `src/components/announcements/`.
- `can.manageAnnouncements` (dono, admin) e `can.seeAnnouncements` (todos), nos testes de papéis e no espelho.
- Menu: **Mural**, no grupo Academia, depois de Frequência.
- Portal: `src/app/portal/[academySlug]/recados/page.tsx` e o bloco "Recados da academia" no alto do Início, logo depois do destaque, com até 3 e "Ver todos". Sem recado, o bloco não aparece. Se a leitura falhar, o resto do Início continua.
- Arquivo da exportação: `recados.csv`.
- **Mudou na revisão:** no Início, o recado com mais de quatro linhas de celular aparece cortado, com "Ler o recado inteiro", que leva a ele na página (`#recado-<id>`). A página mostra sempre inteiro. Cada recado diz também até quando vale.
- **Mudou no uso como equipe:** salvar um recado terminado com um novo "Vale até" é publicar de novo (`published_at` e `created_by` de agora, `edited_at` nulo). Salvar sem mudar nada não grava. A página mostra primeiro os últimos 30 que terminaram, depois os últimos 10 tirados. Recado só de turma arquivada continua "valendo" e contando no limite, e a tela diz que ninguém vê.

## Tipos do app
```ts
type Announcement = { id: string; title: string; body: string; audience: "all" | "classes"; classes: { id: string; name: string }[]; expiresOn: string; publishedAt: string; editedAt: string | null; withdrawnAt: string | null; authorName: string | null; updatedAt: string };
type PortalAnnouncement = { id: string; title: string; body: string; classNames: string[] | null; publishedAt: string; editedAt: string | null; expiresOn: string };
```
