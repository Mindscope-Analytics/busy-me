import { Flag } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import type { Priority } from '@/lib/types';
import { colors, tintForDark } from '@/theme/tokens';

export interface PriorityFlagProps {
  priority: Priority;
  /** Sobre navy el rojo de vencimiento no se lee: se aclara con tintForDark (mismo helper que los puntos de área). */
  onDark?: boolean;
  size?: number;
}

/**
 * Indicador discreto de prioridad (P-016): bandera roja (token `overdue`) solo para Alta. Media no
 * muestra nada; Baja se atenúa en el texto de la fila (`priorityTextStyle`), no aquí.
 */
export function PriorityFlag({ priority, onDark, size = 12 }: PriorityFlagProps) {
  if (priority !== 1) return null;
  const color = onDark ? tintForDark(colors.overdue, 0.45) : colors.overdue;
  return (
    <View accessibilityRole="image" accessibilityLabel="Prioridad alta" testID="priority-high" style={styles.wrap}>
      <Flag size={size} color={color} fill={color} strokeWidth={2} />
    </View>
  );
}

/** Baja: título en color secundario (atenuado). Alta y Media conservan el color del contexto. */
export function priorityTextStyle(priority: Priority, onDark?: boolean) {
  if (priority !== 3) return null;
  return onDark ? styles.lowDark : styles.low;
}

const styles = StyleSheet.create({
  wrap: { flexShrink: 0, justifyContent: 'center' },
  low: { color: colors.textSecondary },
  lowDark: { color: colors.onNavyMuted },
});
