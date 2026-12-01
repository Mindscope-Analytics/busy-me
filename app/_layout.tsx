import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AuthProvider } from '@/hooks/useAuth';
import { useAppFonts } from '@/theme/fonts';

// Las fuentes (Inter, Space Grotesk, JetBrains Mono) se cargan antes del primer render: el
// splash se mantiene hasta que estén listas (P-011).
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * Raíz: solo AuthProvider. Las rutas autenticadas (tablero, alta y detalle de tarea) viven en el
 * grupo `(app)`, cuyo layout hace el gate de sesión y monta el único BoardProvider (ADR-0007).
 */
export default function RootLayout() {
  const fontsReady = useAppFonts();
  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <AuthProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(app)" />
        <Stack.Screen name="auth/login" />
        <Stack.Screen name="auth/verify" />
      </Stack>
    </AuthProvider>
  );
}
