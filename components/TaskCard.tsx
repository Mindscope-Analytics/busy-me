import { Trash2 } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Dot, DueBadge, IconButton } from '@/components/ui';
import { displayedClockSeconds } from '@/lib/board';
import { daysToDue, formatHm, formatHms, formatShortDate, toBusinessDate } from '@/lib/time';
import { clientLabel } from '@/lib/clients';
import type { Area, Client, BoardTask, Requester, WorkType } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface TaskCardProps {
  task: BoardTask;
  now: Date;
  area?: Area;
  requester?: Requester;
  workType?: WorkType;
  /** Cliente, ya filtrado por la pantalla: solo si el área usa campos comerciales (P-019). */
  client?: Client;
  /** Botones de acción, ya decididos por la pantalla. */
  actions: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'tint' | 'success' | 'danger'; testID?: string }[];
  onOpen?: () => void;
  /** Botón "Borrar tarea" (ícono) al final; la pantalla confirma antes de llamar. */
  onDelete?: () => void;
}

/** Estado legible: 'completada el 5 dic' o, para una tarea sin cerrar (búsqueda, reporte), 'abierta' / 'activa' / 'por iniciar'. */
export function taskStateLabel(task: BoardTask): string {
  if (task.status === 'done') return task.completed_at ? `completada el ${formatShortDate(toBusinessDate(new Date(task.completed_at)))}` : 'completada';
  if (task.status === 'backlog') return 'por iniciar';
  if (task.status === 'cancelled') return 'cancelada';
  return task.is_active ? 'activa' : 'abierta';
}

/** Tarjeta genérica de tarea (Completadas y búsqueda): título, punto de área, meta, estado y tiempo. */
export const TaskCard = memo(function TaskCard({ task, now, area, requester, workType, client, actions, onOpen, onDelete }: TaskCardProps) {
  const days = daysToDue(task.due_date, now);
  const clock = displayedClockSeconds(task, now);
  const meta = [area?.name, clientLabel(client), requester?.name, area?.track_by_type ? workType?.name : undefined, taskStateLabel(task)].filter(Boolean).join(' · ');

  return (
    <Card padding={0} style={styles.card} testID={`task-${task.id}`} accessibilityLabel={task.title}>
      <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined} accessibilityLabel={task.title} style={styles.body} testID="open-task">
        <Text style={styles.title} numberOfLines={2}>
          {task.title}
        </Text>
        <View style={styles.meta}>
          {area ? <Dot color={area.color} /> : null}
          <Text style={type.caption} numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </Pressable>
      <View style={styles.side}>
        {task.status !== 'done' ? <DueBadge days={days} /> : null}
        <Text style={[type.monoSm, styles.clock]} testID="clock">
          {task.is_active ? formatHms(clock) : formatHm(clock)}
        </Text>
      </View>
      {actions.length > 0 || onDelete ? (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button key={a.label} label={a.label} onPress={a.onPress} variant={a.variant ?? 'secondary'} size="sm" testID={a.testID} />
          ))}
          {onDelete ? <IconButton icon={Trash2} label="Borrar tarea" variant="ghost" size={36} onPress={onDelete} testID="delete" /> : null}
        </View>
      ) : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  // En celular los botones bajan a una segunda línea, a la derecha (igual que ReportCard, P-020).
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  body: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  title: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { alignItems: 'flex-end', gap: 4 },
  clock: { color: colors.textSecondary },
});
