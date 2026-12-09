/**
 * P-019: campos comerciales por área. En un área que los usa, Nueva tarea (Por hacer, Ya la hice y
 * Empezó antes) pide Cliente (con autocompletar y "agregar nuevo"), muestra el tipo del cliente en
 * chips EU · SI · OEM y un campo Salesforce para la oportunidad; en un área que no, nada de eso.
 * Ajustes: interruptor por área y catálogo de clientes. Datos ficticios.
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({ signedIn: true, areas: m.fixtureCommercialAreas, requesters: m.fixtureRequesters, clients: m.fixtureClients });
  return { supabase: mock.client, __mock: mock };
});
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn(async () => true) }));

import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import '@/lib/supabase';
import { TEST_AREA_ID, TEST_CLIENT_B_ID, TEST_CLIENT_ID, type createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;
const callsOn = (table: string, method: string) => mock.calls.filter((c) => c.table === table && c.methods.includes(method));
const argOf = (call: { methods: string[]; args: unknown[][] }, method: string) => call.args[call.methods.indexOf(method)];

async function openForm() {
  renderRouter('./app', { initialUrl: '/task/new' });
  await waitFor(() => expect(screen.getByTestId('area-Área A')).toBeTruthy());
}

describe('campos comerciales en Nueva tarea', () => {
  beforeEach(() => {
    mock.rpcCalls.length = 0;
    mock.calls.length = 0;
    jest.spyOn(router, 'back').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('solo el área que los usa muestra Cliente y Salesforce; el tipo aparece al elegir cliente, precargado', async () => {
    await openForm();
    expect(screen.getByTestId('client')).toHaveTextContent('Sin cliente');
    expect(screen.getByTestId('opportunity')).toBeTruthy();
    expect(screen.queryByTestId('client-type')).toBeNull();

    fireEvent.press(screen.getByTestId('client'));
    fireEvent.press(screen.getByTestId(`client-option-${TEST_CLIENT_ID}`));
    expect(screen.getByTestId('client')).toHaveTextContent('Cliente 1');
    // Chips con solo las siglas; SI precargado del catálogo.
    expect(within(screen.getByTestId('client-type')).getAllByRole('radio').map((r) => r.props.accessibilityLabel)).toEqual(['EU', 'SI', 'OEM']);
    expect(screen.getByTestId('client-type-SI').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('client-type-EU').props.accessibilityState).toMatchObject({ checked: false });

    // Área B no usa campos comerciales.
    fireEvent.press(screen.getByTestId('area-Área B'));
    expect(screen.queryByTestId('client')).toBeNull();
    expect(screen.queryByTestId('client-type')).toBeNull();
    expect(screen.queryByTestId('opportunity')).toBeNull();
  });

  it('guardar envía cliente y oportunidad; en un área sin campos comerciales van en null', async () => {
    await openForm();
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea comercial de ejemplo');
    fireEvent.press(screen.getByTestId('client'));
    fireEvent.press(screen.getByTestId(`client-option-${TEST_CLIENT_ID}`));
    fireEvent.changeText(screen.getByTestId('opportunity'), '  Oportunidad de ejemplo ');
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(callsOn('tasks', 'insert')).toHaveLength(1);
    expect(argOf(callsOn('tasks', 'insert')[0], 'insert')).toEqual([expect.objectContaining({ area_id: TEST_AREA_ID, client_id: TEST_CLIENT_ID, opportunity: 'Oportunidad de ejemplo' })]);

    // Mismo formulario, ahora en el Área B: lo elegido antes no viaja.
    mock.calls.length = 0;
    fireEvent.press(screen.getByTestId('area-Área B'));
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(argOf(callsOn('tasks', 'insert')[0], 'insert')).toEqual([expect.objectContaining({ client_id: null, opportunity: null })]);
  });

  it('"Ya la hice" y "Empezó antes" pasan cliente y oportunidad a sus RPC', async () => {
    await openForm();
    fireEvent.changeText(screen.getByTestId('title'), 'Tarea comercial pasada');
    fireEvent.press(screen.getByTestId('client'));
    fireEvent.press(screen.getByTestId(`client-option-${TEST_CLIENT_B_ID}`));
    fireEvent.changeText(screen.getByTestId('opportunity'), 'Oportunidad pasada');

    fireEvent.press(screen.getByTestId('started-earlier'));
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(mock.rpcCalls.find((c) => c.fn === 'create_started_task')?.args).toMatchObject({ p_client_id: TEST_CLIENT_B_ID, p_opportunity: 'Oportunidad pasada' });

    fireEvent.press(screen.getByTestId('mode-done'));
    expect(screen.getByTestId('client')).toHaveTextContent('Cliente 2');
    fireEvent(screen.getByTestId('leave-open'), 'valueChange', true);
    await act(async () => fireEvent.press(screen.getByTestId('save-task')));
    expect(mock.rpcCalls.find((c) => c.fn === 'register_past_task')?.args).toMatchObject({ p_client_id: TEST_CLIENT_B_ID, p_opportunity: 'Oportunidad pasada' });
  });

  it('corregir el tipo desde los chips actualiza el cliente del catálogo; tocar el mismo lo quita', async () => {
    await openForm();
    fireEvent.press(screen.getByTestId('client'));
    fireEvent.press(screen.getByTestId(`client-option-${TEST_CLIENT_ID}`));
    await act(async () => fireEvent.press(screen.getByTestId('client-type-OEM')));
    let update = callsOn('clients', 'update')[0];
    expect(argOf(update, 'update')).toEqual([{ client_type: 'OEM' }]);
    expect(argOf(update, 'eq')).toEqual(['id', TEST_CLIENT_ID]);

    mock.calls.length = 0;
    await act(async () => fireEvent.press(screen.getByTestId('client-type-SI')));
    update = callsOn('clients', 'update')[0];
    expect(argOf(update, 'update')).toEqual([{ client_type: null }]);
  });

  it('autocompletar: filtra sin acentos ni mayúsculas y ofrece agregar lo escrito si no existe', async () => {
    await openForm();
    fireEvent.press(screen.getByTestId('client'));
    expect(screen.getByTestId(`client-option-${TEST_CLIENT_ID}`)).toBeTruthy();
    expect(screen.getByTestId(`client-option-${TEST_CLIENT_B_ID}`)).toBeTruthy();
    expect(screen.queryByTestId('client-add')).toBeNull();

    fireEvent.changeText(screen.getByTestId('client-search'), 'CLIENTE 2');
    expect(screen.queryByTestId(`client-option-${TEST_CLIENT_ID}`)).toBeNull();
    expect(screen.getByTestId(`client-option-${TEST_CLIENT_B_ID}`)).toBeTruthy();
    // Coincidencia exacta: no se ofrece un duplicado.
    expect(screen.queryByTestId('client-add')).toBeNull();

    fireEvent.changeText(screen.getByTestId('client-search'), ' Cliente nuevo de ejemplo ');
    expect(screen.queryByTestId(/^client-option-/)).toBeNull();
    expect(screen.getByTestId('client-add')).toHaveTextContent('Agregar «Cliente nuevo de ejemplo»');
    await act(async () => fireEvent.press(screen.getByTestId('client-add')));
    expect(argOf(callsOn('clients', 'insert')[0], 'insert')).toEqual([{ name: 'Cliente nuevo de ejemplo', client_type: null }]);
  });
});

describe('campos comerciales en Ajustes', () => {
  beforeEach(() => {
    mock.calls.length = 0;
  });

  it('interruptor por área y catálogo de clientes con las etiquetas completas del tipo', async () => {
    renderRouter('./app', { initialUrl: '/settings' });
    await waitFor(() => expect(screen.getByTestId('area-editor')).toBeTruthy());
    // Área A (seleccionada) los usa; apagarlo guarda solo esa columna de esa área.
    expect(screen.getByTestId('uses-commercial')).toBeChecked();
    await act(async () => fireEvent.press(screen.getByTestId('uses-commercial')));
    const update = callsOn('areas', 'update')[0];
    expect(argOf(update, 'update')).toEqual([{ uses_commercial_fields: false }]);
    expect(argOf(update, 'eq')).toEqual(['id', TEST_AREA_ID]);
    fireEvent.press(screen.getByTestId('settings-area-Área B'));
    expect(screen.getByTestId('uses-commercial')).not.toBeChecked();

    const row = screen.getByTestId(`client-row-${TEST_CLIENT_ID}`);
    expect(within(row).getByText('Cliente 1')).toBeTruthy();
    expect(within(row).getAllByRole('radio').map((r) => r.props.accessibilityLabel)).toEqual(['EU (usuario final)', 'SI (integrador)', 'OEM']);
    expect(screen.getByTestId(`client-type-${TEST_CLIENT_ID}-SI`).props.accessibilityState).toMatchObject({ checked: true });

    mock.calls.length = 0;
    await act(async () => fireEvent.press(screen.getByTestId(`client-type-${TEST_CLIENT_B_ID}-EU`)));
    expect(argOf(callsOn('clients', 'update')[0], 'update')).toEqual([{ client_type: 'EU' }]);

    fireEvent.changeText(screen.getByTestId('new-client-name'), 'Cliente 3');
    await act(async () => fireEvent.press(screen.getByTestId('add-client')));
    expect(argOf(callsOn('clients', 'insert')[0], 'insert')).toEqual([{ name: 'Cliente 3', client_type: null }]);

    await act(async () => fireEvent.press(within(row).getByLabelText('Borrar Cliente 1')));
    expect(argOf(callsOn('clients', 'delete')[0], 'eq')).toEqual(['id', TEST_CLIENT_ID]);
  });
});
