// Política de privacidade da BeltFlow (Sprint 21d), em rascunho até o advogado devolver o texto dele.
// Regras: só descreve o que existe; entre colchetes, o que só o advogado ou o fundador sabem. Mudou o texto,
// muda a versão (tests/unit/legal-texts.test.ts). O aluno e o responsável têm os termos do portal
// (src/components/portal/terms.ts), e o site de cada academia, o aviso dele (src/components/site/legal.ts).

export const COMPANY_PRIVACY_VERSION = "2026-12-beltflow-rascunho-1";

export const COMPANY_PRIVACY: readonly { title: string; paragraphs: readonly string[] }[] = [
  {
    title: "Quem somos",
    paragraphs: [
      "A BeltFlow é um sistema de gestão para academias de Jiu-Jitsu. Quem responde por ela é [nome ou razão social], [CPF ou CNPJ], com endereço em [endereço].",
    ],
  },
  {
    title: "Quem só visita a página inicial",
    paragraphs: [
      "A página inicial e esta página não pedem nem guardam dado nenhum seu. Não há formulário, propaganda, contagem de visitas nem programa de outra empresa.",
      "O botão Quero conhecer, quando aparece, só abre o seu WhatsApp com uma mensagem escrita, e nada é enviado sem você tocar em enviar. Se você enviar, recebemos o seu número, o nome do seu perfil e o que escreveu, e usamos isso para responder. A conversa fica no WhatsApp, que tem a política dele, e nós a guardamos por [prazo].",
    ],
  },
  {
    title: "Registros técnicos",
    paragraphs: [
      "Como em qualquer site, o serviço que hospeda a BeltFlow pode registrar o endereço IP, o navegador, a página aberta e a hora. Esses registros servem para manter o sistema no ar, achar erros e evitar abuso. Eles ficam guardados por [prazo].",
    ],
  },
  {
    title: "Quem tem conta",
    paragraphs: [
      "Para entrar no sistema, a pessoa cria uma conta com nome, e-mail e senha. A senha fica guardada como um código embaralhado: nem a nossa equipe consegue ler.",
      "Quem entra recebe cookies, pequenos arquivos no navegador, que só servem para manter a pessoa conectada. Quem escolhe as cores do app tem essa escolha guardada no aparelho.",
      "Da academia que é nossa cliente, guardamos o nome, o contato, o plano e os pagamentos feitos à BeltFlow, para prestar o serviço e cobrar por ele.",
    ],
  },
  {
    title: "Dados dos alunos e dos responsáveis",
    paragraphs: [
      "Quem decide o que fazer com os dados dos alunos, dos responsáveis e das turmas é a academia: na Lei Geral de Proteção de Dados (LGPD), ela é a controladora. A BeltFlow guarda esses dados em nome dela e só faz o que ela pede: é a operadora. [Confirmar com o advogado.]",
      "Uma academia não vê os dados da outra. A BeltFlow não vende dados.",
      "É aluno ou responsável e quer ver, corrigir ou apagar os seus dados? Fale primeiro com a sua academia.",
    ],
  },
  {
    title: "Onde os dados ficam",
    paragraphs: [
      "Usamos empresas de hospedagem, de banco de dados e de envio de e-mail para o sistema funcionar. Elas só tratam os dados para isso. [Lista das empresas e dos países, a confirmar.]",
    ],
  },
  {
    title: "Os seus direitos e o contato",
    paragraphs: [
      "Você pode perguntar que dados temos sobre você, pedir uma cópia, corrigir ou apagar. Escreva para [e-mail de privacidade], aos cuidados de [nome do encarregado]. A resposta sai em até [prazo].",
      "Você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).",
    ],
  },
];
