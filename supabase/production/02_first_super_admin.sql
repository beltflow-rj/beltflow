-- =============================================================================
-- BeltFlow — produção (Sprint 10b, P2): o primeiro Super Admin.
-- Roda UMA vez, pelo SQL Editor do painel, DEPOIS de o fundador criar a conta dele no app e
-- confirmar o e-mail. Troque o e-mail abaixo pelo da conta do fundador (nunca no repositório).
-- Se o e-mail não existir em auth.users, nada é gravado e a conferência volta vazia.
-- =============================================================================

-- Só se houver exatamente UMA conta confirmada com esse e-mail (sem diferenciar maiúsculas): um
-- e-mail digitado errado que coincidisse com a conta de outra pessoa não vira Super Admin sem
-- ninguém ver (revisão de segurança da 10b, B4). Confira o e-mail e o id na conferência abaixo.
insert into public.platform_admins (user_id)
select u.id
from auth.users u
where lower(u.email) = lower('TROQUE-PELO-SEU-EMAIL')
  and u.email_confirmed_at is not null
  and (select count(*) from auth.users x where lower(x.email) = lower('TROQUE-PELO-SEU-EMAIL')) = 1
on conflict do nothing;

-- Conferência: quem é Super Admin (confira o e-mail e o id antes de seguir).
select u.email, u.id, a.created_at
from public.platform_admins a
join auth.users u on u.id = a.user_id;
