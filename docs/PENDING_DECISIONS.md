# Decisões para o fundador confirmar (lista única)

> **Respondida em 21/12/2026: "Confirmo todas".** As seções B e C estão confirmadas como estão, e as recomendações da seção A foram aceitas. A1, A5, A6 e A7 mudam o app e entram numa rodada pequena antes do piloto, com plano próprio. A seção D continua com o fundador. Registro em `docs/DECISIONS.md`, "Confirmação geral do fundador (21/12/2026)".

> **Depois desta lista, há decisões novas para confirmar** (22/12/2026): R1 a R19 e as perguntas P1 a P7, em `docs/DECISIONS.md` ("Revisão geral antes do piloto"), e as da Sprint 10d (D-10d-1 a D-10d-9). O resumo do que depende de você está em `docs/FOUNDER_CHECKLIST.md`.

> Montada em 21/12/2026 a partir de `docs/DECISIONS.md` e dos relatórios das sprints. Reúne tudo o que foi decidido sem você, das Sprints 02 a 10a, mais as perguntas que ainda estão abertas.
>
> **Como responder:** diga só os números que você quer mudar, por exemplo "muda o 3 e o 12". Tudo que você não citar fica confirmado como está. O detalhe de cada item continua em `docs/DECISIONS.md`.

## A. Perguntas abertas (ainda sem decisão)

Aqui não há escolha feita: o app segue o comportamento atual até você decidir.

| # | Pergunta | Hoje o app faz | Minha recomendação |
|---|---|---|---|
| A1 | **Matrícula com data retroativa** (Sprint 03). A matrícula sempre começa hoje. Por isso, a chamada de um dia anterior de uma turma recém-cadastrada fica vazia. | Só hoje | **Permitir até 30 dias para trás**, só para dono e admin. Ajuda no primeiro mês do piloto, quando o mestre vai lançar as aulas da semana. Pede uma migration pequena. |
| A2 | **Prazo do token de acesso depois do "Sair"** (SEC2-04). Uma cópia do cookie ainda vale até 1 hora. | 1 hora, cookies HttpOnly | **Decidir na 10b**, ao criar o Supabase de produção: 15 a 30 minutos. |
| A3 | **Conteúdo extra no site da academia** (07b): "aula experimental gratuita?", "o que levar", foto do tatame e filiação. | Fica para depois do piloto | **Depois do piloto**, como está. |
| A4 | **Turnstile no formulário do site** (07b), caso apareça spam com muitos IPs. | Só limites por IP | **Só se aparecer spam no piloto.** |
| A5 | **Beltinho duas vezes no Início do portal** (07a). O manual pede uma vez por tela. | Duas (Faixa e Guarda) | **Deixar uma só**, a da Faixa. |
| A6 | **Registrar pagamento a partir da Visão geral do financeiro** passou de 4 para 5 toques (08a). | 5 toques (3 pelo Financeiro) | **Pôr um atalho "Mensalidades" no cartão de destaque**, voltando a 4 toques. |
| A7 | **Botões de 40 px da Sprint 02** | Ficam em 40 px | **Padronizar tudo em 44 px** numa rodada pequena antes do piloto. |

## B. Decisões que mudam o que o mestre e a equipe veem

| # | Sprint | O que foi decidido | Por quê | Se você disser não |
|---|---|---|---|---|
| 1 | 10a | **Na planilha, só mãe, pai e responsável legal contam como responsável legal.** Com avô, avó ou "outro", o menor entra inativo, e a prévia explica. | A D-S2-4 exige responsável legal para menor ativo. | Avô e avó também contariam como legais. Aí a conferência fica com a academia. |
| 2 | 10a | **"Fale com a BeltFlow" é respondido por e-mail**, fora do app. A equipe vê o e-mail de acesso de quem mandou. | Não exige caixa de entrada nem notificação no app. | Resposta dentro do app, numa sprint própria. |
| 3 | 10a | **Exportação aceita até cerca de 300 mil presenças.** Acima disso, a tela pede para falar com a BeltFlow. | Uma academia grande leva anos para chegar lá. | Exportar por partes antes do piloto. |
| 4 | 09a | **Teste vencido conta como "Em dia"** e entra na receita contratada. | Quem passou do teste está pagando. | Criar uma situação "Teste vencido" à parte. |
| 5 | 09a | **Fatura gerada depois do dia de vencimento vence em hoje + 7 dias.** | Ninguém recebe uma fatura já atrasada. | Vencer no dia normal, mesmo no passado. |
| 6 | 09a | **O vencimento padrão é o dia seguinte ao fim do teste** (até o dia 28). | O cliente paga no aniversário da assinatura. | Um dia fixo para todas, por exemplo o dia 10. |
| 7 | 09a | **Todos os planos incluem todos os recursos**, e o Elite soma o suporte prioritário. A tela diz isso. | Nada está bloqueado por plano ainda. | Bloquear recursos por plano, numa sprint própria. |
| 8 | 09a | **Academia suspensa não aceita membro novo na equipe**, mas os pedidos de LGPD continuam. | Suspensa é só leitura, e a LGPD não pode parar. | Deixar aceitar convite também. |
| 9 | 09a | **Reativar volta para a situação de antes** (piloto, teste ou em dia). | Não perde o teste nem o piloto. | Reativar sempre como "em dia". |
| 10 | 08a | **"Não quer mensagens" esconde o WhatsApp e o "Ligar".** | Respeita o pedido por completo. | Esconder só o WhatsApp. |
| 11 | 08a | **Prontos para avaliação aparecem no dia seguinte** em produção, porque o cálculo roda de madrugada. | Esse cálculo é pesado demais para cada página. | Calcular na hora, com a página mais lenta. |
| 12 | 08b | **Categoria de peso sem unidade ("-76") é aceita**; com kg ou lb é recusada. | É o nome oficial da categoria no regulamento. | Recusar números também. |
| 13 | 08b | **Faixa e divisão de idade da inscrição são declaradas**, não conferidas com o cadastro. | Quem manda é o regulamento de cada evento. | Conferir com o cadastro e avisar. |
| 14 | 07a | **Quem criou o convite do portal não pode aceitá-lo.** Um dono que é pai precisa ser convidado pelo admin. | Fecha um caminho de fraude achado na revisão. | Permitir, e perde essa defesa. |
| 15 | 07a | **Trocar o e-mail do cadastro desliga a conta do portal na hora.** A pessoa precisa de convite novo. | A conta antiga não volta a ver o filho. | Manter a conta ligada. |
| 16 | 06b | **No histórico, nomes de pessoas aparecem como "Nome: alterado"**, sem o antes e o depois. | Não guarda nome antigo de menor no log. | Mostrar o antes e o depois. |
| 17 | 06b | **A equipe da plataforma aparece como "Equipe BeltFlow"**, sem o nome da pessoa. | O dono não precisa saber quem da BeltFlow mexeu. | Mostrar o nome. |
| 18 | 06a | **Modelos de certificado (D-S6-3):** 3 layouts. O dono edita título, texto com campos, linha de equipe, até 2 assinaturas extras, cor e logo, com prévia. A assinatura principal é sempre a de quem aprovou. | É a interpretação da sua decisão de 19/12. | Mais liberdade agora, mas os modelos totalmente personalizáveis dependem dos seus exemplos. |
| 19 | 06a | **Desligar "certificado nos graus" não some com os já emitidos.** | Um documento emitido não desaparece. | Esconder os já emitidos. |
| 20 | 06a | **Professor que também é aluno não emite o próprio certificado.** O dono emite. | É a mesma regra de não aprovar a própria graduação. | Permitir. |
| 21 | 06a | **Nenhuma academia pode ser apagada**, só desativada. | O modelo do certificado é imutável. | Criar uma rotina de exclusão auditada quando precisar. |
| 22 | 05 | **Troca de plano no meio do mês:** o mês fica com o plano do dia 1, e o seguinte já vem com o novo. Se o antigo era bolsa, o mês da troca fica sem mensalidade. | A versão anterior podia cobrar o mesmo mês duas vezes. | Cobrar o mês com o plano novo. |
| 23 | 05 | **O financeiro vê só o percentual de frequência da academia**, sem contagens. | Segue a D-S3-10. | Mostrar as contagens também. |
| 24 | 05 | **No início, o card "Alunos" do painel substitui "Alunos ativos"** para dono, admin e financeiro. | É um card só, com a fonte e o período. | Manter os dois. |
| 25 | Inventário | **Foto de menor sem responsável legal:** desvincular o último responsável ou mudar a data para menor é recusado enquanto houver foto. Nada é apagado sozinho. | LGPD, art. 14, sem apagar nada por surpresa. | Apagar a foto automaticamente. |
| 26 | 04 | **Um botão "Avaliar" por aluno**, e a página de aprovação escolhe o passo. Na passagem aos 16 anos, só os destinos da passagem. | Menos escolhas erradas no tatame. | Um botão por passo. |
| 27 | 03 | **O status se chama "Afastados"** em todo o app. | Já era assim desde a Sprint 02. | Trocar por "Em licença". |
| 28 | 03 | **Dá para abrir a chamada antes de a aula começar**, com aviso. | O professor costuma abrir minutos antes. | Bloquear até alguns minutos antes. |
| 29 | 03 | **"Cancelar aula" continua oferecido com marcação não salva na tela.** O banco recusa se a marcação chegou. | O banco é a trava final. | Esconder o botão enquanto houver falha. |
| 30 | 03 | **A frequência arredonda para o inteiro mais próximo** (199 presenças e 1 falta dão 100%). | É a regra comum. | Arredondar para baixo: 100% só sem nenhuma falta. |
| 31 | Chamada | **As marcações vão por uma rota própria**, não por Server Action, e o "Tentar de novo" usa o mesmo número de sequência. | Uma marcação presa não trava as outras, e um reenvio não passa por cima de outro aparelho. *(Até a Sprint 16, isso só valia quando a primeira tentativa tinha chegado ao banco. Agora a marcação parada só sai sozinha se ninguém mudou aquele aluno: D-S16-3.)* | Voltar à Server Action e ao número novo no reenvio. |
| 32 | Design v2 | **Rótulo em caixa-alta só no cartão de destaque**, como você escolheu, apesar de o manual v3 desaconselhar. | É a sua escolha de 19/12. | Tirar a caixa-alta. |

## C. Confirmar em bloco (técnicas e de segurança)

São escolhas de implementação feitas pelo caminho mais seguro. Nenhuma muda o produto de forma que o mestre perceba. Recomendo confirmar todas de uma vez.

- **Sprint 02:** implementação e revisão de segurança, as duas tabelas em `docs/DECISIONS.md`.
- **Sprint 03:** banco, revisão adversarial, app e as três revisões do app.
- **Design v2:** contraste do laranja, menu, celular e tablet, saudação e tema escuro para depois.
- **07a:** as conferências de vínculo, os itens 14 e 15 acima e as respostas a quem é de outra academia.
- **07b:** quarentena do formulário, IP, tempo mínimo assinado, versão do aceite e as correções de UX.
- **08a e 08b:** os itens que não estão na seção B.
- **09a:** porta de leitura, guarda no Storage, fatura zerada, relógio de teste e formulários.
- **10a:** limite de corpo de 3 MB, janela fixa do limite de tentativas, CSP com `style-src 'unsafe-inline'`, app dinâmico, Zod `jitless` e a página "não encontrada" com HTTP 200.

## D. Fora do código (para você resolver)

- Entrevista com o mestre (D10): status, faixas, regra do menor e o baseline OaaS.
- Suas regras de graduação e os exemplos dos próximos modelos de certificado.
- Revisão jurídica: `docs/legal/DATA_INVENTORY.md`, textos provisórios do portal e o texto de ciência.
- Antes do piloto: tornar o repositório privado (D11), ligar a proteção de branches e marcar a data da 10b.
- Instagram: foto, resposta do direct e as duas frases de LGPD.
- INPI, domínio e orçamento dos planos pagos (D8).
