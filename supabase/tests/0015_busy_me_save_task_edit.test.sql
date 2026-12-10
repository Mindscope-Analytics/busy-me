-- Busy Me (P-020): save_task_edit guarda datos + tramos en una transacción y deriva inicio y
-- término de los tramos; profiles.overlap_mode decide si el tiempo en paralelo se reparte o cuenta
-- completo; RLS con dos usuarios.
begin;
select plan(31);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.areas (id, name) values
  ('a0000000-0000-0000-0000-000000000001', 'Área A'),
  ('a0000000-0000-0000-0000-000000000002', 'Área B');

-- Tarea 1: completada con un solo tramo (2026-11-10 09:00–10:39, CDMX).
create temp table t1 as
select * from public.register_past_task(
  p_title   => 'Tarea 1',
  p_area_id => 'a0000000-0000-0000-0000-000000000001',
  p_entries => jsonb_build_array(jsonb_build_object(
    'started_at', '2026-11-10 09:00 America/Mexico_City'::timestamptz,
    'ended_at',   '2026-11-10 10:39 America/Mexico_City'::timestamptz))
);
create temp table e1 as select id from public.time_entries where task_id = (select id from t1);

-- 1) Corregir el único tramo a 08:00–16:00 y los datos, en una sola llamada ---------------------
select lives_ok($$
  select public.save_task_edit(
    p_task_id  => (select id from t1),
    p_title    => 'Tarea 1 corregida',
    p_area_id  => 'a0000000-0000-0000-0000-000000000002',
    p_priority => 1::smallint,
    p_notes    => '  nota  ',
    p_due_date => '2026-11-30',
    p_entries  => jsonb_build_array(jsonb_build_object(
      'id', (select id from e1),
      'started_at', '2026-11-10 08:00 America/Mexico_City'::timestamptz,
      'ended_at',   '2026-11-10 16:00 America/Mexico_City'::timestamptz,
      'note', 'corregido'))
  ) $$, 'save_task_edit: datos y tramo en una llamada');
select is((select title from public.tasks where id = (select id from t1)), 'Tarea 1 corregida', 'guarda el título');
select is((select area_id from public.tasks where id = (select id from t1)), 'a0000000-0000-0000-0000-000000000002'::uuid, 'guarda el área');
select is((select priority from public.tasks where id = (select id from t1)), 1::smallint, 'guarda la prioridad');
select is((select notes from public.tasks where id = (select id from t1)), 'nota', 'recorta las notas');
select is((select duration_seconds from public.time_entries where id = (select id from e1)), 28800, 'el tramo queda en 8 h');
select is((select started_at from public.tasks where id = (select id from t1)), '2026-11-10 08:00 America/Mexico_City'::timestamptz, 'started_at = primer inicio');
select is((select completed_at from public.tasks where id = (select id from t1)), '2026-11-10 16:00 America/Mexico_City'::timestamptz, 'completed_at = último fin');
select is((select status from public.tasks where id = (select id from t1)), 'done'::public.task_status, 'el estado no cambia');
select is((select total_clock_seconds from public.v_tasks_board where id = (select id from t1)), 28800, 'tablero: 8 h de reloj');

-- 2) Alta + baja + tramo "duración" en la misma llamada ----------------------------------------
select lives_ok($$
  select public.save_task_edit(
    p_task_id => (select id from t1),
    p_title   => 'Tarea 1 corregida',
    p_area_id => 'a0000000-0000-0000-0000-000000000002',
    p_entries => jsonb_build_array(
      jsonb_build_object('started_at', '2026-11-11 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-11 10:00 America/Mexico_City'::timestamptz),
      jsonb_build_object('started_at', '2026-11-12 09:00 America/Mexico_City'::timestamptz, 'ended_at', '2026-11-12 11:00 America/Mexico_City'::timestamptz, 'duration_only', true)),
    p_deleted_entry_ids => array[(select id from e1)]
  ) $$, 'alta, baja y tramo duración juntos');
select is((select count(*)::int from public.time_entries where task_id = (select id from t1)), 2, 'quedan los dos tramos nuevos');
select is((select count(*)::int from public.time_entries where task_id = (select id from t1) and duration_only), 1, 'uno marcado duración');
select is((select started_at from public.tasks where id = (select id from t1)), '2026-11-11 09:00 America/Mexico_City'::timestamptz, 'el inicio sigue al primer tramo');
select is((select completed_at from public.tasks where id = (select id from t1)), '2026-11-12 11:00 America/Mexico_City'::timestamptz, 'el término sigue al último tramo');

-- 3) Atomicidad: si un tramo es inválido no se guarda nada (tampoco el título) -------------------
select throws_ok($$
  select public.save_task_edit(
    p_task_id => (select id from t1),
    p_title   => 'No debe guardarse',
    p_area_id => 'a0000000-0000-0000-0000-000000000002',
    p_entries => jsonb_build_array(jsonb_build_object(
      'started_at', '2026-11-13 10:00 America/Mexico_City'::timestamptz,
      'ended_at',   '2026-11-13 09:00 America/Mexico_City'::timestamptz))
  ) $$, 'P0001', 'entries: end must be after start', 'fin anterior al inicio: rechaza');
select is((select title from public.tasks where id = (select id from t1)), 'Tarea 1 corregida', 'y el título no cambió');
select throws_ok($$
  select public.save_task_edit(
    p_task_id => (select id from t1), p_title => 'x', p_area_id => 'a0000000-0000-0000-0000-000000000002',
    p_entries => jsonb_build_array(jsonb_build_object('started_at', now() - interval '1 hour', 'ended_at', now() + interval '1 hour'))
  ) $$, 'P0001', 'entries: cannot be in the future', 'un tramo en el futuro: rechaza');
select throws_ok($$
  select public.save_task_edit(
    p_task_id => (select id from t1), p_title => 'x', p_area_id => 'a0000000-0000-0000-0000-000000000002',
    p_entries => jsonb_build_array(jsonb_build_object(
      'started_at', '2026-11-11 09:30 America/Mexico_City'::timestamptz,
      'ended_at',   '2026-11-11 10:30 America/Mexico_City'::timestamptz))
  ) $$, 'P0001', 'entries: overlap', 'traslape con otro tramo de la misma tarea: rechaza');
select throws_ok($$
  select public.save_task_edit(
    p_task_id => (select id from t1), p_title => 'x', p_area_id => 'a0000000-0000-0000-0000-000000000002',
    p_entries => jsonb_build_array(jsonb_build_object(
      'id', 'e9999999-0000-0000-0000-000000000009',
      'started_at', '2026-11-14 09:00 America/Mexico_City'::timestamptz,
      'ended_at',   '2026-11-14 10:00 America/Mexico_City'::timestamptz))
  ) $$, 'P0002', 'entries: entry not found or still open', 'un id que no es de la tarea: rechaza');

-- 4) Solo datos: sin tramos que tocar, inicio y término se conservan ---------------------------
select public.save_task_edit(p_task_id => (select id from t1), p_title => 'Solo título', p_area_id => 'a0000000-0000-0000-0000-000000000002');
select is((select title from public.tasks where id = (select id from t1)), 'Solo título', 'sin tramos: guarda los datos');
select is((select completed_at from public.tasks where id = (select id from t1)), '2026-11-12 11:00 America/Mexico_City'::timestamptz, 'y no mueve el término');

-- 5) Cronómetro en curso: el tramo abierto no se toca ni se puede corregir ----------------------
insert into public.tasks (id, area_id, title) values ('a1000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Tarea 2');
select public.activate_task('a1000000-0000-0000-0000-000000000002');
select throws_ok($$
  select public.save_task_edit(
    p_task_id => 'a1000000-0000-0000-0000-000000000002', p_title => 'Tarea 2', p_area_id => 'a0000000-0000-0000-0000-000000000001',
    p_entries => jsonb_build_array(jsonb_build_object(
      'id', (select id from public.time_entries where task_id = 'a1000000-0000-0000-0000-000000000002'),
      'started_at', now() - interval '2 hours', 'ended_at', now() - interval '1 hour'))
  ) $$, 'P0002', 'entries: entry not found or still open', 'el tramo abierto no se corrige por aquí');
select public.save_task_edit(
  p_task_id => 'a1000000-0000-0000-0000-000000000002', p_title => 'Tarea 2', p_area_id => 'a0000000-0000-0000-0000-000000000001',
  p_entries => jsonb_build_array(jsonb_build_object('started_at', now() - interval '3 days', 'ended_at', now() - interval '3 days' + interval '1 hour')),
  p_deleted_entry_ids => array[(select id from public.time_entries where task_id = 'a1000000-0000-0000-0000-000000000002' and ended_at is null)]);
select is((select count(*)::int from public.time_entries where task_id = 'a1000000-0000-0000-0000-000000000002' and ended_at is null), 1, 'el tramo abierto sigue ahí aunque se pida borrarlo');
select is((select completed_at from public.tasks where id = 'a1000000-0000-0000-0000-000000000002'), null, 'una tarea abierta no recibe término');
select public.pause_task('a1000000-0000-0000-0000-000000000002');

-- 6) overlap_mode: repartir (default) o contar completo -----------------------------------------
insert into public.tasks (id, area_id, title) values
  ('a1000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'Tarea 3'),
  ('a1000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'Tarea 4');
insert into public.time_entries (id, task_id, started_at, ended_at) values
  ('e0000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000003', '2026-11-20 09:00 America/Mexico_City', '2026-11-20 11:00 America/Mexico_City'),
  ('e0000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000004', '2026-11-20 10:00 America/Mexico_City', '2026-11-20 11:00 America/Mexico_City');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000003'), 5400, 'split (default): 1 h sola + 30 min compartidos');
update public.profiles set overlap_mode = 'full' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000003'), 7200, 'full: la tarea 3 cuenta sus 2 h completas');
select is((select allocated_seconds from public.v_time_allocated where time_entry_id = 'e0000000-0000-0000-0000-000000000004'), 3600, 'full: la tarea 4 cuenta su hora completa');
select throws_ok($$ update public.profiles set overlap_mode = 'otro' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$, '23514', null, 'overlap_mode solo acepta split o full');

-- 7) Usuario B: no puede editar la tarea de A ni cambiar su modo --------------------------------
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  format($$ select public.save_task_edit(p_task_id => %L, p_title => 'ajena', p_area_id => 'a0000000-0000-0000-0000-000000000002') $$, (select id from t1)),
  'P0002', 'task not found', 'B no puede guardar la tarea de A');
update public.profiles set overlap_mode = 'split' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
reset role;
select is((select overlap_mode from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'full', 'B no cambia el modo de traslape de A');

select * from finish();
rollback;
