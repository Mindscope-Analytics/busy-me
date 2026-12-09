-- Busy Me (P-019): tramos "duración". No entran al reparto en paralelo ni se lo quitan a los
-- cronómetros reales; se parten por día de negocio; register_past_task los acepta junto a tramos
-- con horas; RLS con dos usuarios.
begin;
select plan(19);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.areas (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Área A');
insert into public.tasks (id, area_id, title) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Tarea 1'),
  ('a1000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Tarea 2'),
  ('a1000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'Tarea 3'),
  ('a1000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'Tarea 4');

-- Día de ejemplo: 2026-11-10 (CDMX = UTC-6). Tarea 1: 09:00–11:00; Tarea 2: 10:00–11:00 (en paralelo).
insert into public.time_entries (id, task_id, started_at, ended_at) values
  ('e0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', '2026-11-10 09:00 America/Mexico_City', '2026-11-10 11:00 America/Mexico_City'),
  ('e0000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000002', '2026-11-10 10:00 America/Mexico_City', '2026-11-10 11:00 America/Mexico_City');
select is((select duration_only from public.time_entries where id = 'e0000000-0000-0000-0000-000000000001'), false, 'un tramo normal nace con duration_only = false');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000001'), 5400, 'antes: tarea 1 recibe 1 h sola + 30 min compartidos');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000002'), 1800, 'antes: tarea 2 recibe 30 min');

-- Tramos "duración" a la hora convencional (09:00) en las tareas 3 y 4, el mismo día.
insert into public.time_entries (id, task_id, started_at, ended_at, duration_only) values
  ('e0000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000003', '2026-11-10 09:00 America/Mexico_City', '2026-11-10 11:00 America/Mexico_City', true),
  ('e0000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000004', '2026-11-10 09:00 America/Mexico_City', '2026-11-10 10:30 America/Mexico_City', true);
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000003'), 7200, 'el tramo duración vale completo: 2 h');
select is((select clock_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000003'), 7200, 'y su reloj también');
select is((select day from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000003'), '2026-11-10'::date, 'en su día de negocio');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000004'), 5400, 'dos tramos duración simultáneos no se reparten entre sí');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000001'), 5400, 'no le quita tiempo al cronómetro real de la tarea 1');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000002'), 1800, 'ni al de la tarea 2');
select is((select total_allocated_seconds from public.v_tasks_board where id = 'a1000000-0000-0000-0000-000000000003'), 7200, 'tablero: la tarea 3 suma sus 2 h');

-- Si alguien lo edita y cruza la medianoche de negocio, se parte por día.
insert into public.time_entries (id, task_id, started_at, ended_at, duration_only) values
  ('e0000000-0000-0000-0000-000000000005', 'a1000000-0000-0000-0000-000000000003', '2026-11-11 22:00 America/Mexico_City', '2026-11-12 01:00 America/Mexico_City', true);
select results_eq(
  $$ select day, allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000005' order by day $$,
  $$ values ('2026-11-11'::date, 7200), ('2026-11-12'::date, 3600) $$,
  'un tramo duración que cruza la medianoche se reparte por día de negocio');

-- register_past_task: tramo con horas + tramo duración a la misma hora no es traslape -------------
create temp table past as
select * from public.register_past_task(
  p_title   => 'Tarea pasada con días',
  p_area_id => 'a0000000-0000-0000-0000-000000000001',
  p_entries => jsonb_build_array(
    jsonb_build_object('started_at', '2026-11-13 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-13 10:00 America/Mexico_City'::timestamptz),
    jsonb_build_object('started_at', '2026-11-13 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-13 11:00 America/Mexico_City'::timestamptz, 'duration_only', true),
    jsonb_build_object('started_at', '2026-11-14 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-14 09:30 America/Mexico_City'::timestamptz, 'duration_only', true)
  )
);
select is((select count(*)::int from public.time_entries where task_id = (select id from past) and duration_only), 2, 'register_past_task guarda la marca duración');
select is((select count(*)::int from public.time_entries where task_id = (select id from past) and not duration_only), 1, 'y deja sin marca el tramo con horas');
select is((select total_allocated_seconds from public.v_tasks_board where id = (select id from past)), 3600 + 7200 + 1800, 'la tarea suma el tramo con horas y los dos de duración completos');
select throws_ok(
  $$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001', jsonb_build_array(
       jsonb_build_object('started_at', '2026-11-13 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-13 10:00 America/Mexico_City'::timestamptz),
       jsonb_build_object('started_at', '2026-11-13 09:30 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-13 10:30 America/Mexico_City'::timestamptz))) $$,
  'P0001', 'entries: overlap', 'dos tramos con horas que se traslapan siguen rechazados');

-- Un tramo duración siempre está cerrado (ni por RPC se abre) ---------------------------------------
reset role;
select set_config('busy_me.via_rpc', '1', true);
select throws_ok(
  $$ insert into public.time_entries (user_id, task_id, started_at, ended_at, duration_only)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000004', now() - interval '1 hour', null, true) $$,
  '23514', null, 'duration_only exige ended_at');
select set_config('busy_me.via_rpc', '', true);

-- Usuario B: no ve ni toca lo de A ----------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.time_entries), 0, 'B no ve los tramos de A');
select is((select count(*)::int from public.v_time_allocated), 0, 'B no ve el reparto de A');
select throws_ok(
  $$ insert into public.time_entries (task_id, started_at, ended_at, duration_only)
     values ('a1000000-0000-0000-0000-000000000003', '2026-11-10 09:00 America/Mexico_City', '2026-11-10 10:00 America/Mexico_City', true) $$,
  '42501', null, 'B no puede colgar un tramo duración de una tarea de A');

select * from finish();
rollback;
