-- ============================================================================
-- 20261209000003 — Busy Me: tramos "duración" (P-019, "Agregar días")
-- Tiempo disperso capturado como duración por día, sin horas reales. Se guarda como un tramo
-- cerrado con time_entries.duration_only = true; el cliente le pone por convención inicio 09:00
-- (America/Mexico_City) y fin = inicio + duración.
-- · v_time_allocated: un tramo "duración" no se reparte con nada. Vale su duración completa en su
--   día de negocio y no le quita tiempo a los cronómetros reales que coincidan con su hora
--   convencional. Los tramos normales se siguen repartiendo entre sí como antes.
-- · validate_closed_entries: el traslape solo se revisa entre tramos con horas reales.
-- · register_past_task: lee "duration_only" de cada tramo (misma firma).
-- Aditiva e idempotente: los tramos existentes quedan con duration_only = false.
-- ============================================================================

alter table public.time_entries add column if not exists duration_only boolean not null default false;
alter table public.time_entries drop constraint if exists time_entries_duration_only_closed;
alter table public.time_entries add constraint time_entries_duration_only_closed check (not duration_only or ended_at is not null);
comment on column public.time_entries.duration_only is
  'true = capturado como duración por día, sin horas reales: no entra al reparto de tiempo en paralelo.';

-- ----------------------------------------------------------------------------
-- v_time_allocated: mismas columnas. Los tramos se agrupan por (user_id, grp): todos los tramos
-- normales del usuario comparten grupo (se reparten entre sí); cada tramo "duración" es su propio
-- grupo (n = 1 siempre). Las medianoches de America/Mexico_City siguen partiendo por día.
-- ----------------------------------------------------------------------------
create or replace view public.v_time_allocated
with (security_invoker = true)
as
with e as (
  select id, user_id, task_id, started_at, coalesce(ended_at, now()) as ended_at,
         case when duration_only then id end as grp
    from public.time_entries
   where coalesce(ended_at, now()) > started_at
),
bounds as (
  select user_id, grp, started_at as t from e
  union
  select user_id, grp, ended_at from e
  union
  select e.user_id, e.grp, (d + interval '1 day') at time zone 'America/Mexico_City'
    from e
    cross join lateral generate_series(
      date_trunc('day', e.started_at at time zone 'America/Mexico_City'),
      date_trunc('day', e.ended_at   at time zone 'America/Mexico_City') - interval '1 day',
      interval '1 day'
    ) as d
),
segs as (
  select user_id, grp, t as seg_start, lead(t) over (partition by user_id, grp order by t) as seg_end
    from bounds
),
seg_n as (
  select s.user_id, s.grp, s.seg_start, s.seg_end, count(*) as n
    from segs s
    join e on e.user_id = s.user_id and e.grp is not distinct from s.grp and e.started_at <= s.seg_start and e.ended_at >= s.seg_end
   where s.seg_end is not null and s.seg_end > s.seg_start
   group by s.user_id, s.grp, s.seg_start, s.seg_end
)
select e.id       as time_entry_id,
       e.task_id,
       e.user_id,
       (s.seg_start at time zone 'America/Mexico_City')::date as day,
       sum(extract(epoch from (s.seg_end - s.seg_start)))::integer           as clock_seconds,
       round(sum(extract(epoch from (s.seg_end - s.seg_start)) / s.n))::integer as allocated_seconds
  from e
  join seg_n s on s.user_id = e.user_id and s.grp is not distinct from e.grp and e.started_at <= s.seg_start and e.ended_at >= s.seg_end
 group by e.id, e.task_id, e.user_id, (s.seg_start at time zone 'America/Mexico_City')::date;

comment on view public.v_time_allocated is
  'Tiempo por tramo y día (America/Mexico_City): clock_seconds real y allocated_seconds repartido entre tareas simultáneas. Los tramos duration_only no se reparten.';
revoke all on public.v_time_allocated from public, anon;
grant select on public.v_time_allocated to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- validate_closed_entries: el traslape solo aplica entre tramos con horas reales.
-- ----------------------------------------------------------------------------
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
      from (select i, (x->>'started_at')::timestamptz s, (x->>'ended_at')::timestamptz e from jsonb_array_elements(p_entries) with ordinality as t(x, i)
              where not coalesce((x->>'duration_only')::boolean, false)) a
      join (select i, (x->>'started_at')::timestamptz s, (x->>'ended_at')::timestamptz e from jsonb_array_elements(p_entries) with ordinality as t(x, i)
              where not coalesce((x->>'duration_only')::boolean, false)) b
        on a.i < b.i and a.s < b.e and b.s < a.e
  ) then
    raise exception 'entries: overlap' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.validate_closed_entries(jsonb) from public, anon;
grant execute on function private.validate_closed_entries(jsonb) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- register_past_task: misma firma; cada tramo puede traer "duration_only": true.
-- ----------------------------------------------------------------------------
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
  p_leave_open   boolean default false,
  p_client_id    uuid default null,
  p_opportunity  text default null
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
  insert into public.tasks (area_id, project_id, requester_id, work_type_id, client_id, opportunity, title, notes, due_date, priority, status, started_at, completed_at)
  values (p_area_id, p_project_id, p_requester_id, p_work_type_id, p_client_id, nullif(trim(p_opportunity), ''), p_title, p_notes, p_due_date, coalesce(p_priority, 2), v_status, v_first, v_completed)
  returning * into t;
  insert into public.time_entries (user_id, task_id, started_at, ended_at, note, duration_only)
  select t.user_id, t.id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz, nullif(trim(x->>'note'), ''),
         coalesce((x->>'duration_only')::boolean, false)
    from jsonb_array_elements(p_entries) x;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;
revoke all on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean, uuid, text) from public, anon;
grant execute on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean, uuid, text) to authenticated, service_role;
