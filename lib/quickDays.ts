/**
 * "Agregar días" (P-019): tiempo disperso capturado como duración por día, sin horas de inicio ni
 * fin. Cada día se guarda como un tramo cerrado marcado `duration_only`, que por convención
 * arranca a las 09:00 (America/Mexico_City) y termina 09:00 + duración. Si el día es hoy y ese fin
 * todavía no llega, el tramo se recorre hacia atrás para terminar "ahora" (nunca en el futuro).
 * La base no reparte estos tramos entre tareas simultáneas: valen su duración completa en su día
 * (ADR-0016). Funciones puras: se prueban con jest.
 */
import { clockFromParts, clockParts, normalizeClock } from './calendar';
import { floorToStep } from './pastWork';
import { formatBusinessTime, formatHm, parseBusinessDateTime, toBusinessDate } from './time';

/** Hora de inicio por convención de un tramo "duración". */
export const QUICK_DAY_START = '09:00';
export const QUICK_DAY_MIN_MINUTES = 5;
/** 15 h: desde las 09:00 el tramo nunca cruza la medianoche. */
export const QUICK_DAY_MAX_MINUTES = 15 * 60;
export const QUICK_DAY_DEFAULT_MINUTES = 60;

export interface QuickDay {
  /** 'YYYY-MM-DD' (America/Mexico_City). */
  day: string;
  minutes: number;
}

/** 'HH:mm' del selector de duración → minutos; null si no es válida. */
export function durationToMinutes(hm: string): number | null {
  const n = normalizeClock(hm);
  if (!n) return null;
  const { hour, minute } = clockParts(n);
  return hour * 60 + minute;
}

/** Minutos → 'HH:mm' para el selector de duración (recortado a 23:55). */
export function minutesToDuration(minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 55, Math.round(minutes)));
  return clockFromParts(Math.floor(m / 60), m % 60);
}

/** Marca o desmarca un día; devuelve la lista ordenada. Un día nuevo toma la duración por defecto. */
export function toggleDay(days: QuickDay[], day: string, defaultMinutes: number): QuickDay[] {
  const next = days.some((d) => d.day === day) ? days.filter((d) => d.day !== day) : [...days, { day, minutes: defaultMinutes }];
  return next.sort((a, b) => a.day.localeCompare(b.day));
}

export function setDayMinutes(days: QuickDay[], day: string, minutes: number): QuickDay[] {
  return days.map((d) => (d.day === day ? { ...d, minutes } : d));
}

export const quickDaysTotalSeconds = (days: QuickDay[]) => days.reduce((s, d) => s + d.minutes * 60, 0);

export const QUICK_DAY_ERRORS = {
  empty: 'Elige al menos un día.',
  future: 'Los días no pueden estar en el futuro.',
  range: 'La duración por día va de 5 minutos a 15 horas.',
} as const;

/** Mensaje si a hoy todavía no le caben esas horas ("Hoy solo han pasado 2h 10m"). */
export const notElapsedMessage = (elapsedSeconds: number) => `Hoy solo han pasado ${formatHm(elapsedSeconds)}: baja la duración de hoy.`;

export interface QuickEntry {
  started_at: string;
  ended_at: string;
  note: null;
  duration_only: true;
}

/**
 * Tramo de un día: 09:00 → 09:00 + duración. Si el día es hoy y ese fin queda en el futuro, termina
 * en "ahora" (redondeado a 5 min hacia abajo) y empieza `minutes` antes; null si ni así cabe en el día.
 */
export function quickDayEntry(d: QuickDay, now: Date): QuickEntry | null {
  const start = parseBusinessDateTime(`${d.day} ${QUICK_DAY_START}`);
  if (!start) return null;
  const ms = d.minutes * 60_000;
  let s = start.getTime();
  if (s + ms > now.getTime()) {
    const end = floorToStep(now).getTime();
    s = end - ms;
    if (toBusinessDate(new Date(s)) !== d.day || toBusinessDate(new Date(end)) !== d.day) return null;
  }
  return { started_at: new Date(s).toISOString(), ended_at: new Date(s + ms).toISOString(), note: null, duration_only: true };
}

/** Valida la selección como lo hará el guardado; devuelve el mensaje de error o null. */
export function validateQuickDays(days: QuickDay[], now: Date): string | null {
  if (days.length === 0) return QUICK_DAY_ERRORS.empty;
  const today = toBusinessDate(now);
  for (const d of days) {
    if (!Number.isInteger(d.minutes) || d.minutes < QUICK_DAY_MIN_MINUTES || d.minutes > QUICK_DAY_MAX_MINUTES) return QUICK_DAY_ERRORS.range;
    if (d.day > today) return QUICK_DAY_ERRORS.future;
    if (!quickDayEntry(d, now)) {
      const midnight = parseBusinessDateTime(`${today} 00:00`);
      return notElapsedMessage(midnight ? Math.max(0, Math.floor((floorToStep(now).getTime() - midnight.getTime()) / 1000)) : 0);
    }
  }
  return null;
}

/** Tramos listos para guardar (los inválidos se omiten: valida antes con validateQuickDays). */
export function quickDayEntries(days: QuickDay[], now: Date): QuickEntry[] {
  return days.map((d) => quickDayEntry(d, now)).filter((e): e is QuickEntry => e !== null);
}

/** 'HH:mm' de inicio y fin de un tramo guardado, para mostrarlo en el borrador de "Ya la hice". */
export function quickEntryClock(e: QuickEntry): { date: string; start: string; end: string } {
  const s = new Date(e.started_at);
  return { date: toBusinessDate(s), start: formatBusinessTime(s), end: formatBusinessTime(new Date(e.ended_at)) };
}
