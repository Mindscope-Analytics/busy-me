import { Check, Pause } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Dot, DueBadge, IconButton, PriorityFlag, priorityTextStyle } from '@/components/ui';
import { displayedClockSeconds } from '@/lib/board';
import { daysToDue, formatHms } from '@/lib/time';
import { clientLabel } from '@/lib/clients';
import type { Area, BoardTask, Client, Requester, WorkType } from '@/lib/types';
import { colors, fonts, tintForDark, type } from '@/theme/tokens';

export interface ActiveCardProps {
  task: BoardTask;
  now: Date;
  area?: Area;
  requester?: Requester;
  workType?: WorkType;
  /** Cliente, ya filtrado por la pantalla: solo si el área usa campos comerciales (P-019). */
  client?: Client;
  /** hero: navy grande (primera activa en celular). compact: fila blanca con Pausar. grid: tarjeta de escritorio. */
  variant: 'hero' | 'compact' | 'grid';
  /** grid: la primera activa va en navy. */
  dark?: boolean;
  onPause: () => void;
  onComplete: () => void;
  onOpen: () => void;
  /** Horas que lleva abierto el cronómetro cuando ya pasó el umbral de olvido (P-018); null/undefined = sin aviso. */
  staleHours?: number | null;
  /** Abre la corrección de la hora de fin del tramo abierto. */
  onFixTimer?: () => void;
}

/**
 * Tarjeta de tarea activa con cronómetro en vivo (H:MM:SS). Meta: área · cliente · tipo de trabajo · solicitante; bandera si es prioridad Alta.
 * Si el tramo abierto ya pasó el umbral de olvido lleva un aviso con "Corregir fin" (P-018).
 */
export const ActiveCard = memo(function ActiveCard({ task, now, area, requester, workType, client, variant, dark, onPause, onComplete, onOpen, staleHours, onFixTimer }: ActiveCardProps) {
  const clock = formatHms(displayedClockSeconds(task, now));
  const isDark = variant === 'hero' || (variant === 'grid' && dark);
  // Tipo de trabajo junto al área, en todas las variantes (P-016); solo si el área desglosa por tipo.
  const metaParts = [area?.name, clientLabel(client), area?.track_by_type ? workType?.name : undefined, requester?.name].filter(Boolean);
  const meta = (
    <View style={styles.meta}>
      {area ? <Dot color={isDark ? tintForDark(area.color) : area.color} /> : null}
      <Text style={[styles.metaText, isDark && styles.metaTextDark]} numberOfLines={1} testID="meta">
        {metaParts.join(' · ')}
      </Text>
    </View>
  );
  const title = (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={task.title} testID="open-task" style={styles.titleBlock}>
      {meta}
      <View style={styles.titleRow}>
        <PriorityFlag priority={task.priority} onDark={isDark} size={13} />
        <Text style={[styles.title, variant === 'grid' && styles.titleGrid, isDark && styles.titleDark, priorityTextStyle(task.priority, isDark)]} numberOfLines={2}>
          {task.title}
        </Text>
      </View>
    </Pressable>
  );

  const stale =
    staleHours != null ? (
      <View style={[styles.stale, isDark && styles.staleDark, variant === 'compact' && styles.staleCompact]} accessibilityRole="alert" testID="stale-timer">
        <Text style={[styles.staleText, isDark && styles.staleTextDark]} testID="stale-timer-text">
          Lleva {staleHours} h corriendo — ¿lo dejaste prendido?
        </Text>
        {onFixTimer ? <Button label="Corregir fin" variant="secondary" size="sm" onDark={isDark} onPress={onFixTimer} testID="fix-timer" /> : null}
      </View>
    ) : null;

  if (variant === 'compact') {
    return (
      <Card padding={0} style={[styles.compact, stale ? styles.compactWrap : null]} testID={`task-${task.id}`} accessibilityLabel={task.title}>
        {title}
        <Text style={[type.monoMd, styles.clockCompact]} testID="clock">
          {clock}
        </Text>
        <IconButton icon={Pause} label="Pausar" onPress={onPause} testID="pause" />
        {stale}
      </Card>
    );
  }

  const days = daysToDue(task.due_date, now);
  return (
    <Card tone={isDark ? 'navy' : 'surface'} padding={variant === 'grid' ? 18 : 14} style={[variant === 'hero' && styles.hero, variant === 'grid' && styles.grid]} testID={`task-${task.id}`} accessibilityLabel={task.title}>
      <View style={styles.top}>
        {title}
        <Text style={[variant === 'grid' ? type.monoXl : type.monoLg, { color: isDark ? colors.tealOnNavy : colors.tealDeep }]} testID="clock">
          {clock}
        </Text>
      </View>
      {stale}
      <View style={styles.actions}>
        {variant === 'grid' ? (
          <>
            <DueBadge days={days} onDark={isDark} />
            <View style={styles.spacer} />
            <Button label="Pausar" onPress={onPause} variant="secondary" onDark={isDark} testID="pause" />
            <Button label="Finalizar" onPress={onComplete} variant="success" testID="complete" />
          </>
        ) : (
          <>
            <Button label="Pausar" onPress={onPause} variant="secondary" onDark icon={<Pause size={16} color={colors.onNavy} strokeWidth={2} />} style={styles.flex} testID="pause" />
            <Button label="Finalizar" onPress={onComplete} variant="success" icon={<Check size={16} color={colors.white} strokeWidth={2.2} />} style={styles.flex} testID="complete" />
          </>
        )}
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  hero: { gap: 10, paddingBottom: 12 },
  grid: { gap: 14, borderRadius: 16, flexGrow: 1, flexBasis: 300, minWidth: 300 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  titleBlock: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontFamily: fonts.text, fontSize: 12, lineHeight: 16, color: colors.textSecondary, flexShrink: 1 },
  metaTextDark: { color: colors.onNavySecondary },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 3 },
  title: { fontFamily: fonts.textSemiBold, fontSize: 15, lineHeight: 20, color: colors.text, flexShrink: 1 },
  titleGrid: { fontSize: 16, lineHeight: 21 },
  titleDark: { color: colors.onNavy },
  clockCompact: { color: colors.tealDeep },
  compactWrap: { flexWrap: 'wrap' },
  // Aviso de cronómetro olvidado: ámbar sobre claro, ámbar claro sobre navy elevado (contraste en tests/contrast.test.ts).
  stale: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.soonBg },
  staleDark: { backgroundColor: colors.navyRaised },
  staleCompact: { flexBasis: '100%' },
  staleText: { fontFamily: fonts.textMedium, fontSize: 13, lineHeight: 18, color: colors.soon, flexShrink: 1 },
  staleTextDark: { color: colors.soonOnNavy },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  spacer: { flex: 1 },
  flex: { flex: 1 },
});
