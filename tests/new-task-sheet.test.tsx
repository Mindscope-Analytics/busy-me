/**
 * P-011: la hoja "Nueva tarea" dentro del árbol real de rutas. El botón principal dice
 * "Guardar en Por iniciar" y cambia a "Guardar e iniciar" con el interruptor; "Tipo de trabajo"
 * solo aparece si el área clasifica por tipo.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  return { supabase: m.createAppSupabaseMock({ signedIn: true, areas: m.fixtureAreas, requesters: m.fixtureRequesters }).client };
});

import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';

describe('hoja Nueva tarea', () => {
  it('botón principal según el interruptor y tipo de trabajo solo con track_by_type', async () => {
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

    // Fechas rápidas: Hoy, Mañana, Viernes y selector.
    for (const label of ['Hoy', 'Mañana', 'Viernes']) expect(screen.getByTestId(`due-${label}`)).toBeTruthy();
    expect(screen.queryByTestId('due')).toBeNull();
    fireEvent.press(screen.getByTestId('due-pick'));
    expect(screen.getByTestId('due')).toBeTruthy();
    expect(screen.getByTestId('new-task-form-close')).toBeTruthy();
  });
});
