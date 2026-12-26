import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { publicEnv } from "@/lib/env";
import { NOTICE_KINDS } from "@/lib/notices/domain";
import type { Database } from "@/types/database";

// Sprint 20b — o segundo e último arquivo que usa a chave de serviço (o outro é src/lib/public/lead-intake.ts). Só chama as
// três portas do envio de avisos: pegar, contar o resultado e parar os e-mails de uma conta. O teste estático
// tests/unit/lead-intake-static.test.ts prende os dois arquivos e quem os importa. Nada daqui vai para o log.

const delivery = z.object({
  id: z.uuid(),
  channel: z.enum(["push", "email"]),
  kind: z.enum(NOTICE_KINDS),
  total: z.number().int().positive(),
  student_id: z.uuid().nullable(),
  on_date: z.string().nullable(),
  until_date: z.string().nullable(),
  today: z.string(),
  academy_id: z.uuid(),
  academy_name: z.string(),
  academy_slug: z.string(),
  user_id: z.uuid(),
  /** A mesma em toda tentativa do mesmo aviso: pessoa, tipo e fatos. */
  dedupe_key: z.string().min(1),
  ttl: z.number(),
  email: z.string().nullable(),
  devices: z
    .array(z.object({ id: z.uuid(), endpoint: z.string(), p256dh: z.string(), auth: z.string() }))
    .nullable()
    .transform((list) => list ?? []),
});
export type NoticeDelivery = z.infer<typeof delivery>;
const claimed = z.object({ done: z.boolean(), deliveries: z.array(delivery) });
export type ClaimedNotices = z.infer<typeof claimed>;

export type NoticeReport = {
  id: string;
  outcome: "sent" | "unknown" | "retry" | "failed" | "unsent";
  gone: string[];
  retryAfter: number | null;
};

export type NoticeGateway = {
  claim(options: {
    since: string;
    push: boolean;
    emailLimit: number;
    limit: number;
  }): Promise<ClaimedNotices>;
  report(report: NoticeReport): Promise<boolean>;
  stopEmails(academyId: string, userId: string): Promise<boolean>;
};

/** Null sem a chave de serviço. */
export function noticeGateway(): NoticeGateway | null {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (typeof key !== "string" || key.length < 20) return null;
  const client = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    async claim({ since, push, emailLimit, limit }) {
      const { data, error } = await client.rpc("claim_notices", {
        p_since: since,
        p_push: push,
        p_email_limit: emailLimit,
        p_limit: limit,
      });
      if (error) throw new Error("claim_notices");
      return claimed.parse(data);
    },
    async report({ id, outcome, gone, retryAfter }) {
      const { error } = await client.rpc("report_notice", {
        p_delivery_id: id,
        p_outcome: outcome,
        ...(gone.length > 0 ? { p_gone: gone } : {}),
        ...(retryAfter ? { p_retry_after: Math.min(retryAfter, 86_400) } : {}),
      });
      return !error;
    },
    async stopEmails(academyId, userId) {
      const { error } = await client.rpc("stop_notice_emails", {
        p_academy_id: academyId,
        p_user_id: userId,
      });
      return !error;
    },
  };
}
