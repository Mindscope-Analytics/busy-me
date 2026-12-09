import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, DatePicker, Sheet, TimePicker } from '@/components/ui';
import { confirmAsync } from '@/lib/confirm';
import { defaultTimerEnd, entryFromIso, longEntryQuestion, momentToDate, validateTimerEnd, type DraftMoment } from '@/lib/pastWork';
import { formatBusinessDateTime, formatHm, toBusinessDate } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface FixTimerSheetProps {
  /** Tarea activa cuyo cronómetro se corrige; null = hoja cerrada. */
  task: BoardTask | null;
  now: Date;
  onClose: () => void;
  /** Pausa el cronómetro y deja el tramo terminando en `end`. Devuelve false si falló. */
  onSave: (task: BoardTask, end: Date) => Promise<boolean>;
}

/**
 * Cronómetro olvidado (P-018): elige a qué hora terminó de verdad el tramo abierto. Al guardar, el
 * cronómetro se pausa por RPC y el tramo recién cerrado se recorta a esa hora (q.cutTimerAt): el
 * cliente nunca edita un tramo abierto (ADR-0006). Misma guarda que la edición de tramos: más de
 * 12 h pide confirmación.
 */
export function FixTimerSheet({ task, now, onClose, onSave }: FixTimerSheetProps) {
  const since = task?.active_since ?? null;
  const [end, setEnd] = useState<DraftMoment>({ date: toBusinessDate(now), time: '00:00' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Al abrir (o si cambia el tramo): fin propuesto = una hora después del inicio.
  useEffect(() => {
    if (since) setEnd(defaultTimerEnd(since, new Date()));
    setErr('');
    setBusy(false);
  }, [task?.id, since]);

  if (!task || !since) return null;
  const endAt = momentToDate(end);
  const seconds = endAt ? Math.floor((endAt.getTime() - new Date(since).getTime()) / 1000) : 0;
  const question = endAt && seconds > 0 ? longEntryQuestion([entryFromIso(since, endAt.toISOString())]) : null;

  async function save() {
    if (!task || !since || busy) return;
    const problem = validateTimerEnd(since, end, new Date());
    if (problem) return setErr(problem);
    if (question && !(await confirmAsync('Tramo muy largo', question, 'Sí, guardar'))) return;
    setErr('');
    setBusy(true);
    const ok = await onSave(task, momentToDate(end)!);
    setBusy(false);
    if (ok) onClose();
    else setErr('No se pudo guardar. Inténtalo de nuevo.');
  }

  return (
    <Sheet
      visible
      title="¿A qué hora terminaste?"
      onClose={onClose}
      testID="fix-timer-sheet"
      footer={<Button label={busy ? 'Guardando…' : 'Guardar y pausar'} variant="primary" size="lg" disabled={busy} onPress={() => void save()} testID="fix-timer-save" />}
    >
      <View style={styles.block}>
        <Text style={type.body} numberOfLines={2}>
          {task.title}
        </Text>
        <Text style={type.caption} testID="fix-timer-start">
          Cronómetro abierto desde {formatBusinessDateTime(new Date(since))} (hora de la Ciudad de México).
        </Text>
      </View>
      <View style={styles.block}>
        <View style={styles.row}>
          <DatePicker label="Fecha de fin" value={end.date} onChange={(d) => setEnd({ ...end, date: d ?? end.date })} max={toBusinessDate(now)} variant="field" testID="fix-timer-date" />
          <TimePicker label="Hora de fin" value={end.time} onChange={(t) => setEnd({ ...end, time: t })} testID="fix-timer-time" />
        </View>
        <Text style={styles.duration} testID="fix-timer-duration">
          {seconds > 0 ? `El tramo queda en ${formatHm(seconds)}` : 'Revisa la fecha y la hora'}
        </Text>
        {question ? (
          <Text style={styles.warn} testID="fix-timer-long">
            Más de 12 h seguidas: revisa la fecha de fin.
          </Text>
        ) : null}
        {err ? (
          <Text style={styles.warn} accessibilityRole="alert" testID="fix-timer-error">
            {err}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  duration: { fontFamily: fonts.mono, fontSize: 13, color: colors.textSecondary },
  warn: { fontFamily: fonts.textMedium, fontSize: 13, color: colors.overdue },
});
