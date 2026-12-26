-- =============================================================================
-- BeltFlow — Sprint 19b, parte 4: o convite diz se a conta conectada é outra (contrato docs/sprints/sprint-19/CONTRACT.md)
--
-- A prévia do convite da equipe e a do portal ganham wrong_account no fim: verdadeiro quando o e-mail confirmado de quem
-- está conectado não é o do convite, sem diferença de maiúsculas; nulo quando a conta ainda não confirmou o e-mail. O
-- e-mail do convite continua só mascarado. Quem não está conectado continua recebendo not_authenticated.
--
-- Não destrutiva: o tipo de retorno muda, e por isso as duas são apagadas e criadas de novo, com os mesmos grants. O
-- resto do corpo é o que estava em vigor. O aceite não muda: é ele que recusa a conta errada.
-- =============================================================================

drop function public.get_invitation_preview(text);
create function public.get_invitation_preview(p_token text)
returns table (academy_name text, role public.academy_role, email_hint text, status text, wrong_account boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  return query
    select a.name,
           i.role,
           left(i.email, 2) || '***@' || split_part(i.email, '@', 2),
           case
             when i.revoked_at is not null then 'revoked'
             when i.accepted_at is not null then 'accepted'
             when i.expires_at <= now() then 'expired'
             else 'pending'
           end,
           lower(i.email) <> private.current_user_email()
    from public.academy_invitations i
    join public.academies a on a.id = i.academy_id
    where i.token_hash = private.hash_token(p_token);
end;
$$;
revoke all on function public.get_invitation_preview(text) from public, anon, authenticated, service_role;
grant execute on function public.get_invitation_preview(text) to authenticated;

drop function public.get_portal_invitation_preview(text);
create function public.get_portal_invitation_preview(p_token text)
returns table (academy_name text, kind text, email_hint text, status text, wrong_account boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  return query
    select a.name,
           i.kind,
           left(i.email, 2) || '***@' || split_part(i.email, '@', 2),
           case
             when i.revoked_at is not null then 'revoked'
             when i.accepted_at is not null then 'accepted'
             when i.expires_at <= now() then 'expired'
             else 'pending'
           end,
           lower(i.email) <> private.current_user_email()
    from public.portal_invitations i
    join public.academies a on a.id = i.academy_id
    where i.token_hash = private.hash_token(p_token);
end;
$$;
revoke all on function public.get_portal_invitation_preview(text) from public, anon, authenticated, service_role;
grant execute on function public.get_portal_invitation_preview(text) to authenticated;
