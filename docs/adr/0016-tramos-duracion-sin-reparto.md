# ADR-0016: Tramos "duración" (Agregar días) fuera del reparto en paralelo

- Estado: Aceptado
- Fecha: 2026-12-09
- Decisores: owner del proyecto (vía P-019) y Claude Code

## Contexto

Hay trabajo que se hace a ratos durante varios días y del que solo se recuerda "fueron como dos
horas el lunes y una el martes". Capturarlo tramo por tramo, con hora de inicio y de fin, obliga a
inventar horas. P-019 pide "Agregar días": marcar varios días en un calendario y una duración por
día, sin horas.

El modelo solo conoce tramos con inicio y fin (`time_entries`), y `v_time_allocated` reparte el
tiempo entre los tramos que coinciden en el reloj.

## Opciones consideradas

1. **Tabla nueva de "tiempo por día"** (tarea, día, segundos). Limpia, pero duplica todo lo que hoy
   lee `time_entries`: totales del tablero, reporte, CSV, detalle, borrado.
2. **Tramo normal a una hora inventada.** Sin cambios de base, pero el reparto lo trataría como
   reloj real: dos horas "a las 09:00" le quitarían la mitad a un cronómetro que de verdad corrió a
   esa hora, y dos tareas con días el mismo día se partirían entre sí.
3. **Tramo marcado** (elegida): `time_entries.duration_only`. Se guarda con inicio 09:00 de la zona
   de negocio y fin = inicio + duración, como pide el P, y la vista lo saca del reparto.

## Decisión

Opción 3. Migración aditiva `20261209000003`:

- `time_entries.duration_only boolean not null default false`, con check: un tramo "duración"
  siempre está cerrado.
- `v_time_allocated` (mismas columnas): los tramos normales del usuario forman un grupo y se
  reparten entre sí como siempre; **cada tramo "duración" es su propio grupo**: vale su duración
  completa en su día de negocio y no le quita tiempo a ningún otro. Si alguien lo edita y cruza la
  medianoche de America/Mexico_City, se sigue partiendo por día.
- `private.validate_closed_entries`: el traslape solo se revisa entre tramos con horas reales (un
  día de "duración" no choca con un tramo real de esa mañana).
- `register_past_task` (misma firma): cada elemento de `p_entries` puede traer
  `"duration_only": true`.

En el cliente (`lib/quickDays.ts`):

- Duración por día de 5 minutos a 15 horas: desde las 09:00 nunca cruza la medianoche.
- Si el día es hoy y 09:00 + duración aún no llega, el tramo termina "ahora" y empieza antes; si ni
  así cabe en el día, se pide bajar la duración. Nada queda en el futuro.
- En el detalle se inserta con un solo `insert` (los tramos cerrados ya se podían insertar
  directo; la guarda solo protege los abiertos). En "Ya la hice" viajan dentro de
  `register_past_task`, y con días los tramos con horas pasan a ser opcionales.
- En el detalle un tramo "duración" se muestra como "Duración 2h 00m · día · sin horas": no ofrece
  el editor de horas; se corrige borrándolo y agregando el día otra vez.

## Consecuencias

- Positivas: totales, reporte y CSV funcionan sin tocarlos; los cronómetros reales no cambian de
  valor al agregar días; los tramos existentes quedan igual (`false`).
- Negativas: un día puede sumar más horas que las que tiene (tiempo de reloj + días). Es el costo
  de aceptar tiempo sin horas; el reparto estricto sigue valiendo para todo lo cronometrado.
- La hora 09:00 es una convención visible solo en la base: no afirma que el trabajo ocurrió ahí.
- Reversa: revertir el commit del cliente y restaurar la vista y las dos funciones de la migración
  anterior; la columna puede quedarse (los tramos marcados volverían a repartirse como normales).

## Verificación

- pgTAP `supabase/tests/0014_busy_me_duration_entries.test.sql` (dos usuarios, 19 asserts).
- jest `tests/quick-days.test.ts`, `tests/quick-days-screens.test.tsx`, `tests/queries.test.ts`.
- e2e `e2e/quick-days.spec.ts`.
