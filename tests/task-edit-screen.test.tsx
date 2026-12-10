/**
 * P-020: editar tiempos sin confusión. "Editar" abre un modo edición explícito con un solo editor
 * de tiempo (los tramos) y una barra con Guardar y Cancelar; todo viaja en una RPC. El detalle en
 * lectura explica "Tiempo trabajado" frente a "Cuenta en el reporte" y con qué tarea se traslapó.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const t = jest.requireActual<typeof import('../lib/time')>('../lib/time');
  const today = m.todayYmd();
  const yesterday = t.addDays(today, -1);
  const at = (hm: string) => t.parseBusinessDateTime(`${yesterday} ${hm}`)!.toISOString();
  const OVER_1 = '22222222-2222-4222-8222-000000000001';
  const OVER_2 = '22222222-2222-4222-8222-000000000002';
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    tasks: [
      m.makeTask({ id: m.TEST_TASK_ID, title: 'Tarea por corregir', status: 'done', started_at: at('09:00'), completed_at: at('10:39'), closed_clock_seconds: 5940, total_clock_seconds: 5940, total_allocated_seconds: 5940 }),
      m.makeTask({ id: OVER_1, title: 'Tarea traslapada', status: 'done', started_at: at('12:00'), completed_at: at('13:00'), closed_clock_seconds: 3600, total_clock_seconds: 3600, total_allocated_seconds: 2100 }),
      m.makeTask({ id: OVER_2, title: 'Tarea en paralelo', status: 'done', started_at: at('12:10'), completed_at: at('13:00'), closed_clock_seconds: 3000, total_clock_seconds: 3000, total_allocated_seconds: 1500 }),
    ],
    timeEntries: [
      { id: '66666666-6666-4666-8666-000000000001', task_id: m.TEST_TASK_ID, started_at: at('09:00'), ended_at: at('10:39'), duration_seconds: 5940, note: null, duration_only: false },
      { id: '66666666-6666-4666-8666-000000000002', task_id: OVER_1, started_at: at('12:00'), ended_at: at('13:00'), duration_seconds: 3600, note: null, duration_only: false },
      { id: '66666666-6666-4666-8666-000000000003', task_id: OVER_2, started_at: at('12:10'), ended_at: at('13:00'), duration_seconds: 3000, note: null, duration_only: false },
    ],
    today: [
      { task_id: m.TEST_TASK_ID, day: yesterday, allocated_seconds: 5940, time_entry_id: '66666666-6666-4666-8666-000000000001' },
      { task_id: OVER_1, day: yesterday, allocated_seconds: 2100, time_entry_id: '66666666-6666-4666-8666-000000000002' },
      { task_id: OVER_2, day: yesterday, allocated_seconds: 1500, time_entry_id: '66666666-6666-4666-8666-000000000003' },
    ],
    profile: { fiscal_year_start_month: 10 },
  });
  return { supabase: mock.client, __mock: mock, __ids: { OVER_1, OVER_2 }, __yesterday: yesterday };
});
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn(async () => true) }));

import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { confirmAsync } from '@/lib/confirm';
import { formatBusinessTime, toBusinessDate } from '@/lib/time';
import { TEST_TASK_ID, TEST_USER_ID, type createAppSupabaseMock } from './supabase-app-mock';

const mocked = jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock>; __ids: { OVER_1: string; OVER_2: string }; __yesterday: string };
const mock = mocked.__mock;
const { OVER_1, OVER_2 } = mocked.__ids;
const yesterday = mocked.__yesterday;
const confirm = confirmAsync as jest.Mock;
const clock = (iso: string) => `${toBusinessDate(new Date(iso))} ${formatBusinessTime(new Date(iso))}`;
const saves = () => mock.rpcCalls.filter((c) => c.fn === 'save_task_edit');

function setTime(testID: string, hour: number, minute: number) {
  fireEvent.press(screen.getByTestId(testID));
  fireEvent.press(screen.getByTestId(`${testID}-hour-${hour}`));
  fireEvent.press(screen.getByTestId(`${testID}-minute-${minute}`));
  fireEvent.press(screen.getByTestId(`${testID}-done`));
}
async function openEdit(id = TEST_TASK_ID) {
  renderRouter('./app', { initialUrl: `/task/${id}` });
  await waitFor(() => expect(screen.getAllByTestId('time-entry').length).toBeGreaterThan(0));
  fireEvent.press(screen.getByTestId('edit-task'));
  await waitFor(() => expect(screen.getByTestId('task-edit')).toBeTruthy());
}

// Recorridos con varias pantallas y selectores: en el runner de CI superan los 5 s por defecto.
jest.setTimeout(30_000);

describe('modo edición de una tarea (P-020)', () => {
  beforeEach(() => {
    mock.rpcCalls.length = 0;
    mock.calls.length = 0;
    confirm.mockClear();
    confirm.mockImplementation(async () => true);
  });

  it('Completadas → Editar → único tramo a 08:00–16:00 → Guardar: una RPC, aviso "Guardado" y vuelve a la lista', async () => {
    renderRouter('./app', { initialUrl: '/done' });
    await waitFor(() => expect(screen.getByTestId(`task-${TEST_TASK_ID}`)).toBeTruthy());
    const card = screen.getByTestId(`task-${TEST_TASK_ID}`);
    // "Editar" junto a "Reabrir" en la tarjeta.
    expect(within(card).getByTestId('reopen')).toBeTruthy();
    fireEvent.press(within(card).getByTestId('edit'));
    await waitFor(() => expect(screen.getByTestId('task-edit')).toBeTruthy());

    // Un solo tramo: editor compacto, sin lista; no hay un segundo editor de inicio/término.
    expect(screen.getByTestId('edit-entry-0-start')).toHaveTextContent('09:00');
    expect(screen.queryByTestId('edit-entries')).toBeNull();
    expect(screen.queryByTestId('task-times')).toBeNull();
    expect(screen.queryByTestId('started-date')).toBeNull();
    // Sin cambios: Guardar deshabilitado y sin indicador.
    expect(screen.getByTestId('edit-save')).toBeDisabled();
    expect(screen.queryByTestId('unsaved')).toBeNull();

    setTime('edit-entry-0-start', 8, 0);
    setTime('edit-entry-0-end', 16, 0);
    expect(screen.getByTestId('edit-total')).toHaveTextContent('8h 00m');
    expect(screen.getByTestId('edit-entry-0-duration')).toHaveTextContent('8h 00m');
    expect(screen.getByTestId('derived-times')).toHaveTextContent(/Inicio .* 08:00 · Término .* 16:00/);
    expect(screen.getByTestId('unsaved')).toHaveTextContent('Cambios sin guardar');
    expect(screen.getByTestId('edit-save')).not.toBeDisabled();
    expect(saves()).toHaveLength(0);

    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    expect(saves()).toHaveLength(1);
    const args = saves()[0].args as { p_task_id: string; p_title: string; p_entries: { id: string; started_at: string; ended_at: string }[]; p_deleted_entry_ids: string[] };
    expect(args.p_task_id).toBe(TEST_TASK_ID);
    expect(args.p_title).toBe('Tarea por corregir');
    expect(args.p_deleted_entry_ids).toEqual([]);
    expect(args.p_entries.map((e) => [e.id, clock(e.started_at), clock(e.ended_at)])).toEqual([['66666666-6666-4666-8666-000000000001', `${yesterday} 08:00`, `${yesterday} 16:00`]]);
    // Ni un update directo de tramos ni la RPC vieja de fechas.
    expect(mock.calls.filter((c) => c.table === 'time_entries' && c.methods.includes('update'))).toHaveLength(0);
    expect(mock.rpcCalls.filter((c) => c.fn === 'update_task_times')).toHaveLength(0);
    expect(confirm).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByTestId('toast')).toHaveTextContent('Guardado'));
    await waitFor(() => expect(screen.queryByTestId('task-edit')).toBeNull());
    expect(screen.getByTestId('done-screen')).toBeTruthy();
  });

  it('Cancelar con cambios pide confirmación y descarta; sin cambios sale sin preguntar', async () => {
    await openEdit();
    fireEvent.press(screen.getByTestId('edit-cancel'));
    await waitFor(() => expect(screen.getByTestId('task-detail')).toBeTruthy());
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('edit-task'));
    fireEvent.changeText(screen.getByTestId('detail-title'), 'Título que no se guarda');
    setTime('edit-entry-0-end', 11, 0);
    // "No" en la confirmación: sigue en edición con sus cambios.
    confirm.mockImplementationOnce(async () => false);
    await act(async () => fireEvent.press(screen.getByTestId('edit-cancel')));
    expect(confirm).toHaveBeenCalledWith('Cambios sin guardar', 'Si sales ahora se pierden los cambios.', 'Salir sin guardar');
    expect(screen.getByTestId('detail-title').props.value).toBe('Título que no se guarda');

    await act(async () => fireEvent.press(screen.getByTestId('edit-cancel')));
    await waitFor(() => expect(screen.getByTestId('task-detail')).toBeTruthy());
    expect(screen.getByTestId('task-title')).toHaveTextContent('Tarea por corregir');
    expect(saves()).toHaveLength(0);
    // Al volver a editar, el borrador parte otra vez de lo guardado.
    fireEvent.press(screen.getByTestId('edit-task'));
    expect(screen.getByTestId('detail-title').props.value).toBe('Tarea por corregir');
    expect(screen.getByTestId('edit-entry-0-end')).toHaveTextContent('10:39');
  });

  it('salir con "Volver" y cambios pendientes pide confirmación', async () => {
    await openEdit();
    fireEvent.changeText(screen.getByTestId('detail-title'), 'Cambio pendiente');
    confirm.mockImplementationOnce(async () => false);
    await act(async () => fireEvent.press(screen.getByTestId('back')));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toBe('Cambios sin guardar');
    expect(screen.getByTestId('task-edit')).toBeTruthy();
    expect(screen.getByTestId('detail-title').props.value).toBe('Cambio pendiente');
    expect(saves()).toHaveLength(0);
  });

  it('errores junto al campo: fin antes del inicio y título vacío no llegan a la base', async () => {
    await openEdit();
    setTime('edit-entry-0-end', 8, 0);
    expect(screen.getByTestId('edit-entry-0-duration')).toHaveTextContent('Revisa las horas');
    fireEvent.changeText(screen.getByTestId('detail-title'), '   ');
    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    expect(screen.getByTestId('edit-entry-0-error')).toHaveTextContent('El fin debe ser posterior al inicio.');
    expect(screen.getByTestId('title-error')).toHaveTextContent('Escribe un título.');
    expect(screen.getByTestId('edit-error')).toHaveTextContent('Revisa los campos marcados.');
    expect(saves()).toHaveLength(0);
  });

  it('más de 12 h pide confirmación antes de guardar', async () => {
    await openEdit();
    setTime('edit-entry-0-start', 1, 0);
    setTime('edit-entry-0-end', 16, 0);
    confirm.mockImplementationOnce(async () => false);
    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    expect(confirm).toHaveBeenCalledWith('Tramo muy largo', 'Un tramo dura 15h 00m. ¿Es correcto?', 'Sí, guardar');
    expect(saves()).toHaveLength(0);
    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    expect(saves()).toHaveLength(1);
  });

  it('varios tramos: lista editable; "Agregar tramo" suma uno y quitar el guardado lo manda a borrar', async () => {
    await openEdit();
    fireEvent.press(screen.getByTestId('add-entry'));
    expect(screen.getByTestId('edit-entries')).toBeTruthy();
    expect(screen.getByTestId('edit-entry-1-start')).toBeTruthy();
    fireEvent.press(screen.getByTestId('edit-entry-0-remove'));
    setTime('edit-entry-0-start', 6, 0);
    setTime('edit-entry-0-end', 7, 30);
    await act(async () => fireEvent.press(screen.getByTestId('edit-save')));
    const args = saves()[0].args as { p_entries: { id?: string; started_at: string; ended_at: string }[]; p_deleted_entry_ids: string[] };
    expect(args.p_deleted_entry_ids).toEqual(['66666666-6666-4666-8666-000000000001']);
    expect(args.p_entries).toHaveLength(1);
    expect(args.p_entries[0].id).toBeUndefined();
    expect(clock(args.p_entries[0].started_at).slice(11)).toBe('06:00');
    expect(clock(args.p_entries[0].ended_at).slice(11)).toBe('07:30');
  });
});

describe('detalle en lectura: tiempo trabajado y lo que cuenta en el reporte (P-020)', () => {
  it('sin traslape: un solo número, sin "Reloj" ni "Asignado"', async () => {
    renderRouter('./app', { initialUrl: `/task/${TEST_TASK_ID}` });
    await waitFor(() => expect(screen.getAllByTestId('time-entry')).toHaveLength(1));
    expect(screen.getByTestId('totals')).toHaveTextContent('Tiempo trabajado1h 39m');
    expect(screen.queryByTestId('report-time')).toBeNull();
    expect(screen.queryByText(/Reloj|Asignado/)).toBeNull();
    // Inicio y término se leen, no se editan aquí.
    expect(screen.getByTestId('task-status')).toHaveTextContent(/Estado: completada · Inicio .* 09:00 · Término .* 10:39/);
    expect(screen.queryByTestId('entry-save')).toBeNull();
    expect(screen.queryByTestId('save-times')).toBeNull();
  });

  it('con traslape: ambos números, la explicación al tocar la ayuda y la tarea con la que coincidió, enlazada', async () => {
    renderRouter('./app', { initialUrl: `/task/${OVER_1}` });
    await waitFor(() => expect(screen.getAllByTestId('time-entry')).toHaveLength(1));
    expect(screen.getByTestId('totals')).toHaveTextContent('Tiempo trabajado1h 00m');
    expect(screen.getByTestId('report-time')).toHaveTextContent(/Cuenta en el reporte 35m/);
    expect(screen.queryByTestId('report-help-text')).toBeNull();
    fireEvent.press(screen.getByTestId('report-help'));
    expect(screen.getByTestId('report-help-text')).toHaveTextContent(/Cuando dos tareas corren a la vez, el tiempo se reparte entre ellas\./);
    expect(screen.getByTestId('entry-report')).toHaveTextContent('En el reporte cuenta 35m');

    await waitFor(() => expect(screen.getByTestId(`overlap-${OVER_2}`)).toBeTruthy());
    expect(screen.getByTestId(`overlap-${OVER_2}`)).toHaveTextContent('Tarea en paralelo50m');
    fireEvent.press(screen.getByTestId(`overlap-${OVER_2}`));
    await waitFor(() => expect(screen.getByTestId('task-title')).toHaveTextContent('Tarea en paralelo'));
  });
});

describe('Ajustes › al traslapar tareas (P-020)', () => {
  it('por defecto reparte; elegir "Contar completo" guarda overlap_mode en la fila propia', async () => {
    mock.calls.length = 0;
    renderRouter('./app', { initialUrl: '/settings' });
    await waitFor(() => expect(screen.getByTestId('overlap-mode')).toBeTruthy());
    expect(screen.getByTestId('overlap-mode-split')).toBeChecked();
    expect(screen.getByTestId('overlap-mode-help')).toHaveTextContent(/el tiempo se reparte entre ellas/);
    fireEvent.press(screen.getByTestId('overlap-mode-full'));
    await waitFor(() => expect(mock.calls.filter((c) => c.table === 'profiles' && c.methods.includes('update'))).toHaveLength(1));
    const call = mock.calls.find((c) => c.table === 'profiles' && c.methods.includes('update'))!;
    expect(call.args[call.methods.indexOf('update')]).toEqual([{ overlap_mode: 'full' }]);
    expect(call.args[call.methods.indexOf('eq')]).toEqual(['id', TEST_USER_ID]);
  });
});
