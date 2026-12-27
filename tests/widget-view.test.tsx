/** Lo que dibuja el widget de Android (ADR-0018): textos y zonas tocables por tamaño y estado. */
import { ActiveTasksWidget } from '../components/widget/ActiveTasksWidget';
import { buildReadyState, type WidgetState } from '../lib/widget/snapshot';
import { fixtureAreas, makeTask } from './supabase-app-mock';
import { readWidget } from './widget-tree';

const NOW = new Date('2026-01-20T18:37:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const active = (id: string, m = 30) => makeTask({ id, title: `Activa ${id}`, is_active: true, active_since: minutesAgo(m) });
const ready = (tasks: ReturnType<typeof makeTask>[]) => buildReadyState(tasks, fixtureAreas, NOW);
const read = (state: WidgetState, width = 360, height = 190) => readWidget(<ActiveTasksWidget state={state} width={width} height={height} />);

it('ancho: cada activa con su Pausar y "Pausar todas" si hay más de una', () => {
  const { texts, clicks } = read(ready([active('1'), active('2', 300), makeTask({ id: 'p', title: 'Pendiente' })]));
  expect(texts).toEqual(expect.arrayContaining(['2 activas', 'Activa 1', 'Pausar todas', 'Pendientes', 'Pendiente', 'Activar']));
  expect(texts.some((t) => t.endsWith('lleva 5 h'))).toBe(true);
  expect(clicks.filter((c) => c.action === 'PAUSE').map((c) => c.data)).toEqual([{ taskId: '1' }, { taskId: '2' }]);
  expect(clicks.filter((c) => c.action === 'PAUSE_ALL')).toHaveLength(1);
  expect(clicks.filter((c) => c.action === 'ACTIVATE').map((c) => c.data)).toEqual([{ taskId: 'p' }]);
});

it('ancho con una sola activa: basta su propio Pausar', () => {
  const { texts, clicks } = read(ready([active('1')]));
  expect(texts).toContain('1 activa');
  expect(clicks.some((c) => c.action === 'PAUSE_ALL')).toBe(false);
});

it('con 3 activas, Activar abre la app en lugar de abrir una 4ª', () => {
  const { clicks } = read(ready([active('1'), active('2'), active('3'), makeTask({ id: 'p' })]));
  expect(clicks.some((c) => c.action === 'ACTIVATE')).toBe(false);
  expect(clicks.some((c) => c.action === 'OPEN_APP' && c.label?.startsWith('Abrir Busy Me para activar'))).toBe(true);
});

it('angosto: un botón grande que pausa', () => {
  const one = read(ready([active('1')]), 170);
  expect(one.texts).toEqual(expect.arrayContaining(['1 activa', 'Pausar']));
  expect(one.clicks.some((c) => c.action === 'PAUSE_ALL')).toBe(true);
  expect(read(ready([active('1'), active('2')]), 170).texts).toContain('Pausar todas');
  const none = read(ready([]), 170);
  expect(none.texts).toContain('Nada corriendo');
  expect(none.clicks.some((c) => c.action === 'PAUSE_ALL')).toBe(false);
});

it('sin tareas iniciadas, sin sesión, ocupado y con falla', () => {
  expect(read(ready([])).texts).toContain('No hay tareas iniciadas.');
  expect(read({ kind: 'signed-out' }).clicks).toEqual([{ action: 'OPEN_APP', data: undefined, label: 'Abrir' }]);
  expect(read({ kind: 'busy', message: 'Pausando…' }).texts).toEqual(['Pausando…']);
  const failed = read({ kind: 'failed', message: 'No pude confirmar la pausa.', retry: { action: 'PAUSE', taskId: '1' } });
  expect(failed.clicks).toEqual([{ action: 'PAUSE', data: { taskId: '1' }, label: 'Reintentar' }]);
});

it('toda zona tocable tiene nombre para el lector de pantalla', () => {
  for (const width of [170, 360]) {
    for (const c of read(ready([active('1'), active('2'), makeTask({ id: 'p' })]), width).clicks) expect(c.label).toBeTruthy();
  }
});
