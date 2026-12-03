/** P-013: borrar una tarea desde Completadas pide confirmación con el tiempo registrado y solo borra si se acepta. */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: [m.makeTask({ id: m.TEST_TASK_ID, title: 'Tarea completada 1', status: 'done', completed_at: new Date().toISOString(), closed_clock_seconds: 7500, total_clock_seconds: 7500 })],
    areas: m.fixtureAreas,
    today: [{ task_id: m.TEST_TASK_ID, day: m.todayYmd(), allocated_seconds: 7500 }],
  });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn() }));

import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';
import { confirmAsync } from '@/lib/confirm';
import { TEST_TASK_ID, type createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;
const confirm = confirmAsync as jest.Mock;
const deleteCalls = () => mock.calls.filter((c) => c.table === 'tasks' && c.methods.includes('delete'));

describe('Completadas › Borrar tarea', () => {
  it('confirma con el tiempo registrado; cancelar no borra, aceptar sí', async () => {
    renderRouter('./app', { initialUrl: '/done' });
    await waitFor(() => expect(screen.getByTestId(`task-${TEST_TASK_ID}`)).toBeTruthy());

    confirm.mockResolvedValueOnce(false);
    fireEvent.press(screen.getByTestId('delete'));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith('Borrar tarea', 'Se borrará la tarea y su tiempo registrado (2h 05m). No se puede deshacer.', 'Borrar');
    expect(deleteCalls()).toHaveLength(0);

    confirm.mockResolvedValueOnce(true);
    fireEvent.press(screen.getByTestId('delete'));
    await waitFor(() => expect(deleteCalls()).toHaveLength(1));
  });
});
