import { X } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { Button, DatePicker, IconButton, Input, TimePicker } from '@/components/ui';
import { isLongEntry, withStartDate, type DraftEntry } from '@/lib/pastWork';
import { addDays, formatHm } from '@/lib/time';
import { colors, fonts } from '@/theme/tokens';

export interface TimeRangeFieldsProps {
  value: DraftEntry;
  onChange: (next: DraftEntry) => void;
  /** Último día elegible (hoy). */
  maxDate: string;
  /** Segundos que dura el tramo (si es válido) para "Xh Ym". */
  seconds?: number;
  /** Botón para quitar el tramo (formulario "Ya la hice"). */
  onRemove?: () => void;
  withNote?: boolean;
  testID: string;
}

/**
 * Un tramo con pickers (P-013): fecha + hora de inicio + hora de fin, todo en America/Mexico_City.
 * Por defecto el tramo termina el mismo día y "Termina el día" está oculto; "Termina otro día" lo
 * muestra (tramo nocturno, p. ej. 23:00 → 01:00) y "Mismo día" lo quita. También aparece al editar
 * un tramo guardado que cruza la medianoche. Cambiar la fecha de inicio mueve el fin con ella
 * (withStartDate, P-017). Un tramo de más de 12 h lleva aviso junto a la duración.
 */
export function TimeRangeFields({ value, onChange, maxDate, seconds, onRemove, withNote, testID }: TimeRangeFieldsProps) {
  const long = isLongEntry(value);
  return (
    <View style={styles.block} testID={testID}>
      <View style={styles.row}>
        <View style={styles.date}>
          <DatePicker label="Fecha" value={value.date} onChange={(d) => onChange(d ? withStartDate(value, d) : value)} max={maxDate} variant="field" testID={`${testID}-date`} />
        </View>
        <View style={styles.time}>
          <Text style={styles.label}>Inicio</Text>
          <TimePicker label="Hora de inicio" value={value.start} onChange={(t) => onChange({ ...value, start: t })} testID={`${testID}-start`} />
        </View>
        <View style={styles.time}>
          <Text style={styles.label}>Fin</Text>
          <TimePicker label="Hora de fin" value={value.end} onChange={(t) => onChange({ ...value, end: t })} testID={`${testID}-end`} />
        </View>
        {onRemove ? <IconButton icon={X} label="Quitar tramo" variant="ghost" size={36} onPress={onRemove} style={styles.remove} testID={`${testID}-remove`} /> : null}
      </View>
      {value.endDate ? (
        <View style={styles.row}>
          <View style={styles.date}>
            <DatePicker label="Termina el día" value={value.endDate} onChange={(d) => onChange({ ...value, endDate: d ?? undefined })} max={maxDate} variant="field" testID={`${testID}-end-date`} />
          </View>
          <Button label="Mismo día" variant="ghost" size="sm" onPress={() => onChange({ ...value, endDate: undefined })} testID={`${testID}-same-day`} />
        </View>
      ) : (
        <Button label="Termina otro día" variant="ghost" size="sm" style={styles.selfStart} onPress={() => onChange({ ...value, endDate: addDays(value.date, 1) })} testID={`${testID}-next-day`} />
      )}
      {withNote ? <Input value={value.note ?? ''} onChangeText={(v) => onChange({ ...value, note: v })} placeholder="Nota (opcional)" maxLength={500} accessibilityLabel="Nota del tramo" testID={`${testID}-note`} /> : null}
      {seconds !== undefined ? (
        <Text style={styles.duration} testID={`${testID}-duration`}>
          {seconds > 0 ? formatHm(seconds) : 'Revisa las horas'}
        </Text>
      ) : null}
      {long ? (
        <Text style={styles.warn} accessibilityRole="alert" testID={`${testID}-long`}>
          Más de 12 h seguidas: revisa la fecha de fin.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  // En celular (≈326 px útiles) la fecha baja a su propia línea en vez de truncarse.
  date: { flexGrow: 1, flexBasis: 240, flexDirection: 'row' },
  time: { gap: 6 },
  label: { fontFamily: fonts.textSemiBold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  remove: { marginBottom: 4 },
  selfStart: { alignSelf: 'flex-start' },
  duration: { fontFamily: fonts.mono, fontSize: 13, color: colors.textSecondary },
  warn: { fontFamily: fonts.textMedium, fontSize: 13, color: colors.overdue },
});
