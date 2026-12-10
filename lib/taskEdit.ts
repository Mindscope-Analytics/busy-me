/**
 * Modo edición del detalle (P-020): un solo borrador con los datos de la tarea y sus tramos
 * cerrados, que se guarda completo con save_task_edit. Los tramos son la fuente de verdad del
 * tiempo: inicio y término de la tarea se derivan (primer inicio / último fin). Funciones puras:
 * se prueban con jest.
 */
import { isValidClock } from './calendar';
import { entryFromIso, entrySeconds, entryToIso, LONG_ENTRY_SECONDS, PAST_WORK_ERRORS, type DraftEntry } from './pastWork';
import { formatHm } from './time';
import type { BoardTask, Priority, TimeEntry } from './types';

/** Tramo con horas (fecha · inicio · fin), editable con los pickers. */
export interface EditRange {
  kind: 'range';
  /** Clave estable en la lista (el id del tramo o una temporal para los nuevos). */
  key: string;
  id?: string;
  draft: DraftEntry;
}
/** Tramo "duración" ("Agregar días"): no se edita, solo se agrega o se quita. */
export interface EditDuration {
  kind: 'duration';
  key: string;
  id?: string;
  started_at: string;
  ended_at: string;
}
export type EditEntry = EditRange | EditDuration;

export interface TaskEditDraft {
  title: string;
  notes: string;
  due_date: string | null;
  priority: Priority;
  area_id: string;
  requester_id: string | null;
  work_type_id: string | null;
  client_id: string | null;
  opportunity: string;
  /** Tramos cerrados, del más antiguo al más reciente. El abierto (cronómetro) no entra. */
  entries: EditEntry[];
}

export function draftFromTask(task: BoardTask, entries: TimeEntry[]): TaskEditDraft {
  const closed = entries.filter((e): e is TimeEntry & { ended_at: string } => e.ended_at !== null).sort((a, b) => a.started_at.localeCompare(b.started_at));
  return {
    title: task.title,
    notes: task.notes ?? '',
    due_date: task.due_date,
    priority: task.priority,
    area_id: task.area_id,
    requester_id: task.requester_id,
    work_type_id: task.work_type_id,
    client_id: task.client_id ?? null,
    opportunity: task.opportunity ?? '',
    entries: closed.map((e) =>
      e.duration_only
        ? { kind: 'duration', key: e.id, id: e.id, started_at: e.started_at, ended_at: e.ended_at }
        : { kind: 'range', key: e.id, id: e.id, draft: entryFromIso(e.started_at, e.ended_at, e.note) }
    ),
  };
}

let tempKey = 0;
/** Clave para un tramo que todavía no existe en la base. */
export const newEntryKey = () => `new-${++tempKey}`;

const entrySignature = (e: EditEntry): string =>
  e.kind === 'duration' ? `d|${e.started_at}|${e.ended_at}` : `r|${e.draft.date}|${e.draft.start}|${e.draft.end}|${e.draft.endDate ?? ''}|${(e.draft.note ?? '').trim()}`;

const fieldsSignature = (d: TaskEditDraft): string =>
  JSON.stringify([d.title, d.notes, d.due_date, d.priority, d.area_id, d.requester_id, d.work_type_id, d.client_id, d.opportunity]);

export interface IsoSaveEntry {
  id?: string;
  started_at: string;
  ended_at: string;
  note: string | null;
  duration_only?: true;
}

/** Tramos a dar de alta o corregir y los que se borran, respecto al borrador inicial. Los inválidos se omiten (validateEdit los detiene antes). */
export function entryChanges(initial: TaskEditDraft, current: TaskEditDraft): { entries: IsoSaveEntry[]; deleted: string[] } {
  const before = new Map(initial.entries.filter((e) => e.id).map((e) => [e.id!, entrySignature(e)]));
  const kept = new Set(current.entries.map((e) => e.id).filter((id): id is string => !!id));
  const entries: IsoSaveEntry[] = [];
  for (const e of current.entries) {
    if (e.id && before.get(e.id) === entrySignature(e)) continue;
    if (e.kind === 'duration') {
      // Un tramo duración existente no cambia: solo cuentan las altas.
      if (!e.id) entries.push({ started_at: e.started_at, ended_at: e.ended_at, note: null, duration_only: true });
      continue;
    }
    const iso = entryToIso(e.draft);
    if (iso) entries.push(e.id ? { id: e.id, ...iso } : iso);
  }
  return { entries, deleted: [...before.keys()].filter((id) => !kept.has(id)) };
}

/** true si el borrador difiere del estado guardado (datos o tramos). */
export function isDirty(initial: TaskEditDraft, current: TaskEditDraft): boolean {
  if (fieldsSignature(initial) !== fieldsSignature(current)) return true;
  if (initial.entries.length !== current.entries.length) return true;
  const { entries, deleted } = entryChanges(initial, current);
  if (entries.length > 0 || deleted.length > 0) return true;
  // Un tramo existente a medio editar (hora inválida) también es un cambio.
  const before = new Map(initial.entries.map((e) => [e.key, entrySignature(e)]));
  return current.entries.some((e) => before.get(e.key) !== entrySignature(e));
}

export const EDIT_ERRORS = {
  title: 'Escribe un título.',
  titleLong: 'Máximo 200 caracteres.',
  order: 'El fin debe ser posterior al inicio.',
  openOverlap: 'Se traslapa con el cronómetro en curso.',
} as const;

export interface EditErrors {
  title?: string;
  /** Mensaje por clave de tramo, para mostrarlo junto a él. */
  entries: Record<string, string>;
}

/**
 * Valida el borrador como lo hará save_task_edit. Los tramos solo se revisan si alguno cambió
 * (la base hace lo mismo): un traslape viejo no impide corregir el título. `openStartedAt` es el
 * inicio del cronómetro en curso, si lo hay. Devuelve null si todo está bien.
 */
export function validateEdit(initial: TaskEditDraft, current: TaskEditDraft, now: Date, openStartedAt: string | null = null): EditErrors | null {
  const errors: EditErrors = { entries: {} };
  const title = current.title.trim();
  if (title === '') errors.title = EDIT_ERRORS.title;
  else if (title.length > 200) errors.title = EDIT_ERRORS.titleLong;

  const touched = isDirty({ ...initial, entries: initial.entries }, { ...initial, entries: current.entries });
  if (touched) {
    const spans: { key: string; s: number; e: number }[] = [];
    for (const entry of current.entries) {
      if (entry.kind !== 'range') continue;
      const d = entry.draft;
      const iso = isValidClock(d.start) && isValidClock(d.end) ? entryToIso(d) : null;
      if (!iso) {
        errors.entries[entry.key] = PAST_WORK_ERRORS.invalid;
        continue;
      }
      const s = new Date(iso.started_at).getTime();
      const e = new Date(iso.ended_at).getTime();
      if (e <= s) errors.entries[entry.key] = EDIT_ERRORS.order;
      else if (e > now.getTime()) errors.entries[entry.key] = PAST_WORK_ERRORS.future;
      else spans.push({ key: entry.key, s, e });
    }
    const openStart = openStartedAt ? new Date(openStartedAt).getTime() : null;
    for (let i = 0; i < spans.length; i++) {
      if (openStart !== null && spans[i].e > openStart) errors.entries[spans[i].key] ??= EDIT_ERRORS.openOverlap;
      for (let j = i + 1; j < spans.length; j++) {
        if (spans[i].s < spans[j].e && spans[j].s < spans[i].e) {
          errors.entries[spans[i].key] ??= PAST_WORK_ERRORS.overlap;
          errors.entries[spans[j].key] ??= PAST_WORK_ERRORS.overlap;
        }
      }
    }
  }
  return errors.title || Object.keys(errors.entries).length > 0 ? errors : null;
}

/** Confirmación si un tramo nuevo o corregido dura más de 12 h (misma guarda que "Ya la hice"); null si ninguno. */
export function longEditQuestion(initial: TaskEditDraft, current: TaskEditDraft): string | null {
  const longest = entryChanges(initial, current)
    .entries.filter((e) => !e.duration_only)
    .map((e) => Math.floor((new Date(e.ended_at).getTime() - new Date(e.started_at).getTime()) / 1000))
    .reduce((a, b) => Math.max(a, b), 0);
  return longest > LONG_ENTRY_SECONDS ? `Un tramo dura ${formatHm(longest)}. ¿Es correcto?` : null;
}

/** Segundos del borrador: suma de los tramos válidos (con horas y duración). */
export function draftSeconds(draft: TaskEditDraft): number {
  let total = 0;
  for (const e of draft.entries) {
    total += e.kind === 'duration' ? Math.max(0, Math.floor((new Date(e.ended_at).getTime() - new Date(e.started_at).getTime()) / 1000)) : entrySeconds(e.draft);
  }
  return total;
}

/**
 * Inicio y término derivados de los tramos del borrador: primer inicio y último fin (ISO). El
 * cronómetro en curso adelanta el inicio si empezó antes; el término solo sale de tramos cerrados.
 */
export function derivedBounds(draft: TaskEditDraft, openStartedAt: string | null = null): { first: string | null; last: string | null } {
  let first: string | null = openStartedAt;
  let last: string | null = null;
  for (const e of draft.entries) {
    const iso = e.kind === 'duration' ? e : entryToIso(e.draft);
    if (!iso || new Date(iso.ended_at) <= new Date(iso.started_at)) continue;
    if (!first || new Date(iso.started_at) < new Date(first)) first = iso.started_at;
    if (!last || new Date(iso.ended_at) > new Date(last)) last = iso.ended_at;
  }
  return { first, last };
}

/** Tramo de otra tarea que puede coincidir en el tiempo (lib/queries.fetchOverlappingEntries). */
export interface OtherEntry {
  task_id: string;
  started_at: string;
  ended_at: string | null;
}

/**
 * Con qué tareas se traslapó esta y cuánto: segundos en que un tramo propio con horas coincidió
 * con uno de otra tarea (un tramo abierto cuenta hasta `now`). De más a menos traslape.
 */
export function overlapsByTask(own: { started_at: string; ended_at: string | null; duration_only?: boolean }[], others: OtherEntry[], now: Date): { task_id: string; seconds: number }[] {
  const end = (iso: string | null) => (iso ? new Date(iso).getTime() : now.getTime());
  const acc = new Map<string, number>();
  for (const mine of own) {
    if (mine.duration_only) continue;
    const s1 = new Date(mine.started_at).getTime();
    const e1 = end(mine.ended_at);
    for (const o of others) {
      const overlap = Math.min(e1, end(o.ended_at)) - Math.max(s1, new Date(o.started_at).getTime());
      if (overlap > 0) acc.set(o.task_id, (acc.get(o.task_id) ?? 0) + Math.floor(overlap / 1000));
    }
  }
  return [...acc.entries()].map(([task_id, seconds]) => ({ task_id, seconds })).sort((a, b) => b.seconds - a.seconds);
}

/** A partir de un minuto de diferencia se muestran los dos números (el reparto redondea por tramo y día). */
export const ALLOCATION_DIFF_SECONDS = 60;
export const allocationDiffers = (clockSeconds: number, allocatedSeconds: number) => Math.abs(clockSeconds - allocatedSeconds) >= ALLOCATION_DIFF_SECONDS;
