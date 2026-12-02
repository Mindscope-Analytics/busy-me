import { Clock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/primitives';
import { clockFromParts, clockParts, HOURS, MINUTE_STEPS, normalizeClock } from '@/lib/calendar';
import { colors, fonts, radius } from '@/theme/tokens';

export interface TimePickerProps {
  /** 'HH:mm'. */
  value: string;
  onChange: (hm: string) => void;
  /** Título de la hoja y nombre accesible. */
  label: string;
  disabled?: boolean;
  /** Base de los testID: `${testID}`, `${testID}-hour-<h>`, `-minute-<m>`, `-exact`, `-done`. */
  testID: string;
}

/**
 * Selector de hora HH:mm: horas 0–23 y minutos en pasos de 5, más un campo para escribir el valor
 * exacto. "Listo" confirma. Hoja inferior en celular, diálogo en escritorio.
 */
export function TimePicker({ value, onChange, label, disabled, testID }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [err, setErr] = useState('');
  useEffect(() => setDraft(value), [value, open]);
  const parsed = normalizeClock(draft);
  const parts = parsed ? clockParts(parsed) : null;

  function pick(hour: number, minute: number) {
    setErr('');
    setDraft(clockFromParts(hour, minute));
  }
  function done() {
    const hm = normalizeClock(draft);
    if (!hm) return setErr('Escribe una hora válida (HH:mm).');
    onChange(hm);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open, disabled: !!disabled }}
        testID={testID}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed, disabled && styles.disabled]}
      >
        <Clock size={14} color={colors.textSecondary} strokeWidth={2} />
        <Text style={styles.triggerText}>{value}</Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label} testID={`${testID}-sheet`}>
        <View style={styles.block}>
          <Text style={styles.caption}>Hora</Text>
          <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Hora">
            {HOURS.map((h) => (
              <Pressable
                key={h}
                onPress={() => pick(h, parts?.minute ?? 0)}
                accessibilityRole="radio"
                accessibilityLabel={`${h} horas`}
                accessibilityState={{ checked: parts?.hour === h }}
                testID={`${testID}-hour-${h}`}
                style={[styles.cell, parts?.hour === h && styles.cellSelected]}
              >
                <Text style={[styles.cellText, parts?.hour === h && styles.cellTextSelected]}>{String(h).padStart(2, '0')}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.block}>
          <Text style={styles.caption}>Minutos</Text>
          <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Minutos">
            {MINUTE_STEPS.map((m) => (
              <Pressable
                key={m}
                onPress={() => pick(parts?.hour ?? 9, m)}
                accessibilityRole="radio"
                accessibilityLabel={`${m} minutos`}
                accessibilityState={{ checked: parts?.minute === m }}
                testID={`${testID}-minute-${m}`}
                style={[styles.cell, parts?.minute === m && styles.cellSelected]}
              >
                <Text style={[styles.cellText, parts?.minute === m && styles.cellTextSelected]}>{String(m).padStart(2, '0')}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.block}>
          <Text style={styles.caption}>Exacta</Text>
          <View style={styles.exactRow}>
            <Input
              style={styles.exact}
              value={draft}
              onChangeText={(v) => {
                setErr('');
                setDraft(v);
              }}
              placeholder="HH:mm"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              maxLength={5}
              onSubmitEditing={done}
              accessibilityLabel="Hora exacta (HH:mm)"
              testID={`${testID}-exact`}
            />
            <Button label="Listo" variant="primary" onPress={done} testID={`${testID}-done`} />
          </View>
          {err ? (
            <Text style={styles.error} accessibilityRole="alert">
              {err}
            </Text>
          ) : null}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { height: 44, minWidth: 92, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  triggerText: { fontFamily: fonts.mono, fontSize: 15, color: colors.text },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  block: { gap: 6 },
  caption: { fontFamily: fonts.textSemiBold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: 44, height: 36, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  cellSelected: { backgroundColor: colors.cerulean, borderColor: colors.cerulean },
  cellText: { fontFamily: fonts.mono, fontSize: 14, color: colors.text },
  cellTextSelected: { color: colors.white },
  exactRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  exact: { flex: 1 },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
