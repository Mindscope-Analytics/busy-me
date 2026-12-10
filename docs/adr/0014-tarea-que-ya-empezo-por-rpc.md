# ADR-0014: Crear una tarea que ya empezó con una RPC atómica

- Estado: Aceptado
- Fecha: 2026-12-09
- Decisores: owner del proyecto (vía P-019) y Claude Code

## Contexto

La app solo está disponible con la PC encendida, así que a menudo se registra una actividad que
empezó cuando no había acceso y **sigue en curso**. Hasta ahora había dos caminos y ninguno
servía: crear la tarea y activarla (el cronómetro arranca en `now()` y se pierde lo transcurrido)
o "Ya la hice" (exige una hora de fin; la tarea queda en Pendientes o Completadas, no Activa).

El cliente no puede resolverlo solo: `tasks_guard_status` impide insertar una tarea `started` y
`time_entries_guard_open` impide insertar un tramo abierto (ADR-0006).

## Opciones consideradas

1. **Crear + `activate_task` + mover el inicio del tramo abierto desde el cliente.** Contras: tres
   pasos no atómicos y el último exige editar un tramo abierto, justo lo que la guarda prohíbe.
2. **Parámetro `p_started_at` en `activate_task`.** Contras: mezcla "activar ahora" con "reescribir
   el pasado" en la RPC más usada, y aun así harían falta dos llamadas (insert + activar).
3. **RPC nueva `create_started_task`** (elegida): inserta la tarea `started` con
   `started_at = p_started_at` y abre su tramo en ese mismo instante, en una transacción.
   `SECURITY INVOKER`, con el mecanismo `busy_me.via_rpc`. Valida inicio obligatorio y no futuro.
4. **Aceptar además una hora de fin en el mismo formulario** (tramo cerrado → Pendientes o
   Completada). Descartada: es exactamente lo que ya hace "Ya la hice" (`register_past_task`, con o
   sin "Sigue abierta", ADR-0011), con varios tramos y sus validaciones. Duplicarlo daría dos
   formularios para el mismo resultado.

## Decisión

Opción 3. "Empezó antes" es un interruptor en Nueva tarea › Por hacer que solo cubre el caso
abierto; el caso cerrado se queda en "Ya la hice".

En el cliente:

- Fecha y hora con los pickers propios; por defecto hoy y la hora actual redondeada a 5 min hacia
  abajo (nunca en el futuro). El valor por defecto sigue al reloj hasta que se edita.
- Inicio en el futuro: se bloquea antes de llamar (la base lo rechaza igual).
- Inicio de hace más de 12 h: aviso junto a los pickers y confirmación al guardar, la misma guarda
  de los tramos largos (ADR-0011).
- Si sería la cuarta tarea activa o más, pide la misma confirmación que "Activar".
- Con el interruptor encendido se oculta "Iniciar al guardar" (la tarea ya nace iniciada) y el
  botón dice "Guardar y activar".

## Consecuencias

- Positivas: un solo paso, atómico; el reloj muestra el tiempo real desde el primer momento y el
  reparto en paralelo (`v_time_allocated`) lo trata como cualquier tramo abierto.
- Negativas: una RPC más que mantener en sincronía con las columnas de `tasks`.
- El tramo abierto puede coincidir con tramos ya cerrados de otras tareas: es tiempo en paralelo y
  la vista lo reparte, igual que si se hubiera activado en su momento.
- Reversa: borrar la función (`drop function public.create_started_task`) y el interruptor; no hay
  cambios de tablas ni de datos.

## Verificación

- pgTAP `supabase/tests/0012_busy_me_started_earlier.test.sql` (dos usuarios).
- jest `tests/new-task-earlier.test.tsx`, `tests/past-work.test.ts`, `tests/queries.test.ts`.
- e2e `e2e/started-earlier.spec.ts`: inicio hace 2 h → Activa con ~2:00:xx.
