/**
 * P-017: Completadas como reporte: periodo por defecto Q actual con encabezado visible, totales
 * por área y tipo a partir del tiempo repartido en el rango, tareas abiertas incluidas, "Mes
 * actual" y "Fechas" cambian el encabezado, y "Exportar CSV" genera el archivo del periodo.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const today = m.todayYmd();
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: [
      m.makeTask({ id: 'open-task', title: 'Caso de soporte abierto', status: 'started', requester_id: m.TEST_REQUESTER_ID, work_type_id: m.TEST_WORK_TYPE_ID }),
      m.makeTask({ id: 'done-a', title: 'Tarea completada sin tipo', status: 'done', completed_at: new Date().toISOString() }),
      m.makeTask({ id: 'done-b', title: 'Tarea del Área B', status: 'done', completed_at: new Date().toISOString(), area_id: m.TEST_AREA_B_ID }),
    ],
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    workTypes: m.fixtureWorkTypes,
    today: [
      { task_id: 'open-task', day: today, allocated_seconds: 3600 },
      { task_id: 'open-task', day: today, allocated_seconds: 3600 },
      { task_id: 'done-a', day: today, allocated_seconds: 2700 },
      { task_id: 'done-b', day: today, allocated_seconds: 600 },
    ],
    profile: { fiscal_year_start_month: 10 },
  });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/export', () => ({ saveTextFile: jest.fn(async () => 'downloaded') }));

import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { saveTextFile } from '@/lib/export';
import { quarterPeriod, monthPeriod, periodHeading } from '@/lib/fiscal';
import { TEST_AREA_B_ID, TEST_AREA_ID, TEST_WORK_TYPE_ID, todayYmd } from './supabase-app-mock';

const save = saveTextFile as jest.Mock;

describe('Completadas › reporte por periodo', () => {
  it('Q actual por defecto, totales por área y tipo, abiertas incluidas, Mes actual y Fechas, CSV', async () => {
    renderRouter('./app', { initialUrl: '/done' });
    await waitFor(() => expect(screen.getByTestId('task-open-task')).toBeTruthy());
    const today = todayYmd();

    // Encabezado del trimestre fiscal (octubre) y control de periodo.
    expect(screen.getByTestId('range-label')).toHaveTextContent(periodHeading(quarterPeriod(today, 10)));
    expect(screen.getByTestId('period-quarter').props.accessibilityState).toMatchObject({ checked: true });

    // Totales: 2h + 45m + 10m; Área A 2h 45m (Tipo A 2h · Sin tipo 45m); Área B 10m (sin desglose).
    expect(screen.getByTestId('report-total')).toHaveTextContent('2h 55m');
    expect(screen.getByTestId(`report-area-${TEST_AREA_ID}`)).toHaveTextContent(/^Área A2h 45m/);
    expect(screen.getByTestId(`report-type-${TEST_WORK_TYPE_ID}`)).toHaveTextContent('Tipo A2h 00m');
    expect(screen.getByTestId('report-type-none')).toHaveTextContent('Sin tipo45m');
    expect(screen.getByTestId(`report-area-${TEST_AREA_B_ID}`)).toHaveTextContent('Área B10m');
    expect(within(screen.getByTestId(`report-area-${TEST_AREA_B_ID}`)).queryByTestId(/^report-type-/)).toBeNull();

    // Lista por tarea, de más a menos horas; la abierta va marcada y sin Reabrir ni Borrar.
    const cards = screen.getAllByTestId(/^task-/);
    expect(cards.map((c) => c.props.testID)).toEqual(['task-open-task', 'task-done-a', 'task-done-b']);
    const open = screen.getByTestId('task-open-task');
    expect(within(open).getByTestId('period-hours')).toHaveTextContent('2h 00m');
    expect(within(open).getByTestId('meta')).toHaveTextContent(/· abierta$/);
    expect(within(open).queryByTestId('reopen')).toBeNull();
    expect(within(open).queryByTestId('delete')).toBeNull();
    expect(within(screen.getByTestId('task-done-a')).getByTestId('reopen')).toBeTruthy();

    // CSV del periodo.
    fireEvent.press(screen.getByTestId('export-csv'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [name, csv] = save.mock.calls[0] as [string, string];
    const q = quarterPeriod(today, 10);
    expect(name).toBe(`busy-me-${q.from}-${q.to}.csv`);
    expect(csv).toContain('fecha,area,tipo,solicitante,tarea,horas');
    expect(csv).toContain(`${today},Área A,Tipo A,Solicitante 1,Caso de soporte abierto,2.00`);
    expect(csv).toContain(`${today},Área B,,,Tarea del Área B,0.17`);

    // Mes actual y Fechas cambian el encabezado; Fechas muestra los dos pickers.
    fireEvent.press(screen.getByTestId('period-month'));
    expect(screen.getByTestId('range-label')).toHaveTextContent(periodHeading(monthPeriod(today)));
    fireEvent.press(screen.getByTestId('period-custom'));
    expect(screen.getByTestId('custom-range')).toBeTruthy();
    expect(screen.getByTestId('range-from')).toBeTruthy();
    expect(screen.getByTestId('range-label')).toHaveTextContent(/^Mostrando: (Del |\d)/);

    // Buscando se ignora el periodo y se oculta el control.
    fireEvent.changeText(screen.getByTestId('search'), 'área b');
    expect(screen.queryByTestId('period')).toBeNull();
    expect(screen.getByTestId('range-label')).toHaveTextContent('Buscando en todas las fechas · 1 resultado');
  });
});
