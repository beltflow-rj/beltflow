import { describe, expect, it } from "vitest";

import { PORTAL_TERMS_VERSION } from "@/components/portal/terms";
import {
  dayOfInstant,
  emailMatchesHint,
  formatAnnouncementClasses,
  formatClassCount,
  formatDueOn,
  formatRate,
  formatSessionDay,
  formatTimeInBelt,
  formatWeekStreak,
  groupScheduleByWeekday,
  endTimeOf,
  hhmm,
  invoiceDisplayStatus,
  isPortalTabActive,
  monthsBetween,
  PORTAL_TABS,
  pickStudent,
  portalGreeting,
  portalPath,
  portalRoleLabel,
  formatMonthHeading,
  firstName,
  readStudentParam,
} from "@/components/portal/view";

describe("portal: caminhos e abas", () => {
  it("tem as sete abas na ordem da referência (Campeonatos desde a 08b)", () => {
    expect(PORTAL_TABS.map((t) => t.label)).toEqual([
      "Início",
      "Graduação",
      "Frequência",
      "Mensalidades",
      "Certificados",
      "Campeonatos",
      "Horários",
    ]);
  });

  it("monta o caminho com e sem o filho escolhido", () => {
    expect(portalPath("demo")).toBe("/portal/demo");
    expect(portalPath("demo", "frequencia")).toBe("/portal/demo/frequencia");
    expect(portalPath("demo", "", "abc")).toBe("/portal/demo?aluno=abc");
    expect(portalPath("demo", "horarios", "a b")).toBe("/portal/demo/horarios?aluno=a%20b");
  });

  it("acende só uma aba", () => {
    expect(isPortalTabActive("/portal/demo", "demo", "")).toBe(true);
    expect(isPortalTabActive("/portal/demo/", "demo", "")).toBe(true);
    expect(isPortalTabActive("/portal/demo/graduacao", "demo", "")).toBe(false);
    expect(isPortalTabActive("/portal/demo/certificados/x/pdf", "demo", "certificados")).toBe(true);
    expect(isPortalTabActive("/portal/demo/frequenciax", "demo", "frequencia")).toBe(false);
  });

  it("lê o ?aluno= e escolhe só entre os alunos da conta", () => {
    expect(readStudentParam(undefined)).toBeNull();
    expect(readStudentParam(" ")).toBeNull();
    expect(readStudentParam(["a", "b"])).toBe("a");
    const list = [{ studentId: "a" }, { studentId: "b" }];
    expect(pickStudent(list, null)).toEqual({ studentId: "a" });
    expect(pickStudent(list, "b")).toEqual({ studentId: "b" });
    expect(pickStudent(list, "de-outra-academia")).toBeNull();
    expect(pickStudent([], null)).toBeNull();
  });
});

describe("portal: textos", () => {
  it("saúda pelo primeiro nome", () => {
    expect(portalGreeting("Rafael Prado")).toBe("Oss, Rafael!");
    expect(portalGreeting("(fictício) Ana")).toBe("Oss, Ana!");
    expect(portalGreeting("")).toBe("Oss!");
  });

  it("conta os meses completos", () => {
    expect(monthsBetween("2026-01-31", "2026-02-28")).toBe(0);
    expect(monthsBetween("2026-01-15", "2026-02-15")).toBe(1);
    expect(monthsBetween("2027-01-01", "2026-12-19")).toBe(0);
  });

  it("escreve o tempo na faixa", () => {
    expect(formatTimeInBelt(null, "2026-12-19")).toBeNull();
    expect(formatTimeInBelt("2026-12-01", "2026-12-19")).toBe("Menos de 1 mês");
    expect(formatTimeInBelt("2026-11-19", "2026-12-19")).toBe("1 mês");
    expect(formatTimeInBelt("2026-08-10", "2026-12-19")).toBe("4 meses");
    expect(formatTimeInBelt("2025-12-19", "2026-12-19")).toBe("1 ano");
    expect(formatTimeInBelt("2025-08-01", "2026-12-19")).toBe("1 ano e 4 meses");
    expect(formatTimeInBelt("2023-11-01T10:00:00Z", "2026-12-19")).toBe("3 anos e 1 mês");
  });

  it("mostra o percentual só quando há aula", () => {
    expect(formatRate(92)).toBe("92%");
    expect(formatRate(0)).toBe("0%");
    expect(formatRate(null)).toBeNull();
  });

  it("semanas seguidas só com número calculado", () => {
    expect(formatWeekStreak(null)).toBeNull();
    expect(formatWeekStreak(undefined)).toBeNull();
    expect(formatWeekStreak(0)).toBeNull();
    expect(formatWeekStreak(1)).toBe("1 semana seguida");
    expect(formatWeekStreak(4)).toBe("4 semanas seguidas");
  });

  it("nomeia o dia da próxima aula", () => {
    expect(formatSessionDay("2026-12-19", "2026-12-19")).toBe("Hoje");
    expect(formatSessionDay("2026-12-20", "2026-12-19")).toBe("Amanhã");
    expect(formatSessionDay("2026-12-22", "2026-12-19")).toBe("Terça-feira, 22/12");
    expect(formatSessionDay("2026-12-19")).toBe("Sábado, 19/12");
    expect(hhmm("19:00:00")).toBe("19:00");
    expect(endTimeOf("19:00:00", 90)).toBe("20:30");
    expect(endTimeOf("23:30", 60)).toBe("00:30");
  });

  it("o dia de um recado é o do Brasil, não o do servidor", () => {
    expect(dayOfInstant("2026-12-25T02:59:59.123456+00:00")).toBe("2026-12-24");
    expect(dayOfInstant("2026-12-25T03:00:00+00:00")).toBe("2026-12-25");
  });

  it("nomeia as turmas de um recado; o da academia toda não tem turma", () => {
    expect(formatAnnouncementClasses(null)).toBeNull();
    expect(formatAnnouncementClasses([])).toBeNull();
    expect(formatAnnouncementClasses(["Kids"])).toBe("Turma: Kids");
    expect(formatAnnouncementClasses(["Adultos", "Kids"])).toBe("Turmas: Adultos e Kids");
    expect(formatAnnouncementClasses(["Adultos", "Kids", "No-gi"])).toBe(
      "Turmas: Adultos, Kids e No-gi",
    );
  });

  it("marca a mensalidade vencida como o banco diz", () => {
    expect(invoiceDisplayStatus("open", true)).toBe("overdue");
    expect(invoiceDisplayStatus("partial", true)).toBe("overdue");
    expect(invoiceDisplayStatus("open", false)).toBe("open");
    expect(invoiceDisplayStatus("paid", true)).toBe("paid");
  });

  it("agrupa a grade de segunda a domingo", () => {
    const days = groupScheduleByWeekday([
      { weekday: 0, startsAt: "10:00:00", durationMinutes: 60, className: "Livre" },
      { weekday: 3, startsAt: "19:00:00", durationMinutes: 60, className: "Adulto" },
      { weekday: 1, startsAt: "19:00:00", durationMinutes: 60, className: "Adulto" },
      { weekday: 1, startsAt: "07:00:00", durationMinutes: 60, className: "Manhã" },
    ]);
    expect(days.map((d) => d.short)).toEqual(["Seg", "Qua", "Dom"]);
    expect(days[0]?.slots.map((s) => s.startsAt)).toEqual(["07:00:00", "19:00:00"]);
  });

  it("conta as aulas", () => {
    expect(formatClassCount(0)).toBe("Nenhuma aula");
    expect(formatClassCount(1)).toBe("1 aula");
    expect(formatClassCount(12)).toBe("12 aulas");
  });

  it("nomeia o papel da conta e o mês", () => {
    expect(portalRoleLabel(["self"])).toBe("Aluno");
    expect(portalRoleLabel(["guardian", "guardian"])).toBe("Responsável");
    expect(portalRoleLabel(["guardian", "self"])).toBe("Aluno e responsável");
    expect(formatMonthHeading("2026-12-05")).toBe("Dezembro de 2026");
    expect(firstName("(fictício) Ana Souza")).toBe("Ana");
  });

  it("versiona os termos provisórios", () => {
    expect(PORTAL_TERMS_VERSION).toMatch(/provisorio/);
  });
});

describe("portal: convite e vencimento", () => {
  it("emailMatchesHint: só avisa quando a máscara do banco com certeza é de outro e-mail", () => {
    // A máscara do banco: 2 letras, "***@" e o domínio (get_portal_invitation_preview).
    expect(emailMatchesHint("rita.portal@exemplo.test", "ri***@exemplo.test")).toBe(true);
    expect(emailMatchesHint("Rita.Portal@Exemplo.test", "ri***@exemplo.test")).toBe(true);
    expect(emailMatchesHint("outra@exemplo.test", "ri***@exemplo.test")).toBe(false);
    expect(emailMatchesHint("rita@outro.test", "ri***@exemplo.test")).toBe(false);
    // Sem dado para comparar, não avisa (o banco decide no aceite).
    expect(emailMatchesHint(null, "ri***@exemplo.test")).toBe(true);
    expect(emailMatchesHint("rita@exemplo.test", null)).toBe(true);
  });

  it("formatDueOn: 'Vence em' ou, vencida, 'Venceu em'", () => {
    expect(formatDueOn("10/12/2026", false)).toBe("Vence em 10/12/2026");
    expect(formatDueOn("10/12/2026", true)).toBe("Venceu em 10/12/2026");
  });
});
