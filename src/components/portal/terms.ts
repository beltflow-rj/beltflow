// Termos de uso e política de privacidade da BeltFlow para o portal do aluno e do responsável.
//
// PROVISÓRIOS (D-S7-16): textos curtos escritos pelo time até o advogado entregar a versão final.
// A versão vai para o banco no aceite do convite (accept_portal_invitation(p_token,
// p_terms_version)); quando o texto mudar, a versão muda junto. Nada com dado real antes do texto
// do advogado.

/** Versão registrada no aceite. Troque junto com qualquer mudança no texto. */
export const PORTAL_TERMS_VERSION = "2026-12-portal-provisorio-2";

/**
 * Aviso mostrado acima dos textos: honesto sobre ainda não serem a versão final, sem assustar. A
 * versão técnica (PORTAL_TERMS_VERSION) fica só no banco; a tela mostra PORTAL_TERMS_VERSION_LABEL.
 */
export const PORTAL_TERMS_DRAFT_NOTICE =
  "Estes termos podem ser atualizados; avisaremos você quando mudarem.";

/** A versão em palavras, em letra pequena (corresponde a PORTAL_TERMS_VERSION). */
export const PORTAL_TERMS_VERSION_LABEL = "Versão provisória de dezembro de 2026";

export type TermsSection = { title: string; paragraphs: readonly string[] };

export const PORTAL_TERMS_OF_USE: TermsSection = {
  title: "Termos de uso do portal",
  paragraphs: [
    "O portal mostra os seus treinos na academia (ou os do seu filho, se você é o responsável legal): faixa e graus, frequência, mensalidades, certificados e horários. Ele só mostra; quem registra e corrige é a academia.",
    "A conta é pessoal. Não compartilhe a sua senha. Se alguém entrar com ela, avise a academia.",
    "A graduação é decidida pelo mestre da academia. O portal não aprova nem sugere promoção.",
    "A academia pode encerrar o seu acesso a qualquer momento, por exemplo quando a matrícula é cancelada. O responsável deixa de ver os dados do aluno quando ele completa 18 anos.",
  ],
};

export const PORTAL_PRIVACY_POLICY: TermsSection = {
  title: "Política de privacidade",
  paragraphs: [
    'Os dados são da academia: é ela quem decide como usar os seus dados (na lei, ela é a "controladora"). A BeltFlow guarda e mostra esses dados em nome dela.',
    "No portal você vê só o mínimo: nada de outros alunos, de quem marcou a presença ou de anotações internas da equipe.",
    "Guardamos da sua conta o nome, o e-mail, a data do aceite e a versão destes textos. Não vendemos dados.",
    "Para pedir acesso, correção ou exclusão dos seus dados, fale com a academia.",
  ],
};
