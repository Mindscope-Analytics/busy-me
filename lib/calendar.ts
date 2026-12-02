/**
 * Calendario mensual y horas HH:mm para los pickers (P-013). Funciones puras sobre cadenas
 * 'YYYY-MM-DD' y 'HH:mm'; semana que empieza en lunes; nombres en español. Sin dependencias.
 */
import { addDays, isValidYmd } from './time';

export const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] as const;
/** Lunes primero. */
export const WEEKDAYS_ES = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'] as const;

export interface YearMonth {
  year: number;
  /** 1–12 */
  month: number;
}

export function yearMonthOf(ymd: string): YearMonth {
  const [y, m] = ymd.split('-').map(Number);
  return { year: y, month: m };
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** 'Diciembre 2026'. */
export function monthLabel({ year, month }: YearMonth): string {
  const name = MONTHS_ES[month - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export function daysInMonth({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Rejilla del mes: filas de 7 celdas (lunes → domingo) con 'YYYY-MM-DD' o null fuera del mes.
 * Siempre entre 4 y 6 filas, las necesarias.
 */
export function monthGrid(ym: YearMonth): (string | null)[][] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const first = new Date(Date.UTC(ym.year, ym.month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // 0 = lunes
  const total = daysInMonth(ym);
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= total; d++) cells.push(`${ym.year}-${pad(ym.month)}-${pad(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** '15 de diciembre de 2026' (etiqueta accesible de cada día). */
export function longDateLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} de ${MONTHS_ES[m - 1]} de ${y}`;
}

/** 'HH:mm' válida (00:00–23:59); admite un dígito ('9:5'). */
export function isValidClock(hm: string): boolean {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(hm.trim());
  if (!m) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

/** Normaliza '9:5' → '09:05'. null si no es válida. */
export function normalizeClock(hm: string): string | null {
  if (!isValidClock(hm)) return null;
  const [h, m] = hm.trim().split(':').map(Number);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function clockParts(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(':').map(Number);
  return { hour: h, minute: m };
}

export function clockFromParts(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Suma minutos a 'HH:mm' dentro del día (se recorta a 23:59 / 00:00). */
export function addMinutesClamped(hm: string, minutes: number): string {
  const { hour, minute } = clockParts(hm);
  const t = Math.min(23 * 60 + 59, Math.max(0, hour * 60 + minute + minutes));
  return clockFromParts(Math.floor(t / 60), t % 60);
}

export const CLOCK_STEP_MINUTES = 5;
export const HOURS = Array.from({ length: 24 }, (_, i) => i);
export const MINUTE_STEPS = Array.from({ length: 60 / CLOCK_STEP_MINUTES }, (_, i) => i * CLOCK_STEP_MINUTES);

/** ymd ± 1 día, útil para "ayer". */
export const previousDay = (ymd: string) => addDays(ymd, -1);

export { isValidYmd };
