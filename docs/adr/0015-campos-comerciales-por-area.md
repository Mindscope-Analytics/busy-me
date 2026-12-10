# ADR-0015: Campos comerciales por área con catálogo de clientes por usuario

- Estado: Aceptado
- Fecha: 2026-12-09
- Decisores: owner del proyecto (vía P-019) y Claude Code

## Contexto

Un área de trabajo necesita, para sus reportes, tres datos por tarea: el cliente, el tipo de
cliente (EU usuario final · SI integrador · OEM) y el nombre de la oportunidad comercial. Las demás
áreas no deben ver esos campos. El repo es público: ningún nombre de área ni de cliente puede
quedar en el código.

## Opciones consideradas

1. **Campos fijos para un área concreta** (por nombre). Descartada: ata el código a un dato real.
2. **Campos personalizados genéricos** (definiciones + valores por tarea). Flexible, pero es un
   subsistema entero para tres campos, y el reporte por tipo de cliente dejaría de ser una consulta
   directa.
3. **Bandera por área + columnas propias** (elegida): `areas.uses_commercial_fields`, tabla
   `clients` y `tasks.client_id` / `tasks.opportunity`.

Sobre dónde vive cada dato:

- **Clientes por usuario, no por área.** Un mismo cliente puede aparecer en más de un área; el
  catálogo por área (como solicitantes) obligaría a duplicarlo. Nombre único por usuario sin
  distinguir mayúsculas ni espacios.
- **El tipo se guarda en el cliente**, no en la tarea: se elige una vez, se precarga al escoger el
  cliente y corregirlo vale para todas sus tareas, también las pasadas. Consecuencia aceptada: el
  reporte de un periodo anterior refleja el tipo actual del cliente.
- **La oportunidad se guarda en la tarea** como texto libre de una línea (≤ 200), sin validar
  formato: es una referencia para cruzar a mano con el CRM.

## Decisión

Opción 3. Migración aditiva `20261209000002`:

- `clients` con RLS por `user_id = auth.uid()` (select/insert/update/delete propios) y `user_id`
  puesto por trigger. `client_type` nulo o uno de `EU`, `SI`, `OEM`.
- Las policies de `tasks` exigen que `client_id` sea visible para quien escribe, como ya pasaba con
  área, proyecto, solicitante y tipo: no se puede colgar una tarea del cliente de otro usuario.
  `on delete set null`: borrar un cliente conserva sus tareas.
- `v_tasks_board` expone `client_id` y `opportunity` al final de la lista de columnas.
- `register_past_task` y `create_started_task` ganan `p_client_id` y `p_opportunity` (default
  null, al final). Se reemplazan con drop + create para no dejar dos sobrecargas (ADR-0011).

En el cliente, la regla es una sola (`lib/clients.ts`): **cliente y oportunidad solo se muestran,
se buscan y se reportan si el área de la tarea usa campos comerciales**. Una tarea que cambia a un
área que no los usa conserva el dato en la base y deja de mostrarlo; al volver, reaparece.

- Formularios (crear, "Ya la hice", "Empezó antes", detalle): Cliente con autocompletar y "agregar
  nuevo" desde el propio selector, chips con las siglas, campo de oportunidad.
- Tablero: "Área · Cliente · Tipo de trabajo" en Activas; columna Cliente en la tabla de
  Pendientes (solo si alguna área los usa) y en la línea de metadatos en celular.
- Reporte: totales por tipo de cliente y por cliente dentro de cada área que los usa; "Sin tipo de
  cliente" y "Sin cliente" agrupan lo que falta.
- CSV: `cliente, tipo_cliente, oportunidad` **al final**, después de `horas`, para no mover las
  seis columnas que ya existían. Misma neutralización de fórmulas.
- Búsqueda de Completadas: también por cliente y por oportunidad.

## Consecuencias

- Positivas: nada atado a un nombre de área; las tareas existentes quedan con los campos vacíos y
  ningún área cambia hasta activarlo en Ajustes; el reporte sale de columnas reales.
- Negativas: corregir el tipo de un cliente reescribe la clasificación de sus horas pasadas. Si
  algún día hace falta el tipo "como era entonces", habrá que copiarlo a la tarea al guardarla.
- Con la columna Cliente la tabla de Pendientes necesita más ancho: "Por iniciar" baja debajo de la
  tabla hasta ~1700 px de ventana.
- Reversa: revertir el commit del cliente y, en la base, restaurar las dos RPC y la vista
  anteriores, quitar `tasks.client_id`, `tasks.opportunity` y `areas.uses_commercial_fields`, y
  borrar `clients`. Eso sí pierde lo capturado en esos campos: respaldar antes.

## Verificación

- pgTAP `supabase/tests/0013_busy_me_commercial_fields.test.sql` (dos usuarios, 30 asserts).
- jest `tests/commercial-fields.test.tsx`, `tests/done-commercial.test.tsx`,
  `tests/now-commercial.test.tsx`, `tests/clients.test.ts`, `tests/report.test.ts`.
- e2e `e2e/commercial-fields.spec.ts`.
- `bash scripts/check-rls.sh` → 8 tablas con RLS.
