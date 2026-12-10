import { router } from 'expo-router';
import { Plus, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ClientFields } from '@/components/ClientFields';
import { QuickDaysSheet } from '@/components/QuickDaysSheet';
import { TimeRangeFields } from '@/components/TimeRangeFields';
import { AreaChip, Button, Card, DatePicker, FieldLabel, IconButton, Input, SegmentedControl, Select, SettingRow, SheetFrame, Switch, TimePicker } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { confirmAsync } from '@/lib/confirm';
import { needsParallelConfirm } from '@/lib/board';
import { defaultEntry, defaultStartMoment, earlierStartSeconds, entrySeconds, entryToIso, lastEndMoment, LONG_ENTRY_SECONDS, longEntryQuestion, longStartQuestion, momentToDate, nextEntry, totalSeconds, validateEarlierStart, validatePastWork, type DraftEntry, type DraftMoment } from '@/lib/pastWork';
import * as q from '@/lib/queries';
import { quickDayEntries, quickDaysTotalSeconds, quickEntryClock, validateQuickDays, type QuickDay } from '@/lib/quickDays';
import { addDays, formatHm, formatWeekdayDate, nextFriday, toBusinessDate } from '@/lib/time';
import type { Priority } from '@/lib/types';
import { AREA_PALETTE, colors, fonts, radius } from '@/theme/tokens';

const PRIORITIES = [
  { value: 1 as Priority, label: 'Alta', color: colors.overdue },
  { value: 2 as Priority, label: 'Media' },
  { value: 3 as Priority, label: 'Baja' },
];
type Mode = 'todo' | 'done';
const MODES = [
  { value: 'todo' as Mode, label: 'Por hacer' },
  { value: 'done' as Mode, label: 'Ya la hice' },
];

/**
 * Alta de tarea en una hoja (inferior en celular, diálogo en escritorio). "Por hacer": nace en
 * "Por iniciar"; con el interruptor pasa a Pendientes sin cronómetro (P-010); con "Empezó antes"
 * (P-019) nace Activa con el cronómetro corriendo desde la fecha y hora indicadas. "Ya la hice"
 * (P-013): uno o más tramos pasados y fecha de término; queda en Completadas vía
 * register_past_task, o con "Sigue abierta" (P-017) en Pendientes con su tiempo acumulado.
 * Un tramo de más de 12 h pide confirmación. Fechas y horas con pickers, siempre en
 * America/Mexico_City.
 */
export default function NewTaskScreen() {
  const { tasks, catalogs, refresh, setNotice } = useBoard();
  const now = useNow(60_000);
  const today = toBusinessDate(now);

  const [mode, setMode] = useState<Mode>('todo');
  const [title, setTitle] = useState('');
  const [areaId, setAreaId] = useState<string | null>(catalogs.areas[0]?.id ?? null);
  const [requesterId, setRequesterId] = useState<string | null>(null);
  const [workTypeId, setWorkTypeId] = useState<string | null>(null);
  // Campos comerciales (P-019): solo si el área los usa. El cliente es del usuario, no del área.
  const [clientId, setClientId] = useState<string | null>(null);
  const [opportunity, setOpportunity] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>(2);
  const [startNow, setStartNow] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // "Empezó antes": el inicio propuesto sigue a "ahora" (redondeado a 5 min hacia abajo) hasta que se edita.
  const [startedEarlier, setStartedEarlier] = useState(false);
  const [earlier, setEarlier] = useState<DraftMoment | null>(null);
  const earlierShown = earlier ?? defaultStartMoment(now);
  const earlierSeconds = earlierStartSeconds(earlierShown, now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newArea, setNewArea] = useState<{ name: string; color: string; track: boolean } | null>(null);

  // "Ya la hice": tramos y término (por defecto sigue al fin del último tramo hasta que se edita).
  const [entries, setEntries] = useState<DraftEntry[]>(() => [defaultEntry(new Date())]);
  const [completed, setCompleted] = useState<DraftMoment | null>(null);
  // "Agregar días": duración por día, sin horas. Con días, los tramos con horas son opcionales.
  const [quickDays, setQuickDays] = useState<QuickDay[]>([]);
  const [addingDays, setAddingDays] = useState(false);
  const lastQuick = quickDayEntries(quickDays, new Date())
    .map(quickEntryClock)
    .map((c) => ({ date: c.date, time: c.end }))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .pop();
  const lastManual = lastEndMoment(entries);
  const lastEnd = lastManual && lastQuick ? (`${lastManual.date} ${lastManual.time}` >= `${lastQuick.date} ${lastQuick.time}` ? lastManual : lastQuick) : (lastManual ?? lastQuick);
  const completedShown = completed ?? lastEnd ?? { date: today, time: '18:00' };

  // Si la hoja se abre antes de que lleguen los catálogos, toma la primera área al llegar.
  useEffect(() => {
    if (areaId === null && catalogs.areas[0]) setAreaId(catalogs.areas[0].id);
  }, [areaId, catalogs.areas]);
  const area = useMemo(() => catalogs.areas.find((a) => a.id === areaId), [catalogs.areas, areaId]);
  const requesters = useMemo(() => catalogs.requesters.filter((r) => r.area_id === areaId), [catalogs.requesters, areaId]);
  const workTypes = useMemo(() => catalogs.workTypes.filter((w) => w.area_id === areaId), [catalogs.workTypes, areaId]);

  function pickArea(id: string) {
    setAreaId(id);
    setRequesterId(null);
    setWorkTypeId(null);
  }

  // Guarda contra reentrada: Enter dos veces antes de que `busy` se pinte lanzaría dos inserts.
  const inFlight = useRef(false);
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      await refresh();
      return r;
    } catch (e) {
      setError(q.errorMessage(e));
      return undefined;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function saveArea() {
    if (!newArea) return;
    const created = await run(() => q.createArea({ name: newArea.name, color: newArea.color, track_by_type: newArea.track }));
    if (created) {
      pickArea(created.id);
      setNewArea(null);
    }
  }
  const createRequester = async (name: string) => (areaId ? (await run(() => q.createRequester(areaId, name)))?.id ?? null : null);
  const createWorkType = async (name: string) => (areaId ? (await run(() => q.createWorkType(areaId, name)))?.id ?? null : null);
  const createClient = async (name: string) => (await run(() => q.createClient(name)))?.id ?? null;

  async function save() {
    if (!areaId) return setError('Elige o crea un área.');
    const base = {
      title,
      area_id: areaId,
      requester_id: requesterId,
      work_type_id: area?.track_by_type ? workTypeId : null,
      project_id: null,
      due_date: due,
      priority,
      notes: null,
      client_id: area?.uses_commercial_fields ? clientId : null,
      opportunity: area?.uses_commercial_fields ? opportunity : null,
    };
    if (mode === 'done') {
      const at = new Date();
      // Sin tramos con horas solo se puede guardar si hay días ("Agregar días").
      const problem = entries.length > 0 || quickDays.length === 0 ? validatePastWork(entries, leaveOpen ? null : completedShown, at) : null;
      if (problem) return setError(problem);
      const quickProblem = quickDays.length > 0 ? validateQuickDays(quickDays, at) : null;
      if (quickProblem) return setError(quickProblem);
      const question = longEntryQuestion(entries);
      if (question && !(await confirmAsync('Tramo muy largo', question, 'Sí, guardar'))) return;
      const iso = [...entries.map(entryToIso).filter((e): e is NonNullable<typeof e> => e !== null), ...quickDayEntries(quickDays, at)];
      const completedAt = leaveOpen ? null : (momentToDate(completedShown)?.toISOString() ?? null);
      const created = await run(() => q.registerPastTask({ ...base, entries: iso, completed_at: completedAt, leave_open: leaveOpen }));
      if (created) router.back();
      return;
    }
    if (startedEarlier) {
      // Título y demás campos antes de preguntar nada: una confirmación seguida de "Escribe un título" confunde.
      const parsed = q.newTaskSchema.safeParse(base);
      if (!parsed.success) return setError(q.errorMessage(parsed.error));
      const at = new Date();
      const problem = validateEarlierStart(earlierShown, at);
      if (problem) return setError(problem);
      const question = longStartQuestion(earlierShown, at);
      if (question && !(await confirmAsync('Empezó hace más de 12 h', question, 'Sí, guardar'))) return;
      const activeTotal = tasks.filter((t) => t.status === 'started' && t.is_active).length;
      if (needsParallelConfirm(activeTotal) && !(await confirmAsync('Varias tareas a la vez', `Ya tienes ${activeTotal} activas. ¿Activar también esta? El tiempo se repartirá entre todas.`, 'Activar'))) return;
      const startedAt = momentToDate(earlierShown)?.toISOString();
      if (!startedAt) return setError('Revisa la fecha y la hora de inicio.');
      const created = await run(() => q.createStartedTask(base, startedAt));
      if (created) router.back();
      return;
    }
    const created = await run(() => q.createTask(base, startNow));
    if (created) {
      if (created.startError) setNotice(created.startError);
      router.back();
    }
  }

  const quick = [
    { label: 'Hoy', value: today },
    { label: 'Mañana', value: addDays(today, 1) },
    { label: 'Viernes', value: nextFriday(today) },
  ];
  const dueIsQuick = quick.some((d) => d.value === due);
  const toggleDue = (v: string) => setDue((cur) => (cur === v ? null : v));
  const total = totalSeconds(entries) + quickDaysTotalSeconds(quickDays);
  const saveLabel = busy ? 'Guardando…' : mode === 'done' ? (leaveOpen ? 'Guardar y dejar abierta' : 'Guardar en Completadas') : startedEarlier ? 'Guardar y activar' : startNow ? 'Guardar e iniciar' : 'Guardar en Por iniciar';

  return (
    <View style={styles.backdrop}>
      <SheetFrame
        title="Nueva tarea"
        onClose={() => router.back()}
        testID="new-task-form"
        footer={
          <View style={styles.footer}>
            {error ? (
              <Text style={styles.error} accessibilityRole="alert" testID="form-error">
                {error}
              </Text>
            ) : null}
            <Button label={saveLabel} variant="primary" size="lg" onPress={() => void save()} disabled={busy} testID="save-task" />
          </View>
        }
      >
        <SegmentedControl options={MODES} value={mode} onChange={setMode} label="Tipo de registro" testID="mode" />

        <View style={styles.field}>
          <FieldLabel>Título</FieldLabel>
          <Input testID="title" placeholder="¿Qué hay que hacer?" value={title} onChangeText={setTitle} autoFocus maxLength={200} onSubmitEditing={() => void save()} accessibilityLabel="Título" />
        </View>

        <View style={styles.field}>
          <FieldLabel>Área</FieldLabel>
          <View style={styles.wrap}>
            {catalogs.areas.map((a) => (
              <AreaChip key={a.id} name={a.name} color={a.color} shape="rounded" selected={a.id === areaId} onPress={() => pickArea(a.id)} testID={`area-${a.name}`} />
            ))}
            <IconButton icon={Plus} label="Nueva área" variant="dashed" size={36} onPress={() => setNewArea({ name: '', color: AREA_PALETTE[catalogs.areas.length % AREA_PALETTE.length], track: false })} testID="new-area" />
          </View>
          {newArea ? (
            <Card padding={12} style={styles.inline} testID="new-area-form">
              <Input placeholder="Nombre del área" value={newArea.name} onChangeText={(v) => setNewArea({ ...newArea, name: v })} maxLength={60} accessibilityLabel="Nombre del área" testID="new-area-name" />
              <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Color del área">
                {AREA_PALETTE.map((c, i) => (
                  <Pressable key={c} onPress={() => setNewArea({ ...newArea, color: c })} accessibilityRole="radio" accessibilityLabel={`Color ${i + 1}`} accessibilityState={{ checked: newArea.color === c }} hitSlop={6} style={[styles.swatch, newArea.color === c && styles.swatchSelected]}>
                    <View style={[styles.swatchDot, { backgroundColor: c }]} />
                  </Pressable>
                ))}
              </View>
              <SettingRow title="Clasificar por tipo de trabajo" nativeID="new-area-track" control={<Switch value={newArea.track} onValueChange={(v) => setNewArea({ ...newArea, track: v })} label="Clasificar por tipo de trabajo" />} />
              <View style={styles.actions}>
                <Button label="Cancelar" variant="ghost" onPress={() => setNewArea(null)} />
                <Button label="Guardar área" variant="primary" onPress={() => void saveArea()} disabled={busy} testID="save-area" />
              </View>
            </Card>
          ) : null}
        </View>

        {areaId ? (
          <View style={styles.twoCols}>
            <Select label="Solicitante" value={requesterId} options={requesters} onChange={setRequesterId} noneLabel="Nadie" onCreate={createRequester} createPlaceholder="Nombre del solicitante" testID="requester" />
            {area?.track_by_type ? <Select label="Tipo de trabajo" value={workTypeId} options={workTypes} onChange={setWorkTypeId} noneLabel="Sin tipo" onCreate={createWorkType} createPlaceholder="Nombre del tipo" testID="work-type" /> : null}
          </View>
        ) : null}

        {area?.uses_commercial_fields ? (
          <>
            <ClientFields clients={catalogs.clients} clientId={clientId} onChange={setClientId} onCreate={createClient} onTypeChange={(id, t) => void run(() => q.updateClient(id, { client_type: t }))} />
            <View style={styles.field}>
              <FieldLabel>Salesforce</FieldLabel>
              <Input testID="opportunity" placeholder="Nombre de la oportunidad (opcional)" value={opportunity} onChangeText={setOpportunity} maxLength={200} accessibilityLabel="Salesforce: nombre de la oportunidad" />
            </View>
          </>
        ) : null}

        {mode === 'done' ? (
          <View style={styles.field} testID="past-work">
            <FieldLabel>Tramos trabajados</FieldLabel>
            {entries.map((e, i) => (
              <Card key={i} padding={12} style={styles.entryCard}>
                <TimeRangeFields
                  value={e}
                  maxDate={today}
                  seconds={entrySeconds(e)}
                  onChange={(next) => setEntries((cur) => cur.map((x, j) => (j === i ? next : x)))}
                  onRemove={entries.length > 1 || quickDays.length > 0 ? () => setEntries((cur) => cur.filter((_, j) => j !== i)) : undefined}
                  testID={`entry-${i}`}
                />
              </Card>
            ))}
            <View style={styles.rowBetween}>
              <View style={styles.wrap}>
                <Button label="+ Agregar tramo" variant="tint" size="sm" onPress={() => setEntries((cur) => [...cur, cur.length > 0 ? nextEntry(cur[cur.length - 1]) : defaultEntry(new Date())])} testID="add-entry" />
                <Button label="+ Agregar días" variant="tint" size="sm" onPress={() => setAddingDays(true)} testID="add-days" />
              </View>
              <Text style={styles.total} testID="past-total">
                Total {formatHm(total)}
              </Text>
            </View>
            {quickDays.length > 0 ? (
              <View style={styles.wrap} testID="quick-days-list">
                {quickDays.map((d) => (
                  <View key={d.day} style={styles.dayChip} testID={`quick-chip-${d.day}`}>
                    <Text style={styles.dayChipText}>
                      {formatWeekdayDate(d.day)} · {formatHm(d.minutes * 60)}
                    </Text>
                    <IconButton icon={X} label={`Quitar ${formatWeekdayDate(d.day)}`} variant="ghost" size={36} onPress={() => setQuickDays((cur) => cur.filter((x) => x.day !== d.day))} testID={`quick-chip-${d.day}-remove`} />
                  </View>
                ))}
              </View>
            ) : null}
            <QuickDaysSheet
              visible={addingDays}
              onClose={() => setAddingDays(false)}
              onSave={(days) => {
                // Un día que ya estaba toma la duración nueva.
                setQuickDays((cur) => [...cur.filter((c) => !days.some((d) => d.day === c.day)), ...days].sort((a, b) => a.day.localeCompare(b.day)));
                return true;
              }}
            />
            <SettingRow title="Sigue abierta" description="Queda en Pendientes con este tiempo, lista para Activar." nativeID="leave-open-label" control={<Switch value={leaveOpen} onValueChange={setLeaveOpen} label="Sigue abierta" testID="leave-open" />} />
            {!leaveOpen ? (
              <>
                <FieldLabel>Fecha de término</FieldLabel>
                <View style={styles.wrap}>
                  <DatePicker label="Fecha de término" value={completedShown.date} onChange={(d) => setCompleted({ ...completedShown, date: d ?? completedShown.date })} max={today} variant="field" testID="completed-date" />
                  <TimePicker label="Hora de término" value={completedShown.time} onChange={(t) => setCompleted({ ...completedShown, time: t })} testID="completed-time" />
                </View>
              </>
            ) : null}
          </View>
        ) : null}

        <View style={styles.field}>
          <FieldLabel>Vence</FieldLabel>
          <View style={styles.wrap}>
            {quick.map((d) => (
              <Pressable key={d.label} onPress={() => toggleDue(d.value)} accessibilityRole="button" accessibilityLabel={d.label} accessibilityState={{ selected: due === d.value }} style={[styles.dateChip, due === d.value && styles.dateChipSelected]} testID={`due-${d.label}`}>
                <Text style={[styles.dateChipText, due === d.value && styles.dateChipTextSelected]}>{d.label}</Text>
              </Pressable>
            ))}
            <DatePicker label="Fecha de vencimiento" value={dueIsQuick ? null : due} onChange={setDue} clearable today={today} variant="chip" testID="due-pick" />
          </View>
        </View>

        <View style={styles.field}>
          <FieldLabel>Prioridad</FieldLabel>
          <SegmentedControl options={PRIORITIES} value={priority} onChange={setPriority} label="Prioridad" testID="priority" />
        </View>

        {mode === 'todo' && !startedEarlier ? <SettingRow title="Iniciar al guardar" description="Pasa a Pendientes. No arranca el cronómetro." nativeID="start-now-label" control={<Switch value={startNow} onValueChange={setStartNow} label="Iniciar al guardar" testID="start-now" />} /> : null}
        {mode === 'todo' ? <SettingRow title="Empezó antes" description="Nace Activa, con el cronómetro corriendo desde la hora que indiques." nativeID="started-earlier-label" control={<Switch value={startedEarlier} onValueChange={setStartedEarlier} label="Empezó antes" testID="started-earlier" />} /> : null}
        {mode === 'todo' && startedEarlier ? (
          <View style={styles.field} testID="earlier-start">
            <FieldLabel>Empezó el</FieldLabel>
            <View style={styles.wrapEnd}>
              <DatePicker label="Fecha de inicio" value={earlierShown.date} onChange={(d) => setEarlier({ ...earlierShown, date: d ?? earlierShown.date })} max={today} today={today} variant="field" testID="earlier-date" />
              <TimePicker label="Hora de inicio" value={earlierShown.time} onChange={(t) => setEarlier({ ...earlierShown, time: t })} testID="earlier-time" />
            </View>
            <Text style={styles.total} testID="earlier-elapsed">
              {validateEarlierStart(earlierShown, now) ? 'El inicio no puede estar en el futuro' : `Lleva ${formatHm(earlierSeconds)}`}
            </Text>
            {earlierSeconds > LONG_ENTRY_SECONDS ? (
              <Text style={styles.warn} accessibilityRole="alert" testID="earlier-long">
                Empezó hace más de 12 h: revisa la fecha de inicio.
              </Text>
            ) : null}
          </View>
        ) : null}
      </SheetFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,27,45,0.55)' },
  field: { gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  wrapEnd: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  twoCols: { flexDirection: 'row', gap: 10 },
  inline: { gap: 10, marginTop: 4 },
  entryCard: { gap: 8, borderRadius: radius.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.navy },
  swatchDot: { width: 20, height: 20, borderRadius: 10 },
  dateChip: { height: 34, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateChipSelected: { backgroundColor: colors.navy, borderColor: colors.navy },
  dateChipText: { fontFamily: fonts.text, fontSize: 13, color: colors.text },
  dateChipTextSelected: { color: colors.onNavy, fontFamily: fonts.textMedium },
  total: { fontFamily: fonts.mono, fontSize: 13, color: colors.text },
  footer: { gap: 8 },
  warn: { fontFamily: fonts.textMedium, fontSize: 13, color: colors.overdue },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
  dayChip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dayChipText: { fontFamily: fonts.text, fontSize: 13, color: colors.text },
});
