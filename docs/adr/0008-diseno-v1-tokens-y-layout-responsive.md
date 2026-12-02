# ADR-0008 — Diseño v1: tokens únicos, fuentes empaquetadas y layout responsive a 1024 px

- Estado: aceptado
- Fecha: 2026-12-01
- Origen: P-011 (referencia aprobada en `design-v1/`: Main, NuevaTarea, Escritorio)

## Contexto

La app nació con estilos sueltos por pantalla (colores hex repetidos, `fontWeight` del sistema,
emoji como íconos). P-011 entrega un diseño aprobado para celular y escritorio con una paleta,
tres tipografías y componentes concretos, y exige contraste ≥ 4.5:1 verificado por test.

## Decisión

1. **Un solo archivo de tokens** (`theme/tokens.ts`): colores, radios, escala de espaciado 4,
   familias tipográficas y presets de texto. Las pantallas y `components/ui/*` no escriben hex.
2. **Fuentes empaquetadas** con `@expo-google-fonts` por subpath (solo los pesos usados: Inter
   400/500/600, Space Grotesk 500/600, JetBrains Mono 500). Se cargan en `app/_layout.tsx`
   antes del primer render manteniendo el splash; si fallan, la app sigue con la fuente del
   sistema. Sin peticiones a Google Fonts en tiempo de ejecución (web o Android).
3. **Íconos `lucide-react-native`** sobre `react-native-svg` (versión fijada por Expo 54). Sin
   emoji. Todo control solo-ícono lleva `accessibilityLabel`.
4. **Corte responsive en 1024 px** (`theme/responsive.ts`, `useIsDesktop`): debajo, tab bar
   inferior, FAB y "Por iniciar" colapsado; arriba, barra lateral navy con conteos y áreas que
   filtran, tarjetas activas en grid, pendientes en tabla y "Por iniciar" en columna. La
   decisión se toma por ancho de ventana, no por plataforma, así la web en un celular y la app
   Android se ven igual.
5. **Nueva tarea sigue siendo una ruta** (`task/new`, modal transparente) pero se dibuja dentro
   de `SheetFrame`: hoja inferior en celular, diálogo centrado en escritorio. Conserva el deep
   link, el gate de sesión y el `BoardProvider` único (ADR-0007).
6. **Desviaciones de la referencia por contraste**, verificadas en `tests/contrast.test.ts`:
   - cerulean `#2E6FF2` → `#2B6BF0` (blanco encima: 4.49:1 → 4.70:1);
   - los botones "Finalizar" usan `tealDeep #0B7A6C` de fondo (blanco sobre `#12A594` da 3.07:1);
     `#12A594` se queda como acento (puntos, chips, cronómetro sobre claro usa `tealDeep`);
   - el ámbar de la paleta de áreas es `#B45309` (el `#CA8A04` habitual da 2.94:1 sobre blanco).
7. **Un timer por segundo para "Hoy"**: `v_time_allocated` reparte el tiempo al momento del
   fetch; el cliente extrapola 1 s/s mientras haya activas (`lib/board.todaySeconds`), porque
   la suma del tiempo repartido crece a ritmo de reloj sin importar cuántas tareas corran.

## Consecuencias

- Las pantallas Completadas, Detalle y Ajustes se restilizan con los mismos componentes sin
  cambiar su estructura; los `testID` del e2e se conservan salvo los del Select ("+ Nuevo" vive
  dentro de la lista: `requester-new`, `requester-new-name`, `requester-new-save`).
- La lista de pendientes solo ofrece "Activar" (como en la referencia); finalizar una pendiente
  pasa por el detalle. El e2e y el flujo de Maestro se ajustaron.
- El bundle web crece por las fuentes (~1.3 MB de .ttf servidos como assets, cacheables).
- Las capturas de referencia (`e2e/screens.spec.ts`, datos ficticios) se generan en el job
  `e2e` de CI y se publican como artifact `screens-v1` para compararlas con el diseño.
