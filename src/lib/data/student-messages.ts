import "server-only";

import {
  type MessageReader,
  SENT_MESSAGES_SHOWN,
  type SentMessage,
} from "@/lib/student-messages/domain";
import { createClient } from "@/lib/supabase/server";

// DAL do recado para o aluno, na ficha (Sprint 20c). Não lê student_notes: as observações são só da equipe. O portal lê por
// src/lib/data/portal.ts.

/** Quem vai ler, com a regra do portal, conferida no banco. Vazio: ninguém. */
export async function messageReaders(studentId: string): Promise<MessageReader[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("student_message_readers", {
    p_student_id: studentId,
  });
  if (error) throw new Error("Falha ao carregar quem lê os recados.");
  return (data ?? []).map((r) => ({
    name: r.reader_name,
    relation: r.relation === "guardian" ? "guardian" : "self",
    hasApp: r.has_app,
  }));
}

/** Os últimos recados. O professor retira só o que ele mesmo escreveu (withdraw_student_message). */
export async function sentMessages(
  academyId: string,
  studentId: string,
  viewer: { userId: string; onlyOwn: boolean },
): Promise<SentMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_messages")
    .select("id, body, created_at, withdrawn_at, created_by, profiles:created_by(full_name)")
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(SENT_MESSAGES_SHOWN);
  if (error) throw new Error("Falha ao carregar os recados.");
  return (data ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    author: m.profiles?.full_name || null,
    createdAt: m.created_at,
    withdrawnAt: m.withdrawn_at,
    canWithdraw: m.withdrawn_at === null && (!viewer.onlyOwn || m.created_by === viewer.userId),
  }));
}
