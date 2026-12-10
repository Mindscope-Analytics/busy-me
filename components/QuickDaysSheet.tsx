import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { CalendarMonth } from '@/components/ui/DatePicker';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { TimePicker } from '@/components/ui/TimePicker';
import { durationToMinutes, minutesToDuration, QUICK_DAY_DEFAULT_MINUTES, quickDaysTotalSeconds, setDayMinutes, toggleDay, validateQuickDays, type QuickDay } from '@/lib/quickDays';
import { formatHm, formatWeekdayDate, toBusinessDate } from '@/lib/time';
import { colors, fonts } from '@/theme/tokens';

export interface QuickDaysSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Recibe los días ya validados; true = guardado (la hoja se cierra). */
  onSave: (days: QuickDay[]) => Promise<boolean> | boolean;
}

/**
 * "Agregar días" (P-019): se marcan varios días en el calendario y una duración por día (editable
 * día por día), sin horas. testIDs: `quick-days`, `quick-days-calendar-day-<ymd>`,
 * `quick-days-default`, `quick-day-<ymd>`, `quick-day-<ymd>-duration`, `quick-days-total`, `quick-days-save`.
 */
export function QuickDaysSheet({ visible, onClose, onSave }: QuickDaysSheetProps) {
  const [days, setDays] = useState<QuickDay[]>([]);
  const [defaultMinutes, setDefaultMinutes] = useState(QUICK_DAY_DEFAULT_MINUTES);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setDays([]);
    setDefaultMinutes(QUICK_DAY_DEFAULT_MINUTES);
    setErr('');
  }, [visible]);
  const today = toBusinessDate(new Date());

  async function save() {
    const problem = validateQuickDays(days, new Date());
    if (problem) return setErr(problem);
    setErr('');
    setBusy(true);
    try {
      if (await onSave(days)) onClose();
    } finally {
      setBusy(false);
    }
  }

  const count = days.length;
  const label = busy ? 'Guardando…' : count === 0 ? 'Elige al menos un día' : `Agregar ${count} ${count === 1 ? 'día' : 'días'} · ${formatHm(quickDaysTotalSeconds(days))}`;
  return (
    <Sheet visible={visible} onClose={onClose} title="Agregar días" testID="quick-days" footer={<Button label={label} variant="primary" disabled={busy || count === 0} onPress={() => void save()} testID="quick-days-save" />}>
      <Text style={styles.caption}>Marca los días trabajados y cuánto tiempo fue cada uno. Se guardan como duración, sin horas.</Text>
      <CalendarMonth value={null} selectedDays={days.map((d) => d.day)} today={today} max={today} onSelect={(ymd) => setDays((cur) => toggleDay(cur, ymd, defaultMinutes))} testID="quick-days-calendar" />
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Duración por día</Text>
        <TimePicker
          label="Duración por día (horas:minutos)"
          value={minutesToDuration(defaultMinutes)}
          onChange={(hm) => {
            const m = durationToMinutes(hm);
            if (m === null) return;
            setDefaultMinutes(m);
            setDays((cur) => cur.map((d) => ({ ...d, minutes: m })));
          }}
          testID="quick-days-default"
        />
      </View>
      {days.map((d) => (
        <View key={d.day} style={styles.row} testID={`quick-day-${d.day}`}>
          <Text style={styles.dayLabel}>{formatWeekdayDate(d.day)}</Text>
          <TimePicker
            label={`Duración del ${formatWeekdayDate(d.day)} (horas:minutos)`}
            value={minutesToDuration(d.minutes)}
            onChange={(hm) => {
              const m = durationToMinutes(hm);
              if (m !== null) setDays((cur) => setDayMinutes(cur, d.day, m));
            }}
            testID={`quick-day-${d.day}-duration`}
          />
          <IconButton icon={X} label={`Quitar ${formatWeekdayDate(d.day)}`} variant="ghost" size={36} onPress={() => setDays((cur) => cur.filter((x) => x.day !== d.day))} testID={`quick-day-${d.day}-remove`} />
        </View>
      ))}
      {count > 0 ? (
        <Text style={styles.total} testID="quick-days-total">
          Total {formatHm(quickDaysTotalSeconds(days))}
        </Text>
      ) : null}
      {err ? (
        <Text style={styles.error} accessibilityRole="alert" testID="quick-days-error">
          {err}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  caption: { fontFamily: fonts.text, fontSize: 13, color: colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  rowLabel: { flex: 1, fontFamily: fonts.textSemiBold, fontSize: 14, color: colors.text },
  dayLabel: { flex: 1, fontFamily: fonts.text, fontSize: 14, color: colors.text },
  total: { fontFamily: fonts.mono, fontSize: 13, color: colors.textSecondary, textAlign: 'right' },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
