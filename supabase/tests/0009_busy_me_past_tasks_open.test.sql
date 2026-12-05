-- Busy Me (P-017): register_past_task con p_leave_open deja la tarea en Pendientes con sus tramos;
-- Activar y Reabrir conservan los tramos; dos usuarios.
begin;
select plan(17);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
insert into public.areas (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Área A');

-- Sigue abierta: dos tramos de hace 60 días, status started, sin cronómetro ---------------------
create temp table opened as
select * from public.register_past_task(
  p_title      => 'Caso de soporte de ejemplo',
  p_area_id    => 'a0000000-0000-0000-0000-000000000001',
  p_entries    => '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 10:00-06"},
                    {"started_at":"2026-01-19 11:00-06","ended_at":"2026-01-19 12:00-06"}]'::jsonb,
  p_leave_open => true
);
select is((select status::text from opened), 'started', 'p_leave_open → started');
select is((select completed_at from opened), null, 'sin completed_at');
select is((select started_at from opened), '2026-01-12 09:00-06'::timestamptz, 'started_at = inicio del primer tramo');
select is((select count(*)::int from public.time_entries where task_id = (select id from opened) and ended_at is not null), 2, 'dos tramos cerrados');
select is((select is_active from public.v_tasks_board where id = (select id from opened)), false, 'tablero: no está activa (Pendientes)');
select is((select total_clock_seconds from public.v_tasks_board where id = (select id from opened)), 7200, 'tablero: 2 h acumuladas');

-- Activar abre un cronómetro y conserva los tramos pasados ---------------------------------------
select lives_ok(format($$ select public.activate_task(%L) $$, (select id from opened)), 'activate_task funciona sobre la tarea abierta');
select is((select count(*)::int from public.time_entries where task_id = (select id from opened)), 3, 'tres tramos: dos pasados + el abierto');
select is((select is_active from public.v_tasks_board where id = (select id from opened)), true, 'tablero: activa');
select lives_ok(format($$ select public.pause_task(%L) $$, (select id from opened)), 'pause_task cierra el cronómetro para seguir');

-- Validaciones del modo abierto -------------------------------------------------------------------
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 10:00-06"}]'::jsonb, '2026-01-12 10:00-06'::timestamptz, p_leave_open => true) $$,
  'P0001', 'completed_at: not allowed when the task stays open', 'abierta + completed_at se rechaza');
select throws_ok($$ select public.register_past_task('x', 'a0000000-0000-0000-0000-000000000001', '[]'::jsonb, p_leave_open => true) $$,
  'P0001', 'entries: at least one entry is required', 'abierta sin tramos se rechaza');

-- El contrato anterior sigue igual (p_leave_open por defecto false → done) -------------------------
select is(
  (select status::text from public.register_past_task('Hecha', 'a0000000-0000-0000-0000-000000000001',
     '[{"started_at":"2026-01-14 09:00-06","ended_at":"2026-01-14 10:00-06"}]'::jsonb)),
  'done', 'sin p_leave_open sigue siendo done');

-- Reabrir desde Completadas conserva todos los tramos --------------------------------------------
create temp table done_task as
select * from public.register_past_task('Hecha con dos tramos', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-15 09:00-06","ended_at":"2026-01-15 10:00-06"},
    {"started_at":"2026-01-16 09:00-06","ended_at":"2026-01-16 10:30-06"}]'::jsonb);
select is((select status::text from public.reopen_task((select id from done_task))), 'started', 'reopen_task → started');
select is((select count(*)::int from public.time_entries where task_id = (select id from done_task)), 2, 'reabrir conserva los dos tramos');
reset role;

-- Otro usuario: no puede abrir tareas pasadas en el área de A ni ver las suyas --------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.register_past_task('colada', 'a0000000-0000-0000-0000-000000000001',
  '[{"started_at":"2026-01-12 09:00-06","ended_at":"2026-01-12 10:00-06"}]'::jsonb, p_leave_open => true) $$,
  '42501', null, 'B no puede registrar (abierta) en el área de A');
select is((select count(*)::int from public.v_tasks_board where id = (select id from opened)), 0, 'B no ve la tarea abierta de A');
reset role;

select * from finish();
rollback;
