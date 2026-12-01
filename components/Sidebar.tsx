import { router, usePathname } from 'expo-router';
import { Timer } from 'lucide-react-native';
import { Fragment, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Dot } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { openCountByArea } from '@/lib/board';
import { colors, fonts, radius, tintForDark } from '@/theme/tokens';

type Route = '/' | '/done' | '/settings';
const NAV: { route: Route; label: string }[] = [
  { route: '/', label: 'Ahora' },
  { route: '/done', label: 'Completadas' },
  { route: '/settings', label: 'Ajustes' },
];

/** Barra lateral navy de escritorio (≥ 1024 px): navegación con conteo de activas y áreas que filtran. */
export function Sidebar() {
  const pathname = usePathname();
  const { tasks, catalogs, areaFilter, setAreaFilter } = useBoard();
  const activeCount = useMemo(() => tasks.filter((t) => t.status === 'started' && t.is_active).length, [tasks]);
  const counts = useMemo(() => openCountByArea(tasks), [tasks]);
  const current = pathname === '/' ? '/' : pathname.startsWith('/done') ? '/done' : pathname.startsWith('/settings') ? '/settings' : null;

  const navItem = (item: { route: Route; label: string }) => {
    const selected = current === item.route;
    return (
      <Pressable
        key={item.route}
        onPress={() => router.navigate(item.route)}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected }}
        testID={`nav-${item.label}`}
        style={({ pressed }) => [styles.item, selected && styles.itemSelected, pressed && styles.pressed]}
      >
        <Text style={[styles.itemText, selected && styles.itemTextSelected]}>{item.label}</Text>
        {item.route === '/' && activeCount > 0 ? (
          <Text style={styles.badge} testID="sidebar-active-count">
            {activeCount} {activeCount === 1 ? 'activa' : 'activas'}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.aside} accessibilityRole="menu" testID="sidebar">
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Timer size={16} color={colors.white} strokeWidth={2.2} />
        </View>
        <Text style={styles.brandText}>Busy Me</Text>
      </View>

      {/* Orden de la referencia: Ahora · Completadas · Métricas (pronto) · Ajustes */}
      <View style={styles.nav} accessibilityRole="tablist" accessibilityLabel="Principal">
        {NAV.map((item, i) => (
          <Fragment key={item.route}>
            {i === NAV.length - 1 ? (
              <View style={styles.item} accessibilityState={{ disabled: true }}>
                <Text style={styles.itemText}>Métricas</Text>
                <Text style={styles.soon}>pronto</Text>
              </View>
            ) : null}
            {navItem(item)}
          </Fragment>
        ))}
      </View>

      {catalogs.areas.length > 0 ? (
        <View style={styles.areas}>
          <Text style={styles.areasTitle}>Áreas</Text>
          {catalogs.areas.map((a) => {
            const selected = areaFilter === a.id;
            return (
              <Pressable
                key={a.id}
                onPress={() => setAreaFilter(selected ? null : a.id)}
                accessibilityRole="button"
                accessibilityLabel={`Filtrar por ${a.name}`}
                accessibilityState={{ selected }}
                testID={`sidebar-area-${a.name}`}
                style={({ pressed }) => [styles.area, selected && styles.itemSelected, pressed && styles.pressed]}
              >
                <Dot color={tintForDark(a.color)} size={8} />
                <Text style={styles.areaText} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text style={styles.count}>{counts.get(a.id) ?? 0}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { width: 240, backgroundColor: colors.navy, paddingVertical: 24, paddingHorizontal: 16, gap: 28 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.cerulean, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontFamily: fonts.display, fontSize: 20, color: colors.onNavy },
  nav: { gap: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm },
  itemSelected: { backgroundColor: colors.navyRaised },
  pressed: { opacity: 0.8 },
  itemText: { fontFamily: fonts.text, fontSize: 14, color: colors.onNavyMuted, flex: 1 },
  itemTextSelected: { fontFamily: fonts.textMedium, color: colors.onNavy },
  badge: { fontFamily: fonts.text, fontSize: 12, color: colors.tealOnNavy },
  soon: { fontFamily: fonts.text, fontSize: 11, color: colors.onNavyDim },
  areas: { gap: 2 },
  areasTitle: { fontFamily: fonts.text, fontSize: 11, letterSpacing: 0.88, textTransform: 'uppercase', color: colors.onNavyDim, paddingHorizontal: 12, marginBottom: 4 },
  area: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm },
  areaText: { fontFamily: fonts.text, fontSize: 14, color: colors.onNavy, flex: 1 },
  count: { fontFamily: fonts.text, fontSize: 12, color: colors.onNavyDim },
});
