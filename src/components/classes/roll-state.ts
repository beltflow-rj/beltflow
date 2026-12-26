import { type MarkTap, QUEUE_MAX_AGE_MS } from "@/components/classes/roll-tab";
import { ATTENDANCE_STATUS_SHORT_LABELS, type AttendanceStatus } from "@/lib/classes/domain";
import { formatStudentCount } from "@/lib/classes/format";
import {
  ATTENDANCE_ENTRY_ERROR_CODES,
  type DropInCandidate,
  type RecordAttendanceResult,
} from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";
import { NETWORK_ERROR, translateDbError } from "@/lib/errors";
import type { StudentStatus } from "@/lib/students/domain";

export { NETWORK_ERROR };

// Estado da chamada no navegador (componente RollCall): o que a tela mostra, o que o banco já
// confirmou e as gravações em andamento. Sem React e sem servidor (testado em
// tests/unit/attendance-roll-state.test.ts). O banco é a autoridade: isto só organiza a tela.
//
// Regras:
// - cada toque mostra a escolha na hora (otimista) e entra na fila de envio (outbox);
// - cada linha guarda o número da última requisição que mexeu nela (`latest`). A resposta de uma
//   requisição superada nunca muda o que a tela mostra (o último toque vence); se deu certo, ela
//   só atualiza o que o banco tem (`saved`), para uma falha posterior voltar ao estado certo;
// - se a última requisição falha, a linha volta ao que o banco tem e oferece "Tentar de novo";
// - falha "sem resposta" não é falha "recusada": só um erro com a chave do banco (`code`) diz que
//   nada foi gravado (record_attendance é tudo ou nada). Sem a chave (sem conexão, erro do
//   sistema), a requisição pode ter sido gravada e só a resposta se perdeu: a linha fica em dúvida
//   (`unsureAfter`) até uma gravação confirmada ou um retrato mais novo, e nada nela some só da
//   tela (a desistência e "Remover avulso" vão ao banco);
// - a fila manda uma requisição por vez e junta os toques que chegam enquanto uma está no ar, no
//   máximo 300 por envio. Cada marcação leva o id da aba e um número de sequência (seq) que só
//   cresce na aba (roll-tab.ts); o banco ignora, por aula, aluno e aba, a marcação com seq menor ou
//   igual ao último aplicado (docs/sprints/ATTENDANCE_ORDERING_PLAN.md). Mandar de novo a MESMA
//   marcação ("Tentar de novo") leva o mesmo seq: se a primeira já tinha sido gravada, a segunda
//   não muda nada, e nunca passa por cima de uma marcação mais nova;
// - a marcação que esperou na fila mais de ROLL_FRESH_MS, atrás de uma requisição presa ou lenta, não sai
//   direto. Nesse tempo, outra pessoa pode ter marcado o aluno ou fechado a chamada: a fila lê o banco, e só
//   saem as de quem ninguém mudou (checkQueued). As outras voltam à linha sem ter saído (`unsent`), e a
//   leitura seguinte da tela pergunta. "Marcar todos presentes" passa pela mesma leitura: a tela marca já, e
//   quem outra pessoa marcou desde a última fica como está;
// - uma requisição sem resposta em ROLL_SEND_TIMEOUT_MS é cortada e conta como sem resposta: com o
//   Wi-Fi ligado e sem internet, o navegador a seguraria por minutos, e a tela não leria o banco nem
//   mandaria de novo. O corte não tira do servidor a que já tinha chegado: ela ainda pode ser
//   gravada, e o seq cuida da ordem;
// - com o seq, uma resposta de uma requisição mais velha que a última confirmada da linha nunca
//   muda a tela nem o que a linha sabe do banco: o banco ficou com a mais nova;
// - a falha sem resposta (`failure.unsure`) nunca some só da tela: tocar na marcação mostrada e
//   "Remover avulso" vão ao banco mesmo depois de um retrato que parece resolver a dúvida. O
//   retrato pode ter sido feito enquanto a requisição ainda estava no servidor (a página da volta
//   renderizada antes de a gravação chegar ao banco), e só o banco sabe a ordem
//   (failureMayBeSaved);
// - record_attendance é tudo ou nada: se UM aluno do envio derruba o envio (ex.: foi arquivado em
//   outro aparelho), a fila reenvia em metades até isolar quem falhou, e só essa linha falha.
//   Enquanto as partes estão a caminho, cada linha do envio continua "a caminho" com a própria
//   escolha;
// - a página pode renderizar de novo com o que o banco tem (fechar, cancelar, revalidação): o
//   estado se reconstrói com esse retrato ("rebase"), sem perder o que está a caminho ou falhou;
// - um retrato pode ser mais velho que uma gravação já confirmada (a página foi feita no servidor
//   antes de a gravação chegar ao banco, ou veio do cache de voltar/avançar): cada linha guarda o
//   instante do servidor da última gravação confirmada (`confirmedAt`), o retrato traz o instante
//   em que foi feito (`renderedAt`), e vale o mais novo dos dois. O avulso cuja remoção foi
//   confirmada sai da chamada, e o instante da remoção fica guardado (`removedAt`): um retrato
//   mais velho que ela não traz a marcação de volta;
// - "Desfazer marcações" apaga todas pelo mesmo caminho de "Remover avulso" (status null): os
//   alunos da turma ficam na lista, sem marcação; o avulso e quem já saiu da lista saem da chamada.
//   "Tentar de novo" numa marcação que não foi desfeita leva um seq novo (retryEntry);
// - com a aula cancelada no retrato, nada fica sem salvar nem em dúvida, e a chamada recomeça limpa
//   se ela for reaberta;
// - a trava do envio sozinho (D-S16-3): cada marcação leva o que o banco tinha do aluno no toque, até
//   onde a tela sabia (`tap.before`). Sem ninguém tocar, só sai a que ficou sem resposta, é Presente,
//   Falta ou Justificada, é de chamada aberta e de um aluno que a leitura mostra como no toque
//   (rowsToResend). O banco guarda quem chegou por último: sem a trava, uma Falta das 19h05 apagaria
//   sozinha o Presente que outra pessoa marcou às 19h20. O aluno que mudou mostra o que está no
//   sistema e pergunta (`failure.system`), e só um toque troca. A aula que mudou sem a tela ver
//   (cancelada e reaberta) também espera um toque: a marcação era da aula de antes (`tap.changedAt`);
// - o envio sozinho sai depois de cada leitura que dá certo (ela prova que há internet e sessão), até
//   ROLL_RESEND_MAX vezes por toque e até QUEUE_MAX_AGE_MS depois dele. Ler bem e falhar ao gravar
//   tantas vezes não é falta de sinal: daí em diante, a marcação espera a pessoa;
// - a lista não anda sozinha debaixo do dedo: o aviso de falha só entra ou sai na hora como resposta a um
//   toque. A falha que chega depois dele espera a lista parar para abrir o aviso (`waits`), e até lá a
//   linha só a mostra no espaço fixo dela. Quando a marcação sai de novo sem um toque na linha, o aviso
//   continua na tela até a resposta, e o lugar dele fica guardado até a lista parar (`place`). O retrato que
//   traz outra lista (aluno matriculado, afastado ou arquivado agora) atualiza as marcações na hora, e as
//   linhas só entram, saem ou trocam de lugar com a lista parada (`list`);
// - o estado mora fora do React, na aba (roll-store.ts): sair da chamada não para a fila de envio.
//   Ao voltar para a mesma chamada, ele se reconstrói sobre o retrato novo ("restore"): as
//   gravações a caminho e as falhas reaparecem nas linhas, como se a pessoa nunca tivesse saído.

export type RollGroupName = "main" | "onLeave" | "dropIns" | "others";

/** Situação da gravação de uma linha: "saved" é o "Salvo" passageiro depois de gravar. */
export type RowSync = "idle" | "pending" | "saved" | "failed";

export type RollRow = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  /** null no avulso incluído agora (a busca não traz o status; ele pode treinar). */
  studentStatus: StudentStatus | null;
  archived: boolean;
  minor: boolean;
  experimental: boolean;
  group: RollGroupName;
  /** Presença avulsa (sem matrícula na turma na data da aula). */
  dropIn: boolean;
  /** O que o banco tem, até onde a tela sabe (última resposta de sucesso aplicada). */
  saved: AttendanceStatus | null;
  /** `saved` é a falta que nasceu de "Fechar chamada", e não de um toque (RollMark). */
  fromClosing: boolean;
  /** O que a tela mostra: a última escolha (otimista). */
  shown: AttendanceStatus | null;
  /** Última requisição que mexeu na linha (0 = nenhuma). */
  latest: number;
  /** Requisição mais recente cujo sucesso já foi aplicado em `saved` (0 = nenhuma). */
  confirmed: number;
  /**
   * Instante do servidor (ms) em que a gravação `confirmed` foi feita (0 = nenhuma, ou sem o
   * instante): um retrato da página feito antes dele não sabe dessa gravação.
   */
  confirmedAt: number;
  sync: RowSync;
  /** Falha da última requisição: o motivo e a marcação que "Tentar de novo" manda de novo. */
  failure: RollFailure | null;
  /**
   * O aviso de uma falha que saiu da linha sem ninguém tocar nela: a marcação está indo de novo, ou já
   * foi salva e só o lugar dele fica guardado, até "releasePlaces" (noticeIsOver).
   */
  place: RollFailure | null;
  /**
   * Alguma requisição da linha ficou sem resposta do banco e pode ter sido gravada. O valor é o
   * instante do servidor (ms) depois do qual ela foi enviada: só um retrato feito depois dele diz
   * o que o banco tem. null: toda requisição da linha teve resposta, e o banco tem `saved`.
   */
  unsureAfter: number | null;
  /**
   * A requisição mais nova da linha que ficou sem resposta (junto de `unsureAfter`; 0 = nenhuma).
   * Uma gravação confirmada de uma requisição igual ou mais nova encerra a dúvida: com o seq da
   * aba, o banco ignora a mais velha que chegar depois.
   */
  unsureReq: number;
};

/**
 * O que a última leitura do banco diz do aluno de uma marcação que falhou:
 * - "same": ninguém mudou. O banco tem o que tinha no toque, a própria marcação, ou uma mais velha
 *   desta aba que acabou chegando;
 * - "changed": outra pessoa mudou o aluno;
 * - "closed": a chamada foi fechada, e a falta nasceu do fechamento;
 * - "reopened": o aluno está como no toque, mas a aula mudou depois dele sem esta tela ver. Foi
 *   cancelada e reaberta, ou trocaram o professor: o banco não diz qual.
 */
export type SystemView = "same" | "changed" | "closed" | "reopened";

/**
 * Por que o servidor negou a leitura: a sessão acabou, a conectada é de outra conta, ou a conta não vê
 * mais esta chamada (o papel mudou, saiu da equipe).
 */
export type Denial = "signed_out" | "other_account" | "no_access";

/** Marcação que não foi salva: o motivo e o que "Tentar de novo" manda de novo. */
export type RollFailure = {
  message: string;
  status: AttendanceStatus | null;
  /**
   * Sem resposta do banco (sem conexão, tempo-limite): a marcação pode ter sido gravada. false: o
   * banco recusou (com a chave do erro), e nada foi gravado.
   */
  unsure: boolean;
  /**
   * Chave da recusa (`not_authenticated`, `session_changed`, chave do banco), quando houver: a
   * chamada oferece "Entrar de novo" quando a sessão acabou ou é de outra conta (SIGN_IN_CODES).
   */
  code?: string;
  /**
   * Número de sequência da aba com que a marcação foi enviada: "Tentar de novo" manda a mesma
   * marcação com o mesmo seq (se a primeira chegou ao banco, a segunda não muda nada).
   */
  seq?: number;
  /** O toque que pediu a marcação: é com ele que systemView compara a leitura. */
  tap?: MarkTap;
  /** O que a última leitura diz do aluno. Ausente: ainda não dá para dizer (systemView). */
  system?: SystemView;
  /** O aviso ainda não abriu: a falha não foi a resposta na hora ao toque, e espera a lista parar. */
  waits?: true;
  /** Ela nem saiu: o aluno ou a aula mudou enquanto ela esperava na fila (checkQueued). */
  unsent?: true;
};

/**
 * A marcação parada de quem saiu da lista no sistema (inativado, arquivado): não sobra linha para dizer que ela
 * não entrou. `fullName` nulo: ela estava guardada na aba quando a página recarregou, e a aba não guarda nomes.
 */
export type LostMark = { studentId: string; fullName: string | null; status: AttendanceStatus };

/** A recusa da academia suspensa ou encerrada. */
export const SUSPENDED_CODE = "academy_suspended";

/** Recusas que pedem para entrar de novo: a sessão acabou, ou é de outra conta (outra pessoa). */
export const SIGN_IN_CODES: readonly string[] = ["not_authenticated", "session_changed"];

export type RollState = {
  rows: Record<string, RollRow>;
  /** Ids de cada grupo, na ordem da tela. */
  order: Record<RollGroupName, string[]>;
  /** Instante do servidor (ms) mais recente que a chamada conhece: retratos e gravações. */
  serverTime: number;
  /**
   * Instante do servidor (ms) do retrato mais novo aplicado. Uma resposta de gravação feita antes
   * dele chega atrasada: o retrato já sabe dela (e do que veio depois, como outro aparelho), e vale
   * o retrato.
   */
  snapshotAt: number;
  /**
   * Quem saiu da chamada quando a marcação foi apagada (leavesWhenCleared): o instante do servidor
   * da remoção, por aluno. Um retrato feito antes dele ainda traz a marcação, e ela não volta à
   * chamada por isso (withoutRemoved).
   */
  removedAt: Record<string, number>;
  /** A aula está cancelada no último retrato: o banco não tem nem aceita marcação nela. */
  cancelled: boolean;
  /** A chamada está fechada no último retrato: nada sai sozinho para ela. */
  closed: boolean;
  /** Esta tela pode gravar nesta chamada (papel, prazo do professor e academia ativa). */
  canSend: boolean;
  /** A última mudança da aula que a tela conhece (SessionRoll: changedAt). */
  changedAt?: string;
  /** Por que o servidor negou a última leitura (null: não negou). Com isso, nada sai sozinho. */
  denied: Denial | null;
  /** O último retrato, quando a lista de alunos dele é outra e ainda espera a da tela parar (rebase: hold). */
  list: ({ groups: RollGroupsInput } & SnapshotInfo) | null;
  /** Marcações que não entraram porque o aluno saiu da lista. Ficam à vista até a pessoa dispensar. */
  lost: readonly LostMark[];
  /** Muda a cada gravação confirmada: o "Salvo" some um pouco depois da última. */
  savedVersion: number;
  /**
   * Resultados ainda não anunciados ao leitor de tela (juntados para não inundar): quantas
   * marcações foram salvas e quantas foram desfeitas (`cleared`), de quem o banco recusou
   * (`failed`), de quem ficou sem confirmação (`unsure`, pode ter sido gravada) e quem outra pessoa
   * mudou nesse meio-tempo (`changed`).
   */
  unannounced: {
    saved: number;
    cleared: number;
    failed: string[];
    unsure: string[];
    changed?: string[];
  };
  /** Último anúncio (aria-live). `version` deixa repetir o mesmo texto. */
  announcement: { text: string; version: number };
};

/** Uma marcação a gravar. status null apaga ("Remover avulso" e "Desfazer marcações"). */
export type RollEntry = { studentId: string; status: AttendanceStatus | null };

/**
 * Marcação a mandar: com `seq` quando é a mesma marcação de novo ("Tentar de novo"); sem ele, a
 * aba dá um seq novo (roll-store.ts). `all`: veio de "Marcar todos presentes", e só vale para quem continua
 * sem marcação no banco.
 */
export type MarkEntry = RollEntry & { seq?: number; all?: true };

/**
 * Marcação na fila de envio, com o número da requisição que a pediu e o seq da aba. `resend`: é a
 * mesma marcação de novo, com o mesmo seq ("Tentar de novo", envio sozinho): se a primeira já tinha
 * chegado, o banco ignora esta. `tap`: o toque que a pediu, que vai para a falha. `unsent`: a leitura feita
 * para ela mostrou outra coisa, e ela voltou sem sair.
 */
export type OutboxEntry = MarkEntry & {
  request: number;
  resend?: boolean;
  tap?: MarkTap;
  unsent?: true;
};

export type RollEvent =
  /**
   * Toque (ou "Marcar todos presentes", ou "Tentar de novo"): mostra na hora e espera o banco.
   * `keepPlace`: não é a resposta na hora a um toque na linha (o envio sozinho, ou o que sai depois da
   * leitura de um botão), e o aviso da falha guarda o lugar.
   */
  | { type: "request"; request: number; entries: readonly RollEntry[]; keepPlace?: boolean }
  /** "Incluir avulso": cria a linha como presente e espera o banco. */
  | { type: "addDropIn"; request: number; student: DropInCandidate }
  /**
   * Tira da tela um avulso que nunca chegou a ser gravado (inclusão recusada pelo banco). Não vale
   * para a linha em dúvida: a inclusão pode ter sido gravada (removeDropInAction).
   */
  | { type: "discardRow"; studentId: string }
  /**
   * Tocar de novo na marcação que a tela mostra, numa linha com falha: a pessoa ficou com o que o
   * banco tem e desistiu da mudança que não foi salva. Não vale para a linha em dúvida: a mudança
   * pode ter sido gravada (markTapAction).
   */
  | { type: "dismissFailure"; studentId: string }
  /**
   * Resposta de um envio (ou falha de rede, ou o corte do tempo-limite). `now`: o relógio do aparelho. Com
   * ele, a falha que chega depois do toque (ROLL_INSTANT_MS) espera a lista parar para abrir o aviso.
   */
  | {
      type: "resolve";
      entries: readonly OutboxEntry[];
      result: RecordAttendanceResult;
      now?: number;
    }
  /** "Marcar todos presentes": outra pessoa já tinha marcado estes, e eles ficam como estão no sistema. */
  | { type: "yield"; entries: readonly YieldedMark[] }
  /** O "Salvo" passageiro volta ao normal. */
  | { type: "settleSaved" }
  /**
   * A lista está parada: os avisos que já terminaram devolvem o lugar deles, os que esperavam abrem, e a
   * lista de alunos que esperava entra.
   */
  | { type: "releasePlaces" }
  /** A pessoa leu que as marcações de quem saiu da lista não entraram. */
  | { type: "dismissLost" }
  /** Junta os resultados pendentes num anúncio só. */
  | { type: "announce" }
  /**
   * Retrato novo do banco (a página renderizou de novo). As linhas paradas passam a mostrar o que
   * o banco tem; as que têm gravação a caminho ou falha continuam como estão na tela. Com
   * `renderedAt` (instante do servidor em que o retrato foi feito), uma linha com gravação
   * confirmada depois dele fica com o que ela sabe; sem ele, o retrato manda. `cancelled`: a aula
   * está cancelada no retrato (nenhuma falha fica). `closed`: a chamada está fechada nele. `canSend`:
   * a tela pode gravar (ausente: pode). `changedAt`: a última mudança da aula. `clock`: o maior seq
   * desta aba que o banco já tinha aplicado em cada aluno antes da leitura, quando ela trouxe
   * (systemView). `hold`: a chamada está na tela, e o retrato não é a resposta a um toque na lista. As
   * marcações entram já, e a lista de alunos, se for outra, espera "releasePlaces". `page`: o retrato é o da
   * página que se atualizou, com a sessão que está no navegador agora, que pode ser a de outra conta: ele não
   * desfaz a leitura negada (`denied`) a quem abriu a chamada.
   */
  | ({ type: "rebase"; groups: RollGroupsInput; hold?: boolean; page?: boolean } & SnapshotInfo)
  /**
   * A chamada desta aula volta para a tela (a pessoa saiu e voltou) sobre o estado que ficou na
   * aba. É o "rebase" com o retrato da página que montou, e mais: o "Salvo" passageiro da visita
   * anterior some, e as falhas são anunciadas de novo ao leitor de tela. Cada linha com falha volta
   * com "Não salvo" e "Tentar de novo", como uma falha na tela.
   */
  | ({ type: "restore"; groups: RollGroupsInput } & SnapshotInfo)
  /**
   * A página recarregou: as marcações que a aba guardou sem confirmação voltam às linhas como falha
   * sem resposta, já comparadas com o retrato da página. As que ninguém mudou saem depois da primeira
   * leitura (rowsToResend), e com a internet boa isso leva um instante: o aviso espera a lista parar.
   * `gone`: as de quem não está mais na lista.
   */
  | { type: "recover"; entries: readonly OutboxEntry[]; gone?: readonly LostMark[] }
  /** Passou do prazo do envio sozinho (QUEUE_MAX_AGE_MS): estas marcações esperam a pessoa. */
  | { type: "holdForTap"; studentIds: readonly string[] }
  /** O servidor negou a leitura desta sessão. Vale até a próxima leitura (ou gravação) que der certo. */
  | { type: "denied"; reason: Denial };

/**
 * O que o sistema tem do aluno de uma marcação que não vai sair, e a requisição dela. `readAt`: o instante do
 * servidor da leitura, para um retrato mais velho que ela não trazer de volta o de antes.
 */
export type YieldedMark = {
  studentId: string;
  request: number;
  saved: AttendanceStatus | null;
  fromClosing: boolean;
  readAt: number;
};

/** O que se sabe do retrato além das listas (ver "rebase"). */
type SnapshotInfo = {
  renderedAt?: number;
  cancelled?: boolean;
  closed?: boolean;
  canSend?: boolean;
  changedAt?: string;
  clock?: Readonly<Record<string, number>>;
};

/** Para o envio sozinho: ele só existe numa chamada aberta, em que a tela lê e grava. */
type Situation = Pick<RollState, "cancelled" | "closed" | "canSend" | "denied">;

export type RollGroupsInput = Record<RollGroupName, readonly RollStudent[]>;

/** O que uma requisição sem resposta devolve: a marcação pode ter sido gravada. */
export const UNANSWERED: RecordAttendanceResult = { ok: false, error: NETWORK_ERROR };

/** Quantas marcações vão por envio, no máximo (record_attendance aceita até 300). */
export const ROLL_BATCH_MAX = 300;

/**
 * Quanto tempo uma requisição da chamada espera a resposta antes de ser cortada (a linha fica em
 * dúvida: pode ter sido gravada). A RPC tem 8 s de limite no banco. Mandar a mesma marcação de novo é
 * seguro: ela leva o mesmo seq.
 */
export const ROLL_SEND_TIMEOUT_MS = 20_000;

/**
 * Por quanto tempo (ms) o que a tela sabe do banco ainda serve para uma marcação sair sem um toque na hora.
 * Depois disso, outra pessoa pode ter mudado o aluno, e a marcação passaria por cima dela. Vale para a
 * leitura que demorou (watchRoll) e para a marcação que esperou na fila (createRollSender).
 */
export const ROLL_FRESH_MS = 2_000;

/**
 * A pessoa entrou de novo com a própria conta e voltou à chamada: a marcação recusada por falta de
 * sessão (ou por outra conta conectada) já pode ser mandada de novo.
 */
export const SIGNED_IN_AGAIN = "Você entrou de novo. Toque em Tentar de novo.";

/** Quantas vezes uma marcação sai sozinha depois de cada toque. */
export const ROLL_RESEND_MAX = 5;

/**
 * Até quanto depois do toque (ms) a falha ainda é a resposta a ele, e o aviso abre já: ninguém mirou a linha
 * seguinte. Sem conexão, ela chega em poucos milésimos.
 */
export const ROLL_INSTANT_MS = 250;

/**
 * Quantas requisições extras um envio pode gastar para isolar a marcação que o derrubou (cada
 * divisão em metades custa duas). Um aluno com problema numa turma de 300 custa umas 18; o limite
 * só segura um caso patológico (muitos alunos com problema ao mesmo tempo), em que o resto do
 * envio falha inteiro e cada linha oferece "Tentar de novo".
 */
export const ROLL_ISOLATION_MAX_REQUESTS = 64;

const byName = (a: RollRow, b: RollRow) =>
  a.fullName.localeCompare(b.fullName, "pt-BR", { sensitivity: "base" }) ||
  a.registrationNumber - b.registrationNumber;

function toRow(student: RollStudent, group: RollGroupName): RollRow {
  const status = student.mark?.status ?? null;
  return {
    studentId: student.studentId,
    fullName: student.fullName,
    registrationNumber: student.registrationNumber,
    studentStatus: student.studentStatus,
    archived: student.archived,
    minor: student.minor,
    experimental: student.experimental,
    group,
    dropIn: student.mark?.dropIn ?? group === "dropIns",
    saved: status,
    fromClosing: student.mark?.fromClosing ?? false,
    shown: status,
    latest: 0,
    confirmed: 0,
    confirmedAt: 0,
    sync: "idle",
    failure: null,
    place: null,
    unsureAfter: null,
    unsureReq: 0,
  };
}

/**
 * A linha está em dúvida: alguma requisição dela ficou sem resposta e pode ter sido gravada. O banco
 * pode não ter `saved`.
 */
export function isUnsure(row: RollRow): boolean {
  return row.unsureAfter !== null;
}

/**
 * A tela não sabe o que o banco tem de algum aluno: a marcação dele falhou, ou foi aceita numa resposta que
 * não diz se ela valeu (ambiguous). Só uma leitura resolve.
 */
export function needsReading(state: RollState): boolean {
  return Object.values(state.rows).some(
    (row) => row.sync === "failed" || (row.sync !== "pending" && isUnsure(row)),
  );
}

/**
 * A mudança que a linha mostra como falha pode estar no banco: a linha está em dúvida, ou a falha
 * é "sem resposta" (`unsure`). Mesmo depois de um retrato que parece resolver a dúvida, a falha
 * sem resposta não vira desistência só na tela: o retrato pode ter sido feito antes de a
 * requisição chegar ao banco (renderizado com ela ainda no servidor e entregue depois da falha), e
 * a tela ficaria com uma marcação que o banco não tem. Mandar de novo o que a tela mostra é seguro
 * (gravar a mesma marcação não muda nada) e deixa o banco igual à tela.
 */
export function failureMayBeSaved(row: RollRow): boolean {
  return isUnsure(row) || (row.sync === "failed" && row.failure?.unsure === true);
}

/** O aviso de falha da linha: o que está na tela, ou o que ainda guarda o lugar (`place`). */
export function noticeOf({ failure, place }: RollRow): RollFailure | null {
  return failure ?? place;
}

/** O aviso da linha terminou: a marcação já foi salva, e dele só fica o lugar, vazio. */
export function noticeIsOver({ place, sync }: RollRow): boolean {
  return place !== null && sync !== "pending";
}

/** O aviso da linha ainda não abriu (RollFailure: waits). */
export function noticeWaits(row: RollRow): boolean {
  return noticeOf(row)?.waits === true;
}

/**
 * Estado inicial a partir dos grupos de getSessionRoll (a ordem de cada grupo é mantida), com o
 * instante do servidor em que o retrato foi feito e como está a aula nele.
 */
export function initRollState(
  groups: RollGroupsInput,
  snapshot: Omit<SnapshotInfo, "clock"> = {},
): RollState {
  const rows: Record<string, RollRow> = {};
  const order: Record<RollGroupName, string[]> = { main: [], onLeave: [], dropIns: [], others: [] };
  for (const group of ["main", "onLeave", "dropIns", "others"] as const) {
    for (const student of groups[group]) {
      // Um aluno aparece num grupo só (buildRoll garante); se repetir, vale o primeiro.
      if (rows[student.studentId]) continue;
      rows[student.studentId] = toRow(student, group);
      order[group].push(student.studentId);
    }
  }
  return {
    rows,
    order,
    serverTime: snapshot.renderedAt ?? 0,
    snapshotAt: snapshot.renderedAt ?? 0,
    removedAt: {},
    cancelled: snapshot.cancelled ?? false,
    closed: snapshot.closed ?? false,
    canSend: snapshot.canSend ?? true,
    changedAt: snapshot.changedAt,
    denied: null,
    list: null,
    lost: [],
    savedVersion: 0,
    unannounced: { saved: 0, cleared: 0, failed: [], unsure: [] },
    announcement: { text: "", version: 0 },
  };
}

/** O toque não muda nada: a escolha já é a que a tela mostra (nunca desmarca por engano). */
export function isNoop(row: RollRow, status: AttendanceStatus | null): boolean {
  return row.shown === status;
}

function request(
  state: RollState,
  id: number,
  entries: readonly RollEntry[],
  keepPlace = false,
): RollState {
  let rows: Record<string, RollRow> | null = null;
  for (const entry of entries) {
    const row = state.rows[entry.studentId];
    if (!row) continue;
    rows ??= { ...state.rows };
    rows[entry.studentId] = {
      ...row,
      shown: entry.status,
      latest: id,
      sync: "pending",
      failure: null,
      place: keepPlace ? noticeOf(row) : null,
    };
  }
  return rows ? { ...state, rows } : state;
}

function addDropIn(state: RollState, id: number, student: DropInCandidate): RollState {
  if (state.rows[student.id]) {
    return request(state, id, [{ studentId: student.id, status: "present" }]);
  }
  const row: RollRow = {
    studentId: student.id,
    fullName: student.fullName,
    registrationNumber: student.registrationNumber,
    studentStatus: null,
    archived: false,
    minor: student.minor,
    experimental: false,
    group: "dropIns",
    dropIn: true,
    saved: null,
    fromClosing: false,
    shown: "present",
    latest: id,
    // Toda requisição anterior deste aluno já terminou, foi recusada ou foi superada pela remoção
    // confirmada (que era a última dele): com o seq, nenhuma muda mais o banco, e a resposta dela,
    // se ainda chegar, não diz nada sobre esta linha nova.
    confirmed: id - 1,
    // Incluído de novo depois de uma remoção confirmada: o banco não tem o aluno desde a remoção.
    // Um retrato mais velho que ela (cache de voltar/avançar) ainda o traz presente, e não pode
    // passar por cima do que a aba sabe (nem tirar a falha da inclusão).
    confirmedAt: state.removedAt[student.id] ?? 0,
    sync: "pending",
    failure: null,
    place: null,
    unsureAfter: null,
    unsureReq: 0,
  };
  const rows = { ...state.rows, [row.studentId]: row };
  const dropIns = [...state.order.dropIns, row.studentId].sort((a, b) =>
    byName(rows[a] as RollRow, rows[b] as RollRow),
  );
  // Incluído de novo depois de uma remoção: a lápide sai (o instante dela ficou na linha).
  const { [row.studentId]: _removed, ...removedAt } = state.removedAt;
  return { ...state, rows, order: { ...state.order, dropIns }, removedAt };
}

/**
 * Tira a linha da chamada. Fica guardado desde quando o banco não tem a marcação (removedAt: o avulso
 * removido, incluído de novo e recusado sai sem outra remoção confirmada).
 */
function removeRow(state: RollState, studentId: string): RollState {
  const row = state.rows[studentId];
  if (!row) return state;
  const rows = { ...state.rows };
  delete rows[studentId];
  const goneAt = row.saved === null ? row.confirmedAt : 0;
  return {
    ...state,
    rows,
    order: { ...state.order, [row.group]: state.order[row.group].filter((id) => id !== studentId) },
    removedAt:
      goneAt > (state.removedAt[studentId] ?? 0)
        ? { ...state.removedAt, [studentId]: goneAt }
        : state.removedAt,
  };
}

/** O que a resposta de um envio mudou: linhas, remoções e anúncios. */
type Outcome = {
  rows: Record<string, RollRow>;
  saved: number;
  /** Marcações apagadas (status null confirmado). */
  cleared: number;
  /** Quem o banco recusou (nada foi gravado). */
  failed: string[];
  /** Quem ficou sem confirmação (pode ter sido gravado). */
  unsure: string[];
  /** Quem sai da chamada (leavesWhenCleared), com o instante do servidor da remoção. */
  removed: { studentId: string; at: number | undefined }[];
};

function newOutcome(state: RollState): Outcome {
  return {
    rows: { ...state.rows },
    saved: 0,
    cleared: 0,
    failed: [],
    unsure: [],
    removed: [],
  };
}

/**
 * Sem marcação, a linha não tem por que ficar na chamada: o avulso só está nela porque treinou, e
 * quem saiu da lista (arquivado, inativo, cancelado) só porque foi marcado (e o banco não aceita
 * marcação nova dele). Os outros são da turma e continuam, sem marcação.
 */
function leavesWhenCleared(row: RollRow): boolean {
  return row.group === "dropIns" || row.group === "others";
}

/**
 * Anota a falha nova de uma linha para o anúncio: recusada ou sem confirmação. A que continua saindo
 * sozinha não é dita de novo a cada tentativa: o leitor de tela já ouviu na primeira (a do toque ou,
 * com a página recarregada, a do primeiro envio), e ouve quando ela é salva ou passa a esperar a
 * pessoa.
 */
function noteFailure(outcome: Outcome, situation: Situation, row: RollRow): void {
  const { failure } = row;
  if (!failure) return;
  if ((failure.tap?.sends ?? 0) > 1 && goesAlone(situation, failure)) return;
  (failure.unsure ? outcome.unsure : outcome.failed).push(row.fullName);
}

/** Aplica o resultado às linhas (tira quem saiu da chamada) e junta os anúncios. */
function settle(state: RollState, outcome: Outcome, result: RecordAttendanceResult): RollState {
  const removedAt = { ...state.removedAt };
  for (const { studentId, at } of outcome.removed) {
    if (at !== undefined) removedAt[studentId] = at;
  }
  let next: RollState = {
    ...state,
    rows: outcome.rows,
    removedAt,
    denied: result.ok ? null : state.denied,
    serverTime:
      result.ok && result.at !== undefined
        ? Math.max(state.serverTime, result.at)
        : state.serverTime,
  };
  for (const { studentId } of outcome.removed) next = removeRow(next, studentId);
  const { saved, cleared, failed, unsure } = outcome;
  if (saved === 0 && cleared === 0 && failed.length === 0 && unsure.length === 0) return next;
  return {
    ...next,
    savedVersion: saved + cleared > 0 ? state.savedVersion + 1 : state.savedVersion,
    unannounced: {
      ...state.unannounced,
      saved: state.unannounced.saved + saved,
      cleared: state.unannounced.cleared + cleared,
      failed: [...state.unannounced.failed, ...failed],
      unsure: [...state.unannounced.unsure, ...unsure],
    },
  };
}

/**
 * Gravação confirmada de uma marcação: é o que o banco tem agora. Uma resposta mais antiga que a
 * última já aplicada nunca volta o `saved` para trás: com o seq da aba, o banco ignorou a marcação
 * dela, ou a aplicou antes da mais nova.
 */
function confirm(row: RollRow, entry: OutboxEntry, at: number | undefined, stale = false): RollRow {
  if (entry.request <= row.confirmed) return row;
  // Gravação mais velha que o retrato mais novo: o banco tem o que o retrato mostra (a linha já
  // tem esse `saved`); só fica registrado que esta requisição terminou bem.
  if (stale) return { ...row, confirmed: entry.request };
  return {
    ...row,
    saved: entry.status,
    fromClosing: false,
    confirmed: entry.request,
    confirmedAt: at ?? 0,
  };
}

/**
 * A resposta de gravação é mais velha que o retrato mais novo que a chamada já aplicou, e a linha
 * ainda tem o que esse retrato mostra (nenhuma gravação confirmada depois dele mudou o `saved`).
 */
function olderThanSnapshot(
  state: RollState,
  row: RollRow,
  result: RecordAttendanceResult,
): boolean {
  return (
    result.ok &&
    result.at !== undefined &&
    result.at < state.snapshotAt &&
    row.confirmedAt <= state.snapshotAt
  );
}

/**
 * Gravação confirmada da requisição `request`: a dúvida das requisições sem resposta iguais ou
 * mais velhas acaba (o banco ignora a marcação mais velha da mesma aba que chegar depois).
 */
function clearDoubtUpTo(row: RollRow, request: number): RollRow {
  return row.unsureAfter !== null && request >= row.unsureReq
    ? { ...row, unsureAfter: null, unsureReq: 0 }
    : row;
}

/** A linha fica em dúvida pela requisição sem resposta `request`, a partir de `after`. */
function doubt(row: RollRow, request: number, after: number): RollRow {
  return {
    ...row,
    unsureAfter: Math.max(row.unsureAfter ?? 0, after),
    unsureReq: Math.max(row.unsureReq, request),
  };
}

/**
 * O sucesso não garante que o banco ficou com esta marcação: ela é a mesma de novo (`resend`, o
 * mesmo seq), e nem toda marcação do envio mudou alguma coisa. Então o banco pode ter ignorado esta
 * porque a primeira já tinha chegado, e outro aparelho pode ter mudado o aluno depois dela. Só um
 * retrato feito depois diz o que ficou (a resposta não diz quais foram ignoradas).
 */
function ambiguous(
  entry: OutboxEntry,
  entries: readonly OutboxEntry[],
  result: RecordAttendanceResult,
): boolean {
  return entry.resend === true && result.ok && result.saved < entries.length;
}

/**
 * O que o banco tem do aluno quando ele recusa a marcação. "Inativo" é a recusa de quem não tem
 * marcação na aula (mudar a que já existe vale para qualquer aluno): a que a linha conhecia já foi
 * apagada, por exemplo por uma remoção que estava a caminho quando a página recarregou.
 */
function savedWhenRefused(
  row: RollRow,
  entries: readonly OutboxEntry[],
  code: string | undefined,
): AttendanceStatus | null {
  return code === "student_not_eligible" && entries.length === 1 ? null : row.saved;
}

/** A falha de uma marcação enviada. `code`: a chave da recusa; sem ela, não houve resposta. */
function failureOf(entry: OutboxEntry, message: string, code?: string): RollFailure {
  const { status, seq, tap, unsent } = entry;
  return {
    message,
    status,
    unsure: code === undefined,
    ...(code !== undefined ? { code } : {}),
    ...(seq !== undefined ? { seq } : {}),
    ...(tap ? { tap } : {}),
    ...(unsent ? { unsent } : {}),
  };
}

/** Aula cancelada: o banco não tem nem aceita marcação nela, então nada ficou sem salvar. */
function cancelledRow(row: RollRow): RollRow {
  return {
    ...row,
    shown: row.saved,
    sync: "idle",
    failure: null,
    place: null,
    unsureAfter: null,
    unsureReq: 0,
  };
}

/** O aviso desta falha espera a lista parar: ele não está na tela, e a falha não é a resposta na hora ao toque. */
function opensLater({ place }: RollRow, { tap }: OutboxEntry, now: number | undefined): boolean {
  if (place) return place.waits === true;
  return now !== undefined && tap !== undefined && now - tap.at > ROLL_INSTANT_MS;
}

function resolve(
  state: RollState,
  entries: readonly OutboxEntry[],
  result: RecordAttendanceResult,
  now?: number,
): RollState {
  const outcome = newOutcome(state);
  const { rows } = outcome;
  // Sem a chave do banco, a requisição pode ter sido gravada (sem conexão, a resposta se perdeu):
  // só a recusa do banco diz que nada foi gravado (tudo ou nada).
  const unanswered = !result.ok && result.code === undefined;

  for (const entry of entries) {
    const row = rows[entry.studentId];
    if (!row) continue;
    const isLatest = entry.request === row.latest;
    if (result.ok) {
      // Sucesso, mesmo de requisição superada: o banco tem esta marcação, ou uma mais nova desta
      // aba (o seq). A dúvida das requisições sem resposta mais velhas acaba. A linha com falha
      // mostra o que o banco tem.
      const stale = olderThanSnapshot(state, row, result);
      let updated = clearDoubtUpTo(confirm(row, entry, result.at, stale), entry.request);
      if (updated.sync === "failed") updated = { ...updated, shown: updated.saved };
      if (isLatest) {
        if (entry.status === null) outcome.cleared += 1;
        else outcome.saved += 1;
        if (entry.status === null && leavesWhenCleared(row) && (!stale || updated.saved === null)) {
          // Marcação apagada: o avulso e quem já tinha saído da lista saem da chamada.
          outcome.removed.push({ studentId: row.studentId, at: result.at });
          continue;
        }
        // A última escolha da linha foi gravada: a tela mostra o que o banco tem agora. Com a
        // resposta mais velha que o retrato, o banco é o que o retrato mostra.
        updated = stale
          ? {
              ...updated,
              shown: updated.saved,
              sync: updated.saved === entry.status ? "saved" : "idle",
              failure: null,
            }
          : { ...updated, shown: entry.status, sync: "saved", failure: null };
        if (ambiguous(entry, entries, result)) {
          updated = doubt(updated, entry.request, result.at ?? state.serverTime);
        }
      }
      rows[entry.studentId] = updated;
      continue;
    }
    if (state.cancelled) {
      if (isLatest) rows[entry.studentId] = cancelledRow(row);
      continue;
    }
    // Requisição igual ou mais velha que uma gravação já confirmada: com o seq, o banco ficou com
    // a confirmada, e a falha desta não muda nada.
    if (entry.request <= row.confirmed) {
      if (isLatest)
        rows[entry.studentId] = { ...row, shown: row.saved, sync: "idle", failure: null };
      continue;
    }
    // A dúvida vale a partir do instante mais novo que a chamada conhecia quando a requisição
    // saiu.
    const doubted = unanswered ? doubt(row, entry.request, state.serverTime) : row;
    if (isLatest) {
      // Falhou a última escolha: a tela volta ao que o banco tem.
      const saved = savedWhenRefused(row, entries, result.code);
      if (!isUnsure(doubted) && entry.status === saved) {
        // O banco já tem essa marcação (uma requisição anterior gravou e toda requisição teve
        // resposta): nada ficou sem salvar.
        rows[entry.studentId] = { ...row, shown: row.saved, sync: "idle", failure: null };
      } else {
        const failed: RollRow = {
          ...doubted,
          saved,
          fromClosing: saved !== null && row.fromClosing,
          shown: saved,
          sync: "failed",
          failure: {
            ...failureOf(entry, result.error, result.code),
            ...(opensLater(row, entry, now) ? { waits: true } : {}),
          },
          place: null,
        };
        rows[entry.studentId] = failed;
        noteFailure(outcome, state, failed);
      }
    } else if (doubted !== row) {
      // Falha de requisição superada: a requisição mais nova decide o que a tela mostra, mas a
      // superada pode ter sido gravada, e a linha fica em dúvida.
      rows[entry.studentId] = doubted;
    }
  }
  return settle(state, outcome, result);
}

/** Insere o id na lista do grupo mantendo a ordem por nome (como buildRoll e addDropIn). */
function insertByName(ids: readonly string[], rows: Record<string, RollRow>, id: string): string[] {
  return [...ids.filter((other) => other !== id), id].sort((a, b) =>
    byName(rows[a] as RollRow, rows[b] as RollRow),
  );
}

/**
 * A linha sabe mais que o retrato: a última gravação confirmada dela foi feita depois do instante
 * do retrato. Sem `renderedAt` (ou sem o instante da gravação), vale o retrato.
 */
function confirmedAfter(row: RollRow, renderedAt: number | undefined): boolean {
  return renderedAt !== undefined && row.confirmedAt > renderedAt;
}

/**
 * O retrato diz o que o banco tem para uma linha em dúvida: sem dúvida, sem o instante do
 * retrato (o retrato manda), ou feito depois do instante em que a requisição sem resposta saiu.
 * Um retrato mais velho (cache de voltar/avançar) não sabe dela.
 */
function settlesDoubt(row: RollRow, renderedAt: number | undefined): boolean {
  return row.unsureAfter === null || renderedAt === undefined || renderedAt > row.unsureAfter;
}

/**
 * A trava: a marcação parada pode sair sem um toque nela, se ninguém mudou o aluno. Sem a leitura que
 * diz isso (`system` undefined), ainda pode.
 */
function passesLock(situation: Situation, { unsure, status, tap, system }: RollFailure): boolean {
  const { cancelled, closed, canSend, denied } = situation;
  return (
    canSend &&
    !cancelled &&
    !closed &&
    !denied &&
    unsure &&
    status !== null &&
    tap !== undefined &&
    (system === undefined || system === "same")
  );
}

/**
 * A marcação parada sai sozinha quando a tela conseguir ler o banco. É o que a tela promete a quem
 * espera o sinal voltar (failureReason).
 */
function goesAlone(situation: Situation, failure: RollFailure): boolean {
  return passesLock(situation, failure) && (failure.tap?.sends ?? 0) < ROLL_RESEND_MAX;
}

/**
 * A marcação que esperou demais na fila e voltou sem sair (`unsent`), mas sai sozinha assim que a tela ler o
 * banco: para quem marcou, ela ainda está a caminho.
 */
export function stillGoing(state: RollState, { failure }: RollRow): boolean {
  return failure?.unsent === true && goesAlone(state, failure);
}

/**
 * Uma marcação mais velha desta aba, diferente da que a pessoa quer, ficou sem resposta e ainda pode
 * chegar ao banco: o relógio da aba não passou dela.
 */
function olderMayArrive({ failure, studentId }: RollRow, clock: SnapshotInfo["clock"]): boolean {
  const applied = clock?.[studentId] ?? 0;
  return !!failure?.tap?.mine.some(({ status, seq }) => status !== failure.status && seq > applied);
}

/**
 * O que a leitura diz do aluno de uma marcação que falhou. `read` é o que ela mostra dele agora. Com o
 * relógio da aba (`clock`), a conta é exata: depois da última marcação desta aba que o banco aplicou,
 * só outra pessoa mudaria o aluno; se nenhuma das que ficaram sem resposta foi aplicada, vale o que
 * havia no toque. Não dá para dizer (undefined) sem o toque guardado, nem sem o relógio quando uma
 * mais velha desta aba pode ter chegado. A falta do fechamento vem dita pelo banco (`fromClosing`): a
 * que outra pessoa marcou antes de fechar é igual na tela, e conta como mudança dela.
 */
function systemView(
  studentId: string,
  failure: Pick<RollFailure, "status" | "seq" | "tap"> | null,
  read: Pick<RollRow, "saved" | "fromClosing">,
  {
    closed,
    changedAt,
    clock,
  }: Pick<RollState, "closed" | "changedAt"> & Pick<SnapshotInfo, "clock">,
): SystemView | undefined {
  if (!failure?.tap) return undefined;
  const { before, mine, changedAt: known = changedAt } = failure.tap;
  // Fechar também muda a aula, e isso a chamada já diz de outro jeito.
  const same = closed || known === changedAt ? "same" : "reopened";
  if (read.saved === failure.status) return same;
  const older = mine.map((mark) => mark.status);
  if (!clock && mine.length > 0 && [before, ...older].includes(read.saved)) return undefined;
  const arrived = clock && [...mine, failure].find((mark) => mark.seq === clock[studentId]);
  if (read.saved === (arrived ? arrived.status : before)) return same;
  return read.fromClosing ? "closed" : "changed";
}

/**
 * "Marcar todos presentes" só vale para quem continua sem marcação. A que ficou sem resposta, ou guardada quando a
 * página recarregou, e cujo aluno outra pessoa marcou: não há o que perguntar, porque o mestre não escolheu nada para
 * ele. A linha fica com o que está no sistema, como a fila já faz (checkQueued: yielded).
 */
function gaveWay({ tap, system }: RollFailure, saved: AttendanceStatus | null): boolean {
  return tap?.all === true && system === "changed" && saved !== null;
}

/** O que a fila leu do banco para decidir o que sai. */
export type QueueReading = { groups: RollGroupsInput; renderedAt: number } & Pick<
  SnapshotInfo,
  "cancelled" | "closed" | "changedAt" | "clock"
>;

/**
 * A trava, para a marcação que esperou na fila e para as de "Marcar todos presentes". Com o que o banco tem
 * agora:
 * - `send`: ninguém mudou o aluno nem a aula desde o toque. Vale também para "Remover avulso" e "Desfazer
 *   marcações": elas ainda não tinham saído;
 * - `ask`: mudou, e só a pessoa decide. A leitura seguinte da tela pergunta;
 * - `yielded`: "Marcar todos" não mexe em quem outra pessoa já marcou, e a linha mostra o que está no sistema.
 */
export function checkQueued(
  entries: readonly OutboxEntry[],
  { groups, renderedAt, cancelled = false, closed = false, changedAt, clock }: QueueReading,
): { send: OutboxEntry[]; ask: OutboxEntry[]; yielded: YieldedMark[] } {
  const marks = new Map(
    [...groups.main, ...groups.onLeave, ...groups.dropIns, ...groups.others].map(
      ({ studentId, mark }) => [studentId, mark],
    ),
  );
  const send: OutboxEntry[] = [];
  const ask: OutboxEntry[] = [];
  const yielded: YieldedMark[] = [];
  for (const entry of entries) {
    const { studentId, request } = entry;
    const all = entry.all || entry.tap?.all;
    const mark = marks.get(studentId);
    const read = { saved: mark?.status ?? null, fromClosing: mark?.fromClosing ?? false };
    // A chamada que já estava fechada no toque não conta: quem corrige sabe disso.
    const known = entry.tap?.changedAt ?? changedAt;
    const over = cancelled || (closed && known !== changedAt);
    const system = systemView(studentId, entry, read, { closed, changedAt, clock });
    const free = system === "same" || (all && (read.saved === null || system === "reopened"));
    if (!over && free) send.push(entry);
    else if (!over && all && system === "changed") {
      yielded.push({ studentId, request, ...read, readAt: renderedAt });
    } else ask.push(entry);
  }
  return { send, ask, yielded };
}

/**
 * Leva uma linha do estado para o retrato novo (`rows` e `order`, que esta função muda). O que o
 * banco tem (`saved`) vem do retrato, ou da própria linha quando ela confirmou uma gravação
 * depois do retrato. Então:
 * - a caminho: a tela continua mostrando a escolha;
 * - falhou: a tela mostra o que o banco tem, e a falha continua com o "Tentar de novo" e com o que a
 *   leitura diz do aluno (systemView). Se o banco já tem a marcação que não foi salva (outro aparelho
 *   gravou, ou a gravação chegou e só a resposta se perdeu), nada ficou sem salvar e a falha sai, e o
 *   lugar dela espera a lista parar (`place`). Com a linha em dúvida, só um retrato feito depois da
 *   requisição sem resposta pode dizer isso (settlesDoubt). E, com uma mais velha desta aba ainda
 *   podendo chegar (olderMayArrive), a marcação sai sozinha mais uma vez: com o seq dela aplicado, o
 *   banco ignora a mais velha. A de "Marcar todos presentes" também sai quando outra pessoa marcou o aluno
 *   (gaveWay);
 * - parada: a tela mostra o que o banco tem (o "Salvo" continua se nada mudou).
 * Linha que o retrato não tem: a caminho, continua na tela até a resposta; com a inclusão de um
 * avulso que falhou, continua com o "Tentar de novo" (a pessoa ainda pode incluí-lo); com uma
 * gravação confirmada depois do retrato (o retrato não sabe dela), continua. Outra falha
 * sai: um aluno da lista que o retrato não traz (arquivado ou inativado em outro aparelho) não
 * pode mais ser marcado (a marcação que ninguém leu que não entrou vai para `lost`), e a remoção de um
 * avulso que o banco já não tem já aconteceu. Parada,
 * continua só se gravou depois do retrato (avulso incluído depois dele). A linha em dúvida
 * continua como está enquanto o retrato não a resolve.
 * Aula cancelada no retrato: o banco não tem nem aceita marcação, então a linha volta ao retrato,
 * sem falha nem dúvida, e quem o retrato não traz sai (a resposta que ainda chegar não muda nada).
 */
function carry(
  rows: Record<string, RollRow>,
  order: Record<RollGroupName, string[]>,
  row: RollRow,
  snapshot: Situation & Pick<SnapshotInfo, "renderedAt" | "changedAt" | "clock">,
): void {
  const id = row.studentId;
  const base = rows[id];
  const { renderedAt, cancelled, clock } = snapshot;
  const requests = {
    latest: row.latest,
    confirmed: row.confirmed,
    confirmedAt: row.confirmedAt,
  };
  if (cancelled) {
    if (base) rows[id] = { ...base, ...requests };
    return;
  }
  const settled = settlesDoubt(row, renderedAt);
  const fresher = confirmedAfter(row, renderedAt);
  const wanted = row.failure?.status ?? null;
  /** A falha, com o que esta leitura diz do aluno. */
  const viewed = (read: Pick<RollRow, "saved" | "fromClosing">): RollFailure | null =>
    row.failure && settled
      ? { ...row.failure, system: systemView(id, row.failure, read, snapshot) }
      : row.failure;
  if (!base) {
    const keep =
      row.sync === "pending" ||
      !settled ||
      fresher ||
      (row.sync === "failed" && row.group === "dropIns" && wanted !== null);
    if (!keep) return;
    // O retrato traz todo aluno com marcação: quem não está nele não tinha marcação no banco
    // quando ele foi feito. Fica só o que a aba soube depois (gravação confirmada depois do
    // retrato) e a escolha que ainda está a caminho; o `saved` velho sairia como "o banco já tem
    // esta marcação" numa recusa, e a tela mostraria "Salvo" sem nada no banco.
    const known =
      settled && !fresher
        ? {
            ...row,
            saved: null,
            fromClosing: false,
            ...(row.sync === "pending" ? {} : { shown: null }),
          }
        : row;
    const failure = viewed(known);
    rows[id] = settled ? { ...known, failure, unsureAfter: null, unsureReq: 0 } : known;
    order[row.group] = insertByName(order[row.group], rows, id);
    return;
  }
  const { saved, fromClosing } = fresher ? row : base;
  const kept = {
    ...requests,
    saved,
    fromClosing,
    shown: saved,
    place: row.place,
    unsureAfter: settled ? null : row.unsureAfter,
    unsureReq: settled ? 0 : row.unsureReq,
  };
  switch (row.sync) {
    case "pending":
      rows[id] = { ...base, ...kept, shown: row.shown, sync: "pending" };
      return;
    case "failed": {
      const failure = viewed(kept);
      const again = failure && goesAlone(snapshot, failure) && olderMayArrive(row, clock);
      rows[id] =
        settled && ((saved === wanted && !again) || (failure && gaveWay(failure, saved)))
          ? { ...base, ...kept, place: row.failure }
          : { ...base, ...kept, sync: "failed", failure };
      return;
    }
    case "saved":
      rows[id] = { ...base, ...kept, sync: saved === row.saved ? "saved" : "idle" };
      return;
    case "idle":
      rows[id] = { ...base, ...kept };
      return;
  }
}

/**
 * Quem saiu da chamada (leavesWhenCleared): o retrato feito antes da remoção confirmada ainda traz
 * a marcação dele, que já não existe. O avulso e quem saiu da lista ficam de fora; quem o retrato
 * já traz na turma (matriculado ou reativado em outro aparelho) fica, sem ela. Remoções que o
 * retrato já conhece (feito depois delas) não precisam mais ficar guardadas. Sem `renderedAt`, o
 * retrato manda.
 */
function withoutRemoved(
  groups: RollGroupsInput,
  removedAt: Record<string, number>,
  renderedAt: number | undefined,
): { groups: RollGroupsInput; removedAt: Record<string, number> } {
  if (renderedAt === undefined) return { groups, removedAt: {} };
  const pending = Object.fromEntries(Object.entries(removedAt).filter(([, at]) => at > renderedAt));
  if (Object.keys(pending).length === 0) return { groups, removedAt: pending };
  const stays = (s: RollStudent) => !Object.hasOwn(pending, s.studentId);
  const unmarked = (s: RollStudent) => (stays(s) ? s : { ...s, mark: null });
  return {
    groups: {
      main: groups.main.map(unmarked),
      onLeave: groups.onLeave.map(unmarked),
      dropIns: groups.dropIns.filter(stays),
      others: groups.others.filter(stays),
    },
    removedAt: pending,
  };
}

const sameList = (a: RollState["order"], b: RollState["order"]) =>
  (Object.keys(a) as RollGroupName[]).every((group) => a[group].join() === b[group].join());

/**
 * As linhas que já estão na tela, com o que o retrato diz de cada uma. Quem saiu da lista fica sem marcação,
 * como está no banco, e a parada dele não sai sozinha: o retrato não diz que o aluno está como no toque.
 */
function stay(shown: RollState["rows"], read: RollState["rows"]): RollState["rows"] {
  return Object.fromEntries(
    Object.entries(shown).map(([id, row]): [string, RollRow] => {
      const now = read[id];
      if (now) return [id, { ...now, group: row.group }];
      const failure = row.failure && { ...row.failure, system: undefined };
      const sync = failure ? "failed" : "idle";
      const nothing = {
        saved: null,
        fromClosing: false,
        shown: null,
        unsureAfter: null,
        unsureReq: 0,
      };
      return [id, { ...row, ...nothing, sync, failure }];
    }),
  );
}

/**
 * Um retrato mais velho que o último aplicado (a volta pelo navegador, a página que cruzou com uma
 * leitura da tela) não sabe de nada que a chamada já não saiba: ele traria de volta a marcação que
 * outra pessoa já trocou. Só vale quando a aula está noutra situação nele.
 */
function rebase(
  state: RollState,
  snapshot: RollGroupsInput,
  {
    renderedAt,
    cancelled = false,
    closed = false,
    canSend = true,
    changedAt = state.changedAt,
    clock,
    hold = false,
    page = false,
  }: SnapshotInfo & { hold?: boolean; page?: boolean },
): RollState {
  const denied = page ? state.denied : null;
  const older = renderedAt !== undefined && renderedAt < state.snapshotAt;
  if (older && cancelled === state.cancelled && closed === state.closed) return state;
  const { groups, removedAt } = withoutRemoved(snapshot, state.removedAt, renderedAt);
  const fresh = initRollState(groups);
  const rows = { ...fresh.rows };
  const order = { ...fresh.order };
  const changed: string[] = [];
  const lost = [...state.lost];
  for (const row of Object.values(state.rows)) {
    carry(rows, order, row, {
      renderedAt,
      cancelled,
      closed,
      canSend,
      changedAt,
      denied,
      clock,
    });
    const now = rows[row.studentId];
    if (now?.failure?.system === "changed" && row.failure?.system !== "changed") {
      changed.push(now.fullName);
    }
    const { studentId, fullName, failure } = row;
    // A linha saiu com uma marcação que ninguém leu que não entrou: sem resposta, ou com o aviso por abrir.
    if (!now && !cancelled && failure?.status && (failure.unsure || failure.waits)) {
      lost.push({ studentId, fullName, status: failure.status });
    }
  }
  const next: RollState = {
    ...state,
    rows,
    order,
    removedAt,
    cancelled,
    closed,
    canSend,
    changedAt,
    denied,
    list: null,
    lost,
    unannounced:
      changed.length > 0
        ? {
            ...state.unannounced,
            changed: [...(state.unannounced.changed ?? []), ...changed],
          }
        : state.unannounced,
    serverTime:
      renderedAt !== undefined ? Math.max(state.serverTime, renderedAt) : state.serverTime,
    snapshotAt:
      renderedAt !== undefined ? Math.max(state.snapshotAt, renderedAt) : state.snapshotAt,
  };
  if (!hold || cancelled || sameList(order, state.order)) return next;
  const list = { groups: snapshot, renderedAt, cancelled, closed, canSend, changedAt, clock };
  return { ...next, rows: stay(state.rows, rows), order: state.order, lost: state.lost, list };
}

/** Estas marcações não vão sair: as linhas mostram o que está no sistema, se ninguém tocou nelas depois. */
function yieldMarks(state: RollState, entries: readonly YieldedMark[]): RollState {
  const rows = { ...state.rows };
  for (const { studentId, request: id, saved, fromClosing, readAt } of entries) {
    const row = rows[studentId];
    if (row?.sync !== "pending" || row.latest !== id) continue;
    const confirmedAt = Math.max(row.confirmedAt, readAt);
    rows[studentId] = { ...row, saved, fromClosing, confirmedAt, shown: saved, sync: "idle" };
  }
  return { ...state, rows };
}

function settleSaved(state: RollState): RollState {
  let rows: Record<string, RollRow> | null = null;
  for (const [id, row] of Object.entries(state.rows)) {
    if (row.sync !== "saved") continue;
    rows ??= { ...state.rows };
    rows[id] = { ...row, sync: "idle" };
  }
  return rows ? { ...state, rows } : state;
}

function releasePlaces(held: RollState): RollState {
  const { list, denied } = held;
  const state = list ? { ...rebase(held, list.groups, list), denied, list: null } : held;
  let rows: Record<string, RollRow> | null = null;
  for (const [id, row] of Object.entries(state.rows)) {
    const waits = row.failure?.waits;
    if (!waits && !noticeIsOver(row)) continue;
    rows ??= { ...state.rows };
    rows[id] = {
      ...row,
      place: null,
      failure: row.failure && waits ? { ...row.failure, waits: undefined } : row.failure,
    };
  }
  return rows ? { ...state, rows } : state;
}

/**
 * A chamada só volta para a tela (restore) com a página renderizada para o mesmo usuário da memória
 * (roll-store.ts descarta a de outro usuário): a sessão dele vale de novo. A falha recusada por
 * falta de sessão ou por outra conta conectada passa a dizer que já dá para tentar de novo.
 */
function signedInAgain(rows: Record<string, RollRow>): Record<string, RollRow> {
  let next: Record<string, RollRow> | null = null;
  for (const [id, row] of Object.entries(rows)) {
    const code = row.failure?.code;
    if (row.sync !== "failed" || !row.failure || !code || !SIGN_IN_CODES.includes(code)) continue;
    next ??= { ...rows };
    const { code: _code, ...failure } = row.failure;
    next[id] = { ...row, failure: { ...failure, message: SIGNED_IN_AGAIN } };
  }
  return next ?? rows;
}

function restore(state: RollState, groups: RollGroupsInput, snapshot: SnapshotInfo): RollState {
  const rebased = releasePlaces(settleSaved(rebase(state, groups, snapshot)));
  const next = { ...rebased, rows: signedInAgain(rebased.rows) };
  return {
    ...next,
    // O leitor de tela ouve de novo o que não foi salvo; o que foi salvo enquanto a pessoa
    // estava em outra tela não vira anúncio.
    unannounced: failuresToAnnounce(failedRows(next)),
    announcement: { text: "", version: next.announcement.version },
  };
}

/**
 * A página recarregou com marcações sem confirmação guardadas na aba (o evento "recover"). O leitor
 * de tela ouve só as que ficam esperando a pessoa: as outras saem depois da primeira leitura.
 */
function recover(
  state: RollState,
  entries: readonly OutboxEntry[],
  gone: readonly LostMark[] = [],
): RollState {
  const rows = { ...state.rows };
  for (const entry of entries) {
    const row = rows[entry.studentId];
    if (!row) continue;
    const failure = failureOf(entry, NETWORK_ERROR);
    const read = systemView(row.studentId, failure, row, state);
    // A de "Marcar todos presentes" não pergunta (gaveWay), e quem decide é a leitura: a página pode ser de antes de a
    // marcação chegar ao banco.
    const system = gaveWay({ ...failure, system: read }, row.saved) ? undefined : read;
    rows[entry.studentId] = {
      ...doubt(row, entry.request, state.serverTime),
      latest: entry.request,
      shown: row.saved,
      sync: "failed",
      failure: { ...failure, system, waits: true },
    };
  }
  const next = { ...state, rows, lost: [...state.lost, ...gone] };
  const leaving = new Set(rowsToResend(next).map((row) => row.studentId));
  const waiting = failedRows(next).filter((row) => !leaving.has(row.studentId));
  return { ...next, unannounced: failuresToAnnounce(waiting) };
}

/** O envio sozinho destas marcações acabou (como se já tivessem saído ROLL_RESEND_MAX vezes). */
function holdForTap(state: RollState, studentIds: readonly string[]): RollState {
  const rows = { ...state.rows };
  for (const id of studentIds) {
    const row = rows[id];
    const tap = row?.failure?.tap;
    if (!row?.failure || !tap) continue;
    rows[id] = { ...row, failure: { ...row.failure, tap: { ...tap, sends: ROLL_RESEND_MAX } } };
  }
  return { ...state, rows };
}

/** As falhas que o leitor de tela ouve (de novo) quando a chamada aparece com elas. */
function failuresToAnnounce(failures: readonly RollRow[]): RollState["unannounced"] {
  const names = (which: (failure: RollFailure) => boolean) =>
    failures.filter((row) => row.failure && which(row.failure)).map((row) => row.fullName);
  const changed = names((failure) => failure.system === "changed");
  return {
    saved: 0,
    cleared: 0,
    failed: names((failure) => !failure.unsure),
    unsure: names((failure) => failure.unsure),
    ...(changed.length > 0 ? { changed } : {}),
  };
}

/**
 * Texto do anúncio ao leitor de tela; vazio quando não há nada a dizer. `failed`: quem o banco
 * recusou (nada foi gravado); `unsure`: quem ficou sem confirmação (pode ter sido gravado);
 * `cleared`: quantas foram apagadas; `changed`: quem outra pessoa mudou, com a marcação desta tela
 * ainda sem salvar. Nunca afirma que não foi salvo o que pode estar no banco.
 */
export function announcementText(
  saved: number,
  failed: readonly string[],
  unsure: readonly string[] = [],
  cleared = 0,
  changed: readonly string[] = [],
): string {
  const parts: string[] = [];
  if (saved === 1) parts.push("Marcação salva.");
  else if (saved > 1) parts.push(`${saved} marcações salvas.`);
  if (cleared === 1) parts.push("Marcação desfeita.");
  else if (cleared > 1) parts.push(`${cleared} marcações desfeitas.`);
  if (failed.length === 1) parts.push(`Não foi possível salvar a marcação de ${failed[0]}.`);
  else if (failed.length > 1) parts.push(`${failed.length} marcações não foram salvas.`);
  if (unsure.length === 1) parts.push(`A marcação de ${unsure[0]} ficou sem confirmação.`);
  else if (unsure.length > 1) parts.push(`${unsure.length} marcações ficaram sem confirmação.`);
  if (changed.length === 1) parts.push(`${changed[0]} mudou no sistema: confira na lista.`);
  else if (changed.length > 1) parts.push(changedCountText(changed.length));
  return parts.join(" ");
}

/** Há resultado a anunciar ao leitor de tela? */
export function hasUnannounced(state: RollState): boolean {
  const { saved, cleared, failed, unsure, changed = [] } = state.unannounced;
  return saved + cleared + failed.length + unsure.length + changed.length > 0;
}

function announce(state: RollState): RollState {
  if (!hasUnannounced(state)) return state;
  const { saved, cleared, failed, unsure, changed } = state.unannounced;
  return {
    ...state,
    unannounced: { saved: 0, cleared: 0, failed: [], unsure: [] },
    announcement: {
      text: announcementText(saved, failed, unsure, cleared, changed),
      version: state.announcement.version + 1,
    },
  };
}

export function rollReducer(state: RollState, event: RollEvent): RollState {
  switch (event.type) {
    case "request":
      return request(state, event.request, event.entries, event.keepPlace);
    case "addDropIn":
      return addDropIn(state, event.request, event.student);
    case "discardRow": {
      const row = state.rows[event.studentId];
      // Só some da tela o avulso que o banco não tem, que não está sendo gravado e cuja inclusão
      // foi recusada (sem dúvida: uma inclusão sem resposta pode ter sido gravada).
      if (!row || removeDropInAction(row) !== "discard") return state;
      return removeRow(state, event.studentId);
    }
    case "dismissFailure": {
      const row = state.rows[event.studentId];
      // Desistir só tira a falha da tela: vale quando o banco recusou (nada foi gravado).
      if (!row || row.sync !== "failed" || failureMayBeSaved(row)) return state;
      return {
        ...state,
        rows: { ...state.rows, [row.studentId]: { ...row, sync: "idle", failure: null } },
      };
    }
    case "resolve":
      return resolve(state, event.entries, event.result, event.now);
    case "yield":
      return yieldMarks(state, event.entries);
    case "settleSaved":
      return settleSaved(state);
    case "releasePlaces":
      return releasePlaces(state);
    case "dismissLost":
      return { ...state, lost: [] };
    case "announce":
      return announce(state);
    case "rebase":
      return rebase(state, event.groups, event);
    case "restore":
      return restore(state, event.groups, event);
    case "recover":
      return recover(state, event.entries, event.gone);
    case "holdForTap":
      return holdForTap(state, event.studentIds);
    case "denied":
      return state.denied === event.reason ? state : { ...state, denied: event.reason };
  }
}

// ---------------------------------------------------------------- toques

/**
 * O que um toque em Presente, Falta ou Justificada faz na linha:
 * - "send": grava a marcação (marcação nova; ou a que a tela já mostra numa linha com falha em
 *   dúvida, para o banco ficar igual à tela, já que a mudança que falhou pode ter sido gravada);
 * - "dismiss": a pessoa ficou com o que o banco tem e desiste da mudança que o banco recusou;
 * - "none": a marcação já é a da tela (nunca desmarca por toque repetido).
 * A falha sem resposta nunca vira "dismiss" (failureMayBeSaved), nem depois de um retrato.
 */
export function markTapAction(row: RollRow, status: AttendanceStatus): "send" | "dismiss" | "none" {
  if (!isNoop(row, status)) return "send";
  if (row.sync !== "failed") return "none";
  return failureMayBeSaved(row) ? "send" : "dismiss";
}

/**
 * O que "Remover avulso" faz:
 * - "discard": só tira da tela a inclusão que o banco recusou (nada foi gravado);
 * - "send": apaga no banco (status null). Também para a inclusão sem resposta, que pode ter sido
 *   gravada: apagar o que não existe não muda nada;
 * - "none": a remoção já está a caminho.
 */
export function removeDropInAction(row: RollRow): "send" | "discard" | "none" {
  if (row.group !== "dropIns") return "none";
  const neverSaved = row.saved === null && row.shown === null && row.sync !== "pending";
  if (neverSaved) return failureMayBeSaved(row) ? "send" : "discard";
  return isNoop(row, null) ? "none" : "send";
}

/**
 * Linhas que "Desfazer marcações" apaga no banco (status null), na ordem da tela: as que têm ou
 * podem ter marcação (mayHaveMark) e a falha sem resposta, que pode ter sido gravada (apagar o que
 * não existe não muda nada). Fica de fora a que já está sendo desfeita.
 */
export function clearableRows(state: RollState): RollRow[] {
  return (["main", "onLeave", "dropIns", "others"] as const).flatMap((group) =>
    groupRows(state, group).filter((row) =>
      row.sync === "pending"
        ? row.shown !== null
        : mayHaveMark(row) || (row.sync === "failed" && failureMayBeSaved(row)),
    ),
  );
}

/**
 * Falhas que "Desfazer marcações" só tira da tela: o banco recusou a marcação e não tem nenhuma
 * outra da linha.
 */
export function refusedUnmarkedRows(state: RollState): RollRow[] {
  return failedRows(state).filter((row) => row.shown === null && !failureMayBeSaved(row));
}

/** Confirmação de "Desfazer marcações": o que vai ser apagado. */
export function clearMarksText(count: number): string {
  return count === 1
    ? "A marcação desta aula vai ser apagada."
    : `As ${count} marcações desta aula vão ser apagadas.`;
}

export type ClearStatus = { kind: "pending" | "failed" | "done"; text: string };

/**
 * Depois de confirmar "Desfazer marcações": a caminho, com o que falhou, ou terminado. null quando
 * já há marcação de novo.
 */
export function clearStatus(state: RollState): ClearStatus | null {
  const rows = Object.values(state.rows);
  if (rows.some((row) => row.sync === "pending" && row.shown === null)) {
    return { kind: "pending", text: "Desfazendo as marcações…" };
  }
  if (rows.some((row) => row.sync === "failed" && row.failure?.status === null)) {
    return {
      kind: "failed",
      text: "Não deu para desfazer tudo. O aviso acima da lista diz o que falta.",
    };
  }
  return clearableRows(state).length === 0 ? { kind: "done", text: "Marcações desfeitas." } : null;
}

// ---------------------------------------------------------------- leituras

export type RollLiveCounts = {
  present: number;
  absent: number;
  excused: number;
  /** Alunos da lista principal sem marcação (levam falta ao fechar). */
  unmarked: number;
};

/** Contagens do cabeçalho, pelo que a tela mostra (todas as listas; "Sem marcação" só a principal). */
export function rollCounts(state: RollState): RollLiveCounts {
  const counts: RollLiveCounts = { present: 0, absent: 0, excused: 0, unmarked: 0 };
  for (const row of Object.values(state.rows)) {
    if (row.shown) counts[row.shown] += 1;
    else if (row.group === "main") counts.unmarked += 1;
  }
  return counts;
}

/**
 * Gravações em andamento e linhas com falha. `unsure`: quantas das falhas são "sem confirmação"
 * (podem ter sido gravadas); as outras o banco recusou.
 */
export type RollSyncCounts = { pending: number; failed: number; unsure: number };

/** Gravações em andamento e linhas com falha (e quantas dessas falhas são sem confirmação). */
export function rollSync(state: RollState): RollSyncCounts {
  let pending = 0;
  let failed = 0;
  let unsure = 0;
  for (const row of Object.values(state.rows)) {
    if (row.sync === "pending") pending += 1;
    else if (row.sync === "failed") {
      failed += 1;
      if (row.failure?.unsure) unsure += 1;
    }
  }
  return { pending, failed, unsure };
}

/**
 * Alunos da lista principal sem marcação na tela, para "Marcar todos presentes". Quem tem uma
 * marcação que não foi salva fica de fora: a pessoa já escolheu ("Não salvo: Falta.") e decide
 * com "Tentar de novo"; marcar presente por cima trocaria a escolha sem aviso.
 */
export function unmarkedMainIds(state: RollState): string[] {
  return state.order.main.filter((id) => {
    const row = state.rows[id];
    return row !== undefined && row.shown === null && row.sync !== "failed";
  });
}

/**
 * Algum aluno da lista principal já tem marcação na tela, ou uma marcação à espera de "Tentar de
 * novo": o botão diz "Marcar restantes como presentes".
 */
export function someMainMarked(state: RollState): boolean {
  return state.order.main.some((id) => {
    const row = state.rows[id];
    return row !== undefined && (row.shown !== null || row.sync === "failed");
  });
}

/**
 * Alunos de um grupo com marcação que não foi salva ou está sem confirmação. A que ainda espera a lista
 * parar fica de fora: o grupo recolhido abriria debaixo do dedo.
 */
export function groupFailedCount(state: RollState, group: RollGroupName): number {
  return groupRows(state, group).filter((row) => row.sync === "failed" && !noticeWaits(row)).length;
}

/** Alunos da lista principal com marcação que não foi salva ou está sem confirmação. */
export function mainFailedCount(state: RollState): number {
  return groupFailedCount(state, "main");
}

/** O que falta salvar na lista principal, para o aviso no lugar de "Marcar todos presentes". */
export type MainSaveCounts = {
  /** Falhas que só "Tentar de novo" ou "Tentar todas" salvam. */
  failed: number;
  /** Falhas que saem sozinhas quando o sinal voltar. */
  alone: number;
  /** Alunos que outra pessoa mudou: a pessoa confere um por um. */
  changed: number;
  /** Ainda sendo salvas: a caminho ou na fila. */
  waiting: number;
};

export function mainSaveCounts(state: RollState): MainSaveCounts {
  const counts = { failed: 0, alone: 0, changed: 0, waiting: 0 };
  for (const { sync, failure } of groupRows(state, "main")) {
    if (sync === "pending") counts.waiting += 1;
    if (sync !== "failed" || !failure) continue;
    if (failure.system === "changed") counts.changed += 1;
    else if (goesAlone(state, failure)) counts.alone += 1;
    else counts.failed += 1;
  }
  return counts;
}

/**
 * Ao lado do título de um grupo recolhido ("Afastados (2)"), quantas marcações dele precisam da
 * pessoa: "1 marcação a conferir", "2 marcações a conferir". Vale para a recusada e para a sem
 * confirmação (a linha diz qual é qual), sem afirmar que não foi salva o que pode estar no banco.
 */
export function unsavedCountText(count: number): string {
  return count === 1 ? "1 marcação a conferir" : `${count} marcações a conferir`;
}

/**
 * No lugar de "Marcar todos presentes", quando não sobra ninguém sem marcação: "Todos da lista
 * têm marcação." só quando tudo foi salvo; antes disso, quantas marcações ainda faltam salvar (e o
 * botão que as salva, quando elas não saem sozinhas), quantos alunos conferir, ou quantas ainda estão
 * sendo salvas (nunca o sinal de sucesso com a fila parada atrás de uma requisição sem resposta). Não
 * começa por "Falta" (na chamada, Falta é uma marcação) nem diz que todos têm marcação (a primeira
 * marcação de um aluno pode ser a que não foi salva).
 */
export function markAllDoneText({ failed, alone, changed, waiting }: MainSaveCounts): string {
  const unsaved = failed + alone;
  if (unsaved > 0) {
    const [text, button] =
      unsaved === 1
        ? ["Resta salvar 1 marcação", "Tentar de novo"]
        : [`Restam ${unsaved} marcações para salvar`, "Tentar todas"];
    return failed > 0 ? `${text}: toque em ${button}.` : `${text}.`;
  }
  if (changed > 0) {
    return changed === 1
      ? "Resta conferir 1 aluno na lista."
      : `Restam ${changed} alunos para conferir na lista.`;
  }
  if (waiting > 0) {
    return waiting === 1
      ? "1 marcação ainda está sendo salva."
      : `${waiting} marcações ainda estão sendo salvas.`;
  }
  return "Todos da lista têm marcação.";
}

/**
 * Por que "Confirmar e fechar" não fechou: o banco respondeu e a gravação caiu, ele não respondeu, ou não deixou
 * ler a chamada. Só a primeira a pessoa pode passar por cima.
 */
export type CloseHeld = "refused" | "unanswered" | Denial;

/** Fechar também pede leitura do banco: enquanto ela não vem, a chamada com marcação parada fica aberta. */
const CLOSE_HELD: Record<Exclude<CloseHeld, "refused">, string> = {
  unanswered:
    "Sem resposta do servidor: a chamada continua aberta. Confirme de novo quando o sinal voltar.",
  signed_out: "Sua sessão expirou: a chamada continua aberta. Toque em Entrar de novo.",
  other_account:
    "Outra conta entrou neste aparelho: a chamada continua aberta. Toque em Entrar de novo para voltar à sua conta.",
  no_access:
    "Esta conta não vê mais esta chamada, e ela continua aberta. Fale com o dono da academia.",
};
/** O que segura a chamada aberta, dito na confirmação. Vazio: nada segura, ou foi a gravação que caiu. */
export function closeHeldText(held: CloseHeld | null): string {
  return held && held !== "refused" ? CLOSE_HELD[held] : "";
}

/** A tela não lê mais a chamada, e entrar de novo resolve. */
export function asksToSignIn(why: CloseHeld | null): boolean {
  return why === "signed_out" || why === "other_account";
}

/**
 * Confirmação de "Fechar chamada" com falha na lista: o que falta e onde resolver. Quem fecha assim dá
 * falta a quem treinou. Com aluno que outra pessoa mudou, manda conferir: "Tentar de novo" passaria por
 * cima dela. `held`: a pessoa confirmou, e a chamada não fechou.
 */
export function closeFailureText(
  failures: { text: string; count: number; changed: number; signIn?: boolean },
  held: CloseHeld | null = null,
): string {
  const { text, count, changed, signIn } = failures;
  const open = closeHeldText(held);
  if (open) return `${text} ${open}`;
  const one = count === 1;
  const save = one ? "Para salvá-la" : "Para salvá-las";
  const how =
    changed > 0
      ? changedCountText(changed)
      : signIn
        ? `${save}, toque em Entrar de novo, acima da lista.`
        : one
          ? `${save}, toque em Tentar de novo na lista.`
          : `${save}, toque em Tentar todas, acima da lista.`;
  const next = held ? ` Se confirmar de novo, a chamada fecha sem ${one ? "ela" : "elas"}.` : "";
  return `${text} ${how}${next}`;
}

/** Confirmação de "Fechar chamada": quem da lista principal ainda leva falta. */
export function closeListText(listSize: number, unmarked: number): string {
  if (listSize === 0) return "Nenhum aluno na lista: ninguém leva falta.";
  return unmarked === 0
    ? "Todos os alunos da lista já têm marcação."
    : `Sem marcação agora: ${formatStudentCount(unmarked)}.`;
}

/** A página fica na academia da chamada ("/app/<slug>" ou abaixo dela)? */
export function isAcademyPath(pathname: string, slug: string): boolean {
  const base = `/app/${slug}`;
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Marcações de uma chamada que a pergunta antes de seguir um link do app para `pathname` cita
 * (tudo 0 = não pergunta): as que o banco recusou (`refused`) e as que não têm confirmação
 * (`unconfirmed`: sem resposta, ou ainda a caminho). Na academia da chamada, só as que falharam
 * com a chamada na tela (`onScreen`): a fila continua fora da chamada, e o aviso do topo das
 * páginas da academia mostra o que falhar depois; a chamada que já saiu da tela já está no aviso.
 * Fora da academia (início geral, conta, plataforma, outra academia), também as que ainda estão a
 * caminho: lá o aviso não aparece.
 */
export function leaveWarningCounts(
  pathname: string,
  slug: string,
  sync: RollSyncCounts,
  onScreen = true,
): { refused: number; unconfirmed: number } {
  const refused = sync.failed - sync.unsure;
  if (isAcademyPath(pathname, slug)) {
    return onScreen ? { refused, unconfirmed: sync.unsure } : { refused: 0, unconfirmed: 0 };
  }
  return { refused, unconfirmed: sync.unsure + sync.pending };
}

/** A linha tem (ou pode ter) marcação: na tela, no banco ou a caminho. */
function mayHaveMark(row: RollRow): boolean {
  return row.shown !== null || row.saved !== null || row.sync === "pending";
}

/** A chamada tem (ou pode ter) alguma marcação: "Cancelar aula" só aparece sem nenhuma. */
export function hasAnyMark(state: RollState): boolean {
  return Object.values(state.rows).some(mayHaveMark);
}

/** Linhas com gravação que falhou, na ordem da tela (lista principal, afastados, avulsos, saíram). */
export function failedRows(state: RollState): RollRow[] {
  return noticeRows(state).filter((row) => row.sync === "failed" && row.failure);
}

/** Linhas com um aviso de falha na tela, também o que só guarda o lugar (noticeOf), na mesma ordem. */
export function noticeRows(state: RollState): RollRow[] {
  return (["main", "onLeave", "dropIns", "others"] as const).flatMap((group) =>
    groupRows(state, group).filter((row) => noticeOf(row)),
  );
}

/**
 * O que espera a lista parar ("releasePlaces"). null: nada. Vazio: só avisos que terminaram. Senão, o que
 * chegou: a cada chegada o texto muda, e a pausa recomeça dali.
 */
export function heldForCalm(state: RollState): string | null {
  const rows = noticeRows(state);
  const arrived = rows.filter((row) => row.failure && noticeWaits(row)).map((row) => row.studentId);
  if (state.list) arrived.push(`lista ${state.list.renderedAt}`);
  if (arrived.length > 0) return arrived.join();
  return rows.some(noticeIsOver) ? "" : null;
}

/**
 * A próxima leitura precisa trazer o relógio da aba: alguma marcação ficou sem resposta, e só ele diz
 * se ela chegou (systemView).
 */
export function needsTabClock(state: RollState): boolean {
  return failedRows(state).some(
    ({ failure }) => failure?.tap && (failure.unsure || failure.tap.mine.length > 0),
  );
}

/**
 * As marcações paradas que podem sair sem ninguém tocar nelas, na ordem da tela. A recusada,
 * "Desfazer marcações" e "Remover avulso" esperam a pessoa, e nada sai sozinho para uma chamada
 * fechada: quem fechou viu o número de faltas. Só valem as que a última leitura já comparou.
 * `closing`: a pessoa tocou em "Fechar chamada". A trava é a mesma, sem o limite de envios.
 */
export function rowsToResend(state: RollState, closing = false): RollRow[] {
  const passes = closing ? passesLock : goesAlone;
  return failedRows(state).filter(
    ({ failure }) => failure?.system === "same" && passes(state, failure),
  );
}

/** As marcações paradas de que a tela já disse o motivo: a recusada, e a do aluno ou da aula que mudou. */
export function explainedIds(state: RollState): Set<string> {
  const known = failedRows(state).filter(
    ({ failure }) => failure?.system !== "same" && (failure?.system || !failure?.unsure),
  );
  return new Set(known.map((row) => row.studentId));
}

/** O toque desta marcação é de QUEUE_MAX_AGE_MS atrás ou menos, no relógio do aparelho. */
export function tapIsRecent({ failure }: RollRow, now: number): boolean {
  return failure?.tap !== undefined && now - failure.tap.at <= QUEUE_MAX_AGE_MS;
}

/**
 * As falhas que "Tentar todas" manda: todas, menos as dos alunos que outra pessoa mudou, que a
 * pessoa confere um por um. A falta do fechamento não conta como mudança: um toque troca todas.
 */
export function retryAllRows(state: RollState): RollRow[] {
  return failedRows(state).filter((row) => row.failure?.system !== "changed");
}

/**
 * A marcação que "Tentar de novo" manda: a mesma que não foi salva, com o mesmo seq da aba (se a
 * primeira chegou ao banco, a segunda não muda nada; e nunca passa por cima de uma mais nova).
 * Leva um seq novo quando a pessoa decide sobre o que está no banco agora, e não sobre o de antes:
 * trocar a marcação que outra pessoa fez ou a falta do fechamento, marcar na aula que mudou depois do
 * toque, e desfazer a de quem está na lista. Com o mesmo seq, se a primeira tivesse chegado, o banco
 * ignoraria o pedido e a tela diria que deu certo.
 */
export function retryEntry(row: RollRow): MarkEntry | null {
  const { failure, studentId } = row;
  if (!failure) return null;
  const { status, seq, system } = failure;
  const undo = status === null && row.group !== "dropIns";
  const decidesNow = system !== undefined && system !== "same";
  return seq !== undefined && !undo && !decidesNow
    ? { studentId, status, seq }
    : { studentId, status };
}

/**
 * A marcação que não foi salva, como o botão a chama: "Justificada". null apaga: "Remover avulso"
 * no avulso, "Desfazer marcação" nos outros grupos.
 */
export function failureLabel(
  status: AttendanceStatus | null,
  group: RollGroupName = "dropIns",
): string {
  if (status) return ATTENDANCE_STATUS_SHORT_LABELS[status];
  return group === "dropIns" ? "Remover avulso" : "Desfazer marcação";
}

/**
 * O que a linha diz da marcação que falhou. O banco recusou (nada foi gravado): "Não salvo:
 * Falta.". Sem resposta do banco (pode ter sido gravada): "Sem confirmação: Falta.", sem afirmar
 * o que não se sabe. (Uma marcação mais velha da aba não passa mais por cima de uma mais nova:
 * o banco a ignora pelo seq; por isso não existe mais o "Substituída".)
 */
export function failureTitle(
  failure: Pick<RollFailure, "status" | "unsure">,
  group: RollGroupName = "dropIns",
): string {
  const head = failure.unsure ? "Sem confirmação" : "Não salvo";
  return `${head}: ${failureLabel(failure.status, group)}.`;
}

/**
 * Quantas marcações o banco recusou (`refused`) e quantas estão sem confirmação (`unconfirmed`),
 * numa frase: "1 marcação não foi salva.", "2 marcações estão sem confirmação.", "2 marcações não
 * foram salvas e 1 está sem confirmação.". Vazio quando não há nenhuma.
 */
export function unsavedText(refused: number, unconfirmed: number): string {
  const no = refused === 1 ? "1 marcação não foi salva" : `${refused} marcações não foram salvas`;
  const maybe =
    unconfirmed === 1
      ? "1 marcação está sem confirmação"
      : `${unconfirmed} marcações estão sem confirmação`;
  if (refused > 0 && unconfirmed > 0) {
    return `${no} e ${unconfirmed} ${unconfirmed === 1 ? "está" : "estão"} sem confirmação.`;
  }
  if (refused > 0) return `${no}.`;
  if (unconfirmed > 0) return `${maybe}.`;
  return "";
}

/** "Gina Torres saiu da lista no sistema. A sua marcação (Presente) não entrou." */
export function lostMarkText({ fullName, status }: LostMark): string {
  return `${fullName ?? "Um aluno"} saiu da lista no sistema. A sua marcação (${ATTENDANCE_STATUS_SHORT_LABELS[status]}) não entrou.`;
}

/** O começo da pergunta quando outra pessoa mudou o aluno. Na recusa do banco houve resposta: sem "sem sinal". */
const CHANGED_WHILE_OFFLINE = "Este aluno mudou no sistema enquanto você estava sem sinal.";
const CHANGED_MEANWHILE = "Este aluno mudou no sistema nesse meio-tempo.";
// Os motivos abaixo valem para uma linha e para o aviso acima da lista, de uma marcação ou de várias.
/** A falta é do fechamento. */
const CLOSED_BEFORE =
  "A chamada foi fechada antes, e quem estava sem marcação levou falta. Para trocar, tente de novo.";
/** Avulso ou afastado, que não levam falta ao fechar: o aluno está como no toque. */
const CLOSED = "A chamada está fechada, e nada sai sozinho. Para salvar, tente de novo.";
const REOPENED =
  "A aula mudou no sistema depois do seu toque. Se a marcação ainda vale, tente de novo.";
/** Nada a tocar: a marcação sai sozinha (goesAlone). */
const WAITING_SIGNAL =
  "Sem resposta do servidor. Deixe esta tela aberta: o envio recomeça sozinho quando o sinal voltar.";
/** Há sinal, mas a tela não grava aqui (academia suspensa, prazo do professor): não há o que tentar. */
const READ_ONLY = "Agora esta chamada está só para consulta: nada mais é salvo por aqui.";
/** Há sinal, mas a tela não lê mais nada: esperar não adianta. */
const DENIED: Record<Denial, string> = {
  signed_out: translateDbError({ message: "not_authenticated" }),
  other_account:
    "Outra conta entrou neste aparelho. Toque em Entrar de novo para voltar à sua conta.",
  no_access: "Esta conta não vê mais esta chamada. Fale com o dono da academia.",
};

/**
 * A pergunta da linha do aluno que outra pessoa mudou: o que está no sistema já aparece marcado nela, e
 * as duas saídas ficam ditas. Sem marcação no sistema não há em que tocar para ficar com ela, nem no
 * avulso, que só tem "Remover avulso".
 */
function changedText({ unsure }: RollFailure, { saved, group }: RollRow): string {
  const question = `${unsure ? CHANGED_WHILE_OFFLINE : CHANGED_MEANWHILE} Se a sua marcação é a certa, toque em Tentar de novo.`;
  return saved && group !== "dropIns"
    ? `${question} Para ficar com a do sistema, toque em ${ATTENDANCE_STATUS_SHORT_LABELS[saved]}.`
    : question;
}

/** O motivo do aviso da linha, como a tela o diz: o que a última leitura mostrou e o que acontece agora. */
export function failureReason(situation: Situation, row: RollRow): string {
  const failure = noticeOf(row);
  if (!failure) return "";
  const { message, unsure, system } = failure;
  if (system === "changed" || system === "closed") {
    // Sem o botão na tela, nada de mandar tentar de novo.
    if (!situation.canSend) return READ_ONLY;
    return system === "changed" ? changedText(failure, row) : CLOSED_BEFORE;
  }
  // A recusa do banco traz o próprio motivo.
  if (!unsure) return message;
  if (situation.denied) return DENIED[situation.denied];
  if (!situation.canSend) return READ_ONLY;
  if (situation.closed) return CLOSED;
  if (system === "reopened") return REOPENED;
  return goesAlone(situation, failure) ? WAITING_SIGNAL : message;
}

/**
 * Junto de "Fechar chamada", no fim da lista: quantas marcações saem sozinhas quando o sinal voltar, e o que a pessoa
 * precisa fazer para isso. O motivo já está acima da lista, longe de quem marca os últimos. Vazio quando não há.
 */
export function waitingSignalText(state: RollState): string {
  const waiting = noticeRows(state).filter(
    (row) => !noticeIsOver(row) && failureReason(state, row) === WAITING_SIGNAL,
  ).length;
  if (waiting === 0) return "";
  const them =
    waiting === 1
      ? "1 marcação espera o sinal e sai sozinha"
      : `${waiting} marcações esperam o sinal e saem sozinhas`;
  return `${them} quando ele voltar. Deixe esta tela aberta.`;
}

/** Quantos alunos outra pessoa mudou com a marcação desta tela sem salvar. Vazio quando nenhum. */
export function changedCountText(count: number): string {
  if (count === 0) return "";
  return count === 1
    ? "1 aluno mudou no sistema: confira na lista."
    : `${count} alunos mudaram no sistema: confira um por um na lista.`;
}

/**
 * Resumo das falhas para o aviso acima da lista: quantas marcações não foram salvas, quantas estão
 * sem confirmação e o motivo, quando é o mesmo para todas (sem conexão, prazo encerrado, servidor
 * sem resposta). Com motivos diferentes, cada linha mostra o seu (`sharedMessage` null). `retriable`:
 * quantas "Tentar todas" manda agora. `changed`: quantos alunos outra pessoa mudou; esses ficam fora
 * de "Tentar todas" e do motivo comum, e cada linha pergunta a sua. `signIn`: alguma foi recusada
 * porque a sessão acabou ou é de outra conta, ou a tela não consegue mais ler por isso (a chamada
 * oferece "Entrar de novo"). `sending`: as que "Tentar todas" manda já estão a caminho. `over`: tudo foi
 * salvo, e o aviso só guarda o lugar (noticeIsOver). null quando nada falhou. `open`: só as falhas de aviso
 * aberto, que são as do quadro acima da lista: ele também não cresce antes de a lista parar.
 */
export function failureSummary(
  state: RollState,
  open = false,
): {
  count: number;
  retriable: number;
  changed: number;
  text: string;
  sharedMessage: string | null;
  signIn: boolean;
  sending: boolean;
  over: boolean;
} | null {
  const all = noticeRows(state).filter((row) => !open || !noticeWaits(row));
  const live = all.filter((row) => !noticeIsOver(row));
  const over = live.length === 0;
  const rows = over ? all : live;
  if (rows.length === 0) return null;
  const rest = rows.filter((row) => noticeOf(row)?.system !== "changed");
  const reasons = new Set(rest.map((row) => failureReason(state, row)));
  const [only] = reasons;
  const unsure = rows.filter((row) => noticeOf(row)?.unsure).length;
  return {
    count: rows.length,
    retriable: rest.length,
    changed: rows.length - rest.length,
    text: unsavedText(rows.length - unsure, unsure),
    sharedMessage: reasons.size === 1 && only ? only : null,
    signIn:
      asksToSignIn(state.denied) ||
      rows.some((row) => SIGN_IN_CODES.includes(noticeOf(row)?.code ?? "")),
    sending: rest.length > 0 && rest.every((row) => row.sync === "pending"),
    over,
  };
}

/**
 * O que põe cada linha no lugar em que ela está na tela: a ordem, os avisos abertos e os quadros de cima, com o
 * texto de cada um. Se isto muda sem um toque, as linhas andaram.
 */
export function rowsLayout(state: RollState): string {
  const box = failureSummary(state, true);
  const open = noticeRows(state).filter((row) => !noticeWaits(row));
  return JSON.stringify([
    state.order,
    state.lost,
    box && [box.text, box.sharedMessage, box.changed, box.signIn, box.retriable > 1],
    open.map((row) => [row.studentId, failureReason(state, row)]),
  ]);
}

/**
 * Pergunta antes de seguir um link do app com marcação que falhou ou ainda está a caminho
 * (leaveWarningCounts). Vazio quando não há o que perguntar.
 * - "academy": da chamada para outra página da academia, com falha na tela. Nada se perde: a
 *   falha fica no aviso do topo das páginas da academia.
 * - "outside": para fora da academia (início geral, conta, plataforma, outra academia), com
 *   falha ou gravação a caminho. Lá o aviso não aparece.
 */
export function unsavedLeaveMessage(
  counts: { refused: number; unconfirmed: number },
  scope: "academy" | "outside",
): string {
  const total = counts.refused + counts.unconfirmed;
  if (total <= 0) return "";
  const what = unsavedText(counts.refused, counts.unconfirmed);
  const one = total === 1;
  if (scope === "academy") {
    return `${what} ${one ? "Ela vai ficar" : "Elas vão ficar"} num aviso no topo das páginas da academia. Sair da chamada?`;
  }
  return `${what} O aviso sobre ${one ? "ela" : "elas"} só aparece nas páginas da academia. Sair mesmo assim?`;
}

/** Linhas de um grupo, na ordem da tela. */
export function groupRows(state: RollState, group: RollGroupName): RollRow[] {
  return state.order[group].flatMap((id) => {
    const row = state.rows[id];
    return row ? [row] : [];
  });
}

// ---------------------------------------------------------------- fila de envio

/**
 * Põe marcações na fila (muda o Map). Um aluno fica uma vez só: a marcação nova substitui a
 * antiga que ainda não saiu (a requisição antiga nunca vai responder, e a linha já aponta para a
 * nova em `latest`).
 */
export function enqueue(outbox: Map<string, OutboxEntry>, entries: readonly OutboxEntry[]): void {
  for (const entry of entries) outbox.set(entry.studentId, entry);
}

/** Tira da fila (muda o Map) o próximo envio: até `max` marcações, na ordem em que entraram. */
export function takeBatch(
  outbox: Map<string, OutboxEntry>,
  max: number = ROLL_BATCH_MAX,
): OutboxEntry[] {
  const batch: OutboxEntry[] = [];
  for (const [id, entry] of outbox) {
    if (batch.length >= max) break;
    batch.push(entry);
    outbox.delete(id);
  }
  return batch;
}

export type RollSender = {
  /** Põe marcações na fila e garante o envio. A promessa termina quando a fila esvazia. */
  push(entries: readonly OutboxEntry[]): Promise<void>;
  /** Termina quando não há nada na fila nem no ar. */
  idle(): Promise<void>;
  /** Descarta o que ainda não saiu (a requisição no ar não tem volta). */
  clear(): void;
};

/** A falha veio de uma marcação do envio (um aluno), e não da aula inteira? */
export function isEntryFailure(result: RecordAttendanceResult): boolean {
  return (
    !result.ok && result.code !== undefined && ATTENDANCE_ENTRY_ERROR_CODES.includes(result.code)
  );
}

/**
 * Fila de envio de uma chamada: uma requisição por vez, e o que chega enquanto uma está no ar sai
 * junto na próxima, até `max` por envio. Cada marcação vai com o seq dela (`send` recebe
 * `studentId`, `status` e `seq`). Uma exceção (sem conexão, servidor fora) vira falha com
 * NETWORK_ERROR, sem a chave do banco (pode ter sido gravada), e nunca some em silêncio.
 * Uma requisição sem resposta em `timeoutMs` (conexão que caiu em silêncio, Wi-Fi sem internet) é
 * cortada (`signal`) e termina do mesmo jeito, também quando `send` não obedece ao corte: senão, a
 * fila e a leitura da tela esperariam por ela enquanto o navegador a segurasse. Se ela já tinha
 * chegado ao servidor, o seq cuida da ordem. As marcações vão pelo caminho próprio da chamada
 * (roll-send.ts), fora da fila de Server Actions do Next, que não tem corte.
 * Se um envio de vários alunos falha por causa de UM deles (isEntryFailure), ele é reenviado em
 * metades até a falha ficar só com quem a causou (no máximo `isolationMax` requisições extras por
 * envio). `onResult` recebe cada parte com o resultado. Se alguma do envio esperou mais de ROLL_FRESH_MS na
 * fila, ou veio de "Marcar todos presentes", ele passa antes por `check`, que devolve as que podem sair e
 * avisa das outras (`report`). `now`: o relógio do aparelho (ms).
 */
export function createRollSender(
  send: (entries: MarkEntry[], signal: AbortSignal) => Promise<RecordAttendanceResult>,
  onResult: (batch: OutboxEntry[], result: RecordAttendanceResult) => void,
  max: number = ROLL_BATCH_MAX,
  isolationMax: number = ROLL_ISOLATION_MAX_REQUESTS,
  timeoutMs: number = ROLL_SEND_TIMEOUT_MS,
  now: () => number = Date.now,
  check: (
    batch: OutboxEntry[],
    report: (batch: OutboxEntry[], result: RecordAttendanceResult) => void,
  ) => Promise<OutboxEntry[]> = async (batch) => batch,
): RollSender {
  const outbox = new Map<string, OutboxEntry>();
  let flushing = false;
  let running: Promise<void> = Promise.resolve();
  /** O número da requisição mais nova que entrou na fila, por aluno. */
  const newest = new Map<string, number>();
  /** Quando a marcação de cada aluno entrou na fila. */
  const queuedAt = new Map<string, number>();
  /** A mais nova do aluno na fila é esta: a superada não sai, porque a mais nova decide. */
  const isNewest = (entry: OutboxEntry) => entry.request >= (newest.get(entry.studentId) ?? 0);

  /** Uma requisição, até a resposta, a falha de rede ou o corte. */
  async function attempt(batch: OutboxEntry[]): Promise<RecordAttendanceResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cut = new Promise<RecordAttendanceResult>((resolve) => {
      timer = setTimeout(() => {
        resolve(UNANSWERED);
        controller.abort();
      }, timeoutMs);
    });
    const marks = batch.map(({ studentId, status, seq }) =>
      seq === undefined ? { studentId, status } : { studentId, status, seq },
    );
    try {
      return await Promise.race([send(marks, controller.signal), cut]);
    } catch {
      return UNANSWERED;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Manda e avisa o resultado. Num envio de vários alunos recusado por UM deles, reenvia em metades
   * (se ainda der). A marcação já superada por uma mais nova do mesmo aluno, que entrou na fila
   * depois, não sai de novo: a mais nova decide.
   */
  async function deliver(batch: OutboxEntry[], budget: { left: number }): Promise<void> {
    const result = await attempt(batch);
    if (!(batch.length > 1 && isEntryFailure(result) && budget.left >= 2)) {
      onResult(batch, result);
      return;
    }
    budget.left -= 2;
    const live = batch.filter(isNewest);
    const middle = Math.ceil(live.length / 2);
    for (const part of [live.slice(0, middle), live.slice(middle)]) {
      if (part.length > 0) await deliver(part, budget);
    }
  }

  async function flush(): Promise<void> {
    flushing = true;
    try {
      for (;;) {
        const batch = takeBatch(outbox, max);
        if (batch.length === 0) break;
        const waited = ({ studentId }: OutboxEntry) => now() - (queuedAt.get(studentId) ?? now());
        const due = batch.some((entry) => entry.all || waited(entry) > ROLL_FRESH_MS)
          ? (await check(batch, onResult)).filter(isNewest)
          : batch;
        if (due.length > 0) await deliver(due, { left: isolationMax });
      }
    } finally {
      // Na mesma volta em que a fila foi vista vazia: um push depois disto começa outro envio.
      flushing = false;
    }
  }

  return {
    push(entries) {
      for (const entry of entries) {
        newest.set(entry.studentId, Math.max(newest.get(entry.studentId) ?? 0, entry.request));
        queuedAt.set(entry.studentId, now());
      }
      enqueue(outbox, entries);
      if (!flushing) running = flush();
      return running;
    },
    async idle() {
      while (flushing) await running;
    },
    clear() {
      outbox.clear();
    },
  };
}
