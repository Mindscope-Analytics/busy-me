/** Toques del widget contra la base (ADR-0018): sesión, RPC, cortes de red y relectura. */
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/lib/queries', () => ({
  errorMessage: (e: Error) => `traducido: ${e.message}`,
  pauseAll: jest.fn(),
  pauseTask: jest.fn(),
  activateTask: jest.fn(),
  fetchStartedTasks: jest.fn(),
  fetchAreaColors: jest.fn(),
}));

import * as q from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { runWidgetRequest, STEP_TIMEOUT_MS, withTimeout } from '../lib/widget/run';
import { fixtureAreas, makeTask, TEST_TASK_ID } from './supabase-app-mock';

const getSession = supabase.auth.getSession as unknown as jest.Mock;
const mocked = q as unknown as Record<'pauseAll' | 'pauseTask' | 'activateTask' | 'fetchStartedTasks' | 'fetchAreaColors', jest.Mock>;

beforeEach(() => {
  jest.resetAllMocks();
  getSession.mockResolvedValue({ data: { session: { user: {} } }, error: null });
  mocked.fetchStartedTasks.mockResolvedValue([makeTask({ id: TEST_TASK_ID })]);
  mocked.fetchAreaColors.mockResolvedValue(fixtureAreas);
});

it('pausa una, pausa todas y activa con la RPC que toca, y relee', async () => {
  await runWidgetRequest({ action: 'PAUSE', taskId: TEST_TASK_ID });
  expect(mocked.pauseTask).toHaveBeenCalledWith(TEST_TASK_ID);
  await runWidgetRequest({ action: 'ACTIVATE', taskId: TEST_TASK_ID });
  expect(mocked.activateTask).toHaveBeenCalledWith(TEST_TASK_ID);
  const s = await runWidgetRequest({ action: 'PAUSE_ALL' });
  expect(mocked.pauseAll).toHaveBeenCalledTimes(1);
  expect(s).toMatchObject({ kind: 'ready', active: [], pending: [{ id: TEST_TASK_ID }], notice: null });
});

it('actualizar no llama a ninguna RPC de estado', async () => {
  await runWidgetRequest({ action: 'REFRESH' });
  expect(mocked.pauseAll).not.toHaveBeenCalled();
  expect(mocked.pauseTask).not.toHaveBeenCalled();
  expect(mocked.activateTask).not.toHaveBeenCalled();
});

it('sin sesión pide entrar y no toca la base', async () => {
  getSession.mockResolvedValue({ data: { session: null }, error: null });
  expect(await runWidgetRequest({ action: 'PAUSE_ALL' })).toEqual({ kind: 'signed-out' });
  expect(mocked.pauseAll).not.toHaveBeenCalled();
});

it('si el token no se pudo renovar por la red NO dice "sin sesión": ofrece reintentar lo mismo', async () => {
  getSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'x' } });
  expect(await runWidgetRequest({ action: 'PAUSE_ALL' })).toMatchObject({ kind: 'failed', retry: { action: 'PAUSE_ALL' } });
});

it('sin red al pausar: no afirma que pausó y reintenta la misma tarea', async () => {
  mocked.pauseTask.mockRejectedValue(new Error('TypeError: Network request failed'));
  const s = await runWidgetRequest({ action: 'PAUSE', taskId: TEST_TASK_ID });
  expect(s).toEqual({ kind: 'failed', message: 'No pude confirmar la pausa.', retry: { action: 'PAUSE', taskId: TEST_TASK_ID } });
  expect(mocked.fetchStartedTasks).not.toHaveBeenCalled();
});

it('si el servidor rechaza la acción, lo dice y muestra el estado real', async () => {
  mocked.pauseTask.mockRejectedValue(new Error('task not found'));
  expect(await runWidgetRequest({ action: 'PAUSE', taskId: TEST_TASK_ID })).toMatchObject({ kind: 'ready', notice: 'traducido: task not found' });
});

it('pausó pero no pudo releer: reintentar solo actualiza', async () => {
  mocked.fetchStartedTasks.mockRejectedValue(new Error('Network request failed'));
  expect(await runWidgetRequest({ action: 'PAUSE_ALL' })).toMatchObject({ kind: 'failed', message: 'No pude leer tus tareas.', retry: { action: 'REFRESH' } });
});

it('rechazada y sin relectura (servidor caído detrás del proxy): no afirma que pausó', async () => {
  mocked.pauseAll.mockRejectedValue(new Error('Bad Gateway'));
  mocked.fetchStartedTasks.mockRejectedValue(new Error('Bad Gateway'));
  expect(await runWidgetRequest({ action: 'PAUSE_ALL' })).toMatchObject({ kind: 'failed', message: 'No pude confirmar la pausa.', retry: { action: 'PAUSE_ALL' } });
});

it('corta la espera: los tres pasos caben en los 30 s que da Android', async () => {
  expect(STEP_TIMEOUT_MS * 3).toBeLessThan(30_000);
  await expect(withTimeout(new Promise(() => undefined), 5)).rejects.toThrow('timeout');
  await expect(withTimeout(Promise.resolve(1), 5)).resolves.toBe(1);
});
