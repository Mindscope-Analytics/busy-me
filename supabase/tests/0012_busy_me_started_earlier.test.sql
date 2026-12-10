-- Busy Me (P-019): create_started_task crea la tarea Activa con el cronómetro abierto desde un
-- inicio pasado; valida el inicio; el cliente sigue sin poder hacerlo por insert directo; dos usuarios.
begin;
select plan(16);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.areas (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Área A');
insert into public.requesters (id, area_id, name) values ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Solicitante 1');

-- Empezó hace 2 h: nace Activa con un tramo abierto desde ese instante ----------------------------
create temp table started as
select * from public.create_started_task(
  p_title        => 'Tarea de ejemplo que ya empezó',
  p_area_id      => 'a0000000-0000-0000-0000-000000000001',
  p_started_at   => now() - interval '2 hours',
  p_requester_id => 'a0000000-0000-0000-0000-000000000002',
  p_priority     => 1::smallint
);
select is((select status::text from started), 'started', 'nace started');
select is((select started_at from started), now() - interval '2 hours', 'started_at = el inicio dado');
select is((select completed_at from started), null, 'sin completed_at');
select is((select user_id from started), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'user_id sale de la sesión');
select is((select priority::int from started), 1, 'conserva la prioridad');
select is(
  (select count(*)::int from public.time_entries where task_id = (select id from started) and ended_at is null and started_at = now() - interval '2 hours'),
  1, 'un tramo abierto que inicia en el instante dado');
select is((select is_active from public.v_tasks_board where id = (select id from started)), true, 'tablero: activa');
select is((select active_since from public.v_tasks_board where id = (select id from started)), now() - interval '2 hours', 'tablero: activa desde el inicio dado');
select is((select total_clock_seconds from public.v_tasks_board where id = (select id from started)), 7200, 'tablero: el reloj lleva las 2 h transcurridas');

-- El resto del ciclo sigue igual: Pausar cierra el tramo ------------------------------------------
select is((select public.pause_task((select id from started))), 1, 'pause_task cierra el tramo abierto');

-- Validaciones ------------------------------------------------------------------------------------
select throws_ok($$ select public.create_started_task('x', 'a0000000-0000-0000-0000-000000000001', now() + interval '5 minutes') $$,
  'P0001', 'started_at: cannot be in the future', 'inicio en el futuro se rechaza');
select throws_ok($$ select public.create_started_task('x', 'a0000000-0000-0000-0000-000000000001', null) $$,
  'P0001', 'started_at: required', 'inicio nulo se rechaza');
select is((select count(*)::int from public.tasks where title = 'x'), 0, 'un rechazo no deja la tarea a medias');

-- Sin la RPC el cliente no puede crear una tarea ya iniciada (guarda de ADR-0006) -----------------
select throws_ok(
  $$ insert into public.tasks (area_id, title, status, started_at) values ('a0000000-0000-0000-0000-000000000001', 'directa', 'started', now() - interval '1 hour') $$,
  'P0001', null, 'insert directo de una tarea started se rechaza');
reset role;

-- Otro usuario: no puede crear en el área de A ni ve la tarea -------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.create_started_task('colada', 'a0000000-0000-0000-0000-000000000001', now() - interval '1 hour') $$,
  '42501', null, 'B no puede crear una tarea iniciada en el área de A');
select is((select count(*)::int from public.v_tasks_board where id = (select id from started)), 0, 'B no ve la tarea de A');
reset role;

select * from finish();
rollback;
