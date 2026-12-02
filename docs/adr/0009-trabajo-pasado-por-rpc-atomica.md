# ADR-0009: Registro de trabajo pasado y corrección de tiempos por RPC atómica

- Estado: Aceptado
- Fecha: 2026-12-02
- Decisores: owner del proyecto (vía P-013) y Claude Code

## Contexto

La persona necesita registrar tareas que ya hizo (por ejemplo, la semana pasada) con sus tiempos
reales, para que "Hoy", el reparto de `v_time_allocated` y Completadas las muestren en su día
correcto. ADR-0006 prohíbe al cliente escribir `status`, `started_at` y `completed_at`
directamente, y una tarea hecha nace con los tres fijados. También hace falta corregir el
inicio y el término de una tarea completada.

## Opciones consideradas

1. **Cliente en varios pasos**: insertar en backlog, `start_task`, insertar tramos, `complete_task`
   y luego "ajustar" fechas. Contras: no es atómico (una tarea a medias si falla un paso), y
   `complete_task` fija `completed_at = now()`, así que de todos modos haría falta una RPC para
   la fecha real.
2. **Relajar la guarda** para permitir insertar `done` con fechas desde el cliente. Contras:
   rompe el invariante de ADR-0006 y abre la puerta a datos inconsistentes (fin < inicio,
   tramos en el futuro).
3. **Dos RPC SECURITY INVOKER dentro del mecanismo `via_rpc`** (elegida):
   - `register_past_task(p_title, p_area_id, p_entries jsonb, p_completed_at, …)`: inserta la
     tarea `done` y sus tramos cerrados en una sola transacción. `started_at` = inicio del primer
     tramo; `completed_at` = el dado o el fin del último tramo.
   - `update_task_times(p_task_id, p_started_at, p_completed_at)`: corrige fechas de una tarea
     `started` o `done`; `null` conserva el valor.
   Validaciones compartidas en `private.validate_closed_entries`: al menos un tramo, fin > inicio,
   sin traslape entre sí, nada en el futuro; además término no anterior al inicio. Los mensajes
   de error son estables (`entries: overlap`, `completed_at: cannot be in the future`…) y el
   cliente los traduce.

## Decisión

Opción 3. La RLS del usuario sigue aplicando dentro de las RPC (no se puede colgar la tarea del
área de otro usuario), los invariantes viven en la base y se prueban con pgTAP (`0007`).

Se permite que `completed_at` sea anterior al fin del último tramo (solo se exige que no sea
anterior al inicio): la persona puede haber dado por terminada la tarea y seguir registrando
tiempo de cierre después. Los tramos contiguos (fin = inicio del siguiente) no cuentan como
traslape.

El borrado de tareas no necesitó cambios: la policy `tasks: delete own` y el
`ON DELETE CASCADE` de `time_entries` ya existían; `0007` lo cubre con dos usuarios.

## Consecuencias

- El cliente envía los tramos como JSON (`[{started_at, ended_at, note}]`) validado con Zod
  antes de llamar; la base valida de nuevo.
- Si en el futuro se necesita cancelar (`cancelled`) o registrar tareas pasadas sin tiempo,
  sigue el mismo patrón: otra RPC bajo `via_rpc`, nunca un `update` directo.
