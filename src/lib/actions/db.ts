import { z } from "zod";

// Sprint 08a — o ÚNICO ponto que fala com as tabelas e funções novas da 08a sem o tipo gerado.
// Enquanto src/types/database.ts não tiver alert_settings, message_templates, list_alerts,
// academy_results e afins (a frente BANCO regenera os tipos quando as migrations ficarem prontas),
// o cliente tipado recusaria esses nomes. Aqui o cast fica num lugar só, e TODO retorno é validado
// com Zod antes de sair do DAL (um formato inesperado vira erro, nunca um dado torto na tela).
// Quando os tipos chegarem, dá para trocar `untyped(client)` por `client` sem mudar quem chama.

export type DbError = { message?: string; code?: string };
export type DbResult = { data: unknown; error: DbError | null };

/** O pedaço do construtor de consultas do supabase-js que o DAL da 08a usa. */
export interface UntypedQuery extends PromiseLike<DbResult> {
  select(columns: string): UntypedQuery;
  eq(column: string, value: unknown): UntypedQuery;
  order(column: string, options?: { ascending?: boolean }): UntypedQuery;
  limit(count: number): UntypedQuery;
  maybeSingle(): UntypedQuery;
}

export interface UntypedClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<DbResult>;
  from(table: string): UntypedQuery;
}

/** O cliente do Supabase sem o tipo do banco (cast documentado acima). */
export function untyped(client: unknown): UntypedClient {
  return client as UntypedClient;
}

/**
 * Valida o retorno do banco com o esquema; formato inesperado vira o erro `message` (genérico, em
 * português), sem vazar o detalhe para a tela.
 */
export function parseRows<T>(schema: z.ZodType<T>, data: unknown, message: string): T[] {
  const parsed = z.array(schema).safeParse(data ?? []);
  if (!parsed.success) throw new Error(message);
  return parsed.data;
}

/** Data do banco (AAAA-MM-DD). */
export const dbDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Momento do banco (timestamptz em texto). */
export const dbTimestamp = z.string().min(1);
/** numeric do Postgres: o PostgREST manda número ou texto. */
export const dbNumeric = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
]);
/**
 * uuid do banco: qualquer uuid no formato 8-4-4-4-12 (o z.uuid() exige versão e variante RFC, e
 * um id gerado de outro jeito derrubaria a lista inteira).
 */
export const dbUuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  .transform((v) => v.toLowerCase());
