/**
 * P-020: lógica pura del modo edición. Un borrador con datos y tramos; se detectan cambios, se
 * valida como la base, se arma lo que viaja a save_task_edit y se derivan inicio y término.
 */
import { EDIT_ERRORS, allocationDiffers, derivedBounds, draftFromTask, draftSeconds, entryChanges, isDirty, longEditQuestion, overlapsByTask, validateEdit, type EditEntry, type TaskEditDraft } from '../lib/taskEdit';
import { PAST_WORK_ERRORS } from '../lib/pastWork';
import type { BoardTask, TimeEntry } from '../lib/types';

// 2026-01-20 es martes; CDMX = UTC-6 en enero.
const NOW = new Date('2026-01-22T18:00:00Z');
const task: BoardTask = {
  id: 't1',
  area_id: 'a1',
  project_id: null,
  requester_id: null,
  work_type_id: null,
  title: 'Tarea de ejemplo',
  notes: null,
  due_date: null,
  priority: 2,
  status: 'done',
  started_at: '2026-01-20T15:00:00Z',
  completed_at: '2026-01-20T16:39:00Z',
  created_at: '2026-01-20T15:00:00Z',
  updated_at: '2026-01-20T16:39:00Z',
  is_active: false,
  active_since: null,
  closed_clock_seconds: 5940,
  total_clock_seconds: 5940,
  total_allocated_seconds: 5940,
  days_to_due: null,
  client_id: null,
  opportunity: null,
};
const entry = (id: string, started_at: string, ended_at: string | null, extra: Partial<TimeEntry> = {}): TimeEntry => ({ id, task_id: 't1', started_at, ended_at, duration_seconds: ended_at ? (Date.parse(ended_at) - Date.parse(started_at)) / 1000 : null, note: null, ...extra });
const single = [entry('e1', '2026-01-20T15:00:00Z', '2026-01-20T16:39:00Z')]; // 09:00–10:39 CDMX
const setRange = (d: TaskEditDraft, key: string, start: string, end: string): TaskEditDraft => ({ ...d, entries: d.entries.map((e) => (e.key === key && e.kind === 'range' ? { ...e, draft: { ...e.draft, start, end } } : e)) });

describe('draftFromTask', () => {
  it('copia los datos y los tramos cerrados en orden; el abierto no entra; marca los de duración', () => {
    const d = draftFromTask({ ...task, notes: 'nota', opportunity: 'Oportunidad' }, [
      entry('e3', '2026-01-21T15:00:00Z', null),
      entry('e2', '2026-01-21T15:00:00Z', '2026-01-21T17:00:00Z', { duration_only: true }),
      ...single,
    ]);
    expect(d).toMatchObject({ title: 'Tarea de ejemplo', notes: 'nota', opportunity: 'Oportunidad', priority: 2, area_id: 'a1' });
    expect(d.entries.map((e) => [e.kind, e.id])).toEqual([['range', 'e1'], ['duration', 'e2']]);
    expect((d.entries[0] as Extract<EditEntry, { kind: 'range' }>).draft).toMatchObject({ date: '2026-01-20', start: '09:00', end: '10:39' });
  });
});

describe('isDirty y entryChanges', () => {
  const initial = draftFromTask(task, single);
  it('sin cambios no hay nada que guardar', () => {
    expect(isDirty(initial, { ...initial })).toBe(false);
    expect(entryChanges(initial, initial)).toEqual({ entries: [], deleted: [] });
  });
  it('un cambio de datos ensucia el borrador sin tocar tramos', () => {
    const d = { ...initial, title: 'Otro título' };
    expect(isDirty(initial, d)).toBe(true);
    expect(entryChanges(initial, d)).toEqual({ entries: [], deleted: [] });
  });
  it('corregir el único tramo a 08:00–16:00 manda ese tramo con su id', () => {
    const d = setRange(initial, 'e1', '08:00', '16:00');
    expect(isDirty(initial, d)).toBe(true);
    expect(entryChanges(initial, d)).toEqual({ entries: [{ id: 'e1', started_at: '2026-01-20T14:00:00.000Z', ended_at: '2026-01-20T22:00:00.000Z', note: null }], deleted: [] });
    expect(draftSeconds(d)).toBe(8 * 3600);
  });
  it('volver al valor original deja el borrador limpio', () => {
    expect(isDirty(initial, setRange(setRange(initial, 'e1', '08:00', '16:00'), 'e1', '09:00', '10:39'))).toBe(false);
  });
  it('altas (con horas y duración) van sin id; quitar un tramo guardado lo manda a borrar', () => {
    const d: TaskEditDraft = {
      ...initial,
      entries: [
        { kind: 'range', key: 'new-a', draft: { date: '2026-01-21', start: '09:00', end: '10:00', note: ' nota ' } },
        { kind: 'duration', key: 'new-b', started_at: '2026-01-19T15:00:00.000Z', ended_at: '2026-01-19T17:00:00.000Z' },
      ],
    };
    expect(entryChanges(initial, d)).toEqual({
      entries: [
        { started_at: '2026-01-21T15:00:00.000Z', ended_at: '2026-01-21T16:00:00.000Z', note: 'nota' },
        { started_at: '2026-01-19T15:00:00.000Z', ended_at: '2026-01-19T17:00:00.000Z', note: null, duration_only: true },
      ],
      deleted: ['e1'],
    });
  });
  it('un tramo duración guardado nunca se manda a corregir', () => {
    const withDuration = draftFromTask(task, [entry('e2', '2026-01-21T15:00:00Z', '2026-01-21T17:00:00Z', { duration_only: true })]);
    expect(entryChanges(withDuration, withDuration).entries).toEqual([]);
  });
});

describe('validateEdit', () => {
  const two = draftFromTask(task, [...single, entry('e2', '2026-01-21T15:00:00Z', '2026-01-21T16:00:00Z')]);
  it('borrador válido → null', () => {
    expect(validateEdit(two, setRange(two, 'e1', '08:00', '16:00'), NOW)).toBeNull();
  });
  it('título vacío o largo: error en el título', () => {
    expect(validateEdit(two, { ...two, title: '   ' }, NOW)).toEqual({ title: EDIT_ERRORS.title, entries: {} });
    expect(validateEdit(two, { ...two, title: 'x'.repeat(201) }, NOW)?.title).toBe(EDIT_ERRORS.titleLong);
  });
  it('fin ≤ inicio bloquea y el error queda en ese tramo', () => {
    expect(validateEdit(two, setRange(two, 'e1', '10:00', '09:00'), NOW)).toEqual({ entries: { e1: EDIT_ERRORS.order } });
    expect(validateEdit(two, setRange(two, 'e1', '10:00', '10:00'), NOW)?.entries.e1).toBe(EDIT_ERRORS.order);
  });
  it('un tramo en el futuro bloquea', () => {
    const d: TaskEditDraft = { ...two, entries: [...two.entries, { kind: 'range', key: 'n', draft: { date: '2026-01-22', start: '11:00', end: '13:00' } }] };
    expect(validateEdit(two, d, NOW)?.entries.n).toBe(PAST_WORK_ERRORS.future); // NOW = 12:00 CDMX
  });
  it('dos tramos que se traslapan: error en ambos', () => {
    const d: TaskEditDraft = { ...two, entries: [...two.entries, { kind: 'range', key: 'n', draft: { date: '2026-01-20', start: '10:00', end: '11:00' } }] };
    expect(validateEdit(two, d, NOW)?.entries).toEqual({ e1: PAST_WORK_ERRORS.overlap, n: PAST_WORK_ERRORS.overlap });
  });
  it('un tramo que alcanza el cronómetro en curso bloquea', () => {
    const d = setRange(two, 'e2', '09:00', '11:30');
    expect(validateEdit(two, d, NOW, '2026-01-21T17:00:00Z')?.entries.e2).toBe(EDIT_ERRORS.openOverlap);
    expect(validateEdit(two, d, NOW, '2026-01-21T17:30:00Z')).toBeNull();
  });
  it('si no se tocan los tramos, un traslape viejo no impide guardar los datos', () => {
    const overlapping = draftFromTask(task, [...single, entry('e2', '2026-01-20T16:00:00Z', '2026-01-20T17:00:00Z')]);
    expect(validateEdit(overlapping, { ...overlapping, title: 'Nuevo título' }, NOW)).toBeNull();
  });
});

describe('guarda de más de 12 h, derivados y traslape', () => {
  const initial = draftFromTask(task, single);
  it('longEditQuestion pregunta solo por tramos nuevos o corregidos de más de 12 h', () => {
    expect(longEditQuestion(initial, setRange(initial, 'e1', '08:00', '16:00'))).toBeNull();
    expect(longEditQuestion(initial, setRange(initial, 'e1', '08:00', '20:01'))).toBe('Un tramo dura 12h 01m. ¿Es correcto?');
    const old = draftFromTask(task, [entry('e9', '2026-01-19T14:00:00Z', '2026-01-20T05:00:00Z')]);
    expect(longEditQuestion(old, { ...old, title: 'x' })).toBeNull();
  });
  it('derivedBounds: primer inicio y último fin; el cronómetro abierto adelanta el inicio', () => {
    const d: TaskEditDraft = { ...initial, entries: [...initial.entries, { kind: 'duration', key: 'n', started_at: '2026-01-21T15:00:00.000Z', ended_at: '2026-01-21T17:00:00.000Z' }] };
    expect(derivedBounds(d)).toEqual({ first: '2026-01-20T15:00:00.000Z', last: '2026-01-21T17:00:00.000Z' });
    expect(derivedBounds(d, '2026-01-19T15:00:00Z').first).toBe('2026-01-19T15:00:00Z');
    expect(derivedBounds({ ...initial, entries: [] })).toEqual({ first: null, last: null });
  });
  it('overlapsByTask suma los segundos compartidos por tarea, sin contar los tramos duración', () => {
    const own = [
      { started_at: '2026-01-20T14:00:00Z', ended_at: '2026-01-20T22:00:00Z' },
      { started_at: '2026-01-21T15:00:00Z', ended_at: '2026-01-21T17:00:00Z', duration_only: true },
    ];
    const others = [
      { task_id: 'x', started_at: '2026-01-20T15:00:00Z', ended_at: '2026-01-20T15:50:00Z' },
      { task_id: 'y', started_at: '2026-01-20T21:30:00Z', ended_at: '2026-01-20T23:00:00Z' },
      { task_id: 'x', started_at: '2026-01-20T13:00:00Z', ended_at: '2026-01-20T14:10:00Z' },
      { task_id: 'z', started_at: '2026-01-21T15:00:00Z', ended_at: '2026-01-21T16:00:00Z' },
      { task_id: 'w', started_at: '2026-01-20T22:00:00Z', ended_at: null },
    ];
    expect(overlapsByTask(own, others, NOW)).toEqual([
      { task_id: 'x', seconds: 3600 },
      { task_id: 'y', seconds: 1800 },
    ]);
  });
  it('un tramo propio abierto cuenta hasta ahora', () => {
    expect(overlapsByTask([{ started_at: '2026-01-22T17:00:00Z', ended_at: null }], [{ task_id: 'x', started_at: '2026-01-22T17:30:00Z', ended_at: null }], NOW)).toEqual([{ task_id: 'x', seconds: 1800 }]);
  });
  it('allocationDiffers: menos de un minuto de diferencia no cuenta', () => {
    expect(allocationDiffers(28800, 28800)).toBe(false);
    expect(allocationDiffers(28800, 28770)).toBe(false);
    expect(allocationDiffers(28800, 27300)).toBe(true);
  });
});
