-- ============================================================================
-- 20261203000001 — Busy Me: registrar trabajo pasado y dejar la tarea abierta (P-017)
-- register_past_task gana p_leave_open (default false, al final: las llamadas existentes siguen
-- iguales). Con true la tarea queda 'started' sin cronómetro (Pendientes) con sus tramos cerrados,
-- started_at = inicio del primer tramo y completed_at null; p_completed_at no se admite en ese
-- caso. Con false se comporta exactamente como antes (ADR-0009). ADR-0011.
-- Se reemplaza la función (drop + create) para no dejar dos sobrecargas: PostgREST no podría
-- resolver una llamada sin p_leave_open entre ambas (PGRST203).
-- Aditiva: no toca tablas ni datos. Idempotente.
-- ============================================================================

drop function if exists public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date);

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
  p_due_date     date default null,
  p_leave_open   boolean default false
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
  v_status public.task_status;
begin
  perform private.validate_closed_entries(p_entries);
  select min((x->>'started_at')::timestamptz), max((x->>'ended_at')::timestamptz)
    into v_first, v_last
    from jsonb_array_elements(p_entries) x;
  if coalesce(p_leave_open, false) then
    if p_completed_at is not null then
      raise exception 'completed_at: not allowed when the task stays open' using errcode = 'P0001';
    end if;
    v_status := 'started';
    v_completed := null;
  else
    v_status := 'done';
    v_completed := coalesce(p_completed_at, v_last);
    if v_completed > now() then
      raise exception 'completed_at: cannot be in the future' using errcode = 'P0001';
    end if;
    if v_completed < v_first then
      raise exception 'completed_at: cannot be before started_at' using errcode = 'P0001';
    end if;
  end if;

  perform set_config('busy_me.via_rpc', '1', true);
  insert into public.tasks (area_id, project_id, requester_id, work_type_id, title, notes, due_date, priority, status, started_at, completed_at)
  values (p_area_id, p_project_id, p_requester_id, p_work_type_id, p_title, p_notes, p_due_date, coalesce(p_priority, 2), v_status, v_first, v_completed)
  returning * into t;
  insert into public.time_entries (user_id, task_id, started_at, ended_at, note)
  select t.user_id, t.id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz, nullif(trim(x->>'note'), '')
    from jsonb_array_elements(p_entries) x;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

revoke all on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean) from public, anon;
grant execute on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean) to authenticated, service_role;

comment on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean) is
  'Registra una tarea con sus tramos cerrados: done (completed_at dado o fin del último tramo) o, con p_leave_open, started sin cronómetro. Valida fin > inicio, sin traslape, nada en el futuro. SECURITY INVOKER.';
