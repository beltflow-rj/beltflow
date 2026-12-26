import { describe, expect, it } from "vitest";

import { toSiteView } from "@/components/site/site-json";
import {
  classOptions,
  contactEmail,
  formatWhatsapp,
  groupSiteSchedule,
  instagramHandle,
  instagramHref,
  locationLine,
  pickInitialDay,
  type SiteClass,
  whatsappHref,
  academyInitials,
  addressText,
} from "@/components/site/site-view";

const kids: SiteClass = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Kids (fictício)",
  audience: "kids",
  minAge: 6,
  maxAge: 11,
  slots: [
    { weekday: 1, startsAt: "18:00:00", durationMinutes: 60 },
    { weekday: 3, startsAt: "18:00:00", durationMinutes: 60 },
  ],
};
const adults: SiteClass = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Adulto (fictício)",
  audience: "adults",
  minAge: 16,
  maxAge: null,
  slots: [
    { weekday: 1, startsAt: "07:00:00", durationMinutes: 90 },
    { weekday: 0, startsAt: "10:00", durationMinutes: 60 },
    { weekday: 9, startsAt: "10:00", durationMinutes: 60 },
    { weekday: 2, startsAt: "25:00", durationMinutes: 60 },
    { weekday: 2, startsAt: "10:00", durationMinutes: 0 },
  ],
};

describe("contatos do site", () => {
  it("WhatsApp vira wa.me só com dígitos, sem texto pronto", () => {
    expect(whatsappHref("+55 (11) 91234-5678")).toBe("https://wa.me/5511912345678");
    // Salvo sem o 55 antes da correção (ensaio, site-1): o link e o texto saem completos.
    expect(whatsappHref("56912345678")).toBe("https://wa.me/56912345678");
    expect(formatWhatsapp("56912345678")).toBe("+56912345678");
    expect(whatsappHref("123")).toBeNull();
    expect(whatsappHref(null)).toBeNull();
  });

  it("formata o número brasileiro e deixa os outros com +", () => {
    expect(formatWhatsapp("5511912345678")).toBe("+55 (11) 91234-5678");
    expect(formatWhatsapp("551133334444")).toBe("+55 (11) 3333-4444");
    expect(formatWhatsapp("14155550100")).toBe("+14155550100");
  });

  it("Instagram aceita só um usuário válido", () => {
    expect(instagramHandle("@academia.demo")).toBe("academia.demo");
    expect(instagramHref("academia_demo")).toBe("https://www.instagram.com/academia_demo/");
    expect(instagramHandle("https://instagram.com/x")).toBeNull();
    expect(instagramHandle("a b")).toBeNull();
    expect(instagramHref("javascript:alert(1)")).toBeNull();
  });

  it("e-mail de contato só quando tem cara de e-mail", () => {
    expect(contactEmail(" contato@beltflow.test ")).toBe("contato@beltflow.test");
    expect(contactEmail("sem-arroba")).toBeNull();
    expect(contactEmail('a"<b>@x.com')).toBeNull();
  });

  it("cidade e UF", () => {
    expect(locationLine("Campinas", "SP")).toBe("Campinas/SP");
    expect(locationLine("Campinas", null)).toBe("Campinas");
    expect(locationLine(null, "SP")).toBeNull();
  });
});

describe("endereço e iniciais", () => {
  it("o endereço não repete a cidade que o texto já tem", () => {
    expect(addressText("Rua X, 10, Centro, Rio de Janeiro - RJ", "Rio de Janeiro", "RJ")).toBe(
      "Rua X, 10, Centro, Rio de Janeiro - RJ",
    );
    expect(addressText("Rua X, 10 - São Paulo", "Sao Paulo", "SP")).toBe("Rua X, 10 - São Paulo");
    expect(addressText("Rua X, 10", "Campinas", "SP")).toBe("Rua X, 10, Campinas/SP");
    expect(addressText(null, "Campinas", "SP")).toBe("Campinas/SP");
    expect(addressText("Rua X, 10", null, null)).toBe("Rua X, 10");
    expect(addressText(" ", null, null)).toBeNull();
  });

  it("iniciais da academia: duas palavras que contam", () => {
    expect(academyInitials("Academia Demo")).toBe("AD");
    expect(academyInitials("Escola de Jiu-Jitsu do Bairro")).toBe("EJ");
    expect(academyInitials("gracie")).toBe("G");
    expect(academyInitials("ícaro team")).toBe("ÍT");
    expect(academyInitials("  ")).toBe("?");
  });
});

describe("groupSiteSchedule", () => {
  const days = groupSiteSchedule([kids, adults]);

  it("agrupa de segunda a domingo, só os dias com aula, e ignora horário inválido", () => {
    expect(days.map((d) => d.weekday)).toEqual([1, 3, 0]);
    expect(days.map((d) => d.label)).toEqual(["Segunda-feira", "Quarta-feira", "Domingo"]);
  });

  it("ordena os horários do dia e calcula o fim", () => {
    const monday = days[0];
    expect(monday?.items.map((i) => [i.start, i.end, i.className])).toEqual([
      ["07:00", "08:30", "Adulto (fictício)"],
      ["18:00", "19:00", "Kids (fictício)"],
    ]);
  });

  it("descreve o público e a faixa etária, sem professor", () => {
    const monday = days[0];
    expect(monday?.items[0]?.audience).toBe("Adultos, a partir de 16 anos");
    expect(monday?.items[1]?.audience).toBe("Kids, 6 a 11 anos");
    expect(JSON.stringify(days)).not.toMatch(/professor|instructor/i);
  });
});

describe("pickInitialDay", () => {
  const days = [{ weekday: 1 as const }, { weekday: 3 as const }, { weekday: 0 as const }];
  it("abre hoje quando há aula", () => {
    expect(pickInitialDay(days, 3)).toBe(3);
  });
  it("senão, o próximo dia com aula, dando a volta na semana", () => {
    expect(pickInitialDay(days, 4)).toBe(0);
    expect(pickInitialDay(days, 2)).toBe(3);
  });
  it("sem dias, nulo", () => {
    expect(pickInitialDay([], 2)).toBeNull();
  });
});

describe("classOptions", () => {
  it("só turmas com horário, em ordem alfabética", () => {
    const options = classOptions([
      kids,
      adults,
      { ...kids, id: "x", name: "Sem grade", slots: [] },
    ]);
    expect(options.map((o) => o.label)).toEqual([
      "Adulto (fictício) (Adultos, a partir de 16 anos)",
      "Kids (fictício) (Kids, 6 a 11 anos)",
    ]);
  });

  it("turma de todas as idades com idade marcada diz só a idade", () => {
    const juvenil: SiteClass = { ...kids, name: "Juvenil", audience: "all", minAge: 5, maxAge: 12 };
    expect(classOptions([juvenil])[0]?.label).toBe("Juvenil (5 a 12 anos)");
    expect(groupSiteSchedule([juvenil])[0]?.items[0]?.audience).toBe("5 a 12 anos");
    const open: SiteClass = { ...juvenil, minAge: null, maxAge: null };
    expect(classOptions([open])[0]?.label).toBe("Juvenil (Todas as idades)");
  });
});

describe("toSiteView (JSON de public_site)", () => {
  const logo = (path: string | null) => (path ? `https://cdn.test/${path}` : null);
  const json = {
    name: "Academia Demo (fictício)",
    privacy_text_version: "2026-12-site-provisorio",
    city: "Campinas",
    state: "SP",
    headline: "  Jiu-Jitsu para toda a família  ",
    about: "",
    address_line: "Rua Fictícia, 100",
    whatsapp: "+55 11 91234-5678",
    instagram: "@demo",
    contact_email: "contato@beltflow.test",
    logo_path: "a/logo-b.png",
    // Chave a mais não passa para a página.
    instructor_name: "Não pode aparecer",
    classes: [
      {
        id: kids.id,
        name: "Kids (fictício)",
        audience: "kids",
        min_age: 6,
        max_age: 11,
        default_instructor_id: "zzz",
        schedules: [{ weekday: 1, starts_at: "18:00:00", duration_minutes: 60 }],
      },
    ],
  };

  it("converte para o que as telas usam e limpa os contatos", () => {
    const view = toSiteView("demo", json, logo);
    expect(view).toMatchObject({
      slug: "demo",
      academyName: "Academia Demo (fictício)",
      headline: "Jiu-Jitsu para toda a família",
      about: null,
      whatsapp: "5511912345678",
      instagram: "demo",
      logoUrl: "https://cdn.test/a/logo-b.png",
    });
    expect(view.classes[0]?.slots).toEqual([
      { weekday: 1, startsAt: "18:00:00", durationMinutes: 60 },
    ]);
  });

  it("descarta chaves fora da lista (nada de professor)", () => {
    expect(JSON.stringify(toSiteView("demo", json, logo))).not.toMatch(/instructor|Não pode/);
  });

  it("formato inesperado é erro de integração, não 404", () => {
    expect(() => toSiteView("demo", { academy_name: "x" }, logo)).toThrow();
    expect(() => toSiteView("demo", "texto", logo)).toThrow();
  });
});
