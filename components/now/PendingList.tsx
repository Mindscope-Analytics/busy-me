import { Play } from 'lucide-react-native';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Dot, DueBadge, Empty, PriorityFlag, priorityTextStyle } from '@/components/ui';
import { displayedClockSeconds } from '@/lib/board';
import { daysToDue, formatHm, formatShortDate } from '@/lib/time';
import type { Area, BoardTask, Requester, WorkType } from '@/lib/types';
import { colors, fonts, type } from '@/theme/tokens';

export interface PendingProps {
  tasks: BoardTask[];
  now: Date;
  areaOf: (t: BoardTask) => Area | undefined;
  requesterOf: (t: BoardTask) => Requester | undefined;
  /** Tipo de trabajo; undefined si la tarea no tiene o su área no desglosa por tipo. */
  workTypeOf: (t: BoardTask) => WorkType | undefined;
  onActivate: (t: BoardTask) => void;
  onOpen: (t: BoardTask) => void;
}

/** Celular: lista blanca con filas (bandera de prioridad + título, punto + solicitante/área · tipo + badge) y botón Activar. El tiempo acumulado vive en el detalle. */
export function PendingList({ tasks, now, areaOf, requesterOf, workTypeOf, onActivate, onOpen }: PendingProps) {
  if (tasks.length === 0) return <Empty text="Sin pendientes" />;
  return (
    <Card padding={0} style={styles.list}>
      {tasks.map((t, i) => {
        const area = areaOf(t);
        const requester = requesterOf(t);
        const workType = workTypeOf(t);
        const days = daysToDue(t.due_date, now);
        const who = [requester?.name ?? area?.name, workType?.name].filter(Boolean).join(' · ');
        return (
          <View key={t.id} style={[styles.row, i < tasks.length - 1 && styles.rowDivider]} testID={`task-${t.id}`} accessibilityLabel={t.title}>
            <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={t.title} testID="open-task" style={styles.body}>
              <View style={styles.titleRow}>
                <PriorityFlag priority={t.priority} />
                <Text style={[styles.title, priorityTextStyle(t.priority)]} numberOfLines={1}>
                  {t.title}
                </Text>
              </View>
              <View style={styles.meta}>
                {area ? <Dot color={area.color} /> : null}
                <Text style={[type.caption, styles.metaText]} numberOfLines={1} testID="meta">
                  {who}
                  {days === null || days > 3 ? ` · ${days === null ? 'sin fecha' : `vence en ${days} d`}` : ''}
                </Text>
                {days !== null && days <= 3 ? <DueBadge days={days} /> : null}
              </View>
            </Pressable>
            <Button label="Activar" variant="tint" size="sm" onPress={() => onActivate(t)} icon={<Play size={14} color={colors.ceruleanHover} fill={colors.ceruleanHover} strokeWidth={0} />} testID="activate" />
          </View>
        );
      })}
    </Card>
  );
}

/** Escritorio: tabla Tarea · Tipo (si alguna área desglosa por tipo) · Solicitante · Vence · Tiempo · Activar. */
export function PendingTable({ tasks, now, areaOf, requesterOf, workTypeOf, onActivate, onOpen, withType }: PendingProps & { withType: boolean }) {
  return (
    <Card padding={0} style={styles.table}>
      <View style={[styles.trow, styles.thead]}>
        <Text style={[styles.th, styles.colTitle]}>Tarea</Text>
        {withType ? <Text style={[styles.th, styles.colType]}>Tipo</Text> : null}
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
                <PriorityFlag priority={t.priority} />
                <Text style={[styles.title, priorityTextStyle(t.priority)]} numberOfLines={1}>
                  {t.title}
                </Text>
              </Pressable>
              {withType ? (
                <Text style={[styles.cell, styles.colType, styles.secondary]} numberOfLines={1} testID="row-work-type">
                  {workTypeOf(t)?.name ?? '—'}
                </Text>
              ) : null}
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.text, flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' },
  metaText: { flexShrink: 1 },
  clock: { color: colors.text },
  table: { borderRadius: 16, overflow: 'hidden' },
  trow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  thead: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.divider },
  th: { fontFamily: fonts.text, fontSize: 11, lineHeight: 14, letterSpacing: 0.66, textTransform: 'uppercase', color: colors.textSecondary },
  cell: { fontFamily: fonts.text, fontSize: 14, color: colors.text },
  secondary: { color: colors.textSecondary },
  titleCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Las columnas fijas no se encogen: si falta ancho, se trunca el título (flexShrink por defecto).
  colTitle: { flex: 3, minWidth: 200 },
  colType: { flex: 1, minWidth: 80 },
  colRequester: { flex: 1, minWidth: 100 },
  colDue: { width: 110, flexShrink: 0 },
  colTime: { width: 64, flexShrink: 0 },
  colAction: { width: 96, flexShrink: 0, alignItems: 'flex-end' },
});
