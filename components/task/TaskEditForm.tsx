import { ChevronLeft, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ClientFields } from '@/components/ClientFields';
import { QuickDaysSheet } from '@/components/QuickDaysSheet';
import { ScreenShell } from '@/components/ScreenShell';
import { TimeRangeFields } from '@/components/TimeRangeFields';
import { AreaChip, Button, Card, DatePicker, FieldLabel, IconButton, Input, SectionHeader, SegmentedControl, Select } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { confirmDiscard, useUnsavedGuard } from '@/hooks/useUnsavedGuard';
import { confirmAsync } from '@/lib/confirm';
import { defaultEntry, entrySeconds, entryToIso, nextEntry } from '@/lib/pastWork';
import * as q from '@/lib/queries';
import { quickDayEntries } from '@/lib/quickDays';
import { derivedBounds, draftFromTask, draftSeconds, entryChanges, isDirty, longEditQuestion, newEntryKey, validateEdit, type EditEntry, type EditErrors, type EditRange, type TaskEditDraft } from '@/lib/taskEdit';
import { formatDayTime, formatHm, formatWeekdayDate, toBusinessDate } from '@/lib/time';
import type { BoardTask, Priority, TimeEntry } from '@/lib/types';
import { useIsDesktop } from '@/theme/responsive';
import { colors, fonts, radius, type } from '@/theme/tokens';

const PRIORITIES = [
  { value: 1 as Priority, label: 'Alta', color: colors.overdue },
  { value: 2 as Priority, label: 'Media' },
  { value: 3 as Priority, label: 'Baja' },
];

export interface TaskEditFormProps {
  task: BoardTask;
  /** Tramos de la tarea tal como están guardados (el abierto, si lo hay, no se edita). */
  entries: TimeEntry[];
  /** Se llama al terminar: true = se guardó, false = se canceló. */
  onClose: (saved: boolean) => void;
}

/**
 * Modo edición de una tarea (P-020): un solo formulario con sus datos y sus tramos, y una barra
 * fija con Guardar y Cancelar. Nada se escribe hasta Guardar, que lo manda todo en una RPC
 * atómica (save_task_edit). Inicio y término de la tarea no se editan: salen de los tramos.
 * testIDs: `task-edit`, `edit-entry-<n>` (+ `-date`, `-start`, `-end`, `-note`, `-duration`,
 * `-remove`, `-error`), `add-entry`, `add-days`, `derived-times`, `edit-total`, `unsaved`,
 * `edit-save`, `edit-cancel`, `edit-error`.
 */
export function TaskEditForm({ task, entries, onClose }: TaskEditFormProps) {
  const desktop = useIsDesktop();
  const { catalogs, refresh, showToast } = useBoard();
  // El borrador nace una vez: un refresco por Realtime no pisa lo que se está escribiendo.
  const [initial] = useState<TaskEditDraft>(() => draftFromTask(task, entries));
  const [draft, setDraft] = useState<TaskEditDraft>(initial);
  const [errors, setErrors] = useState<EditErrors | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [addingDays, setAddingDays] = useState(false);
  const inFlight = useRef(false);

  const dirty = useMemo(() => isDirty(initial, draft), [initial, draft]);
  const allowLeave = useUnsavedGuard(dirty);
  const open = entries.find((e) => e.ended_at === null) ?? null;
  const today = toBusinessDate(new Date());

  const area = catalogs.areas.find((a) => a.id === draft.area_id);
  const requesters = catalogs.requesters.filter((r) => r.area_id === draft.area_id);
  const workTypes = catalogs.workTypes.filter((w) => w.area_id === draft.area_id);
  const bounds = derivedBounds(draft, open?.started_at ?? null);
  const single = draft.entries.length === 1 && draft.entries[0].kind === 'range';

  const patch = (p: Partial<TaskEditDraft>) => setDraft((d) => ({ ...d, ...p }));
  const setEntries = (fn: (list: EditEntry[]) => EditEntry[]) => setDraft((d) => ({ ...d, entries: fn(d.entries) }));

  function addEntry() {
    const ranges = draft.entries.filter((e): e is EditRange => e.kind === 'range');
    // Con el cronómetro en curso, el tramo propuesto termina antes de que arrancara.
    const now = open ? new Date(Math.min(Date.now(), new Date(open.started_at).getTime())) : new Date();
    let next = ranges.length > 0 ? nextEntry(ranges[ranges.length - 1].draft) : defaultEntry(now);
    const iso = entryToIso(next);
    if (!iso || new Date(iso.ended_at) > now) next = defaultEntry(now);
    setEntries((list) => [...list, { kind: 'range', key: newEntryKey(), draft: next }]);
  }

  async function close() {
    if (dirty && !(await confirmDiscard())) return;
    allowLeave.current = true;
    onClose(false);
  }

  async function save() {
    if (inFlight.current || !dirty) return;
    const problems = validateEdit(initial, draft, new Date(), open?.started_at ?? null);
    setErrors(problems);
    setError('');
    if (problems) return;
    const question = longEditQuestion(initial, draft);
    if (question && !(await confirmAsync('Tramo muy largo', question, 'Sí, guardar'))) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const changes = entryChanges(initial, draft);
      await q.saveTaskEdit(task.id, {
        title: draft.title,
        area_id: draft.area_id,
        requester_id: draft.requester_id,
        work_type_id: draft.work_type_id,
        priority: draft.priority,
        notes: draft.notes,
        due_date: draft.due_date,
        client_id: draft.client_id,
        opportunity: draft.opportunity,
        entries: changes.entries,
        deleted: changes.deleted,
      });
      await refresh();
      showToast('Guardado');
      allowLeave.current = true;
      onClose(true);
    } catch (e) {
      setError(q.errorMessage(e));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const bar = (
    <View style={[styles.bar, desktop && styles.barDesktop]} testID="edit-bar">
      <View style={[styles.barInner, desktop && styles.barInnerDesktop]}>
        <View style={styles.barStatus}>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert" testID="edit-error">
              {error}
            </Text>
          ) : errors ? (
            <Text style={styles.error} accessibilityRole="alert" testID="edit-error">
              Revisa los campos marcados.
            </Text>
          ) : dirty ? (
            <View style={styles.unsaved} testID="unsaved">
              <View style={styles.unsavedDot} />
              <Text style={styles.unsavedText}>Cambios sin guardar</Text>
            </View>
          ) : (
            <Text style={type.caption}>Sin cambios</Text>
          )}
        </View>
        <Button label="Cancelar" variant="ghost" onPress={() => void close()} testID="edit-cancel" />
        <Button label={saving ? 'Guardando…' : 'Guardar'} variant="primary" disabled={!dirty || saving} onPress={() => void save()} testID="edit-save" />
      </View>
    </View>
  );

  const rangeRow = (e: EditRange, i: number) => (
    <View key={e.key} style={styles.entryBlock}>
      <TimeRangeFields
        value={e.draft}
        onChange={(next) => setEntries((list) => list.map((x) => (x.key === e.key ? { ...e, draft: next } : x)))}
        maxDate={today}
        seconds={entrySeconds(e.draft)}
        onRemove={() => setEntries((list) => list.filter((x) => x.key !== e.key))}
        withNote
        testID={`edit-entry-${i}`}
      />
      {errors?.entries[e.key] ? (
        <Text style={styles.error} accessibilityRole="alert" testID={`edit-entry-${i}-error`}>
          {errors.entries[e.key]}
        </Text>
      ) : null}
    </View>
  );

  return (
    <ScreenShell maxWidth={640} testID="task-edit" overlay={bar}>
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} label="Volver" variant="secondary" size={36} onPress={() => void close()} testID="back" />
        <Text style={type.h2} accessibilityRole="header">
          Editar tarea
        </Text>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Tiempo" />
        <Card padding={14} style={styles.card}>
          <View style={styles.summary}>
            <Text style={type.caption}>Tiempo trabajado</Text>
            <Text style={[type.monoLg, styles.total]} testID="edit-total">
              {formatHm(draftSeconds(draft))}
            </Text>
          </View>
          <Text style={type.caption} testID="derived-times">
            {bounds.first ? `Inicio ${formatDayTime(new Date(bounds.first))}` : 'Sin tramos todavía'}
            {task.status === 'done' && bounds.last ? ` · Término ${formatDayTime(new Date(bounds.last))}` : ''}
            {bounds.first ? '. Se calculan con los tramos.' : ''}
          </Text>
          {open ? (
            <Text style={styles.openNote} testID="edit-open-entry">
              Cronómetro en curso desde {formatDayTime(new Date(open.started_at))}. Para corregirlo, primero pausa la tarea.
            </Text>
          ) : null}

          {single ? (
            rangeRow(draft.entries[0] as EditRange, 0)
          ) : (
            <View style={styles.list} testID="edit-entries">
              {draft.entries.map((e, i) =>
                e.kind === 'range' ? (
                  <View key={e.key} style={styles.entryCard}>
                    {rangeRow(e, i)}
                  </View>
                ) : (
                  <View key={e.key} style={[styles.entryCard, styles.durationRow]} testID={`edit-entry-${i}`}>
                    <View style={styles.grow}>
                      <Text style={[type.monoSm, styles.total]}>Duración {formatHm(Math.floor((new Date(e.ended_at).getTime() - new Date(e.started_at).getTime()) / 1000))}</Text>
                      <Text style={type.caption}>{formatWeekdayDate(toBusinessDate(new Date(e.started_at)))} · sin horas</Text>
                    </View>
                    <IconButton icon={X} label="Quitar tramo" variant="ghost" size={36} onPress={() => setEntries((list) => list.filter((x) => x.key !== e.key))} testID={`edit-entry-${i}-remove`} />
                  </View>
                )
              )}
            </View>
          )}
          <Text style={type.caption}>Hora de la Ciudad de México.</Text>
          <View style={styles.wrap}>
            <Button label="Agregar tramo" variant="tint" size="sm" onPress={addEntry} testID="add-entry" />
            <Button label="Agregar días" variant="tint" size="sm" onPress={() => setAddingDays(true)} testID="add-days" />
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Datos" />
        <Card padding={14} style={styles.card}>
          <View style={styles.field}>
            <FieldLabel>Título</FieldLabel>
            <Input value={draft.title} onChangeText={(v) => patch({ title: v })} maxLength={200} accessibilityLabel="Título" testID="detail-title" />
            {errors?.title ? (
              <Text style={styles.error} accessibilityRole="alert" testID="title-error">
                {errors.title}
              </Text>
            ) : null}
          </View>
          <View style={styles.field}>
            <FieldLabel>Notas</FieldLabel>
            <Input value={draft.notes} onChangeText={(v) => patch({ notes: v })} multiline maxLength={2000} accessibilityLabel="Notas" testID="detail-notes" />
          </View>
          <View style={styles.wrap}>
            <DatePicker label="Vence" value={draft.due_date} onChange={(d) => patch({ due_date: d })} clearable variant="field" placeholder="Sin fecha" testID="due" />
          </View>
          <View style={styles.field}>
            <FieldLabel>Prioridad</FieldLabel>
            <SegmentedControl options={PRIORITIES} value={draft.priority} onChange={(p) => patch({ priority: p })} label="Prioridad" testID="priority" />
          </View>
          <View style={styles.field}>
            <FieldLabel>Área</FieldLabel>
            <View style={styles.wrap}>
              {catalogs.areas.map((a) => (
                <AreaChip key={a.id} name={a.name} color={a.color} shape="rounded" selected={a.id === draft.area_id} onPress={() => a.id !== draft.area_id && patch({ area_id: a.id, requester_id: null, work_type_id: null })} testID={`edit-area-${a.name}`} />
              ))}
            </View>
          </View>
          <View style={styles.twoCols}>
            <Select label="Solicitante" value={draft.requester_id} options={requesters} onChange={(v) => patch({ requester_id: v })} noneLabel="Nadie" testID="requester" />
            {area?.track_by_type ? <Select label="Tipo de trabajo" value={draft.work_type_id} options={workTypes} onChange={(v) => patch({ work_type_id: v })} noneLabel="Sin tipo" testID="work-type" /> : null}
          </View>
          {area?.uses_commercial_fields ? (
            <>
              <ClientFields
                clients={catalogs.clients}
                clientId={draft.client_id}
                onChange={(v) => patch({ client_id: v })}
                onCreate={async (name) => {
                  // El alta y el tipo son del catálogo de clientes, no de la tarea: se guardan al momento.
                  try {
                    const created = await q.createClient(name);
                    await refresh();
                    return created.id;
                  } catch (e) {
                    setError(q.errorMessage(e));
                    return null;
                  }
                }}
                onTypeChange={(clientId, t) => {
                  void q
                    .updateClient(clientId, { client_type: t })
                    .then(refresh)
                    .catch((e) => setError(q.errorMessage(e)));
                }}
              />
              <View style={styles.field}>
                <FieldLabel>Salesforce</FieldLabel>
                <Input value={draft.opportunity} onChangeText={(v) => patch({ opportunity: v })} maxLength={200} placeholder="Nombre de la oportunidad (opcional)" accessibilityLabel="Salesforce" testID="detail-opportunity" />
              </View>
            </>
          ) : null}
        </Card>
      </View>

      <QuickDaysSheet
        visible={addingDays}
        onClose={() => setAddingDays(false)}
        onSave={(days) => {
          const added: EditEntry[] = quickDayEntries(days, new Date()).map((e) => ({ kind: 'duration', key: newEntryKey(), started_at: e.started_at, ended_at: e.ended_at }));
          setEntries((list) => [...list, ...added]);
          return true;
        }}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  section: { gap: 8 },
  card: { gap: 14 },
  field: { gap: 6 },
  list: { gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  twoCols: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  total: { color: colors.text },
  entryBlock: { gap: 6 },
  entryCard: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  openNote: { fontFamily: fonts.textMedium, fontSize: 13, lineHeight: 18, color: colors.text, backgroundColor: colors.ceruleanTint, borderRadius: radius.md, padding: 10 },
  error: { fontFamily: fonts.textMedium, fontSize: 13, lineHeight: 18, color: colors.overdue },
  // Barra fija: hermana del scroll dentro de ScreenShell, así nunca tapa el contenido.
  bar: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 16, paddingVertical: 12 },
  // En escritorio la barra se alinea con la columna del formulario (640 con 32 de margen).
  barDesktop: { paddingHorizontal: 0 },
  barInner: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%', alignSelf: 'center' },
  barInnerDesktop: { maxWidth: 640, paddingHorizontal: 32 },
  barStatus: { flex: 1, minWidth: 0 },
  unsaved: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unsavedDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.soon },
  unsavedText: { fontFamily: fonts.textSemiBold, fontSize: 13, lineHeight: 18, color: colors.soon },
});
