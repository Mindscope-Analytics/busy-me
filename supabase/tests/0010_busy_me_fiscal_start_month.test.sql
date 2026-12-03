-- Busy Me (P-017): profiles.fiscal_year_start_month con dos usuarios: default 10, check 1–12,
-- cada quien cambia solo el suyo; B no ve ni toca el de A; anon nada.
begin;
select plan(10);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

select is((select fiscal_year_start_month from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 10::smallint, 'default = 10 (octubre)');

-- A cambia el suyo -------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.profiles), 1, 'A solo ve su perfil');
update public.profiles set fiscal_year_start_month = 4 where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select is((select fiscal_year_start_month from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 4::smallint, 'A actualiza su mes de inicio');
select throws_ok($$ update public.profiles set fiscal_year_start_month = 13 where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$,
  '23514', null, '13 viola el check 1–12');
select throws_ok($$ update public.profiles set fiscal_year_start_month = 0 where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$,
  '23514', null, '0 viola el check 1–12');
select throws_ok($$ update public.profiles set is_admin = true where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$,
  '42501', null, 'el grant de columna no abre is_admin');
reset role;

-- B: no ve ni cambia el de A ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 0, 'B no ve el perfil de A');
update public.profiles set fiscal_year_start_month = 7 where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
reset role;
select is((select fiscal_year_start_month from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 4::smallint, 'el update de B sobre A no afectó filas');
select is((select fiscal_year_start_month from public.profiles where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 10::smallint, 'B conserva su default');

-- anon --------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select fiscal_year_start_month from public.profiles $$, '42501', null, 'anon no lee profiles');
reset role;

select * from finish();
rollback;
