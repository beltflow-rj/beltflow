// O limite de espera de uma Server Action no navegador (Sprint 18a). Com o Wi-Fi sem internet, o pedido fica sem
// resposta e sem erro, às vezes por minutos. O Next manda as ações uma por vez: a presa segura as seguintes, e o React
// segura a troca de página pedida pelo menu até ela terminar. Aqui, passado o limite, quem esperava recebe
// NoAnswerError, e a fila anda.
//
// O pedido em si não dá para cancelar: ele pode chegar ao servidor depois. Por isso a frase é a de sem resposta, e
// quem grava reconhece o envio repetido (src/lib/data/repeated-send.ts).

/** Quanto um formulário espera pela resposta. Quem demora de verdade diz o próprio limite. */
export const ANSWER_LIMIT_MS = 30_000;
/**
 * O limite de quem mexe com muitos registros ou com imagem: planilha, desfazer importação, gerar mensalidades, vários
 * pagamentos, faixas e certificados em lote, fotos. Medido com 1.000 alunos no banco local: até 1,2 segundo. Na nuvem, o
 * banco corta cada pedido aos 8 segundos, e estes fazem até uns três seguidos.
 */
export const BATCH_LIMIT_MS = 60_000;
/** Exportar os dados: 1.000 alunos em 0,3 segundo, e o tempo de o arquivo descer com sinal ruim. */
export const EXPORT_LIMIT_MS = 120_000;

/** O que o formulário leva sobe devagar num celular com sinal ruim: 32 KB por segundo. */
const UPLOAD_BYTES_PER_MS = 32;

/** O tempo a mais para um arquivo, ou as mil linhas de uma planilha, subirem. */
export function uploadMs(formData: FormData): number {
  let bytes = 0;
  for (const value of formData.values())
    bytes += typeof value === "string" ? value.length : value.size;
  return Math.ceil(bytes / UPLOAD_BYTES_PER_MS);
}

export class NoAnswerError extends Error {}

/** A última página pedida, de onde e para onde (onRouterTransitionStart, em instrumentation-client.ts). */
let leaving: { from: string; to: string } | null = null;
export function noteNavigation(url: string) {
  const { href } = window.location;
  leaving = { from: href, to: new URL(url, href).href };
}
/** A página pedida ainda não chegou: o endereço só muda com ela na tela. */
const isLeaving = () =>
  leaving !== null && leaving.to !== leaving.from && window.location.href === leaving.from;

/**
 * Solta a fila de ações do Next. Mudar o endereço pelo navegador (aqui, para o mesmo) é uma navegação para ele, e
 * navegação passa na frente: a ação presa é descartada, e a seguinte sai. É o uso documentado da History API, com null
 * como em DoneNotice; não pede nada à rede, e a tela fica como está. A descartada que ainda gravar atualiza a página.
 */
function releaseQueue() {
  leaving = null;
  window.history.replaceState(null, "", window.location.href);
}

type Waiting = { start: () => void };
/** Quem espera, na ordem em que saiu: a primeira está no ar, e as outras, na fila do Next. */
const line: Waiting[] = [];

/**
 * A resposta de `run`, ou NoAnswerError depois de `limitMs`. O tempo conta de quando o envio sai: atrás de outro, ele
 * ainda está na fila, e dizer que não houve resposta faria a pessoa repetir um envio que ainda vai sair.
 */
export function answerWithin<T>(run: () => Promise<T>, limitMs: number): Promise<T> {
  if (typeof window === "undefined") return run();
  // Quem envia ficou nesta página: a outra, que não chegou, seguraria o envio.
  if (line.length === 0 && isLeaving()) releaseQueue();
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const me: Waiting = {
      start: () => {
        timer = setTimeout(() => {
          leave();
          // A página pedida pelo menu já passou na frente da ação: soltar a fila desfaria a ida.
          if (!isLeaving()) releaseQueue();
          reject(new NoAnswerError());
        }, limitMs);
      },
    };
    const leave = () => {
      clearTimeout(timer);
      const at = line.indexOf(me);
      if (at < 0) return;
      line.splice(at, 1);
      if (at === 0) line[0]?.start();
    };
    line.push(me);
    if (line[0] === me) me.start();
    run().then(
      (answer) => {
        leave();
        resolve(answer);
      },
      (error) => {
        leave();
        reject(error);
      },
    );
  });
}
