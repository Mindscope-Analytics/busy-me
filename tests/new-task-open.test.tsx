/**
 * P-017: "Ya la hice" con "Sigue abierta" guarda por register_past_task con p_leave_open y sin
 * fecha de término; un tramo de más de 12 h avisa y pide confirmación antes de guardar.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({ signedIn: true, areas: m.fixtureAreas, requesters: m.fixtureRequesters });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn() }));

import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';
import { confirmAsync } from '@/lib/confirm';
import { addDays, toBusinessDate } from '@/lib/time';
import type { createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;
const confirm = confirmAsync as jest.Mock;
const registerCalls = () => mock.rpcCalls.filter((c) => c.fn === 'register_past_task');
const setTime = (id: string, hour: number, minute: number) => {
  fireEvent.press(screen.getByTestId(id));
  fireEvent.press(screen.getByTestId(`${id}-hour-${hour}`));
  fireEvent.press(screen.getByTestId(`${id}-minute-${minute}`));
  fireEvent.press(screen.getByTestId(`${id}-done`));
};

describe('Nueva tarea › Ya la hice › Sigue abierta y tramos largos', () => {
  beforeEach(() => {
    mock.rpcCalls.length = 0;
    confirm.mockReset();
    // La hoja se abre sola (sin pantalla previa): el back tras guardar no tiene a dónde ir.
    jest.spyOn(router, 'back').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  it('"Sigue abierta" oculta la fecha de término, cambia el botón y llama a la RPC con p_leave_open', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mode-done'));
    fireEvent.changeText(screen.getByTestId('title'), 'Caso de soporte de ejemplo');
    setTime('entry-0-start', 0, 10);
    setTime('entry-0-end', 0, 30);
    expect(screen.getByTestId('completed-date')).toBeTruthy();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar en Completadas');

    fireEvent(screen.getByTestId('leave-open'), 'valueChange', true);
    expect(screen.queryByTestId('completed-date')).toBeNull();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar y dejar abierta');

    fireEvent.press(screen.getByTestId('save-task'));
    await waitFor(() => expect(registerCalls()).toHaveLength(1));
    const args = registerCalls()[0].args as { p_leave_open: boolean; p_completed_at: string | null; p_entries: unknown[] };
    expect(args.p_leave_open).toBe(true);
    expect(args.p_completed_at).toBeNull();
    expect(args.p_entries).toHaveLength(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('un tramo de más de 12 h muestra el aviso y pide confirmación; cancelar no guarda', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mode-done'));
    fireEvent.changeText(screen.getByTestId('title'), 'Tramo largo de ejemplo');
    // Ayer 00:10 → "Termina otro día" (hoy) 00:30 = 24 h 20 m.
    const today = toBusinessDate(new Date());
    const yesterday = addDays(today, -1);
    fireEvent.press(screen.getByTestId('entry-0-date'));
    if (!screen.queryByTestId(`entry-0-date-calendar-day-${yesterday}`)) fireEvent.press(screen.getByTestId('entry-0-date-calendar-prev'));
    fireEvent.press(screen.getByTestId(`entry-0-date-calendar-day-${yesterday}`));
    setTime('entry-0-start', 0, 10);
    setTime('entry-0-end', 0, 30);
    expect(screen.queryByTestId('entry-0-long')).toBeNull();
    fireEvent.press(screen.getByTestId('entry-0-next-day'));
    expect(screen.getByTestId('entry-0-end-date')).toBeTruthy();
    expect(screen.getByTestId('entry-0-duration')).toHaveTextContent('24h 20m');
    expect(screen.getByTestId('entry-0-long')).toHaveTextContent(/^Más de 12 h seguidas/);

    confirm.mockResolvedValueOnce(false);
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(confirm).toHaveBeenCalledWith('Tramo muy largo', 'Un tramo dura 24h 20m. ¿Es correcto?', 'Sí, guardar');
    expect(registerCalls()).toHaveLength(0);

    confirm.mockResolvedValueOnce(true);
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(registerCalls()).toHaveLength(1);

    // "Mismo día" vuelve a ocultar la fecha de fin y quita el aviso.
    fireEvent.press(screen.getByTestId('entry-0-same-day'));
    expect(screen.queryByTestId('entry-0-end-date')).toBeNull();
    expect(screen.queryByTestId('entry-0-long')).toBeNull();
  });
});
