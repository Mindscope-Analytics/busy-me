import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, shadow } from '@/theme/tokens';

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
  /** Color del texto cuando está seleccionada (p. ej. rojo para "Alta"). */
  color?: string;
}

export interface SegmentedControlProps<T extends string | number> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Nombre del grupo para accesibilidad. */
  label: string;
  testID?: string;
}

/** Control segmentado (prioridad): pista gris, opción activa blanca con sombra. */
export function SegmentedControl<T extends string | number>({ options, value, onChange, label, testID }: SegmentedControlProps<T>) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: selected, selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            testID={testID ? `${testID}-${o.value}` : undefined}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected, selected && o.color ? { color: o.color } : null]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: colors.surface, ...shadow.segment },
  text: { fontFamily: fonts.text, fontSize: 13, color: colors.textSecondary },
  textSelected: { fontFamily: fonts.textSemiBold, color: colors.text },
});
