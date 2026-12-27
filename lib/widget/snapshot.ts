/**
 * Lógica pura del widget de Android (ADR-0018): de las tareas del tablero a lo que dibuja el
 * widget. Sin React, Supabase ni módulos nativos: se prueba con jest.
 */
import { compareBoardOrder, FORGOTTEN_AFTER_SECONDS, isLateEveningWithActive, needsParallelConfirm } from '@/lib/board';
import { formatBusinessTime, formatDayTime, secondsSince, toBusinessDate } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { colors, tintForDark } from '@/theme/tokens';

/** Acciones que el widget manda al manejador (OPEN_APP la resuelve Android sin JavaScript). */
export const WIDGET_ACTIONS = ['PAUSE', 'PAUSE_ALL', 'ACTIVATE', 'REFRESH'] as const;
export type WidgetAction = (typeof WIDGET_ACTIONS)[number];

export interface WidgetRequest {
  action: WidgetAction;
  taskId?: string;
}

export interface WidgetTask {
  id: string;
  title: string;
  /** Color del área, aclarado para fondo oscuro. */
  color: string;
  /** Activas: "desde 10:32"; pendientes: ''. */
  since: string;
  /** Horas enteras con el cronómetro abierto cuando ya son 4 o más ("lleva 5 h"); si no, null. */
  forgottenHours: number | null;
}

export type WidgetState =
  | { kind: 'ready'; active: WidgetTask[]; pending: WidgetTask[]; canActivate: boolean; notice: string | null; updatedAt: string }
  | { kind: 'busy'; message: string }
  | { kind: 'signed-out' }
  | { kind: 'failed'; message: string; retry: WidgetRequest };

/** Pendientes que caben con desplazamiento; el resto se ve en la app. */
export const MAX_PENDING = 8;

/** 'desde 10:32'; con fecha si empezó otro día: 'desde Mar 8 dic 18:10' (America/Mexico_City). */
export function sinceLabel(iso: string | null, now: Date): string {
  if (!iso) return '';
  const at = new Date(iso);
  return `desde ${toBusinessDate(at) === toBusinessDate(now) ? formatBusinessTime(at) : formatDayTime(at, now)}`;
}

function toWidgetTask(task: BoardTask, areaColors: ReadonlyMap<string, string>, now: Date): WidgetTask {
  const seconds = task.is_active ? secondsSince(task.active_since, now) : 0;
  return {
    id: task.id,
    title: task.title,
    color: tintForDark(areaColors.get(task.area_id) ?? colors.teal),
    since: task.is_active ? sinceLabel(task.active_since, now) : '',
    forgottenHours: seconds >= FORGOTTEN_AFTER_SECONDS ? Math.floor(seconds / 3600) : null,
  };
}

export function buildReadyState(
  tasks: BoardTask[],
  areas: readonly { id: string; color: string }[],
  now: Date,
  notice: string | null = null
): Extract<WidgetState, { kind: 'ready' }> {
  const started = tasks.filter((t) => t.status === 'started').sort(compareBoardOrder);
  const active = started.filter((t) => t.is_active);
  const pending = started.filter((t) => !t.is_active);
  const areaColors = new Map(areas.map((a) => [a.id, a.color]));
  const late = isLateEveningWithActive(active, now) ? 'Ya pasan de las 21:00 y sigue corriendo.' : null;
  return {
    kind: 'ready',
    active: active.map((t) => toWidgetTask(t, areaColors, now)),
    pending: pending.slice(0, MAX_PENDING).map((t) => toWidgetTask(t, areaColors, now)),
    // La app confirma antes de abrir la 4ª tarea en paralelo; el widget no puede preguntar, así que abre la app.
    canActivate: !needsParallelConfirm(active.length),
    notice: notice ?? late,
    updatedAt: formatBusinessTime(now),
  };
}

/** Valida lo que llega del toque (cadenas que pasaron por el Intent de Android). */
export function parseRequest(action: string | undefined, data: Record<string, unknown> | undefined): WidgetRequest {
  const known = WIDGET_ACTIONS.find((a) => a === action);
  if (!known) return { action: 'REFRESH' };
  const taskId = typeof data?.taskId === 'string' ? data.taskId : undefined;
  if ((known === 'PAUSE' || known === 'ACTIVATE') && !taskId) return { action: 'REFRESH' };
  return taskId ? { action: known, taskId } : { action: known };
}

export function busyMessage(request: WidgetRequest): string {
  if (request.action === 'ACTIVATE') return 'Activando…';
  if (request.action === 'REFRESH') return 'Actualizando…';
  return 'Pausando…';
}

export function failedMessage(request: WidgetRequest): string {
  if (request.action === 'ACTIVATE') return 'No pude confirmar que se activó.';
  if (request.action === 'REFRESH') return 'No pude leer tus tareas.';
  return 'No pude confirmar la pausa.';
}
