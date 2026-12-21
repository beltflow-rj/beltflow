# Operação da BeltFlow: backup, restauração, erros e limites

Situação em 20/12/2026 (Sprint 10a): tudo roda no **Supabase local**. A nuvem da BeltFlow (Supabase e Vercel) entra na Sprint 10b, uma semana antes do piloto (`docs/sprints/SPRINT_10_PLAN.md`). As seções marcadas "Nuvem (10b)" descrevem o que fazer lá e precisam ser conferidas na documentação oficial do Supabase e da Vercel quando o projeto existir.

## 1. Backup e restauração
### Local (testado na Sprint 10a)
- **Fazer a cópia:** `node scripts/backup-local.mjs`. Grava em `backups/<data>/` (pasta fora do Git, porque guarda dados):
  - `data.sql`: só os dados, pelo `supabase db dump --data-only --use-copy`;
  - `meta.json`: a última migration aplicada e a contagem de linhas de cada tabela (`public`, `private`, `auth` e `storage`).
- **Restaurar:** `node scripts/restore-local.mjs backups/<data> --yes`. **Apaga o banco local.** O script:
  1. recusa se a última migration do repositório não for a do backup (o esquema vem das migrations, não do backup);
  2. roda `supabase db reset --no-seed`;
  3. numa transação só, com `session_replication_role = replica` (os gatilhos, inclusive os de registro imutável, não disparam sobre dados que já foram gravados), esvazia as tabelas que o backup traz, porque as migrations já gravam dados de referência, e carrega os dados;
  4. compara a contagem de cada tabela com o `meta.json` e termina com erro se houver diferença.
- **Não entram:** os arquivos do Storage (fotos dos alunos, logotipos). No local, eles ficam no volume do Docker. Na nuvem, o Supabase guarda os arquivos separado do banco (ver 10b).

### Nuvem (10b)
- Pelo que se sabe hoje (conferir na documentação oficial do Supabase na 10b), o plano Pro faz backup diário e a recuperação para um ponto no tempo (PITR) é um adicional pago. A decisão fica para a 10b, com o fundador.
- Antes do piloto: fazer uma restauração de verdade num projeto de teste e anotar aqui a data, quanto tempo levou e o resultado.
- Os arquivos do Storage não entram no backup do banco. Precisa de uma cópia periódica própria, a definir na 10b.

## 2. Achar um erro pelo código
- Quando uma página da academia quebra, a tela de erro mostra um **código do erro**: o `digest` que o Next gera, sem nenhum detalhe técnico.
- O servidor registra no log, pelo `onRequestError` (`src/instrumentation.ts`), o mesmo código, o método, o caminho da rota sem a query e o tipo do erro. **Nunca** registra corpo, cookies, e-mail, nome ou query.
- Quando alguém mandar o código pelo "Fale com a BeltFlow":
  - **local:** procure o código na saída do `next start`/`next dev`;
  - **nuvem (10b):** na Vercel, em Logs do projeto, filtre pelo código.
- A mensagem do "Fale com a BeltFlow" já traz a página de onde veio (`page_path`).

## 3. Limites de tentativa
Contados no banco (`private.consume_rate_limit`), em janelas fixas. Quem passa do limite vê "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo."
| Ação | Limite |
|---|---|
| Importar alunos (gravar) | 20 por hora por academia |
| Prévia da importação | 60 por hora por academia |
| Exportar os dados | 3 por hora por academia |
| Fale com a BeltFlow | 10 por hora por pessoa |
| Convidar pessoa (equipe ou portal) | 30 por hora por academia |
| Formulário do site público | Sprint 07b (`public_rate_limits`), por IP e por academia |
| Login, cadastro e recuperação de senha | Limites do próprio Supabase Auth (conferir os números no painel na 10b) |

## 4. Tamanho da exportação
- Medido no local (Sprint 10a): 50 mil presenças em cerca de 0,9 s; 300 mil em cerca de 5 s. Perto de 400 mil, o banco corta pelo tempo-limite do papel `authenticated` (8 s) e a tela mostra a mensagem de arquivo grande demais (`export_too_large`).
- A academia do piloto fica muito abaixo disso. Se uma academia chegar perto, o caminho é exportar por partes (por assunto ou por período), a fazer depois do piloto.

## 5. Rotinas agendadas (nuvem, 10b)
Estão no `docs/DEPLOYMENT.md` (itens 10 e 11): anonimização dos interessados antigos, limpeza da quarentena, rodada noturna dos avisos e limpeza dos avisos antigos.

## 6. Mensagens das academias
- Chegam em **Plataforma → Mensagens**. Situação: "Nova", "Vista" ou "Resolvida".
- A tela pede para não escrever dados de alunos. Se alguém escrever mesmo assim, responda pelo canal combinado com a academia e não copie o texto para fora da BeltFlow.
