// Revisão geral antes do piloto: um responsável por e-mail e o parentesco corrigível (20270101000900,
// S870 a S879).
import { replaceInFunction } from "../lib/sabotage.mjs";

const CREATE =
  "public.create_and_link_guardian(uuid, text, text, text, public.guardian_relationship, boolean)";
const UPDATE = "public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean)";

export const sprint = "revisao-alunos";
export const files = ["56_people_records"];
export const sabotages = [
  [
    "S870 o cadastro não procura o e-mail na academia (o segundo filho cria outra ficha)",
    replaceInFunction("S870", CREATE, "if v_email is not null then", "if false then"),
  ],
  [
    "S871 a procura pelo e-mail atravessa academias",
    replaceInFunction(
      "S871",
      CREATE,
      "g.academy_id = v_s.academy_id and g.email = v_email",
      "g.email = v_email",
    ),
  ],
  [
    "S872 entre fichas repetidas, a conta do portal não tem preferência",
    replaceInFunction("S872", CREATE, "(g.profile_id is not null) desc, ", ""),
  ],
  [
    "S873 o telefone digitado troca o que a ficha já tinha",
    replaceInFunction("S873", CREATE, "where g.id = v_id and g.phone is null", "where g.id = v_id"),
  ],
  [
    "S874 o reenvio não reconhece o responsável que o aluno já tem",
    replaceInFunction("S874", CREATE, "if found then return v_id; end if;", "v_id := null;"),
  ],
  [
    "S875 corrigir o vínculo não confere o papel",
    replaceInFunction(
      "S875",
      UPDATE,
      "perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);",
      "",
    ),
  ],
  [
    "S876 o menor ativo pode ficar sem responsável legal",
    replaceInFunction(
      "S876",
      UPDATE,
      "if v_s.status = 'active' then raise exception 'minor_requires_guardian'; end if;",
      "",
    ),
  ],
  [
    "S877 o menor com foto pode ficar sem responsável legal",
    replaceInFunction(
      "S877",
      UPDATE,
      "if v_s.photo_path is not null then raise exception 'minor_photo_requires_guardian'; end if;",
      "",
    ),
  ],
  [
    "S878 corrigir o vínculo com um aluno muda o vínculo com os irmãos",
    replaceInFunction(
      "S878",
      UPDATE,
      "where sg.student_id = v_s.id and sg.guardian_id = p_guardian_id",
      "where sg.guardian_id = p_guardian_id",
    ),
  ],
  [
    "S879 o reenvio não espera o primeiro envio (sem a trava do aluno)",
    replaceInFunction("S879", CREATE, " for no key update", ""),
  ],
];
