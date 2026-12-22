# Lista do fundador: o que só você pode fazer para o piloto começar

> Escrita em 22/12/2026. É o que depende das suas contas, do seu cartão ou da sua assinatura. Os passos do dia da subida, na ordem, estão em `docs/CLOUD_RUNBOOK.md`; aqui está o que precisa andar **antes** dele.
> Preços conferidos nas páginas oficiais em 22/12/2026. Confirme na hora de assinar.

## Em ordem de urgência

| # | O quê | Por que agora | Quanto custa | Pronto quando |
|---|---|---|---|---|
| 1 | **Domínio** da BeltFlow (registro.br ou outro) e o acesso ao DNS dele | Sem domínio não sai e-mail de cadastro nem de senha, e a verificação pode levar dias | Cerca de R$ 40 por ano no `.com.br` (a página que li é antiga; confira) | Você consegue criar um registro no DNS |
| 2 | **Resend:** conta da BeltFlow e o domínio verificado, de preferência um subdomínio só para envio | Depende do item 1 | Gratuito até 100 e-mails por dia. No mês dos convites do portal, o Pro: US$ 20 | O Resend mostra o domínio como verificado |
| 3 | **Advogado:** `docs/legal/DATA_INVENTORY.md`, os textos do portal, a ciência do cadastro, o aviso do site e o rascunho do termo do piloto (`docs/legal/PILOT_TERMS_DRAFT.md`) | É o que mais demora e não depende de mim | Honorários | O ok dele, ou o risco aceito por você, por escrito |
| 4 | **Conversa com o mestre:** a data do primeiro dia, a planilha de alunos, as regras de graduação dele, os números de hoje (frequência, inadimplência, matrículas, horas de administração) e qual celular ele e os professores usam no tatame (iPhone precisa do iOS 16.4 ou mais novo) | Sem os números de antes não dá para mostrar o resultado depois | Nada | A planilha está com você e os números, anotados |
| 5 | **Data da subida**, uma semana antes do primeiro dia, com 3 a 4 horas livres | Tudo o que é da nuvem se encaixa nela | Nada | Data marcada |
| 6 | **Supabase:** duas organizações da BeltFlow, uma Pro com o `beltflow-prod` e uma Free com o `beltflow-dev` | Pode ser na semana da subida | US$ 25 por mês a Pro; a Free pausa sozinha depois de uma semana sem uso | Os dois projetos em São Paulo |
| 7 | **Vercel Pro** | Os termos da Vercel só permitem o plano gratuito para uso pessoal ou não comercial | US$ 20 por mês por pessoa que publica | O plano aparece como Pro |
| 8 | **GitHub:** repositório privado e o plano que permite proteger as branches | Antes de entrar dado de aluno | O preço do GitHub Pro aparece na hora de assinar; não o achei na página oficial | O repositório aparece como "Private" |

**Total por mês, fora domínio e GitHub:** cerca de US$ 45, ou US$ 65 no mês dos convites.

## O que decidir comigo

- **O "pode" para enviar** o trabalho desta noite ao GitHub, abrir os PRs e integrar no `develop`. Nada foi enviado.
- **As decisões tomadas sem você**, em `docs/DECISIONS.md` (revisão geral antes do piloto e Sprint 10d). Se alguma não servir, eu mudo.
- **Sete perguntas que a revisão deixou para você** (`docs/DECISIONS.md`, P1 a P7). Nenhuma trava o piloto. Diga só as que quer mudar; nas outras, vale a minha sugestão:
  1. **Termos para a equipe.** Professor e recepção criam conta sem ver termo nenhum. Sugestão: em papel no piloto; o aceite na tela do convite, quando o advogado mandar o texto.
  2. **Desfazer uma importação inteira.** Não existe. Sugestão: importar três alunos primeiro, conferir, e fazer o "desfazer" depois do piloto.
  3. **Nome que assina o certificado.** Fica como era no dia da graduação, regra que você aprovou. Corrigir a ficha do professor não muda os antigos. Sugestão: passar a usar o nome atual, com a faixa e o grau do dia.
  4. **Sistema mensal de graus infantis**, o terceiro que a IBJJF sugere. Sugestão: perguntar ao mestre se ele usa.
  5. **Novo aceite quando os termos do portal mudarem.** Sugestão: decidir com o advogado.
  6. **Campeonatos, avisos e histórico na exportação.** Hoje a tela diz que não vão. Sugestão: depois do piloto, se a academia pedir.
  7. **Tirar a foto de um aluno com a academia suspensa.** Hoje é recusado, e pode ser um pedido do responsável. Sugestão: aceitar só a remoção. É uma mudança pequena.
- **Prazo das cópias de segurança** no seu computador: propus 30 dias. O disco dele é cifrado (BitLocker)? O advogado vai perguntar.
- **Apagar uma academia inteira**, quando um contrato terminar: ainda não existe ferramenta para isso. Sugestão: fazer depois do piloto. Se o piloto acabar antes, faço com você, passo a passo, com uma cópia antes.
- **Legenda do carrossel de 23/12:** a frase "Foi ouvindo um mestre falar dessas perguntas que a BeltFlow começou" é verdade? Se não, há uma versão neutra.
