// Textos provisórios do site público da academia (Sprint 07b, D-S7-16): o aviso de privacidade de
// /a/<slug>/privacidade e o consentimento do formulário de aula experimental. Ficam versionados até
// a revisão do advogado: mudou o texto, muda a versão (o lead guarda a versão que a pessoa aceitou).
// A rota POST /a/[slug]/interesse (frente APP) importa SITE_CONSENT_VERSION daqui.
//
// Regra para estes textos: só prometer o que o app cumpre hoje. Nada de cookies, analytics ou pixel
// no site; o IP não é guardado em claro; o lead parado há 180 dias é anonimizado
// (anonymize_stale_leads); o dono da academia exclui um lead na hora ("Excluir dados deste
// interessado"). Linguagem simples, frases curtas, sem jargão.

/** Versão do aviso de privacidade do site. */
export const SITE_PRIVACY_VERSION = "2026-12-site-provisorio-2";

/** Versão do texto do consentimento do formulário (gravada no lead como consent_text_version). */
export const SITE_CONSENT_VERSION = SITE_PRIVACY_VERSION;

/** Dias sem atividade até o pedido não convertido ser anonimizado (D-S7-10). */
export const SITE_LEAD_RETENTION_DAYS = 180;

/** Texto da caixa de consentimento (desmarcada; obrigatória). O link do aviso vai ao lado. */
export const SITE_CONSENT_TEXT =
  "Li o aviso de privacidade e aceito ser contatado pela academia sobre a aula experimental.";

/** Aviso ao lado da mensagem livre do formulário. */
export const SITE_HEALTH_WARNING = "Não escreva dados de saúde (lesões, doenças, remédios).";

/** Contatos da academia que o aviso mostra para o pedido de exclusão. */
export type SiteContacts = {
  academyName: string;
  whatsapp?: string | null;
  contactEmail?: string | null;
  addressLine?: string | null;
};

export type PrivacySection = { title: string; paragraphs: string[] };

/**
 * O aviso de privacidade do site, com o nome e os contatos da academia. Devolve seções em texto
 * puro (a página monta os títulos e os parágrafos; os contatos viram links lá).
 */
export function sitePrivacyNotice(contacts: SiteContacts): PrivacySection[] {
  const name = contacts.academyName;
  const hasContacts = Boolean(contacts.whatsapp || contacts.contactEmail || contacts.addressLine);
  return [
    {
      title: "Quem cuida dos seus dados",
      paragraphs: [
        `Quem decide o que fazer com os dados deste formulário é a ${name}. Pela Lei Geral de Proteção de Dados (LGPD), a academia é a controladora: é ela quem responde por eles.`,
        "O BeltFlow é o sistema de gestão que a academia usa. Ele guarda os dados em nome da academia e só faz o que ela pede.",
      ],
    },
    {
      title: "O que pedimos e para quê",
      paragraphs: [
        "O formulário pede o seu nome, um telefone ou e-mail, para quem é a aula, a idade de quem vai treinar e, se quiser, a turma, o período e uma mensagem. Quando a aula é para o seu filho ou filha, pedimos só o primeiro nome e a idade da criança.",
        "Esses dados servem só para a academia falar com você e combinar a aula experimental. A base é o atendimento ao seu próprio pedido (LGPD, art. 7º, V). Guardamos também a versão deste aviso e o momento em que você aceitou.",
        "Não peça nem envie dados de saúde pela mensagem. Se for preciso falar disso, fale direto com a academia.",
      ],
    },
    {
      title: "Quem vê",
      paragraphs: [
        "Só o dono e a administração da academia veem o seu pedido. Os dados não são vendidos nem usados para propaganda de outras empresas.",
      ],
    },
    {
      title: "Por quanto tempo",
      paragraphs: [
        `Se você não virar aluno, o pedido fica guardado enquanto a academia conversa com você. Depois de ${SITE_LEAD_RETENTION_DAYS} dias sem nenhuma atividade, o seu nome, os seus contatos, o primeiro nome da criança, a mensagem e as anotações da academia são apagados. Fica só o que não identifica ninguém, para a academia contar quantos pedidos recebeu: a idade, a turma e o período escolhidos, as datas, a etapa, o motivo de não ter seguido e a versão deste aviso.`,
        "Se você virar aluno, os dados passam para o cadastro de aluno da academia.",
      ],
    },
    {
      title: "Como pedir a exclusão",
      paragraphs: [
        hasContacts
          ? `Para ver, corrigir ou apagar os seus dados, fale com a ${name} pelos contatos abaixo. O dono da academia consegue apagar o seu pedido na hora.`
          : `Para ver, corrigir ou apagar os seus dados, fale com a ${name} na própria academia. O dono da academia consegue apagar o seu pedido na hora.`,
        "Os dados apagados continuam nas cópias de segurança do sistema até elas vencerem. Essas cópias só servem para recuperar o sistema depois de uma falha.",
        "Você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).",
      ],
    },
    {
      title: "Cookies e segurança",
      paragraphs: [
        "Esta página não usa cookies, analytics, pixels de propaganda nem fontes de outros sites.",
        "Para evitar envios automáticos, contamos quantos pedidos saem de cada conexão. O endereço IP não é guardado: só um código embaralhado que não volta ao endereço original, apagado quando a contagem vence. O serviço de hospedagem pode registrar o endereço IP e a página acessada nos registros técnicos dele, como qualquer site.",
      ],
    },
  ];
}
