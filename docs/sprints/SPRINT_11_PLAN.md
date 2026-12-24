# Plano da Sprint 11 — Cadastro mais rápido

> **Aprovado pelo fundador em 24/12/2026 com todas as recomendações** ("Aprovo com todas"). Ele pediu para continuar construindo enquanto o advogado e o domínio andam. As duas partes estavam marcadas para depois do piloto (`docs/DECISIONS.md`, 23/12/2026); trazê-las para antes foi decisão dele.

**Por que estas duas:** as duas encurtam o cadastro inicial, que no piloto é da BeltFlow (`docs/ASSISTED_SETUP.md`), e são o que ainda se faz de um em um ou não tem volta. Nenhuma depende da nuvem, do advogado ou do domínio, e nenhuma segura a data do piloto: se não ficarem prontas, o roteiro de hoje continua valendo.

## 11a — Várias fotos de uma vez
Hoje a foto entra ficha por ficha. Numa academia de 100 alunos, são 100 fichas abertas.

**Como fica:** Alunos → **Enviar fotos**. A pessoa escolhe muitas fotos; o BeltFlow liga cada arquivo ao aluno pelo nome do arquivo ("Ana Souza.jpg") ou pelo número da matrícula ("0042.jpg"), mostra a lista com a miniatura e o nome, e só envia o que ela confirmar.

- **Só pelo nome do arquivo.** Nada de reconhecimento de rosto: seria dado biométrico, e de menores.
- **Na dúvida, não liga:** dois alunos com o mesmo nome, ou nome que não bate, ficam para a pessoa escolher.
- **Menor sem responsável legal** aparece como "falta o responsável" e não envia. A regra do banco continua a mesma.
- **Quem já tem foto** não é trocado, a menos que a pessoa marque.
- **Caiu a internet:** mostra quais foram e quais faltam, e tenta de novo só as que faltam.
- **Sem migration:** usa o mesmo envio da ficha, que confere o papel, reduz a foto e tira a localização.

**Pronto quando**
1. 100 fotos fictícias entram numa passada, com a contagem certa de enviadas, puladas e com erro.
2. Nome repetido, acento, maiúscula, arquivo que não é imagem e foto grande demais têm teste.
3. Menor sem responsável legal é recusado na tela e no banco.
4. O financeiro não abre a tela, e um aluno de outra academia não é alcançado.
5. Funciona no celular e no computador; academia suspensa mostra o aviso e não envia.

## 11b — Desfazer uma importação
Hoje, uma coluna ligada ao lugar errado em 100 alunos se conserta ficha por ficha.

**Como fica:** depois de importar, e na tela de importação, aparece **Desfazer esta importação**. Uma prévia diz quantos alunos saem e quais ficam; a pessoa confirma.

- **Só sai aluno criado por aquela importação e que ninguém usou ainda.** Com presença, mensalidade, faixa confirmada, certificado, foto, observação, campeonato, acesso ao portal ou ficha corrigida à mão, ele fica, e a lista diz o motivo.
- **Responsável** criado junto sai só se não estiver ligado a mais ninguém.
- **Quem já existia e só foi completado** não volta atrás nesta versão; a tela avisa.
- **Número de matrícula** não é reaproveitado.
- **Fica registrado** no Histórico quem desfez e quando. As cópias da auditoria seguem a regra de hoje.
- **Precisa de migration:** guardar quais alunos vieram de cada importação, e a função que desfaz. As importações antigas não têm essa ligação, então não ganham o botão.

**Pronto quando**
1. Importar 100 e desfazer devolve a academia às contagens de antes, menos o contador de matrícula.
2. Cada motivo de "este fica" tem teste, inclusive alguém marcando presença no mesmo instante.
3. Dono de outra academia, professor e financeiro são recusados (pgTAP e sabotagens).
4. A exclusão da academia inteira e a exportação continuam cobrindo todas as tabelas.
5. Planilha corrigida entra de novo sem duplicar ninguém.

## Decisões para o fundador
| # | Pergunta | Recomendação | Alternativa |
|---|---|---|---|
| D-S11-1 | Fazer agora ou depois do piloto? | **Agora, as duas** | Só as fotos agora |
| D-S11-2 | Ordem | **11a primeiro:** é menor, não mexe no banco e já serve no cadastro inicial | 11b primeiro |
| D-S11-3 | Quem envia várias fotos | **Dono, administrador e professor**, como na ficha | Só dono e administrador |
| D-S11-4 | Quem desfaz a importação | **Dono e administrador**, os mesmos que importam | Só o dono |
| D-S11-5 | Até quando dá para desfazer | **7 dias** | Sem prazo, enquanto ninguém usou a ficha |

## Como será feito
- Uma branch e um PR para cada parte, com lint, tipos, testes, build, jornada no navegador e revisão de segurança.
- **Riscos:** foto no aluno errado (por isso a miniatura ao lado do nome e a confirmação) e apagar aluno em uso (por isso a lista fechada de motivos, conferida no banco e não na tela).
- **Fora:** pagamento online (09b), aplicativo de loja e mensagem automática. Continuam para depois do piloto.
