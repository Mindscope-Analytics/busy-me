# ADR-0017: Editar una tarea en una sola RPC; inicio y término derivados; modo de traslape

- Estado: Aceptado
- Fecha: 2026-12-09
- Decisores: owner del proyecto (vía P-020) y Claude Code

## Contexto

El detalle de una tarea tenía dos editores de tiempo que no decían lo mismo:

- "Inicio / Término" de la tarea (`update_task_times`), con un botón que solo aparecía al cambiar
  algo y que **no** movía las horas trabajadas.
- Cada tramo con su propio botón de guardar, que sí las movía.

El resto de los campos se guardaba solo, al salir de cada uno. Quien quería corregir "ayer de 08:00
a 16:00" cambiaba el primer editor, no veía un Guardar claro y el reporte seguía igual. Además el
detalle mostraba "Reloj" y "Asignado" sin explicar por qué diferían.

## Opciones consideradas

1. **Dejar los dos editores y mejorar los textos.** No quita la causa: dos fuentes para el mismo
   dato.
2. **Guardar cada cambio al momento, sin botón.** Coherente con el resto del detalle, pero el P pide
   un Guardar explícito y poder cancelar; y varios cambios de tramos seguidos dejarían estados
   intermedios en el reporte.
3. **Modo edición con borrador y una RPC atómica** (elegida).

## Decisión

### Un borrador, una RPC

El detalle es de lectura. "Editar" abre un formulario con los datos de la tarea y sus tramos
cerrados; nada se escribe hasta Guardar, que llama a `save_task_edit` (migración `20261209000004`):

- Recibe todos los datos del formulario, los tramos a dar de alta (sin `id`) o corregir (con `id`)
  y los `id` a borrar. Las bajas son explícitas, no "todo lo que no venga": un tramo creado desde
  otro dispositivo mientras se editaba no se borra por omisión.
- Todo o nada: si un tramo es inválido no se guarda tampoco el título.
- `SECURITY INVOKER`, con `search_path` fijo y sin `execute` para `public` ni `anon`. La RLS del
  usuario aplica dentro: no se puede editar la tarea de otro ni colgarla de un área ajena.
- El tramo abierto (cronómetro en curso) no se toca; un `id` que no sea un tramo cerrado de esa
  tarea es un error, no un no-op silencioso.
- Reglas: fin > inicio, nada en el futuro y sin traslape entre los tramos con horas de la misma
  tarea. El traslape solo se revisa si la llamada toca tramos, para que un traslape viejo no
  impida corregir un título.

### Inicio y término se derivan

Los tramos son la fuente de verdad. Cuando una llamada toca tramos, `started_at` pasa a ser el
primer inicio y, en una tarea completada, `completed_at` el último fin. La interfaz ya no ofrece
editarlos por separado.

Se revisó si había un caso legítimo para conservar ese editor: una tarea cerrada días después de su
último tramo tiene un `completed_at` posterior al último fin, y ese dato se pierde la primera vez
que se corrige un tramo. Se aceptó: `completed_at` solo alimenta la etiqueta "completada el…" y el
orden de la lista; el reporte se calcula con los tramos. Mientras no se toquen los tramos, la fecha
de cierre original se conserva.

`update_task_times` se queda en la base (quitarla no es aditivo) y `lib/queries` conserva su
envoltura, pero ninguna pantalla la usa.

### "Tiempo trabajado" y "Cuenta en el reporte"

"Reloj" pasa a llamarse "Tiempo trabajado". "Asignado" pasa a "Cuenta en el reporte" y solo aparece
cuando difiere en un minuto o más, con una ayuda que lo explica y la lista de tareas con las que
coincidió, enlazadas. Esa lista se calcula en el cliente con dos consultas parametrizadas a
`time_entries` (RLS: solo tramos propios).

### Modo de traslape

`profiles.overlap_mode` (`split` por defecto, `full`). En `v_time_allocated`, con `full` cada tramo
es su propio grupo de reparto, el mismo mecanismo que ya usan los tramos "duración" (ADR-0016). La
vista lee el modo del dueño del tramo bajo la RLS de quien consulta.

Es un ajuste de lectura: cambiarlo recalcula todo el reporte, incluidos periodos pasados. No se
guarda el reparto con el que se registró cada tramo.

## Consecuencias

- Un solo camino para corregir tiempo, con Guardar visible y Cancelar.
- Los campos del detalle dejan de guardarse solos: cambiar la prioridad son dos toques más (Editar
  y Guardar).
- El alta de un cliente y su tipo desde el formulario se guardan al momento: son del catálogo, no
  de la tarea, y Cancelar no los deshace.
- Con `full`, la suma de un día puede superar las horas del reloj, y "Hoy" crece un segundo por
  cada tarea activa.
- Aviso al salir: el formulario confirma en sus propios botones, en `beforeRemove` de la
  navegación y, en web, en `beforeunload`. El atrás del navegador pasa por `beforeRemove`; si se
  cancela la confirmación, la URL puede quedar un paso atrás de la pantalla (limitación conocida
  de la navegación en web).

## Reversa

La migración es aditiva. Para volver: desplegar la versión anterior de la app (sigue funcionando
con la base nueva), y si se quiere, `drop function public.save_task_edit(...)` y restaurar la vista
`v_time_allocated` de `20261209000003`. La columna `overlap_mode` puede quedarse sin efecto.
