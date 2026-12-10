/**
 * P-019: el cliente en "Ahora". Activas: "Área · Cliente · Tipo de trabajo". Pendientes: columna
 * Cliente en la tabla de escritorio (solo si alguna área usa campos comerciales) y en la línea de
 * metadatos en celular. Una tarea de un área sin campos comerciales no muestra cliente.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const tasks = m.boardFixture().map((t) => {
    if (t.id === 'act-1') return { ...t, client_id: m.TEST_CLIENT_ID, opportunity: 'Oportunidad de ejemplo' };
    if (t.id === 'pen-1') return { ...t, client_id: m.TEST_CLIENT_B_ID };
    // Área B no usa campos comerciales: su cliente no se muestra.
    if (t.id === 'pen-3') return { ...t, client_id: m.TEST_CLIENT_ID };
    return t;
  });
  const mock = m.createAppSupabaseMock({ signedIn: true, tasks, areas: m.fixtureCommercialAreas, requesters: m.fixtureRequesters, workTypes: m.fixtureWorkTypes, clients: m.fixtureClients });
  return { supabase: mock.client };
});

import { renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const dims = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;
const setWidth = (width: number) => dims.mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });

async function renderNow() {
  renderRouter('./app', { initialUrl: '/' });
  await waitFor(() => expect(screen.getByTestId('task-act-1')).toBeTruthy());
}

describe('Ahora con campos comerciales', () => {
  it('escritorio: tarjeta activa "Área · Cliente · Tipo" y columna Cliente en Pendientes', async () => {
    setWidth(1440);
    await renderNow();
    expect(within(screen.getByTestId('task-act-1')).getByTestId('meta')).toHaveTextContent('Área A · Cliente 1 · SI · Tipo A · Solicitante 1');
    expect(within(screen.getByTestId('task-act-2')).getByTestId('meta')).toHaveTextContent('Área B');

    const pending = screen.getByTestId('section-pending');
    expect(within(pending).getByText('Cliente')).toBeTruthy();
    expect(within(within(pending).getByTestId('task-pen-1')).getByTestId('row-client')).toHaveTextContent('Cliente 2');
    expect(within(within(pending).getByTestId('task-pen-2')).getByTestId('row-client')).toHaveTextContent('—');
    expect(within(within(pending).getByTestId('task-pen-3')).getByTestId('row-client')).toHaveTextContent('—');
  });

  it('celular: el cliente va en la línea de metadatos de Pendientes y en la tarjeta activa', async () => {
    setWidth(390);
    await renderNow();
    expect(within(screen.getByTestId('task-act-1')).getByTestId('meta')).toHaveTextContent('Área A · Cliente 1 · SI · Tipo A · Solicitante 1');
    const pending = screen.getByTestId('section-pending');
    expect(within(within(pending).getByTestId('task-pen-1')).getByTestId('meta')).toHaveTextContent(/^Solicitante 1 · Cliente 2 · Tipo A/);
    expect(within(within(pending).getByTestId('task-pen-3')).getByTestId('meta')).not.toHaveTextContent(/Cliente/);
  });
});
