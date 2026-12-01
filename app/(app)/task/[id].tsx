import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScreenShell } from '@/components/ScreenShell';
import { AreaChip, Button, Card, Empty, FieldLabel, IconButton, Input, SectionHeader, SegmentedControl, Select } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { displayedClockSeconds } from '@/lib/board';
import { confirmAsync } from '@/lib/confirm';
import * as q from '@/lib/queries';
import { formatBusinessDateTime, formatHm, formatHms, parseBusinessDateTime, secondsSince } from '@/lib/time';
import type { Priority, TimeEntry } from '@/lib/types';
import { colors, fonts, radius, type } from '@/theme/tokens';

const PRIORITIES = [
  { value: 1 as Priority, label: 'Alta', color: colors.overdue },
  { value: 2 as Priority, label: 'Media' },
  { value: 3 as Priority, label: 'Baja' },
];

/** Detalle de tarea: edición de campos y lista de tramos editable (los cerrados). */
export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const { tasks, catalogs, act, refresh } = useBoard();
  const task = useMemo(() => tasks.find((t) => t.id === id), [tasks, id]);

  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [allocated, setAllocated] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState('');

  const loadEntries = useCallback(async () => {
    if (!id) return;
    try {
      const [e, a] = await Promise.all([q.fetchTimeEntries(id), q.fetchAllocated(id)]);
      setEntries(e);
      const m = new Map<string, number>();
      for (const row of a) m.set(row.time_entry_id, (m.get(row.time_entry_id) ?? 0) + row.allocated_seconds);
      setAllocated(m);
    } catch (err) {
      setError(q.errorMessage(err));
    }
  }, [id]);

  // tasks cambia con cada evento Realtime (tramos incluidos): recarga la lista con él.
  useEffect(() => {
    void loadEntries();
  }, [loadEntries, tasks]);

  // Tras una acción basta con refresh(): el efecto de arriba recarga los tramos al cambiar `tasks`.
  async function run(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
      await refresh();
      return true;
    } catch (err) {
      setError(q.errorMessage(err));
      return false;
    }
  }

  const header = (
    <View style={styles.header}>
      <IconButton icon={ChevronLeft} label="Volver" variant="secondary" size={36} onPress={() => router.back()} testID="back" />
      <Text style={type.h2} accessibilityRole="header">
        Tarea
      </Text>
    </View>
  );

  if (!task) {
    return (
      <ScreenShell maxWidth={640}>
        {header}
        <Empty text="La tarea ya no existe." />
      </ScreenShell>
    );
  }

  const area = catalogs.areas.find((a) => a.id === task.area_id);
  const requesters = catalogs.requesters.filter((r) => r.area_id === task.area_id);
  const workTypes = catalogs.workTypes.filter((w) => w.area_id === task.area_id);
  const clock = displayedClockSeconds(task, now);
  const status = task.status === 'backlog' ? 'por iniciar' : task.status === 'started' ? (task.is_active ? 'activa' : 'pendiente') : task.status === 'done' ? 'completada' : 'cancelada';

  return (
    <ScreenShell maxWidth={640} testID="task-detail">
      {header}

      <Card padding={14} style={styles.card}>
        <Field label="Título" value={task.title} onSave={(v) => run(() => q.updateTask(task.id, { title: v }))} testID="detail-title" />
        <Field label="Notas" value={task.notes ?? ''} multiline onSave={(v) => run(() => q.updateTask(task.id, { notes: v.trim() === '' ? null : v }))} />
        <Field label="Vence (AAAA-MM-DD, vacío = sin fecha)" value={task.due_date ?? ''} onSave={(v) => run(() => q.updateTask(task.id, { due_date: v.trim() === '' ? null : v.trim() }))} />
        <View style={styles.field}>
          <FieldLabel>Prioridad</FieldLabel>
          <SegmentedControl options={PRIORITIES} value={task.priority} onChange={(p) => void run(() => q.updateTask(task.id, { priority: p }))} label="Prioridad" testID="priority" />
        </View>
        <View style={styles.field}>
          <FieldLabel>Área</FieldLabel>
          <View style={styles.wrap}>
            {catalogs.areas.map((a) => (
              <AreaChip key={a.id} name={a.name} color={a.color} shape="rounded" selected={a.id === task.area_id} onPress={() => void run(() => q.updateTask(task.id, { area_id: a.id, requester_id: null, work_type_id: null }))} />
            ))}
          </View>
        </View>
        <View style={styles.twoCols}>
          <Select label="Solicitante" value={task.requester_id} options={requesters} onChange={(v) => void run(() => q.updateTask(task.id, { requester_id: v }))} noneLabel="Nadie" testID="requester" />
          {area?.track_by_type ? <Select label="Tipo de trabajo" value={task.work_type_id} options={workTypes} onChange={(v) => void run(() => q.updateTask(task.id, { work_type_id: v }))} noneLabel="Sin tipo" testID="work-type" /> : null}
        </View>
      </Card>

      <View style={styles.section}>
        <SectionHeader title="Tiempo" />
        <Card tone={task.is_active ? 'navy' : 'surface'} padding={14} style={styles.card}>
          <View style={styles.timeRow}>
            <View style={styles.grow}>
              <Text style={[type.monoLg, { color: task.is_active ? colors.tealOnNavy : colors.text }]} testID="totals">
                Reloj {task.is_active ? formatHms(clock) : formatHm(clock)} · Asignado {formatHm(task.total_allocated_seconds)}
              </Text>
              <Text style={[type.caption, task.is_active && styles.onNavy]} testID="task-status">
                Estado: {status}
              </Text>
            </View>
          </View>
          <View style={styles.wrap}>
            {task.status === 'done' ? (
              <Button label="Reabrir" variant="tint" onPress={() => void act(() => q.reopenTask(task.id))} />
            ) : (
              <>
                {task.is_active ? (
                  <Button label="Pausar" variant="secondary" onDark onPress={() => void act(() => q.pauseTask(task.id))} />
                ) : (
                  <Button label="Activar" variant="tint" onPress={() => void act(() => q.activateTask(task.id))} />
                )}
                <Button label="Finalizar" variant="success" onPress={() => void act(() => q.completeTask(task.id))} />
              </>
            )}
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Tramos" count={entries.length} />
        <Text style={type.caption}>Hora de la Ciudad de México. Los tramos en curso se editan después de pausarlos.</Text>
        {entries.map((e) => (
          <EntryRow
            key={e.id}
            entry={e}
            now={now}
            allocated={allocated.get(e.id)}
            onSave={(patch) => run(() => q.updateTimeEntry(e.id, patch))}
            onDelete={async () => {
              if (await confirmAsync('Borrar tramo', 'Se borra el tiempo registrado en este tramo.', 'Borrar')) await run(() => q.deleteTimeEntry(e.id));
            }}
          />
        ))}
        <ManualEntry now={now} onAdd={(started_at, ended_at, note) => run(() => q.insertManualEntry({ task_id: task.id, started_at, ended_at, note }))} />
      </View>

      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Peligro" />
        <Button
          label="Borrar tarea"
          variant="danger"
          size="sm"
          style={styles.selfStart}
          onPress={async () => {
            if (await confirmAsync('Borrar tarea', `Se borra "${task.title}" y todos sus tramos.`, 'Borrar')) {
              if (await run(() => q.deleteTask(task.id))) router.back();
            }
          }}
          testID="delete-task"
        />
      </View>
    </ScreenShell>
  );
}

/** Campo de texto con guardado al salir / Enter. */
function Field({ label, value, onSave, multiline, testID }: { label: string; value: string; onSave: (v: string) => Promise<boolean>; multiline?: boolean; testID?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  // Enter dispara onSubmitEditing y luego onBlur en el mismo render: se guarda una sola vez.
  const lastSaved = useRef(value);
  useEffect(() => {
    lastSaved.current = value;
  }, [value]);
  function save() {
    if (draft === lastSaved.current) return;
    lastSaved.current = draft;
    void onSave(draft);
  }
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <Input value={draft} onChangeText={setDraft} multiline={multiline} onBlur={save} onSubmitEditing={save} blurOnSubmit={!multiline} accessibilityLabel={label} testID={testID} />
    </View>
  );
}

function EntryRow({
  entry,
  now,
  allocated,
  onSave,
  onDelete,
}: {
  entry: TimeEntry;
  now: Date;
  allocated?: number;
  onSave: (patch: { started_at: string; ended_at: string; note: string | null }) => Promise<boolean>;
  onDelete: () => Promise<void>;
}) {
  const open = entry.ended_at === null;
  const [start, setStart] = useState(formatBusinessDateTime(new Date(entry.started_at)));
  const [end, setEnd] = useState(entry.ended_at ? formatBusinessDateTime(new Date(entry.ended_at)) : '');
  const [note, setNote] = useState(entry.note ?? '');
  const [err, setErr] = useState('');
  useEffect(() => {
    setStart(formatBusinessDateTime(new Date(entry.started_at)));
    setEnd(entry.ended_at ? formatBusinessDateTime(new Date(entry.ended_at)) : '');
    setNote(entry.note ?? '');
  }, [entry]);
  const seconds = open ? secondsSince(entry.started_at, now) : (entry.duration_seconds ?? 0);

  async function save() {
    const s = parseBusinessDateTime(start);
    const e = parseBusinessDateTime(end);
    if (!s || !e) return setErr('Formato: AAAA-MM-DD HH:mm');
    if (e <= s) return setErr('El fin debe ser posterior al inicio.');
    setErr('');
    await onSave({ started_at: s.toISOString(), ended_at: e.toISOString(), note: note.trim() === '' ? null : note.trim() });
  }

  return (
    <Card padding={12} style={[styles.entry, open && styles.entryOpen]} testID="time-entry">
      <View style={styles.entryHeader}>
        <Text style={[type.monoSm, styles.entryClock]}>
          {open ? `En curso · ${formatHms(seconds)}` : `Reloj ${formatHm(seconds)}`}
          {!open && allocated !== undefined ? ` · Asignado ${formatHm(allocated)}` : ''}
        </Text>
        {!open ? <Button label="Borrar" variant="ghost" size="sm" onPress={() => void onDelete()} /> : null}
      </View>
      {open ? (
        <Text style={type.caption}>Inicio {start}</Text>
      ) : (
        <>
          <View style={styles.wrap}>
            <Input style={styles.half} value={start} onChangeText={setStart} placeholder="Inicio AAAA-MM-DD HH:mm" autoCapitalize="none" accessibilityLabel="Inicio del tramo" />
            <Input style={styles.half} value={end} onChangeText={setEnd} placeholder="Fin AAAA-MM-DD HH:mm" autoCapitalize="none" accessibilityLabel="Fin del tramo" />
          </View>
          <Input value={note} onChangeText={setNote} placeholder="Nota (opcional)" maxLength={500} accessibilityLabel="Nota del tramo" />
          {err ? <Text style={styles.error}>{err}</Text> : null}
          <Button label="Guardar tramo" variant="secondary" size="sm" style={styles.selfStart} onPress={() => void save()} />
        </>
      )}
    </Card>
  );
}

function ManualEntry({ now, onAdd }: { now: Date; onAdd: (started_at: string, ended_at: string, note: string | null) => Promise<boolean> }) {
  const [openForm, setOpenForm] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  function begin() {
    const e = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
    setEnd(formatBusinessDateTime(e));
    setStart(formatBusinessDateTime(new Date(e.getTime() - 3_600_000)));
    setOpenForm(true);
  }
  async function add() {
    const s = parseBusinessDateTime(start);
    const e = parseBusinessDateTime(end);
    if (!s || !e) return setErr('Formato: AAAA-MM-DD HH:mm');
    if (e <= s) return setErr('El fin debe ser posterior al inicio.');
    setErr('');
    if (await onAdd(s.toISOString(), e.toISOString(), note.trim() === '' ? null : note.trim())) {
      setOpenForm(false);
      setNote('');
    }
  }
  if (!openForm) return <Button label="Agregar tramo manual" variant="tint" size="sm" style={styles.selfStart} onPress={begin} testID="add-entry" />;
  return (
    <Card padding={12} style={styles.entry} testID="manual-entry">
      <View style={styles.wrap}>
        <Input style={styles.half} value={start} onChangeText={setStart} placeholder="Inicio AAAA-MM-DD HH:mm" autoCapitalize="none" accessibilityLabel="Inicio del tramo" testID="entry-start" />
        <Input style={styles.half} value={end} onChangeText={setEnd} placeholder="Fin AAAA-MM-DD HH:mm" autoCapitalize="none" accessibilityLabel="Fin del tramo" testID="entry-end" />
      </View>
      <Input value={note} onChangeText={setNote} placeholder="Nota (opcional)" maxLength={500} accessibilityLabel="Nota del tramo" testID="entry-note" />
      {err ? <Text style={styles.error}>{err}</Text> : null}
      <View style={styles.wrap}>
        <Button label="Agregar" variant="primary" onPress={() => void add()} testID="entry-add" />
        <Button label="Cancelar" variant="ghost" onPress={() => setOpenForm(false)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { gap: 14 },
  section: { gap: 8 },
  field: { gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  twoCols: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
  half: { flexGrow: 1, flexBasis: 180 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  onNavy: { color: colors.onNavySecondary },
  entry: { gap: 8, borderRadius: radius.md },
  entryOpen: { borderColor: colors.cerulean, backgroundColor: colors.ceruleanTint },
  entryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  entryClock: { color: colors.text },
  selfStart: { alignSelf: 'flex-start' },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
