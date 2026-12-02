/**
 * P-011: "Ahora" cambia de layout por ancho de ventana. Celular (< 1024): tab bar, primera
 * activa como tarjeta navy, pendientes en lista, "Por iniciar · N tareas" colapsado y FAB.
 * Escritorio (≥ 1024): barra lateral con conteo de activas y áreas, tarjetas activas en grid,
 * pendientes en tabla y "Por iniciar" en columna con Iniciar. Datos ficticios: 2 activas, 3
 * pendientes, 4 por iniciar.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: m.boardFixture(),
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    today: [
      { task_id: 'act-1', allocated_seconds: 5040 },
      { task_id: 'pen-1', allocated_seconds: 7500 },
    ],
  });
  return { supabase: mock.client };
});

import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const dims = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;
const setWidth = (width: number) => dims.mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });

async function renderNow() {
  renderRouter('./app', { initialUrl: '/' });
  await waitFor(() => expect(screen.getByTestId('task-act-1')).toBeTruthy());
}

describe('Ahora en celular (390 px)', () => {
  beforeEach(() => setWidth(390));

  it('sin barra lateral, con FAB y "Hoy" con total y activas', async () => {
    await renderNow();
    expect(screen.queryByTestId('sidebar')).toBeNull();
    expect(screen.getByTestId('new-task')).toBeTruthy();
    expect(screen.getByTestId('today')).toHaveTextContent(/Hoy 3h 29m/); // 5040 + 7500 s
    expect(screen.getByTestId('today')).toHaveTextContent(/2 activas/);
  });

  it('la primera activa es la tarjeta grande con Pausar y Finalizar; el resto compactas solo con Pausar', async () => {
    await renderNow();
    const active = screen.getByTestId('section-active');
    expect(within(active).getAllByTestId(/^task-/)).toHaveLength(2);
    const hero = within(active).getByTestId('task-act-1');
    expect(within(hero).getByTestId('pause')).toBeTruthy();
    expect(within(hero).getByTestId('complete')).toBeTruthy();
    expect(within(hero).getByTestId('clock')).toHaveTextContent(/^1:2\d:\d\d$/);
    const compact = within(active).getByTestId('task-act-2');
    expect(within(compact).getByTestId('pause')).toBeTruthy();
    expect(within(compact).queryByTestId('complete')).toBeNull();
    expect(screen.getByText('Activas · 2')).toBeTruthy();
  });

  it('pendientes en lista con badge y Activar; sin columna "Solicitante"', async () => {
    await renderNow();
    const pending = screen.getByTestId('section-pending');
    expect(within(pending).getAllByTestId('activate')).toHaveLength(3);
    expect(within(pending).getByText('Vencida hace 1 d')).toBeTruthy();
    expect(within(pending).getByText('Vence mañana')).toBeTruthy();
    expect(within(pending).queryByText('Solicitante')).toBeNull();
    expect(within(pending).queryAllByTestId('clock')).toHaveLength(0); // el tiempo acumulado vive en el detalle (referencia)
  });

  it('"Por iniciar · 4 tareas" colapsado; al tocar se expande con Iniciar', async () => {
    await renderNow();
    expect(within(screen.getByTestId('section-backlog')).queryAllByTestId(/^task-/)).toHaveLength(0);
    const toggle = screen.getByTestId('toggle-backlog');
    expect(toggle).toHaveTextContent('Por iniciar · 4 tareas');
    expect(toggle).not.toBeExpanded();
    fireEvent.press(toggle);
    expect(toggle).toBeExpanded();
    const backlog = screen.getByTestId('section-backlog');
    expect(within(backlog).getAllByTestId(/^task-/)).toHaveLength(4);
    expect(within(backlog).getAllByTestId('start')).toHaveLength(4);
  });
});

describe('Ahora en escritorio (1440 px)', () => {
  beforeEach(() => setWidth(1440));

  it('barra lateral con "2 activas" y áreas con conteo; sin FAB ni toggle', async () => {
    await renderNow();
    const sidebar = screen.getByTestId('sidebar');
    expect(within(sidebar).getByTestId('sidebar-active-count')).toHaveTextContent('2 activas');
    expect(within(sidebar).getByTestId('sidebar-area-Área A')).toHaveTextContent(/Área A\s*7/);
    expect(within(sidebar).getByTestId('sidebar-area-Área B')).toHaveTextContent(/Área B\s*2/);
    expect(within(sidebar).getByRole('tab', { name: 'Ahora' })).toBeSelected();
    expect(screen.queryByTestId('toggle-backlog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Nueva tarea' })).toBeTruthy();
  });

  it('activas en grid, todas con Pausar y Finalizar; pendientes en tabla; por iniciar visible con Iniciar', async () => {
    await renderNow();
    const active = screen.getByTestId('section-active');
    expect(within(active).getAllByTestId('pause')).toHaveLength(2);
    expect(within(active).getAllByTestId('complete')).toHaveLength(2);
    const pending = screen.getByTestId('section-pending');
    expect(within(pending).getByText('Solicitante')).toBeTruthy();
    expect(within(pending).getByText('Tiempo')).toBeTruthy();
    expect(within(pending).getAllByTestId('activate')).toHaveLength(3);
    expect(within(screen.getByTestId('section-backlog')).getAllByTestId('start')).toHaveLength(4);
  });

  it('"Hoy" muestra el total y las horas del área con track_by_type', async () => {
    await renderNow();
    const today = screen.getByTestId('today');
    expect(today).toHaveTextContent(/Hoy: 3h 29m/);
    expect(today).toHaveTextContent(/Área A 3h 29m/); // ambas filas de hoy pertenecen a Área A
  });

  it('las áreas de la barra lateral filtran el tablero', async () => {
    await renderNow();
    fireEvent.press(screen.getByTestId('sidebar-area-Área B'));
    await waitFor(() => expect(within(screen.getByTestId('section-active')).getAllByTestId(/^task-/)).toHaveLength(1));
    expect(within(screen.getByTestId('section-pending')).getAllByTestId(/^task-/)).toHaveLength(1);
  });
});
