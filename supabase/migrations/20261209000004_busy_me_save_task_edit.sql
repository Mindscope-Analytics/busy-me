-- ============================================================================
-- 20261209000004 — Busy Me: guardar la edición de una tarea en una sola operación (P-020)
-- · save_task_edit: datos de la tarea + tramos cerrados (altas, cambios y bajas) en una
--   transacción. Los tramos son la fuente de verdad del tiempo: si se tocan, started_at pasa a
--   ser el primer inicio y, en una tarea completada, completed_at el último fin. El tramo abierto
--   (cronómetro en curso) no se toca. SECURITY INVOKER: la RLS del usuario aplica dentro.
-- · profiles.overlap_mode ('split' | 'full', default 'split'): qué hacer cuando dos tareas
--   corren a la vez. 'split' reparte el tiempo entre ellas (comportamiento de siempre); 'full'
--   lo cuenta completo en cada una.
-- · v_time_allocated: mismas columnas. Con 'full' cada tramo es su propio grupo (n = 1), igual
--   que ya pasaba con los tramos "duración".
-- update_task_times se conserva (la app deja de usarla; ADR-0017).
-- Aditiva e idempotente: no modifica filas existentes más allá del default.
-- ============================================================================

alter table public.profiles
  add column if not exists overlap_mode text not null default 'split';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_overlap_mode_check') then
    alter table public.profiles
      add constraint profiles_overlap_mode_check check (overlap_mode in ('split', 'full'));
  end if;
end $$;

grant update (overlap_mode) on table public.profiles to authenticated;

comment on column public.profiles.overlap_mode is
  'Al traslapar tareas: split = el tiempo se reparte entre ellas; full = cuenta completo en cada una.';

-- ----------------------------------------------------------------------------
-- v_time_allocated: el grupo de reparto depende del modo del dueño del tramo. La fila de
-- profiles se lee bajo la RLS de quien consulta (security_invoker): cada quien ve la suya.
-- ----------------------------------------------------------------------------
create or replace view public.v_time_allocated
with (security_invoker = true)
as
with e as (
  select te.id, te.user_id, te.task_id, te.started_at, coalesce(te.ended_at, now()) as ended_at,
         case when te.duration_only or coalesce(p.overlap_mode, 'split') = 'full' then te.id end as grp
    from public.time_entries te
    left join public.profiles p on p.id = te.user_id
   where coalesce(te.ended_at, now()) > te.started_at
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
  'Tiempo por tramo y día (America/Mexico_City): clock_seconds real y allocated_seconds repartido entre tareas simultáneas. No se reparten los tramos duration_only ni los de un usuario con profiles.overlap_mode = full.';
revoke all on public.v_time_allocated from public, anon;
grant select on public.v_time_allocated to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- save_task_edit
-- p_entries: tramos CERRADOS a dar de alta (sin "id") o a corregir (con "id"):
--   [{"id": "<uuid, opcional>", "started_at": "<iso>", "ended_at": "<iso>", "note": "<opcional>",
--     "duration_only": <bool, solo altas>}, ...]
-- p_deleted_entry_ids: tramos cerrados de la tarea a borrar (los que ya no existen se ignoran).
-- Sin tramos que tocar (lista vacía y nada que borrar) solo se guardan los datos.
-- Reglas: fin > inicio, nada en el futuro, un "id" debe ser un tramo cerrado de esta tarea, y
-- los tramos con horas de la tarea no se traslapan entre sí (el abierto cuenta hasta ahora).
-- ----------------------------------------------------------------------------
create or replace function public.save_task_edit(
  p_task_id           uuid,
  p_title             text,
  p_area_id           uuid,
  p_requester_id      uuid default null,
  p_work_type_id      uuid default null,
  p_priority          smallint default 2,
  p_notes             text default null,
  p_due_date          date default null,
  p_client_id         uuid default null,
  p_opportunity       text default null,
  p_entries           jsonb default '[]'::jsonb,
  p_deleted_entry_ids uuid[] default '{}'::uuid[]
)
returns public.tasks
language plpgsql
set search_path = public, pg_temp
as $$
declare
  t public.tasks;
  v_entries  jsonb := coalesce(p_entries, '[]'::jsonb);
  v_deleted  uuid[] := coalesce(p_deleted_entry_ids, '{}'::uuid[]);
  v_touched  boolean;
  v_updated  integer;
  v_expected integer;
  v_first    timestamptz;
  v_last     timestamptz;
begin
  if jsonb_typeof(v_entries) <> 'array' then
    raise exception 'entries: must be an array' using errcode = 'P0001';
  end if;
  perform set_config('busy_me.via_rpc', '1', true);
  t := private.lock_own_task(p_task_id);
  v_touched := jsonb_array_length(v_entries) > 0 or cardinality(v_deleted) > 0;

  update public.tasks
     set title        = p_title,
         area_id      = p_area_id,
         requester_id = p_requester_id,
         work_type_id = p_work_type_id,
         priority     = coalesce(p_priority, 2),
         notes        = nullif(trim(p_notes), ''),
         due_date     = p_due_date,
         client_id    = p_client_id,
         opportunity  = nullif(trim(p_opportunity), '')
   where id = t.id;

  if v_touched then
    if exists (select 1 from jsonb_array_elements(v_entries) x
                where (x->>'started_at') is null or (x->>'ended_at') is null) then
      raise exception 'entries: started_at and ended_at are required' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_array_elements(v_entries) x
                where (x->>'ended_at')::timestamptz <= (x->>'started_at')::timestamptz) then
      raise exception 'entries: end must be after start' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_array_elements(v_entries) x
                where (x->>'ended_at')::timestamptz > now()) then
      raise exception 'entries: cannot be in the future' using errcode = 'P0001';
    end if;

    delete from public.time_entries
     where task_id = t.id and ended_at is not null and id = any(v_deleted);

    update public.time_entries te
       set started_at = (x->>'started_at')::timestamptz,
           ended_at   = (x->>'ended_at')::timestamptz,
           note       = nullif(trim(x->>'note'), '')
      from jsonb_array_elements(v_entries) x
     where (x->>'id') is not null
       and te.id = (x->>'id')::uuid
       and te.task_id = t.id
       and te.ended_at is not null;
    get diagnostics v_updated = row_count;
    select count(*) into v_expected from jsonb_array_elements(v_entries) x where (x->>'id') is not null;
    if v_updated <> v_expected then
      raise exception 'entries: entry not found or still open' using errcode = 'P0002';
    end if;

    insert into public.time_entries (user_id, task_id, started_at, ended_at, note, duration_only)
    select t.user_id, t.id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz,
           nullif(trim(x->>'note'), ''), coalesce((x->>'duration_only')::boolean, false)
      from jsonb_array_elements(v_entries) x
     where (x->>'id') is null;

    if exists (
      select 1
        from public.time_entries a
        join public.time_entries b
          on b.task_id = a.task_id and a.id < b.id
         and a.started_at < coalesce(b.ended_at, now())
         and b.started_at < coalesce(a.ended_at, now())
       where a.task_id = t.id and not a.duration_only and not b.duration_only
    ) then
      raise exception 'entries: overlap' using errcode = 'P0001';
    end if;

    -- Inicio y término derivados de los tramos (si queda alguno; si no, se conservan).
    select min(started_at), max(ended_at) into v_first, v_last
      from public.time_entries where task_id = t.id;
    if t.status in ('started', 'done') and v_first is not null then
      update public.tasks set started_at = v_first where id = t.id;
    end if;
    if t.status = 'done' and v_last is not null then
      update public.tasks set completed_at = v_last where id = t.id;
    end if;
  end if;

  select * into t from public.tasks where id = p_task_id;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

revoke all on function public.save_task_edit(uuid, text, uuid, uuid, uuid, smallint, text, date, uuid, text, jsonb, uuid[]) from public, anon;
grant execute on function public.save_task_edit(uuid, text, uuid, uuid, uuid, smallint, text, date, uuid, text, jsonb, uuid[]) to authenticated, service_role;

comment on function public.save_task_edit(uuid, text, uuid, uuid, uuid, smallint, text, date, uuid, text, jsonb, uuid[]) is
  'Guarda la edición de una tarea (datos + tramos cerrados) en una transacción; deriva started_at/completed_at de los tramos. SECURITY INVOKER.';
