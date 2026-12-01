import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Dot, DueBadge } from '@/components/ui';
import { displayedClockSeconds } from '@/lib/board';
import { daysToDue, formatHm, formatHms, formatShortDate, toBusinessDate } from '@/lib/time';
import type { Area, BoardTask, Requester, WorkType } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface TaskCardProps {
  task: BoardTask;
  now: Date;
  area?: Area;
  requester?: Requester;
  workType?: WorkType;
  /** Botones de acción, ya decididos por la pantalla. */
  actions: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'tint' | 'success' | 'danger'; testID?: string }[];
  onOpen?: () => void;
}

/** Tarjeta genérica de tarea (Completadas): título, punto de área, meta, vencimiento y tiempo. */
export const TaskCard = memo(function TaskCard({ task, now, area, requester, workType, actions, onOpen }: TaskCardProps) {
  const days = daysToDue(task.due_date, now);
  const clock = displayedClockSeconds(task, now);
  const done = task.status === 'done' && task.completed_at ? `completada el ${formatShortDate(toBusinessDate(new Date(task.completed_at)))}` : undefined;
  const meta = [area?.name, requester?.name, area?.track_by_type ? workType?.name : undefined, done].filter(Boolean).join(' · ');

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
      {actions.map((a) => (
        <Button key={a.label} label={a.label} onPress={a.onPress} variant={a.variant ?? 'secondary'} size="sm" testID={a.testID} />
      ))}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { alignItems: 'flex-end', gap: 4 },
  clock: { color: colors.textSecondary },
});
