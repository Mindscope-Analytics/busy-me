import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsDesktop } from '@/theme/responsive';
import { colors } from '@/theme/tokens';

export interface ScreenShellProps {
  children: ReactNode;
  /** Contenido fijo fuera del scroll (FAB). */
  overlay?: ReactNode;
  testID?: string;
  /** Ancho máximo del contenido en escritorio (1180 por defecto; formularios 640). */
  maxWidth?: number;
  contentStyle?: StyleProp<ViewStyle>;
  scroll?: boolean;
}

/**
 * Marco de pantalla: en celular, padding 20/16 bajo la barra de estado; en escritorio,
 * padding 28/32 y ancho máximo. Fondo #F5F7FA.
 */
export function ScreenShell({ children, overlay, testID, maxWidth = 1180, contentStyle, scroll = true }: ScreenShellProps) {
  const insets = useSafeAreaInsets();
  const desktop = useIsDesktop();
  const content = [styles.content, desktop ? styles.contentDesktop : { paddingTop: 20 + insets.top }, { maxWidth }, contentStyle];
  return (
    <View style={styles.screen} testID={testID}>
      {scroll ? (
        <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={content}>{children}</View>
      )}
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 96, gap: 16 },
  contentDesktop: { paddingTop: 28, paddingHorizontal: 32, paddingBottom: 40, gap: 28 },
});
