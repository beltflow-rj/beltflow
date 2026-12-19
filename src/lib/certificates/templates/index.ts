import type { TemplateKey } from "@/lib/certificates/types";
import { classic } from "@/lib/certificates/templates/classic";
import { minimal } from "@/lib/certificates/templates/minimal";
import { modern } from "@/lib/certificates/templates/modern";
import type { TemplateDefinition } from "@/lib/certificates/templates/types";

export const TEMPLATES: Record<TemplateKey, TemplateDefinition> = { classic, modern, minimal };
