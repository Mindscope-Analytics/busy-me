-- ============================================================================
-- 20261209000002 — Busy Me: campos comerciales por área (P-019)
-- · areas.uses_commercial_fields: el área pide Cliente, tipo de cliente y oportunidad.
-- · clients: catálogo de clientes por usuario (no por área) con su tipo (EU · SI · OEM). RLS por
--   user_id = auth.uid(); user_id lo pone el trigger; nombre único por usuario sin distinguir
--   mayúsculas.
-- · tasks.client_id (on delete set null) y tasks.opportunity (texto libre de una línea, ≤ 200).
--   Las policies de tasks exigen que el cliente sea visible para quien escribe (como área,
--   proyecto, solicitante y tipo): no se puede colgar una tarea del cliente de otro usuario.
-- · v_tasks_board expone client_id y opportunity (al final: create or replace no reordena).
-- · register_past_task y create_started_task ganan p_client_id y p_opportunity (default null, al
--   final). Se reemplazan con drop + create para no dejar dos sobrecargas (PGRST203, ADR-0011).
-- Aditiva: columnas nuevas nulas o con default; las tareas existentes quedan con los campos
-- vacíos y ningún área cambia de comportamiento hasta que se active en Ajustes. Idempotente.
-- ============================================================================

alter table public.areas
  add column if not exists uses_commercial_fields boolean not null default false;
comment on column public.areas.uses_commercial_fields is
  'El área pide Cliente, tipo de cliente y oportunidad en sus tareas y los desglosa en el reporte.';

-- ----------------------------------------------------------------------------
-- clients
-- ----------------------------------------------------------------------------
create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  client_type text check (client_type in ('EU', 'SI', 'OEM')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists clients_user_name_key on public.clients (user_id, lower(trim(name)));

drop trigger if exists trg_clients_user_id on public.clients;
create trigger trg_clients_user_id before insert on public.clients
  for each row execute function public.set_user_id();
drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();

revoke all on table public.clients from anon, authenticated;
grant select, insert, update, delete on table public.clients to authenticated;
grant all on table public.clients to service_role;

alter table public.clients enable row level security;

drop policy if exists "clients: select own" on public.clients;
create policy "clients: select own" on public.clients for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "clients: insert own" on public.clients;
create policy "clients: insert own" on public.clients for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "clients: update own" on public.clients;
create policy "clients: update own" on public.clients for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "clients: delete own" on public.clients;
create policy "clients: delete own" on public.clients for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.clients is
  'Catálogo de clientes del usuario (campos comerciales). client_type: EU usuario final, SI integrador, OEM.';

-- ----------------------------------------------------------------------------
-- tasks: cliente y oportunidad
-- ----------------------------------------------------------------------------
alter table public.tasks
  add column if not exists client_id uuid references public.clients(id) on delete set null,
  add column if not exists opportunity text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_opportunity_check') then
    alter table public.tasks
      add constraint tasks_opportunity_check
      check (opportunity is null or (length(trim(opportunity)) between 1 and 200 and opportunity !~ '[\n\r]'));
  end if;
end $$;
create index if not exists tasks_client_idx on public.tasks (client_id);

comment on column public.tasks.opportunity is 'Nombre de la oportunidad comercial (texto libre, una línea).';

drop policy if exists "tasks: insert own" on public.tasks;
create policy "tasks: insert own" on public.tasks for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.areas a where a.id = area_id)
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
    and (requester_id is null or exists (select 1 from public.requesters r where r.id = requester_id))
    and (work_type_id is null or exists (select 1 from public.work_types w where w.id = work_type_id))
    and (client_id is null or exists (select 1 from public.clients c where c.id = client_id))
  );
drop policy if exists "tasks: update own" on public.tasks;
create policy "tasks: update own" on public.tasks for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.areas a where a.id = area_id)
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
    and (requester_id is null or exists (select 1 from public.requesters r where r.id = requester_id))
    and (work_type_id is null or exists (select 1 from public.work_types w where w.id = work_type_id))
    and (client_id is null or exists (select 1 from public.clients c where c.id = client_id))
  );

-- ----------------------------------------------------------------------------
-- v_tasks_board: mismas columnas + client_id y opportunity al final
-- ----------------------------------------------------------------------------
create or replace view public.v_tasks_board
with (security_invoker = true)
as
select t.id, t.user_id, t.area_id, t.project_id, t.requester_id, t.work_type_id,
       t.title, t.notes, t.due_date, t.priority, t.status, t.started_at, t.completed_at,
       t.created_at, t.updated_at,
       (o.started_at is not null)                                  as is_active,
       o.started_at                                                as active_since,
       coalesce(c.closed_seconds, 0)::integer                      as closed_clock_seconds,
       (coalesce(c.closed_seconds, 0)
        + coalesce(extract(epoch from (now() - o.started_at)), 0))::integer as total_clock_seconds,
       coalesce(a.allocated, 0)::integer                           as total_allocated_seconds,
       case when t.due_date is null then null
            else t.due_date - (now() at time zone 'America/Mexico_City')::date end as days_to_due,
       t.client_id,
       t.opportunity
  from public.tasks t
  left join lateral (
         select te.started_at from public.time_entries te
          where te.task_id = t.id and te.ended_at is null
          limit 1) o on true
  left join lateral (
         select sum(te.duration_seconds) as closed_seconds from public.time_entries te
          where te.task_id = t.id and te.ended_at is not null) c on true
  left join (
         select task_id, sum(allocated_seconds) as allocated
           from public.v_time_allocated
          group by task_id) a on a.task_id = t.id;

revoke all on public.v_tasks_board from public, anon;
grant select on public.v_tasks_board to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- register_past_task: + p_client_id, p_opportunity
-- ----------------------------------------------------------------------------
drop function if exists public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean);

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
  insert into public.time_entries (user_id, task_id, started_at, ended_at, note)
  select t.user_id, t.id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz, nullif(trim(x->>'note'), '')
    from jsonb_array_elements(p_entries) x;
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

revoke all on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean, uuid, text) from public, anon;
grant execute on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean, uuid, text) to authenticated, service_role;
comment on function public.register_past_task(text, uuid, jsonb, timestamptz, uuid, uuid, uuid, smallint, text, date, boolean, uuid, text) is
  'Registra una tarea con sus tramos cerrados: done (completed_at dado o fin del último tramo) o, con p_leave_open, started sin cronómetro. Valida fin > inicio, sin traslape, nada en el futuro. SECURITY INVOKER.';

-- ----------------------------------------------------------------------------
-- create_started_task: + p_client_id, p_opportunity
-- ----------------------------------------------------------------------------
drop function if exists public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date);

create or replace function public.create_started_task(
  p_title        text,
  p_area_id      uuid,
  p_started_at   timestamptz,
  p_requester_id uuid default null,
  p_work_type_id uuid default null,
  p_project_id   uuid default null,
  p_priority     smallint default 2,
  p_notes        text default null,
  p_due_date     date default null,
  p_client_id    uuid default null,
  p_opportunity  text default null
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
  insert into public.tasks (area_id, project_id, requester_id, work_type_id, client_id, opportunity, title, notes, due_date, priority, status, started_at)
  values (p_area_id, p_project_id, p_requester_id, p_work_type_id, p_client_id, nullif(trim(p_opportunity), ''), p_title, p_notes, p_due_date, coalesce(p_priority, 2), 'started', p_started_at)
  returning * into t;
  insert into public.time_entries (user_id, task_id, started_at) values (t.user_id, t.id, p_started_at);
  perform set_config('busy_me.via_rpc', '', true);
  return t;
end;
$$;

revoke all on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date, uuid, text) from public, anon;
grant execute on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date, uuid, text) to authenticated, service_role;
comment on function public.create_started_task(text, uuid, timestamptz, uuid, uuid, uuid, smallint, text, date, uuid, text) is
  'Crea una tarea started con su cronómetro abierto desde p_started_at (pasado). Valida inicio obligatorio y no futuro. SECURITY INVOKER.';
