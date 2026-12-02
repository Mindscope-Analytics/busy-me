import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/theme/tokens';

export interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Etiqueta accesible (lo que anuncia el lector). */
  label: string;
  disabled?: boolean;
  testID?: string;
}

/** Interruptor accesible (role switch, aria-checked). Pista 44×26, perilla 20. */
export function Switch({ value, onValueChange, label, disabled, testID }: SwitchProps) {
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      testID={testID}
      hitSlop={{ top: 9, bottom: 9, left: 4, right: 4 }}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      style={[styles.track, value && styles.trackOn, disabled && styles.disabled]}
    >
      <View style={[styles.thumb, value && styles.thumbOn]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.borderDashed, justifyContent: 'center' },
  trackOn: { backgroundColor: colors.cerulean },
  thumb: { position: 'absolute', left: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  thumbOn: { left: 21 },
  disabled: { opacity: 0.5 },
});
