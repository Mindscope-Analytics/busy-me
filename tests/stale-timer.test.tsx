/**
 * P-018: cronómetro olvidado y columna Tiempo.
 *  · Una tarjeta activa cuyo tramo abierto supera el umbral (10 h por defecto) avisa
 *    "Lleva N h corriendo — ¿lo dejaste prendido?" con "Corregir fin". Reloj simulado: una tarea a
 *    10 s del umbral lo cruza al avanzar el tiempo.
 *  · "Corregir fin" abre la hoja; guardar pausa por RPC y recorta el tramo recién cerrado. Más de
 *    12 h pide confirmación (la misma guarda que la edición de tramos); cancelar no guarda.
 *  · El aviso de las 4 h ("¿Sigues en esto?") cede el lugar al de la tarjeta pasado el umbral.
 *  · En la tabla de Pendientes "175h 00m" va en una sola línea y la columna da para "999h 59m".
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn() }));
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const now = Date.now();
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  const staleSince = ago(16 * 3600 + 56 * 60);
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    areas: m.fixtureAreas,
    profile: { fiscal_year_start_month: 10, forgotten_timer_hours: 10 },
    tasks: [
      m.makeTask({ id: m.TEST_TASK_ID, title: 'Tarea olvidada', is_active: true, active_since: staleSince, priority: 1 }),
      m.makeTask({ id: 'act-casi', title: 'Tarea casi en el umbral', is_active: true, active_since: ago(10 * 3600 - 10) }),
      m.makeTask({ id: 'pen-largo', title: 'Tarea con mucho tiempo', closed_clock_seconds: 175 * 3600, total_clock_seconds: 175 * 3600 }),
    ],
    // Así queda el tramo tras pause_task: cerrado "ahora"; cutTimerAt lo recorta al fin elegido.
    timeEntries: [{ id: '55555555-5555-4555-8555-555555555555', task_id: m.TEST_TASK_ID, started_at: staleSince, ended_at: ago(0), duration_seconds: 16 * 3600 + 56 * 60, note: null }],
  });
  return { supabase: mock.client, __mock: mock, __staleSince: staleSince };
});

import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import '@/lib/supabase';
import { PENDING_TIME_COL_WIDTH } from '@/components/now/PendingList';
import { confirmAsync } from '@/lib/confirm';
import { defaultTimerEnd, momentToDate } from '@/lib/pastWork';
import { formatBusinessTime, toBusinessDate } from '@/lib/time';
import { type } from '@/theme/tokens';
import { TEST_TASK_ID, type createAppSupabaseMock } from './supabase-app-mock';

const { __mock: mock, __staleSince: staleSince } = jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock>; __staleSince: string };
const confirm = confirmAsync as jest.Mock;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dims = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;
const setWidth = (width: number) => dims.mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });
const flat = (style: unknown) => StyleSheet.flatten(style as Parameters<typeof StyleSheet.flatten>[0]) as Record<string, unknown>;
const NOTICE_16 = 'Lleva 16 h corriendo — ¿lo dejaste prendido?';

async function renderNow(width: number) {
  setWidth(width);
  renderRouter('./app', { initialUrl: '/' });
  await waitFor(() => expect(screen.getByTestId(`task-${TEST_TASK_ID}`)).toBeTruthy());
}
const entryUpdates = () => mock.calls.filter((c) => c.table === 'time_entries' && c.methods.includes('update'));

beforeEach(() => {
  mock.rpcCalls.length = 0;
  mock.calls.length = 0;
  confirm.mockReset();
});

describe.each([
  ['escritorio (1280 px)', 1280],
  ['celular (390 px)', 390],
])('aviso de cronómetro olvidado en %s', (_name, width) => {
  it('la tarjeta con 16 h 56 min abiertas avisa; la que aún no llega a 10 h no', async () => {
    await renderNow(width);
    const stale = screen.getByTestId(`task-${TEST_TASK_ID}`);
    expect(within(stale).getByTestId('stale-timer-text')).toHaveTextContent(NOTICE_16);
    expect(within(stale).getByRole('button', { name: 'Corregir fin' })).toBeTruthy();
    expect(within(screen.getByTestId('task-act-casi')).queryByTestId('stale-timer')).toBeNull();
    // El aviso de las 4 h solo queda para la que no ha pasado el umbral de la tarjeta.
    const banners = screen.getAllByTestId('banner-forgotten');
    expect(banners).toHaveLength(1);
    expect(banners[0]).toHaveTextContent(/Tarea casi en el umbral/);
  });

  it('reloj simulado: al cruzar las 10 h aparece el aviso y desaparece el de las 4 h', async () => {
    jest.useFakeTimers({ now: Date.now() });
    try {
      await renderNow(width);
      expect(within(screen.getByTestId('task-act-casi')).queryByTestId('stale-timer')).toBeNull();
      act(() => {
        jest.advanceTimersByTime(15_000);
      });
      expect(within(screen.getByTestId('task-act-casi')).getByTestId('stale-timer-text')).toHaveTextContent('Lleva 10 h corriendo — ¿lo dejaste prendido?');
      expect(screen.queryAllByTestId('banner-forgotten')).toHaveLength(0);
    } finally {
      // Desmontar con el reloj simulado aún activo: sus intervalos no deben sobrevivir al cambio de reloj.
      screen.unmount();
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});

describe('corregir la hora de fin', () => {
  it('"Corregir fin" abre la hoja con el fin propuesto; guardar pausa por RPC y recorta el tramo', async () => {
    await renderNow(1280);
    fireEvent.press(within(screen.getByTestId(`task-${TEST_TASK_ID}`)).getByTestId('fix-timer'));
    expect(screen.getByTestId('fix-timer-sheet')).toBeTruthy();
    const proposed = defaultTimerEnd(staleSince, new Date());
    expect(screen.getByTestId('fix-timer-time')).toHaveTextContent(proposed.time);
    expect(screen.getByTestId('fix-timer-duration')).toHaveTextContent(/^El tramo queda en (1h 0\dm|\d\dm)$/);
    expect(screen.queryByTestId('fix-timer-long')).toBeNull();

    await act(async () => fireEvent.press(screen.getByTestId('fix-timer-save')));
    await waitFor(() => expect(entryUpdates()).toHaveLength(1));
    expect(confirm).not.toHaveBeenCalled();
    // Primero la RPC (el cliente nunca edita un tramo abierto) y después el recorte del tramo cerrado.
    expect(mock.rpcCalls).toEqual([{ fn: 'pause_task', args: { p_task_id: TEST_TASK_ID } }]);
    const update = entryUpdates()[0];
    expect(update.args[update.methods.indexOf('update')]).toEqual([{ started_at: staleSince, ended_at: momentToDate(proposed)!.toISOString(), note: null }]);
    expect(update.args[update.methods.indexOf('eq')]).toEqual(['id', '55555555-5555-4555-8555-555555555555']);
    await waitFor(() => expect(screen.queryByTestId('fix-timer-sheet')).toBeNull());
  });

  it('más de 12 h avisa y pide confirmación; cancelar no pausa ni guarda', async () => {
    await renderNow(1280);
    fireEvent.press(within(screen.getByTestId(`task-${TEST_TASK_ID}`)).getByTestId('fix-timer'));
    // Fin = hace 5 min (hoy): el tramo quedaría en ~16 h 50 min.
    const end = new Date(Date.now() - 5 * 60_000);
    fireEvent.press(screen.getByTestId('fix-timer-date'));
    fireEvent.press(screen.getByTestId(`fix-timer-date-calendar-day-${toBusinessDate(end)}`));
    fireEvent.press(screen.getByTestId('fix-timer-time'));
    fireEvent.changeText(screen.getByTestId('fix-timer-time-exact'), formatBusinessTime(end));
    fireEvent.press(screen.getByTestId('fix-timer-time-done'));
    expect(screen.getByTestId('fix-timer-long')).toBeTruthy();
    expect(screen.getByTestId('fix-timer-duration')).toHaveTextContent(/^El tramo queda en 16h \d\dm$/);

    confirm.mockResolvedValueOnce(false);
    await act(async () => fireEvent.press(screen.getByTestId('fix-timer-save')));
    expect(confirm).toHaveBeenCalledWith('Tramo muy largo', expect.stringMatching(/^Un tramo dura 16h \d\dm\. ¿Es correcto\?$/), 'Sí, guardar');
    expect(mock.rpcCalls).toHaveLength(0);
    expect(entryUpdates()).toHaveLength(0);
    expect(screen.getByTestId('fix-timer-sheet')).toBeTruthy();

    confirm.mockResolvedValueOnce(true);
    await act(async () => fireEvent.press(screen.getByTestId('fix-timer-save')));
    await waitFor(() => expect(entryUpdates()).toHaveLength(1));
    expect(mock.rpcCalls.map((c) => c.fn)).toEqual(['pause_task']);
  });

  it('un fin anterior al inicio no se guarda', async () => {
    await renderNow(1280);
    fireEvent.press(within(screen.getByTestId(`task-${TEST_TASK_ID}`)).getByTestId('fix-timer'));
    // Un minuto antes del inicio (fecha y hora del mismo instante: no depende de la hora en que corra la prueba).
    const before = new Date(new Date(staleSince).getTime() - 60_000);
    fireEvent.press(screen.getByTestId('fix-timer-date'));
    fireEvent.press(screen.getByTestId(`fix-timer-date-calendar-day-${toBusinessDate(before)}`));
    fireEvent.press(screen.getByTestId('fix-timer-time'));
    fireEvent.changeText(screen.getByTestId('fix-timer-time-exact'), formatBusinessTime(before));
    fireEvent.press(screen.getByTestId('fix-timer-time-done'));
    await act(async () => fireEvent.press(screen.getByTestId('fix-timer-save')));
    expect(screen.getByTestId('fix-timer-error')).toHaveTextContent('El fin debe ser posterior al inicio del tramo.');
    expect(mock.rpcCalls).toHaveLength(0);
    expect(entryUpdates()).toHaveLength(0);
  });
});

describe('columna Tiempo de Pendientes (escritorio)', () => {
  it.each([1280, 1440, 1920])('a %i px "175h 00m" va en una sola línea y la columna no se encoge', async (width) => {
    await renderNow(width);
    const clock = within(screen.getByTestId('task-pen-largo')).getByTestId('clock');
    expect(clock).toHaveTextContent(/^175h 00m$/);
    expect(clock.props.numberOfLines).toBe(1);
    const style = flat(clock.props.style);
    expect(style).toMatchObject({ width: PENDING_TIME_COL_WIDTH, flexShrink: 0, fontFamily: type.monoSm.fontFamily, fontSize: 13 });
    // JetBrains Mono: cada carácter mide 0.6 em. "999h 59m" son 8 caracteres.
    expect(PENDING_TIME_COL_WIDTH).toBeGreaterThanOrEqual(Math.ceil(8 * 13 * 0.6) + 8);
  });
});
