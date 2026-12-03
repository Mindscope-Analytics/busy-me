import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AreaChips } from '@/components/AreaChips';
import { ScreenShell } from '@/components/ScreenShell';
import { TaskCard } from '@/components/TaskCard';
import { Empty, Input } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { groupTasks, recentlyDone } from '@/lib/board';
import { confirmAsync } from '@/lib/confirm';
import * as q from '@/lib/queries';
import { isSearching, searchTasks } from '@/lib/search';
import { deleteTaskMessage } from '@/lib/taskText';
import { addDays, formatDateRange, toBusinessDate } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { useIsDesktop } from '@/theme/responsive';
import { colors, fonts, type } from '@/theme/tokens';

const DAYS = 30;

/**
 * Completadas de los últimos 30 días (por completed_at, más reciente primero), con el rango
 * visible, Reabrir y Borrar. La búsqueda (P-017) ignora el periodo y el estado: encuentra
 * cualquier tarea por título o solicitante y lo dice en pantalla.
 */
export default function DoneScreen() {
  const now = useNow(60_000);
  const desktop = useIsDesktop();
  const { tasks, catalogs, areaFilter, setAreaFilter, act } = useBoard();
  const [query, setQuery] = useState('');
  const searching = isSearching(query);
  const areas = useMemo(() => new Map(catalogs.areas.map((a) => [a.id, a])), [catalogs.areas]);
  const requesters = useMemo(() => new Map(catalogs.requesters.map((r) => [r.id, r])), [catalogs.requesters]);
  const workTypes = useMemo(() => new Map(catalogs.workTypes.map((w) => [w.id, w])), [catalogs.workTypes]);
  const requesterName = useCallback((t: BoardTask) => (t.requester_id ? requesters.get(t.requester_id)?.name : undefined), [requesters]);

  const done = useMemo(() => recentlyDone(groupTasks(tasks, now, areaFilter).done, now, DAYS), [tasks, now, areaFilter]);
  const found = useMemo(() => (searching ? searchTasks(areaFilter ? tasks.filter((t) => t.area_id === areaFilter) : tasks, query, requesterName) : []), [searching, tasks, areaFilter, query, requesterName]);
  const list = searching ? found : done;
  const today = toBusinessDate(now);
  const rangeLabel = searching ? `Buscando en todas las fechas · ${found.length} ${found.length === 1 ? 'resultado' : 'resultados'}` : `Mostrando: últimos ${DAYS} días · ${formatDateRange(addDays(today, -DAYS), today)}`;

  return (
    <ScreenShell testID="done-screen" maxWidth={820}>
      <View>
        <Text style={type.eyebrow}>Completadas</Text>
        <Text style={[desktop ? type.h1Desktop : type.h1, { marginTop: 2 }]} accessibilityRole="header">
          Completadas
        </Text>
      </View>
      <Input value={query} onChangeText={setQuery} placeholder="Buscar por título o solicitante (todas las fechas)" accessibilityLabel="Buscar tarea" autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" testID="search" />
      <Text style={styles.range} testID="range-label">
        {rangeLabel}
      </Text>
      {!desktop ? <AreaChips areas={catalogs.areas} selected={areaFilter} onSelect={setAreaFilter} /> : null}
      <View style={styles.list}>
        {list.length === 0 ? <Empty text={searching ? 'Ninguna tarea coincide.' : 'Nada completado todavía'} /> : null}
        {list.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            now={now}
            area={areas.get(t.area_id)}
            requester={t.requester_id ? requesters.get(t.requester_id) : undefined}
            workType={t.work_type_id ? workTypes.get(t.work_type_id) : undefined}
            actions={t.status === 'done' ? [{ label: 'Reabrir', onPress: () => void act(() => q.reopenTask(t.id)), testID: 'reopen' }] : []}
            onOpen={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })}
            // Borrar solo tareas cerradas: una abierta encontrada por búsqueda se borra desde su detalle (security-review).
            onDelete={
              t.status === 'done'
                ? async () => {
                    if (await confirmAsync('Borrar tarea', deleteTaskMessage(t.total_clock_seconds), 'Borrar')) await act(() => q.deleteTask(t.id));
                  }
                : undefined
            }
          />
        ))}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  range: { fontFamily: fonts.textMedium, fontSize: 13, color: colors.textSecondary },
});
