import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MORE_FEATURES, salesQuestions } from "@/components/sales/content";
import { SALES_PLANS, SALES_TRIAL_DAYS } from "@/lib/sales/plans";

// A página de vendas não lê o banco (visitante não vê platform_plans). Estes testes prendem os preços dela ao
// catálogo da migration, que é o que a cobrança usa.

const DIR = join(__dirname, "..", "..", "supabase", "migrations");
const migrations = readdirSync(DIR).map((file) => ({
  file,
  sql: readFileSync(join(DIR, file), "utf8"),
}));
const billing = migrations.find(({ file }) => file.startsWith("20261230000100_"))!.sql;

describe("preços da página de vendas", () => {
  it("nome, preço e limite são os do catálogo da migration", () => {
    const catalog = [
      ...billing.matchAll(
        /\('(start|pro|elite)', '([^']+)', 1, (\d+), (\d+),\s*array\[([^\]]+)\]/g,
      ),
    ].map(([, code, name, price, limit, features]) => ({
      code,
      name,
      priceCents: Number(price),
      studentLimit: Number(limit),
      prioritySupport: features!.includes("'priority_support'"),
    }));
    expect(catalog).toHaveLength(3);
    expect(SALES_PLANS.map(({ appLookCents: _, ...plan }) => plan)).toEqual(catalog);
  });

  it("nenhuma migration depois dela põe outro preço no catálogo", () => {
    // create or replace da função que grava a versão nova é permitido; valor fixo, não.
    const others = migrations.filter(({ sql }) =>
      /insert into public\.platform_plans[^;]*values\s*\('(start|pro|elite)'/.test(sql),
    );
    expect(others.map(({ file }) => file.slice(0, 14))).toEqual(["20261230000100"]);
  });

  it("a personalização custa R$ 100 só no Belt Start, e o teste tem os dias do banco", () => {
    expect(SALES_PLANS.map((plan) => plan.appLookCents)).toEqual([10_000, 0, 0]);
    const days = /default_trial_days\s+integer not null default (\d+)/.exec(billing)?.[1];
    expect(SALES_TRIAL_DAYS).toBe(Number(days));
  });
});

describe("o texto só promete o que existe", () => {
  const all = [
    ...MORE_FEATURES.flatMap(({ title, text }) => [title, text]),
    ...[true, false].flatMap((canTalk) =>
      salesQuestions(canTalk).flatMap(({ question, answer }) => [question, answer]),
    ),
  ];

  it("nada de unidades, domínio próprio, automação nem mensagem que sai sozinha", () => {
    expect(all.join(" ")).not.toMatch(/unidades|domínio|autom[aá]ti|automa[cç]/i);
  });

  it("diz o que vem depois do teste, sem prometer a cópia de tudo", () => {
    const answers = new Map(salesQuestions(true).map((q) => [q.question, q.answer]));
    const after = answers.get(`E depois dos ${SALES_TRIAL_DAYS} dias?`);
    for (const promise of ["grátis", "não pede cartão", "vence depois do teste", "sem cobrar"])
      expect(after).toContain(promise);
    expect(answers.get("De quem são os dados dos alunos?")).toContain("o que não vem");
  });

  it("sem travessão, e sem mandar tocar num botão que não está na página", () => {
    expect(all.filter((text) => /[—–]/.test(text))).toEqual([]);
    const text = (canTalk: boolean) => JSON.stringify(salesQuestions(canTalk));
    expect(text(true)).toContain("Toque em Quero conhecer");
    expect(text(false)).not.toContain("Quero conhecer");
  });
});
