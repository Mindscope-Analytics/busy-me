import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Empty, PriorityFlag, priorityTextStyle } from '@/components/ui';
import type { BoardTask, WorkType } from '@/lib/types';
import { colors, fonts, radius, type } from '@/theme/tokens';

export interface BacklogProps {
  tasks: BoardTask[];
  /** Tipo de trabajo; undefined si la tarea no tiene o su área no desglosa por tipo. */
  workTypeOf: (t: BoardTask) => WorkType | undefined;
  onStart: (t: BoardTask) => void;
  onOpen: (t: BoardTask) => void;
}

/** Filas "bandera + título (+ tipo en secundario) + Iniciar" dentro de una tarjeta punteada (escritorio y celular expandido). */
export function BacklogRows({ tasks, workTypeOf, onStart, onOpen }: BacklogProps) {
  if (tasks.length === 0) return <Empty text="Nada por iniciar" />;
  return (
    <Card tone="dashed" padding={6} style={styles.card}>
      {tasks.map((t) => {
        const workType = workTypeOf(t);
        return (
          <View key={t.id} style={styles.row} testID={`task-${t.id}`} accessibilityLabel={t.title}>
            <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={t.title} testID="open-task" style={styles.body}>
              <View style={styles.titleRow}>
                <PriorityFlag priority={t.priority} />
                <Text style={[styles.title, priorityTextStyle(t.priority)]} numberOfLines={1}>
                  {t.title}
                </Text>
              </View>
              {workType ? (
                <Text style={type.caption} numberOfLines={1} testID="row-work-type">
                  {workType.name}
                </Text>
              ) : null}
            </Pressable>
            <Button label="Iniciar" variant="secondary" size="sm" onPress={() => onStart(t)} testID="start" />
          </View>
        );
      })}
    </Card>
  );
}

/** Celular: fila "Por iniciar · N tareas" que expande la lista. */
export function BacklogToggle({ count, expanded, onToggle }: { count: number; expanded: boolean; onToggle: () => void }) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={`Por iniciar, ${count} ${count === 1 ? 'tarea' : 'tareas'}`}
      accessibilityState={{ expanded }}
      testID="toggle-backlog"
      style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
    >
      <Text style={styles.toggleText}>
        <Text style={styles.toggleStrong}>Por iniciar</Text>
        <Text style={styles.toggleMuted}>
          {' '}· {count} {count === 1 ? 'tarea' : 'tareas'}
        </Text>
      </Text>
      <Chevron size={16} color={colors.textSecondary} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: fonts.text, fontSize: 14, lineHeight: 18, color: colors.text, flexShrink: 1 },
  toggle: { height: 48, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderDashed, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pressed: { opacity: 0.7 },
  toggleText: { fontFamily: fonts.text, fontSize: 14, color: colors.text },
  toggleStrong: { fontFamily: fonts.textSemiBold },
  toggleMuted: { color: colors.textSecondary },
});
