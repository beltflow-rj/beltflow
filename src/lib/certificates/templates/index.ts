import { classic } from "@/lib/certificates/templates/classic";
import { minimal } from "@/lib/certificates/templates/minimal";
import { modern } from "@/lib/certificates/templates/modern";
import type { TemplateDefinition } from "@/lib/certificates/templates/types";
import type { TemplateKey } from "@/lib/certificates/types";

/**
 * Registro único dos modelos. A chave é a de certificate_settings.template_key; o Record obriga a
 * registrar todo TemplateKey. Um modelo novo entra aqui, em TemplateKey e no CHECK do banco.
 */
export const TEMPLATES: Record<TemplateKey, TemplateDefinition> = { classic, modern, minimal };

/** O modelo da chave, ou o clássico (o padrão) para uma chave desconhecida. */
export function templateFor(key: string): TemplateDefinition {
  return (TEMPLATES as Record<string, TemplateDefinition | undefined>)[key] ?? TEMPLATES.classic;
}
