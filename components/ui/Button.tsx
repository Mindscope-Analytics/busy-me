import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, radius } from '@/theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'tint' | 'success' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ícono (lucide) a la izquierda del texto. */
  icon?: ReactNode;
  /** Sobre fondo navy: secondary se vuelve contorno claro y ghost texto blanco. */
  onDark?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const HEIGHT: Record<ButtonSize, number> = { sm: 34, md: 40, lg: 50 };

/**
 * Botón del sistema. La altura visual sigue la referencia (34/40/50) y el área táctil nunca baja
 * de 44 px gracias a hitSlop. Siempre con rol y etiqueta accesibles.
 */
export function Button({ label, onPress, variant = 'secondary', size = 'md', icon, onDark, disabled, testID, style }: ButtonProps) {
  const height = HEIGHT[size];
  const slop = Math.max(0, (44 - height) / 2);
  const dark = onDark && (variant === 'secondary' || variant === 'ghost');
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      hitSlop={{ top: slop, bottom: slop }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.base,
        { height, borderRadius: size === 'lg' ? radius.lg : radius.sm, paddingHorizontal: size === 'sm' ? 10 : size === 'md' ? 14 : 20 },
        styles[variant],
        dark && variant === 'secondary' && styles.secondaryDark,
        dark && variant === 'ghost' && styles.ghostDark,
        pressed && variant === 'primary' && { backgroundColor: colors.ceruleanHover },
        pressed && variant !== 'primary' && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.label, { fontSize: size === 'lg' ? 15 : size === 'md' ? 14 : 13 }, styles[`${variant}Text`], dark && styles.darkText]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: 'transparent' },
  label: { fontFamily: fonts.textMedium, color: colors.text },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },

  primary: { backgroundColor: colors.cerulean, borderColor: colors.cerulean },
  primaryText: { color: colors.white, fontFamily: fonts.textSemiBold },
  secondary: { backgroundColor: colors.surface, borderColor: colors.border },
  secondaryText: { color: colors.text },
  secondaryDark: { backgroundColor: 'transparent', borderColor: colors.navyBorder },
  ghost: { backgroundColor: 'transparent' },
  ghostText: { color: colors.text },
  ghostDark: { backgroundColor: 'transparent' },
  tint: { backgroundColor: colors.ceruleanTint, borderColor: colors.ceruleanTint },
  tintText: { color: colors.ceruleanHover, fontFamily: fonts.textSemiBold },
  success: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  successText: { color: colors.white },
  danger: { backgroundColor: colors.overdue, borderColor: colors.overdue },
  dangerText: { color: colors.white },
  darkText: { color: colors.onNavy },
});
