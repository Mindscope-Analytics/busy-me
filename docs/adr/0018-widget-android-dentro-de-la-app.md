# ADR-0018: Widget de Android dentro de la app, con la sesión de la app

- Estado: Propuesto
- Fecha: 2026-12-26
- Decisores: owner del proyecto (aprueba en el PR) y Claude Code

## Contexto

Lo que más se olvida es pausar el cronómetro. Abrir la app para hacerlo es justo el paso que no
ocurre, así que el control tiene que estar en la pantalla de inicio del celular. El API solo es
accesible dentro del tailnet (ADR-0010), exige una sesión de usuario (RLS) y en enero cambia a la
nube. La Fase 3 ya preveía un widget con la tarea activa y Pausar.

## Opciones consideradas

1. **Widget dentro del APK con `react-native-android-widget`.** Pros: usa la sesión que la app ya
   guarda, las mismas RPC y la misma RLS; se escribe en TypeScript y se prueba con jest; sobrevive al
   cambio a la nube. Contras: exige instalar el APK, una dependencia nativa y no tiene cronómetro
   que avance solo (dibuja imágenes).
2. **Widget de un servicio externo que llame al API por HTTPS.** Pros: sin APK. Contras: esos
   widgets no guardan secretos, así que habría que montar un puente en la PC que pause sin login
   (confiando en la identidad de Tailscale) y dejaría de servir al pasar a la nube.
3. **Widget nativo en Kotlin (Glance).** Pros: cronómetro en vivo. Contras: duplica en Kotlin la
   sesión, la renovación del token y las consultas.
4. **`expo-widgets`.** Su soporte de Android llega con versiones de Expo posteriores al SDK 54.

## Decisión

Opción 1. `index.js` registra el manejador antes que las rutas, porque Android puede arrancar
JavaScript solo para atender un toque. Reglas:

- El widget solo llama `pause_task`, `pause_all` y `activate_task` (ADR-0006). No finaliza tareas:
  un toque accidental no debe cerrar trabajo.
- **No guarda tareas en el teléfono** (regla 7): sin red muestra la falla, no datos viejos. Al
  cerrar sesión se borra su contenido.
- Nunca afirma que pausó sin respuesta del servidor: "No pude confirmar la pausa" + Reintentar
  (las tres RPC son idempotentes).
- Con 3 activas, Activar abre la app, que pide la confirmación de la 4ª.
- Cada paso de red se corta a los 8 s: Android da 30 s a la tarea en segundo plano.

## Consecuencias

- Positivas: pausar toma un toque; las horas de más de 4 h y el aviso de las 21:00 se ven sin
  abrir la app.
- Negativas: lo que se active o pause desde otra pantalla tarda hasta 30 min en verse en el widget
  si la app está cerrada (mínimo de Android); "Pausar todas" actúa siempre sobre el estado real del
  servidor. La URL del API va en el APK: cambiarla exige otro build.
- Reversa: quitar el plugin de `app.config.ts`, la dependencia y volver `main` a
  `expo-router/entry`.

## Verificación

```bash
pnpm test -- widget app-config
npx expo prebuild -p android --no-install && ls android/app/src/main/java/com/mindscopeanalytics/*/widget/ActiveTasks.java
```
