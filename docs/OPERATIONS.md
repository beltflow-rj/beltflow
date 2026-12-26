# Operação da BeltFlow: backup, restauração, erros e limites

Situação em 22/12/2026: tudo roda no **Supabase local**. A preparação da nuvem está pronta no repositório (Sprint 10b, parte 1); a subida (parte 2) é com o fundador, uma semana antes do piloto, pelo roteiro de `docs/CLOUD_RUNBOOK.md`. As seções marcadas "Nuvem (10b)" valem a partir desse dia.

## 1. Backup e restauração
### Local, só com dados fictícios (testado na Sprint 10a)
- **Fazer a cópia:** `node scripts/backup-local.mjs`. Grava em `backups/<data>/` (pasta fora do Git, porque guarda dados):
  - `data.sql`: só os dados, pelo `supabase db dump --data-only --use-copy`;
  - `meta.json`: de onde a cópia veio (`source`), a última migration aplicada e a contagem de linhas de cada tabela (`public`, `private`, `auth` e `storage`).
- **Restaurar:** `node scripts/restore-local.mjs backups/<data> --yes`. **Apaga o banco local.** O script:
  1. **recusa a cópia da nuvem** e a que não diz de onde veio. O banco local é o que os testes e as IAs usam: dado real nunca entra nele. As cópias locais de antes de 24/12/2026 não diziam a origem; faça outra, leva segundos;
  2. recusa se a última migration do repositório não for a do backup (o esquema vem das migrations, não do backup);
  3. roda `supabase db reset --no-seed`;
  4. numa transação só, com `session_replication_role = replica` (os gatilhos, inclusive os de registro imutável, não disparam sobre dados que já foram gravados), esvazia as tabelas que o backup traz, porque as migrations já gravam dados de referência, e carrega os dados;
  5. compara a contagem de cada tabela com o `meta.json` e termina com erro se houver diferença.
- **Não entram:** os arquivos do Storage (fotos dos alunos, logotipos). No local, eles ficam no volume do Docker. Na nuvem, o Supabase guarda os arquivos separado do banco (ver 10b).

### Nuvem (10b)
- **Backup do próprio Supabase:** o plano pago faz backup diário (D-10b-1). A recuperação para um ponto no tempo (PITR) é um adicional; fica para depois do piloto, se o fundador decidir. Conferir no painel do projeto que o backup diário aparece.
- **Cópia própria, com conferência: `npm run cloud:weekly`.** No piloto, uma por semana, às sextas (datas em `docs/PILOT_CALENDAR.md`). O fundador abre o Docker, confere que o Supabase local está no ar (`npm run db:start`) e roda o comando **no próprio terminal**, nunca no painel do Claude. O script `scripts/cloud-weekly.mjs` faz tudo, na ordem:
  1. confere o Docker, o banco local e o BitLocker. Com o BitLocker desligado, não copia; se não der para ler, só avisa;
  2. abre o login no navegador, que é a única parte à mão (o programa do Supabase fala inglês: Enter abre o navegador, e o "verification code" que ele pede é o código que o navegador mostra), e acha o `beltflow-prod` pelo nome. Conta sem esse projeto é a conta errada, e ele para;
  3. copia para `beltflow-copias\cloud-<data>`;
  4. **sai da conta e desliga a pasta do projeto, sempre:** também se algo falhar ou com Ctrl+C. Só diz "Conta fechada" depois de o CLI responder que não há login. Se você já estava na conta por outro motivo, ele sai do mesmo jeito;
  5. testa a cópia no banco descartável;
  6. anota data, resultado, tempo e pasta em `beltflow-copias\registro-das-copias.txt`, sem dado de ninguém, e mostra as cópias que venceram ou que passariam dos 30 dias antes da próxima semana, com a data. Digitar **sim** apaga; qualquer outra resposta deixa como está.

  O certo é terminar com **"TUDO CERTO"** e **"Conta do Supabase: fechada."** Qualquer outra coisa vem escrita no fim, com o que fazer.
  - **Depois do Ctrl+C, o cursor pode voltar antes da hora:** espere a linha da conta. Se a janela fechar ou o computador desligar no meio, rode `npx supabase logout --yes`.
  - **Ele só apaga o que o próprio `cloud:backup` gravou**, reconhecido pelo conteúdo, e só se houver outra mais nova que passou na conferência e continua inteira. A mais nova que passou nunca sai. Atalho e pasta com outra coisa dentro, como fotos, ele não apaga: só avisa.
  - **O prazo de 30 dias cai entre duas sextas:** por isso a pergunta vem na sexta anterior. A cópia de 08/01, que vence no domingo, 07/02, já pode sair em 05/02. Se a cópia do dia não passar na conferência, resolva e rode de novo antes do vencimento.
  - **"FALTA CUIDAR DO QUE PASSOU DO PRAZO"** no lugar de "TUDO CERTO": a cópia de hoje valeu, mas algo com mais de 30 dias continua na pasta: uma cópia, a sobra de uma que parou no meio ou as fotos. A tela diz o comando para cada uma.
  - **"Um programa desta cópia ainda pode estar terminando no Docker":** a cópia foi interrompida, e não deu para confirmar que o leitor do banco parou. Ele some sozinho. Confira com `docker ps`; se continuar depois de dez minutos, mostre ao Claude.
  - **Ensaio:** `npm run cloud:weekly -- --dev` faz o mesmo com o `beltflow-dev`, que só tem dados fictícios. Aí o BitLocker desligado só avisa.
- **O mesmo à mão, como reserva,** se o comando não funcionar. Os comandos são do PowerShell, na pasta do projeto:
  1. **Copiar.** Com o projeto ligado (`npx supabase link --project-ref <ref>`), o fundador roda `npm run cloud:backup` (script `scripts/backup-cloud.mjs`) **no próprio terminal**. O CLI usa o login dele (`npx supabase login`) e **não pede a senha do banco**: enquanto o login existir, qualquer programa do mesmo Windows alcança os dados. Por isso cada sessão termina com o passo 2.
     A cópia vai para `beltflow-copias\cloud-<data>`, na pasta do usuário: fora da pasta do projeto, onde as IAs trabalham, e fora do OneDrive, que mandaria os dados para a internet (decisão K4). O script recusa esses dois lugares. São três arquivos:
     - `data.sql`: os dados. **São reais:** não mande a ninguém nem a nenhuma IA;
     - `schema.sql`: as tabelas, funções e regras, sem dado de ninguém;
     - `meta.json`: a origem, o ref do projeto copiado (`project_ref`, que também sai na tela: tem de ser o do `beltflow-prod`), a última migration do banco, a contagem de linhas, tirada do próprio `data.sql`, e a impressão digital dos outros dois arquivos.

     Se a cópia falhar no meio, ou com Ctrl+C, o script apaga o que já tinha gravado. **Se o computador desligar no meio, apague você** a pasta que ele mostrou no começo.
     **Apague cada cópia em até 30 dias** (prazo confirmado pelo fundador em 23/12/2026): `Remove-Item -Recurse "$HOME\beltflow-copias\cloud-<data>"`. Pelo Explorador, ela iria para a Lixeira, com os dados dentro. Para ver as que existem: `Get-ChildItem "$HOME\beltflow-copias"`. **Só faça a cópia com o BitLocker ligado no disco** (`docs/CLOUD_RUNBOOK.md`, passo 0.8);
  2. **Fechar o acesso:** `npx supabase unlink` e `npx supabase logout --yes`. Sem o `--yes`, o CLI pergunta se você quer mesmo sair, e o Enter responde que não: o acesso continua aberto. O passo seguinte não usa a nuvem;
  3. **Conferir**, no mesmo terminal e com o Supabase local no ar (`npm run db:start`): `node scripts/verify-backup.mjs "$HOME\beltflow-copias\cloud-<data>"`. A cópia é remontada num banco descartável, que some sozinho no fim: dando certo, dando errado, com Ctrl+C ou com a janela fechada. **O banco local não é tocado** e não é preciso rodar `npm run db:reset` depois. Na tela saem só contagens, nomes de tabelas e códigos de erro: esse resumo pode ir para o Claude;
  4. **Anotar** a data, quanto tempo levou e o resultado. A cópia conferida à mão não entra no registro, e o `cloud:weekly` não conta com ela para liberar uma antiga.
- **O que a conferência prova:** que a pasta, sozinha, remonta o banco. Os arquivos são os que a cópia gravou, inteiros; todas as linhas entram nas tabelas da própria cópia, as contagens batem, nada se repete onde não pode e nenhuma linha aponta para outra que falta. O esquema vem da cópia, e não das migrations: não importa se o repositório já tem uma migration que a produção não tem, nem se o Auth da nuvem é mais novo que o deste computador.
- **O que ela não prova:**
  - que a cópia trouxe tudo o que havia na nuvem, porque a contagem sai do próprio arquivo. Quem garante isso é o `pg_dump`, que copia um instante só do banco e para no primeiro erro; o `cloud:backup` recusa o arquivo que não chegou ao fim;
  - que o conteúdo está certo: um valor que já veio trocado, mas cabe na coluna, passa;
  - que um projeto novo na nuvem aceita a cópia (o caminho está logo abaixo);
  - o que não está no banco: os arquivos do Storage, os agendamentos (`supabase/production/01_schedules.sql`, que o resumo lista em "Fora da conferência" como `cron.job`), as opções do painel e as variáveis da Vercel.
- **Se ela não passar:**

  | O que apareceu | O que fazer |
  |---|---|
  | "O `data.sql` (ou o `schema.sql`) não é mais o que o cloud:backup gravou" | O arquivo foi cortado ou mexido depois da cópia. Faça outra e apague esta |
  | "A cópia NÃO passou", com "Contagem diferente", "A carga parou na tabela…" ou "Há linha em… que aponta para outra" | O arquivo é o que a cópia gravou, mas ela já nasceu com defeito. Faça outra e confira. Se repetir, mostre o resumo ao Claude |
  | "A cópia NÃO passou", com "O esquema não se montou" | A nuvem tem algo que o banco deste computador não tem. Atualize o CLI (`npm i -D supabase@latest`, `npm run db:stop` e `npm run db:start`) e confira de novo. Se repetir, mostre ao Claude o resumo e o `schema.sql`, nunca o `data.sql` |
  | "A conferência não terminou, e isso não diz nada da cópia" | O problema é deste computador, e a cópia pode estar boa. Faltou disco ou memória: libere espaço ou feche programas. O Docker ou o banco parou: abra o Docker e rode `npm run db:start`. Depois, confira de novo |
  | "Não consegui confirmar que o banco descartável foi apagado" | O Docker parou no meio. Abra o Docker e rode a conferência de novo: ela apaga a sobra antes de começar. A sobra não tem dados, porque a carga nunca é gravada |

- **Para pôr a cópia num projeto novo da nuvem**, o caminho é outro, porque lá o Auth e o Storage já vêm prontos. Peça ao Claude para montar os comandos antes, sem ver os dados:
  1. aplicar as migrations até a versão do `meta.json`;
  2. numa transação só, com `session_replication_role = replica`, esvaziar as tabelas que elas já preenchem e carregar os dados, como faz o `scripts/restore-local.mjs`. Sem esvaziar, a carga para com o código 23505. Hoje são oito: `private.audit_entities`, `private.audit_field_map`, `private.audit_value_labels`, `private.official_belt_rule_rows`, `public.audit_logs`, `public.platform_plans`, `public.platform_settings` e `storage.buckets`;
  3. nessa carga, deixar de fora do `data.sql` os blocos de `storage.buckets_vectors` e `storage.vector_indexes`: o `postgres` da nuvem não pode gravar nessas duas (código 42501), e na BeltFlow elas ficam vazias.

  Ensaiado em 24/12/2026 num banco descartável deste computador, com dados fictícios e sem superusuário: as 99 tabelas voltaram iguais. **Na nuvem, nunca foi ensaiado.**
- **Nunca restaure uma cópia real no `beltflow-dev`**: ele é o banco das prévias da Vercel, e os dados ficariam expostos a elas. Se um dia for preciso testar na nuvem, use um projeto descartável, criado só para isso e apagado no mesmo dia.
- **Ensaio sem nuvem:** `node scripts/rehearse-backup.mjs` copia o banco local, com dados fictícios, confere, e depois corta e mexe na cópia de vários jeitos para ver se a conferência responde certo e apaga o banco descartável. Leva um ou dois minutos. Roda no CI a cada PR; aqui, rode depois de atualizar o CLI do Supabase. Em 24/12/2026: 99 tabelas, 78.054 linhas e 185 vínculos entre tabelas conferidos, e o banco descartável apagado em todos os casos.
- **Os arquivos do Storage** (fotos e logos; o PDF do certificado é gerado na hora e não fica guardado) não entram no backup do banco. No piloto, o volume é pequeno: baixar pelo painel (Storage) uma vez por mês e mover da pasta Downloads para uma pasta só delas, `beltflow-copias\fotos-<data>`, com a data como em `fotos-2027-01-22`, e o mesmo prazo de 30 dias. O `cloud:weekly` avisa quando ele chega, e quem apaga é você. Fora da pasta da cópia, porque o `cloud:weekly` não apaga a que tem outra coisa dentro, e as fotos você apaga à mão: são fotos de alunos, inclusive de menores. Nunca em Documentos, Imagens ou na Área de Trabalho: neste computador, os três são do OneDrive. A primeira vez é **antes de apagar as fotos que o mestre mandou** (`docs/PILOT_CALENDAR.md`, 22/01). Rotina automática depois do piloto.
- **O piloto acabou e a academia não continua: apagar tudo do computador.** Depois do último passo da seção 10, porque ela pede uma cópia, e no máximo até o vencimento da última. No PowerShell:
  1. `Get-ChildItem "$HOME\beltflow-copias"`, para ver o que existe. O registro só tem datas e resultados: copie para outro lugar se quiser guardar. Se aparecer um atalho para outra pasta, pare e mostre ao Claude;
  2. `Remove-Item -Recurse "$HOME\beltflow-copias"`. Leva as cópias, as fotos e o que mais estiver ali;
  3. `Test-Path "$HOME\beltflow-copias"` tem de responder **False**. Apague também as fotos que ficaram em Downloads e esvazie a Lixeira.
- **Depois de restaurar uma cópia na nuvem**, o que as pessoas pediram para apagar volta junto. Antes de reabrir o app:
  1. refazer cada exclusão pedida desde a data da cópia (seção 8). Por isso a lista de pedidos fica **fora do banco**, só com a data e o identificador do cadastro, sem nome;
  2. rodar `select public.anonymize_stale_leads();` no SQL Editor;
  3. conferir em Integrations → Cron se as três rotinas continuam agendadas.

## 2. Achar um erro pelo código
- Quando uma página da academia quebra, a tela de erro mostra um **código do erro**: o `digest` que o Next gera, sem nenhum detalhe técnico.
- O servidor registra no log, pelo `onRequestError` (`src/instrumentation.ts`), o mesmo código, o método, o caminho da rota sem a query e o tipo do erro. **Nunca** registra corpo, cookies, e-mail, nome ou query.
- Quando alguém mandar o código pelo "Fale com a BeltFlow":
  - **local:** procure o código na saída do `next start`/`next dev`;
  - **nuvem (10b):** na Vercel, em Logs do projeto, filtre pelo código.
- A mensagem do "Fale com a BeltFlow" já traz a página de onde veio (`page_path`).
- **A pessoa leu "Não foi possível concluir a ação":** é uma falha do banco sem mensagem nossa. Na Vercel, em Logs, filtre por `[db]`, na hora em que aconteceu. A linha traz o código do Postgres e, se houver, o nome da restrição, nunca o que a pessoa digitou. No plano gratuito, os logs duram pouco: procure no mesmo dia.

- **Formulário do site sem gravar:** quem preenche lê "Não foi possível enviar agora", e a academia não fica sabendo. Na Vercel, em Logs, filtre por `lead intake:`. A frase diz a causa, sem dado da pessoa:
  - `lead intake: no ip hmac secret`: falta o `LEAD_IP_HMAC_SECRET`, ou ele tem menos de 32 caracteres;
  - `lead intake: no trusted client ip`: a Vercel não está passando as variáveis de sistema ao app (roteiro, passo 4.2);
  - `lead intake: service key missing or database unavailable`: falta a `SUPABASE_SECRET_KEY`, ela é de outro projeto, ou o banco está fora do ar.

  Depois de corrigir e publicar, confira com `npm run cloud:smoke -- https://beltflow-wheat.vercel.app --site <slug-de-um-site-publicado>`.
- **Alguém não entrou ou não recebeu o e-mail:** procure `[auth]` nos logs da Vercel. A linha diz o pedido, o status e o código: **429** é limite do Supabase estourado (ver 3.6 do roteiro da nuvem); **500** na senha nova é envio recusado (conferir o SMTP); **402** ou **540** é projeto bloqueado ou pausado (conferir a cobrança no painel). A tela nunca conta se a conta existe: em "criar conta", o **429** `over_email_send_rate_limit` só aparece no log. Uma linha solta é um segundo toque no mesmo minuto; várias seguidas são o limite de e-mails do projeto estourado. A linha `[auth] tirar de uso a senha do primeiro cadastro` quer dizer que uma senha antiga pode ter continuado valendo: se a pessoa não criou a nova em seguida, peça que use "Esqueci minha senha".
- **"A frequência mudou sozinha" ou "está faltando aula":** só conta aula com a chamada fechada, então quase sempre há chamada aberta. A tela Frequência lista as abertas dos últimos 7 dias; as mais antigas se acham pela página da turma ou voltando dia a dia.
- **PDF de certificado que não abre** por falha do banco ou do Storage responde 503, com uma página em português pedindo para tentar em alguns minutos, e o log traz `Seção indisponível: …`. O certificado gravado não é afetado.

## 3. Limites de tentativa
Contados no banco (`private.consume_rate_limit`), em janelas fixas. Quem passa do limite vê "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo."
| Ação | Limite |
|---|---|
| Importar alunos (gravar) | 20 por hora por academia |
| Prévia da importação | 60 por hora por academia |
| Exportar os dados | 3 por hora por academia |
| Fale com a BeltFlow | 10 por hora por pessoa |
| Convidar pessoa (equipe ou portal) | 30 por hora por academia |
| Ligar um aparelho nos avisos | 30 por hora por pessoa, até 5 aparelhos |
| Recado para o aluno | 60 por hora por pessoa, 5 por aluno por dia |
| E-mail de reserva dos avisos | `NOTICE_EMAIL_DAILY_LIMIT` por dia, somando todas as academias (40 se não disser) |
| Formulário do site público | Sprint 07b (`public_rate_limits`), por IP e por academia |
| Login, cadastro e recuperação de senha | Limites do próprio Supabase Auth. Os números a pôr no painel estão no passo 3.6 de `docs/CLOUD_RUNBOOK.md` |

## 4. Tamanho da exportação
- Medido no local (Sprint 10a): 50 mil presenças em cerca de 0,9 s; 300 mil em cerca de 5 s. Perto de 400 mil, o banco corta pelo tempo-limite do papel `authenticated` (8 s) e a tela mostra a mensagem de arquivo grande demais (`export_too_large`).
- A academia do piloto fica muito abaixo disso. Se uma academia chegar perto, o caminho é exportar por partes (por assunto ou por período), a fazer depois do piloto.

## 5. Rotinas agendadas (nuvem, 10b)
Num arquivo só, `supabase/production/01_schedules.sql` (Sprint 10b), rodado uma vez pelo SQL Editor depois das migrations: anonimização dos interessados antigos e limpeza da quarentena (02:00 de Brasília), rodada noturna dos avisos (03:00) e limpeza dos avisos antigos (03:30). `npm run db:verify-production` confere o arquivo no banco local. Na primeira semana, conferir no painel (Integrations → Cron) que as três rodaram e olhar `alert_settings.last_refresh_error_at`.

**Avisos no celular (Sprint 20b),** em `supabase/production/07_notices.sql`: o envio, a cada 5 minutos, e a limpeza, às 04:00. O que olhar:
- **Rodou?** Painel → Integrations → Cron. A resposta da rota fica 6 horas em `net._http_response` (a consulta está no fim do arquivo). `401`: o segredo do Vault não é o da Vercel. `off`: faltam as chaves de envio na Vercel. `503`: chave de serviço ou banco.
- **O que saiu ontem,** sem ver pessoa nenhuma: `select kind, channel, status, count(*) from public.notices where claimed_at > now() - interval '1 day' group by 1, 2, 3 order by 1, 2, 3;`. Muito `unknown` ou `failed` pede ver o log da Vercel (`notices:`).
- **"Não recebi":** a pessoa ligou os avisos e continua com a conta aberta naquele aparelho? O aviso está ligado na academia e para ela? Foi entre 9h e 19h30? No iPhone, o aplicativo tem de estar na tela inicial.
- **Parar tudo:** `select cron.unschedule('beltflow-send-notices');`. O resto do app continua. Para voltar, rode o arquivo de novo.

**Faturas do mês e e-mails de cobrança (Sprint 21c),** em `supabase/production/08_invoices.sql`: a geração, às 05:00. O que olhar:
- **Rodou?** Plataforma → Assinaturas diz a última rodada, se falhou ou se parou. O código do erro é o do Postgres: `select * from public.platform_invoice_runs order by id desc limit 10;`.
- **"N faturas não saíram":** a lista diz a academia, o mês (o anterior, este ou o próximo) e o motivo: o vencimento já passou ou, na próxima rodada das 5h, faltariam menos de 3 dias. Acontece com quem saiu do piloto, voltou da suspensão, mudou o dia do vencimento, ou quando a rotina ficou dias parada. Ela não cobra esses casos: decida e, se for para cobrar, toque na academia e gere a fatura do mês. O mês só aparece até o fim do seguinte.
- **O que a próxima rodada vai fazer,** sem gravar nada: `select * from public.platform_next_invoice_run();`.
- **Mudar o dia do vencimento:** a folha mostra a próxima fatura do dia escolhido. Se algum mês ficaria sem, ela avisa e já vem marcada para gerar a fatura desse mês agora, com o dia antigo. Desmarcou? O mês aparece na lista das que não saíram.
- **Alguém desistiu:** encerre pela Plataforma. Dentro do teste, as faturas sem pagamento são canceladas junto. Depois dele, a tela diz quanto fica em aberto e pergunta se cancela. Se a academia pagou durante o teste, a tela diz quanto, e a devolução é combinada fora do app.
- **A rotina falhou ou parou:** a equipe recebe um e-mail (o mesmo aviso dos erros, até 2 por dia), se os avisos da 6b e o `ALERT_EMAIL_TO` da 6c estiverem ligados. Desligada de propósito, ela avisa por 3 dias e se cala.
- **`e-mail: Resend refused the key or the domain` no log da Vercel:** a chave ou o domínio do Resend não valem. Nada se perde: os e-mails esperam, sem gastar tentativa. O aviso à equipe usa a mesma chave, e por isso não chega: só o log conta.
- **O que saiu de e-mail,** sem ver pessoa nenhuma: `select kind, status, count(*) from public.platform_invoice_emails where claimed_at > now() - interval '7 days' group by 1, 2 order by 1, 2;`. No log da Vercel, procure `invoices:`.
- **O limite do dia** (`NOTICE_EMAIL_DAILY_LIMIT`, 40) é um só para os avisos e para estes. Os de cobrança saem primeiro.
- **Parar as faturas:** `select cron.unschedule('beltflow-generate-invoices');`. **Parar os e-mails:** desligue por academia, na Plataforma; parar o `beltflow-send-notices` para também os avisos no celular.

## 6. Se uma chave vazar
Vale para a chave secreta do Supabase (`sb_secret_...`), a senha do banco, o segredo do IP (`LEAD_IP_HMAC_SECRET`), a chave interna do Next (`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`) e a chave do Resend. Trocar é sempre mais barato que investigar se alguém usou. **Conta como vazada** também a chave de produção que ficou num arquivo da pasta do projeto ou do OneDrive: as IAs podem ter lido, e o OneDrive guarda cópia na internet.

**O app ainda não está no ar** (dia da subida, antes da seção 5 do `docs/CLOUD_RUNBOOK.md`): nada usa as chaves do arquivo da subida, e a troca delas é curta.
- No painel do `beltflow-prod`, em Project Settings → API Keys, criar uma chave secreta nova e **apagar a antiga na hora**.
- Gerar de novo o segredo do IP e a chave interna do Next, com os dois comandos da seção 1 do roteiro.
- Pôr os três valores novos no arquivo certo, `beltflow-copias\.env.cloud.local`, e salvar. Apagar o do lugar errado, com o comando que o `cloud:preflight` mostrou.
- Se as variáveis já estavam na Vercel (4.2), trocar as três lá também, antes de publicar.
- Anotar (item 7).

**O app já está no ar:**

1. **Chave secreta do Supabase:** painel do projeto → API Keys → criar uma chave secreta nova. Pôr a nova em `SUPABASE_SECRET_KEY` na Vercel (Production) e publicar de novo. Conferir que o formulário do site recebe um pedido de teste. **Só então** apagar a antiga no painel.
2. **Senha do banco:** painel → Database → trocar a senha. O app não usa essa senha, e o CLI entra pelo login; ela só serve para conexão direta. **Se o computador foi comprometido**, o que importa é o login do CLI: painel do Supabase → conta → Access Tokens → revogar, e `npx supabase logout --yes`.
3. **Segredo do IP:** gerar outro (o comando está no `docs/CLOUD_RUNBOOK.md`, seção 1), trocar na Vercel e publicar. Dois efeitos: os contadores por IP do formulário do site voltam a zero (o da academia continua), e o pedido de quem estava com a página do site aberta desde antes da troca (até 24 horas) **se perde**: a pessoa vê a tela de sucesso e nada é gravado. Troque num horário de pouco movimento.
4. **Chave interna do Next:** gerar outra em base64 (o comando está no `docs/CLOUD_RUNBOOK.md`, seção 1), trocar na Vercel e publicar. Quem estava com a página aberta precisa recarregar.
5. **Chave do Resend:** criar outra no painel do Resend, trocar em Authentication → SMTP do Supabase, apagar a antiga e pedir uma senha nova para testar.
5b. **Chaves dos avisos** (`docs/CLOUD_RUNBOOK.md`, 6b): o `NOTICE_DISPATCH_SECRET` se troca na Vercel e no `07_notices.sql`, juntos; quem o tem só consegue adiantar um envio. O `NOTICE_LINK_SECRET`, na Vercel; os links de e-mails antigos param de funcionar. O par VAPID, só se vazar mesmo: **desliga todos os aparelhos**, e cada pessoa tem de ligar de novo. Se trocar, apague os aparelhos: `delete from public.push_devices;`. A `RESEND_API_KEY` dos avisos é outra chave, só de envio: troque no Resend e na Vercel.
6. **Depois da troca:** olhar os logs do Auth no Supabase (contas criadas, links gerados) no período em que a chave ficou exposta. Com a chave secreta, alguém pode ter gerado link de acesso para qualquer conta: se houver sinal disso, encerrar as sessões e avisar a academia. O prazo de aviso está no termo com a academia.
7. **Anotar aqui:** data, qual chave, como vazou e o que foi feito. Nunca o valor da chave.
8. **Se a chave entrou num commit:** apagar no commit seguinte não resolve. Depois de trocar a chave no painel, registre o achado em `RESOLVED` (`scripts/lib/secret-rules.mjs`), com a data da troca. Sem isso o CI continua vermelho, porque o commit segue no histórico.

## 7. Mensagens das academias
- Chegam em **Plataforma → Mensagens**. Situação: "Nova", "Vista" ou "Resolvida".
- A tela pede para não escrever dados de alunos. Se alguém escrever mesmo assim, responda pelo canal combinado com a academia e não copie o texto para fora da BeltFlow.

## 8. Pedido de ver ou de apagar os dados (LGPD)
Quem pede é o titular (o aluno adulto ou o responsável legal), à academia; a academia repassa à BeltFlow. No app, o dono só consegue **arquivar** o aluno. Tirar a lista completa e apagar são com quem opera o banco, e só a pedido.

**Corrigir um dado** é com a academia, na ficha, menos dois: a observação da equipe e o motivo de uma mudança de situação. Esses, no app, ninguém corrige nem apaga (`docs/legal/DATA_INVENTORY.md`, seção 7, item 5).

### Quem pede para ver os próprios dados
**Prazo: 15 dias**, desde o dia em que a pessoa pediu à academia (LGPD, art. 19, II). O advogado ainda confirma. Faça a sua parte no mesmo dia:

1. **O pedido chega por escrito,** só com o número da matrícula, o dia e quem pediu: o aluno, a mãe, o pai. Sem nome e sem documento. Quem confere a pessoa é o dono ou o administrador, pessoalmente. O adulto pede os dados dele; o responsável legal, os do filho menor e os próprios; quem fez 18 anos pede por si.
2. **Anote fora do banco** a data, a academia e a matrícula. É uma lista separada da lista das exclusões: aquela se refaz quando uma cópia volta.
3. **Tire a lista.** No painel do Supabase, no `beltflow-prod`, em SQL Editor, cole o arquivo `supabase/production/06_subject_access.sql` inteiro, troque as duas marcas (o endereço da academia, que vem depois de `/app/`, e a matrícula) e clique em **Run**. Ele só lê.
4. **Leia as primeiras linhas,** as "Leia antes". É a pessoa certa? Se aparecer **"Há outra ficha"**, rode de novo com o número que a linha mostra. Se o responsável também pediu os dados **dele**, rode mais uma vez com o código dele: a última coluna da linha que tem `guardians` em `onde_fica`.
5. **Baixe** cada lista em Export → Download CSV e, se houver foto, em Storage → `student-photos`, pelo caminho que a lista mostra. Passe tudo de Downloads para `beltflow-copias`. São dados reais, muitas vezes de menor: não mostre a nenhuma IA, nem à do painel.
6. **Mande ao dono.** Crie uma pasta **nova** no Google Drive da BeltFlow, com acesso geral **Restrito** e só o e-mail dele, ponha os arquivos e mande a mensagem abaixo com o link. O arquivo nunca vai por WhatsApp nem por e-mail (a confirmar, L5 em `docs/DECISIONS.md`).
7. **O dono avisou que entregou?** Apague os arquivos do computador, a pasta do Drive e as lixeiras, e anote o dia da entrega.

**A mensagem para o dono,** pronta para copiar:

> Mestre, os arquivos do pedido de dados da matrícula [número] estão nesta pasta, que só nós dois abrimos: [link]. A pessoa precisa receber até [15 dias depois do pedido].
>
> **Para abrir a lista:** baixe o arquivo. No Excel, Dados → De Texto/CSV, escolha o arquivo, origem **65001: Unicode (UTF-8)**, delimitador **Vírgula**, Carregar. Abrir com dois cliques estraga os acentos e as colunas.
>
> **Antes de entregar, tire da lista, nesta ordem** (se vier mais de uma, de cada uma):
> 1. As linhas de cada responsável que não foi quem pediu. A coluna `de_quem` diz de quem é cada linha.
> 2. O que for de outra pessoa nas linhas com a coluna `confira_antes_de_entregar` preenchida. Leia uma por uma.
> 3. As observações da equipe (parte 05). O advogado ainda vai dizer se elas entram. Elas continuam guardadas no sistema: entregue o resto no prazo e diga à pessoa que essas observações existem e que a resposta sobre elas vem depois.
> 4. As linhas "Leia antes" e as quatro últimas colunas, de `confira_antes_de_entregar` até o fim. É onde estão os nomes da equipe.
>
> **Entregue em mãos,** impresso ou em arquivo. Se a pessoa não puder ir, só por um contato que já estava na ficha, nunca por um novo que veio com o pedido. Anote o dia e quem recebeu.
>
> **Depois,** apague a sua cópia, também da lixeira, e me avise.

**O que a lista não acha:** apelido, só o primeiro nome ou só um sobrenome escrito num texto, e o nome escrito na ficha de outro aluno. Pergunte à academia se ela lembra de algum.

**O que depende do advogado** (`docs/legal/lawyer/MESSAGE.md`, item 11): o prazo; se as observações e os nomes da equipe entram; o texto que diz para que serve cada dado, que a lei pede e a lista não traz; e quem responde pelas entradas, pelo aparelho e pelo endereço de internet (IP) de quem tem conta, que por isso só saem na lista da própria pessoa.

**Antes do primeiro dado real,** ensaie com um aluno de teste, antes de ensaiar a exclusão dele (`docs/CLOUD_RUNBOOK.md`, seção 9).

**Quem ainda não virou aluno:** o dono vê os dados em Interessados. Só o dia e a versão do aceite não aparecem lá: estão em Configurações → Exportar dados, no arquivo `interessados.csv`.

### Quem pede para apagar
1. **Conferir quem pede.** O pedido vem do dono ou do administrador da academia, por escrito, com o número da matrícula. Nunca apague a partir de uma mensagem de outra pessoa.
2. **Anotar fora do banco** a data do pedido, a academia e o `id` do cadastro, que é o fim do endereço da ficha, sem nome. É essa lista que se refaz depois de restaurar uma cópia (seção 1), junto com as academias apagadas (seção 10).
3. **Procurar em Interessados** pelo telefone e pelo e-mail: quem ainda aparece lá sai por "Excluir dados deste interessado" (é o dono que faz).
4. **Olhar antes:** no SQL Editor, abrir `supabase/production/03_erase_student.sql` e rodar o **passo 1**, a prévia. Ela lista o que vai mudar, sem mudar nada. Confira o nome, a matrícula e a academia. **Anote à parte o nome e o e-mail do aluno e do responsável:** o passo 2 tira os dois da ficha, e a procura nos outros textos (item 6) precisa deles. No fim de tudo, jogue essa anotação fora.
   **Ainda antes do passo 2, tire a lista de quem pede para ver** (`06_subject_access.sql`, acima) e leia a parte 17, "Nome citado em outros textos". Se ela tiver alguma linha, vai ser preciso o passo 7 (recado do Mural) ou o 8 (os outros textos). Depois do passo 2, essa lista já não acha o nome.
5. **Apagar:** rodar o **passo 2** do mesmo arquivo e **guardar o resultado** até terminar: ele diz a foto e a conta de login que faltam, e rodar de novo não mostra a conta outra vez. As linhas "Responsável" avisam também de quem já estava desvinculado e continua cadastrado: a decisão de apagar é conforme o pedido. O nome, os contatos, a foto, as observações e os textos livres somem; ficam os fatos da academia sem nome (quantas aulas, faixas dadas, valores pagos), para os números dela não mudarem. Os certificados desse aluno são cancelados.
6. **O que a função não apaga** (ela avisa da foto e da conta; o resto é com quem opera):
   - a **foto** e os PDFs de certificado que já foram baixados: a foto, em Storage; o PDF baixado está com quem baixou;
   - a **conta de login** do aluno ou do responsável, se ela não for usada em outra academia: Authentication → Users → apagar. Depois, o **passo 5** do arquivo tira o nome e o e-mail dela do registro de acessos do Supabase;
   - um **nome digitado em outro lugar**, hoje ou numa cópia do Histórico. Só se a parte 17 da lista mostrou alguma linha, ou se a academia lembrar do nome na ficha de outro aluno, que a lista não olha:
     - num **recado do Mural**, também nos terminados, nos tirados e nos já corrigidos: **passo 7** do arquivo;
     - em **qualquer outro texto** (aula cancelada, campeonato, plano, turma, site, ficha de outro aluno, Interessados, Fale com a BeltFlow, convite de equipe): **passo 8**. Cada linha diz onde se corrige. Primeiro, as telas do app: o site é com você, e o resto, com o dono. Mande a ele só o endereço da tela e a matrícula do pedido, nunca o nome. Depois, o bloco do arquivo limpa as cópias e tira, inteiro, o texto que não tem tela. Se esse texto diz algo que a academia precisa guardar sobre o outro aluno, ela anota de novo antes, sem o nome.

     Os dois passos acham com ou sem acento. Repita com o sobrenome, com o apelido, com o e-mail e com o nome do responsável que também saiu. As listas têm dado real: não mostre a nenhuma IA;
   - as **cópias de segurança**: saem no prazo delas (30 dias as do computador, 7 dias as do Supabase). Se uma for restaurada, apague de novo.
7. **Conferir** com o passo 3 do arquivo. Se o pedido incluir um responsável que ficou sem aluno, o passo 4.
8. **O aluno já tinha saído** porque a academia desfez uma importação de planilha: os passos 1 e 2 não acham a ficha. Use o **passo 6** do arquivo, que tira o nome dele das cópias do Histórico.
9. **Responder** à academia dizendo o que foi apagado, o que ficou sem nome e até quando as cópias existem.

**Fichas repetidas do mesmo responsável**, criadas antes da revisão de 22/12/2026, não se juntam sozinhas. Para juntar: vincule o aluno à ficha certa pela tela e desvincule a repetida.

Quem ainda não virou aluno: o dono apaga na hora, em Interessados → "Excluir dados deste interessado".

## 9. Acesso do dono
- **Convite perdido, vencido ou no e-mail errado:** Plataforma → cartão **"Donos que ainda não entraram"** → conferir o e-mail → "Gerar novo convite". O link antigo para de valer na hora, e o novo aparece uma vez só. O cartão some quando o dono entra.
- **Dono que perdeu o e-mail da conta:** o app não troca o e-mail de acesso. Confirme a identidade por um canal que já era dele (o telefone do termo do piloto) e troque em Authentication → Users → a conta → e-mail. Avise a academia e anote aqui a data, sem o e-mail.
- **Apagar uma conta de login** (pedido da própria pessoa): tire a pessoa da equipe pelo app, confira que ela não tem vínculo com outra academia e apague em Authentication → Users. O histórico de alterações guarda quem fez o quê; sem a conta, aparece como "conta removida".

## 10. Apagar os dados de uma academia que saiu
Só depois de encerrado o contrato, e só a pedido ou no prazo do termo. **Não tem volta.** Só quem opera o banco faz; no app não há botão.

1. **Antes:** o dono baixa os dados (Configurações → Exportar dados) e confirma por escrito que pode apagar. Se ele quiser as fotos ou outra coisa que a exportação não leva, entregue antes.
2. **Encerrar o contrato** em Plataforma → Assinaturas → a academia → "Encerrar contrato". Suspender não basta, porque a suspensa pode voltar. Encerrar é definitivo.
3. **Fazer uma cópia de segurança** (seção 1) e anotar fora do banco a data, o nome da academia e o pedido.
4. No SQL Editor, abrir `supabase/production/04_erase_academy.sql`, trocar o endereço e rodar o **passo 1**, a prévia. Confira o nome na primeira linha e **guarde o resultado**: os ids das contas só aparecem na prévia e na primeira vez do passo 2. Se demorar mais de 20 segundos, faça os passos 1 e 2 pelo `psql`: o painel corta em 60.
5. **Passo 2: apagar.** Guarde o resultado até o fim. Ele diz as contas de login e as pastas de arquivos que faltam.
6. **Passo 3: as contas** de quem só usava o BeltFlow nesta academia, com os ids do resultado. Sai junto o registro de acessos delas, que o Supabase guarda com nome e e-mail. Quem está em outra academia, ou tem convite aberto em uma, fica.
7. **Storage:** apagar a pasta da academia em cada lugar que o resultado apontou.
8. **Passo 4: conferir.** Tudo tem de dar 0. Se "registros" não der, alguém gravou durante a exclusão: repita o passo 2.
9. **Responder** à academia o que saiu, o que ficou e até quando existem as cópias de segurança (30 dias as do computador, 7 dias as do Supabase). Se uma cópia for restaurada, apague de novo; se ela for de antes do encerramento, encerre o contrato outra vez primeiro.

**O que fica:** o nome e o endereço da academia no sistema, e a assinatura dela com a BeltFlow (faturas, pagamentos, o histórico do contrato e o aceite dele, sem nada que leve a quem aceitou). O endereço não pode ser usado por outra academia.

**O que a função não alcança:** o nome da academia ou de alguém dela escrito nas anotações da assinatura; o que já foi baixado, impresso ou mandado por WhatsApp; e os registros técnicos do Supabase, da Vercel e do Resend, que vencem sozinhos.

## 11. Fotos sem dono (uma vez por mês)
Uma foto pode ficar guardada sem estar em nenhuma ficha: o servidor caiu no meio do envio, ou o Storage não respondeu na hora de apagar a antiga. Ninguém a vê no app, mas é dado pessoal parado.

1. No SQL Editor, rodar `supabase/production/05_orphan_photos.sql`. Ele só lê, e não mostra envios de menos de um dia. Lista vazia: acabou.
2. Para cada linha, em Storage → `student-photos`, seguir o caminho (pasta da academia, pasta do aluno, arquivo) e apagar o arquivo. **Nunca por SQL:** a linha some e o arquivo fica.
3. Rodar de novo: a lista tem de voltar vazia.

## 12. Desligar o service worker do aplicativo
O `public/sw.js` mostra a tela "Sem internet" e os avisos do celular (Sprint 20b). **Desligado, nenhum aviso aparece,** até religar. Se um defeito nele travar as páginas de quem instalou, este é o caminho. **Sinal:** o app abre numa aba anônima e não abre no aplicativo instalado.

1. Claude troca o arquivo, numa branch: `cp scripts/sw-off.js public/sw.js`. O nome e o lugar são os mesmos, porque é nesse endereço que cada aparelho procura a versão nova. **Não apague o `public/sw.js`:** com o arquivo fora do ar, quem já instalou continua com o velho.
2. Publica pelo caso 1 de `docs/CLOUD_RUNBOOK.md`, seção 11 (só a tela mudou).
3. **Confira:** `https://<endereço do app>/sw.js` tem de mostrar `unregister`. No Chrome, abra o app, feche e abra de novo; em F12, Application, Service workers, a lista fica vazia.
4. Cada aparelho se desliga na próxima vez que abrir uma página com internet. O login continua valendo, nada é apagado, e a página aberta não recarrega: uma chamada no meio não se perde. Um aparelho que ficar sem abrir o app continua com o velho até lá.
5. **Para religar,** volte o `public/sw.js` consertado e publique. Quem abrir pelo ícone o recebe sozinho.

**Enquanto o arquivo de desligar estiver no ar,** o aplicativo o registra e ele se desliga a cada página aberta. Não atrapalha. **Não tire o arquivo do ar** antes de uns 30 dias, para dar tempo aos aparelhos parados.
