-- ============================================================================
-- 20261209000001 — Busy Me: crear una tarea que ya empezó (P-019)
-- create_started_task: inserta la tarea 'started' con started_at = p_started_at y abre su
-- cronómetro en ese mismo instante, todo en una transacción. La tarea nace Activa y el reloj
-- muestra el tiempo transcurrido real. Valida: inicio obligatorio y no en el futuro.
-- El caso "empezó y ya terminó" no pasa por aquí: lo cubre register_past_task (con o sin
-- p_leave_open). ADR-0014.
-- SECURITY INVOKER (la RLS del usuario aplica dentro: no se puede colgar la tarea del área de
-- otro) y pasa por el mecanismo busy_me.via_rpc de 20260126000002 (ADR-0006).
-- Aditiva: no toca tablas ni datos. Idempotente.
-- ============================================================================

create or replace function public.create_started_task(
  p_title        text,
  p_area_id      uuid,
  p_started_at   timestamptz,
  p_requester_id uuid default null,
  p_work_type_id uuid default null,
  p_project_id   uuid default null,
  p_priority     smallint default 2,
  p_notes        text default null,
  p_due_date     date default null
)
returns public.tasks
language plpgsql
set search_path = public, pg_temp
as $$
declare
  t public.tasks;
begin
  if p_started_at is null then
    raise exception 'started_at: required' using errcode = 'P0001';
  end if;
  if p_started_at > now() then
    raise exception 'started_at: cannot be in the future' using errcode = 'P0001';
  end if;

  perform set_config('busy_me.via_rpc', '1', true);
  insert into public.tasks (area_id, project_id, requester_id, work_type_id, title, notes, due_date, priority, status, started_at)
  values (p_area_id, p_project_id, p_requester_id, p_work_type_id, p_title, p_notes, p_due_date, coalesce(p_priority, 2), 'started', p_started_at)
  returning * into t;
  insert into public.time_entries (user_id, task_id, started_at) values (t.user_id, t.id, p_started_at);
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

revoke all on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date) from public, anon;
grant execute on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date) to authenticated, service_role;

comment on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date) is
  'Crea una tarea started con su cronómetro abierto desde p_started_at (pasado). Valida inicio obligatorio y no futuro. SECURITY INVOKER.';
