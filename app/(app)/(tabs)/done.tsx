import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AreaChips } from '@/components/AreaChips';
import { ScreenShell } from '@/components/ScreenShell';
import { TaskCard } from '@/components/TaskCard';
import { Empty } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { groupTasks, recentlyDone } from '@/lib/board';
import { confirmAsync } from '@/lib/confirm';
import * as q from '@/lib/queries';
import { deleteTaskMessage } from '@/lib/taskText';
import { useIsDesktop } from '@/theme/responsive';
import { type } from '@/theme/tokens';

/** Completadas en los últimos 30 días (por completed_at, más reciente primero), con Reabrir y Borrar. */
export default function DoneScreen() {
  const now = useNow(60_000);
  const desktop = useIsDesktop();
  const { tasks, catalogs, areaFilter, setAreaFilter, act } = useBoard();
  const done = useMemo(() => recentlyDone(groupTasks(tasks, now, areaFilter).done, now), [tasks, now, areaFilter]);
  const areas = useMemo(() => new Map(catalogs.areas.map((a) => [a.id, a])), [catalogs.areas]);
  const requesters = useMemo(() => new Map(catalogs.requesters.map((r) => [r.id, r])), [catalogs.requesters]);

  return (
    <ScreenShell testID="done-screen" maxWidth={820}>
      <View>
        <Text style={type.eyebrow}>Últimos 30 días</Text>
        <Text style={[desktop ? type.h1Desktop : type.h1, { marginTop: 2 }]} accessibilityRole="header">
          Completadas
        </Text>
      </View>
      {!desktop ? <AreaChips areas={catalogs.areas} selected={areaFilter} onSelect={setAreaFilter} /> : null}
      <View style={styles.list}>
        {done.length === 0 ? <Empty text="Nada completado todavía" /> : null}
        {done.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            now={now}
            area={areas.get(t.area_id)}
            requester={t.requester_id ? requesters.get(t.requester_id) : undefined}
            actions={[{ label: 'Reabrir', onPress: () => void act(() => q.reopenTask(t.id)), testID: 'reopen' }]}
            onOpen={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })}
            onDelete={async () => {
              if (await confirmAsync('Borrar tarea', deleteTaskMessage(t.total_clock_seconds), 'Borrar')) await act(() => q.deleteTask(t.id));
            }}
          />
        ))}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({ list: { gap: 8 } });
