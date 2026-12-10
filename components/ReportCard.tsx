import { Trash2 } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { taskStateLabel } from '@/components/TaskCard';
import { Button, Card, Dot, IconButton } from '@/components/ui';
import type { TaskReportRow } from '@/lib/report';
import { formatDateRange, formatHm } from '@/lib/time';
import { clientLabel } from '@/lib/clients';
import type { Area, Client, Requester, WorkType } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface ReportCardProps {
  row: TaskReportRow;
  area?: Area;
  requester?: Requester;
  workType?: WorkType;
  /** Cliente, ya filtrado por la pantalla: solo si el área usa campos comerciales (P-019). */
  client?: Client;
  actions: { label: string; onPress: () => void; testID?: string }[];
  onOpen: () => void;
  onDelete?: () => void;
}

/**
 * Fila del reporte de Completadas (P-017): una tarea con el tiempo repartido que recibió dentro
 * del periodo (no su reloj total) y los días en que lo recibió. Las abiertas se marcan "abierta".
 */
export const ReportCard = memo(function ReportCard({ row, area, requester, workType, client, actions, onOpen, onDelete }: ReportCardProps) {
  const { task } = row;
  const meta = [area?.name, clientLabel(client), requester?.name, area?.track_by_type ? (workType?.name ?? 'Sin tipo') : undefined, taskStateLabel(task)].filter(Boolean).join(' · ');
  return (
    <Card padding={0} style={styles.card} testID={`task-${task.id}`} accessibilityLabel={task.title}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={task.title} style={styles.body} testID="open-task">
        <Text style={styles.title} numberOfLines={2}>
          {task.title}
        </Text>
        <View style={styles.meta}>
          {area ? <Dot color={area.color} /> : null}
          <Text style={type.caption} numberOfLines={1} testID="meta">
            {meta}
          </Text>
        </View>
      </Pressable>
      <View style={styles.side}>
        <Text style={[type.monoSm, styles.hours]} testID="period-hours">
          {formatHm(row.seconds)}
        </Text>
        <Text style={type.caption} testID="period-days">
          {formatDateRange(row.firstDay, row.lastDay)}
        </Text>
      </View>
      {actions.length > 0 || onDelete ? (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button key={a.label} label={a.label} onPress={a.onPress} variant="secondary" size="sm" testID={a.testID} />
          ))}
          {onDelete ? <IconButton icon={Trash2} label="Borrar tarea" variant="ghost" size={36} onPress={onDelete} testID="delete" /> : null}
        </View>
      ) : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  // En celular los botones (Editar · Reabrir · Borrar, P-020) bajan a una segunda línea, a la derecha, y el título conserva su ancho.
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  body: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  title: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { alignItems: 'flex-end', gap: 2 },
  hours: { color: colors.text },
});
