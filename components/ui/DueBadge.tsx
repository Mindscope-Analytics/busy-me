import { StyleSheet, Text, View } from 'react-native';
import { dueLabel, dueTone } from '@/lib/time';
import { colors, fonts } from '@/theme/tokens';

export interface DueBadgeProps {
  /** Días hasta el vencimiento (negativo = vencida); null = sin fecha. */
  days: number | null;
  /** Sobre navy: sin fondo, texto ámbar. */
  onDark?: boolean;
  testID?: string;
}

/** "Vencida hace 1 d" (rojo), "Vence mañana" (ámbar) o "vence en 4 d" (gris). Sin fecha: nada. */
export function DueBadge({ days, onDark, testID = 'due' }: DueBadgeProps) {
  if (days === null) return null;
  const tone = dueTone(days);
  const raw = dueLabel(days);
  const label = tone === 'ok' ? raw : raw.charAt(0).toUpperCase() + raw.slice(1);
  if (tone === 'ok' || onDark) {
    return (
      <Text style={[styles.plain, onDark && (tone === 'ok' ? styles.plainDark : styles.plainDarkWarn)]} testID={testID} accessibilityRole="text">
        {label}
      </Text>
    );
  }
  return (
    <View style={[styles.badge, tone === 'overdue' ? styles.overdue : styles.soon]} testID={testID} accessibilityRole="text">
      <Text style={[styles.text, tone === 'overdue' ? styles.overdueText : styles.soonText]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  plain: { fontFamily: fonts.text, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  plainDark: { color: colors.onNavySecondary },
  plainDarkWarn: { color: colors.soonOnNavy },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, alignSelf: 'flex-start' },
  overdue: { backgroundColor: colors.overdueBg },
  soon: { backgroundColor: colors.soonBg },
  text: { fontFamily: fonts.textMedium, fontSize: 12, lineHeight: 16 },
  overdueText: { color: colors.overdue },
  soonText: { color: colors.soon },
});
