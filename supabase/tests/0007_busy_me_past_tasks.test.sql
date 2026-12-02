-- Busy Me (P-013): register_past_task, update_task_times y borrado de tareas en cascada, con dos usuarios.
begin;
select plan(34);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

-- Una tarea cancelled de A (ninguna RPC la crea todavía: se inserta como postgres bajo via_rpc).
select set_config('busy_me.via_rpc', '1', true);
insert into public.areas (id, user_id, name) values ('a0000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Área A');
insert into public.tasks (id, user_id, area_id, title, status, started_at, completed_at) values
  ('a0000000-0000-0000-0000-000000000013', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-000000000001', 'Tarea cancelada', 'cancelled', '2026-01-12 09:00-06', '2026-01-12 10:00-06');
select set_config('busy_me.via_rpc', '', true);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.requesters (id, area_id, name) values ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Solicitante 1');

-- register_past_task: éxito con dos tramos en días distintos ---------------------------------
create temp table reg as
select * from public.register_past_task(
  p_title        => 'Tarea de ejemplo pasada',
  p_area_id      => 'a0000000-0000-0000-0000-000000000001',
  p_requester_id => 'a0000000-0000-0000-0000-000000000002',
  p_entries      => '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06","note":" primera sesión "},
                      {"started_at":"2026-01-13 16:00-06","ended_at":"2026-01-13 17:30-06"}]'::jsonb
);
select is((select status::text from reg), 'done', 'register_past_task → done');
select is((select started_at from reg), '2026-01-12 09:00-06'::timestamptz, 'started_at = inicio del primer tramo');
select is((select completed_at from reg), '2026-01-13 17:30-06'::timestamptz, 'completed_at por defecto = fin del último tramo');
select is((select requester_id from reg), 'a0000000-0000-0000-0000-000000000002', 'conserva el solicitante');
select is((select count(*)::int from public.time_entries where task_id = (select id from reg) and ended_at is not null), 2, 'dos tramos cerrados');
select is((select note from public.time_entries where task_id = (select id from reg) order by started_at limit 1), 'primera sesión', 'la nota se recorta');
select results_eq(
  $$ select day, clock_seconds from public.v_time_allocated where task_id = (select id from reg) order by day $$,
  $$ values ('2026-01-12'::date, 7200), ('2026-01-13'::date, 5400) $$,
  'v_time_allocated reparte cada tramo en su día (America/Mexico_City)');
select is((select total_clock_seconds from public.v_tasks_board where id = (select id from reg)), 12600, 'tablero: 3 h 30 m de reloj');

-- completed_at explícito -----------------------------------------------------------------------
select is(
  (select completed_at from public.register_past_task('Otra pasada', 'a0000000-0000-0000-0000-000000000001',
     '[{"started_at":"2026-01-14 09:00-06","ended_at":"2026-01-14 10:00-06"}]'::jsonb, '2026-01-15 12:00-06'::timestamptz)),
  '2026-01-15 12:00-06'::timestamptz, 'completed_at explícito se respeta');

-- validaciones ----------------------------------------------------------------------------------
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001', '[]'::jsonb) $$,
  'P0001', 'entries: at least one entry is required', 'sin tramos se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 11:00-06","ended_at":"2026-01-12 11:00-06"}]'::jsonb) $$,
  'P0001', 'entries: end must be after start', 'fin = inicio se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 11:00-06","ended_at":"2026-01-12 10:00-06"}]'::jsonb) $$,
  'P0001', 'entries: end must be after start', 'fin < inicio se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06"},
    {"started_at":"2026-01-12 10:30-06","ended_at":"2026-01-12 12:00-06"}]'::jsonb) $$,
  'P0001', 'entries: overlap', 'tramos traslapados se rechazan');
select lives_ok($$ select public.register_past_task('contigua', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06"},
    {"started_at":"2026-01-12 11:00-06","ended_at":"2026-01-12 12:00-06"}]'::jsonb) $$,
  'tramos contiguos (fin = inicio del siguiente) sí pasan');
select throws_ok(
  format($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001', %L::jsonb) $$,
    jsonb_build_array(jsonb_build_object('started_at', now() - interval '1 hour', 'ended_at', now() + interval '1 hour'))),
  'P0001', 'entries: cannot be in the future', 'un tramo que termina en el futuro se rechaza');
select throws_ok(
  format($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
    '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06"}]'::jsonb, %L::timestamptz) $$, now() + interval '1 day'),
  'P0001', 'completed_at: cannot be in the future', 'término en el futuro se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06"}]'::jsonb, '2026-01-11 09:00-06'::timestamptz) $$,
  'P0001', 'completed_at: cannot be before started_at', 'término anterior al inicio se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06"}]'::jsonb) $$,
  'P0001', 'entries: started_at and ended_at are required', 'un tramo sin fin se rechaza');

-- update_task_times ------------------------------------------------------------------------------
select is(
  (select started_at from public.update_task_times((select id from reg), '2026-01-12 08:30-06'::timestamptz, null)),
  '2026-01-12 08:30-06'::timestamptz, 'update_task_times corrige started_at y conserva completed_at (null = sin cambio)');
select is((select completed_at from public.tasks where id = (select id from reg)), '2026-01-13 17:30-06'::timestamptz, 'completed_at no cambió');
select is(
  (select completed_at from public.update_task_times((select id from reg), null, '2026-01-14 09:00-06'::timestamptz)),
  '2026-01-14 09:00-06'::timestamptz, 'update_task_times corrige completed_at');
select throws_ok(
  format($$ select public.update_task_times(%L, null, %L::timestamptz) $$, (select id from reg), now() + interval '1 hour'),
  'P0001', 'task times: cannot be in the future', 'término en el futuro se rechaza');
select throws_ok(
  format($$ select public.update_task_times(%L, '2026-01-15 09:00-06'::timestamptz, null) $$, (select id from reg)),
  'P0001', 'completed_at: cannot be before started_at', 'inicio posterior al término se rechaza');

insert into public.tasks (id, area_id, title) values
  ('a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', 'Tarea backlog'),
  ('a0000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000001', 'Tarea started');
select public.start_task('a0000000-0000-0000-0000-000000000012');
select throws_ok($$ select public.update_task_times('a0000000-0000-0000-0000-000000000011', '2026-01-12 09:00-06'::timestamptz, null) $$,
  'P0001', 'task is backlog and has no times to update', 'una tarea backlog no tiene inicio que corregir');
select throws_ok($$ select public.update_task_times('a0000000-0000-0000-0000-000000000013', '2026-01-12 08:00-06'::timestamptz, null) $$,
  'P0001', 'task is cancelled and has no times to update', 'una tarea cancelled tampoco se corrige (claude-review PR 16)');
select throws_ok($$ select public.update_task_times('a0000000-0000-0000-0000-000000000012', null, '2026-01-12 09:00-06'::timestamptz) $$,
  'P0001', null, 'una tarea started no acepta completed_at');
select is(
  (select started_at from public.update_task_times('a0000000-0000-0000-0000-000000000012', '2026-01-12 09:00-06'::timestamptz, null)),
  '2026-01-12 09:00-06'::timestamptz, 'una tarea started sí corrige started_at');
reset role;

-- Otro usuario: no registra en el área de A, no corrige ni borra tareas de A -------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.register_past_task('colada', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 11:00-06"}]'::jsonb) $$,
  '42501', null, 'B no puede registrar una tarea pasada en el área de A (RLS dentro de la RPC)');
select throws_ok(
  format($$ select public.update_task_times(%L, '2026-01-12 09:00-06'::timestamptz, null) $$, (select id from reg)),
  'P0002', null, 'B no puede corregir los tiempos de la tarea de A (not found bajo RLS)');
delete from public.tasks where id = (select id from reg);
reset role;
select is((select count(*)::int from public.tasks where id = (select id from reg)), 1, 'el delete de B sobre la tarea de A no afectó filas');

-- anon --------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001', '[]'::jsonb) $$,
  '42501', null, 'anon no puede ejecutar register_past_task');
reset role;

-- El dueño borra: desaparecen sus tramos, incluido un cronómetro abierto ------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
delete from public.tasks where id = (select id from reg);
select is((select count(*)::int from public.tasks where id = (select id from reg)), 0, 'el dueño borra su tarea');
select is((select count(*)::int from public.time_entries where task_id = (select id from reg)), 0, 'sus tramos se borran en cascada');
select public.activate_task('a0000000-0000-0000-0000-000000000012');
delete from public.tasks where id = 'a0000000-0000-0000-0000-000000000012';
select is((select count(*)::int from public.time_entries where task_id = 'a0000000-0000-0000-0000-000000000012'), 0, 'borrar una tarea con cronómetro abierto también borra ese tramo');
reset role;

select * from finish();
rollback;
