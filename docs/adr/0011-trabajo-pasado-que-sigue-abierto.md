# ADR-0011: Trabajo pasado que sigue abierto y guardas del formulario de tramos

- Estado: Aceptado
- Fecha: 2026-12-03
- Decisores: owner del proyecto (vía P-017) y Claude Code

## Contexto

ADR-0009 fijó que `register_past_task` crea siempre una tarea `done`. El uso real mostró otro
caso: una tarea larga (un caso de soporte) que empezó hace semanas, sigue recibiendo tiempo en
días sueltos y hay que registrar los tramos pasados **sin cerrarla**, para volver a activarla
desde Pendientes. Además, el formulario dejó pasar tramos de 49 h y 97 h: la fecha de fin
("Termina el día") no seguía a la fecha de inicio al corregirla, y nada avisaba de una duración
absurda.

## Opciones consideradas

1. **Registrar como `done` y luego `reopen_task`** desde el cliente. Contras: dos llamadas (no
   atómico), y `completed_at` queda escrito y luego borrado; Completadas la mostraría un instante.
2. **Insertar `backlog`, `start_task` e insertar los tramos** desde el cliente. Contras: tres
   pasos, `started_at = now()` en vez del primer tramo, y los tramos se insertarían fuera de la
   validación compartida (`private.validate_closed_entries`).
3. **Parámetro `p_leave_open boolean default false` en `register_past_task`** (elegida). Con
   `true` la tarea nace `started` sin cronómetro, `started_at` = inicio del primer tramo,
   `completed_at` null; `p_completed_at` se rechaza en ese caso. Con `false` el contrato de
   ADR-0009 no cambia. La función se reemplaza (drop + create) para no dejar dos sobrecargas:
   PostgREST no resolvería una llamada sin el nuevo parámetro (PGRST203).

## Decisión

Opción 3, probada en pgTAP `0009` con dos usuarios (abierta → Pendientes con 2 h, `activate_task`
abre un tercer tramo, `reopen_task` conserva los tramos, el otro usuario no puede registrar ni
ver).

En el cliente:

- Un tramo termina el **mismo día** por defecto; "Termina el día" solo aparece tras "Termina otro
  día" y "Mismo día" lo oculta. Cambiar la fecha de inicio mueve el fin con ella
  (`withStartDate` conserva los días de diferencia); antes el fin se quedaba fijo y producía
  tramos de días.
- Tramo > 12 h: aviso junto a la duración y confirmación al guardar ("Un tramo dura 49h 00m.
  ¿Es correcto?"); duración ≤ 0 sigue bloqueada. La misma guarda aplica en el detalle (editar y
  agregar tramo).
- La hoja modal (`Sheet`) deja de animarse: en web el fundido de salida dura 250 ms con
  `pointer-events: none` y un segundo toque en ese lapso llega al formulario de abajo. No se
  pudo reproducir el caso exacto del celular con emulación táctil; se cierra la ventana de
  todos modos porque el costo es nulo.

## Consecuencias

- `lib/queries.registerPastTask` acepta `leave_open`; el formulario "Ya la hice" ofrece el
  interruptor "Sigue abierta" y el botón pasa a "Guardar y dejar abierta" (misma mecánica que
  "Iniciar al guardar" en "Por hacer").
- Si en el futuro se quiere registrar trabajo pasado sobre una tarea **existente**, el camino es
  "Agregar tramo manual" en el detalle (ya existe), no otra variante de esta RPC.
