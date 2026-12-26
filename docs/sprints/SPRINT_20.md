# Sprint 20a: o aplicativo da academia

> 26/12/2026. Plano em `docs/sprints/SPRINT_20_PLAN.md`, contrato com as fontes em `docs/sprints/sprint-20/CONTRACT.md`. Uma migration, `20270101002700`. **As escolhas A10 a A17 esperam a confirmação do fundador** (`docs/DECISIONS.md`). As partes 20b (notificações) e 20c (recado) não foram feitas.

## O que entrou
- **Um aplicativo por academia,** instalado pelo navegador, com o nome, o ícone e a cor dela. Sem aparência própria, vale a da BeltFlow, com tudo igual.
- **Plataforma, coluna Aplicativo:** o pedido de material pronto para copiar, o que falta, nome curto, cor, logo e a prévia dos arquivos de verdade, no redondo e no quadrado, no claro e no escuro. Trocar a cor refaz os ícones sem pedir o logo de novo.
- **O dono aprova** em Alunos, Convidar para o portal, Aplicativo da academia. A versão publicada vale até ele aprovar a nova.
- **O mestre divulga** no mesmo lugar: link, mensagem para o grupo, WhatsApp, QR Code, folha A4 e o link da equipe.
- **"Baixe o aplicativo":** a página pública reconhece iPhone, Android, computador e quem abriu dentro do Instagram ou parecido. Vale para academia sem site.
- **Pelo ícone,** a equipe abre no painel, o aluno e o responsável no portal, e quem é os dois escolhe.
- **"Sem internet":** tela própria no aplicativo instalado. Nada fica guardado no aparelho, e as gravações da chamada não passam por ela.
- **"Feito com BeltFlow"** no rodapé do portal e nas páginas do aplicativo.

Capturas em `docs/sprints/sprint-20/`.

## Os limites, ditos de frente
- **No Android há dois links,** o do aluno e o da equipe. Um só impediria a segunda academia no mesmo celular (contrato, seção 3). No do aluno, a tela de entrar e a conta mostram uma barra fina com o endereço.
- **Dois endereços que começam igual** (`gb` e `gb-centro`) se cruzam no Android.
- **No iPhone, o link do e-mail abre no Safari,** e o aplicativo pede e-mail e senha uma vez. A página avisa.
- **Trocar o ícone** não muda em todo celular que já instalou.

## Provas
PROVAS_AQUI

## Só o aparelho de verdade prova
`docs/sprints/sprint-20/PHONE_TEST.md`: instalar de fato, o ícone na tela, duas academias lado a lado, a barra de endereço do Android, o link de e-mail no iPhone e a chamada em modo avião.

## Antes de publicar
- Aplicar a migration no banco de teste (com o "pode" do fundador) **antes** do app: sem ela, as páginas continuam abrindo com o ícone da BeltFlow, mas a página do aplicativo dá erro.
- **Junção com a Sprint 19:** ela não cita `public_app`. Se alguma migration de número maior que 2700 tirar as funções do `anon` em massa, devolve as duas. A `erase_academy` é trocada no corpo em vigor e aceita as tabelas da 19.
- `CLAUDE.md` precisa dizer que o `anon` agora executa `public_site` **e** `public_app` (não alterado aqui, como pedido).
- A cobrança única de R$ 100 (4c) está descrita no contrato, seção 7, e não foi construída.
