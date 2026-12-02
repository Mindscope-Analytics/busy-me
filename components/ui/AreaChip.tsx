import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@/theme/tokens';

export interface AreaChipProps {
  name: string;
  /** Color del área; se muestra solo como punto. Sin color = chip neutro ("Todas"). */
  color?: string;
  selected?: boolean;
  onPress?: () => void;
  /** pill: filtro (alto 32, redondo). rounded: formulario (alto 36, radio 10). */
  shape?: 'pill' | 'rounded';
  testID?: string;
}

/** Chip de área: punto de color + nombre completo (nunca se trunca). Seleccionado = navy con texto blanco. */
export function AreaChip({ name, color, selected, onPress, shape = 'pill', testID }: AreaChipProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      testID={testID}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.base,
        shape === 'pill' ? styles.pill : styles.rounded,
        selected ? styles.selected : styles.idle,
        pressed && styles.pressed,
      ]}
    >
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.text, selected && styles.textSelected]}>{name}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, maxWidth: '100%' },
  pill: { minHeight: 32, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill },
  rounded: { minHeight: 36, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm },
  idle: { backgroundColor: colors.surface, borderColor: colors.border },
  selected: { backgroundColor: colors.navy, borderColor: colors.navy },
  pressed: { opacity: 0.8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { fontFamily: fonts.text, fontSize: 13, lineHeight: 18, color: colors.text, flexShrink: 1 },
  textSelected: { fontFamily: fonts.textMedium, color: colors.onNavy },
});
