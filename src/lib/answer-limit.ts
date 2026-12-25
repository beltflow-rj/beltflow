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

/**
 * O que falta para a página pedida entrar depois de o último envio terminar: com ela já no navegador, só falta
 * desenhar. O React a segurava até ali, e o endereço ainda não dizia que ela tinha chegado.
 */
const PAGE_GRACE_MS = 5_000;

/** A última página pedida, de onde, para onde e quando (onRouterTransitionStart, em instrumentation-client.ts). */
let leaving: { from: string; to: string; at: number } | null = null;
/** A última página pedida, se ainda não chegou: o endereço só muda com ela na tela. */
function askedPage() {
  if (leaving && window.location.href !== leaving.from) leaving = null;
  return leaving;
}
/** Há uma ida em curso para outra página. */
function isLeaving(): boolean {
  const asked = askedPage();
  return asked !== null && asked.to !== asked.from;
}

type Waiting = { start: () => void };
/** Os envios na fila do Next, na ordem em que saíram: o primeiro está no ar, e os outros esperam. */
const line: Waiting[] = [];
/** Os envios sem resposta ainda, também os que a navegação tirou da fila: o React segura a página nova até o último. */
let unsettled = 0;

/** Tira da fila; o seguinte sai, e o prazo dele começa. */
function dequeue(waiting: Waiting | undefined) {
  const at = waiting ? line.indexOf(waiting) : -1;
  if (at < 0) return;
  line.splice(at, 1);
  if (at === 0) line[0]?.start();
}

/**
 * Uma página foi pedida. No Next, ela descarta o envio que está no ar e passa na frente dos outros (dispatchAction, em
 * app-router-instance.js): esse envio continua com o próprio prazo, mas já não segura ninguém, e soltar a fila por ele
 * descartaria outro envio, talvez já da página nova. Com outra ida em curso, é ela que é descartada.
 * Voltar ou avançar no navegador não espera a rede, e o endereço já mudou.
 */
export function noteNavigation(url: string, type?: string) {
  const { href } = window.location;
  const head = isLeaving() ? undefined : line[0];
  leaving =
    type === "traverse" ? null : { from: href, to: new URL(url, href).href, at: Date.now() };
  dequeue(head);
}

/**
 * Solta a fila de ações do Next. Mudar o endereço pelo navegador (aqui, para o mesmo) é uma navegação para ele, e
 * navegação passa na frente: a ação presa é descartada, e a seguinte sai. É o uso documentado da History API, com null
 * como em DoneNotice; não pede nada à rede, e a tela fica como está. A descartada que ainda gravar atualiza a página.
 */
function releaseQueue() {
  leaving = null;
  window.history.replaceState(null, "", window.location.href);
}

/**
 * O prazo da página pedida, visto quando o último envio termina: antes disso, o React a segura mesmo que ela já tenha
 * chegado. Se ela não chega, a tela ficaria em "Salvando…" com a resposta do envio na mão. Vencido o prazo, a ida é
 * desfeita, e a pessoa fica na página em que estava, com o que digitou.
 */
function limitPage() {
  const asked = askedPage();
  if (!asked) return;
  const left = asked.at + ANSWER_LIMIT_MS - Date.now();
  setTimeout(
    () => {
      // Com um envio novo no meio, a conferência é refeita quando ele termina.
      if (askedPage() === asked && unsettled === 0) releaseQueue();
    },
    Math.max(PAGE_GRACE_MS, left),
  );
}

/**
 * A resposta de `run`, ou NoAnswerError depois de `limitMs`. O tempo conta de quando o envio sai: atrás de outro, ele
 * ainda está na fila, e dizer que não houve resposta faria a pessoa repetir um envio que ainda vai sair. `limitMs` null:
 * não passa pela fila e já corta sozinho (fechar a chamada); aqui, só conta para o prazo da página pedida.
 */
export function answerWithin<T>(run: () => Promise<T>, limitMs: number | null): Promise<T> {
  if (typeof window === "undefined") return run();
  // Quem envia ficou nesta página: a outra, que não chegou, seguraria o envio.
  if (limitMs !== null && unsettled === 0 && isLeaving()) releaseQueue();
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const me: Waiting = {
      start: () => {
        timer = setTimeout(() => {
          const inLine = line.includes(me);
          leave();
          // Com uma ida em curso, quem passou na frente foi ela: soltar a fila a desfaria (limitPage).
          if (inLine && !isLeaving()) releaseQueue();
          reject(new NoAnswerError());
        }, limitMs!);
      },
    };
    const leave = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      dequeue(me);
      unsettled -= 1;
      if (unsettled === 0) limitPage();
    };
    unsettled += 1;
    if (limitMs !== null) {
      line.push(me);
      if (line[0] === me) me.start();
    }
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
