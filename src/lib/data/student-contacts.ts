import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { createClient } from "@/lib/supabase/server";
import { isMinor } from "@/lib/students/domain";

// Sprint 19b — para quem vai a mensagem de um aluno que não está num aviso ("Ainda não vieram" e Sua semana). Espelho do
// `contact` de private.alert_list (20261228000400_actions_review_fixes.sql): o adulto recebe a dele; a do menor vai ao
// responsável legal; quem marcou "não quer mensagens" não recebe, e o telefone nem sai daqui.

const ERROR = "Falha ao carregar os contatos dos alunos.";
/** Os ids vão no endereço da leitura: em blocos, ele não passa do tamanho aceito. */
const BLOCK = 100;

type LegalLink = {
  is_legal_guardian: boolean;
  linked_at: string;
  guardians: { id: string; full_name: string; phone: string | null; contact_opt_out: boolean };
};

/** O responsável legal que recebe: o que pode primeiro, depois o que tem telefone, e o vínculo mais antigo. */
function legalGuardian(links: readonly LegalLink[]) {
  const rank = ({ guardians: g }: LegalLink) => (g.phone ? (g.contact_opt_out ? 1 : 0) : 2);
  return links
    .filter((link) => link.is_legal_guardian)
    .toSorted(
      (a, b) =>
        rank(a) - rank(b) ||
        a.linked_at.localeCompare(b.linked_at) ||
        a.guardians.id.localeCompare(b.guardians.id),
    )[0]?.guardians;
}

const reach = (
  target: "student" | "guardian",
  name: string | null,
  phone: string | null,
  optOut: boolean,
): AlertContact => ({
  target,
  name,
  phone: optOut ? null : phone,
  whatsappAllowed: !optOut && phone !== null,
  blockedReason: optOut ? "opt_out" : phone === null ? "no_phone" : null,
});

/** O contato de cada aluno pedido. `today`: o dia da academia, que diz quem é menor. */
export async function studentContacts(
  academyId: string,
  studentIds: readonly string[],
  today: string,
): Promise<Map<string, AlertContact>> {
  if (studentIds.length === 0) return new Map();
  const supabase = await createClient();
  const blocks = Array.from({ length: Math.ceil(studentIds.length / BLOCK) }, (_, i) =>
    studentIds.slice(i * BLOCK, (i + 1) * BLOCK),
  );
  const pages = await Promise.all(
    blocks.map(async (ids) => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id, full_name, birth_date, phone, contact_opt_out, student_guardians(is_legal_guardian, linked_at, guardians!inner(id, full_name, phone, contact_opt_out))",
        )
        .eq("academy_id", academyId)
        .in("id", ids);
      if (error) throw new Error(ERROR);
      return data;
    }),
  );
  return new Map(
    pages.flat().map((s) => {
      if (!isMinor(s.birth_date, today))
        return [s.id, reach("student", s.full_name, s.phone, s.contact_opt_out)];
      const guardian = legalGuardian(s.student_guardians);
      return [
        s.id,
        guardian
          ? reach(
              "guardian",
              guardian.full_name,
              guardian.phone,
              s.contact_opt_out || guardian.contact_opt_out,
            )
          : {
              target: "guardian",
              name: null,
              phone: null,
              whatsappAllowed: false,
              blockedReason: "no_legal_guardian",
            },
      ];
    }),
  );
}
