# Sprint 20a: o aplicativo da academia

> 26/12/2026. Plano em `docs/sprints/SPRINT_20_PLAN.md`, contrato com as fontes em `docs/sprints/sprint-20/CONTRACT.md`. Uma migration, `20270101002700`. **As escolhas A10 a A17 esperam a confirmação do fundador** (`docs/DECISIONS.md`). As partes 20b (notificações) e 20c (recado) não foram feitas.

## O que entrou
- **Um aplicativo por academia,** instalado pelo navegador, com o nome, o ícone e a cor dela. Sem aparência própria, vale a da BeltFlow, com tudo igual.
- **Plataforma, coluna Aplicativo:** o pedido de material pronto para copiar, o que falta, nome curto, cor, logo e a prévia dos arquivos de verdade, no redondo e no quadrado, no claro e no escuro. Trocar a cor refaz os ícones sem pedir o logo de novo.
- **O dono aprova** em Alunos, Convidar para o portal, Aplicativo da academia. A versão publicada vale até ele aprovar a nova.
- **O mestre divulga** no mesmo lugar: link, mensagem para o grupo, WhatsApp, QR Code, folha A4 e o link da equipe.
- **"Baixe o aplicativo":** a página pública reconhece iPhone, Android, computador e quem abriu dentro do Instagram ou parecido. Vale para academia sem site.
- **Pelo ícone,** a equipe abre no painel, o aluno e o responsável no portal, e quem é os dois escolhe.
- **"Sem internet":** tela própria no aplicativo instalado (no Android e no computador, também nas abas do mesmo navegador, depois de instalar). Nada fica guardado no aparelho, e as gravações da chamada não passam por ela.
- **"Feito com BeltFlow"** no rodapé do portal e nas páginas do aplicativo.

Capturas em `docs/sprints/sprint-20/`.

## Os limites, ditos de frente
- **No Android há dois links,** o do aluno e o da equipe. Um só impediria a segunda academia no mesmo celular (contrato, seção 3). No do aluno, a tela de entrar e a conta mostram uma barra fina com o endereço.
- **Dois endereços que começam igual** (`gb` e `gb-centro`) se cruzam no Android.
- **No iPhone, o link do e-mail abre no Safari,** e o aplicativo pede e-mail e senha uma vez. A página avisa.
- **Trocar o ícone** não muda em todo celular que já instalou.

## Provas
Em 26/12/2026, num Supabase só desta frente (portas 573xx) e em cópias do banco:

| Prova | Resultado |
|---|---|
| Banco (pgTAP) | 73 arquivos, 5.023 asserções, sem falha. O `78_academy_app.sql` tem 66, com o dono, o administrador, o professor e o financeiro recusados, e o dono de outra academia também |
| Sabotagens | 28 novas (S1400 a S1427), todas pegas. As 1.264 do projeto ainda se aplicam |
| Roteiros de produção | Conferidos. O de apagar aluno passou a tratar o nome do aplicativo como o da academia |
| Unitários | 287 arquivos, 7.647 testes, sem falha (4 pulados, de antes) |
| Tipos, lint, formato e build | Sem erro (um aviso antigo do lint) |
| Navegador, a parte nova | 18 no Chromium (computador e celular) e 7 no motor do Safari. Lá, dois não valem: a rede cortada e o PDF da folha |
| Navegador, o que podia piorar | 245 passaram e 1 falhou: `roll-offline`, "o celular se diz conectado, mas está sem internet", no computador, enquanto os testes do banco corriam na mesma máquina. **Repetido 10 vezes, passou 10.** A causa não foi provada; a tela "Sem internet" não é ligada nesse teste |
| QR Code | Cada tamanho (versões 1 a 10) lido de volta por outro programa (OpenCV), letra por letra |
| Telas | Olhadas em 390 e 320 px, no Claro e no Escuro. Consertado: "Computador" saía da faixa em 320 px |

A página pública é sempre Clara, como o site. O Escuro foi visto nas telas do dono.

## Depois da revisão independente (26/12/2026)
**Consultas ao banco por toque,** contadas entre o app e o Supabase local, com a conta do dono:

| Toque | Antes | Agora | No iPhone, agora |
|---|---|---|---|
| Abrir o painel | 59 | 41 | 42 |
| Ir para Alunos | 25 | **5** | **5** |
| Ir para Financeiro | 17 | 10 | 10 |
| Ir para Turmas | 11 | 4 | 4 |

O Next monta os metadados a cada link que aparece na tela. Agora eles só têm endereços fixos: `/a/<slug>/aplicativo/manifest` e `/a/<slug>/aplicativo/icone` perguntam ao banco quando o celular os pede. O nome debaixo do ícone é lido uma vez por página aberta, e só no navegador da Apple.

- **Dentro de outro aplicativo,** a página distingue iPhone, iPad e Android, também sem JavaScript.
- **Conta que não é da academia do ícone:** tela própria, só com o nome público.
- **Voltar ao ícone da BeltFlow** apaga os arquivos. Para voltar atrás, o logo é enviado de novo.
- **Desligar o service worker:** `docs/OPERATIONS.md`, seção 12, com `scripts/sw-off.js` pronto.
- **A tela "Sem internet"** também aparece nas abas comuns do Android e do computador de quem instalou (A14).

## Só o aparelho de verdade prova
`docs/sprints/sprint-20/PHONE_TEST.md`: instalar de fato, o ícone na tela, duas academias lado a lado, a barra de endereço do Android, o link de e-mail no iPhone e a chamada em modo avião.

## Antes de publicar
- Aplicar a migration no banco de teste (com o "pode" do fundador) **antes** do app: sem ela, as páginas continuam abrindo com o ícone da BeltFlow, mas a página do aplicativo dá erro.
- **Junção com a Sprint 19:** ela não cita `public_app`. Se alguma migration de número maior que 2700 tirar as funções do `anon` em massa, devolve as duas. A `erase_academy` é trocada no corpo em vigor e aceita as tabelas da 19.
- `CLAUDE.md` precisa dizer que o `anon` agora executa `public_site` **e** `public_app` (não alterado aqui, como pedido).
- A cobrança única de R$ 100 (4c) está descrita no contrato, seção 7, e não foi construída.
