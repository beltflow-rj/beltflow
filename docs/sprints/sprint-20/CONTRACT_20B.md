# Contrato das Sprints 20b e 20c: avisos no celular e recado para o aluno

> 26/12/2026. Migrations `20270101002800_student_messages.sql` (20c) e `20270101002900_notices.sql` (20b). Nada é apagado, e a versão do app que está no ar continua funcionando. As telas vêm depois.
> Todas as funções são `SECURITY DEFINER`. Além das chaves abaixo, podem devolver `not_authenticated`, `forbidden` e, as que gravam, `academy_suspended`.

## 1. Os avisos
O título é o nome da academia. O texto nunca traz nome de pessoa, valor nem o que foi escrito.

| Aviso (`kind`) | Quem recebe | Quando | Texto | Nasce |
|---|---|---|---|---|
| `staff_overdue` | Dono, financeiro e professor com "Registra pagamentos" | No dia seguinte ao vencimento, no máximo um por dia | "2 mensalidades atrasaram. Toque para ver." | Ligado |
| `invoice_due_soon` | Aluno adulto ou responsável legal conferido | 2 dias antes (ou na véspera, se não deu) | "Uma mensalidade vence em 2 dias. Toque para ver." | Ligado |
| `invoice_overdue` | Os mesmos | Do 3º ao 7º dia de atraso, uma vez por mensalidade | "Uma mensalidade está em aberto. Já pagou? Fale com a academia." | **Desligado** |
| `announcement` | Os mesmos, de quem é o recado | Recado publicado há até 2 dias | "Recado novo no Mural. Toque para ler." | Ligado |
| `no_class` | Os mesmos, com aula na grade nesses dias | De 3 dias antes até o dia | "Sem aula de 24/12 a 01/01. Toque para ver." | Ligado |
| `graduation` | Os mesmos | Registro de até 3 dias, com data de até 30 dias | "Tem novidade na graduação. Toque para ver." | Ligado |
| `student_message` | Os mesmos | Recado de até 3 dias | "A academia mandou um recado. Toque para ler." | Ligado |

- Vários avisos iguais para a mesma pessoa saem num só: "3 recados novos no Mural".
- **Horário:** sai das 9h às 19h30, no fuso da academia. O que o celular não recebeu até as 20h é descartado pelo serviço, e não chega de madrugada. O conteúdo continua no aplicativo.

## 2. Funções das telas
### Qualquer pessoa ligada à academia (equipe ou portal)
| Função | Devolve | Erros |
|---|---|---|
| `register_push_device(p_academy_slug, p_endpoint, p_p256dh, p_auth, p_device = 'other')` | nada. Repetir atualiza. `p_device`: `iphone`, `ipad`, `android`, `computer` ou `other` | `not_found` (sem ligação com a academia), `push_device_invalid`, `rate_limited` |
| `push_device_status(p_academy_slug, p_endpoint)` | verdadeiro se este aparelho está ligado para esta pessoa | `not_found` |
| `settle_push_device(p_endpoint)` | nada. O aparelho passa a ser só da conta conectada: os de outra conta com este endereço saem, em toda academia. Não liga nada | |
| `my_push_devices(p_academy_slug, p_endpoint = null)` | os aparelhos ligados dela: `id`, `device`, `created_at`, `is_current`. **Nunca o endereço** | `not_found` |
| `remove_my_push_device(p_id)` | nada. Só apaga o que é dela | |
| `remove_push_device(p_endpoint, p_academy_slug = null)` | nada. Sem academia, desliga em todas | |
| `my_notice_preferences(p_academy_slug)` | `kind`, `academy_on`, `wanted`: só os avisos que servem para ela, e `email` no portal | `not_found` |
| `set_notice_preference(p_academy_slug, p_kind, p_wanted)` | nada. Vale na hora, também na academia suspensa | `not_found`, `notice_kind_invalid` |

### Dono e administrador
| Função | Devolve | Erros |
|---|---|---|
| `notice_settings(p_academy_id)` | `kind`, `enabled` | |
| `set_notice_setting(p_academy_id, p_kind, p_enabled)` | nada. Fica no Histórico | `notice_kind_invalid` |
| `notice_reach(p_academy_id)` | uma linha por aluno e por quem lê por ele: `student_id`, `student_name`, `reader_name`, `relation` (`self`, `guardian`), `state` (`app`: recebe no celular; `account`: tem conta, sem aparelho; `no_account`) | |

### Dono, financeiro e professor com a marca
`overdue_students(p_academy_id)`: até 500 mensalidades vencidas, da mais antiga: `student_id`, `student_name`, `invoice_id`, `competence`, `balance_cents`, `due_on`, `contact_target` (`student`, `guardian`), `contact_name`, `contact_phone`, `contact_blocked` (`opt_out`, `no_phone`, `no_legal_guardian` ou nulo) e `has_more`, igual em todas as linhas: verdadeiro quando há mais de 500. **A tela tem de avisar:** "Há mais mensalidades em atraso. Estas são as 500 mais antigas." O corte é por aluno: quem aparece vem com **todas** as mensalidades dele. Uma linha por mês devido. Sem totais, caixa, planos nem descontos. O contato segue a regra das Ações. O administrador não chama: ele já lê o Financeiro.

### Recado para o aluno (20c)
Tabela `student_messages`: `id`, `student_id`, `body` (1 a 500), `created_by`, `created_at`, `withdrawn_at`, `withdrawn_by`. Leem: dono, administrador e professor. O financeiro não.

**Quem lê um recado é quem estava em "Quem vai ler" na hora do envio** (tabela fechada `student_message_recipients`), e só enquanto a regra do portal também deixar. O segundo responsável conferido depois, ou o aluno que fez 18 anos, não vê os antigos. O aviso no celular segue a mesma lista.

| Função | Quem | Devolve | Erros |
|---|---|---|---|
| `student_message_readers(p_student_id)` | dono, administrador, professor | `reader_name`, `relation`, `has_app` (aparelho ligado, a academia usa este aviso e a pessoa não o desligou) | `not_found` |
| `send_student_message(p_student_id, p_body)` | os mesmos | `uuid`. O mesmo texto de novo em 10 minutos devolve o que já existe | `not_found`, `student_message_invalid`, `student_message_no_reader`, `student_message_limit` (5 por aluno por dia), `rate_limited` (60 por hora por pessoa) |
| `withdraw_student_message(p_id)` | quem escreveu, dono, administrador | nada | `not_found` |
| `portal_student_messages(p_academy_slug, p_student_id)` | quem vê o aluno no portal | os 50 últimos que esta conta pode ler: `id`, `body`, `author_name`, `created_at` | `not_found` |

## 3. O que as telas farão
1. **Permitir avisos** só depois de um toque num botão: o iPhone exige. Sem o aplicativo na tela inicial, o iPhone não oferece avisos: mostrar o "Baixe o aplicativo".
2. Inscrever com `userVisibleOnly: true` e a chave `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. **Sem a chave, não mostrar o botão.**
3. Ao abrir o aplicativo, chamar `push_device_status`. Deu falso: o botão aparece desligado. Nunca ligar de novo sem o toque. Antes, `settle_push_device`: outra conta pode ter entrado sem o "Sair" da anterior. O login também encerra a sessão da outra conta, e só ela (`src/lib/auth/previous-session.ts`).
4. **Sair da conta:** chamar `remove_push_device` e `subscription.unsubscribe()` antes. Se falhar, não faz mal: o aparelho vale só enquanto a sessão que o ligou existir.
5. `public/sw.js` (da 20a) ganha dois ouvintes. O aviso chega como `{ title, body, url, tag }`:
```js
self.addEventListener("push", (event) => {
  let n = {};
  try { n = event.data?.json() ?? {}; } catch {}
  // Sempre mostrar: sem aviso na tela, o iPhone tira a permissão.
  // renotify só com tag: sem ela, o navegador dá erro e nada aparece.
  event.waitUntil(self.registration.showNotification(n.title || "BeltFlow", {
    body: n.body || "Você tem um aviso novo.", tag: n.tag, renotify: Boolean(n.tag), data: { url: n.url } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  event.waitUntil(url.origin === self.location.origin ? self.clients.openWindow(url.href) : undefined);
});
```
   - **`tag`** é `<academia>:<tipo>`, com `:<id do aluno>` no fim quando o aviso é de um aluno só. O novo troca o igual que ainda está na tela; o de um filho não apaga o do outro. Use como veio, sem montar outra.
   - **`renotify: true` é obrigatório:** sem ele, o aviso que troca outro chega mudo, e a pessoa não percebe.
6. **Destinos** (`url`): `/app/<slug>/finance/overdue` (a lista de quem atrasou, **página a criar**), `/portal/<slug>/mensalidades`, `/recados`, `/horarios`, `/graduacao` e, no recado, `/portal/<slug>/recados#para-voce`. Com `?aluno=<id>` quando é de um aluno só.
7. **Recado para o aluno:** mostrar quem vai ler antes de enviar e o aviso "Não escreva sobre saúde. O recado não pode ser editado, só retirado." As observações da equipe ficam em outro bloco.
8. **Atraso para o aluno:** ao ligar, avisar que sai no 3º dia e que a baixa precisa estar em dia.

## 4. Como o envio roda
1. A cada 5 minutos, o `pg_cron` do Supabase chama `POST /notices/dispatch` pelo `pg_net`, com `Authorization: Bearer <NOTICE_DISPATCH_SECRET>`, que fica no Vault.
2. A rota chama `claim_notices(p_since, p_push, p_email_limit, p_limit)`. **O banco refaz a conta na hora** e entrega até 20 envios, no máximo 10 por academia e 5 e-mails, em rodízio.
3. O servidor cifra e envia. Depois chama `report_notice(p_delivery_id, p_outcome, p_gone, p_retry_after)`.
4. Repete até acabar. Não começa lote depois de 30 segundos nem envio depois de 45. O que estava reservado e não começou volta (`unsent`), sem gastar o limite de e-mails.

As duas funções, e `stop_notice_emails(p_academy_id, p_user_id)`, são só da chave de serviço.

| Resposta do serviço | O que acontece |
|---|---|
| Aceitou em pelo menos um aparelho | `sent`. Não repete, nem para os outros aparelhos |
| Não respondeu a tempo, ou o servidor caiu no meio | `unknown`. **Não repete:** pode ter chegado |
| 429, 5xx ou nem conectou | `retry`: 5 e 15 minutos depois, no máximo 3 tentativas, e só se ainda couber |
| 404 ou 410 | O aparelho é apagado |
| O e-mail foi recusado por enquanto ou ficou sem resposta | Nenhum outro e-mail sai naquela rodada; os reservados voltam |
| Outro erro (400, 403, 413) | `failed` |

**Por que o Supabase e não a Vercel:** no plano gratuito a Vercel só roda uma vez por dia, e o agendamento dela não roda nas prévias. O `pg_cron` já é usado aqui e funciona nos dois planos.

**Registro:** `notices` guarda a pessoa, o tipo, o código do que gerou o aviso, o canal, a situação e a hora. Nunca o texto nem o endereço. Sai em 60 dias.

## 5. E-mail de reserva
Só `invoice_due_soon`, `invoice_overdue` e `no_class`, para quem não tem aparelho ligado, no e-mail **confirmado da conta**. Não vai para quem está como "Não quer mensagens". Limite de 40 por dia (`NOTICE_EMAIL_DAILY_LIMIT`), porque os 100 do Resend gratuito são também os do cadastro e da senha. "Parar de receber" abre `/notices/unsubscribe?t=<token>`: um botão, sem login. O botão do próprio programa de e-mail desliga direto (RFC 8058). Toda tentativa do mesmo aviso leva a mesma chave (pessoa, tipo e fato): se o Resend falhou depois de mandar, não manda outro.

## 6. Conferido na documentação (26/12/2026)
| O quê | Fonte |
|---|---|
| Envio, `TTL` obrigatório, `Topic`, 201, 404, 429 | [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030) |
| Cifra da mensagem, com o exemplo que os testes repetem | [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291) |
| VAPID: ES256, `aud`, até 24 horas | [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292) |
| Apple: endereços `*.push.apple.com`, `sub` com `mailto:` ou URL, JWT renovado no máximo uma vez por hora, 4 KB, e aviso invisível tira a permissão | [Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers) |
| iPhone: iOS 16.4, tela inicial e um toque da pessoa. Não precisa de conta de desenvolvedor | [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| Google: servidor `fcm.googleapis.com` | [Firebase](https://firebase.google.com/docs/cloud-messaging/network-configuration) |
| Códigos de resposta, 404 e 410 apagam o aparelho | [web.dev](https://web.dev/articles/push-notifications-web-push-protocol) |
| Windows: `*.notify.windows.com` | [Microsoft](https://learn.microsoft.com/windows/uwp/design/shell/tiles-and-notifications/firewall-allowlist-config) |
| Agendamento com `pg_cron`, `pg_net` e Vault | [Supabase](https://supabase.com/docs/guides/functions/schedule-functions) |
| Vercel gratuita: uma vez por dia | [Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing) |
| Resend: 100 por dia, contados em UTC; chave para não repetir | [Limites](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [envio](https://resend.com/docs/api-reference/emails/send-email) |
| Parar de receber em um toque | [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058) |

O endereço do Firefox (`updates.push.services.mozilla.com`) vem do próprio navegador e de listas públicas; não achei uma página da Mozilla que o prometa.
