-- =============================================================================
-- BeltFlow — produção (Sprint 10b, P2): o primeiro Super Admin.
-- Roda UMA vez, pelo SQL Editor do painel, DEPOIS de o fundador criar a conta dele no app e
-- confirmar o e-mail. Troque o e-mail abaixo pelo da conta do fundador (nunca no repositório).
-- Se o e-mail não existir em auth.users, nada é gravado e a conferência volta vazia.
-- =============================================================================

insert into public.platform_admins (user_id)
select u.id
from auth.users u
where u.email = lower('TROQUE-PELO-SEU-EMAIL')
  and u.email_confirmed_at is not null
on conflict do nothing;

-- Conferência: quem é Super Admin.
select u.email, a.created_at
from public.platform_admins a
join auth.users u on u.id = a.user_id;
