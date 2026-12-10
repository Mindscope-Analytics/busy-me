/**
 * Reporte de tiempo por periodo (P-017): agrega las filas de v_time_allocated (tiempo repartido
 * por día de negocio) por tarea, área y tipo de trabajo —y por tipo de cliente y cliente en las
 * áreas con campos comerciales (P-019)—, y arma el CSV. El periodo filtra por el
 * tiempo trabajado en el rango, no por completed_at: una tarea abierta con tramos en el rango
 * cuenta. Funciones puras: se prueban con jest.
 */
import { CLIENT_TYPES, commercialClient, commercialOpportunity } from './clients';
import { inPeriod, type Period } from './fiscal';
import type { Area, BoardTask, Client, ClientType, Requester, WorkType } from './types';

/** Fila de v_time_allocated reducida (lib/queries.fetchAllocatedRange). */
export interface AllocRow {
  task_id: string;
  /** 'YYYY-MM-DD' (America/Mexico_City). */
  day: string;
  allocated_seconds: number;
}

export interface Lookups {
  areas: Map<string, Area>;
  requesters: Map<string, Requester>;
  workTypes: Map<string, WorkType>;
  clients: Map<string, Client>;
}

export function lookupsOf(catalogs: { areas: Area[]; requesters: Requester[]; workTypes: WorkType[]; clients?: Client[] }): Lookups {
  return {
    areas: new Map(catalogs.areas.map((a) => [a.id, a])),
    requesters: new Map(catalogs.requesters.map((r) => [r.id, r])),
    workTypes: new Map(catalogs.workTypes.map((w) => [w.id, w])),
    clients: new Map((catalogs.clients ?? []).map((c) => [c.id, c])),
  };
}

export interface TaskReportRow {
  task: BoardTask;
  /** Segundos repartidos dentro del periodo. */
  seconds: number;
  /** Primer y último día con tiempo dentro del periodo. */
  firstDay: string;
  lastDay: string;
}

/**
 * Tiempo por tarea dentro del periodo (y del área si se filtra), de mayor a menor; empate por
 * último día trabajado. Las filas cuya tarea no está en `tasks` (borrada o cancelada) se omiten.
 */
export function reportByTask(rows: AllocRow[], tasks: BoardTask[], period: Period, areaId: string | null = null): TaskReportRow[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const acc = new Map<string, TaskReportRow>();
  for (const r of rows) {
    if (!inPeriod(r.day, period)) continue;
    const task = byId.get(r.task_id);
    if (!task || (areaId && task.area_id !== areaId)) continue;
    const cur = acc.get(task.id);
    if (cur) {
      cur.seconds += r.allocated_seconds;
      if (r.day < cur.firstDay) cur.firstDay = r.day;
      if (r.day > cur.lastDay) cur.lastDay = r.day;
    } else {
      acc.set(task.id, { task, seconds: r.allocated_seconds, firstDay: r.day, lastDay: r.day });
    }
  }
  return [...acc.values()].sort((a, b) => b.seconds - a.seconds || b.lastDay.localeCompare(a.lastDay) || a.task.title.localeCompare(b.task.title));
}

export interface ReportTotals {
  total: number;
  byArea: { area: Area; seconds: number }[];
  /** Solo áreas con desglose por tipo; 'Sin tipo' agrupa las tareas sin tipo. */
  byType: { area: Area; type: WorkType | null; seconds: number }[];
  /** Solo áreas con campos comerciales, en orden EU · SI · OEM; null agrupa las tareas sin cliente o cuyo cliente no tiene tipo. */
  byClientType: { area: Area; clientType: ClientType | null; seconds: number }[];
  /** Solo áreas con campos comerciales, de más a menos horas; null agrupa las tareas sin cliente. */
  byClient: { area: Area; client: Client | null; seconds: number }[];
}

/** Totales del periodo: total, por área (orden del catálogo), por tipo en las áreas que desglosan y por tipo de cliente y cliente en las que usan campos comerciales. */
export function reportTotals(rows: TaskReportRow[], lookups: Lookups, areaOrder: Area[]): ReportTotals {
  const areaSec = new Map<string, number>();
  const typeSec = new Map<string, number>(); // `${area_id}|${work_type_id ?? ''}`
  const clientTypeSec = new Map<string, number>(); // `${area_id}|${client_type ?? ''}`
  const clientSec = new Map<string, number>(); // `${area_id}|${client_id ?? ''}`
  let total = 0;
  for (const r of rows) {
    total += r.seconds;
    areaSec.set(r.task.area_id, (areaSec.get(r.task.area_id) ?? 0) + r.seconds);
    const area = lookups.areas.get(r.task.area_id);
    if (area?.track_by_type) {
      const key = `${r.task.area_id}|${r.task.work_type_id ?? ''}`;
      typeSec.set(key, (typeSec.get(key) ?? 0) + r.seconds);
    }
    if (area?.uses_commercial_fields) {
      const client = commercialClient(r.task, area, lookups.clients);
      const typeKey = `${area.id}|${client?.client_type ?? ''}`;
      clientTypeSec.set(typeKey, (clientTypeSec.get(typeKey) ?? 0) + r.seconds);
      const clientKey = `${area.id}|${client?.id ?? ''}`;
      clientSec.set(clientKey, (clientSec.get(clientKey) ?? 0) + r.seconds);
    }
  }
  const byArea = areaOrder.filter((a) => areaSec.has(a.id)).map((a) => ({ area: a, seconds: areaSec.get(a.id)! }));
  const byType = [...typeSec.entries()]
    .map(([key, seconds]) => {
      const [areaId, typeId] = key.split('|');
      return { area: lookups.areas.get(areaId)!, type: typeId ? (lookups.workTypes.get(typeId) ?? null) : null, seconds };
    })
    .sort((a, b) => a.area.sort_order - b.area.sort_order || a.area.name.localeCompare(b.area.name) || b.seconds - a.seconds);
  const areaRank = (a: Area) => areaOrder.findIndex((x) => x.id === a.id);
  const typeRank = (t: ClientType | null) => (t === null ? CLIENT_TYPES.length : CLIENT_TYPES.indexOf(t));
  const byClientType = [...clientTypeSec.entries()]
    .map(([key, seconds]) => {
      const [areaId, t] = key.split('|');
      return { area: lookups.areas.get(areaId)!, clientType: (t || null) as ClientType | null, seconds };
    })
    .sort((a, b) => areaRank(a.area) - areaRank(b.area) || typeRank(a.clientType) - typeRank(b.clientType));
  const byClient = [...clientSec.entries()]
    .map(([key, seconds]) => {
      const [areaId, clientId] = key.split('|');
      return { area: lookups.areas.get(areaId)!, client: clientId ? (lookups.clients.get(clientId) ?? null) : null, seconds };
    })
    .sort((a, b) => areaRank(a.area) - areaRank(b.area) || Number(a.client === null) - Number(b.client === null) || b.seconds - a.seconds || (a.client?.name ?? '').localeCompare(b.client?.name ?? ''));
  return { total, byArea, byType, byClientType, byClient };
}

export interface CsvRow {
  fecha: string;
  area: string;
  tipo: string;
  solicitante: string;
  tarea: string;
  /** Horas con dos decimales ('1.50'). */
  horas: string;
  /** Campos comerciales (P-019): vacíos si el área de la tarea no los usa. */
  cliente: string;
  tipo_cliente: string;
  oportunidad: string;
}

/** Una fila por (día, tarea) dentro del periodo, ordenadas por fecha y título. */
export function csvRows(rows: AllocRow[], tasks: BoardTask[], period: Period, lookups: Lookups, areaId: string | null = null): CsvRow[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const acc = new Map<string, { day: string; task: BoardTask; seconds: number }>();
  for (const r of rows) {
    if (!inPeriod(r.day, period)) continue;
    const task = byId.get(r.task_id);
    if (!task || (areaId && task.area_id !== areaId)) continue;
    const key = `${r.day}|${task.id}`;
    const cur = acc.get(key);
    if (cur) cur.seconds += r.allocated_seconds;
    else acc.set(key, { day: r.day, task, seconds: r.allocated_seconds });
  }
  return [...acc.values()]
    .sort((a, b) => a.day.localeCompare(b.day) || a.task.title.localeCompare(b.task.title))
    .map(({ day, task, seconds }) => {
      const area = lookups.areas.get(task.area_id);
      const client = commercialClient(task, area, lookups.clients);
      return {
      fecha: day,
      area: area?.name ?? '',
      tipo: task.work_type_id ? (lookups.workTypes.get(task.work_type_id)?.name ?? '') : '',
      solicitante: task.requester_id ? (lookups.requesters.get(task.requester_id)?.name ?? '') : '',
      tarea: task.title,
      horas: (seconds / 3600).toFixed(2),
      cliente: client?.name ?? '',
      tipo_cliente: client?.client_type ?? '',
      oportunidad: commercialOpportunity(task, area) ?? '',
      };
    });
}

// Las columnas comerciales van al final: las hojas que ya leían las seis primeras por posición siguen valiendo.
const CSV_HEADER = ['fecha', 'area', 'tipo', 'solicitante', 'tarea', 'horas', 'cliente', 'tipo_cliente', 'oportunidad'] as const;

/**
 * Campo CSV: entrecomilla si lleva coma, comillas o saltos, y neutraliza fórmulas (un título que
 * empiece por =, +, -, @, tab o CR lo ejecutaría Excel/LibreOffice) anteponiendo un apóstrofo.
 */
function csvField(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /["',\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV con BOM (Excel en español lo abre con acentos) y CRLF; coma como separador, punto decimal. */
export function toCsv(rows: CsvRow[]): string {
  const lines = [CSV_HEADER.join(','), ...rows.map((r) => CSV_HEADER.map((h) => csvField(r[h])).join(','))];
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** 'busy-me-2026-10-01-2026-12-31.csv' */
export function csvFileName(period: Period): string {
  return `busy-me-${period.from}-${period.to}.csv`;
}
