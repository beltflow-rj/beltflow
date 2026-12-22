# Revisão geral antes do piloto: contrato das correções (lote 2)

> 22/12/2026. Origem: a primeira rodada (servidor, LGPD, nuvem) e a segunda rodada de revisores (vida do aluno, vida da equipe, primeiro mês, celular, linguagem, regra da IBJJF e outras), cada achado conferido por um verificador que tentou derrubá-lo. **Só entra o que foi confirmado**: o texto completo de cada achado, com o veredito, vai no pedido de cada frente.
> As "Regras para todas as frentes" do `CONTRACT.md` (lote 1) valem aqui, sem exceção. Este arquivo traz o que muda.

## Regras a mais

- **O que já está pronto para você** em `src/lib/errors.ts` e `src/types/database.ts`: as chaves `stale_record`, `session_not_cancelled`, `payment_request_mismatch` e `academy_has_owner`; os tipos de `reopen_session`, `reissue_owner_invitation`, `update_guardian_link`, `generate_invoices` (com `p_include_cancelled`) e a coluna `students.unarchived_at`. Precisou de outra: devolva em `shared_changes`.
- **O lote 1 já está integrado** (menos para `chamada`, `nuvem`, `entrada`, `testes` e `graduacao`, que saíram antes porque não encostam nele: o seu clone nasce sem as migrations `20270101000200` a `...000400`, e tudo bem). Função recriada parte do corpo em vigor **agora** (`pg_get_functiondef` no seu clone), nunca de uma migration antiga nem do `schema-final.sql`, que é de antes do lote 1.
- **Banco:** use `<S>/banco/testar2.sh` no lugar do `testar.sh`. Nele, `--todos` roda a suíte **commitada** inteira com os seus `-t` por cima, então os testes novos das outras frentes não atrapalham. Mudou um teste que já existia, passe-o em `-t`.
- **Teste que já existe:** quem recria a função ajusta os testes dela. `chamada`: 12 a 15, 20, 23, 46, 47. `avisos`: 34, 35, 37. `dinheiro`: 21, 22, 24. `acesso`: 03, 04, 29, 30, 41. `alunos`: 06 a 10, 25. `privacidade`: 31 a 33, 43. `graduacao`: 16 a 19, 26, 27. Precisou mexer num teste de outra frente: devolva em `shared_changes`.
- **Uma função, um dono.** A tabela da seção "Quem recria o quê" diz qual frente mexe em cada função do banco. Precisou de uma função de outra frente: diga no retorno.
- **`private.audit_action_text` é só do coordenador.** Precisou de um texto novo no Histórico, devolva a frase em `shared_changes` ("quando X, dizer Y").
- **Não toque** em `src/components/import/**`, `src/lib/import/**`, `src/features/students/import-*` nem em `students/import/**`: a Sprint 10d está mexendo neles.
- **Texto de tela:** diga o que aconteceu e o que fazer agora. Nunca prometa o que o app não faz (enviar e-mail, avisar depois, desfazer).
- Item que, olhando de perto, não se confirma ou não vale o risco agora: não faça, e explique com a prova.

## Quem recria o quê

| Função do banco | Frente |
|---|---|
| `close_session`, `open_session`, `reopen_session` (nova), `academy_attendance_rate`, `student_attendance_summary`, `portal_overview` | chamada |
| `private.refresh_alerts_core`, `private.results_rows`, `set_student_archived` | avisos |
| `generate_invoices`, `record_payment`, `record_platform_payment` | dinheiro |
| `remove_member`, `change_member_role`, `reissue_owner_invitation` (nova), `accept_invitation`, `revoke_invitation`, `accept_portal_invitation`, `private.guardians_email_changed`, `portal_contexts`, `private.portal_can_see_student` | acesso |
| `create_and_link_guardian`, `update_guardian_link` (nova), funções novas de `students` e `guardians` | alunos |
| `convert_lead_to_student`, `anonymize_stale_leads`, `export_academy_data`, `private.erase_student` e `private.erase_guardian` (novas) | privacidade |
| `private.step_criteria` e as outras da graduação, `issue_certificate` | graduacao |

## Frentes

Migrations e testes: `chamada` = `20270101000500_attendance_truth.sql`, `52_attendance_truth.sql`, S800 a S819. `avisos` = `20270101000600_alerts_and_results.sql`, `53_alerts_and_results.sql`, S820 a S839. `dinheiro` = `20270101000700_invoice_due_dates.sql`, `54_invoice_due_dates.sql`, S840 a S849. `acesso` = `20270101000800_access_and_invites.sql`, `55_access_and_invites.sql`, S850 a S869. `alunos` = `20270101000900_people_records.sql`, `56_people_records.sql`, S870 a S879. `privacidade` = `20270101000910_privacy.sql`, `57_privacy.sql`, S880 a S899. `graduacao` = `20270101000920_graduation_rules.sql`, `58_graduation_rules_review.sql`, S900 a S914. `nuvem` = sem migration.

### `chamada`
**Arquivos:** `src/components/classes/**`, `src/app/app/[academySlug]/attendance/**`, `src/app/app/[academySlug]/classes/**`, `src/features/attendance/**`, `src/lib/classes/**`, `src/lib/data/attendance.ts`, `src/lib/data/classes.ts`, `src/app/app/[academySlug]/home-highlight.ts` e os testes deles.

- **A frequência só conta aula com a chamada fechada.** Nas três funções da tabela, `status <> 'cancelled'` vira `status = 'closed'`. As presenças de aula aberta continuam valendo para a graduação e para a última presença. Confira cada lugar que mostra percentual ou "faltas" e o texto que o explica.
- **A tela puxa para fechar:** o destaque da chamada diz que falta fechar e o que acontece com quem ficou sem marcação; o Início do dono e do administrador avisa quando há chamada aberta de outro dia. A lista "Chamadas em aberto" continua com 7 dias (`DECISIONS.md:208`, confirmada pelo fundador): não mude.
- **`reopen_session(p_session_id uuid)`**: de cancelada para aberta, com os mesmos papéis e a mesma janela do cancelamento; limpa os campos do cancelamento; botão "Reabrir aula" na aula cancelada, com confirmação. A "Aula extra" no mesmo horário continua levando à aula que existe, agora com saída. A confirmação de cancelar diz que dá para reabrir.
- **"Desfazer marcações"** na chamada que ainda pode ser editada: confirma e limpa todas pelo caminho que já existe (`status: null`). Com zero marcações, "Cancelar aula" volta sem recarregar. Enquanto houver marcação, a tela diz por que "Cancelar aula" não aparece. O toque repetido na mesma marcação continua sem desmarcar.
- **Editar a turma com a tela velha:** se a grade ou os dados da turma mudaram depois que a tela abriu, a ação recusa e pede para recarregar (`stale_record`), sem gravar por cima. A comparação fica na ação do servidor, sem mudar `save_class`.
- **Fechar respeita a situação do dia da aula:** o filtro de hoje continua e entra mais um, `coalesce(private.student_status_at(...), s.status) in ('experimental', 'active')`. Só tira falta indevida; não cria falta para quem saiu depois. A lista e a contagem da tela usam a mesma regra.
- **Marcação guardada quando a tela cai:** sair da chamada sem sinal derruba a memória da aba, e o aviso do topo some mesmo com a fila guardada. O rótulo da aula vai junto com a fila (`roll-tab.ts`), `getLeftRolls()` inclui as filas guardadas da pessoa, e o `refresh()` da saída espera a conexão voltar.
- **Busca de aluno avulso sem resultado** diz que aluno inativo não aparece ali e a quem pedir para ativar.

### `avisos`
**Arquivos:** `src/app/app/[academySlug]/actions/**`, `src/components/actions/**`, `src/lib/actions/**`, `src/app/app/[academySlug]/results/**`, `src/components/results/**`, `src/lib/data/actions.ts`, `src/lib/data/results.ts` e os testes deles.

- **"Sem treinar" só abre para quem perdeu aula.** Mantém os prazos (7 e 15 dias) e acrescenta: houve pelo menos uma aula não cancelada depois da última referência e antes de hoje, de uma turma em que o aluno estava matriculado naquela data. Aluno sem turma nenhuma no período: vale qualquer aula da academia. A regra vale para abrir; um aviso já aberto não fecha por causa dela.
- **Frequência da turma nos avisos e nos Resultados** conta só chamada fechada, como na frente `chamada`.
- **Desarquivar** guarda a data (`students.unarchived_at`) e ela entra na referência do aviso, para quem voltou hoje não abrir "possível abandono".
- **Professor sem ficha ligada:** a tela Ações não diz "tudo em dia"; diz que o cadastro de professor ainda não está ligado ao acesso dele e a quem pedir.
- **O teste da limpeza de avisos** (`34_actions.sql:721`) vence em 15/07/2027: a data fixa sai.
- **"Antes do BeltFlow"** sem nenhum registro no mês: "sem dados" em todos os cartões. Regra por indicador, na tela, como o veredito descreve (não use a data de criação da academia como corte).
- **Quem veio da planilha sem data de matrícula** (motivo "Importação de planilha" e `enrolled_on` igual ao dia da importação) não conta em "Novas matrículas": é aluno antigo, e contaria a base inteira no mês em que o piloto mede o resultado. A volta e o experimental que vira ativo continuam pela data do evento. O texto da métrica diz isso em meia frase.

### `dinheiro`
**Arquivos:** `src/app/app/[academySlug]/finance/**`, `src/components/finance/**`, `src/features/finance/**`, `src/lib/finance/**`, `src/lib/data/finance.ts`, `src/lib/data/dashboard.ts` e os testes deles.

- **Nenhuma mensalidade do mês atual ou do seguinte nasce vencida nem vence hoje:** se o vencimento calculado é hoje ou antes, vale hoje + 7 dias (a mesma regra da cobrança da plataforma, já confirmada pelo fundador). Do dia 25 em diante isso cai no mês seguinte, e o CHECK `invoices_due_in_competence` recusaria a geração inteira: afrouxe-o na mesma migration (até 7 dias depois do fim do mês) e confira quem lê `due_on` supondo que ele fica dentro do mês (resumo, Resultados, portal, exportação). Mês passado mantém a data. O `supabase/seed.sql:450` só paga a mensalidade do mês se ela já venceu: ajuste o seed para a demonstração continuar igual (ele é seu, só nesse trecho). A prévia diz quantas mudam e para quando, e avisa quando o mês escolhido já passou.
- **Mensalidade cancelada não trava o mês.** O índice único de assinatura e mês passa a valer só para a que não está cancelada. `generate_invoices` ganha `p_include_cancelled boolean default false`: por padrão continua pulando quem teve a mensalidade do mês cancelada (cancelar de propósito não pode recobrar sozinho); a prévia conta esses alunos à parte, sem dizer que "já têm a mensalidade", e oferece "Gerar de novo para eles", com confirmação. **Parta do corpo da `20270101000300`:** mantenha `sub.voided_at is null` e a trava consultiva com a mesma chave, que `void_subscription` também usa. Pular quem teve a mensalidade cancelada é por **ligação**, não por aluno; senão, cancelar, anular e ligar de novo não gera o mês certo (o teste C6 do arquivo 50 pega). `previewGeneration` continua pulando a ligação anulada. As sabotagens S36, S680 e S684 citam a assinatura `generate_invoices(uuid, date)`: se entrar parâmetro, devolva a troca.
- **Pagamento com a resposta perdida:** o id da tentativa só troca depois de uma resposta certa do servidor (sucesso ou recusa); fechar e abrir o formulário não troca. O coordenador já deixou pronto em `src/lib/forms.ts`: sem resposta, o estado volta com `unanswered: true` e a frase "Não recebemos a resposta do servidor... veja se já foi salvo". Trate `GENERIC_ERROR` do mesmo jeito (a gravação pode ter acontecido entre o app e o banco). Ao fechar depois de um envio sem resposta, `router.refresh()` para a tela mostrar o saldo de verdade. O mesmo id com valor, data, forma ou referência diferentes é recusado (`payment_request_mismatch`), a tela atualiza a lista e libera um id novo. Vale também para `record_platform_payment`, que ganhou o id no lote 1.
- **Editar o plano com a tela velha:** o preço reajustado por um não volta ao antigo quando outro salva a descrição (`stale_record`, comparado na ação do servidor pelo `updated_at` que a tela leu, como texto, sem passar por `Date`).
- **Estender o teste com a resposta perdida** (`src/features/billing/actions.ts`, só essa ação): a tela manda o fim que estava mostrando; se já mudou, recusa.
- **Quem saiu:** a prévia conta e nomeia inativos e cancelados com plano aberto, com link para a ficha; o cartão da mensalidade mostra a situação. Nada deixa de ser gerado.
- **Mês todo cancelado** não aparece como pago, nem no resumo nem no cartão da Visão geral ("As mensalidades deste mês foram canceladas.").

### `acesso`
**Arquivos:** `src/app/app/[academySlug]/team/**`, `src/features/team/**`, `src/features/invitations/**`, `src/app/platform/**`, `src/features/platform/**`, `src/app/invite/**`, `src/components/portal-access/**`, `src/lib/data/portal-access.ts` e os testes deles.

- **`reissue_owner_invitation(p_academy_id uuid, p_email text)`**: só a plataforma, só enquanto a academia não tem dono ativo; revoga os convites de dono pendentes e cria outro, com a mesma validade e o mesmo formato de retorno de `create_academy`. A plataforma mostra a situação do convite do dono e o botão. O link aparece uma vez, com o aviso.
- **Sair da equipe derruba os convites pendentes que a pessoa criou**; ser rebaixado derruba os de papel que ela não pode mais gerir. A lista de pendentes diz quem convidou.
- **`Referrer-Policy: strict-origin`** nas duas páginas de convite: vai só o domínio, nunca o token, e o "Sair" depois do aceite volta a funcionar. O bloco de `next.config.ts` e o teste que esconde o defeito são da frente `entrada`.
- **Portal na academia suspensa ou encerrada:** leitura liberada, como a D-S9-5 decidiu (ela é mais nova que o comentário da `20261226000100`). Aceite e convite novo continuam recusados.
- **Convite aceito duas vezes pela mesma conta** (resposta perdida) devolve a academia, sem gravar nada; a página do convite já aceito tem o botão para entrar. `revoke_invitation` trava a linha antes de conferir. `accept_portal_invitation` trava primeiro o aluno ou responsável e depois o convite.
- **Erro de leitura não é "não encontrado"** nas páginas de convite e na plataforma: falha do banco cai na tela de erro com "Tentar de novo".
- **Textos dos convites:** nenhum diz que o app mandou e-mail (quem manda o link é a pessoa); link de convite de equipe perdido tem saída na tela (revogar e criar outro); tirar alguém da equipe, revogar convite e trocar o papel de quem aprova dizem antes o que acontece; "Sem ficha de professor com faixa" (`team/page.tsx:60` e `:179`) diz também quando a ficha existe e só falta ligar ao acesso; a ficha do aluno cancelado ou arquivado com conta ligada diz "Acesso suspenso", não "Acesso ativo".

### `entrada`
**Arquivos:** `src/app/(auth)/**`, `src/features/auth/**`, `src/app/auth/**`, `src/app/account/**`, `src/app/app/page.tsx`, `src/lib/auth/**`, `src/lib/supabase/proxy.ts`, `src/lib/data/academies.ts`, `supabase/templates/**`, `next.config.ts` e os testes deles. Sem migration.

- **Link do e-mail em outro aparelho:** os modelos levam o `token_hash` direto para o app: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email&amp;redirect_to={{ .RedirectTo }}` (`type=recovery` na senha). A rota tira o `next` de dentro do `redirect_to`, só quando a origem é a do app, e passa por `safeNextPath`. O GET mostra uma página com um botão; só o POST dele gasta o token, para o antivírus do provedor de e-mail não queimar o link. Falhou: mantém o destino (`next`) e diz o que fazer (entrar com a senha, ou pedir outro link).
- **Login fora do ar não é senha errada;** "Esqueci minha senha" não promete o e-mail e deixa uma frase fixa no log quando o envio é recusado, sem revelar se a conta existe.
- **Erro de leitura não é "não encontrado":** `requireAcademy`, a leitura do portal e as outras de `src/lib/auth/**` e `src/lib/data/academies.ts` separam falha do banco (lança, e a página cai na tela de erro com "Tentar de novo"; na ação, `settleFormAction` devolve o erro com o que foi digitado) de ausência (`notFound()`).
- **`next.config.ts`:** o bloco de `/invite/portal/*` passa a `strict-origin`, com o comentário ao lado. `fromThisSite` não muda. O teste unitário que simula o `Origin` certo esconde o defeito do "Sair": conserte-o para simular o que o navegador manda de verdade em cada política.
- **Cadastro com e-mail que já tem conta:** a tela não promete um e-mail que não vem; diz as duas saídas (entrar com a senha, ou "Esqueci minha senha"), com a mesma frase para todo mundo, sem revelar se a conta existe.

### `alunos`
**Arquivos:** `src/app/app/[academySlug]/students/**` (menos `import/`, `[studentId]/finance-section.tsx` e `[studentId]/void-graduation.tsx`), `src/components/students/**`, `src/features/students/**` (menos `import-*`), `src/lib/students/**`, `src/lib/validations/students.ts`, `src/lib/data/students.ts`, `src/components/forms/phone-field.tsx` e os testes deles.

- **Mesmo e-mail na academia é o mesmo responsável:** `create_and_link_guardian` reaproveita a ficha que existe (de preferência a que tem conta), sem mudar nome nem e-mail; só preenche o telefone se estiver vazio. A tela diz quem foi vinculado. O vínculo novo nasce sem conferência.
- **Reenvio depois de resposta perdida:** o aviso de aluno repetido cobre o cadastro; `create_and_link_guardian` devolve o responsável que o aluno já tem com o mesmo nome, em vez de criar outro. Sem coluna nova de id de envio.
- **Editar com a tela velha:** aluno e responsável mudados por outra pessoa depois que a tela abriu são recusados (`stale_record`), na ação do servidor.
- **Erro de leitura não é "não encontrado"** em `src/lib/data/students.ts`.
- **Telefone:** corrigir um dígito do meio não joga o cursor para o fim (hoje o número sai trocado, com formato válido, e o WhatsApp iria para um desconhecido). A conta do cursor é uma função pura, testada em todas as posições.
- **Erro de formulário fora da tela no celular:** o `FormMessage` (`form-parts.tsx`, do coordenador) já rola a tela até o primeiro campo com erro ou até a mensagem. Falta aqui: erro num campo que não aparece vira aviso no topo, e o `setError` da data de matrícula (`student-form.tsx:160`) leva `{ shouldFocus: true }`.
- **Menor que entrou inativo:** depois de vincular o responsável legal, a resposta e a ficha dizem para mudar o status para Ativo. Nada muda sozinho.
- **Faixa infantil de 5 graus** não trava "Salvar aluno": o limite da ficha acompanha o do banco (0 a 10 na branca e nas infantis).
- **"A matrícula é gerada automaticamente"** vira "O número de matrícula é gerado automaticamente. Depois de salvar, coloque o aluno numa turma, na ficha dele." (a página de converter interessado é da frente `privacidade`: devolva o trecho).
- **Aviso de aluno repetido** no cadastro manual e na conversão do interessado: mesmo nome (normalizado) e mesmo nascimento, inclusive arquivado. Mostra a ficha que existe e pede confirmação para seguir. Avisa, não bloqueia.
- **Foto do aluno sem cópia fora do app:** no plano pago do Supabase, a CDN guarda a resposta de cada link assinado e não a apaga quando o link vence. A foto passa a sair por uma rota do app (`students/[studentId]/photo/route.ts`): confere o papel como a ficha, baixa com a sessão da pessoa (as policies do bucket continuam valendo) e responde `no-store`, como `src/features/certificates/pdf-response.ts`. `src/lib/data/students.ts` devolve esse caminho no lugar do link assinado, e trocar a foto muda o endereço.
- **`update_guardian_link(p_student_id uuid, p_guardian_id uuid, p_relationship ..., p_is_legal boolean)`**: dono e administrador; recusa tirar a marca do último responsável legal de menor ativo; o gatilho que derruba a conferência continua valendo.

### `privacidade`
**Arquivos:** `src/lib/export/**`, `src/app/app/[academySlug]/settings/export/**`, `src/app/app/[academySlug]/leads/**`, `src/features/leads/**`, `src/components/leads/**`, `src/components/portal/terms*`, `src/app/portal/**`, `src/features/portal/**`, `src/components/portal/**` (menos `graduation-timeline.tsx`), `supabase/production/**` e os testes deles.

- **Apagar os dados de um aluno a pedido do titular.** Só operador, pelo SQL Editor (nenhum grant para a API, nem para a chave de serviço):
  `private.erase_student(p_student_id uuid, p_commit boolean default false) returns table(item text, affected integer, note text)`. Sem `p_commit`, só mostra o que vai mudar.
  - **Princípio:** some o que identifica a pessoa; ficam os fatos da academia sem nome (quantas aulas, faixas dadas, valores pagos), para a frequência, os Resultados e as contas não mudarem.
  - **Aluno:** nome vira "Aluno removido a pedido", contatos, conta e foto saem, nascimento vira uma data que não é a dele, faixa declarada sai, situação vira cancelado e arquivado, "não contatar" ligado.
  - **Some por inteiro:** observações, convites do portal, datas de faixa declaradas, vínculos com responsáveis.
  - **Responsável sem outro aluno** vinculado e sem conta usada por outro cadastro: apagado. Com outro aluno: fica, e a função diz.
  - **Textos livres** viram nulos: motivos de situação, justificativa, observação e motivo de anulação da graduação, notas de assinatura, motivo de cancelamento da mensalidade, referência e motivo de estorno do pagamento, notas de campeonato, notas e detalhes dos avisos, histórico do interessado de origem. **Onde o banco exige o texto** (`student_subscriptions.void_reason`, `graduations.void_reason`, `invoices.cancel_reason`, `payments.reversal_reason`: o CHECK pede motivo junto da data), nulo é recusado, e apagar os dois faria o cancelado voltar a valer: troque por um texto fixo, "Removido a pedido".
  - **Certificados:** o nome dentro da cópia do dia vira o mesmo texto; o certificado é cancelado se ainda valer.
  - **Histórico de alterações (`audit_logs`):** toda linha dessas entidades perde os campos que o próprio Histórico não mostra (`private.audit_field_map`, `show_value` falso) e os que identificam. Fica quem, quando e o quê, e uma linha nova dizendo que houve uma exclusão a pedido, sem conteúdo.
  - **Registros imutáveis:** siga o padrão que o projeto já tem, a marca da transação (`beltflow.alert_note_purge`, em `private.purge_lead_alert_notes` e `alert_events_guard`). Uma marca nova (por exemplo `beltflow.privacy_erasure`), ligada com `set_config(..., true)` só dentro da função e desligada antes de ela sair, inclusive no erro. Com a marca ligada, cada guarda aceita **só** a mudança que apaga os textos listados aqui: qualquer outra coluna continua imutável, e `DELETE` continua recusado. As chaves estrangeiras seguem valendo.
  - O outro caminho, `session_replication_role = replica`, foi provado no banco local (`set local` como comando dentro do plpgsql funciona para o `postgres` do Supabase; `set_config` e a cláusula `set` são recusados; não volta sozinho ao fim da função), mas desliga também as chaves estrangeiras e os `on delete cascade`. Só use se a marca não resolver, e explique.
  - O `audit_logs` é limpo **por último**: os gatilhos acabaram de copiar para lá o que saiu.
  - Prove que nem `authenticated`, nem `service_role`, nem a anon executam a função, e que depois dela uma graduação continua imutável na mesma transação.
  - O retorno lista o que o SQL não alcança: o caminho da foto no Storage e a conta de login, para o operador apagar no painel.
  - Rodar duas vezes não muda nada na segunda.
  - **Prova:** um menor com um marcador no nome, em todos os textos livres, com responsável, presença, graduação, certificado, mensalidade paga, campeonato, aviso e interessado de origem; depois da função, o marcador não aparece em **nenhuma** coluna de texto ou jsonb de `public` e `private` (percorra o catálogo no teste).
  - `private.erase_guardian(p_guardian_id uuid, p_commit boolean default false)`: só para quem não está vinculado a nenhum aluno.
  - `supabase/production/03_erase_student.sql`: o roteiro com a prévia, a confirmação e a conferência, coberto por `npm run db:verify-production`.
- **Interessado que virou aluno** perde as notas, os resultados de contato e as notas do aviso; os que já viraram são limpos uma vez na migration.
- **Código do IP** apagado pela rotina diária quando a janela vence.
- **Textos do portal e da ciência** acompanham o que o app faz hoje (campeonatos, certificados), com a versão nova; a redação final é do advogado. O portal ganha a página "Termos e privacidade", com link na moldura, porque hoje quem aceitou não consegue reler onde pedir a exclusão. Sai a promessa de avisar mudança. Cada texto fica num mapa por versão, e "Ver texto" vale para qualquer uma; um teste guarda o resumo de cada texto e falha se ele mudar sem versão nova. Pedir aceite de novo a quem já aceitou é decisão do fundador com o advogado.
- **Exportação:** sessão encerrada diz "entre de novo", com o link do login. A coluna "Aprovado por" vira "Aprovado ou confirmado por". O LEIAME e a tela dizem tudo o que não vai no arquivo, de uma lista só, e um teste falha quando uma tabela com dado de aluno não está nem nos assuntos exportados nem nessa lista. CSV novo muda o que foi aprovado na Sprint 10: fica para o fundador. Entram na lista do que não vai: as ligações do aluno com o plano (valor, desconto, vencimento, anuladas) e as datas de faixa vindas da planilha que o mestre ainda não conferiu (tabela da Sprint 10d, `student_declared_belt_dates`). As colunas de cada CSV saem na ordem que uma pessoa lê (nome e matrícula primeiro, identificadores no fim), pela lista `EXPORT_SUBJECT_COLUMNS`, que hoje repete a ordem estranha do jsonb.

### `graduacao`
**Arquivos:** `src/app/app/[academySlug]/graduation/[studentId]/approve/**`, `src/app/app/[academySlug]/graduation/[studentId]/confirm/**`, `src/app/app/[academySlug]/graduation/rules/**`, `src/lib/graduation/**`, `src/app/app/[academySlug]/students/[studentId]/void-graduation.tsx`, `src/features/graduation/**`, `src/components/portal/graduation-timeline.tsx`, `src/components/certificates/issue-certificate.tsx`, `src/lib/data/certificates.ts`, `src/features/certificates/**`, `src/app/app/[academySlug]/certificates/**`, `src/app/app/[academySlug]/instructors/**`, `src/features/instructors/**` se existir, e os testes deles. **A Sprint 10d também mexe em `graduation/confirm/`, em `graduation/page.tsx` e em `lib/data/graduation.ts` numa outra cópia:** não toque nesses três, e nos arquivos comuns (`approval.ts`, `paths.ts`, `actions.ts`, `confirm-form.tsx`) faça mudanças pequenas e localizadas.

- A regra oficial vem da fonte que a Sprint 04 já usa (`docs/sprints/sprint-04/research-graduation.md`). Mudança de regra leva o caso à mão no pgTAP, com o artigo no nome do teste.
- **Data que não é hoje:** a lista de destinos é a da data escolhida (quem fez 16 no ano ainda recebe o grau infantil de antes da virada), e a idade mostrada é a do ano dessa data. O destino escolhido é casado por faixa e tipo de passo, porque as chaves são posicionais.
- **Exceção oficial marcada:** a prévia e a confirmação tiram o selo da IBJJF e a justificativa fica opcional; quem decide continua sendo o banco, que pede a justificativa se a redução não bastar.
- **Selos do pulo de faixa** iguais aos do banco (preta em diante não é pulo; no adulto são dois selos). O rótulo da caixa muda na roxa ("Foi faixa laranja no infantil").
- **`private.step_criteria`** (migration): no adulto, pular uma faixa desligada pela academia sai fora da regra oficial, com o critério `next_step`; a da academia continua cumprida. Aproveite para gravar a origem `declared` no III c declarado.
- **Textos:** três sistemas de graus infantis da IBJJF, dos quais o app preenche dois; as faixas depois da preta equivalem a graus dela, e o grau que a faixa já representa não gera aviso; `graduation_not_forward` não afirma que o passo já foi registrado (devolva a frase: `errors.ts` é do coordenador).
- **Ponto de partida não é graduação dada aqui:** no portal, "Faixa que o aluno já tinha, confirmada por ..." (a linha 25 de `src/app/portal/[academySlug]/graduacao/page.tsx` é sua). Anular a confirmação diz que o aluno volta para "Faixa a confirmar" e que a nova pede justificativa; anular uma graduação com certificado valendo avisa que ele é cancelado junto.
- **Certificado: a assinatura continua sendo a cópia do dia da graduação** (regra aprovada nas Sprints 04 e 06, `SPRINT_06_PLAN.md` regra 5): **não mude o banco**. Mudam os textos: a ficha do professor avisa que o nome sai impresso, a aprovação e a confirmação mostram quem assina, e o aviso do certificado explica como corrigir. A troca pela ficha atual é pergunta para o fundador.
- **Storage fora do ar** não gera PDF sem logo em silêncio: nulo só para caminho inválido, arquivo grande demais ou 404; qualquer outra falha lança, e as rotas respondem 503 com a página que já existe.
- "Peça ao dono" some quando quem lê é o dono: a tela diz o passo que falta (cadastrar a própria ficha de professor, com faixa, e escolher o próprio nome em "Acesso ao painel").
- **Ficha de professor com a tela velha** é recusada (`stale_record`), do mesmo jeito das outras.

### `nuvem`
**Arquivos:** `scripts/cloud-preflight.mjs`, `scripts/smoke-cloud.mjs`, `scripts/backup-cloud.mjs`, `scripts/lib/cloud-checks.*`, `.github/workflows/ci.yml`, `package.json` e `package-lock.json` (só o campo `engines`), `src/lib/public/**`, `src/app/a/[slug]/interesse/**`, `.env.example` e os testes deles. **O roteiro (`docs/CLOUD_RUNBOOK.md`) é do coordenador:** devolva os trechos.

- Falha de envio de e-mail, chave ou segredo faltando: uma frase fixa no log, sem e-mail, telefone, IP nem corpo.
- Verificador de segredos no CI: versão fixada, sem mandar o código a terceiros.

### `testes`
**Arquivos:** `supabase/tests/database/59_cross_academy_writers.sql` (novo; sabotagens S915 a S939), `playwright.config.ts`, `tests/e2e/billing-mobile.spec.ts`, e só as linhas apontadas em `tests/e2e/actions.spec.ts` e `tests/e2e/graduation.spec.ts`. Sem migration.

- **Quem grava, com gente de outra academia:** um arquivo pgTAP em que o dono da academia B chama, com ids reais da A, cada função que grava e ainda não tem esse teste (as 12 do achado, conferidas uma a uma no esquema em vigor), e nada muda na A. Entram também as três que o verificador somou: `link_guardian` com o dono de outra academia, `save_membership_plan` e `save_instructor` na edição com o id de um registro da A, e as leituras diretas de `payments`, `instructors` e `message_templates`. Uma verificação automática no fim: percorre o catálogo, lista as funções de `public` que `authenticated` executa e que gravam, e falha quando uma não está nem neste arquivo nem numa lista explícita de "já testada em ...". Assim a próxima função nova não nasce sem o teste.
- **Datas:** nenhum teste de tela depende do dia do mês. O `34_actions.sql` é da frente `avisos`.
- **Tela no celular da assinatura:** entra nos dois padrões do `playwright.config.ts`. Você não roda o E2E: diga ao coordenador o que conferir quando rodar.

## O que o coordenador já deixou pronto para usar

- `failedReadMessage(erro, frase)` (`src/lib/forms.ts`): a frase de uma busca ou de um "Carregar mais" que não voltou. Na aba aberta antes de uma publicação, manda recarregar.
- `<LinkPending />` e `<FormPending />` (`src/components/app/link-pending.tsx`): dentro do `<Link>` ou do `<Form>` de lista, aba, filtro, página ou mês, mostram que o toque pegou. Lista nova leva o seu.
- `FormMessage` rola a tela até o erro; `useFormError` continua sendo quem leva o foco.
- A folha (`ui/sheet.tsx`) fecha com o gesto de voltar no Android.

## Depois destas (rodada final, uma frente por vez nos mesmos arquivos)

- `celular`: aba aberta antes de uma publicação nos lugares que não usam `settleFormAction` (o formulário comum o coordenador já fez), erro de formulário fora da tela nos outros formulários, retorno da navegação lenta (`useLinkStatus` nos links, `useFormStatus` nos `<Form>`; sem `loading.tsx` no portal), reduzir movimento, âncoras sob o cabeçalho, gesto de voltar, rascunho do "Fale com a BeltFlow". O peso da primeira visita fica para depois do piloto.
- `textos`: primeiros passos (o da equipe só fica feito depois do aceite; quem salva os critérios é o dono), "Chamada" que virou "Frequência" em quatro lugares, "Nenhuma aula marcada" no portal, nomes diferentes para a mesma coisa, "No ar desde..." do site quando a academia está suspensa (`settings/site/page.tsx:96`) e as frases que sobrarem.
