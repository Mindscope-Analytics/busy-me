/**
 * P-019: Completadas con campos comerciales. El reporte desglosa el Área A (que los usa) por tipo
 * de cliente y por cliente; las tarjetas muestran el cliente; el CSV trae cliente, tipo_cliente y
 * oportunidad; la búsqueda encuentra por cliente y por oportunidad.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const today = m.todayYmd();
  const nowIso = new Date().toISOString();
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: [
      m.makeTask({ id: 'c1', title: 'Tarea del cliente 1', status: 'started', client_id: m.TEST_CLIENT_ID, opportunity: 'Renovación de ejemplo', updated_at: nowIso }),
      m.makeTask({ id: 'c2', title: 'Tarea del cliente 2', status: 'done', completed_at: nowIso, client_id: m.TEST_CLIENT_B_ID, updated_at: nowIso }),
      m.makeTask({ id: 'none', title: 'Tarea sin cliente', status: 'done', completed_at: nowIso, updated_at: nowIso }),
      m.makeTask({ id: 'b', title: 'Tarea del Área B', status: 'done', completed_at: nowIso, area_id: m.TEST_AREA_B_ID, client_id: m.TEST_CLIENT_ID, opportunity: 'Oculta', updated_at: nowIso }),
    ],
    areas: m.fixtureCommercialAreas,
    requesters: m.fixtureRequesters,
    workTypes: m.fixtureWorkTypes,
    clients: m.fixtureClients,
    today: [
      { task_id: 'c1', day: today, allocated_seconds: 3600 },
      { task_id: 'c2', day: today, allocated_seconds: 7200 },
      { task_id: 'none', day: today, allocated_seconds: 1800 },
      { task_id: 'b', day: today, allocated_seconds: 600 },
    ],
    profile: { fiscal_year_start_month: 10 },
  });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/export', () => ({ saveTextFile: jest.fn(async () => 'downloaded') }));

import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { saveTextFile } from '@/lib/export';
import { TEST_AREA_B_ID, TEST_AREA_ID, TEST_CLIENT_B_ID, TEST_CLIENT_ID, todayYmd } from './supabase-app-mock';

const save = saveTextFile as jest.Mock;

describe('Completadas › campos comerciales', () => {
  it('totales por tipo de cliente y por cliente, cliente en las tarjetas, CSV y búsqueda', async () => {
    renderRouter('./app', { initialUrl: '/done' });
    await waitFor(() => expect(screen.getByTestId('task-c1')).toBeTruthy());
    const today = todayYmd();

    // Área A: SI 1h (Cliente 1) · sin tipo 2h 30m (Cliente 2 sin tipo + la tarea sin cliente).
    const areaA = screen.getByTestId(`report-area-${TEST_AREA_ID}`);
    expect(within(areaA).getByTestId('report-client-type-SI')).toHaveTextContent('SI (integrador)1h 00m');
    expect(within(areaA).getByTestId('report-client-type-none')).toHaveTextContent('Sin tipo de cliente2h 30m');
    expect(within(areaA).queryByTestId('report-client-type-EU')).toBeNull();
    expect(within(areaA).getByTestId(`report-client-${TEST_CLIENT_B_ID}`)).toHaveTextContent('Cliente 22h 00m');
    expect(within(areaA).getByTestId(`report-client-${TEST_CLIENT_ID}`)).toHaveTextContent('Cliente 11h 00m');
    expect(within(areaA).getByTestId('report-client-none')).toHaveTextContent('Sin cliente30m');
    // Área B no usa campos comerciales: sin desglose aunque su tarea conserve un cliente.
    expect(within(screen.getByTestId(`report-area-${TEST_AREA_B_ID}`)).queryByTestId(/^report-client/)).toBeNull();

    // Tarjetas: el cliente (con su sigla) junto al área; en el Área B no aparece.
    expect(within(screen.getByTestId('task-c1')).getByTestId('meta')).toHaveTextContent(/^Área A · Cliente 1 · SI · /);
    expect(within(screen.getByTestId('task-c2')).getByTestId('meta')).toHaveTextContent(/^Área A · Cliente 2 · /);
    expect(within(screen.getByTestId('task-b')).getByTestId('meta')).not.toHaveTextContent(/Cliente/);

    // CSV con las tres columnas nuevas al final.
    fireEvent.press(screen.getByTestId('export-csv'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const csv = (save.mock.calls[0] as [string, string])[1];
    expect(csv).toContain('fecha,area,tipo,solicitante,tarea,horas,cliente,tipo_cliente,oportunidad\r\n');
    expect(csv).toContain(`${today},Área A,,,Tarea del cliente 1,1.00,Cliente 1,SI,Renovación de ejemplo\r\n`);
    expect(csv).toContain(`${today},Área A,,,Tarea del cliente 2,2.00,Cliente 2,,\r\n`);
    expect(csv).toContain(`${today},Área B,,,Tarea del Área B,0.17,,,\r\n`);

    // Búsqueda por cliente y por oportunidad (la del Área B no cuenta: ahí no se usan).
    fireEvent.changeText(screen.getByTestId('search'), 'cliente 1');
    expect(screen.getByTestId('range-label')).toHaveTextContent('Buscando en todas las fechas · 1 resultado');
    expect(screen.getByTestId('task-c1')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('search'), 'RENOVACION');
    expect(screen.getByTestId('range-label')).toHaveTextContent('Buscando en todas las fechas · 1 resultado');
    expect(screen.getByTestId('task-c1')).toHaveTextContent(/Cliente 1 · SI/);
    fireEvent.changeText(screen.getByTestId('search'), 'oculta');
    expect(screen.getByTestId('range-label')).toHaveTextContent('Buscando en todas las fechas · 0 resultados');
  });
});
