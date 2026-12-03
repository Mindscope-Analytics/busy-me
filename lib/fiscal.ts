/**
 * Periodos del reporte de Completadas (P-017): mes actual, trimestre fiscal actual y rango libre.
 * El año fiscal empieza en un mes configurable (por defecto octubre): FY27 = 1 oct 2026 – 30 sep
 * 2027, Q1 oct–dic, Q2 ene–mar, Q3 abr–jun, Q4 jul–sep. El nombre del año fiscal es el del año
 * calendario en que termina; si empieza en enero coincide con el calendario. Funciones puras
 * sobre 'YYYY-MM-DD' (día de negocio en America/Mexico_City); se prueban con jest.
 */
import { MONTHS_ES } from './calendar';
import { formatDateRange, formatShortDate, isValidYmd } from './time';

export const DEFAULT_FISCAL_START_MONTH = 10;

export type PeriodKind = 'month' | 'quarter' | 'custom';

export interface Period {
  kind: PeriodKind;
  /** 'YYYY-MM-DD' inclusive. */
  from: string;
  /** 'YYYY-MM-DD' inclusive. */
  to: string;
  /** 'Q1 FY27' · 'Mes actual' · 'Fechas'. */
  label: string;
}

export interface FiscalQuarter {
  /** Año fiscal (el calendario en que termina): 27 para FY27. */
  fy: number;
  q: 1 | 2 | 3 | 4;
  from: string;
  to: string;
  /** 'Q1 FY27'. */
  label: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const firstDay = (y: number, m: number) => `${y}-${pad(m)}-01`;
const lastDay = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;

/** Normaliza el mes de inicio a 1–12 (cualquier otra cosa → octubre). */
export function normalizeStartMonth(m: number | null | undefined): number {
  return Number.isInteger(m) && (m as number) >= 1 && (m as number) <= 12 ? (m as number) : DEFAULT_FISCAL_START_MONTH;
}

/** Trimestre fiscal que contiene `ymd` con el año fiscal que empieza en `startMonth`. */
export function fiscalQuarterOf(ymd: string, startMonth = DEFAULT_FISCAL_START_MONTH): FiscalQuarter {
  const sm = normalizeStartMonth(startMonth);
  const [y, m] = ymd.split('-').map(Number);
  const offset = (m - sm + 12) % 12; // meses desde el inicio del año fiscal (0–11)
  const idx = Math.floor(offset / 3); // 0–3
  const q = (idx + 1) as 1 | 2 | 3 | 4;
  // Año calendario en que empezó este año fiscal.
  const fyStartYear = m >= sm ? y : y - 1;
  const fyEndYear = sm === 1 ? fyStartYear : fyStartYear + 1;
  const qStart = sm + idx * 3; // puede pasar de 12
  const qsY = fyStartYear + Math.floor((qStart - 1) / 12);
  const qsM = ((qStart - 1) % 12) + 1;
  const qEnd = qStart + 2;
  const qeY = fyStartYear + Math.floor((qEnd - 1) / 12);
  const qeM = ((qEnd - 1) % 12) + 1;
  const fy = fyEndYear % 100;
  return { fy, q, from: firstDay(qsY, qsM), to: lastDay(qeY, qeM), label: `Q${q} FY${pad(fy)}` };
}

/** Mes calendario que contiene `ymd`. */
export function monthPeriod(ymd: string): Period {
  const [y, m] = ymd.split('-').map(Number);
  return { kind: 'month', from: firstDay(y, m), to: lastDay(y, m), label: 'Mes actual' };
}

export function quarterPeriod(ymd: string, startMonth = DEFAULT_FISCAL_START_MONTH): Period {
  const fq = fiscalQuarterOf(ymd, startMonth);
  return { kind: 'quarter', from: fq.from, to: fq.to, label: fq.label };
}

/** Rango libre; si viene al revés se ordena. */
export function customPeriod(from: string, to: string): Period {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { kind: 'custom', from: a, to: b, label: 'Fechas' };
}

/** 'diciembre 2026' */
export function monthName(ymd: string): string {
  const [y, m] = ymd.split('-').map(Number);
  return `${MONTHS_ES[m - 1]} ${y}`;
}

/**
 * Encabezado siempre visible: 'Mostrando: Q1 FY27 · 1 oct – 31 dic 2026' ·
 * 'Mostrando: Mes actual · diciembre 2026' · 'Mostrando: Del 3 nov al 2 dic 2026'.
 */
export function periodHeading(p: Period): string {
  if (!isValidYmd(p.from) || !isValidYmd(p.to)) return 'Mostrando: rango inválido';
  if (p.kind === 'month') return `Mostrando: Mes actual · ${monthName(p.from)}`;
  if (p.kind === 'quarter') return `Mostrando: ${p.label} · ${formatDateRange(p.from, p.to)}`;
  const y1 = p.from.slice(0, 4);
  const y2 = p.to.slice(0, 4);
  if (p.from === p.to) return `Mostrando: ${formatShortDate(p.from)} ${y1}`;
  return y1 === y2 ? `Mostrando: Del ${formatShortDate(p.from)} al ${formatShortDate(p.to)} ${y2}` : `Mostrando: Del ${formatShortDate(p.from)} ${y1} al ${formatShortDate(p.to)} ${y2}`;
}

/** true si el día cae dentro del periodo (ambos extremos inclusive). */
export const inPeriod = (day: string, p: Pick<Period, 'from' | 'to'>) => day >= p.from && day <= p.to;
