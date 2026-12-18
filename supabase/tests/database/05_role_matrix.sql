-- Matriz de gestão de papéis. DEVE ser idêntica a src/lib/permissions/roles.ts
-- (tests/unit/roles.test.ts verifica o lado TypeScript com a mesma matriz).
begin;
select plan(1);

select results_eq(
  $$ select a::text || '>' || t::text
     from unnest(enum_range(null::public.academy_role)) a,
          unnest(enum_range(null::public.academy_role)) t
     where private.can_manage_role(a, t)
     order by 1 $$,
  array['admin>financial', 'admin>instructor', 'owner>admin', 'owner>financial', 'owner>instructor'],
  'Matriz de papéis gerenciáveis no banco'
);

select * from finish();
rollback;
