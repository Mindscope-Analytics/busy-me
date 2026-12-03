# ADR-0012: Completadas como reporte por periodo (año fiscal configurable)

- Estado: Aceptado
- Fecha: 2026-12-03
- Decisores: owner del proyecto (vía P-017) y Claude Code

## Contexto

El uso principal de la app es registrar tiempo en tareas largas (semanas) y **reportarlo por
periodo y tipo de trabajo**. Completadas mostraba las tareas cerradas en los últimos 30 días
sin decirlo, filtrando por `completed_at`: una tarea abierta con horas en el trimestre no
aparecía y una tarea cerrada hoy con horas de hace tres meses contaba entera en "hoy". El
periodo de reporte del dueño es trimestral sobre un año fiscal que empieza en octubre.

## Decisiones

1. **El periodo filtra por tiempo trabajado, no por `completed_at`.** La fuente es
   `v_time_allocated` (reparto del tiempo en paralelo por tramo y día de negocio
   `America/Mexico_City`); el cliente pide `task_id, day, allocated_seconds` para el rango
   (`fetchAllocatedRange`) y agrega en memoria (`lib/report.ts`). Una tarea entra si tiene
   segundos en el rango, esté cerrada o abierta (se marca "abierta"); los segundos fuera del
   rango no cuentan aunque la tarea sí aparezca.
2. **Año fiscal con mes de inicio configurable** (`profiles.fiscal_year_start_month`, 1–12,
   default 10 = octubre). El año fiscal toma el nombre del año en que **termina** (FY27 =
   oct 2026–sep 2027; con inicio en enero, FY = año calendario). Trimestres de tres meses desde
   el mes de inicio: Q1 oct–dic, Q2 ene–mar, Q3 abr–jun, Q4 jul–sep. Todo en `lib/fiscal.ts`,
   funciones puras con tests de frontera (30 sep/1 oct, 31 dic/1 ene, otros meses de inicio).
   El repo solo guarda el mes; no hay nombres de empresas ni calendarios externos.
3. **Tres periodos: Mes actual · Q actual (default) · Fechas** (dos `DatePicker` propios, con
   el trimestre actual como valor inicial). El encabezado "Mostrando: …" es siempre visible;
   al buscar se oculta el control y el encabezado dice "Buscando en todas las fechas · N".
4. **Lista agrupada por tarea**, no por día: lo que se reporta es "cuánto llevó cada caso" y la
   tarjeta muestra el total del periodo y el rango de días con tiempo. El desglose por día
   existe en el **CSV** (una fila por día y tarea: `fecha, area, tipo, solicitante, tarea,
   horas` con dos decimales, BOM UTF-8 y CRLF para que Excel lo abra sin asistente).
5. **Totales del periodo**: total, por área y, en las áreas con `track_by_type`, por tipo
   (`Sin tipo` cuando falta). El filtro de área (chips con `flexWrap` en móvil, sidebar en
   escritorio) aplica a lista, totales y CSV.
6. **Descarga del CSV en web** con `Blob` + enlace `download`; si el navegador móvil soporta
   `navigator.share` con archivos se ofrece compartir primero. En nativo queda pendiente
   (`expo-sharing`, Fase 1b): la app avisa que la exportación está en la versión web.

## Consecuencias

- Completadas pasa a llamarse en pantalla "Reporte de tiempo · Completadas" y deja de ser una
  lista de cierres: una tarea cerrada **sin tiempo** no aparece en ningún periodo (sí por
  búsqueda). Es deliberado: el reporte es de horas.
- Una consulta más a `v_time_allocated` por cambio de periodo o de tablero (Realtime). Para
  un usuario con cientos de tramos es trivial; si creciera, se agregaría en la base.
- `profiles` gana una columna con `check` y `grant update (fiscal_year_start_month)`; la RLS
  existente limita lectura y escritura a la fila propia (pgTAP 0010 con dos usuarios).
- Migración aditiva: en el stack personal entra con `pnpm personal` (respaldo + `migration up`).
