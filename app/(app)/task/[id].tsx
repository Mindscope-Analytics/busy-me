import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ClientFields } from '@/components/ClientFields';
import { QuickDaysSheet } from '@/components/QuickDaysSheet';
import { ScreenShell } from '@/components/ScreenShell';
import { TimeRangeFields } from '@/components/TimeRangeFields';
import { AreaChip, Button, Card, DatePicker, Empty, FieldLabel, IconButton, Input, SectionHeader, SegmentedControl, Select, TimePicker } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { displayedClockSeconds } from '@/lib/board';
import { confirmAsync } from '@/lib/confirm';
import { defaultEntry, entryFromIso, entrySeconds, entryToIso, longEntryQuestion, momentToDate, validatePastWork, validateTaskTimes, type DraftEntry, type DraftMoment } from '@/lib/pastWork';
import * as q from '@/lib/queries';
import { quickDayEntries } from '@/lib/quickDays';
import { deleteTaskMessage } from '@/lib/taskText';
import { formatBusinessDateTime, formatBusinessTime, formatHm, formatHms, formatWeekdayDate, secondsSince, toBusinessDate } from '@/lib/time';
import type { Priority, TimeEntry } from '@/lib/types';
import { colors, fonts, radius, type } from '@/theme/tokens';

const PRIORITIES = [
  { value: 1 as Priority, label: 'Alta', color: colors.overdue },
  { value: 2 as Priority, label: 'Media' },
  { value: 3 as Priority, label: 'Baja' },
];

/** Detalle de tarea: edición de campos, inicio/término (tareas completadas) y tramos cerrados, con pickers (P-013). */
export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const { tasks, catalogs, act, refresh } = useBoard();
  const task = useMemo(() => tasks.find((t) => t.id === id), [tasks, id]);

  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [addingDays, setAddingDays] = useState(false);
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
        <View style={styles.wrap}>
          <DatePicker label="Vence" value={task.due_date} onChange={(d) => void run(() => q.updateTask(task.id, { due_date: d }))} clearable variant="field" placeholder="Sin fecha" testID="due" />
        </View>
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
        {area?.uses_commercial_fields ? (
          <>
            <ClientFields
              clients={catalogs.clients}
              clientId={task.client_id ?? null}
              onChange={(v) => void run(() => q.updateTask(task.id, { client_id: v }))}
              onCreate={async (name) => {
                // El alta refresca el catálogo; el selector asigna después el id creado con onChange.
                let created: string | null = null;
                await run(async () => {
                  created = (await q.createClient(name)).id;
                });
                return created;
              }}
              onTypeChange={(clientId, t) => void run(() => q.updateClient(clientId, { client_type: t }))}
            />
            <Field label="Salesforce" value={task.opportunity ?? ''} placeholder="Nombre de la oportunidad (opcional)" onSave={(v) => run(() => q.updateTask(task.id, { opportunity: v }))} testID="detail-opportunity" />
          </>
        ) : null}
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
          {task.status === 'done' && task.started_at && task.completed_at ? (
            <TaskTimes startedAt={task.started_at} completedAt={task.completed_at} today={toBusinessDate(now)} onSave={(times) => run(() => q.updateTaskTimes(task.id, times))} />
          ) : null}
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
        <Button label="Agregar días" variant="tint" size="sm" style={styles.selfStart} onPress={() => setAddingDays(true)} testID="add-days" />
        <QuickDaysSheet visible={addingDays} onClose={() => setAddingDays(false)} onSave={(days) => run(() => q.insertDurationEntries(task.id, quickDayEntries(days, new Date())))} />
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
            if (await confirmAsync('Borrar tarea', deleteTaskMessage(task.total_clock_seconds), 'Borrar')) {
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
function Field({ label, value, onSave, multiline, placeholder, testID }: { label: string; value: string; onSave: (v: string) => Promise<boolean>; multiline?: boolean; placeholder?: string; testID?: string }) {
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
      <Input value={draft} onChangeText={setDraft} multiline={multiline} placeholder={placeholder} onBlur={save} onSubmitEditing={save} blurOnSubmit={!multiline} accessibilityLabel={label} testID={testID} />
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
  const [draft, setDraft] = useState<DraftEntry>(() => entryFromIso(entry.started_at, entry.ended_at ?? entry.started_at, entry.note));
  const [err, setErr] = useState('');
  useEffect(() => {
    setDraft(entryFromIso(entry.started_at, entry.ended_at ?? entry.started_at, entry.note));
  }, [entry]);
  const seconds = open ? secondsSince(entry.started_at, now) : (entry.duration_seconds ?? 0);
  const draftSeconds = entrySeconds(draft);

  async function save() {
    const problem = validatePastWork([draft], null, now);
    if (problem) return setErr(problem);
    const r = entryToIso(draft);
    if (!r) return setErr('Revisa la fecha y las horas del tramo.');
    // Misma guarda que el formulario "Ya la hice" (P-017): más de 12 h pide confirmación.
    const question = longEntryQuestion([draft]);
    if (question && !(await confirmAsync('Tramo muy largo', question, 'Sí, guardar'))) return;
    setErr('');
    await onSave(r);
  }

  // Tramo "duración" (Agregar días): no tiene horas reales; se muestra el día y cuánto fue.
  if (entry.duration_only && !open) {
    return (
      <Card padding={12} style={styles.entry} testID="time-entry">
        <View style={styles.entryHeader}>
          <Text style={[type.monoSm, styles.entryClock]} testID="entry-duration-only">
            Duración {formatHm(seconds)}
          </Text>
          <Button label="Borrar" variant="ghost" size="sm" onPress={() => void onDelete()} testID="entry-delete" />
        </View>
        <Text style={type.caption}>{formatWeekdayDate(toBusinessDate(new Date(entry.started_at)))} · sin horas</Text>
      </Card>
    );
  }

  return (
    <Card padding={12} style={[styles.entry, open && styles.entryOpen]} testID="time-entry">
      <View style={styles.entryHeader}>
        <Text style={[type.monoSm, styles.entryClock]}>
          {open ? `En curso · ${formatHms(seconds)}` : `Reloj ${formatHm(seconds)}`}
          {!open && allocated !== undefined ? ` · Asignado ${formatHm(allocated)}` : ''}
        </Text>
        {!open ? <Button label="Borrar" variant="ghost" size="sm" onPress={() => void onDelete()} testID="entry-delete" /> : null}
      </View>
      {open ? (
        <Text style={type.caption}>Inicio {formatBusinessDateTime(new Date(entry.started_at))}</Text>
      ) : (
        <>
          <TimeRangeFields value={draft} onChange={setDraft} maxDate={toBusinessDate(now)} seconds={draftSeconds} withNote testID={`entry-${entry.id}`} />
          {err ? <Text style={styles.error}>{err}</Text> : null}
          <Button label="Guardar tramo" variant="secondary" size="sm" style={styles.selfStart} onPress={() => void save()} testID="entry-save" />
        </>
      )}
    </Card>
  );
}

function ManualEntry({ now, onAdd }: { now: Date; onAdd: (started_at: string, ended_at: string, note: string | null) => Promise<boolean> }) {
  const [draft, setDraft] = useState<DraftEntry | null>(null);
  const [err, setErr] = useState('');

  async function add() {
    if (!draft) return;
    const problem = validatePastWork([draft], null, now);
    if (problem) return setErr(problem);
    const r = entryToIso(draft);
    if (!r) return setErr('Revisa la fecha y las horas del tramo.');
    const question = longEntryQuestion([draft]);
    if (question && !(await confirmAsync('Tramo muy largo', question, 'Sí, guardar'))) return;
    setErr('');
    if (await onAdd(r.started_at, r.ended_at, r.note)) setDraft(null);
  }
  if (!draft) return <Button label="Agregar tramo manual" variant="tint" size="sm" style={styles.selfStart} onPress={() => setDraft(defaultEntry(now))} testID="add-entry" />;
  return (
    <Card padding={12} style={styles.entry} testID="manual-entry">
      <TimeRangeFields value={draft} onChange={setDraft} maxDate={toBusinessDate(now)} withNote testID="entry-new" />
      {err ? <Text style={styles.error}>{err}</Text> : null}
      <View style={styles.wrap}>
        <Button label="Agregar" variant="primary" onPress={() => void add()} testID="entry-add" />
        <Button label="Cancelar" variant="ghost" onPress={() => setDraft(null)} />
      </View>
    </Card>
  );
}

/** Inicio y término de una tarea completada, editables con pickers; se guardan por update_task_times. */
function TaskTimes({ startedAt, completedAt, today, onSave }: { startedAt: string; completedAt: string; today: string; onSave: (t: { started_at: string; completed_at: string }) => Promise<boolean> }) {
  const toMoment = (iso: string): DraftMoment => ({ date: toBusinessDate(new Date(iso)), time: formatBusinessTime(new Date(iso)) });
  const [start, setStart] = useState<DraftMoment>(() => toMoment(startedAt));
  const [end, setEnd] = useState<DraftMoment>(() => toMoment(completedAt));
  const [err, setErr] = useState('');
  useEffect(() => setStart(toMoment(startedAt)), [startedAt]);
  useEffect(() => setEnd(toMoment(completedAt)), [completedAt]);
  const dirty = start.date !== toMoment(startedAt).date || start.time !== toMoment(startedAt).time || end.date !== toMoment(completedAt).date || end.time !== toMoment(completedAt).time;

  async function save() {
    // Mismas reglas que update_task_times en la base (inicio ≤ término, nada en el futuro).
    const problem = validateTaskTimes(start, end, new Date());
    if (problem) return setErr(problem);
    const s = momentToDate(start)!;
    const e = momentToDate(end)!;
    setErr('');
    await onSave({ started_at: s.toISOString(), completed_at: e.toISOString() });
  }
  return (
    <View style={styles.field} testID="task-times">
      <View style={styles.wrap}>
        <View style={styles.field}>
          <FieldLabel>Inicio</FieldLabel>
          <View style={styles.wrap}>
            <DatePicker label="Fecha de inicio" value={start.date} onChange={(d) => setStart({ ...start, date: d ?? start.date })} max={today} variant="field" testID="started-date" />
            <TimePicker label="Hora de inicio" value={start.time} onChange={(t) => setStart({ ...start, time: t })} testID="started-time" />
          </View>
        </View>
        <View style={styles.field}>
          <FieldLabel>Término</FieldLabel>
          <View style={styles.wrap}>
            <DatePicker label="Fecha de término" value={end.date} onChange={(d) => setEnd({ ...end, date: d ?? end.date })} max={today} variant="field" testID="completed-date" />
            <TimePicker label="Hora de término" value={end.time} onChange={(t) => setEnd({ ...end, time: t })} testID="completed-time" />
          </View>
        </View>
      </View>
      {err ? <Text style={styles.error}>{err}</Text> : null}
      {dirty ? <Button label="Guardar fechas" variant="secondary" size="sm" style={styles.selfStart} onPress={() => void save()} testID="save-times" /> : null}
    </View>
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
