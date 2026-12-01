import { Play } from 'lucide-react-native';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Dot, DueBadge, Empty } from '@/components/ui';
import { displayedClockSeconds } from '@/lib/board';
import { daysToDue, formatHm, formatShortDate } from '@/lib/time';
import type { Area, BoardTask, Requester } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface PendingProps {
  tasks: BoardTask[];
  now: Date;
  areaOf: (t: BoardTask) => Area | undefined;
  requesterOf: (t: BoardTask) => Requester | undefined;
  onActivate: (t: BoardTask) => void;
  onOpen: (t: BoardTask) => void;
}

/** Celular: lista blanca con filas (título, punto + solicitante/área + badge) y botón Activar. */
export function PendingList({ tasks, now, areaOf, requesterOf, onActivate, onOpen }: PendingProps) {
  if (tasks.length === 0) return <Empty text="Sin pendientes" />;
  return (
    <Card padding={0} style={styles.list}>
      {tasks.map((t, i) => {
        const area = areaOf(t);
        const requester = requesterOf(t);
        const days = daysToDue(t.due_date, now);
        const clock = displayedClockSeconds(t, now);
        return (
          <View key={t.id} style={[styles.row, i < tasks.length - 1 && styles.rowDivider]} testID={`task-${t.id}`} accessibilityLabel={t.title}>
            <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={t.title} testID="open-task" style={styles.body}>
              <Text style={styles.title} numberOfLines={1}>
                {t.title}
              </Text>
              <View style={styles.meta}>
                {area ? <Dot color={area.color} /> : null}
                <Text style={type.caption} numberOfLines={1}>
                  {requester?.name ?? area?.name ?? ''}
                  {days === null || days > 3 ? ` · ${days === null ? 'sin fecha' : `vence en ${days} d`}` : ''}
                </Text>
                {days !== null && days <= 3 ? <DueBadge days={days} /> : null}
                {clock > 0 ? (
                  <Text style={[type.monoSm, styles.clock]} testID="clock">
                    {formatHm(clock)}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            <Button label="Activar" variant="tint" size="sm" onPress={() => onActivate(t)} icon={<Play size={14} color={colors.ceruleanHover} fill={colors.ceruleanHover} strokeWidth={0} />} testID="activate" />
          </View>
        );
      })}
    </Card>
  );
}

/** Escritorio: tabla Tarea · Solicitante · Vence · Tiempo · Activar. */
export function PendingTable({ tasks, now, areaOf, requesterOf, onActivate, onOpen }: PendingProps) {
  return (
    <Card padding={0} style={styles.table}>
      <View style={[styles.trow, styles.thead]}>
        <Text style={[styles.th, styles.colTitle]}>Tarea</Text>
        <Text style={[styles.th, styles.colRequester]}>Solicitante</Text>
        <Text style={[styles.th, styles.colDue]}>Vence</Text>
        <Text style={[styles.th, styles.colTime]}>Tiempo</Text>
        <View style={styles.colAction} />
      </View>
      {tasks.length === 0 ? (
        <View style={styles.trow}>
          <Empty text="Sin pendientes" />
        </View>
      ) : null}
      {tasks.map((t, i) => {
        const area = areaOf(t);
        const days = daysToDue(t.due_date, now);
        return (
          <Fragment key={t.id}>
            <View style={[styles.trow, i < tasks.length - 1 && styles.rowDivider]} testID={`task-${t.id}`} accessibilityLabel={t.title}>
              <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={t.title} testID="open-task" style={[styles.colTitle, styles.titleCell]}>
                {area ? <Dot color={area.color} size={8} /> : null}
                <Text style={styles.title} numberOfLines={1}>
                  {t.title}
                </Text>
              </Pressable>
              <Text style={[styles.cell, styles.colRequester, styles.secondary]} numberOfLines={1}>
                {requesterOf(t)?.name ?? '—'}
              </Text>
              <View style={styles.colDue}>
                {days !== null && days <= 3 ? (
                  <DueBadge days={days} />
                ) : (
                  <Text style={type.caption} testID="due">
                    {t.due_date ? formatShortDate(t.due_date) : '—'}
                  </Text>
                )}
              </View>
              <Text style={[type.monoSm, styles.colTime, styles.clock]} testID="clock">
                {formatHm(displayedClockSeconds(t, now))}
              </Text>
              <View style={styles.colAction}>
                <Button label="Activar" variant="tint" size="sm" onPress={() => onActivate(t)} testID="activate" />
              </View>
            </View>
          </Fragment>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  body: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.text, flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' },
  clock: { color: colors.text },
  table: { borderRadius: 16, overflow: 'hidden' },
  trow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  thead: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.divider },
  th: { fontFamily: fonts.text, fontSize: 11, lineHeight: 14, letterSpacing: 0.66, textTransform: 'uppercase', color: colors.textSecondary },
  cell: { fontFamily: fonts.text, fontSize: 14, color: colors.text },
  secondary: { color: colors.textSecondary },
  titleCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  colTitle: { flex: 2, minWidth: 220 },
  colRequester: { flex: 1, minWidth: 100 },
  colDue: { width: 120 },
  colTime: { width: 80 },
  colAction: { width: 110, alignItems: 'flex-end' },
});
