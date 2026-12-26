import "server-only";

import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/** Formato do slug na URL (o mesmo de slugSchema), conferido antes de ir ao banco. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

/** O slug em minúsculas, ou null se o formato não serve. */
export function publicSlug(slug: unknown): string | null {
  const normalized = typeof slug === "string" ? slug.trim().toLowerCase() : "";
  return SLUG.test(normalized) ? normalized : null;
}

function noStoreFetch(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(input, { ...init, cache: "no-store" });
}

/** Cliente anônimo das páginas públicas (/a/*): sem sessão, sem cookies e sem cache. Um por pedido. */
export function anonClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: noStoreFetch },
    },
  );
}
