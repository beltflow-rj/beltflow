// Revisão geral antes do piloto: textos do Histórico e do aviso do site (20270101001200, S940 a S945).
import { replaceInFunction } from "../lib/sabotage.mjs";

const ACTION_TEXT = "private.audit_action_text(text, text, jsonb, jsonb)";

export const sprint = "revisao-textos";
export const files = ["62_review_texts"];
export const sabotages = [
  [
    "S940 qualquer mudança numa aula aberta diz que ela foi reaberta",
    replaceInFunction(
      "S940",
      ACTION_TEXT,
      "v_status_to = 'open' and v_status_from = 'cancelled'",
      "v_status_to = 'open'",
    ),
  ],
  [
    "S941 apagar um aluno com conteúdo diz que foi a pedido",
    replaceInFunction(
      "S941",
      ACTION_TEXT,
      "p_action = 'delete' and p_old is null and p_new is null",
      "p_action = 'delete'",
    ),
  ],
  [
    "S942 a marca de responsável legal mudada fica sem frase",
    replaceInFunction(
      "S942",
      ACTION_TEXT,
      "or (p_old ->> 'is_legal_guardian') is distinct from (p_new ->> 'is_legal_guardian')",
      "",
    ),
  ],
  [
    "S943 a planilha que só completa cadastros diz que importou zero",
    replaceInFunction(
      "S943",
      ACTION_TEXT,
      "coalesce((p_new ->> 'completed_count')::integer, 0)",
      "0",
    ),
  ],
  [
    "S944 importação de antes da contagem nova fica sem frase",
    replaceInFunction(
      "S944",
      ACTION_TEXT,
      "coalesce((p_new ->> 'completed_count')::integer, 0)",
      "(p_new ->> 'completed_count')::integer",
    ),
  ],
  [
    "S945 a versão antiga do aviso do site deixa de valer",
    replaceInFunction("S945", "private.site_consent_versions()", "'2026-12-site-provisorio', ", ""),
  ],
];
