import {
  compareBoardOrder,
  displayedClockSeconds,
  DEFAULT_STALE_TIMER_HOURS,
  forgottenCutoff,
  forgottenTimers,
  normalizeStaleHours,
  staleTimerHours,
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
    task({ id: 'act-1', is_active: true, active_since: '2026-01-16T04:00:00Z', created_at: '2026-01-09T12:00:00Z' }),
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

  it('activas = started con cronómetro, en el mismo orden que las demás (prioridad → vencimiento → creación)', () => {
    expect(g.active.map((t) => t.id)).toEqual(['act-1', 'act-2']); // misma prioridad y sin fecha: por created_at
    const byPriority = groupTasks([...tasks, task({ id: 'act-alta', is_active: true, active_since: '2026-01-16T05:10:00Z', priority: 1, created_at: '2026-01-12T00:00:00Z' })], NOW);
    expect(byPriority.active.map((t) => t.id)).toEqual(['act-alta', 'act-1', 'act-2']);
  });
  it('pendientes (P-016): Alta primero; dentro de cada prioridad vencidas y más próximas primero, sin fecha al final', () => {
    expect(g.pending.map((t) => t.id)).toEqual([
      'p-pronto-alta', // Alta con fecha
      'p-sin-fecha', // Alta sin fecha: al final de las Altas, pero antes que cualquier Media
      'p-vencida',
      'p-hoy',
      'p-lejos',
      'p-pronto-baja', // Baja al final aunque venza pronto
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

describe('compareBoardOrder (P-016)', () => {
  const sorted = (list: BoardTask[]) => [...list].sort(compareBoardOrder).map((t) => t.id);

  it('misma prioridad, distinto vencimiento: la más próxima primero', () => {
    expect(sorted([task({ id: 'lejos', due_date: '2026-02-01' }), task({ id: 'cerca', due_date: '2026-01-20' })])).toEqual(['cerca', 'lejos']);
  });
  it('sin fecha va después de cualquier fecha dentro de la misma prioridad', () => {
    expect(sorted([task({ id: 'sin', due_date: null }), task({ id: 'con', due_date: '2026-03-01' })])).toEqual(['con', 'sin']);
  });
  it('vencidas antes que las de hoy y las futuras', () => {
    expect(sorted([task({ id: 'hoy', due_date: '2026-01-15' }), task({ id: 'futura', due_date: '2026-01-16' }), task({ id: 'vencida', due_date: '2026-01-10' })])).toEqual(['vencida', 'hoy', 'futura']);
  });
  it('la prioridad manda sobre el vencimiento: una Alta sin fecha va antes que una Media vencida', () => {
    expect(sorted([task({ id: 'media-vencida', priority: 2, due_date: '2026-01-01' }), task({ id: 'alta-sin-fecha', priority: 1 }), task({ id: 'baja-vencida', priority: 3, due_date: '2025-12-01' })])).toEqual(['alta-sin-fecha', 'media-vencida', 'baja-vencida']);
  });
  it('empate total: por creación ascendente', () => {
    expect(sorted([task({ id: 'nueva', created_at: '2026-01-12T00:00:00Z' }), task({ id: 'vieja', created_at: '2026-01-02T00:00:00Z' })])).toEqual(['vieja', 'nueva']);
  });
  it('el filtro de área conserva el orden en celular y escritorio (misma función, sin depender del ancho)', () => {
    const list = [
      task({ id: 'b-media', area_id: 'area-b', priority: 2 }),
      task({ id: 'a-alta', area_id: 'area-a', priority: 1 }),
      task({ id: 'b-alta', area_id: 'area-b', priority: 1, due_date: '2026-01-30' }),
      task({ id: 'b-alta-cerca', area_id: 'area-b', priority: 1, due_date: '2026-01-18' }),
    ];
    expect(groupTasks(list, NOW, 'area-b').pending.map((t) => t.id)).toEqual(['b-alta-cerca', 'b-alta', 'b-media']);
    expect(groupTasks(list, NOW).pending.map((t) => t.id)).toEqual(['b-alta-cerca', 'b-alta', 'a-alta', 'b-media']);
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
  it('staleTimerHours: horas enteras abiertas al alcanzar el umbral (10 h por defecto, configurable)', () => {
    // NOW = 2026-01-16T05:30Z. Reloj simulado: el mismo tramo visto en distintos instantes.
    const overnight = task({ id: 'n', is_active: true, active_since: '2026-01-15T12:34:00Z' }); // 16 h 56 min
    expect(staleTimerHours(overnight, NOW)).toBe(16);
    expect(staleTimerHours(overnight, new Date('2026-01-15T22:33:59Z'))).toBeNull(); // 9 h 59 min 59 s
    expect(staleTimerHours(overnight, new Date('2026-01-15T22:34:00Z'))).toBe(10); // justo 10 h
    expect(staleTimerHours(overnight, NOW, 24)).toBeNull();
    expect(staleTimerHours(overnight, new Date('2026-01-15T16:40:00Z'), 4)).toBe(4);
    expect(staleTimerHours(task({ id: 'p', is_active: false, active_since: null }), NOW)).toBeNull();
    expect(DEFAULT_STALE_TIMER_HOURS).toBe(10);
  });
  it('normalizeStaleHours: entero 1–48 o el valor por defecto', () => {
    expect(normalizeStaleHours(6)).toBe(6);
    expect(normalizeStaleHours(48)).toBe(48);
    for (const bad of [0, 49, 7.5, null, undefined, '10']) expect(normalizeStaleHours(bad)).toBe(10);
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
  it('P-020, "contar completo": cada activa suma su segundo, en total y por área', () => {
    const later = new Date(fetchedAt.getTime() + 100_000);
    expect(todaySeconds(rows, tasks, later, fetchedAt, null, 'full')).toBe(4200 + 200); // 2 activas
    expect(todaySeconds(rows, tasks, later, fetchedAt, 'area-a', 'full')).toBe(3600 + 100);
    expect(todaySeconds(rows, tasks, later, fetchedAt, null, 'split')).toBe(4200 + 100);
  });
  it('normalizeOverlapMode: solo "full" cambia el valor por defecto', () => {
    const { normalizeOverlapMode } = jest.requireActual<typeof import('../lib/board')>('../lib/board');
    expect(normalizeOverlapMode('full')).toBe('full');
    expect(normalizeOverlapMode('split')).toBe('split');
    expect(normalizeOverlapMode(undefined)).toBe('split');
    expect(normalizeOverlapMode('otro')).toBe('split');
  });
  it('openCountByArea cuenta backlog y started, no done', () => {
    const m = openCountByArea([...tasks, task({ id: 'd', area_id: 'area-a', status: 'done' }), task({ id: 'e', area_id: 'area-a', status: 'backlog' })]);
    expect(m.get('area-a')).toBe(2);
    expect(m.get('area-b')).toBe(2);
  });
});
