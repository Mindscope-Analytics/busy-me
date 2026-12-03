/**
 * P-016: orden por prioridad en el tablero, bandera discreta de prioridad Alta (Baja atenuada) y
 * tipo de trabajo visible en Pendientes, Activas y Por iniciar, en celular (390) y escritorio
 * (1440). Datos ficticios de supabase-app-mock: Área A desglosa por tipo ("Tipo A"), Área B no.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: m.boardFixture(),
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    workTypes: m.fixtureWorkTypes,
  });
  return { supabase: mock.client };
});

import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import '@/lib/supabase';
import { colors } from '../theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const dims = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;
const setWidth = (width: number) => dims.mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });
const flat = (style: unknown) => StyleSheet.flatten(style as Parameters<typeof StyleSheet.flatten>[0]) as Record<string, unknown>;

async function renderNow() {
  renderRouter('./app', { initialUrl: '/' });
  await waitFor(() => expect(screen.getByTestId('task-act-1')).toBeTruthy());
}
const idsIn = (section: string) => within(screen.getByTestId(section)).getAllByTestId(/^task-/).map((n) => n.props.testID as string);

describe('celular (390 px)', () => {
  beforeEach(() => setWidth(390));

  it('Pendientes ordena Alta primero y luego por vencimiento; Por iniciar deja la Baja al final', async () => {
    await renderNow();
    expect(idsIn('section-pending')).toEqual(['task-pen-2', 'task-pen-1', 'task-pen-3']); // pen-2 es Alta aunque pen-1 esté vencida
    fireEvent.press(screen.getByTestId('toggle-backlog'));
    expect(idsIn('section-backlog')).toEqual(['task-bak-1', 'task-bak-2', 'task-bak-3', 'task-bak-4']);
  });

  it('bandera roja solo en la Alta; la Baja con el título atenuado', async () => {
    await renderNow();
    const pending = screen.getByTestId('section-pending');
    expect(within(within(pending).getByTestId('task-pen-2')).getByLabelText('Prioridad alta')).toBeTruthy();
    expect(within(within(pending).getByTestId('task-pen-1')).queryByLabelText('Prioridad alta')).toBeNull();
    expect(within(pending).getAllByTestId('priority-high')).toHaveLength(1);
    fireEvent.press(screen.getByTestId('toggle-backlog'));
    const low = within(screen.getByTestId('task-bak-4')).getByText('Tarea por iniciar 4');
    expect(flat(low.props.style)).toMatchObject({ color: colors.textSecondary });
    const normal = within(screen.getByTestId('task-bak-2')).getByText('Tarea por iniciar 2');
    expect(flat(normal.props.style)).toMatchObject({ color: colors.text });
  });

  it('tipo de trabajo en la línea de metadatos de Pendientes, en la tarjeta activa y en Por iniciar; nunca en áreas sin desglose', async () => {
    await renderNow();
    const pending = screen.getByTestId('section-pending');
    expect(within(within(pending).getByTestId('task-pen-1')).getByTestId('meta')).toHaveTextContent(/^Solicitante 1 · Tipo A/);
    expect(within(within(pending).getByTestId('task-pen-3')).getByTestId('meta')).toHaveTextContent(/^Área B · vence en 4 d$/);
    expect(within(screen.getByTestId('task-act-1')).getByTestId('meta')).toHaveTextContent('Área A · Tipo A · Solicitante 1');
    expect(within(screen.getByTestId('task-act-2')).getByTestId('meta')).toHaveTextContent(/^Área B$/);
    fireEvent.press(screen.getByTestId('toggle-backlog'));
    expect(within(screen.getByTestId('task-bak-1')).getByTestId('row-work-type')).toHaveTextContent('Tipo A');
    expect(within(screen.getByTestId('task-bak-2')).queryByTestId('row-work-type')).toBeNull();
  });
});

describe('escritorio (1440 px)', () => {
  beforeEach(() => setWidth(1440));

  it('la tabla de Pendientes tiene columna "Tipo" con el tipo o "—", y conserva el orden por prioridad', async () => {
    await renderNow();
    const pending = screen.getByTestId('section-pending');
    expect(within(pending).getByText('Tipo')).toBeTruthy();
    expect(idsIn('section-pending')).toEqual(['task-pen-2', 'task-pen-1', 'task-pen-3']);
    expect(within(within(pending).getByTestId('task-pen-1')).getByTestId('row-work-type')).toHaveTextContent('Tipo A');
    expect(within(within(pending).getByTestId('task-pen-3')).getByTestId('row-work-type')).toHaveTextContent('—');
    expect(within(within(pending).getByTestId('task-pen-2')).getByLabelText('Prioridad alta')).toBeTruthy();
  });

  it('la tarjeta activa muestra el tipo junto al área y Por iniciar lo lleva en texto secundario', async () => {
    await renderNow();
    expect(within(screen.getByTestId('task-act-1')).getByTestId('meta')).toHaveTextContent('Área A · Tipo A · Solicitante 1');
    expect(within(screen.getByTestId('task-bak-1')).getByTestId('row-work-type')).toHaveTextContent('Tipo A');
    expect(idsIn('section-backlog')).toEqual(['task-bak-1', 'task-bak-2', 'task-bak-3', 'task-bak-4']);
  });
});
