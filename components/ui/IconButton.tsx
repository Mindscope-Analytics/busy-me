import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@/theme/tokens';

export interface IconButtonProps {
  icon: LucideIcon;
  /** Obligatoria: es lo que lee el lector de pantalla (aria-label). */
  label: string;
  onPress: () => void;
  variant?: 'secondary' | 'subtle' | 'ghost' | 'dashed';
  size?: 36 | 40;
  onDark?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Botón solo ícono, cuadrado (36/40) con radio 10; área táctil ≥ 44 px. */
export function IconButton({ icon: Icon, label, onPress, variant = 'secondary', size = 40, onDark, disabled, testID, style }: IconButtonProps) {
  const slop = (44 - size) / 2;
  const color = onDark ? colors.onNavy : variant === 'dashed' ? colors.textSecondary : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size },
        styles[variant],
        onDark && styles.dark,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Icon size={size === 36 ? 16 : 18} color={color} strokeWidth={2} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: 'transparent' },
  secondary: { backgroundColor: colors.surface, borderColor: colors.border },
  subtle: { backgroundColor: colors.surfaceMuted },
  ghost: { backgroundColor: 'transparent' },
  dashed: { backgroundColor: colors.surface, borderColor: colors.borderDashed, borderStyle: 'dashed' },
  dark: { backgroundColor: 'transparent', borderColor: colors.navyBorder },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
