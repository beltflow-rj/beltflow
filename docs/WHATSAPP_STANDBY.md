# WhatsApp automático (em stand-by)

> **Parado a pedido do fundador em 24/12/2026** ("estou resolvendo isso, deixa a ideia em stand by"). Nada foi construído nem contratado. Ele disse que está cuidando do assunto. Este arquivo guarda a pesquisa do dia, para retomar sem começar do zero. Preços e regras mudam: confira de novo antes de decidir.

## A ideia dele
Mandar sozinho, pelo WhatsApp: recados da academia, "sua mensalidade vence em 2 dias" e "sua mensalidade está atrasada". Primeiro pensou na Evolution API, com um chip nosso. Depois perguntou por uma empresa que alugue número por mês, com risco baixo de bloqueio.

## Os caminhos
Conta para uma academia de 100 alunos, só mensalidade: 140 mensagens por mês (100 lembretes e 40 avisos de atraso).

| Caminho | Por academia, por mês | Risco de bloqueio | O que pede |
|---|---|---|---|
| **API oficial, com o número que a academia já usa** (a Meta chama de coexistência) | cerca de R$ 5 | Baixo. A Meta avisa, limita por etapas, e dá para recorrer | A BeltFlow aprovada pela Meta como Tech Provider; a academia no WhatsApp **Business** |
| **API oficial, com número alugado** (ex.: Salvy, R$ 29,90 por número, sem fidelidade; preço não conferido, veja as fontes) | cerca de R$ 35 | Baixo | O mesmo cadastro na Meta. As respostas caem no nosso sistema |
| **Parceiro oficial pronto** (ex.: 360dialog, € 49 por número; no plano para plataformas, € 250 com 5 números e € 49 do sexto em diante) | mais de R$ 295 | Baixo | Contrato com o parceiro. Mais 4% se pagar com cartão |
| **Evolution por QR code** | servidor de R$ 50 a R$ 106, para várias academias | **Alto**: fere os termos do WhatsApp em qualquer volume | Servidor ligado sempre, e o número pode cair |

**Um chip da BeltFlow para todas as academias não serve:** se bloquear, todas param juntas; o aluno não conhece o número; e as respostas de todas caem em nós.

## Preço oficial (Meta, Brasil, em vigor desde 01/10/2026; a tabela de 01/01/2027 repete)
Por mensagem entregue, sem impostos: utilidade R$ 0,035, serviço R$ 0,035 (as primeiras 1.000 por número e mês são grátis) e marketing R$ 0,3217. A Meta não cobra mensalidade.

- **Lembrete de vencimento** é utilidade: está entre os exemplos da própria Meta.
- **Recado de texto livre** tende a cair em marketing, cerca de 9 vezes mais caro. Por isso o recado fica no Mural, e o mestre cola uma vez no grupo.

## Regras que pesam
- **Autorização de quem recebe** é obrigatória no WhatsApp, com o nome da academia. Vale no papel da matrícula.
- **"Cobrança de dívidas" é proibida** na política da Meta. Lembrar a própria mensalidade parece permitido, mas isso não está escrito. Confirmar por escrito antes de ligar o aviso de atraso.
- **Modelo aprovado** para toda mensagem que não responde ao aluno. A análise leva até 24 horas.
- **Limite:** 250 pessoas diferentes por 24 horas em cada empresa, e 2.000 depois de verificada (até 14 dias úteis).
- **Coexistência:** a academia perde as listas de transmissão e o WhatsApp para Windows naquele número. Se o celular ficar cerca de 14 dias sem uso, a conexão cai.
- **Menor de idade:** só o responsável recebe, e é ele quem autoriza.
- **Lei (para o advogado):** o CDC proíbe expor e constranger; nunca cobrar em grupo. As leis estaduais de horário variam. Dias úteis, das 9h às 18h, cabe em todas as que foram lidas. No Paraná, cobrança digital pede autorização expressa.
- **Evolution, em 24/12/2026:** as versões disponíveis tinham falhas de segurança publicadas, e mudanças do WhatsApp derrubaram conexões por dias mais de uma vez no ano.

## O que hoje impede, e teria de mudar
- **D-S8-4** (20/12/2026): nenhuma mensagem sai sem a pessoa apertar enviar. `docs/OUTCOMES.md` e `docs/PRD.md` dizem o mesmo.
- **Textos que prometem que nada sai sozinho:** a tela Ações → Prazos e mensagens, a ficha do interessado, a tela Novo recado (`src/app/app/[academySlug]/announcements/new/page.tsx`, "O BeltFlow não manda mensagem"), o guia do financeiro, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/legal/DATA_INVENTORY.md` (4.10, 4.10d, 4.10g e 4.14) e `docs/legal/lawyer/build.mjs`. Mudam no mesmo PR que ligar o envio, nunca antes.
- **Termo do piloto:** autorizar o envio em nome da academia e nomear o provedor. O pacote do advogado ainda não saiu: é mais barato incluir a pergunta antes.

## Desenho pensado
1. **O banco decide quem recebe na hora de enviar.** A fila guarda só quem e sobre o quê; nome, telefone e valor são lidos no último instante. Assim, pagamento, "pare" e suspensão valem até o envio.
2. **Nunca duas vezes:** uma chave por mensalidade e tipo. Sem resposta do provedor, não repete sozinho.
3. **Provedor trocável,** com um de mentira para os testes.
4. **Três modos por tipo:** desligado (como nasce), com um toque do mestre, e sozinho.
5. **Uma mensagem por responsável:** irmãos vêm juntos.
6. **Entrega em quatro partes:** (1) lembretes do dia com o envio manual, sem provedor; (2) o motor, com provedor de mentira; (3) o provedor escolhido; (4) recado do Mural. As partes 1 e 2 não dependem da escolha.

## Para retomar, falta saber
1. **Do fundador:** qual caminho, e se a BeltFlow tem CNPJ (a Meta verifica a empresa).
2. **Do fundador:** o atraso sai sozinho ou com um toque por dia? Recomendação: um toque durante o piloto, para não cobrar quem pagou ontem e ainda não foi lançado.
3. **Do fundador:** quem paga as mensagens, a academia com o próprio cartão ou a BeltFlow?
4. **Do advogado:** três perguntas, no fim de `docs/research/WHATSAPP_24_12_2026.md` ("Perguntas"): se a ciência do cadastro basta ou se cada pessoa precisa autorizar; se a regra do Rio sobre o horário das ligações de cobrança vale para mensagem; e se o lembrete é "documento de cobrança" do CDC, que leva nome, endereço e CPF ou CNPJ da academia.
5. **Da empresa do número:** em nome de quem fica a linha, e se dá para levar o número embora. O site principal da Salvy não abriu na pesquisa.

## Fontes principais (lidas em 24/12/2026)
**Tudo, com a conferência de cada afirmação:** `docs/research/WHATSAPP_24_12_2026.md` (256 afirmações, 250 confirmadas por um segundo leitor; as outras 6 levam a correção). **Menos o número alugado:** ele e o preço dele não estão nessa pesquisa nem passaram pela conferência. A única fonte é o último link desta lista, e os dois pedem pesquisa nova quando o fundador retomar.

- Preços: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- Categorias: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization
- Coexistência: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- Limites: https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits
- Punições: https://developers.facebook.com/documentation/business-messaging/whatsapp/policy-enforcement
- Política de mensagens: https://whatsappbusiness.com/pt-br/policy/
- Número alugado: https://conteudo.salvy.com.br/calculadora-whatsapp-business
