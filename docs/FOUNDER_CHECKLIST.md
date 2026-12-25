# Lista do fundador: o que só você pode fazer para o piloto começar

> Escrita em 22/12/2026. É o que depende das suas contas, do seu cartão ou da sua assinatura. Os passos do dia da subida, na ordem, estão em `docs/CLOUD_RUNBOOK.md`; aqui está o que precisa andar **antes** dele.
> Preços conferidos nas páginas oficiais em 22/12/2026. Confirme na hora de assinar.

## Para testar já, sem pagar nada

**O app já está no ar só para você, com dados fictícios, desde 24/12/2026.** As contas gratuitas do GitHub, da Vercel e do Supabase bastam para isso, e não depende do domínio. O roteiro para testar, com caixinhas para marcar, é o `docs/TEST_SCRIPT.md`; como o ambiente foi montado está em `docs/TEST_ENVIRONMENT.md`. A tabela abaixo é o que falta para o **piloto**.

**Com datas:** `docs/PILOT_CALENDAR.md` põe esta lista em ordem, contada a partir do primeiro dia do piloto. Primeiro dia: **segunda, 15/02/2027**, escolhido por você em 24/12/2026. Falta o mestre confirmar. **Os dois primeiros prazos são até 04/01:** advogado e domínio.

## Em ordem de urgência

| # | O quê | Por que agora | Quanto custa | Pronto quando |
|---|---|---|---|---|
| 1 | **Domínio** da BeltFlow (na Hostinger, como você quer, ou no registro.br) e o acesso ao DNS dele. Só o domínio, sem hospedagem. Mande o nome e o preço da renovação antes de pagar | Sem domínio não sai e-mail de cadastro nem de senha, e a verificação pode levar dias | Cerca de R$ 40 por ano no `.com.br` (a página que li é antiga; confira) | Você consegue criar um registro no DNS |
| 2 | **Resend:** conta da BeltFlow e o domínio verificado, de preferência um subdomínio só para envio | Depende do item 1 | Gratuito até 100 e-mails por dia. No mês dos convites do portal, o Pro: US$ 20 | O Resend mostra o domínio como verificado |
| 3 | **Advogado:** mensagem pronta e anexos em Word em `docs/legal/lawyer/` (comece pelo `MESSAGE.md`). Eles juntam `docs/legal/DATA_INVENTORY.md`, os textos do portal, a ciência do cadastro, o aviso do site e o rascunho do termo do piloto (`docs/legal/PILOT_TERMS_DRAFT.md`). **Antes de mandar, peça ao Claude para conferir se os três anexos são os últimos:** eles não mudam sozinhos quando um documento muda | É o que mais demora e não depende de mim | Honorários | O ok dele, ou o risco aceito por você, por escrito |
| 4 | **Conversa com o mestre** (folha para imprimir e preencher: `docs/guides/folha-conversa-mestre.pdf`): a data do primeiro dia, a planilha de alunos, as regras de graduação dele, os números de hoje (frequência, inadimplência, matrículas, horas de administração) e qual celular ele e os professores usam no tatame (iPhone precisa do iOS 16.4 ou mais novo) | Sem os números de antes não dá para mostrar o resultado depois | Nada | A planilha está com você e os números, anotados |
| 4b | **Material do cadastro:** mandar ao mestre a mensagem de `docs/ASSISTED_SETUP.md`, com o link da pasta no Google Drive da BeltFlow. Só depois do termo assinado e do BitLocker ligado | A BeltFlow cadastra a academia no lugar dele | Nada | Tudo na pasta, e a confirmação dele por escrito |
| 5 | **Subida em 05/02 (sexta)**, com 3 a 4 horas livres | Tudo o que é da nuvem se encaixa nela | Nada | As horas estão reservadas na sua agenda |
| 6 | **Supabase:** a conta, as duas organizações e o `beltflow-dev`, de teste, já existem. Falta passar a organização **beltflow** para o Pro e criar nela o `beltflow-prod` | Na semana da subida | US$ 25 por mês a Pro; a de teste continua gratuita e pausa sozinha depois de uma semana sem uso | O `beltflow-prod` aparece em São Paulo, na organização Pro |
| 7 | **Vercel Pro** | Os termos da Vercel só permitem o plano gratuito para uso pessoal ou não comercial | US$ 20 por mês por pessoa que publica | O plano aparece como Pro |
| 8 | **GitHub:** o repositório já está na `beltflow-rj`, com as branches protegidas. Falta, **nesta ordem:** assinar o Pro, pôr o teto de gasto (8c), tornar o repositório privado e **me avisar na mesma hora**, para eu conferir os testes. Sem o Pro, a proteção para de valer. Onde clicar: `docs/GITHUB_TRANSFER.md`, passo 9. No mesmo dia, confira a verificação em duas etapas em todas as contas da BeltFlow: Gmail, GitHub, Vercel e Supabase. E ligue já, porque é de graça e leva um minuto: no GitHub, **Settings → Emails → Keep my email addresses private**, para os merges pararem de mostrar o e-mail da conta | Antes de entrar dado de aluno | O preço do GitHub Pro aparece na hora de assinar; não o achei na página oficial | O repositório aparece como "Private", e eu conferi os testes |
| 8b | **Atualizar o Node deste computador** para a 24.22: a versão atual derruba o servidor de teste de vez em quando. Comando e cuidados em `docs/research/NODE_CRASH_24_12_2026.md`. Combine a hora comigo, sem testes rodando | Os testes ficam mais rápidos e confiáveis. Não muda nada no app no ar | Nada | `node -v` mostra 24.22.3 |
| 8c | **Teto de gasto no GitHub.** Com o repositório privado, os testes gastam os 3.000 minutos por mês do Pro, e o que passar é cobrado na forma de pagamento da assinatura. Eles já se ajustam sozinhos para gastar menos, mas um mês cheio pode passar da cota. **O valor é você quem decide;** recomendo US$ 10. A conta, os cliques na ordem e o que fazer se o teto chegar: `docs/GITHUB_TRANSFER.md`, "Os minutos dos testes" | Logo depois de assinar o Pro e antes de tornar privado: o teto só vale para o gasto feito depois dele | Nada em mês calmo. No máximo, o teto | O teto aparece em "Budgets and alerts", com "Stop usage" marcado |
| 9 | **BitLocker** no seu computador, com a chave de recuperação guardada fora dele. Passo a passo: `docs/CLOUD_RUNBOOK.md`, passo 0.8 | A cópia de segurança com dados reais fica nesse disco | Nada | O Windows mostra o C: com o BitLocker ativado |

**Total por mês, fora domínio e GitHub:** cerca de US$ 45, ou US$ 65 no mês dos convites.

## O que decidir comigo

- **16 decisões de 24/12/2026 esperam o seu "confirmo"**, com o motivo de cada uma em `docs/DECISIONS.md`. **N1 a N6** são as correções do ensaio do app, como o nome obrigatório no convite e o 55 que entra sozinho no WhatsApp do site. **M1 a M10** são o Mural de recados: quem escreve, até quando vale, o que o aluno vê e o que fica no histórico. Eu decidi porque você pediu para seguir sem perguntar; discordou de alguma, diga o número.
- **Nada em aberto da revisão:** você respondeu as cinco perguntas e o prazo das cópias (30 dias) em 23/12/2026 (`docs/DECISIONS.md`, "Decisões do fundador de 23/12/2026"). Duas seguem com outras pessoas: os graus infantis mensais, com o mestre, e o novo aceite dos termos, com o advogado.
- **Apagar uma academia inteira**, quando um contrato terminar: a ferramenta existe desde 23/12/2026 (`docs/OPERATIONS.md`, seção 10). Falta o advogado dizer em quanto tempo e o que você guarda. Ficam o nome da academia e as faturas dela com a BeltFlow.
