-- ============================================================================
-- 20261203000002 — Busy Me: mes de inicio del año fiscal por usuario (P-017)
-- profiles.fiscal_year_start_month (1–12, default 10 = octubre) alimenta el reporte de
-- Completadas (Mes actual · Q actual · Fechas). Solo el mes: ningún nombre de empresa en el repo.
-- authenticated puede actualizar esta columna de su propia fila (grant de columna, como
-- full_name/avatar_url en 0002); la RLS "profiles: update own" ya limita a la fila propia.
-- Aditiva e idempotente.
-- ============================================================================

alter table public.profiles
  add column if not exists fiscal_year_start_month smallint not null default 10;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_fiscal_year_start_month_check') then
    alter table public.profiles
      add constraint profiles_fiscal_year_start_month_check check (fiscal_year_start_month between 1 and 12);
  end if;
end $$;

grant update (fiscal_year_start_month) on table public.profiles to authenticated;

comment on column public.profiles.fiscal_year_start_month is
  'Mes (1–12) en que empieza el año fiscal del usuario para el reporte de tiempo. 10 = octubre.';
