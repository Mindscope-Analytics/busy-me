/**
 * Lógica pura del tablero "Ahora": agrupación, orden y avisos de cronómetro olvidado. Sin React
 * ni Supabase: se prueba con jest. Cada tarea cae en exactamente una sección (sin sugeridas que
 * dupliquen tarjetas, P-010). El orden de las secciones abiertas es compareBoardOrder (P-016).
 */
import type { BoardTask } from './types';
import { businessHour, secondsSince } from './time';

export interface BoardGroups {
  /** started + cronómetro abierto. */
  active: BoardTask[];
  /** started sin cronómetro. */
  pending: BoardTask[];
  /** backlog. */
  backlog: BoardTask[];
  /** done, más reciente primero. */
  done: BoardTask[];
}

/**
 * Orden por defecto de Activas, Pendientes y Por iniciar (P-016): prioridad (Alta primero) →
 * vencimiento ascendente (vencidas y más próximas primero; sin fecha al final) → creación.
 * due_date es YYYY-MM-DD, así que el orden lexicográfico es el cronológico. Es el mismo en
 * celular y escritorio y no depende de `now`: el filtro de área se aplica antes, en groupTasks.
 */
export function compareBoardOrder(a: BoardTask, b: BoardTask): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.due_date !== b.due_date) {
    if (a.due_date === null) return 1;
    if (b.due_date === null) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  }
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

export function groupTasks(tasks: BoardTask[], now: Date, areaId: string | null = null): BoardGroups {
  const visible = areaId ? tasks.filter((t) => t.area_id === areaId) : tasks;
  const active = visible.filter((t) => t.status === 'started' && t.is_active).sort(compareBoardOrder);
  const pending = visible.filter((t) => t.status === 'started' && !t.is_active).sort(compareBoardOrder);
  const backlog = visible.filter((t) => t.status === 'backlog').sort(compareBoardOrder);
  const done = visible
    .filter((t) => t.status === 'done')
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  return { active, pending, backlog, done };
}

/** Completadas de los últimos `days` días (por completed_at). */
export function recentlyDone(done: BoardTask[], now: Date, days = 30): BoardTask[] {
  const cutoff = now.getTime() - days * 86_400_000;
  return done.filter((t) => t.completed_at !== null && new Date(t.completed_at).getTime() >= cutoff);
}

/** Segundos de reloj a mostrar: cerrados + lo que lleva el cronómetro abierto (sin drift). */
export function displayedClockSeconds(task: BoardTask, now: Date): number {
  return task.closed_clock_seconds + (task.is_active ? secondsSince(task.active_since, now) : 0);
}

export const FORGOTTEN_AFTER_SECONDS = 4 * 3600;
export const LATE_EVENING_HOUR = 21;
export const PARALLEL_CONFIRM_FROM = 4;

/** Tareas activas desde hace ≥ 4 h: candidatas a "¿Sigues en esto?". */
export function forgottenTimers(active: BoardTask[], now: Date): BoardTask[] {
  return active.filter((t) => secondsSince(t.active_since, now) >= FORGOTTEN_AFTER_SECONDS);
}

/** Instante en que la tarea cumplió 4 h activa (para "Cortar a las HH:mm"). */
export function forgottenCutoff(task: BoardTask): Date | null {
  if (!task.active_since) return null;
  return new Date(new Date(task.active_since).getTime() + FORGOTTEN_AFTER_SECONDS * 1000);
}

/** Umbral por defecto (horas) del aviso "¿lo dejaste prendido?" en la tarjeta activa (P-018). */
export const DEFAULT_STALE_TIMER_HOURS = 10;
/** Opciones del umbral en Ajustes; la base acepta cualquier entero de 1 a 48. */
export const STALE_TIMER_HOUR_OPTIONS = [4, 6, 8, 10, 12, 16, 24] as const;

/** Umbral válido (entero 1–48) o el valor por defecto. */
export function normalizeStaleHours(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 48 ? value : DEFAULT_STALE_TIMER_HOURS;
}

/**
 * Horas enteras que lleva abierto el cronómetro de la tarea si ya alcanzó el umbral; null si no
 * está activa o aún no llega. Con 16 h 56 min devuelve 16 ("Lleva 16 h corriendo").
 */
export function staleTimerHours(task: BoardTask, now: Date, thresholdHours: number = DEFAULT_STALE_TIMER_HOURS): number | null {
  if (!task.is_active || !task.active_since) return null;
  const seconds = secondsSince(task.active_since, now);
  return seconds >= thresholdHours * 3600 ? Math.floor(seconds / 3600) : null;
}

/** true si son las 21:00 o más en America/Mexico_City y hay tareas activas. */
export function isLateEveningWithActive(active: BoardTask[], now: Date): boolean {
  return active.length > 0 && businessHour(now) >= LATE_EVENING_HOUR;
}

/** true si activar una más obliga a confirmar (sería la 4ª simultánea o más). */
export function needsParallelConfirm(activeCount: number): boolean {
  return activeCount + 1 >= PARALLEL_CONFIRM_FROM;
}

/** Al traslapar tareas (P-020): repartir el tiempo entre ellas o contarlo completo en cada una. */
export const OVERLAP_MODES = ['split', 'full'] as const;
export type OverlapMode = (typeof OVERLAP_MODES)[number];
export const DEFAULT_OVERLAP_MODE: OverlapMode = 'split';
export function normalizeOverlapMode(value: unknown): OverlapMode {
  return value === 'full' ? 'full' : DEFAULT_OVERLAP_MODE;
}

/** Fila de v_time_allocated reducida al día de hoy (lib/queries.fetchTodayAllocated). */
export interface TodayRow {
  task_id: string;
  allocated_seconds: number;
}

/**
 * Segundos trabajados hoy (repartidos entre tareas simultáneas), opcionalmente de un área.
 * La vista ya cuenta los tramos abiertos hasta el instante del fetch; desde entonces el total
 * crece 1 s por segundo mientras haya alguna activa (el reparto no cambia la suma), y un área
 * recibe la fracción de activas que le pertenecen. Con overlapMode 'full' cada tarea activa suma
 * su segundo completo: el total crece tantos segundos como activas haya (en el área, las suyas).
 */
export function todaySeconds(rows: TodayRow[], tasks: BoardTask[], now: Date, fetchedAt: Date, areaId: string | null = null, overlapMode: OverlapMode = DEFAULT_OVERLAP_MODE): number {
  const areaOf = new Map(tasks.map((t) => [t.id, t.area_id]));
  const base = rows.filter((r) => !areaId || areaOf.get(r.task_id) === areaId).reduce((s, r) => s + r.allocated_seconds, 0);
  const active = tasks.filter((t) => t.status === 'started' && t.is_active);
  if (active.length === 0) return base;
  const elapsed = Math.max(0, Math.floor((now.getTime() - fetchedAt.getTime()) / 1000));
  const inScope = areaId ? active.filter((t) => t.area_id === areaId).length : active.length;
  if (overlapMode === 'full') return base + elapsed * inScope;
  return base + Math.floor(elapsed * (inScope / active.length));
}

/** Tareas no cerradas por área (conteos de la barra lateral). */
export function openCountByArea(tasks: BoardTask[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tasks) if (t.status === 'backlog' || t.status === 'started') m.set(t.area_id, (m.get(t.area_id) ?? 0) + 1);
  return m;
}
