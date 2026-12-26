// Sprint 19b: o convite diz se a conta conectada é outra (20270101002500, S1292 a S1299).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "19b-convite";
export const files = ["74_invitation_account"];

const TEAM = "public.get_invitation_preview(text)";
const PORTAL = "public.get_portal_invitation_preview(text)";
const RULE = "lower(i.email) <> private.current_user_email()";
const HINT = "left(i.email, 2) || '***@' || split_part(i.email, '@', 2)";

export const sabotages = [
  [TEAM, "da equipe", 1292],
  [PORTAL, "do portal", 1296],
].flatMap(([signature, label, first]) =>
  [
    [
      "compara só o começo do e-mail",
      RULE,
      "left(i.email, 10) <> left(private.current_user_email(), 10)",
    ],
    ["a conta sem e-mail confirmado vira conta errada", RULE, `coalesce(${RULE}, true)`],
    [
      "maiúscula vira conta errada",
      RULE,
      "i.email <> (select u.email from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null)",
    ],
    ["mostra o e-mail inteiro do convite", HINT, "i.email::text"],
  ].map(([what, from, to], i) => {
    const id = `S${first + i}`;
    return [`${id} convite ${label}: ${what}`, replaceInFunction(id, signature, from, to)];
  }),
);
