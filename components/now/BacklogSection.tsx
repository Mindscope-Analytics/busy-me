import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Empty } from '@/components/ui';
import type { BoardTask } from '@/lib/types';
import { colors, fonts, radius } from '@/theme/tokens';

export interface BacklogProps {
  tasks: BoardTask[];
  onStart: (t: BoardTask) => void;
  onOpen: (t: BoardTask) => void;
}

/** Filas "título + Iniciar" dentro de una tarjeta punteada (escritorio y celular expandido). */
export function BacklogRows({ tasks, onStart, onOpen }: BacklogProps) {
  if (tasks.length === 0) return <Empty text="Nada por iniciar" />;
  return (
    <Card tone="dashed" padding={6} style={styles.card}>
      {tasks.map((t) => (
        <View key={t.id} style={styles.row} testID={`task-${t.id}`} accessibilityLabel={t.title}>
          <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={t.title} testID="open-task" style={styles.body}>
            <Text style={styles.title} numberOfLines={1}>
              {t.title}
            </Text>
          </Pressable>
          <Button label="Iniciar" variant="secondary" size="sm" onPress={() => onStart(t)} testID="start" />
        </View>
      ))}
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
  body: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.text, fontSize: 14, lineHeight: 18, color: colors.text },
  toggle: { height: 48, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderDashed, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pressed: { opacity: 0.7 },
  toggleText: { fontFamily: fonts.text, fontSize: 14, color: colors.text },
  toggleStrong: { fontFamily: fonts.textSemiBold },
  toggleMuted: { color: colors.textSecondary },
});
