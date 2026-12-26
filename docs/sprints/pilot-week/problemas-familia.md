# Problemas das famílias e alunos (portal, celular)

Capturas em `ensaio/financeiro-familia/telas/` (r4-*). Código a partir de `s18a/`.

## Rodada 4, sex 25/12, 10h

### Impede
Nenhum. As 8 pessoas entraram, em 390 px ou 320 px, sem nada estourar a largura.

### Atrapalha

**F1. Depois de "Criar conta", a tela não diz com clareza "olhe o seu e-mail" (app).**
- Vi: o título continua "Criar conta", e o texto começa com "Se patricia... ainda não tem conta, o link de confirmação deve chegar em alguns minutos". Quem acabou de criar a conta fica em dúvida se deu certo. O botão que sobra é "Esqueci minha senha". É aqui que a mãe com pouca paciência para.
- O texto não diz se a conta já existe, de propósito (segurança); dá para manter isso com o título "Agora, abra o seu e-mail".
- Captura: r4-pat-03-confirme. Código: src/app/(auth)/signup.

**F2. O aviso de "outra conta" falha quando os e-mails começam igual (app).**
- Passos: Renato cria a conta com renato.trabalho@; o convite é de renato.siqueira@, no mesmo provedor.
- Vi: a tela diz "O convite foi feito para re***@exemplo.test; você está conectado como renato.trabalho@", sem aviso. A comparação usa só as 2 primeiras letras e o provedor. Duas contas Gmail da mesma pessoa caem nisso.
- Pelo código, o banco recusa o aceite e mostra "Sair e entrar com outra conta". Não toquei em Aceitar com a conta errada: saí antes. Ele termina com duas contas.
- Captura: r4-ren-02-aviso-outra-conta. Código: src/components/portal/view.ts:237.

**F3. Mensalidade cancelada e refeita aparece em dobro para a mãe (app).**
- Vi, na Clarice: dois cartões "Janeiro de 2027", R$ 120, vencimento 10/01: um "Cancelada" (riscado) e um "Em aberto", sem explicação. O cancelado vem primeiro. É acerto interno da academia.
- Risco: "cancelaram a matrícula?" ou "devo duas?".
- Esperado: esconder a cancelada quando há outra válida no mesmo mês, ou pô-la embaixo com "substituída".
- Captura: r4-patricia0-mensalidades. Código: src/components/portal/invoice-list.tsx:34; função SQL `portal_invoices`.

**F4. "Como pago?" e "falo com quem?" ficam sem resposta (app; decisão de produto).**
- Vi: "O pagamento é feito direto com a academia" e "fale com a academia", mas o portal não mostra telefone, WhatsApp nem chave Pix.
- Captura: r4-patricia1-mensalidades.

**F5. Quem tem três filhos não vê o total (app).**
- Vi: é um filho por vez; "quanto devo?" pede 3 trocas e soma de cabeça (3 x 120 = R$ 360). No celular, o terceiro nome fica cortado na borda.
- Captura: r4-pat-home-dobra.

### Pequeno
- **F6.** O e-mail de confirmação é claro, mas não cita a academia nem que o link vale 1 hora (o guia cita). Captura r4-pat-04-email. Código: supabase/templates/confirmation.html.
- **F7.** A primeira tela do convite não diz qual academia mandou; só depois de entrar. É escolha registrada no código. A mensagem do WhatsApp precisa dizer.
- **F8.** Abrir de novo o link do e-mail, já dentro da conta, leva à tela "Entrar" com "Este link já foi usado". O texto ajuda, mas ela já estava conectada.
- **F9.** A faixa dos 3 filhos da Patrícia, do Otto e do Kaique aparece como "a academia ainda não registrou". Falta o mestre confirmar.
- **F10.** Horários mostra a grade fixa, sem dizer que 31/12 e 1º/01 não têm aula; só o recado diz. O "Próximo treino" pulou 25/12 certo.

### O portal responde?
| Pergunta | Resposta |
|---|---|
| Como pago? | Não (F4) |
| Quanto devo? | Sim, por filho; não o total (F5) |
| Meu filho foi hoje? | Sim, depois da chamada fechada. Em dia sem aula, nada aparece |
| Não vai ter aula? | Sim, no recado do Início |
| Quero sair do portal | "Sair" encerra a sessão. Encerrar o acesso ou apagar os dados: só "fale com a academia" |
| Não é meu filho | Não há onde avisar; só falando com a academia |

### O que está certo
- Presenças, faltas, faixa, mensalidade e horários iguais aos da equipe, nos 11 alunos vistos.
- Beatriz viu o 4º grau de hoje. Certificado: não testado, porque o app só emite na troca de faixa.
- Outro aluno pelo endereço: 404 em 15 tentativas da Patrícia e 2 do Adriano. O painel, outra academia e a foto também dão 404. Sem conta, vai para "Entrar". Convite já usado, aberto por outra conta, não mostra nada.
- Senha fraca: erro claro, nome e e-mail ficam. Entrar sem confirmar e senha errada: mensagens certas.
- O guia bate com as telas.

## Rodada 6, sex 01/01/2027, 9h
**F11. No feriado, o Início se contradiz (app).** Atrapalha.
- Vi, no Adriano: "Próximo treino: sexta-feira, 01/01, 19:15" e, na mesma tela, o recado "não haverá aula... nem em 1º/01". A aula só pode ser marcada como "não houve" no próprio dia, e hoje ninguém marcou. O aluno pode ir e achar a porta fechada. Captura r6-adriano.
**F3, F5 e F9 continuam:** janeiro da Clarice em dobro, três mensalidades sem total, faixa dos três "ainda não registrada".
**Certo:** faltas da Lara e do Theo em 28/12 (2 de 3 aulas, 67%), iguais às da chamada. O recado ainda aparece porque vale até hoje; deve sair amanhã (não testei).
