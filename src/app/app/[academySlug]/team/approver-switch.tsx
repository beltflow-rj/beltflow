"use client";

import { setGraduationApproverAction } from "@/features/graduation/actions";
import { setPaymentRecorderAction } from "@/features/team/actions";

import { MemberMarkSwitch } from "./member-mark-switch";

type Props = { slug: string; membershipId: string; memberName: string };

/** "Aprova graduações" (set_graduation_approver). */
export function ApproverSwitch({
  slug,
  membershipId,
  memberName,
  approves,
}: Props & { approves: boolean }) {
  return (
    <MemberMarkSwitch
      mark="Aprova graduações"
      memberName={memberName}
      on={approves}
      action={setGraduationApproverAction.bind(null, slug, membershipId)}
    >
      <p>Ligar: {memberName} vai poder confirmar faixas e aprovar graduações.</p>
    </MemberMarkSwitch>
  );
}

/** "Registra pagamentos" (set_payment_recorder). A frase diz o que o professor passa a ver, e o que não vê. */
export function RecorderSwitch({
  slug,
  membershipId,
  memberName,
  records,
}: Props & { records: boolean }) {
  return (
    <MemberMarkSwitch
      mark="Registra pagamentos"
      memberName={memberName}
      on={records}
      action={setPaymentRecorderAction.bind(null, slug, membershipId)}
    >
      <p>
        Ligar: {memberName} vai poder buscar um aluno, ver o que falta pagar das mensalidades dele,
        dar baixa e tirar o recibo. Vai ver também quem atrasou na academia inteira, com o mês, o
        valor e o WhatsApp.
      </p>
      <p>
        Não vai ver os totais da academia, o Caixa, os planos nem os descontos. Também não estorna.
      </p>
    </MemberMarkSwitch>
  );
}
