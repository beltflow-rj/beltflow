# Sprint 14 — Mural de recados

> 24/12/2026. O fundador pediu para seguir construindo sem pedir permissão; plano em `docs/sprints/SPRINT_14_PLAN.md`, contrato em `docs/sprints/sprint-14/CONTRACT.md`. As decisões M1 a M10 esperam a confirmação dele. Migration `20270101001900_announcements.sql`.

## O que entrou
- **Mural**, no menu da academia. Dono e administrador escrevem o recado, escolhem se vale para a academia toda ou para algumas turmas, e até que dia vale. Podem editar, tirar do mural e publicar de novo o que terminou. Professor e financeiro leem.
- **Portal:** o aluno e o responsável veem no Início até 3 recados que valem hoje, só os da academia toda e os das turmas daquele aluno, com a data em que cada um sai. Do comprido, o começo e "Ler o recado inteiro". "Ver todos" abre a página com o resto.
- **Copiar para o WhatsApp:** o texto pronto para colar no grupo. O BeltFlow não envia nada.
- Exportação (`recados.csv`), histórico de alterações e exclusão da academia incluem os recados.

## Regras no banco
- O portal só lê por `portal_announcements`, que confere quem é a pessoa, o vínculo e a matrícula de hoje. Outra academia, turma de outro aluno e responsável não conferido não veem.
- Vence no fim do dia escolhido, no fuso da academia. No máximo 20 recados valendo ao mesmo tempo.
- Duas pessoas editando: quem abriu antes não grava por cima, nem tira do mural o recado que já mudou.
- Salvar sem mudar nada não marca o recado como editado.
- Academia suspensa lê e não escreve.

## Verificação
| O quê | Resultado (24/12/2026) |
|---|---|
| Testes unitários | 5.406 passaram, 2 pulados, nenhuma falha (227 arquivos) |
| Testes do banco | 4.884 verificações em 69 arquivos, nenhuma falha; 133 são do Mural |
| Sabotagens do banco | as 64 do Mural são pegas, e as 1.218 do projeto se aplicam |
| Mutações do app | 296, nenhuma escapou |
| Duas pessoas ao mesmo tempo | 9 de 9 (`supabase/tests/concurrency/announcements.mjs`) |
| Navegador, a suíte inteira | 299 passaram e 21 pulados de propósito, no computador e no celular. Correu em partes: o servidor de teste, no Windows, caiu três vezes, e os testes atingidos passaram ao repetir |
| Contraste nas três versões | 402 medidas na Demo e 42 telas do Mural com recado de verdade, nenhum problema |
| Roteiro de exclusão a pedido | o passo 7 acha o nome com e sem acento e limpa as cópias (`scripts/verify-production-sql.mjs`) |

- **Usado por agentes** como equipe e como família, no computador, no celular e no motor do Safari: 14 pontos achados, todos corrigidos e conferidos por um terceiro no app novo.
- **Depois do merge:** a revisão dos testes achou oito regras sem prova; entraram mais 3 verificações do banco (136 no Mural), 6 sabotagens (70) e 3 testes de tela.
- **Revisado duas vezes** por quem não escreveu. A segunda revisão achou, entre outros, que o passo 7 não ignorava acento e que "Tirar do mural" numa página velha tirava o recado que outra pessoa tinha acabado de mudar.

## Limites
- Só no app: sem e-mail, notificação nem WhatsApp automático (`docs/WHATSAPP_STANDBY.md`).
- Quem está com o portal aberto, ou volta pelo botão "voltar", ainda vê o recado tirado até recarregar ou abrir a tela de novo. A confirmação de tirar diz isso.
- Com recado valendo, a mensalidade pode sair da primeira tela no celular (decisão M7).
- O portal mostra as datas no fuso de São Paulo. No Acre, no Amazonas, em Rondônia, Roraima, Mato Grosso, Mato Grosso do Sul e Noronha, um recado publicado perto da meia-noite pode aparecer com o dia vizinho.
- O texto fica guardado, no banco e no histórico, até a academia ser apagada. Por isso a tela pede para não escrever nome, dinheiro nem saúde de ninguém. Num pedido de exclusão de dados, o **passo 7** de `supabase/production/03_erase_student.sql` acha o nome nos recados e nas cópias, e tira.
- **Para o advogado:** os termos do portal ganharam a versão `provisorio-4`, que cita os recados, e a dúvida sobre o texto livre entrou nos anexos 2 e 3.
- **Antes do merge:** aplicar a `20270101001900` no `beltflow-dev`. Sem ela, o Início do portal de teste diz que não carregou os recados.
- Não provado em aparelhos de verdade.
