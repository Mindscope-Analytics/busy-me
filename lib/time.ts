/**
 * Fechas y tiempos de negocio. Zona horaria fija: America/Mexico_City (nunca la del dispositivo).
 * Funciones puras, sin dependencias: se prueban con jest.
 */
export const BUSINESS_TZ = 'America/Mexico_City';

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hmFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: BUSINESS_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** 'YYYY-MM-DD' del instante dado en America/Mexico_City. */
export function toBusinessDate(at: Date): string {
  return ymdFormatter.format(at); // en-CA produce YYYY-MM-DD
}

/** Hora local de negocio (0-23) del instante dado. */
export function businessHour(at: Date): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: BUSINESS_TZ, hour: 'numeric', hour12: false }).format(at);
  return Number(h) % 24;
}

/** 'HH:mm' en America/Mexico_City. */
export function formatBusinessTime(at: Date): string {
  return hmFormatter.format(at).replace(/^24/, '00');
}

/** Días calendario entre hoy (negocio) y due ('YYYY-MM-DD'). Negativo = vencida. */
export function daysToDue(due: string | null | undefined, now: Date): number | null {
  if (!due) return null;
  const [y, m, d] = due.split('-').map(Number);
  const [ty, tm, td] = toBusinessDate(now).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

/** Suma días a una fecha 'YYYY-MM-DD' (calendario, sin zona). */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Días calendario de `from` a `to` ('YYYY-MM-DD'); negativo si `to` es anterior. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function isValidYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** 'vence en 2 d' · 'vence hoy' · 'vencida hace 1 d' · '' si no hay fecha. */
export function dueLabel(days: number | null): string {
  if (days === null) return '';
  if (days === 0) return 'vence hoy';
  if (days === 1) return 'vence mañana';
  if (days > 0) return `vence en ${days} d`;
  return `vencida hace ${-days} d`;
}

export type DueTone = 'overdue' | 'soon' | 'ok' | 'none';
/** Semáforo: vencida (rojo), ≤ 3 días (ámbar), resto. */
export function dueTone(days: number | null): DueTone {
  if (days === null) return 'none';
  if (days < 0) return 'overdue';
  if (days <= 3) return 'soon';
  return 'ok';
}

/** Segundos → 'H:MM:SS' (cronómetro en vivo). */
export function formatHms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Segundos → 'Xh Ym' (acumulados). 0 → '0m'. */
export function formatHm(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Segundos transcurridos desde un ISO hasta `now` (nunca negativos). */
export function secondsSince(iso: string | null, now: Date): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000));
}

/** 'YYYY-MM-DD HH:mm' del instante dado en America/Mexico_City (para editar tramos). */
export function formatBusinessDateTime(at: Date): string {
  return `${toBusinessDate(at)} ${formatBusinessTime(at)}`;
}

/**
 * 'Mar 8 dic 08:00' del instante dado en America/Mexico_City, para leer (no para editar); lleva
 * el año si no es el de `now`: 'Lun 8 dic 2025 08:00'.
 */
export function formatDayTime(at: Date, now: Date = new Date()): string {
  const ymd = toBusinessDate(at);
  const year = ymd.slice(0, 4) === toBusinessDate(now).slice(0, 4) ? '' : ` ${ymd.slice(0, 4)}`;
  return `${formatWeekdayDate(ymd)}${year} ${formatBusinessTime(at)}`;
}

/** Desfase (minutos) de America/Mexico_City respecto a UTC para un instante dado. */
function businessOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/**
 * 'YYYY-MM-DD HH:mm' interpretado en America/Mexico_City → Date. null si el formato no es válido.
 * Resuelve el desfase con Intl (no asume UTC-6 fijo).
 */
export function parseBusinessDateTime(input: string): Date | null {
  const m = input.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m || !isValidYmd(m[1])) return null;
  const [y, mo, d] = m[1].split('-').map(Number);
  const h = Number(m[2]);
  const mi = Number(m[3]);
  if (h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = businessOffsetMinutes(new Date(guess));
  const utc = guess - offset * 60_000;
  // Segundo paso por si el desfase cambia justo en ese instante (DST histórico).
  const offset2 = businessOffsetMinutes(new Date(utc));
  return new Date(guess - offset2 * 60_000);
}

const dayLabelFormatter = new Intl.DateTimeFormat('es-MX', { timeZone: BUSINESS_TZ, weekday: 'long', day: 'numeric', month: 'short' });
const dayLabelLongFormatter = new Intl.DateTimeFormat('es-MX', { timeZone: BUSINESS_TZ, weekday: 'long', day: 'numeric', month: 'long' });
const shortDateFormatter = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const weekdayShortFormatter = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

function part(parts: Intl.DateTimeFormatPart[], t: Intl.DateTimeFormatPartTypes): string {
  return (parts.find((p) => p.type === t)?.value ?? '').replace(/\.$/, '');
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cabecera de "Ahora": 'Martes 1 dic' (short) o 'Martes 1 de diciembre' (long), en America/Mexico_City. */
export function formatBusinessDayLabel(at: Date, style: 'short' | 'long' = 'short'): string {
  const parts = (style === 'long' ? dayLabelLongFormatter : dayLabelFormatter).formatToParts(at);
  const weekday = cap(part(parts, 'weekday'));
  const day = part(parts, 'day');
  const month = part(parts, 'month');
  return style === 'long' ? `${weekday} ${day} de ${month}` : `${weekday} ${day} ${month}`;
}

/** 'YYYY-MM-DD' → '5 dic' (tabla de escritorio). Vacío si la fecha no es válida. */
export function formatShortDate(ymd: string): string {
  if (!isValidYmd(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const parts = shortDateFormatter.formatToParts(new Date(Date.UTC(y, m - 1, d)));
  return `${part(parts, 'day')} ${part(parts, 'month')}`;
}

/** 'YYYY-MM-DD' → 'Lun 30 nov' (chip de fecha elegida). Vacío si no es válida. */
export function formatWeekdayDate(ymd: string): string {
  if (!isValidYmd(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const parts = weekdayShortFormatter.formatToParts(new Date(Date.UTC(y, m - 1, d)));
  return `${cap(part(parts, 'weekday'))} ${part(parts, 'day')} ${part(parts, 'month')}`;
}

/**
 * Rango de fechas 'YYYY-MM-DD' legible: '1 oct – 31 dic 2026', '3 nov 2025 – 2 ene 2026' si cruza
 * de año, '3 dic 2026' si es un solo día. Vacío si alguna fecha no es válida.
 */
export function formatDateRange(from: string, to: string): string {
  if (!isValidYmd(from) || !isValidYmd(to)) return '';
  const y1 = from.slice(0, 4);
  const y2 = to.slice(0, 4);
  if (from === to) return `${formatShortDate(from)} ${y1}`;
  if (y1 === y2) return `${formatShortDate(from)} – ${formatShortDate(to)} ${y2}`;
  return `${formatShortDate(from)} ${y1} – ${formatShortDate(to)} ${y2}`;
}

/** Próximo viernes estricto (si hoy es viernes, el de la semana siguiente). */
export function nextFriday(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const delta = (5 - dow + 7) % 7 || 7;
  return addDays(ymd, delta);
}
