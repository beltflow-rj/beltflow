// Política de privacidade da BeltFlow (Sprint 21d), em rascunho até o advogado devolver o texto dele.
// Regras: só descreve o que existe (docs/legal/DATA_INVENTORY.md); entre colchetes, o que só o advogado ou o
// fundador sabem. Mudou o texto, muda a versão (tests/unit/legal-texts.test.ts). O aluno e o responsável têm os
// termos do portal (src/components/portal/terms.ts), e o site de cada academia, o aviso dele
// (src/components/site/legal.ts).
//
// Sem imports: o scripts/cloud-preflight.mjs lê este arquivo direto no Node.

export const COMPANY_PRIVACY_VERSION = "2026-12-beltflow-rascunho-2";

export type PrivacySection = {
  title: string;
  paragraphs: readonly string[];
  items?: readonly string[];
};

export const COMPANY_PRIVACY: readonly PrivacySection[] = [
  {
    title: "Quem somos",
    paragraphs: [
      "A BeltFlow é um sistema de gestão para academias de Jiu-Jitsu. Quem responde por ela é [nome ou razão social], [CPF ou CNPJ], com endereço em [endereço].",
    ],
  },
  {
    title: "Quem só visita a página inicial",
    paragraphs: [
      "Na página inicial e nesta, não pedimos dados nem usamos cookies. A hospedagem pode registrar o endereço de internet (IP). Não há formulário, propaganda nem contagem de visitas.",
      "O botão Quero conhecer só abre o seu WhatsApp com uma mensagem escrita. Nada é enviado sem você tocar em enviar. Se você enviar, recebemos o seu número, o nome do seu perfil e o que escreveu, e usamos isso para responder. A conversa fica no WhatsApp, que tem a política dele, e nós a guardamos por [prazo].",
    ],
  },
  {
    title: "Quem pede aula no site de uma academia",
    paragraphs: [
      "Algumas academias têm um site feito com a BeltFlow, com um pedido de aula experimental. A responsável por esse pedido é a academia, e o site dela tem o próprio aviso de privacidade. A BeltFlow guarda o pedido em nome da academia.",
    ],
  },
  {
    title: "Quem tem conta",
    paragraphs: [
      "Para entrar no sistema, a pessoa cria uma conta com nome, e-mail e senha. A senha fica guardada como um código embaralhado: nem a nossa equipe consegue ler.",
      "Da academia que é nossa cliente, guardamos o nome, o contato, o plano, os pagamentos feitos à BeltFlow e as mensagens que a equipe dela manda no Fale com a BeltFlow. Usamos isso para prestar o serviço e cobrar por ele.",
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
    title: "O que fica guardado no seu navegador",
    paragraphs: ["Só quem entra na conta tem alguma destas coisas no aparelho:"],
    items: [
      "Cookies que mantêm a pessoa conectada, com o e-mail e o nome dela. Sair apaga. Sem Sair, duram até 400 dias.",
      "A escolha das cores do app, por um ano.",
      "Na aba do professor, as marcações da chamada que ainda não foram enviadas, com o nome do aluno avulso quando há um. Até 12 horas.",
      "Na aba de quem registra vários pagamentos, o que estava marcado, só em códigos. Até 12 horas.",
      "Quais conversas do WhatsApp a equipe abriu pelo app, só em códigos, para não avisar a mesma pessoa duas vezes. Até 24 horas, ou até fechar a aba.",
      "De quem liga os avisos, o endereço do aparelho no serviço de avisos e a conta a que ele pertence. De quem recusa, a marca de Agora não.",
      "O código do aluno e a data do último recado aberto no portal.",
      "No aplicativo instalado, o nome e o ícone da academia e a tela Sem internet, sem dado de ninguém.",
    ],
  },
  {
    title: "Avisos no celular e e-mails",
    paragraphs: [
      "Quem liga os avisos os recebe pelo serviço do próprio aparelho ou navegador: Apple, Google, Mozilla ou Microsoft. O aviso vai embaralhado. O serviço sabe que a BeltFlow mandou um aviso àquele aparelho e a que horas, mas não lê o que ele diz.",
      "Mandamos e-mail para confirmar a conta e trocar a senha. Alguns avisos também podem ir por e-mail, e cada um traz como parar de receber.",
    ],
  },
  {
    title: "Registros técnicos e erros",
    paragraphs: [
      "A hospedagem e o banco de dados fazem registros por conta própria. Eles podem trazer o endereço de internet (IP), o navegador, a hora e a página aberta, com o nome que a pessoa escreveu numa busca do app. Quando alguém entra na conta, trazem também o e-mail. Quando alguém abre uma foto, dizem qual arquivo foi aberto. Servem para manter o sistema no ar, achar erros e evitar abuso, e ficam guardados por [prazo].",
      "Quando o sistema dá erro, a nossa equipe pode receber um e-mail com a academia, a tela, o tipo e o código do erro, sem dado de aluno.",
    ],
  },
  {
    title: "Onde os dados ficam",
    paragraphs: [
      "Estas empresas trabalham para o sistema funcionar e só tratam os dados para isso. [Países, contratos e envio de dados para fora do Brasil: confirmar com o advogado.]",
    ],
    items: [
      "Vercel: hospedagem do app.",
      "Supabase: banco de dados, contas e arquivos, como as fotos.",
      "Resend: envio dos e-mails, com registros guardados nos Estados Unidos.",
      "Google Drive: só no começo, se a academia mandar a planilha e as fotos dos alunos para a nossa equipe cadastrar. A pasta é aberta só para o dono da academia, e tudo é apagado 7 dias depois que ele confere.",
      "Apple, Google, Mozilla e Microsoft: entrega dos avisos no celular.",
    ],
  },
  {
    title: "Cópias de segurança",
    paragraphs: [
      "O serviço de banco de dados faz uma cópia por dia e a guarda por [prazo]. Guardamos também uma cópia dos dados e das fotos num computador da BeltFlow, por 30 dias. O que é apagado do sistema continua nas cópias até elas vencerem. Elas só servem para recuperar o sistema depois de uma falha.",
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

/** Ainda é rascunho: há colchete por preencher, ou a versão diz que é. */
export function isPrivacyDraft(
  sections: readonly PrivacySection[] = COMPANY_PRIVACY,
  version: string = COMPANY_PRIVACY_VERSION,
): boolean {
  const text = sections.flatMap((s) => [s.title, ...s.paragraphs, ...(s.items ?? [])]).join(" ");
  return text.includes("[") || version.includes("rascunho");
}
