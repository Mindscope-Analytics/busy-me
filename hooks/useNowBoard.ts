import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { groupTasks, needsParallelConfirm, staleTimerHours, todaySeconds } from '@/lib/board';
import { confirmAsync } from '@/lib/confirm';
import * as q from '@/lib/queries';
import type { Area, BoardTask, Client, Requester, WorkType } from '@/lib/types';

/**
 * Estado y acciones de la pantalla "Ahora", compartidos por el layout de celular y el de
 * escritorio. Toda acción pasa por las RPC (ADR-0006) a través de act().
 */
export function useNowBoard() {
  const now = useNow();
  const board = useBoard();
  const { tasks, catalogs, today, settings, areaFilter, act } = board;
  const groups = useMemo(() => groupTasks(tasks, now, areaFilter), [tasks, now, areaFilter]);
  // Las activas de TODAS las áreas: el filtro no debe esconder tareas al contar el paralelo.
  const activeTotal = useMemo(() => tasks.filter((t) => t.status === 'started' && t.is_active).length, [tasks]);
  const byId = useMemo(
    () => ({
      area: new Map<string, Area>(catalogs.areas.map((a) => [a.id, a])),
      requester: new Map<string, Requester>(catalogs.requesters.map((r) => [r.id, r])),
      workType: new Map<string, WorkType>(catalogs.workTypes.map((w) => [w.id, w])),
      client: new Map<string, Client>(catalogs.clients.map((c) => [c.id, c])),
    }),
    [catalogs]
  );
  const todayTotal = todaySeconds(today.rows, tasks, now, today.fetchedAt, null, settings.overlapMode);
  /** Horas de hoy por área con track_by_type (escritorio: "Hoy: 3h 12m · Área 2h 40m"). */
  const todayByArea = useMemo(
    () => catalogs.areas.filter((a) => a.track_by_type).map((a) => ({ area: a, seconds: todaySeconds(today.rows, tasks, now, today.fetchedAt, a.id, settings.overlapMode) })),
    [catalogs.areas, today, tasks, now, settings.overlapMode]
  );

  const activate = useCallback(
    async (task: BoardTask) => {
      if (needsParallelConfirm(activeTotal)) {
        const ok = await confirmAsync(
          'Varias tareas a la vez',
          `Ya tienes ${activeTotal} activas. ¿Activar también "${task.title}"? ${settings.overlapMode === 'full' ? 'El tiempo contará completo en cada una.' : 'El tiempo se repartirá entre todas.'}`,
          'Activar'
        );
        if (!ok) return;
      }
      await act(() => q.activateTask(task.id));
    },
    [act, activeTotal, settings.overlapMode]
  );
  const pause = useCallback((t: BoardTask) => act(() => q.pauseTask(t.id)), [act]);
  const complete = useCallback((t: BoardTask) => act(() => q.completeTask(t.id)), [act]);
  const start = useCallback((t: BoardTask) => act(() => q.startTask(t.id)), [act]);
  const pauseAll = useCallback(() => act(() => q.pauseAll()), [act]);
  const open = useCallback((t: BoardTask) => router.push({ pathname: '/task/[id]', params: { id: t.id } }), []);
  const newTask = useCallback(() => router.push('/task/new'), []);

  // Cronómetro olvidado (P-018): horas abiertas si ya pasó el umbral de Ajustes, y la tarea cuya
  // hora de fin se está corrigiendo (se cierra sola si deja de estar activa, p. ej. desde el celular).
  const staleHoursOf = useCallback((t: BoardTask) => staleTimerHours(t, now, settings.staleTimerHours), [now, settings.staleTimerHours]);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const fixing = useMemo(() => tasks.find((t) => t.id === fixingId && t.is_active) ?? null, [tasks, fixingId]);
  const fixTimer = useCallback((t: BoardTask | null) => setFixingId(t?.id ?? null), []);
  const saveTimerEnd = useCallback((t: BoardTask, end: Date) => act(() => q.cutTimerAt(t.id, end)), [act]);

  return { ...board, now, groups, activeTotal, byId, todayTotal, todayByArea, activate, pause, complete, start, pauseAll, open, newTask, staleHoursOf, fixing, fixTimer, saveTimerEnd };
}

export type NowBoard = ReturnType<typeof useNowBoard>;
