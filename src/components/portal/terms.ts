// Termos de uso e política de privacidade da BeltFlow para o portal do aluno e do responsável.
//
// PROVISÓRIOS (D-S7-16): textos curtos escritos pelo time até o advogado entregar a versão final. A
// versão vai para o banco no aceite do convite (accept_portal_invitation(p_token, p_terms_version)).
// Nada com dado real antes do texto do advogado.
//
// Texto publicado não muda: qualquer mudança, até de uma palavra, entra como versão nova, e a antiga
// fica aqui, porque é a que alguém aceitou (tests/unit/legal-texts.test.ts guarda o resumo de cada uma).

export type TermsSection = { title: string; paragraphs: readonly string[] };

export type PortalTerms = {
  /** A versão em palavras: a técnica fica só no banco. */
  label: string;
  /** Aviso acima dos textos: ainda não são os finais, dito sem assustar. */
  notice: string;
  termsOfUse: TermsSection;
  privacyPolicy: TermsSection;
};

/** Todas as versões, da mais nova para a mais antiga. */
export const PORTAL_TERMS = {
  "2026-12-portal-provisorio-5": {
    label: "Versão provisória de 26 de dezembro de 2026",
    notice:
      "Estes termos são provisórios e podem mudar. A versão em vigor fica em “Termos e privacidade”, no portal.",
    termsOfUse: {
      title: "Termos de uso do portal",
      paragraphs: [
        "O portal mostra os seus treinos na academia (ou os do seu filho, se você é o responsável legal): faixa e graus, frequência, mensalidades, certificados, campeonatos e horários. Mostra também os recados que a academia escreve: para todos, para uma turma ou só para você. Ele só mostra; quem registra, escreve e corrige é a academia.",
        "No aplicativo da academia, você pode ligar avisos no celular, como mensalidade perto de vencer, dia sem aula e recado novo. É opcional. Você escolhe quais quer e desliga quando quiser, em “Avisos no celular”.",
        "A conta é pessoal. Não compartilhe a sua senha. Se alguém entrar com ela, avise a academia.",
        "A graduação é decidida pelo mestre da academia. O portal não aprova nem sugere promoção.",
        "A academia pode encerrar o seu acesso a qualquer momento, por exemplo quando a matrícula é cancelada. O responsável deixa de ver os dados do aluno quando ele completa 18 anos.",
      ],
    },
    privacyPolicy: {
      title: "Política de privacidade",
      paragraphs: [
        'Os dados são da academia: é ela quem decide como usar os seus dados (na lei, ela é a "controladora"). A BeltFlow guarda e mostra esses dados em nome dela.',
        "No portal você vê só o mínimo: nada do cadastro de outros alunos, de quem marcou a presença ou de anotações internas da equipe. O texto dos recados é da academia.",
        "Guardamos da sua conta o nome, o e-mail, a data do último acesso, a data do aceite e a versão destes textos. Não vendemos dados.",
        "Se você ligar os avisos, guardamos também o tipo do aparelho, como iPhone ou Android, um endereço que o navegador cria nele, e quais avisos você quer. Ele não diz onde você está. Desligar ou sair da conta apaga o endereço.",
        "O aviso chega pelo serviço do seu aparelho: Apple, Google, Microsoft ou Mozilla. Ele vai fechado, e essas empresas não leem o texto. Na tela bloqueada não aparecem nome de aluno, valor nem o texto do recado. Guardamos por 60 dias que o aviso saiu, sem o texto.",
        "Sem avisos ligados no celular, a mensalidade e o dia sem aula podem ir para o seu e-mail, pela Resend, uma empresa dos Estados Unidos. Todo e-mail desses tem o link “Parar de receber”.",
        "Para pedir acesso, correção ou exclusão dos seus dados, fale com a academia.",
      ],
    },
  },
  "2026-12-portal-provisorio-4": {
    label: "Versão provisória de 24 de dezembro de 2026",
    notice:
      "Estes termos são provisórios e podem mudar. A versão em vigor fica em “Termos e privacidade”, no portal.",
    termsOfUse: {
      title: "Termos de uso do portal",
      paragraphs: [
        "O portal mostra os seus treinos na academia (ou os do seu filho, se você é o responsável legal): faixa e graus, frequência, mensalidades, certificados, campeonatos e horários. Mostra também os recados que a academia escreve para todos ou para uma turma. Ele só mostra; quem registra, escreve e corrige é a academia.",
        "A conta é pessoal. Não compartilhe a sua senha. Se alguém entrar com ela, avise a academia.",
        "A graduação é decidida pelo mestre da academia. O portal não aprova nem sugere promoção.",
        "A academia pode encerrar o seu acesso a qualquer momento, por exemplo quando a matrícula é cancelada. O responsável deixa de ver os dados do aluno quando ele completa 18 anos.",
      ],
    },
    privacyPolicy: {
      title: "Política de privacidade",
      paragraphs: [
        'Os dados são da academia: é ela quem decide como usar os seus dados (na lei, ela é a "controladora"). A BeltFlow guarda e mostra esses dados em nome dela.',
        "No portal você vê só o mínimo: nada do cadastro de outros alunos, de quem marcou a presença ou de anotações internas da equipe. O texto dos recados é da academia.",
        "Guardamos da sua conta o nome, o e-mail, a data do último acesso, a data do aceite e a versão destes textos. Não vendemos dados.",
        "Para pedir acesso, correção ou exclusão dos seus dados, fale com a academia.",
      ],
    },
  },
  "2026-12-portal-provisorio-3": {
    label: "Versão provisória de 22 de dezembro de 2026",
    notice:
      "Estes termos são provisórios e podem mudar. A versão em vigor fica em “Termos e privacidade”, no portal.",
    termsOfUse: {
      title: "Termos de uso do portal",
      paragraphs: [
        "O portal mostra os seus treinos na academia (ou os do seu filho, se você é o responsável legal): faixa e graus, frequência, mensalidades, certificados, campeonatos e horários. Ele só mostra; quem registra e corrige é a academia.",
        "A conta é pessoal. Não compartilhe a sua senha. Se alguém entrar com ela, avise a academia.",
        "A graduação é decidida pelo mestre da academia. O portal não aprova nem sugere promoção.",
        "A academia pode encerrar o seu acesso a qualquer momento, por exemplo quando a matrícula é cancelada. O responsável deixa de ver os dados do aluno quando ele completa 18 anos.",
      ],
    },
    privacyPolicy: {
      title: "Política de privacidade",
      paragraphs: [
        'Os dados são da academia: é ela quem decide como usar os seus dados (na lei, ela é a "controladora"). A BeltFlow guarda e mostra esses dados em nome dela.',
        "No portal você vê só o mínimo: nada de outros alunos, de quem marcou a presença ou de anotações internas da equipe.",
        "Guardamos da sua conta o nome, o e-mail, a data do último acesso, a data do aceite e a versão destes textos. Não vendemos dados.",
        "Para pedir acesso, correção ou exclusão dos seus dados, fale com a academia.",
      ],
    },
  },
  "2026-12-portal-provisorio-2": {
    label: "Versão provisória de dezembro de 2026",
    notice: "Estes termos podem ser atualizados; avisaremos você quando mudarem.",
    termsOfUse: {
      title: "Termos de uso do portal",
      paragraphs: [
        "O portal mostra os seus treinos na academia (ou os do seu filho, se você é o responsável legal): faixa e graus, frequência, mensalidades, certificados e horários. Ele só mostra; quem registra e corrige é a academia.",
        "A conta é pessoal. Não compartilhe a sua senha. Se alguém entrar com ela, avise a academia.",
        "A graduação é decidida pelo mestre da academia. O portal não aprova nem sugere promoção.",
        "A academia pode encerrar o seu acesso a qualquer momento, por exemplo quando a matrícula é cancelada. O responsável deixa de ver os dados do aluno quando ele completa 18 anos.",
      ],
    },
    privacyPolicy: {
      title: "Política de privacidade",
      paragraphs: [
        'Os dados são da academia: é ela quem decide como usar os seus dados (na lei, ela é a "controladora"). A BeltFlow guarda e mostra esses dados em nome dela.',
        "No portal você vê só o mínimo: nada de outros alunos, de quem marcou a presença ou de anotações internas da equipe.",
        "Guardamos da sua conta o nome, o e-mail, a data do aceite e a versão destes textos. Não vendemos dados.",
        "Para pedir acesso, correção ou exclusão dos seus dados, fale com a academia.",
      ],
    },
  },
} as const satisfies Record<string, PortalTerms>;

export type PortalTermsVersion = keyof typeof PORTAL_TERMS;

/** A versão em vigor: a que o convite mostra e que o aceite grava. */
export const PORTAL_TERMS_VERSION = "2026-12-portal-provisorio-5" satisfies PortalTermsVersion;

export const PORTAL_TERMS_VERSION_LABEL = PORTAL_TERMS[PORTAL_TERMS_VERSION].label;

/** As versões que já valeram, da mais nova para a mais antiga. */
export const PORTAL_TERMS_EARLIER_VERSIONS = (
  Object.keys(PORTAL_TERMS) as PortalTermsVersion[]
).filter((version) => version !== PORTAL_TERMS_VERSION);

/** A página do portal com o texto em vigor e os anteriores. */
export const PORTAL_TERMS_PATH = "/portal/termos-e-privacidade";
