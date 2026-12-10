import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ToastHost } from '@/components/ToastHost';
import { useAuth } from '@/hooks/useAuth';
import { BoardProvider } from '@/hooks/useBoard';
import { colors } from '@/theme/tokens';

/**
 * Grupo autenticado: gate de sesión + BoardProvider para TODAS las rutas que usan useBoard
 * (pestañas, task/new y task/[id]). Una sola instancia → una sola suscripción Realtime.
 * Sin sesión → login (OTP por correo). task/new se presenta como hoja sobre el tablero
 * (modal transparente); el detalle lleva su propio encabezado.
 */
export default function AppLayout() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <View style={styles.center} testID="loading">
        <ActivityIndicator color={colors.cerulean} />
      </View>
    );
  }
  if (!user) return <Redirect href="/auth/login" />;
  return (
    <BoardProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" options={{ title: 'Ahora' }} />
        <Stack.Screen name="task/new" options={{ presentation: 'transparentModal', animation: 'fade', title: 'Nueva tarea', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Tarea' }} />
      </Stack>
      <ToastHost />
    </BoardProvider>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background } });
