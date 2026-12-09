-- ============================================================================
-- 20261208000001 — Busy Me: umbral del aviso de cronómetro olvidado por usuario (P-018)
-- profiles.forgotten_timer_hours (1–48, default 10): a partir de cuántas horas con un tramo
-- abierto la tarjeta activa pregunta "¿lo dejaste prendido?". Se guarda en el perfil para que
-- valga igual en la PC y en el celular.
-- authenticated puede actualizar esta columna de su propia fila (grant de columna, como
-- fiscal_year_start_month); la RLS "profiles: update own" ya limita a la fila propia.
-- Aditiva e idempotente: no toca filas existentes más allá del default.
-- ============================================================================

alter table public.profiles
  add column if not exists forgotten_timer_hours smallint not null default 10;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_forgotten_timer_hours_check') then
    alter table public.profiles
      add constraint profiles_forgotten_timer_hours_check check (forgotten_timer_hours between 1 and 48);
  end if;
end $$;

grant update (forgotten_timer_hours) on table public.profiles to authenticated;

comment on column public.profiles.forgotten_timer_hours is
  'Horas con un cronómetro abierto a partir de las cuales la tarjeta activa avisa de un posible olvido. 10 por defecto.';
