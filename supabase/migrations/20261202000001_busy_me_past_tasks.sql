-- ============================================================================
-- 20261202000001 — Busy Me: registrar trabajo pasado y corregir inicio/término (P-013)
-- · register_past_task: inserta una tarea ya hecha (status done) con sus tramos cerrados en una
--   sola transacción. started_at = inicio del primer tramo; completed_at = el dado o el fin del
--   último tramo. Valida: al menos un tramo, fin > inicio, tramos sin traslape entre sí, nada en
--   el futuro, término no anterior al inicio.
-- · update_task_times: corrige started_at / completed_at de una tarea (started o done) con las
--   mismas reglas. El cliente sigue sin poder tocar esas columnas directamente (tasks_guard_status).
-- Ambas son SECURITY INVOKER (la RLS del usuario aplica dentro: no se puede colgar la tarea del
-- área de otro) y pasan por el mecanismo busy_me.via_rpc de 20260126000002.
-- El borrado de tareas no necesita migración: "tasks: delete own" existe y time_entries.task_id
-- es ON DELETE CASCADE (se cubre con pgTAP en 0007).
-- Idempotente.
-- ============================================================================

-- Validaciones compartidas: un conjunto de tramos (started_at, ended_at) ya cerrados.
-- Lanza P0001 con un mensaje estable que el cliente traduce (lib/queries.errorMessage).
create or replace function private.validate_closed_entries(p_entries jsonb)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_nulls boolean;
  v_bad_order boolean;
  v_future boolean;
begin
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'entries: at least one entry is required' using errcode = 'P0001';
  end if;
  select bool_or(e.started_at is null or e.ended_at is null),
         bool_or(e.ended_at <= e.started_at),
         bool_or(e.ended_at > now())
    into v_nulls, v_bad_order, v_future
    from (select (x->>'started_at')::timestamptz as started_at, (x->>'ended_at')::timestamptz as ended_at
            from jsonb_array_elements(p_entries) x) e;
  if v_nulls then
    raise exception 'entries: started_at and ended_at are required' using errcode = 'P0001';
  end if;
  if v_bad_order then
    raise exception 'entries: end must be after start' using errcode = 'P0001';
  end if;
  if v_future then
    raise exception 'entries: cannot be in the future' using errcode = 'P0001';
  end if;
  if exists (
    select 1
      from (select i, (x->>'started_at')::timestamptz s, (x->>'ended_at')::timestamptz e from jsonb_array_elements(p_entries) with ordinality as t(x, i)) a
      join (select i, (x->>'started_at')::timestamptz s, (x->>'ended_at')::timestamptz e from jsonb_array_elements(p_entries) with ordinality as t(x, i)) b
        on a.i < b.i and a.s < b.e and b.s < a.e
  ) then
    raise exception 'entries: overlap' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.validate_closed_entries(jsonb) from public, anon;
grant execute on function private.validate_closed_entries(jsonb) to authenticated, service_role;

-- register_past_task: tarea hecha + tramos, atómico.
-- p_entries: [{"started_at": "<iso>", "ended_at": "<iso>", "note": "<opcional>"}, ...]
create or replace function public.register_past_task(
  p_title        text,
  p_area_id      uuid,
  p_entries      jsonb,
  p_completed_at timestamptz default null,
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
  v_first timestamptz;
  v_last  timestamptz;
  v_completed timestamptz;
begin
  perform private.validate_closed_entries(p_entries);
  select min((x->>'started_at')::timestamptz), max((x->>'ended_at')::timestamptz)
    into v_first, v_last
    from jsonb_array_elements(p_entries) x;
  v_completed := coalesce(p_completed_at, v_last);
  if v_completed > now() then
    raise exception 'completed_at: cannot be in the future' using errcode = 'P0001';
  end if;
  if v_completed < v_first then
    raise exception 'completed_at: cannot be before started_at' using errcode = 'P0001';
  end if;

  perform set_config('busy_me.via_rpc', '1', true);
  insert into public.tasks (area_id, project_id, requester_id, work_type_id, title, notes, due_date, priority, status, started_at, completed_at)
  values (p_area_id, p_project_id, p_requester_id, p_work_type_id, p_title, p_notes, p_due_date, coalesce(p_priority, 2), 'done', v_first, v_completed)
  returning * into t;
  insert into public.time_entries (user_id, task_id, started_at, ended_at, note)
  select t.user_id, t.id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz, nullif(trim(x->>'note'), '')
    from jsonb_array_elements(p_entries) x;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

-- update_task_times: corrige started_at (y completed_at si la tarea está done).
-- null conserva el valor actual. Solo tareas started o done (backlog no tiene inicio; cancelled
-- queda para una RPC futura, claude-review PR 16); una started no acepta completed_at (para
-- cerrarla está complete_task).
create or replace function public.update_task_times(
  p_task_id      uuid,
  p_started_at   timestamptz default null,
  p_completed_at timestamptz default null
)
returns public.tasks
language plpgsql
set search_path = public, pg_temp
as $$
declare
  t public.tasks;
  v_started   timestamptz;
  v_completed timestamptz;
begin
  perform set_config('busy_me.via_rpc', '1', true);
  t := private.lock_own_task(p_task_id);
  if t.status not in ('started', 'done') then
    raise exception 'task is % and has no times to update', t.status using errcode = 'P0001';
  end if;
  if t.status = 'started' and p_completed_at is not null then
    raise exception 'task is started and cannot take completed_at' using errcode = 'P0001';
  end if;
  v_started   := coalesce(p_started_at, t.started_at);
  v_completed := coalesce(p_completed_at, t.completed_at);
  if v_started is null then
    raise exception 'started_at: required' using errcode = 'P0001';
  end if;
  if v_started > now() or v_completed > now() then
    raise exception 'task times: cannot be in the future' using errcode = 'P0001';
  end if;
  if v_completed is not null and v_completed < v_started then
    raise exception 'completed_at: cannot be before started_at' using errcode = 'P0001';
  end if;
  update public.tasks set started_at = v_started, completed_at = v_completed where id = t.id returning * into t;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date)',
    'update_task_times(uuid, timestamptz, timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

comment on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date) is
  'Registra una tarea ya hecha (done) con sus tramos cerrados. Valida fin > inicio, sin traslape, nada en el futuro. SECURITY INVOKER.';
comment on function public.update_task_times(uuid, timestamptz, timestamptz) is
  'Corrige started_at/completed_at de una tarea started o done con las mismas validaciones. SECURITY INVOKER.';
