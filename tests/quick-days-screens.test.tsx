/**
 * P-019: "Agregar días" en "Ya la hice" y en el detalle. Se marcan varios días, una duración por
 * día (editable día por día) y se guardan como tramos marcados duration_only a las 09:00 (CDMX).
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const day = m.todayYmd();
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    tasks: [m.makeTask({ id: m.TEST_TASK_ID, title: 'Tarea con días', status: 'started' })],
    timeEntries: [
      { id: '66666666-6666-4666-8666-666666666661', task_id: m.TEST_TASK_ID, started_at: `${day}T00:10:00.000Z`, ended_at: `${day}T01:40:00.000Z`, duration_seconds: 5400, note: null, duration_only: true },
      { id: '66666666-6666-4666-8666-666666666662', task_id: m.TEST_TASK_ID, started_at: `${day}T02:00:00.000Z`, ended_at: `${day}T02:30:00.000Z`, duration_seconds: 1800, note: null, duration_only: false },
    ],
  });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn(async () => true) }));

import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { addDays, formatBusinessTime, toBusinessDate } from '@/lib/time';
import { TEST_TASK_ID, todayYmd, type createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;
const today = todayYmd();
const d1 = addDays(today, -2);
const d2 = addDays(today, -1);

/** Marca un día en el calendario de la hoja (retrocede un mes si el día cae en el anterior). */
function pickDay(ymd: string) {
  if (!screen.queryByTestId(`quick-days-calendar-day-${ymd}`)) fireEvent.press(screen.getByTestId('quick-days-calendar-prev'));
  fireEvent.press(screen.getByTestId(`quick-days-calendar-day-${ymd}`));
  if (ymd.slice(0, 7) !== today.slice(0, 7)) fireEvent.press(screen.getByTestId('quick-days-calendar-next'));
}
function setDuration(testID: string, hour: number, minute: number) {
  fireEvent.press(screen.getByTestId(testID));
  fireEvent.press(screen.getByTestId(`${testID}-hour-${hour}`));
  fireEvent.press(screen.getByTestId(`${testID}-minute-${minute}`));
  fireEvent.press(screen.getByTestId(`${testID}-done`));
}
const clock = (iso: string) => `${toBusinessDate(new Date(iso))} ${formatBusinessTime(new Date(iso))}`;

// Recorridos largos (dos hojas, varios selectores): en el runner de CI superan los 5 s por defecto.
jest.setTimeout(30_000);

describe('"Agregar días"', () => {
  beforeEach(() => {
    mock.rpcCalls.length = 0;
    mock.calls.length = 0;
    jest.spyOn(router, 'back').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('"Ya la hice": varios días con duración por día → register_past_task con tramos duration_only a las 09:00', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mode-done'));
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea dispersa de ejemplo');

    fireEvent.press(screen.getByTestId('add-days'));
    expect(screen.getByTestId('quick-days-save')).toBeDisabled();
    pickDay(d1);
    pickDay(d2);
    // Marcado y desmarcado: tocar otra vez lo quita.
    pickDay(today);
    expect(screen.getByTestId(`quick-day-${today}`)).toBeTruthy();
    pickDay(today);
    expect(screen.queryByTestId(`quick-day-${today}`)).toBeNull();
    expect(screen.getByTestId('quick-days-total')).toHaveTextContent('Total 2h 00m');

    // La duración general aplica a todos; después se corrige un día.
    setDuration('quick-days-default', 2, 0);
    expect(screen.getByTestId('quick-days-total')).toHaveTextContent('Total 4h 00m');
    setDuration(`quick-day-${d2}-duration`, 0, 30);
    expect(screen.getByTestId('quick-days-save')).toHaveTextContent('Agregar 2 días · 2h 30m');
    await act(async () => fireEvent.press(screen.getByTestId('quick-days-save')));

    // De vuelta en el formulario: los días como fichas, el total los incluye y el tramo con horas ya es opcional.
    expect(within(screen.getByTestId('quick-days-list')).getByTestId(`quick-chip-${d2}`)).toHaveTextContent(/· 30m$/);
    fireEvent.press(screen.getByTestId('entry-0-remove'));
    expect(screen.queryByTestId('entry-0')).toBeNull();
    expect(screen.getByTestId('past-total')).toHaveTextContent('Total 2h 30m');
    // El término sigue al fin del último día (09:00 + 30 min).
    expect(screen.getByTestId('completed-date')).toHaveTextContent(new RegExp(String(Number(d2.slice(8)))));
    expect(screen.getByTestId('completed-time')).toHaveTextContent('09:30');

    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    const args = mock.rpcCalls.find((c) => c.fn === 'register_past_task')?.args as { p_entries: { started_at: string; ended_at: string; duration_only?: boolean; note: string | null }[]; p_completed_at: string };
    expect(args.p_entries.map((e) => [clock(e.started_at), clock(e.ended_at), e.duration_only, e.note])).toEqual([
      [`${d1} 09:00`, `${d1} 11:00`, true, null],
      [`${d2} 09:00`, `${d2} 09:30`, true, null],
    ]);
    expect(clock(args.p_completed_at)).toBe(`${d2} 09:30`);
  });

  it('"Ya la hice": sin tramos ni días no se guarda', async () => {
    renderRouter('./app', { initialUrl: '/task/new' });
    await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mode-done'));
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea sin tiempo');
    fireEvent.press(screen.getByTestId('add-days'));
    pickDay(d1);
    await act(async () => fireEvent.press(screen.getByTestId('quick-days-save')));
    fireEvent.press(screen.getByTestId('entry-0-remove'));
    fireEvent.press(screen.getByTestId(`quick-chip-${d1}-remove`));
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(screen.getByText('Agrega al menos un tramo.')).toBeTruthy();
    expect(mock.rpcCalls.filter((c) => c.fn === 'register_past_task')).toHaveLength(0);
  });

  // P-020: el detalle es de lectura; los días se agregan en modo edición y viajan con Guardar (save_task_edit).
  it('detalle: un tramo "duración" se muestra sin horas; en edición "Agregar días" los suma al borrador y Guardar los manda en una sola RPC', async () => {
    renderRouter('./app', { initialUrl: `/task/${TEST_TASK_ID}` });
    await waitFor(() => expect(screen.getAllByTestId('time-entry')).toHaveLength(2));
    const [quick, timed] = screen.getAllByTestId('time-entry');
    expect(within(quick).getByTestId('entry-duration-only')).toHaveTextContent('Duración 1h 30m');
    expect(within(quick).getByText(/· sin horas$/)).toBeTruthy();
    expect(within(timed).queryByTestId('entry-duration-only')).toBeNull();

    fireEvent.press(screen.getByTestId('edit-task'));
    // En edición el tramo duración solo se puede quitar; el de horas trae sus pickers.
    expect(screen.getByTestId('edit-entry-0-remove')).toBeTruthy();
    expect(screen.queryByTestId('edit-entry-0-start')).toBeNull();
    expect(screen.getByTestId('edit-entry-1-start')).toBeTruthy();

    fireEvent.press(screen.getByTestId('add-days'));
    pickDay(d1);
    pickDay(d2);
    setDuration(`quick-day-${d1}-duration`, 3, 15);
    await act(async () => fireEvent.press(screen.getByTestId('quick-days-save')));
    await waitFor(() => expect(screen.queryByTestId('quick-days-save')).toBeNull());
    // Nada se escribe hasta Guardar.
    expect(mock.calls.filter((c) => c.table === 'time_entries' && c.methods.includes('insert'))).toHaveLength(0);
    expect(mock.rpcCalls).toHaveLength(0);
    expect(screen.getByTestId('unsaved')).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    const saves = mock.rpcCalls.filter((c) => c.fn === 'save_task_edit');
    expect(saves).toHaveLength(1);
    const args = saves[0].args as { p_task_id: string; p_entries: { id?: string; started_at: string; ended_at: string; duration_only?: boolean; note: null }[]; p_deleted_entry_ids: string[] };
    expect(args.p_task_id).toBe(TEST_TASK_ID);
    expect(args.p_deleted_entry_ids).toEqual([]);
    expect(args.p_entries.map((r) => [r.id, clock(r.started_at), clock(r.ended_at), r.duration_only, r.note])).toEqual([
      [undefined, `${d1} 09:00`, `${d1} 12:15`, true, null],
      [undefined, `${d2} 09:00`, `${d2} 10:00`, true, null],
    ]);
    expect(mock.calls.filter((c) => c.table === 'time_entries' && c.methods.includes('insert'))).toHaveLength(0);
  });

  it('la hoja valida: una duración de 0 no se guarda', async () => {
    renderRouter('./app', { initialUrl: `/task/${TEST_TASK_ID}` });
    await waitFor(() => expect(screen.getAllByTestId('time-entry')).toHaveLength(2));
    fireEvent.press(screen.getByTestId('edit-task'));
    fireEvent.press(screen.getByTestId('add-days'));
    pickDay(d1);
    setDuration(`quick-day-${d1}-duration`, 0, 0);
    await act(async () => fireEvent.press(screen.getByTestId('quick-days-save')));
    expect(screen.getByTestId('quick-days-error')).toHaveTextContent('La duración por día va de 5 minutos a 15 horas.');
    expect(mock.calls.filter((c) => c.table === 'time_entries' && c.methods.includes('insert'))).toHaveLength(0);
    expect(mock.rpcCalls.filter((c) => c.fn === 'save_task_edit')).toHaveLength(0);
  });
});
