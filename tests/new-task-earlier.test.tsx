/**
 * P-019: Nueva tarea › Por hacer › "Empezó antes". El interruptor muestra fecha y hora de inicio
 * (por defecto ahora, redondeado a 5 min hacia abajo), oculta "Iniciar al guardar", y al guardar
 * llama a create_started_task con ese instante: la tarea nace Activa. Un inicio de hace más de
 * 12 h avisa y pide confirmación.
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
import { clockParts } from '@/lib/calendar';
import { confirmAsync } from '@/lib/confirm';
import { floorToStep } from '@/lib/pastWork';
import { formatBusinessTime, toBusinessDate } from '@/lib/time';
import type { createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;
const confirm = confirmAsync as jest.Mock;
const startedCalls = () => mock.rpcCalls.filter((c) => c.fn === 'create_started_task');
const taskInserts = () => mock.calls.filter((c) => c.table === 'tasks' && c.methods.includes('insert'));

function pickDate(id: string, ymd: string) {
  fireEvent.press(screen.getByTestId(id));
  if (!screen.queryByTestId(`${id}-calendar-day-${ymd}`)) fireEvent.press(screen.getByTestId(`${id}-calendar-prev`));
  fireEvent.press(screen.getByTestId(`${id}-calendar-day-${ymd}`));
}
function pickTime(id: string, hour: number, minute: number) {
  fireEvent.press(screen.getByTestId(id));
  fireEvent.press(screen.getByTestId(`${id}-hour-${hour}`));
  fireEvent.press(screen.getByTestId(`${id}-minute-${minute}`));
  fireEvent.press(screen.getByTestId(`${id}-done`));
}
/** Fija el inicio en un instante (múltiplo de 5 min) con los pickers, cruce de medianoche incluido. */
function pickStart(at: Date) {
  const { hour, minute } = clockParts(formatBusinessTime(at));
  pickDate('earlier-date', toBusinessDate(at));
  pickTime('earlier-time', hour, minute);
}

async function openForm() {
  renderRouter('./app', { initialUrl: '/task/new' });
  await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
}

describe('Nueva tarea › Por hacer › Empezó antes', () => {
  beforeEach(() => {
    mock.rpcCalls.length = 0;
    mock.calls.length = 0;
    confirm.mockReset();
    jest.spyOn(router, 'back').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('el interruptor muestra fecha y hora (ahora, a 5 min), oculta "Iniciar al guardar" y cambia el botón', async () => {
    await openForm();
    expect(screen.queryByTestId('earlier-start')).toBeNull();
    expect(screen.getByTestId('start-now')).toBeTruthy();

    const before = formatBusinessTime(floorToStep(new Date()));
    fireEvent.press(screen.getByTestId('started-earlier'));
    const after = formatBusinessTime(floorToStep(new Date()));
    expect(screen.getByTestId('started-earlier')).toBeChecked();
    expect(screen.getByTestId('earlier-date')).toBeTruthy();
    expect([before, after]).toContain(screen.getByTestId('earlier-time').props.accessibilityLabel.replace('Hora de inicio: ', ''));
    expect(screen.queryByTestId('start-now')).toBeNull();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar y activar');
    expect(screen.getByTestId('earlier-elapsed')).toHaveTextContent(/^Lleva \dm$/);
    expect(screen.queryByTestId('earlier-long')).toBeNull();

    // Apagarlo vuelve al formulario de siempre; en "Ya la hice" no aparece.
    fireEvent.press(screen.getByTestId('started-earlier'));
    expect(screen.queryByTestId('earlier-start')).toBeNull();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar en Por iniciar');
    fireEvent.press(screen.getByTestId('mode-done'));
    expect(screen.queryByTestId('started-earlier')).toBeNull();
  });

  it('hace 2 h: guarda con create_started_task y ese inicio, sin insert directo ni confirmación', async () => {
    await openForm();
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea en curso de ejemplo');
    fireEvent.press(screen.getByTestId('started-earlier'));
    const start = floorToStep(new Date(Date.now() - 2 * 3_600_000));
    pickStart(start);
    expect(screen.getByTestId('earlier-elapsed')).toHaveTextContent(/^Lleva 2h 0\dm$/);

    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(startedCalls()).toHaveLength(1);
    const args = startedCalls()[0].args as { p_title: string; p_started_at: string; p_priority: number };
    expect(args.p_title).toBe('Tarea en curso de ejemplo');
    expect(args.p_started_at).toBe(start.toISOString());
    expect(args.p_priority).toBe(2);
    expect(taskInserts()).toHaveLength(0);
    expect(mock.rpcCalls.some((c) => c.fn === 'start_task' || c.fn === 'activate_task')).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('sin título no pregunta ni guarda', async () => {
    await openForm();
    fireEvent.press(screen.getByTestId('started-earlier'));
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(screen.getByTestId('form-error')).toHaveTextContent('Escribe un título.');
    expect(confirm).not.toHaveBeenCalled();
    expect(startedCalls()).toHaveLength(0);
  });

  it('hace más de 12 h: aviso junto a los pickers y confirmación; cancelar no guarda', async () => {
    await openForm();
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea de ayer de ejemplo');
    fireEvent.press(screen.getByTestId('started-earlier'));
    const start = floorToStep(new Date(Date.now() - 13 * 3_600_000));
    pickStart(start);
    expect(screen.getByTestId('earlier-long')).toHaveTextContent(/^Empezó hace más de 12 h/);

    confirm.mockResolvedValueOnce(false);
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(confirm).toHaveBeenCalledWith('Empezó hace más de 12 h', expect.stringMatching(/^El cronómetro arrancará con 13h 0\dm\. ¿Es correcto\?$/), 'Sí, guardar');
    expect(startedCalls()).toHaveLength(0);

    confirm.mockResolvedValueOnce(true);
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(startedCalls()).toHaveLength(1);
    expect((startedCalls()[0].args as { p_started_at: string }).p_started_at).toBe(start.toISOString());
  });
});
