# Ensaio da primeira semana do piloto (dados fictícios)

O app é o `develop` de hoje, em http://localhost:3130, com um Supabase só do ensaio (API 56321, banco 56322, e-mails em http://localhost:56324). O relógio anda: quem muda o dia é o coordenador, com `dia.sh`. **Nunca rode `dia.sh`.**

## Regras para todos
- Aja como a pessoa do papel, pelas TELAS. Nada de gravar direto no banco. Ler o banco só para conferir: `docker exec supabase_db_beltflow-ensaio psql -U postgres -XAt -c "..."`.
- Playwright: scripts em `S/ensaio/<seu papel>/`, importando de `S/s18a/node_modules/@playwright/test/index.mjs`. Todo contexto: `timezoneId: "America/Sao_Paulo"`, `locale: "pt-BR"` e `await context.addInitScript(relogioNavegador())` (de `../relogio-navegador.mjs`), refeito depois de o dia mudar. Guarde o login em `storageState` e reaproveite; ele vale depois que o dia muda.
- Celular (390x844; o professor também em 320x568) para mestre, professor e família; computador para o cadastro inicial e o financeiro.
- OLHE as capturas, não só o texto. Conte toques e tempo das tarefas de todo dia.
- Siga os documentos que a pessoa real teria (guias em `docs/guides`, `docs/ASSISTED_SETUP.md`, `docs/PILOT_TRAINING.md`, na pasta `S/s18a`). Se o documento manda uma coisa e a tela mostra outra, isso é um problema.
- Anote o que faria a pessoa parar, errar ou ligar para a BeltFlow. Confira cada problema duas vezes e separe defeito do app, defeito do documento e erro do seu script. Não invente problema para encher.
- Refaça as contas à mão (presenças, total a receber, recebido, atrasados) e compare com a tela.
- Não altere o repositório, não faça commit, não rode nada na nuvem, não pare servidores nem contêineres, não mate node, não use as portas 3000, 3200, 54322 e 553xx.
- Contas em `S/ensaio/contas.json` (senha única de teste do seed do projeto). Diário em `S/ensaio/diario.md`: ao fim de cada rodada, acrescente (não reescreva) o que ficou feito, para os outros papéis saberem.
- Problemas em `S/ensaio/problemas-<papel>.md`: número, gravidade (impede, atrapalha, pequeno), passos, o que viu, o esperado, captura, arquivo:linha provável.
- Relatório curto no fim de cada rodada.

S = a pasta temporária da sessão que fez o ensaio

## A academia
**Tatame Azul (ensaio)**, em Niterói. Mestre Raul (dono, professor, aprova graduação, tem um filho na Infantil), professora Lia, professor Caio e Bete, do financeiro.

| Turma | Dias | Hora | Quem dá |
|---|---|---|---|
| Adulto manhã | seg, qua, sex | 07:00–08:00 | Raul |
| Infantil | seg, qua | 18:00–19:00 | Lia |
| Juvenil | ter, qui | 18:00–19:00 | Lia |
| Adulto noite, seg, qua e sex | seg, qua, sex | 19:15–20:30 | Raul |
| Adulto noite, ter e qui | ter, qui | 19:15–20:30 | Caio |
| Feminino | sáb | 10:00–11:00 | Lia |

Planos: Mensal R$ 180, Infantil R$ 140, Família R$ 120 por pessoa. Há bolsas e descontos.

## Os dias
| Rodada | Relógio | O que acontece |
|---|---|---|
| 0 | sáb 19/12, 10h | Cadastro inicial e conversa com o mestre |
| 1 | seg 21/12, 18h50 | Primeiro dia |
| 2 | ter 22/12, 19h05 | Segundo dia: professor sozinho, aluno novo na porta |
| 3 | qua 23/12, 19h20 | Internet ruim, aula esquecida, troca de professor |
| 4 | sex 25/12, 10h | Primeira conversa semanal, convites do portal |
| 5 | seg 28/12, 18h50 | Quem sumiu, contatos, portal |
| 6 | sex 01/01, 9h | Virada do mês e do ano: mensalidades de janeiro |
