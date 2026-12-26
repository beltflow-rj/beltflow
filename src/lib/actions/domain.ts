// Sprint 08a — Ações da academia: listas, rótulos e caminhos. Sem dependência de servidor (vale nas
// telas, nas Server Actions e nos testes). Os valores das listas são os CHECKs nomeados do banco
// (docs/sprints/sprint-08/CONTRACT_08A.md, seção 1): mudou lá, muda aqui, nos dois lados juntos.
// Nada aqui decide acesso: quem decide é o banco (list_alerts e as RPCs dos avisos).

/** Os sinais (alerts.kind), na ordem da tabela 3.1 do plano. */
export const ALERT_KINDS = [
  "absence_short",
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
  "graduation_ready",
  "certificate_pending",
  "class_low_attendance",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/**
 * A ordem de urgência (list_alerts ordena assim; a Visão geral mostra o primeiro): quem pode estar
 * indo embora, dinheiro, quem chegou e espera resposta; depois o que pode esperar uns dias. Espelho
 * do array de private.alert_urgency_order (tests/unit/db-mirror.test.ts compara).
 */
export const ALERT_URGENCY_ORDER = [
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
  "absence_short",
  "certificate_pending",
  "graduation_ready",
  "class_low_attendance",
] as const satisfies readonly AlertKind[];

export const ALERT_STATUSES = [
  "open",
  "snoozed",
  "done",
  "dismissed",
  "resolved",
  "expired",
] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

/** Situações em que o aviso ainda pede algo (aparece na lista). */
export const OPEN_ALERT_STATUSES: readonly AlertStatus[] = ["open", "snoozed"];

export const ALERT_SUBJECT_TYPES = ["student", "invoice", "lead", "graduation", "class"] as const;
export type AlertSubjectType = (typeof ALERT_SUBJECT_TYPES)[number];

export const ALERT_EVENT_KINDS = [
  "opened",
  "action",
  "snooze",
  "dismiss",
  "auto_close",
  "reopen",
] as const;
export type AlertEventKind = (typeof ALERT_EVENT_KINDS)[number];

export const ALERT_CHANNELS = ["whatsapp", "phone", "in_person", "other"] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

/**
 * Resultado do contato. "message_sent" (Mensagem enviada, revisão da 08a, UX-12): o "Sim, mandei"
 * depois de abrir o WhatsApp; os três primeiros são os do CRM.
 */
export const ALERT_OUTCOMES = ["reached", "no_answer", "left_message", "message_sent"] as const;
export type AlertOutcome = (typeof ALERT_OUTCOMES)[number];

export const DISMISS_REASONS = [
  "handled_elsewhere",
  "student_notified",
  "not_applicable",
  "other",
] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

/** Os sinais com modelo de mensagem editável (message_templates.kind). */
export const TEMPLATE_KINDS = [
  "absence_short",
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export function isTemplateKind(value: unknown): value is TemplateKind {
  return typeof value === "string" && (TEMPLATE_KINDS as readonly string[]).includes(value);
}

export function isAlertKind(value: unknown): value is AlertKind {
  return typeof value === "string" && (ALERT_KINDS as readonly string[]).includes(value);
}

/** Por que o app não oferece mensagem (contact.blocked_reason de list_alerts). */
export const CONTACT_BLOCKED_REASONS = ["opt_out", "no_phone", "no_legal_guardian"] as const;
export type ContactBlockedReason = (typeof CONTACT_BLOCKED_REASONS)[number];

/** Nota de ação e de dispensa: até 300 caracteres (alert_events.note). */
export const ALERT_NOTE_MAX = 300;
/** Silenciar: até 30 dias a partir de hoje, no fuso da academia (snooze_alert). */
export const SNOOZE_MAX_DAYS = 30;
/** Atalhos de "Lembrar em…" (plano, seção 3.2). */
export const SNOOZE_PRESET_DAYS = [3, 7] as const;
/** Registrado o contato, o aviso vai sozinho para "Lembrar depois" por estes dias (Sprint 18, S1). */
export const ANSWERED_REST_DAYS = 3;
/** Modelo de mensagem: até 500 caracteres (message_templates.body). */
export const TEMPLATE_BODY_MAX = 500;

/**
 * "Abrir WhatsApp" seguido de "Sim, mandei": o registro vai com o canal WhatsApp e o resultado
 * "Mensagem enviada" (revisão da 08a, UX-12; antes era "Deixei recado").
 */
export const WHATSAPP_SENT = { channel: "whatsapp", outcome: "message_sent" } as const satisfies {
  channel: AlertChannel;
  outcome: AlertOutcome;
};

/** O que a resposta de um aviso traz além da frase: o dia em que ele volta (AAAA-MM-DD), se foi guardado. */
export type AlertReply = { until: string };

/** Faixas aceitas por save_alert_settings (contrato, seção 1). */
export const ALERT_SETTINGS_LIMITS = {
  days: { min: 1, max: 90 },
  hours: { min: 1, max: 168 },
  rate: { min: 10, max: 90 },
  weeks: { min: 2, max: 12 },
} as const;

/** Configuração dos avisos (alert_settings), no formato do app. */
export type AlertSettings = {
  absenceShortDays: number;
  absenceLongDays: number;
  invoiceOverdueDays: number;
  leadUnattendedHours: number;
  certificatePendingDays: number;
  classLowRate: number;
  classLowWeeks: number;
  enabledKinds: AlertKind[];
  pilotStartedOn: string | null;
  lastRefreshedAt: string | null;
  updatedAt: string | null;
};

/** Os padrões do banco (D-S8-2), usados quando a linha ainda não existe. */
export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  absenceShortDays: 7,
  absenceLongDays: 15,
  invoiceOverdueDays: 3,
  leadUnattendedHours: 24,
  certificatePendingDays: 7,
  classLowRate: 50,
  classLowWeeks: 4,
  enabledKinds: [...ALERT_KINDS],
  pilotStartedOn: null,
  lastRefreshedAt: null,
  updatedAt: null,
};

// ---------------------------------------------------------------------------- rótulos
/** Nome do sinal no plural, para o título do grupo na página Ações. */
export const ALERT_KIND_LABELS: Record<AlertKind, string> = {
  absence_short: "Sem treinar",
  absence_long: "Possível abandono",
  invoice_overdue: "Mensalidade vencida",
  lead_unattended: "Interessado sem atendimento",
  graduation_ready: "Pronto para avaliação",
  certificate_pending: "Certificado pendente",
  class_low_attendance: "Turma com baixa frequência",
};

/** O que a configuração de cada sinal significa (Configurações → Ações). */
export const ALERT_KIND_DESCRIPTIONS: Record<AlertKind, string> = {
  absence_short: "Aluno ativo que treinava, perdeu aula e está há alguns dias sem presença.",
  absence_long: "Aluno ativo há mais tempo sem presença. Substitui o aviso leve.",
  invoice_overdue: "Mensalidade em aberto, vencida há alguns dias.",
  lead_unattended: "Interessado novo, ainda sem nenhum contato.",
  graduation_ready:
    "Aluno elegível pelos critérios da academia. Só um convite à revisão: o mestre decide.",
  certificate_pending: "Graduação aprovada sem certificado emitido.",
  class_low_attendance:
    "Turma com frequência abaixo do limite nas últimas semanas. Só conta chamada fechada.",
};

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  open: "Aberto",
  snoozed: "Lembrar depois",
  done: "Feito",
  dismissed: "Dispensado",
  resolved: "Resolvido sozinho",
  expired: "Encerrado",
};

export const ALERT_EVENT_KIND_LABELS: Record<AlertEventKind, string> = {
  opened: "Aviso aberto",
  action: "Ação registrada",
  snooze: "Lembrar depois",
  dismiss: "Dispensado",
  auto_close: "Fechado sozinho",
  reopen: "Reaberto",
};

export const ALERT_CHANNEL_LABELS: Record<AlertChannel, string> = {
  whatsapp: "WhatsApp",
  phone: "Telefone",
  in_person: "Pessoalmente",
  other: "Outro",
};

/** Resultado do contato: os mesmos textos do CRM, mais o "Mensagem enviada" do WhatsApp. */
export const ALERT_OUTCOME_LABELS: Record<AlertOutcome, string> = {
  reached: "Conversamos",
  no_answer: "Não atendeu",
  left_message: "Deixei recado",
  message_sent: "Mensagem enviada",
};

export const DISMISS_REASON_LABELS: Record<DismissReason, string> = {
  handled_elsewhere: "Já resolvido fora do app",
  student_notified: "Aluno avisou",
  not_applicable: "Não se aplica",
  other: "Outro",
};

export const CONTACT_BLOCKED_LABELS: Record<ContactBlockedReason, string> = {
  opt_out: "Pediu para não receber mensagens. Prefira falar pessoalmente.",
  no_phone: "Sem telefone no cadastro. Fale pessoalmente ou complete o cadastro.",
  no_legal_guardian:
    "Aluno menor sem responsável legal com telefone. Cadastre o responsável para mandar mensagem.",
};

// ---------------------------------------------------------------------------- caminhos
export function actionsPath(slug: string): string {
  return `/app/${slug}/actions`;
}

export function alertPath(slug: string, alertId: string): string {
  return `/app/${slug}/actions/${alertId}`;
}

export function actionsSettingsPath(slug: string): string {
  return `/app/${slug}/settings/actions`;
}

export function resultsPath(slug: string): string {
  return `/app/${slug}/results`;
}

// ---------------------------------------------------------------------------- formatos do app
/**
 * O contato que list_alerts devolve para os avisos com mensagem (contact jsonb). Para aluno menor,
 * `target` é "guardian" e nome e telefone são do responsável legal; o banco decide isso.
 */
export type AlertContact = {
  target: "student" | "guardian" | null;
  name: string | null;
  phone: string | null;
  whatsappAllowed: boolean;
  blockedReason: ContactBlockedReason | null;
};

/**
 * Os números do aviso (details jsonb de list_alerts: sem dado pessoal). Todos opcionais: cada
 * sinal usa os seus. Chaves do banco (private.alert_live_details e o refresh): days, hours,
 * amount_cents, due_on, competence, last_present_on, graduated_on, rate, sessions, window_start,
 * window_end.
 */
export type AlertDetails = {
  /** Dias sem treino, dias de atraso da fatura ou dias do certificado pendente (calculado hoje). */
  days: number | null;
  /** Ausência: quantos de `days` não tiveram aula (dias sem aula, Sprint 19b); só vem quando há algum. */
  noClassDays?: number;
  /** Horas do interessado sem atendimento (calculado agora). */
  hours: number | null;
  /** Valor em aberto da fatura, em centavos. */
  amountCents: number | null;
  /** Vencimento da fatura (AAAA-MM-DD). */
  dueOn: string | null;
  /** Mês de referência da fatura (AAAA-MM-DD, o primeiro dia). */
  competence: string | null;
  /** Última presença do aluno (AAAA-MM-DD). */
  lastPresentOn: string | null;
  /** Data da graduação do certificado pendente (AAAA-MM-DD). */
  graduatedOn: string | null;
  /** Frequência da turma, em percentual. */
  rate: number | null;
  /** Aulas olhadas na frequência da turma. */
  sessions: number | null;
  /** Janela olhada na frequência da turma (AAAA-MM-DD). */
  windowStart: string | null;
  windowEnd: string | null;
  /**
   * Ausência: a data de referência do episódio quando ela é a volta à ativa (depois de afastamento
   * ou inativação), e não a última presença; os dias contam dela. Null: conta da última presença.
   */
  since?: string | null;
  /**
   * Pronto para avaliação: o passo pronto é a passagem para o adulto. Na tela Graduação esse aluno
   * aparece na linha "na passagem para o adulto", não em "prontos" (revisão da 08a, UX-16).
   */
  adultTransition?: boolean;
};

/** O último contato registrado no aviso (list_alerts.last_action; revisão da 08a, UX-2). */
export type AlertLastAction = {
  at: string;
  channel: AlertChannel;
  outcome: AlertOutcome;
  /** Nome de quem registrou (o mesmo texto do histórico); null se o banco não mandar. */
  actorName: string | null;
};

/** Um aviso da lista (list_alerts), no formato das telas. */
export type AlertItem = {
  id: string;
  kind: AlertKind;
  status: AlertStatus;
  subjectType: AlertSubjectType;
  subjectId: string;
  studentId: string | null;
  subjectName: string | null;
  openedAt: string;
  snoozedUntil: string | null;
  details: AlertDetails;
  contact: AlertContact | null;
  /**
   * A data do fato (AAAA-MM-DD), a ordem da lista (revisão da 08a, UX-4): vencimento da fatura,
   * referência da ausência (última presença ou volta à ativa), dia do pedido do interessado, dia da
   * graduação do certificado; pronto para avaliação e turma, o dia em que o aviso abriu.
   */
  factOn?: string | null;
  /** O último contato registrado (null: nenhum ainda). */
  lastAction?: AlertLastAction | null;
};

/** Um item do histórico do aviso (alert_history). `actorName` nulo: foi o sistema. */
export type AlertHistoryEntry = {
  id: string;
  kind: AlertEventKind;
  channel: AlertChannel | null;
  outcome: AlertOutcome | null;
  reason: DismissReason | null;
  /**
   * Motivo do fechamento automático (attendance, payment, lead_stage, class_recovered...), só no
   * evento auto_close; null nos outros.
   */
  closeReason?: string | null;
  note: string | null;
  snoozedUntil: string | null;
  actorName: string | null;
  createdAt: string;
  /**
   * A prova do fechamento automático (ou da ação), como o banco guardou: o tipo do registro
   * ("attendance", "payment", "certificate"...) e o id. Null nos eventos sem prova.
   */
  evidence: { type: string; id: string | null } | null;
};

/** Um modelo de mensagem (message_templates, ou o texto padrão do app). */
export type MessageTemplate = {
  kind: TemplateKind;
  body: string;
  /** 0 = texto padrão do app (sem linha no banco). */
  version: number;
  isDefault: boolean;
  updatedAt: string | null;
};
