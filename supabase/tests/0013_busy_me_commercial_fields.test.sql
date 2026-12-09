-- Busy Me (P-019): catálogo de clientes con RLS (dos usuarios), cliente y oportunidad en tareas,
-- tablero y RPC; las tareas existentes quedan con los campos vacíos.
begin;
select plan(30);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

-- A: área con campos comerciales, cliente y tareas ------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.areas (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Área A');
select is((select uses_commercial_fields from public.areas where id = 'a0000000-0000-0000-0000-000000000001'), false, 'un área nace sin campos comerciales');
update public.areas set uses_commercial_fields = true where id = 'a0000000-0000-0000-0000-000000000001';
select is((select uses_commercial_fields from public.areas where id = 'a0000000-0000-0000-0000-000000000001'), true, 'el dueño activa los campos comerciales del área');

insert into public.tasks (id, area_id, title) values ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000001', 'Tarea de ejemplo sin cliente');
select is((select client_id from public.tasks where id = 'a0000000-0000-0000-0000-000000000010'), null, 'una tarea nace sin cliente');
select is((select opportunity from public.tasks where id = 'a0000000-0000-0000-0000-000000000010'), null, 'una tarea nace sin oportunidad');

insert into public.clients (id, name, client_type) values ('a0000000-0000-0000-0000-0000000000c1', 'Cliente 1', 'SI');
select is((select user_id from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1'), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'el trigger pone user_id = auth.uid() en clients');
insert into public.clients (id, name, user_id) values ('a0000000-0000-0000-0000-0000000000c2', 'Cliente 2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select is((select user_id from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2'), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'user_id enviado por el cliente se ignora');
select is((select client_type from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2'), null, 'el tipo de cliente es opcional');
select throws_ok($$ insert into public.clients (name, client_type) values ('Cliente 3', 'XX') $$, '23514', null, 'tipo de cliente fuera de EU/SI/OEM se rechaza');
select throws_ok($$ insert into public.clients (name) values ('  cliente 1 ') $$, '23505', null, 'nombre repetido (sin distinguir mayúsculas ni espacios) se rechaza');
update public.clients set client_type = 'OEM' where id = 'a0000000-0000-0000-0000-0000000000c2';
select is((select client_type from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2'), 'OEM', 'el dueño corrige el tipo de su cliente');

update public.tasks set client_id = 'a0000000-0000-0000-0000-0000000000c1', opportunity = 'Oportunidad de ejemplo'
 where id = 'a0000000-0000-0000-0000-000000000010';
select is((select client_id from public.v_tasks_board where id = 'a0000000-0000-0000-0000-000000000010'), 'a0000000-0000-0000-0000-0000000000c1'::uuid, 'el tablero expone client_id');
select is((select opportunity from public.v_tasks_board where id = 'a0000000-0000-0000-0000-000000000010'), 'Oportunidad de ejemplo', 'el tablero expone opportunity');
select throws_ok($$ update public.tasks set opportunity = E'dos\nlíneas' where id = 'a0000000-0000-0000-0000-000000000010' $$, '23514', null, 'la oportunidad es de una sola línea');
select throws_ok($$ update public.tasks set opportunity = '   ' where id = 'a0000000-0000-0000-0000-000000000010' $$, '23514', null, 'la oportunidad no admite solo espacios (vacío = null)');

-- RPC con cliente y oportunidad --------------------------------------------------------------------
create temp table past as
select * from public.register_past_task(
  p_title       => 'Tarea pasada con cliente',
  p_area_id     => 'a0000000-0000-0000-0000-000000000001',
  p_entries     => '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 10:00-06"}]'::jsonb,
  p_client_id   => 'a0000000-0000-0000-0000-0000000000c1',
  p_opportunity => '  Oportunidad pasada  '
);
select is((select client_id from past), 'a0000000-0000-0000-0000-0000000000c1'::uuid, 'register_past_task guarda el cliente');
select is((select opportunity from past), 'Oportunidad pasada', 'register_past_task guarda la oportunidad recortada');
select is(
  (select status::text from public.register_past_task('Tarea pasada sin cliente', 'a0000000-0000-0000-0000-000000000001',
     '[{"started_at":"2026-01-14 09:00-06","ended_at":"2026-01-14 10:00-06"}]'::jsonb)),
  'done', 'register_past_task sin los parámetros nuevos sigue igual');
create temp table started as
select * from public.create_started_task(
  p_title       => 'Tarea en curso con cliente',
  p_area_id     => 'a0000000-0000-0000-0000-000000000001',
  p_started_at  => now() - interval '1 hour',
  p_client_id   => 'a0000000-0000-0000-0000-0000000000c2',
  p_opportunity => ''
);
select is((select client_id from started), 'a0000000-0000-0000-0000-0000000000c2'::uuid, 'create_started_task guarda el cliente');
select is((select opportunity from started), null, 'create_started_task: oportunidad vacía queda en null');

-- Borrar un cliente no borra la tarea --------------------------------------------------------------
delete from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2';
select is((select count(*)::int from public.tasks where id = (select id from started)), 1, 'borrar el cliente conserva la tarea');
select is((select client_id from public.tasks where id = (select id from started)), null, 'la tarea queda sin cliente');
reset role;

-- anon: nada ---------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select count(*) from public.clients $$, '42501', null, 'anon no tiene grant sobre clients');
reset role;

-- B: no ve, no escribe ni cuelga tareas de los clientes de A ---------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clients), 0, 'B no ve clientes de A');
update public.clients set name = 'hackeado', client_type = 'EU' where id = 'a0000000-0000-0000-0000-0000000000c1';
delete from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1';
insert into public.areas (id, name) values ('b0000000-0000-0000-0000-000000000001', 'Área B');
select throws_ok(
  $$ insert into public.tasks (area_id, client_id, title) values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-0000000000c1', 'colada') $$,
  '42501', null, 'B no puede usar un cliente de A en su propia tarea');
insert into public.tasks (id, area_id, title) values ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000001', 'Tarea B');
select throws_ok(
  $$ update public.tasks set client_id = 'a0000000-0000-0000-0000-0000000000c1' where id = 'b0000000-0000-0000-0000-000000000010' $$,
  '42501', null, 'B no puede asignar un cliente de A al editar su tarea');
select throws_ok(
  $$ select public.create_started_task('colada', 'b0000000-0000-0000-0000-000000000001', now() - interval '1 hour', p_client_id => 'a0000000-0000-0000-0000-0000000000c1') $$,
  '42501', null, 'B no puede usar un cliente de A por la RPC');
select lives_ok($$ insert into public.clients (name, client_type) values ('Cliente 1', 'EU') $$, 'B sí crea su propio cliente, aunque se llame igual que el de A');
select is((select count(*)::int from public.clients), 1, 'B ve solo el suyo');
reset role;

select is((select name || ':' || client_type from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1'), 'Cliente 1:SI', 'el update de B sobre el cliente de A no afectó filas');
select is((select count(*)::int from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1'), 1, 'el delete de B sobre el cliente de A no afectó filas');

select * from finish();
rollback;
