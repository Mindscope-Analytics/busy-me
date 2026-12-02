import {
  displayedClockSeconds,
  forgottenCutoff,
  forgottenTimers,
  groupTasks,
  isLateEveningWithActive,
  needsParallelConfirm,
  recentlyDone,
} from '../lib/board';
import type { BoardTask } from '../lib/types';

const NOW = new Date('2026-01-16T05:30:00Z'); // 15 ene 2026, 23:30 CDMX

function task(partial: Partial<BoardTask> & { id: string }): BoardTask {
  return {
    area_id: 'area-a',
    project_id: null,
    requester_id: null,
    work_type_id: null,
    title: `Tarea ${partial.id}`,
    notes: null,
    due_date: null,
    priority: 2,
    status: 'started',
    started_at: '2026-01-10T12:00:00Z',
    completed_at: null,
    created_at: '2026-01-10T12:00:00Z',
    updated_at: '2026-01-10T12:00:00Z',
    is_active: false,
    active_since: null,
    closed_clock_seconds: 0,
    total_clock_seconds: 0,
    total_allocated_seconds: 0,
    days_to_due: null,
    ...partial,
  };
}

describe('groupTasks', () => {
  const tasks: BoardTask[] = [
    task({ id: 'act-2', is_active: true, active_since: '2026-01-16T05:00:00Z' }),
    task({ id: 'act-1', is_active: true, active_since: '2026-01-16T04:00:00Z' }),
    task({ id: 'p-sin-fecha', priority: 1 }),
    task({ id: 'p-vencida', due_date: '2026-01-14' }),
    task({ id: 'p-pronto-baja', due_date: '2026-01-17', priority: 3 }),
    task({ id: 'p-pronto-alta', due_date: '2026-01-17', priority: 1 }),
    task({ id: 'p-lejos', due_date: '2026-02-20' }),
    task({ id: 'p-hoy', due_date: '2026-01-15' }),
    task({ id: 'b-1', status: 'backlog', due_date: '2026-01-20' }),
    task({ id: 'b-2', status: 'backlog', area_id: 'area-b' }),
    task({ id: 'd-viejo', status: 'done', completed_at: '2025-12-01T10:00:00Z' }),
    task({ id: 'd-nuevo', status: 'done', completed_at: '2026-01-15T10:00:00Z' }),
    task({ id: 'cancel', status: 'cancelled' }),
  ];
  const g = groupTasks(tasks, NOW);

  it('activas = started con cronómetro, por active_since ascendente', () => {
    expect(g.active.map((t) => t.id)).toEqual(['act-1', 'act-2']);
  });
  it('pendientes: vencidas, luego ≤3 días (due asc, priority asc), luego resto; sin fecha al final', () => {
    expect(g.pending.map((t) => t.id)).toEqual([
      'p-vencida',
      'p-hoy',
      'p-pronto-alta',
      'p-pronto-baja',
      'p-lejos',
      'p-sin-fecha',
    ]);
  });
  it('por iniciar = backlog; completadas más reciente primero; cancelled no aparece', () => {
    expect(g.backlog.map((t) => t.id)).toEqual(['b-1', 'b-2']);
    expect(g.done.map((t) => t.id)).toEqual(['d-nuevo', 'd-viejo']);
  });
  it('filtra por área', () => {
    const b = groupTasks(tasks, NOW, 'area-b');
    expect(b.backlog.map((t) => t.id)).toEqual(['b-2']);
    expect(b.pending).toHaveLength(0);
  });
  it('ninguna tarea aparece en dos secciones (P-010): activas, pendientes, por iniciar y completadas son disjuntas', () => {
    const ids = [...g.active, ...g.pending, ...g.backlog, ...g.done].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Con 0 activas tampoco hay sugeridas: la sección Activas queda vacía y nada se repite.
    const none = groupTasks(tasks.filter((t) => !t.is_active), NOW);
    expect(none.active).toHaveLength(0);
    const idsNone = [...none.pending, ...none.backlog, ...none.done].map((t) => t.id);
    expect(new Set(idsNone).size).toBe(idsNone.length);
  });
  it('completadas de los últimos 30 días', () => {
    expect(recentlyDone(g.done, NOW).map((t) => t.id)).toEqual(['d-nuevo']);
  });
});

describe('cronómetro y avisos', () => {
  it('displayedClockSeconds suma lo cerrado y lo que lleva abierto', () => {
    const t = task({ id: 'a', is_active: true, active_since: '2026-01-16T05:00:00Z', closed_clock_seconds: 600 });
    expect(displayedClockSeconds(t, NOW)).toBe(600 + 1800);
    expect(displayedClockSeconds(task({ id: 'b', closed_clock_seconds: 42 }), NOW)).toBe(42);
  });
  it('forgottenTimers: activas desde hace ≥ 4 h', () => {
    const fresh = task({ id: 'f', is_active: true, active_since: '2026-01-16T03:00:00Z' }); // 2.5 h
    const old = task({ id: 'o', is_active: true, active_since: '2026-01-16T01:00:00Z' }); // 4.5 h
    expect(forgottenTimers([fresh, old], NOW).map((t) => t.id)).toEqual(['o']);
    expect(forgottenCutoff(old)?.toISOString()).toBe('2026-01-16T05:00:00.000Z');
  });
  it('banner global después de las 21:00 CDMX solo si hay activas', () => {
    const active = [task({ id: 'a', is_active: true, active_since: '2026-01-16T05:00:00Z' })];
    expect(isLateEveningWithActive(active, NOW)).toBe(true); // 23:30 CDMX
    expect(isLateEveningWithActive(active, new Date('2026-01-16T02:59:00Z'))).toBe(false); // 20:59 CDMX
    expect(isLateEveningWithActive([], NOW)).toBe(false);
  });
  it('confirmación al activar la 4ª simultánea', () => {
    expect(needsParallelConfirm(2)).toBe(false);
    expect(needsParallelConfirm(3)).toBe(true);
  });
});

describe('todaySeconds (P-011, "Hoy")', () => {
  const { todaySeconds, openCountByArea } = jest.requireActual<typeof import('../lib/board')>('../lib/board');
  const fetchedAt = new Date('2026-01-16T05:00:00Z');
  const rows = [
    { task_id: 'a', allocated_seconds: 3600 },
    { task_id: 'b', allocated_seconds: 600 },
  ];
  const tasks = [task({ id: 'a', area_id: 'area-a', is_active: true, active_since: '2026-01-16T04:00:00Z' }), task({ id: 'b', area_id: 'area-b' }), task({ id: 'c', area_id: 'area-b', is_active: true, active_since: '2026-01-16T04:30:00Z' })];

  it('suma lo repartido y crece 1 s/s mientras haya activas, sin importar cuántas', () => {
    expect(todaySeconds(rows, tasks, fetchedAt, fetchedAt)).toBe(4200);
    expect(todaySeconds(rows, tasks, new Date(fetchedAt.getTime() + 90_000), fetchedAt)).toBe(4290);
  });
  it('sin activas no crece', () => {
    const idle = tasks.map((t) => ({ ...t, is_active: false }));
    expect(todaySeconds(rows, idle, new Date(fetchedAt.getTime() + 90_000), fetchedAt)).toBe(4200);
  });
  it('por área: su parte repartida más la fracción de activas que le pertenecen', () => {
    const later = new Date(fetchedAt.getTime() + 100_000);
    expect(todaySeconds(rows, tasks, later, fetchedAt, 'area-a')).toBe(3600 + 50); // 1 de 2 activas
    expect(todaySeconds(rows, tasks, later, fetchedAt, 'area-b')).toBe(600 + 50);
  });
  it('openCountByArea cuenta backlog y started, no done', () => {
    const m = openCountByArea([...tasks, task({ id: 'd', area_id: 'area-a', status: 'done' }), task({ id: 'e', area_id: 'area-a', status: 'backlog' })]);
    expect(m.get('area-a')).toBe(2);
    expect(m.get('area-b')).toBe(2);
  });
});
