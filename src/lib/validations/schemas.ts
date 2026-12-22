import { z } from "zod";

// Mensagens em português; regras alinhadas às constraints do banco e do Supabase Auth.

export const emailSchema = z
  .string({ error: "Informe o e-mail." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "E-mail inválido." }).max(254, { error: "E-mail muito longo." }));

export const passwordSchema = z
  .string({ error: "Informe a senha." })
  .min(10, { error: "A senha precisa ter pelo menos 10 caracteres." })
  .max(72, { error: "A senha pode ter no máximo 72 caracteres." })
  .regex(/[A-Za-z]/, { error: "A senha precisa ter letras." })
  .regex(/[0-9]/, { error: "A senha precisa ter números." });

export const fullNameSchema = z
  .string({ error: "Informe seu nome." })
  .trim()
  .min(2, { error: "Informe seu nome completo." })
  .max(120, { error: "Nome muito longo." });

export const slugSchema = z
  .string({ error: "Informe o identificador." })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, {
    error: "Use 3 a 48 caracteres: letras minúsculas, números e hífen (sem hífen nas pontas).",
  });

export const academyNameSchema = z
  .string({ error: "Informe o nome da academia." })
  .trim()
  .min(2, { error: "Nome muito curto." })
  .max(120, { error: "Nome muito longo." });

export const invitableRoleSchema = z.enum(["admin", "instructor", "financial"], {
  error: "Papel inválido.",
});

export const uuidSchema = z.uuid({ error: "Identificador inválido." });

/** Token de convite: 32 bytes aleatórios em base64url sem padding (43 caracteres). */
export const invitationTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, { error: "Convite inválido." });

export const signUpSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    error: "As senhas não conferem.",
    path: ["confirmPassword"],
  });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "Informe a senha." }),
});

export const updatePasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    error: "As senhas não conferem.",
    path: ["confirmPassword"],
  });

export const createAcademySchema = z.object({
  name: academyNameSchema,
  slug: slugSchema,
  ownerEmail: emailSchema,
});

export const inviteMemberSchema = z.object({
  email: emailSchema,
  role: invitableRoleSchema,
});

/** Aceita apenas caminhos internos ("/x"), bloqueando open redirect ("//evil", "https://..."). */
export function safeNextPath(value: unknown, fallback = "/app"): string {
  if (typeof value !== "string") return fallback;
  // Navegadores descartam TAB, CR e LF dentro de URLs e tratam "\" como "/": "/\t/evil.com"
  // vira "//evil.com" (outro domínio). Qualquer caractere de controle ou barra invertida,
  // em qualquer posição, invalida o destino.
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  // Confirma com o parser de URL do próprio padrão WHATWG que o destino fica na mesma origem.
  const base = "http://beltflow.invalid";
  try {
    const url = new URL(value, base);
    // "/.//evil.com" fica nesta origem, mas o caminho normalizado vira "//evil.com" (outro domínio).
    if (url.origin !== base || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** Converte um nome em sugestão de slug ("Academia São Jorge" → "academia-sao-jorge"). */
export function suggestSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}
