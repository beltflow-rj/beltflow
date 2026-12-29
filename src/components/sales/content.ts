import { formatBRL } from "@/lib/finance/money";
import { SALES_PLANS, SALES_TRIAL_DAYS } from "@/lib/sales/plans";

// O texto da página de vendas (Sprint 21d). Regra: só promete o que o app faz hoje. Onde cada promessa foi
// conferida: docs/sprints/sprint-21/SITE.md. Mudou uma frase, confira no código e atualize a lista de lá.

/** O que mais vem em todo plano, além do que as telas da página mostram. */
export const MORE_FEATURES: readonly { title: string; text: string }[] = [
  {
    title: "Site da academia",
    text: "Uma página com as turmas, os horários e o pedido de aula experimental. A nossa equipe monta com você.",
  },
  {
    title: "Interessados",
    text: "Quem pediu aula experimental entra numa lista, com o próximo passo, até virar aluno.",
  },
  {
    title: "Certificados",
    text: "O certificado da graduação sai em PDF, com o logo da academia e o nome do mestre na assinatura, pronto para imprimir.",
  },
  {
    title: "Aplicativo no celular",
    text: "Aluno e equipe instalam pelo navegador e podem ligar os avisos.",
  },
  {
    title: "Mural de recados",
    text: "Um recado para a academia toda ou só para algumas turmas, lido no portal.",
  },
  {
    title: "Campeonatos",
    text: "Quem vai lutar, em que categoria, e o quadro de medalhas da academia.",
  },
  {
    title: "Resultados do mês",
    text: "Frequência, mensalidades vencidas e quantos interessados viraram alunos, com a conta explicada.",
  },
  {
    title: "Planilha de alunos",
    text: "Você traz os alunos que já tem de uma planilha e confere tudo antes de gravar.",
  },
];

const appLook = formatBRL(SALES_PLANS.find((plan) => plan.appLookCents > 0)?.appLookCents ?? 0);

/** `canTalk`: a página tem o botão do WhatsApp (quem já entrou não o vê); sem ele, nenhum texto manda tocar em botão. */
export function salesQuestions(canTalk: boolean): readonly { question: string; answer: string }[] {
  return [
    {
      question: "Como a academia começa?",
      answer: `${
        canTalk
          ? "Toque em Quero conhecer e conte como é a sua academia. "
          : "A conversa vem primeiro. "
      }A nossa equipe cria o acesso, e você tem ${SALES_TRIAL_DAYS} dias de teste.`,
    },
    {
      question: `E depois dos ${SALES_TRIAL_DAYS} dias?`,
      answer:
        "O teste é grátis e não pede cartão. Se você quiser continuar, a primeira mensalidade vence depois do teste. Se não quiser, é só avisar, e a gente encerra sem cobrar.",
    },
    {
      question: "O que muda de um plano para o outro?",
      answer:
        "O número de alunos ativos, o preço e a personalização do aplicativo. No Belt Elite, o suporte é prioritário: respondemos primeiro. Os recursos são os mesmos nos três.",
    },
    {
      question: "E se a academia passar do limite de alunos?",
      answer:
        "Nada trava. Você continua cadastrando alunos e dando aula, o app avisa, e a troca de plano é combinada com a nossa equipe.",
    },
    {
      question: "O que é a personalização do aplicativo?",
      answer: `É o aplicativo com o nome e o ícone da sua academia no celular do aluno. Nós preparamos e você aprova. Custa ${appLook}, uma vez só, no Belt Start, e é grátis nos outros. Sem ela, o aplicativo aparece com o nome e o ícone da BeltFlow e manda os mesmos avisos.`,
    },
    {
      question: "O aluno paga a mensalidade pelo app?",
      answer:
        "Não. Ele paga à academia como já paga hoje: Pix, dinheiro ou cartão. O app mostra quem pagou, quem falta e quanto entrou, e a sua equipe registra cada pagamento.",
    },
    {
      question: "O sistema decide quem gradua?",
      answer:
        "Não. Ele mostra quem já cumpriu os critérios que você definiu. Quem avalia e aprova é o mestre.",
    },
    {
      question: "E se a internet do tatame cair no meio da chamada?",
      answer:
        "Continue marcando, com a chamada aberta na tela. O que faltou é enviado quando a internet volta.",
    },
    {
      question: "Pai e mãe acompanham o filho?",
      answer:
        "Sim. Cada responsável tem a própria conta e vê os filhos dele, depois que a academia confere quem é. Menor de 18 anos não tem conta.",
    },
    {
      question: "De quem são os dados dos alunos?",
      answer:
        "Da academia. O dono baixa os principais dados em planilhas, e a tela mostra o que vem e o que não vem. Uma academia não vê os dados da outra.",
    },
  ];
}
