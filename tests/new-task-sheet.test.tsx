/**
 * P-011/P-013: la hoja "Nueva tarea" dentro del árbol real de rutas. "Por hacer": el botón
 * principal dice "Guardar en Por iniciar" y cambia con el interruptor; "Tipo de trabajo" solo si el
 * área clasifica por tipo; el chip de fecha abre un calendario. "Ya la hice": tramos con pickers,
 * validaciones antes de llamar y register_past_task al guardar.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({ signedIn: true, areas: m.fixtureAreas, requesters: m.fixtureRequesters });
  return { supabase: mock.client, __mock: mock };
});

import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';
import type { createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;

describe('hoja Nueva tarea', () => {
  it('botón principal según el interruptor, tipo de trabajo solo con track_by_type y calendario en "Fecha"', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());

    const save = screen.getByTestId('save-task');
    expect(save).toHaveTextContent('Guardar en Por iniciar');
    const sw = screen.getByTestId('start-now');
    expect(sw).not.toBeChecked();
    fireEvent.press(sw);
    expect(screen.getByTestId('start-now')).toBeChecked();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar e iniciar');

    // Área A clasifica por tipo → Select "Tipo de trabajo"; Área B no.
    expect(screen.getByTestId('work-type')).toBeTruthy();
    fireEvent.press(screen.getByTestId('area-Área B'));
    expect(screen.queryByTestId('work-type')).toBeNull();
    expect(screen.getByTestId('requester')).toBeTruthy();

    // Fechas rápidas: Hoy, Mañana, Viernes y el chip "Fecha" que abre el calendario (sin campo de texto).
    for (const label of ['Hoy', 'Mañana', 'Viernes']) expect(screen.getByTestId(`due-${label}`)).toBeTruthy();
    expect(screen.queryByTestId('due')).toBeNull();
    fireEvent.press(screen.getByTestId('due-pick'));
    expect(screen.getByTestId('due-pick-calendar')).toBeTruthy();
    expect(screen.getByTestId('due-pick-calendar-month')).toHaveTextContent(/^[A-Z][a-z]+ \d{4}$/);
    expect(screen.getByTestId('new-task-form-close')).toBeTruthy();
  });

  it('"Ya la hice": tramos con pickers, validaciones y register_past_task', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
    expect(screen.queryByTestId('past-work')).toBeNull();

    fireEvent.press(screen.getByTestId('mode-done'));
    expect(screen.getByTestId('past-work')).toBeTruthy();
    expect(screen.queryByTestId('start-now')).toBeNull();
    expect(screen.getByTestId('save-task')).toHaveTextContent('Guardar en Completadas');
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea pasada de ejemplo');

    // Un tramo por defecto (última hora hasta ahora); se fija a 09:00–11:00 de hoy con los pickers.
    expect(screen.getAllByTestId(/^entry-\d+$/)).toHaveLength(1);
    const setTime = (id: string, hour: number, minute: number) => {
      fireEvent.press(screen.getByTestId(id));
      fireEvent.press(screen.getByTestId(`${id}-hour-${hour}`));
      fireEvent.press(screen.getByTestId(`${id}-minute-${minute}`));
      fireEvent.press(screen.getByTestId(`${id}-done`));
    };
    setTime('entry-0-start', 0, 30);
    setTime('entry-0-end', 0, 10);
    fireEvent.press(screen.getByTestId('save-task'));
    expect(screen.getByTestId('form-error')).toHaveTextContent('El fin de cada tramo debe ser posterior a su inicio.');
    expect(mock.rpcCalls.filter((c) => c.fn === 'register_past_task')).toHaveLength(0);

    // Dos tramos traslapados: 00:10–00:30 y 00:20–00:40.
    setTime('entry-0-start', 0, 10);
    setTime('entry-0-end', 0, 30);
    fireEvent.press(screen.getByTestId('add-entry'));
    expect(screen.getAllByTestId(/^entry-\d+$/)).toHaveLength(2);
    setTime('entry-1-start', 0, 20);
    setTime('entry-1-end', 0, 40);
    fireEvent.press(screen.getByTestId('save-task'));
    expect(screen.getByTestId('form-error')).toHaveTextContent('Hay tramos que se traslapan.');

    // Corregido (00:30–00:40): total 30m, término por defecto = fin del último tramo, y guarda por RPC.
    setTime('entry-1-start', 0, 30);
    expect(screen.getByTestId('past-total')).toHaveTextContent('Total 30m');
    expect(screen.getByTestId('completed-time')).toHaveTextContent('00:40');
    fireEvent.press(screen.getByTestId('save-task'));
    await waitFor(() => expect(mock.rpcCalls.filter((c) => c.fn === 'register_past_task')).toHaveLength(1));
    const args = mock.rpcCalls.find((c) => c.fn === 'register_past_task')!.args as { p_title: string; p_entries: { started_at: string; ended_at: string }[]; p_completed_at: string };
    expect(args.p_title).toBe('Tarea pasada de ejemplo');
    expect(args.p_entries).toHaveLength(2);
    expect(new Date(args.p_entries[1].ended_at).getTime() - new Date(args.p_entries[1].started_at).getTime()).toBe(600_000);
    expect(args.p_completed_at).toBe(args.p_entries[1].ended_at);
  });
});
