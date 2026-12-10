import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, CircleHelp, Pencil } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenShell } from '@/components/ScreenShell';
import { TaskEditForm } from '@/components/task/TaskEditForm';
import { Button, Card, Dot, Empty, IconButton, SectionHeader } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { displayedClockSeconds } from '@/lib/board';
import { commercialClient, commercialOpportunity } from '@/lib/clients';
import { confirmAsync } from '@/lib/confirm';
import * as q from '@/lib/queries';
import { allocationDiffers, overlapsByTask, type OtherEntry } from '@/lib/taskEdit';
import { deleteTaskMessage } from '@/lib/taskText';
import { formatBusinessTime, formatDayTime, formatHm, formatHms, formatShortDate, formatWeekdayDate, secondsSince, toBusinessDate } from '@/lib/time';
import type { TimeEntry } from '@/lib/types';
import { colors, fonts, radius, type } from '@/theme/tokens';

const PRIORITY_LABEL = { 1: 'Alta', 2: 'Media', 3: 'Baja' } as const;

/**
 * Detalle de tarea (P-020). Por defecto es de lectura: datos, tiempo y tramos. "Editar" (o llegar
 * con ?edit=1 desde Completadas) abre el modo edición: un solo formulario con Guardar y Cancelar
 * (TaskEditForm). El estado y el cronómetro siguen cambiando solo por las RPC (ADR-0006).
 */
export default function TaskDetailScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const now = useNow();
  const { tasks, catalogs, settings, act, refresh } = useBoard();
  const task = useMemo(() => tasks.find((t) => t.id === id), [tasks, id]);
  const fromList = edit === '1';
  const [editing, setEditing] = useState(fromList);

  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [allocated, setAllocated] = useState<Map<string, number>>(new Map());
  const [others, setOthers] = useState<OtherEntry[]>([]);
  const [showHelp, setShowHelp] = useState(false);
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

  const differs = !!task && settings.overlapMode === 'split' && allocationDiffers(task.total_clock_seconds, task.total_allocated_seconds);

  // Solo cuando los dos números difieren: con qué tareas coincidió en el tiempo.
  useEffect(() => {
    const timed = (entries ?? []).filter((e) => !e.duration_only);
    if (!id || !differs || timed.length === 0) {
      setOthers([]);
      return;
    }
    const from = timed.reduce((min, e) => (e.started_at < min ? e.started_at : min), timed[0].started_at);
    const nowIso = new Date().toISOString();
    const to = timed.reduce((max, e) => ((e.ended_at ?? nowIso) > max ? (e.ended_at ?? nowIso) : max), from);
    let alive = true;
    q.fetchOverlappingEntries(id, new Date(from).toISOString(), new Date(to).toISOString())
      .then((rows) => {
        if (alive) setOthers(rows.filter((r) => r.task_id !== id));
      })
      .catch(() => {
        if (alive) setOthers([]);
      });
    return () => {
      alive = false;
    };
  }, [id, differs, entries]);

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
      <Text style={[type.h2, styles.grow]} accessibilityRole="header">
        Tarea
      </Text>
      {task ? <Button label="Editar" variant="primary" size="sm" icon={<Pencil size={14} color={colors.white} strokeWidth={2.2} />} onPress={() => setEditing(true)} disabled={entries === null} testID="edit-task" /> : null}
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

  if (editing) {
    if (entries === null) {
      return (
        <ScreenShell maxWidth={640} testID="task-detail">
          {header}
          <Empty text={error || 'Cargando…'} />
        </ScreenShell>
      );
    }
    return (
      <TaskEditForm
        task={task}
        entries={entries}
        onClose={() => {
          setEditing(false);
          // Quien llegó desde la lista (Completadas → Editar) vuelve a ella.
          if (fromList && router.canGoBack()) router.back();
        }}
      />
    );
  }

  const list = entries ?? [];
  const area = catalogs.areas.find((a) => a.id === task.area_id);
  const requester = task.requester_id ? catalogs.requesters.find((r) => r.id === task.requester_id) : undefined;
  const workType = area?.track_by_type && task.work_type_id ? catalogs.workTypes.find((w) => w.id === task.work_type_id) : undefined;
  const client = commercialClient(task, area, new Map(catalogs.clients.map((c) => [c.id, c])));
  const opportunity = commercialOpportunity(task, area);
  const clock = displayedClockSeconds(task, now);
  const status = task.status === 'backlog' ? 'por iniciar' : task.status === 'started' ? (task.is_active ? 'activa' : 'pendiente') : task.status === 'done' ? 'completada' : 'cancelada';
  const overlaps = overlapsByTask(list, others, now);
  const onNavy = task.is_active;
  const first = list.reduce<string | null>((min, e) => (!min || e.started_at < min ? e.started_at : min), null) ?? task.started_at;

  return (
    <ScreenShell maxWidth={640} testID="task-detail">
      {header}

      <Card padding={14} style={styles.card} testID="task-data">
        <Text style={type.h2} testID="task-title">
          {task.title}
        </Text>
        <View style={styles.rows}>
          <DataRow label="Área" value={area?.name ?? '—'} dot={area?.color} />
          <DataRow label="Solicitante" value={requester?.name ?? 'Nadie'} />
          {area?.track_by_type ? <DataRow label="Tipo de trabajo" value={workType?.name ?? 'Sin tipo'} /> : null}
          {area?.uses_commercial_fields ? <DataRow label="Cliente" value={client ? `${client.name}${client.client_type ? ` · ${client.client_type}` : ''}` : 'Sin cliente'} /> : null}
          {area?.uses_commercial_fields ? <DataRow label="Salesforce" value={opportunity ?? '—'} /> : null}
          <DataRow label="Prioridad" value={PRIORITY_LABEL[task.priority]} />
          <DataRow label="Vence" value={task.due_date ? formatShortDate(task.due_date) : 'Sin fecha'} />
          {task.notes ? <DataRow label="Notas" value={task.notes} /> : null}
        </View>
      </Card>

      <View style={styles.section}>
        <SectionHeader title="Tiempo" />
        <Card tone={onNavy ? 'navy' : 'surface'} padding={14} style={styles.card}>
          <View testID="totals">
            <Text style={[type.caption, onNavy && styles.onNavy]}>Tiempo trabajado</Text>
            <Text style={[type.monoLg, { color: onNavy ? colors.tealOnNavy : colors.text }]} testID="worked">
              {task.is_active ? formatHms(clock) : formatHm(clock)}
            </Text>
          </View>
          {differs ? (
            <View style={styles.reportBlock} testID="report-time">
              <View style={styles.reportRow}>
                <Text style={[type.body, onNavy && styles.onNavyText]}>
                  Cuenta en el reporte <Text style={styles.mono}>{formatHm(task.total_allocated_seconds)}</Text>
                </Text>
                <IconButton icon={CircleHelp} label="¿Por qué son distintos?" variant="ghost" size={36} onDark={onNavy} onPress={() => setShowHelp((v) => !v)} testID="report-help" />
              </View>
              {showHelp ? (
                <Text style={[type.caption, onNavy && styles.onNavy]} testID="report-help-text">
                  Cuando dos tareas corren a la vez, el tiempo se reparte entre ellas. Si prefieres que cuente completo en cada una, cámbialo en Ajustes → Reporte.
                </Text>
              ) : null}
              {overlaps.length > 0 ? (
                <View style={styles.overlaps} testID="overlaps">
                  <Text style={[type.caption, onNavy && styles.onNavy]}>Corrió a la vez que:</Text>
                  {overlaps.map((o) => {
                    const other = tasks.find((t) => t.id === o.task_id);
                    return (
                      <Pressable key={o.task_id} disabled={!other} onPress={() => router.push({ pathname: '/task/[id]', params: { id: o.task_id } })} accessibilityRole={other ? 'link' : undefined} accessibilityLabel={other ? `Abrir ${other.title}` : undefined} style={styles.overlapRow} testID={`overlap-${o.task_id}`}>
                        <Text style={[styles.overlapTitle, onNavy && styles.onNavyLink]} numberOfLines={1}>
                          {other?.title ?? 'Otra tarea'}
                        </Text>
                        <Text style={[type.monoSm, onNavy ? styles.onNavy : styles.muted]}>{formatHm(o.seconds)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
          <Text style={[type.caption, onNavy && styles.onNavy]} testID="task-status">
            Estado: {status}
            {first ? ` · Inicio ${formatDayTime(new Date(first))}` : ''}
            {task.status === 'done' && task.completed_at ? ` · Término ${formatDayTime(new Date(task.completed_at))}` : ''}
          </Text>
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
        <SectionHeader title="Tramos" count={list.length} />
        {list.length === 0 ? <Empty text={entries === null ? 'Cargando…' : 'Sin tiempo registrado. Usa Editar para agregar tramos.'} /> : null}
        {list.map((e) => (
          <EntryRow key={e.id} entry={e} now={now} allocated={settings.overlapMode === 'split' ? allocated.get(e.id) : undefined} />
        ))}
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

function DataRow({ label, value, dot }: { label: string; value: string; dot?: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={[type.label, styles.dataLabel]}>{label}</Text>
      <View style={styles.dataValue}>
        {dot ? <Dot color={dot} /> : null}
        <Text style={[type.body, styles.grow]}>{value}</Text>
      </View>
    </View>
  );
}

/** Un tramo en modo lectura: día, horas y duración; si el reparto le quitó tiempo, también lo que cuenta en el reporte. */
function EntryRow({ entry, now, allocated }: { entry: TimeEntry; now: Date; allocated?: number }) {
  const open = entry.ended_at === null;
  const seconds = open ? secondsSince(entry.started_at, now) : (entry.duration_seconds ?? 0);
  const start = new Date(entry.started_at);
  const day = formatWeekdayDate(toBusinessDate(start));

  if (entry.duration_only && !open) {
    return (
      <Card padding={12} style={styles.entry} testID="time-entry">
        <Text style={[type.monoSm, styles.entryClock]} testID="entry-duration-only">
          Duración {formatHm(seconds)}
        </Text>
        <Text style={type.caption}>{day} · sin horas</Text>
      </Card>
    );
  }
  if (open) {
    return (
      <Card padding={12} style={[styles.entry, styles.entryOpen]} testID="time-entry">
        <Text style={[type.monoSm, styles.entryClock]}>En curso · {formatHms(seconds)}</Text>
        <Text style={type.caption}>Inicio {formatDayTime(start)}</Text>
      </Card>
    );
  }
  const end = new Date(entry.ended_at!);
  const endDay = toBusinessDate(end);
  const sameDay = endDay === toBusinessDate(start);
  return (
    <Card padding={12} style={styles.entry} testID="time-entry">
      <View style={styles.entryHeader}>
        <Text style={[type.body, styles.grow]}>
          {day} · {formatBusinessTime(start)}–{formatBusinessTime(end)}
          {sameDay ? '' : ` (${formatWeekdayDate(endDay)})`}
        </Text>
        <Text style={[type.monoSm, styles.entryClock]} testID="entry-clock">
          {formatHm(seconds)}
        </Text>
      </View>
      {allocated !== undefined && allocationDiffers(seconds, allocated) ? (
        <Text style={type.caption} testID="entry-report">
          En el reporte cuenta {formatHm(allocated)}
        </Text>
      ) : null}
      {entry.note ? <Text style={type.caption}>{entry.note}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { gap: 14 },
  section: { gap: 8 },
  rows: { gap: 8 },
  dataRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dataLabel: { width: 112, paddingTop: 2 },
  dataValue: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  grow: { flex: 1 },
  mono: { fontFamily: fonts.mono },
  muted: { color: colors.textSecondary },
  onNavy: { color: colors.onNavySecondary },
  onNavyText: { color: colors.onNavy },
  onNavyLink: { color: colors.tealOnNavy },
  reportBlock: { gap: 6 },
  reportRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  overlaps: { gap: 2 },
  overlapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36 },
  overlapTitle: { flex: 1, fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 20, color: colors.cerulean, textDecorationLine: 'underline' },
  entry: { gap: 4, borderRadius: radius.md },
  entryOpen: { borderColor: colors.cerulean, backgroundColor: colors.ceruleanTint },
  entryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  entryClock: { color: colors.text },
  selfStart: { alignSelf: 'flex-start' },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
