/**
 * Formulario "Ya la hice" (P-013): tramos en borrador (fecha + HH:mm en America/Mexico_City),
 * conversión a instantes y las mismas validaciones que register_past_task en la base, para
 * avisar antes de llamar. Funciones puras: se prueban con jest.
 */
import { addMinutesClamped, isValidClock, normalizeClock } from './calendar';
import { addDays, daysBetween, formatBusinessTime, formatHm, parseBusinessDateTime, toBusinessDate } from './time';

export interface DraftEntry {
  /** 'YYYY-MM-DD' del inicio. */
  date: string;
  /** 'HH:mm'. */
  start: string;
  /** 'HH:mm'. */
  end: string;
  /** 'YYYY-MM-DD' del fin si termina otro día (cronómetro nocturno); por defecto = date. */
  endDate?: string;
  note?: string;
}

export interface DraftMoment {
  date: string;
  time: string;
}

export interface IsoEntry {
  started_at: string;
  ended_at: string;
  note: string | null;
}

/** Instante ISO de (fecha, hora) de negocio; null si algo no es válido. */
export function momentToDate(m: DraftMoment): Date | null {
  const t = normalizeClock(m.time);
  if (!t) return null;
  return parseBusinessDateTime(`${m.date} ${t}`);
}

export function entryToIso(e: DraftEntry): IsoEntry | null {
  const s = momentToDate({ date: e.date, time: e.start });
  const en = momentToDate({ date: e.endDate ?? e.date, time: e.end });
  if (!s || !en) return null;
  const note = (e.note ?? '').trim();
  return { started_at: s.toISOString(), ended_at: en.toISOString(), note: note === '' ? null : note };
}

/** Borrador a partir de un tramo guardado (ISO) para editarlo con los pickers. */
export function entryFromIso(started_at: string, ended_at: string, note: string | null = null): DraftEntry {
  const s = new Date(started_at);
  const e = new Date(ended_at);
  const date = toBusinessDate(s);
  const endDate = toBusinessDate(e);
  return { date, start: formatBusinessTime(s), end: formatBusinessTime(e), endDate: endDate === date ? undefined : endDate, note: note ?? undefined };
}

/** Redondea hacia abajo a múltiplos de 5 min: la hora "ahora" nunca queda en el futuro. */
export function floorToStep(at: Date, stepMinutes = 5): Date {
  const ms = stepMinutes * 60_000;
  return new Date(Math.floor(at.getTime() / ms) * ms);
}

/** Primer tramo por defecto: hoy, la última hora completa hasta ahora (redondeado a 5 min). */
export function defaultEntry(now: Date): DraftEntry {
  const end = floorToStep(now);
  const start = new Date(end.getTime() - 3_600_000);
  const date = toBusinessDate(end);
  const startDate = toBusinessDate(start);
  // Poco después de medianoche "hace una hora" cae en ayer: el tramo cruza el día (endDate = hoy).
  return { date: startDate, start: formatBusinessTime(start), end: formatBusinessTime(end), endDate: startDate === date ? undefined : date };
}

/**
 * Cambia la fecha de inicio de un tramo. Un tramo "mismo día" no tiene endDate y el fin la sigue
 * solo; uno que termina otro día conserva su duración en días (el fin se mueve con el inicio).
 * Antes de P-017 el fin se quedaba fijo: elegir 2 oct, "Termina otro día" (3 oct) y corregir a
 * 1 oct dejaba un tramo de 49 h.
 */
export function withStartDate(e: DraftEntry, date: string): DraftEntry {
  if (!e.endDate) return { ...e, date };
  const span = daysBetween(e.date, e.endDate);
  return { ...e, date, endDate: addDays(date, Math.max(1, span)) };
}

/** Segundos que dura un tramo; 0 si no es válido o el fin no es posterior al inicio. */
export function entrySeconds(e: DraftEntry): number {
  const r = entryToIso(e);
  if (!r) return 0;
  return Math.max(0, Math.floor((new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 1000));
}

/** A partir de aquí un tramo es sospechoso: se avisa junto a la duración y se confirma al guardar. */
export const LONG_ENTRY_SECONDS = 12 * 3600;

export const isLongEntry = (e: DraftEntry) => entrySeconds(e) > LONG_ENTRY_SECONDS;

/** Mensaje de confirmación para el tramo más largo (> 12 h); null si ninguno lo es. */
export function longEntryQuestion(entries: DraftEntry[]): string | null {
  const longest = entries.map(entrySeconds).reduce((a, b) => Math.max(a, b), 0);
  if (longest <= LONG_ENTRY_SECONDS) return null;
  return `Un tramo dura ${formatHm(longest)}. ¿Es correcto?`;
}

/** Tramo siguiente: mismo día, arranca donde terminó el anterior y dura una hora (recortado al día). */
export function nextEntry(prev: DraftEntry): DraftEntry {
  const start = normalizeClock(prev.end) ?? '09:00';
  return { date: prev.endDate ?? prev.date, start, end: addMinutesClamped(start, 60) };
}

export const PAST_WORK_ERRORS = {
  invalid: 'Revisa la fecha y las horas del tramo.',
  order: 'El fin de cada tramo debe ser posterior a su inicio.',
  future: 'Los tramos no pueden estar en el futuro.',
  overlap: 'Hay tramos que se traslapan.',
  completedInvalid: 'Revisa la fecha y hora de término.',
  completedFuture: 'La fecha de término no puede estar en el futuro.',
  completedBeforeStart: 'La fecha de término no puede ser anterior al inicio del primer tramo.',
  empty: 'Agrega al menos un tramo.',
} as const;

/**
 * Valida los tramos y la fecha de término como lo hará la base (register_past_task). Devuelve el
 * mensaje de error o null si todo está bien.
 */
export function validatePastWork(entries: DraftEntry[], completed: DraftMoment | null, now: Date): string | null {
  if (entries.length === 0) return PAST_WORK_ERRORS.empty;
  const iso: { s: number; e: number }[] = [];
  for (const d of entries) {
    if (!isValidClock(d.start) || !isValidClock(d.end)) return PAST_WORK_ERRORS.invalid;
    const r = entryToIso(d);
    if (!r) return PAST_WORK_ERRORS.invalid;
    const s = new Date(r.started_at).getTime();
    const e = new Date(r.ended_at).getTime();
    if (e <= s) return PAST_WORK_ERRORS.order;
    if (e > now.getTime()) return PAST_WORK_ERRORS.future;
    iso.push({ s, e });
  }
  for (let i = 0; i < iso.length; i++) {
    for (let j = i + 1; j < iso.length; j++) {
      if (iso[i].s < iso[j].e && iso[j].s < iso[i].e) return PAST_WORK_ERRORS.overlap;
    }
  }
  if (completed) {
    const c = momentToDate(completed);
    if (!c) return PAST_WORK_ERRORS.completedInvalid;
    if (c.getTime() > now.getTime()) return PAST_WORK_ERRORS.completedFuture;
    const first = Math.min(...iso.map((x) => x.s));
    if (c.getTime() < first) return PAST_WORK_ERRORS.completedBeforeStart;
  }
  return null;
}

/** Inicio y término de una tarea (editor del detalle): inicio ≤ término, nada en el futuro. */
export function validateTaskTimes(start: DraftMoment, end: DraftMoment, now: Date): string | null {
  const s = momentToDate(start);
  const e = momentToDate(end);
  if (!s || !e) return PAST_WORK_ERRORS.completedInvalid;
  if (s.getTime() > now.getTime() || e.getTime() > now.getTime()) return PAST_WORK_ERRORS.completedFuture;
  if (e.getTime() < s.getTime()) return PAST_WORK_ERRORS.completedBeforeStart;
  return null;
}

export const TIMER_END_ERRORS = {
  invalid: 'Revisa la fecha y la hora de fin.',
  beforeStart: 'El fin debe ser posterior al inicio del tramo.',
  future: 'El fin no puede estar en el futuro.',
} as const;

/**
 * Fin propuesto al corregir un cronómetro olvidado (P-018): una hora después del inicio, en
 * múltiplos de 5 min y nunca en el futuro. Es solo el punto de partida de los pickers.
 */
export function defaultTimerEnd(startIso: string, now: Date): DraftMoment {
  const start = new Date(startIso).getTime();
  // Techo a 5 min desde el inicio para que el fin propuesto siempre quede después de él.
  const step = 5 * 60_000;
  const proposed = Math.ceil((start + 3_600_000) / step) * step;
  const end = new Date(Math.min(proposed, floorToStep(now).getTime()));
  return { date: toBusinessDate(end), time: formatBusinessTime(end) };
}

/** Valida el fin elegido para un tramo abierto: posterior a su inicio y no en el futuro. */
export function validateTimerEnd(startIso: string, end: DraftMoment, now: Date): string | null {
  const e = momentToDate(end);
  if (!e) return TIMER_END_ERRORS.invalid;
  if (e.getTime() <= new Date(startIso).getTime()) return TIMER_END_ERRORS.beforeStart;
  if (e.getTime() > now.getTime()) return TIMER_END_ERRORS.future;
  return null;
}

export const EARLIER_START_ERRORS = {
  invalid: 'Revisa la fecha y la hora de inicio.',
  future: 'El inicio no puede estar en el futuro.',
} as const;

/** "Empezó antes" (P-019): inicio propuesto = ahora, redondeado a 5 min hacia abajo. */
export function defaultStartMoment(now: Date): DraftMoment {
  const at = floorToStep(now);
  return { date: toBusinessDate(at), time: formatBusinessTime(at) };
}

/** Valida el inicio de una tarea que ya empezó: fecha y hora válidas y no en el futuro (como create_started_task). */
export function validateEarlierStart(start: DraftMoment, now: Date): string | null {
  const s = momentToDate(start);
  if (!s) return EARLIER_START_ERRORS.invalid;
  if (s.getTime() > now.getTime()) return EARLIER_START_ERRORS.future;
  return null;
}

/** Segundos transcurridos desde el inicio elegido; 0 si no es válido o está en el futuro. */
export function earlierStartSeconds(start: DraftMoment, now: Date): number {
  const s = momentToDate(start);
  return s ? Math.max(0, Math.floor((now.getTime() - s.getTime()) / 1000)) : 0;
}

/** Confirmación si el inicio fue hace más de 12 h (misma guarda que los tramos largos); null si no. */
export function longStartQuestion(start: DraftMoment, now: Date): string | null {
  const seconds = earlierStartSeconds(start, now);
  if (seconds <= LONG_ENTRY_SECONDS) return null;
  return `El cronómetro arrancará con ${formatHm(seconds)}. ¿Es correcto?`;
}

/** Fin del último tramo (por orden de fin) como momento de negocio: valor por defecto del término. */
export function lastEndMoment(entries: DraftEntry[]): DraftMoment | null {
  let best: { t: number; m: DraftMoment } | null = null;
  for (const d of entries) {
    const r = entryToIso(d);
    if (!r) continue;
    const t = new Date(r.ended_at).getTime();
    if (!best || t > best.t) best = { t, m: { date: d.endDate ?? d.date, time: normalizeClock(d.end) ?? d.end } };
  }
  return best?.m ?? null;
}

/** Segundos sumados de los tramos válidos (para "Total Xh Ym" en el formulario). */
export function totalSeconds(entries: DraftEntry[]): number {
  let s = 0;
  for (const d of entries) {
    const r = entryToIso(d);
    if (!r) continue;
    const dur = (new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 1000;
    if (dur > 0) s += dur;
  }
  return Math.floor(s);
}
