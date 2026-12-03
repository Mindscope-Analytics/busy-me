-- Busy Me (P-016): contrato de tasks.priority (1 alta, 2 media, 3 baja; default 2) con dos usuarios.
-- La columna existe desde 20260126000001: este test fija el contrato que el tablero ordena por ella.
begin;
select plan(10);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'user_a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'user_b@example.com', now(), now());

-- Usuario A ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

insert into public.areas (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Área A');
insert into public.tasks (id, area_id, title) values
  ('a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', 'Tarea sin prioridad explícita');

select is((select priority::int from public.tasks where id = 'a0000000-0000-0000-0000-000000000011'), 2,
  'sin prioridad explícita queda en Media (2): las tareas existentes no se reclasifican');
select is((select priority::int from public.v_tasks_board where id = 'a0000000-0000-0000-0000-000000000011'), 2,
  'v_tasks_board expone priority');

select throws_ok(
  $$ insert into public.tasks (area_id, title, priority) values ('a0000000-0000-0000-0000-000000000001', 'x', 0) $$,
  '23514', null, 'priority 0 se rechaza (check 1..3)');
select throws_ok(
  $$ insert into public.tasks (area_id, title, priority) values ('a0000000-0000-0000-0000-000000000001', 'x', 4) $$,
  '23514', null, 'priority 4 se rechaza (check 1..3)');
select throws_ok(
  $$ update public.tasks set priority = null where id = 'a0000000-0000-0000-0000-000000000011' $$,
  '23502', null, 'priority no admite null');

select lives_ok(
  $$ update public.tasks set priority = 1 where id = 'a0000000-0000-0000-0000-000000000011' $$,
  'la dueña cambia la prioridad por update directo (campo editable; la guarda solo protege status/fechas)');
select is((select priority::int from public.tasks where id = 'a0000000-0000-0000-0000-000000000011'), 1, 'queda en Alta (1)');

-- register_past_task acepta p_priority (RPC que crea tareas) --------------------------------
select is(
  (select (public.register_past_task(
      'Tarea pasada baja', 'a0000000-0000-0000-0000-000000000001',
      jsonb_build_array(jsonb_build_object('started_at', (now() - interval '2 hours')::text, 'ended_at', (now() - interval '1 hour')::text)),
      null, null, null, null, 3::smallint)).priority::int),
  3, 'register_past_task guarda p_priority = 3 (Baja)');

-- Usuario B: no ve ni cambia la prioridad de A --------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is((select count(*)::int from public.v_tasks_board), 0, 'B no ve las tareas de A en el tablero');
with u as (update public.tasks set priority = 3 where id = 'a0000000-0000-0000-0000-000000000011' returning 1)
select is((select count(*)::int from u), 0, 'B no puede cambiar la prioridad de una tarea de A (0 filas por RLS)');

select * from finish();
rollback;
