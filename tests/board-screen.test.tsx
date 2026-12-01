/**
 * P-010: con 0 activas, la sección "Activas" muestra solo "Nada activo" (sin sugeridas) y cada
 * tarea aparece en UNA sola sección del tablero. El doble trae una tarea started sin
 * cronómetro (→ Pendientes) y ninguna activa.
 */
jest.mock('@/lib/supabase', () => {
  const { createAppSupabaseMock: create } = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const m = create({ signedIn: true });
  return { supabase: m.client };
});

import { renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { TEST_TASK_ID } from './supabase-app-mock';

describe('tablero "Ahora" sin activas', () => {
  it('muestra solo "Nada activo" en Activas y cada tarea en una sola sección', async () => {
    renderRouter('./app', { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId(`task-${TEST_TASK_ID}`)).toBeTruthy());

    // Activas (0): solo la línea "Nada activo", sin tarjetas ni cronómetro.
    const active = screen.getByTestId('section-active');
    expect(within(active).getByText('Nada activo')).toBeTruthy();
    expect(within(active).queryAllByTestId(/^task-/)).toHaveLength(0);
    expect(within(active).queryAllByTestId('clock')).toHaveLength(0);

    // La tarea pendiente aparece exactamente una vez en toda la pantalla.
    expect(screen.getAllByTestId(`task-${TEST_TASK_ID}`)).toHaveLength(1);
    expect(within(screen.getByTestId('section-pending')).getAllByTestId(/^task-/)).toHaveLength(1);
    expect(within(screen.getByTestId('section-backlog')).queryAllByTestId(/^task-/)).toHaveLength(0);
  });
});
