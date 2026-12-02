import { Tabs } from 'expo-router';
import { CircleCheck, SlidersHorizontal, Timer } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Sidebar } from '@/components/Sidebar';
import { useIsDesktop } from '@/theme/responsive';
import { colors, fonts } from '@/theme/tokens';

/**
 * Pestañas del tablero. Celular: tab bar inferior con íconos (Ahora · Completadas · Ajustes).
 * Escritorio (≥ 1024 px): barra lateral navy y tab bar oculta. El gate de sesión y el
 * BoardProvider están en app/(app)/_layout.tsx.
 */
export default function TabsLayout() {
  const desktop = useIsDesktop();
  return (
    <View style={styles.row}>
      {desktop ? <Sidebar /> : null}
      <View style={styles.main}>
        <Tabs
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: colors.background },
            tabBarActiveTintColor: colors.cerulean,
            tabBarInactiveTintColor: colors.textSecondary,
            tabBarLabelStyle: { fontFamily: fonts.textMedium, fontSize: 11 },
            tabBarStyle: desktop ? { display: 'none' } : styles.tabBar,
            tabBarItemStyle: { paddingVertical: 6 },
          }}
        >
          <Tabs.Screen name="index" options={{ title: 'Ahora', tabBarIcon: ({ color }) => <Timer size={22} color={color} strokeWidth={2} /> }} />
          <Tabs.Screen name="done" options={{ title: 'Completadas', tabBarIcon: ({ color }) => <CircleCheck size={22} color={color} strokeWidth={2} /> }} />
          <Tabs.Screen name="settings" options={{ title: 'Ajustes', tabBarIcon: ({ color }) => <SlidersHorizontal size={22} color={color} strokeWidth={2} /> }} />
        </Tabs>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  main: { flex: 1, minWidth: 0 },
  tabBar: { height: 72, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
