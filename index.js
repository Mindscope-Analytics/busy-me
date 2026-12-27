// Entrada de la app. El widget de Android se registra antes que las rutas porque Android puede
// arrancar JavaScript solo para atender un toque del widget, sin abrir ninguna pantalla (ADR-0018).
import './lib/widget/register';
import 'expo-router/entry';
