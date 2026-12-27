import type { createSupabaseMock } from './supabase-mock';

// jest.mock se eleva por encima de los imports: el doble se crea dentro de la fábrica y se
// comparte por globalThis para que las pruebas puedan encolar respuestas y leer las llamadas.
jest.mock('@/lib/supabase', () => {
  const { createSupabaseMock: create } = jest.requireActual<typeof import('./supabase-mock')>('./supabase-mock');
  const m = create();
  (globalThis as Record<string, unknown>).__supabaseMock = m;
  return { supabase: m.client };
});

import * as q from '../lib/queries';

const mock = (globalThis as Record<string, unknown>).__supabaseMock as ReturnType<typeof createSupabaseMock>;

const AREA = '11111111-1111-4111-8111-111111111111';
const TASK = '22222222-2222-4222-8222-222222222222';
const baseTask: q.NewTask = {
  title: 'Tarea de ejemplo',
  area_id: AREA,
  requester_id: null,
  work_type_id: null,
  project_id: null,
  due_date: null,
  priority: 2,
  notes: null,
};

beforeEach(() => {
  mock.calls.length = 0;
});

describe('esquemas Zod (se validan antes de tocar la base)', () => {
  it('newTaskSchema recorta el título y rechaza vacío, fecha inválida y prioridad fuera de rango', () => {
    expect(q.newTaskSchema.parse({ ...baseTask, title: '  Tarea  ' }).title).toBe('Tarea');
    expect(q.newTaskSchema.safeParse({ ...baseTask, title: '   ' }).success).toBe(false);
    expect(q.newTaskSchema.safeParse({ ...baseTask, due_date: '2026-02-30' }).success).toBe(false);
    expect(q.newTaskSchema.safeParse({ ...baseTask, due_date: '15/01/2026' }).success).toBe(false);
    expect(q.newTaskSchema.safeParse({ ...baseTask, priority: 4 }).success).toBe(false);
    expect(q.newTaskSchema.safeParse({ ...baseTask, area_id: 'no-es-uuid' }).success).toBe(false);
  });
  it('newTaskSchema descarta campos que no son suyos (status, user_id)', () => {
    const parsed = q.newTaskSchema.parse({ ...baseTask, status: 'started', user_id: 'x' } as unknown as q.NewTask);
    expect(parsed).not.toHaveProperty('status');
    expect(parsed).not.toHaveProperty('user_id');
  });
  it('newAreaSchema exige color #rrggbb y nombre ≤ 60', () => {
    expect(q.newAreaSchema.safeParse({ name: 'Área', color: '#2563eb', track_by_type: true }).success).toBe(true);
    expect(q.newAreaSchema.safeParse({ name: 'Área', color: 'blue', track_by_type: true }).success).toBe(false);
    expect(q.newAreaSchema.safeParse({ name: 'x'.repeat(61), color: '#2563eb', track_by_type: false }).success).toBe(false);
  });
});

describe('createTask', () => {
  it('sin iniciar: un insert, sin RPC', async () => {
    mock.push({ data: { id: TASK } });
    const r = await q.createTask(baseTask, false);
    expect(r).toEqual({ id: TASK });
    expect(mock.calls.map((c) => c.table ?? c.rpc)).toEqual(['tasks']);
  });
  it('con iniciar: insert + start_task (pasa a Pendientes, sin cronómetro) con el id creado', async () => {
    mock.push({ data: { id: TASK } });
    mock.push({ data: null });
    const r = await q.createTask(baseTask, true);
    expect(r).toEqual({ id: TASK });
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[1]).toMatchObject({ rpc: 'start_task', args: { p_task_id: TASK } });
  });
  it('crear nunca llama a activate_task, con o sin iniciar (P-010)', async () => {
    mock.push({ data: { id: TASK } });
    mock.push({ data: null });
    await q.createTask(baseTask, true);
    mock.push({ data: { id: TASK } });
    await q.createTask(baseTask, false);
    expect(mock.calls.map((c) => c.rpc).filter(Boolean)).toEqual(['start_task']);
  });
  it('si el start falla NO lanza: devuelve el id y un aviso (un reintento no duplica)', async () => {
    mock.push({ data: { id: TASK } });
    mock.push({ error: { message: 'task is done and cannot be started' } });
    const r = await q.createTask(baseTask, true);
    expect(r.id).toBe(TASK);
    expect(r.startError).toMatch(/se guardó pero no se pudo iniciar/);
  });
  it('si el insert falla sí lanza y no llama a la RPC', async () => {
    mock.push({ error: { message: 'new row violates row-level security policy' } });
    await expect(q.createTask(baseTask, true)).rejects.toThrow(/row-level security/);
    expect(mock.calls).toHaveLength(1);
  });
  it('rechaza datos inválidos antes de tocar la base', async () => {
    await expect(q.createTask({ ...baseTask, title: '' }, false)).rejects.toBeTruthy();
    expect(mock.calls).toHaveLength(0);
  });
});

describe('createStartedTask ("Empezó antes", P-019)', () => {
  it('una sola RPC con el inicio y los campos de la tarea; nunca insert directo', async () => {
    mock.push({ data: { id: TASK } });
    const r = await q.createStartedTask({ ...baseTask, title: '  Tarea en curso  ', priority: 1 }, '2026-01-20T16:00:00.000Z');
    expect(r).toEqual({ id: TASK });
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].rpc).toBe('create_started_task');
    expect(mock.calls[0].args).toEqual({
      p_title: 'Tarea en curso',
      p_area_id: AREA,
      p_started_at: '2026-01-20T16:00:00.000Z',
      p_requester_id: null,
      p_work_type_id: null,
      p_project_id: null,
      p_priority: 1,
      p_notes: null,
      p_due_date: null,
      p_client_id: null,
      p_opportunity: null,
    });
  });
  it('rechaza un inicio que no es ISO o un título vacío sin llamar a la base', async () => {
    await expect(q.createStartedTask(baseTask, '2026-01-20 10:00')).rejects.toThrow();
    await expect(q.createStartedTask({ ...baseTask, title: ' ' }, '2026-01-20T16:00:00.000Z')).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
  it('traduce el rechazo de la base por inicio en el futuro', () => {
    expect(q.errorMessage(new Error('started_at: cannot be in the future'))).toBe('Las fechas no pueden estar en el futuro.');
  });
});

describe('lecturas del widget de Android (ADR-0018)', () => {
  it('piden solo lo iniciado y el color de las áreas', async () => {
    mock.push({ data: [] });
    mock.push({ data: [{ id: AREA, color: '#2E6FF2' }] });
    await q.fetchStartedTasks();
    expect(await q.fetchAreaColors()).toEqual([{ id: AREA, color: '#2E6FF2' }]);
    expect(mock.calls[0]).toMatchObject({ table: 'v_tasks_board', chain: [{ method: 'select' }, { method: 'eq', args: ['status', 'started'] }] });
    expect(mock.calls[1]).toMatchObject({ table: 'areas', chain: [{ method: 'select', args: ['id,color'] }] });
  });
});

describe('createDefaultAreas', () => {
  it('no inserta si ya hay áreas', async () => {
    mock.push({ data: [{ id: AREA }] });
    await q.createDefaultAreas();
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].chain.map((c) => c.method)).toEqual(['select', 'limit']);
  });
  it('inserta las tres áreas genéricas con sort_order cuando no hay ninguna', async () => {
    mock.push({ data: [] });
    mock.push({ data: null });
    await q.createDefaultAreas();
    const insert = mock.calls[1].chain.find((c) => c.method === 'insert');
    const rows = insert?.args[0] as { name: string; sort_order: number; track_by_type: boolean }[];
    expect(rows.map((r) => r.name)).toEqual(['Trabajo', 'Personal', 'Estudios']);
    expect(rows.map((r) => r.sort_order)).toEqual([0, 1, 2]);
    expect(rows[0].track_by_type).toBe(true);
  });
});

describe('RPC de estado', () => {
  it('pasan el uuid como p_task_id y rechazan ids inválidos sin llamar', async () => {
    mock.push({ data: null });
    await q.pauseTask(TASK);
    expect(mock.calls[0]).toMatchObject({ rpc: 'pause_task', args: { p_task_id: TASK } });
    await expect(q.activateTask('abc')).rejects.toBeTruthy();
    expect(mock.calls).toHaveLength(1);
  });
  it('propagan el error de la base como Error', async () => {
    mock.push({ error: { message: 'task not found' } });
    await expect(q.completeTask(TASK)).rejects.toThrow('task not found');
  });
});

describe('errorMessage', () => {
  it('traduce los errores conocidos y cae al mensaje crudo', () => {
    expect(q.errorMessage(new Error('task is done and cannot be activated'))).toBe('Esa tarea ya está cerrada.');
    expect(q.errorMessage(new Error('task not found'))).toBe('La tarea ya no existe.');
    expect(q.errorMessage(new Error('TypeError: Failed to fetch'))).toBe('Sin conexión. Inténtalo de nuevo.');
    expect(q.errorMessage(new Error('otra cosa'))).toBe('otra cosa');
    expect(q.errorMessage(undefined)).toBe('Algo salió mal.');
    const zod = q.newTaskSchema.safeParse({ ...baseTask, title: '' });
    if (!zod.success) expect(q.errorMessage(zod.error)).toBe('Escribe un título.');
  });
});

describe('detalle: tramos y edición de tarea', () => {
  const ENTRY = '33333333-3333-4333-8333-333333333333';
  it('manualEntrySchema exige ISO con zona y fin > inicio', () => {
    const ok = { task_id: TASK, started_at: '2026-01-10T16:00:00.000Z', ended_at: '2026-01-10T17:00:00.000Z', note: null };
    expect(q.manualEntrySchema.safeParse(ok).success).toBe(true);
    expect(q.manualEntrySchema.safeParse({ ...ok, ended_at: ok.started_at }).success).toBe(false);
    expect(q.manualEntrySchema.safeParse({ ...ok, started_at: '2026-01-10 16:00' }).success).toBe(false);
    const r = q.entryPatchSchema.safeParse({ started_at: ok.ended_at, ended_at: ok.started_at, note: null });
    expect(r.success).toBe(false);
    if (!r.success) expect(q.errorMessage(r.error)).toBe('El fin debe ser posterior al inicio.');
  });
  it('updateTask envía solo el patch validado y filtra por id', async () => {
    mock.push({ data: null });
    await q.updateTask(TASK, { title: '  Nuevo  ', due_date: null, status: 'done' } as unknown as q.TaskPatch);
    const call = mock.calls[0];
    expect(call.table).toBe('tasks');
    expect(call.chain[0]).toEqual({ method: 'update', args: [{ title: 'Nuevo', due_date: null }] });
    expect(call.chain[1]).toEqual({ method: 'eq', args: ['id', TASK] });
  });
  it('insertManualEntry siempre inserta un tramo cerrado', async () => {
    mock.push({ data: null });
    await q.insertManualEntry({ task_id: TASK, started_at: '2026-01-10T16:00:00.000Z', ended_at: '2026-01-10T16:30:00.000Z', note: ' nota ' });
    const row = mock.calls[0].chain[0].args[0] as { ended_at: string; note: string };
    expect(row.ended_at).toBe('2026-01-10T16:30:00.000Z');
    expect(row.note).toBe('nota');
  });
  it('cutTimerAt: pausa por RPC y recorta el tramo recién cerrado solo si el corte cae dentro', async () => {
    const started = '2026-01-10T10:00:00.000Z';
    mock.push({ data: 1 }); // pause_task
    // Un tramo manual con inicio posterior pero fin anterior no debe ser el elegido.
    mock.push({
      data: [
        { id: '44444444-4444-4444-8444-444444444444', task_id: TASK, started_at: '2026-01-10T12:00:00.000Z', ended_at: '2026-01-10T12:30:00.000Z', duration_seconds: 1800, note: null },
        { id: ENTRY, task_id: TASK, started_at: started, ended_at: '2026-01-10T15:00:00.000Z', duration_seconds: 18000, note: null },
      ],
    });
    mock.push({ data: null }); // update
    await q.cutTimerAt(TASK, new Date('2026-01-10T14:00:00.000Z'));
    expect(mock.calls[0]).toMatchObject({ rpc: 'pause_task', args: { p_task_id: TASK } });
    expect(mock.calls[1].table).toBe('time_entries');
    expect(mock.calls[2].chain[0]).toEqual({ method: 'update', args: [{ started_at: started, ended_at: '2026-01-10T14:00:00.000Z', note: null }] });
    expect(mock.calls[2].chain[1]).toEqual({ method: 'eq', args: ['id', ENTRY] });
  });
  it('cutTimerAt no recorta si el corte queda fuera del tramo', async () => {
    mock.push({ data: 1 });
    mock.push({ data: [{ id: ENTRY, task_id: TASK, started_at: '2026-01-10T10:00:00.000Z', ended_at: '2026-01-10T11:00:00.000Z', duration_seconds: 3600, note: null }] });
    await q.cutTimerAt(TASK, new Date('2026-01-10T14:00:00.000Z'));
    expect(mock.calls).toHaveLength(2);
  });
  it('deleteTimeEntry / deleteArea rechazan ids inválidos sin tocar la base', async () => {
    await expect(q.deleteTimeEntry('x')).rejects.toBeTruthy();
    await expect(q.deleteArea('x')).rejects.toBeTruthy();
    expect(mock.calls).toHaveLength(0);
  });
});

describe('fetchAllocatedRange (reporte, P-017)', () => {
  const row = (i: number) => ({ task_id: TASK, day: '2026-10-01', allocated_seconds: i });

  it('pagina más allá del límite de 1000 filas de PostgREST con orden estable', async () => {
    mock.push({ data: Array.from({ length: q.ALLOCATED_PAGE }, (_, i) => row(i)) });
    mock.push({ data: [row(1000), row(1001)] });
    const rows = await q.fetchAllocatedRange('2026-10-01', '2026-12-31');
    expect(rows).toHaveLength(1002);
    expect(mock.calls).toHaveLength(2);
    const chain = (c: number) => mock.calls[c].chain.map((x) => `${x.method}(${x.args.join(',')})`);
    expect(chain(0)).toEqual(['select(task_id,day,allocated_seconds)', 'gte(day,2026-10-01)', 'lte(day,2026-12-31)', 'order(day)', 'order(time_entry_id)', 'range(0,999)']);
    expect(chain(1)[5]).toBe('range(1000,1999)');
  });

  it('una sola página corta no pide más y valida las fechas antes de consultar', async () => {
    mock.push({ data: [row(1)] });
    expect(await q.fetchAllocatedRange('2026-12-01', '2026-12-31')).toHaveLength(1);
    expect(mock.calls).toHaveLength(1);
    await expect(q.fetchAllocatedRange('2026-13-01', '2026-12-31')).rejects.toThrow();
    expect(mock.calls).toHaveLength(1);
  });
});


describe('campos comerciales (P-019)', () => {
  const CLIENT = '55555555-5555-4555-8555-555555555555';
  it('newTaskSchema: cliente y oportunidad opcionales; la oportunidad queda en una línea, recortada, y vacía = null', () => {
    expect(q.newTaskSchema.parse(baseTask)).not.toHaveProperty('client_id');
    expect(q.newTaskSchema.parse({ ...baseTask, client_id: CLIENT, opportunity: '  Oportunidad\nde ejemplo ' })).toMatchObject({ client_id: CLIENT, opportunity: 'Oportunidad de ejemplo' });
    expect(q.newTaskSchema.parse({ ...baseTask, opportunity: '   ' }).opportunity).toBeNull();
    expect(q.newTaskSchema.safeParse({ ...baseTask, opportunity: 'x'.repeat(201) }).success).toBe(false);
    expect(q.newTaskSchema.safeParse({ ...baseTask, client_id: 'no-es-uuid' }).success).toBe(false);
  });
  it('createClient inserta nombre recortado y tipo; rechaza tipos fuera de EU/SI/OEM y nombres vacíos sin tocar la base', async () => {
    mock.push({ data: { id: CLIENT, name: 'Cliente 1', client_type: 'SI' } });
    await q.createClient('  Cliente 1 ', 'SI');
    expect(mock.calls[0].table).toBe('clients');
    expect(mock.calls[0].chain[0]).toEqual({ method: 'insert', args: [{ name: 'Cliente 1', client_type: 'SI' }] });
    mock.calls.length = 0;
    await expect(q.createClient('Cliente 2', 'XX' as never)).rejects.toThrow();
    await expect(q.createClient('   ')).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
  it('updateClient envía solo el patch validado y filtra por id; deleteClient rechaza ids inválidos', async () => {
    mock.push({ data: null });
    await q.updateClient(CLIENT, { client_type: null });
    expect(mock.calls[0].chain).toEqual([
      { method: 'update', args: [{ client_type: null }] },
      { method: 'eq', args: ['id', CLIENT] },
    ]);
    mock.calls.length = 0;
    await expect(q.updateClient(CLIENT, { client_type: 'XX' as never })).rejects.toThrow();
    await expect(q.deleteClient('x')).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
  it('las RPC de alta llevan cliente y oportunidad', async () => {
    mock.push({ data: { id: TASK } });
    await q.createStartedTask({ ...baseTask, client_id: CLIENT, opportunity: ' Oportunidad ' }, '2026-01-20T16:00:00.000Z');
    expect(mock.calls[0].args).toMatchObject({ p_client_id: CLIENT, p_opportunity: 'Oportunidad' });
    mock.calls.length = 0;
    mock.push({ data: { id: TASK } });
    await q.registerPastTask({ ...baseTask, client_id: CLIENT, opportunity: '', entries: [{ started_at: '2026-01-20T15:00:00.000Z', ended_at: '2026-01-20T16:00:00.000Z', note: null }], completed_at: null });
    expect(mock.calls[0].rpc).toBe('register_past_task');
    expect(mock.calls[0].args).toMatchObject({ p_client_id: CLIENT, p_opportunity: null });
  });
  it('traduce el nombre de cliente repetido', () => {
    expect(q.errorMessage(new Error('duplicate key value violates unique constraint "clients_user_name_key"'))).toBe('Ya existe un cliente con ese nombre.');
  });
});

describe('insertDurationEntries ("Agregar días", P-019)', () => {
  it('un solo insert con todos los días, marcados duration_only y sin nota', async () => {
    mock.calls.length = 0;
    mock.push({ data: null });
    await q.insertDurationEntries(TASK, [
      { started_at: '2026-01-12T15:00:00.000Z', ended_at: '2026-01-12T16:30:00.000Z' },
      { started_at: '2026-01-13T15:00:00.000Z', ended_at: '2026-01-13T16:00:00.000Z' },
    ]);
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].table).toBe('time_entries');
    expect(mock.calls[0].chain[0]).toEqual({
      method: 'insert',
      args: [[
        { task_id: TASK, started_at: '2026-01-12T15:00:00.000Z', ended_at: '2026-01-12T16:30:00.000Z', note: null, duration_only: true },
        { task_id: TASK, started_at: '2026-01-13T15:00:00.000Z', ended_at: '2026-01-13T16:00:00.000Z', note: null, duration_only: true },
      ]],
    });
  });
  it('rechaza lista vacía, fin antes del inicio, futuro e id inválido sin tocar la base', async () => {
    mock.calls.length = 0;
    await expect(q.insertDurationEntries(TASK, [])).rejects.toThrow();
    await expect(q.insertDurationEntries(TASK, [{ started_at: '2026-01-12T16:00:00.000Z', ended_at: '2026-01-12T15:00:00.000Z' }])).rejects.toThrow();
    const future = new Date(Date.now() + 3600_000).toISOString();
    await expect(q.insertDurationEntries(TASK, [{ started_at: new Date().toISOString(), ended_at: future }])).rejects.toThrow();
    await expect(q.insertDurationEntries('x', [{ started_at: '2026-01-12T15:00:00.000Z', ended_at: '2026-01-12T16:00:00.000Z' }])).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
});

describe('saveTaskEdit (modo edición, P-020)', () => {
  const E1 = '77777777-7777-4777-8777-777777777771';
  const edit: q.TaskEdit = {
    title: '  Tarea corregida  ',
    area_id: AREA,
    requester_id: null,
    work_type_id: null,
    priority: 1,
    notes: '',
    due_date: null,
    client_id: null,
    opportunity: '  ',
    entries: [
      { id: E1, started_at: '2026-01-20T14:00:00.000Z', ended_at: '2026-01-20T22:00:00.000Z', note: ' corregido ' },
      { started_at: '2026-01-21T15:00:00.000Z', ended_at: '2026-01-21T16:00:00.000Z', note: null, duration_only: true },
    ],
    deleted: [],
  };
  it('una sola RPC con datos, tramos y bajas; recorta textos y manda null en los vacíos', async () => {
    mock.calls.length = 0;
    mock.push({ data: { id: TASK } });
    await q.saveTaskEdit(TASK, { ...edit, deleted: [E1.replace(/1$/, '2')] });
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].rpc).toBe('save_task_edit');
    expect(mock.calls[0].args).toEqual({
      p_task_id: TASK,
      p_title: 'Tarea corregida',
      p_area_id: AREA,
      p_requester_id: null,
      p_work_type_id: null,
      p_priority: 1,
      p_notes: null,
      p_due_date: null,
      p_client_id: null,
      p_opportunity: null,
      p_entries: [
        { id: E1, started_at: '2026-01-20T14:00:00.000Z', ended_at: '2026-01-20T22:00:00.000Z', note: 'corregido' },
        { started_at: '2026-01-21T15:00:00.000Z', ended_at: '2026-01-21T16:00:00.000Z', note: null, duration_only: true },
      ],
      p_deleted_entry_ids: ['77777777-7777-4777-8777-777777777772'],
    });
  });
  it('rechaza sin tocar la base: título vacío, fin antes del inicio, id inválido y corregir un tramo duración', async () => {
    mock.calls.length = 0;
    await expect(q.saveTaskEdit(TASK, { ...edit, title: '   ' })).rejects.toThrow();
    await expect(q.saveTaskEdit(TASK, { ...edit, entries: [{ started_at: '2026-01-20T16:00:00.000Z', ended_at: '2026-01-20T15:00:00.000Z', note: null }] })).rejects.toThrow();
    await expect(q.saveTaskEdit('x', edit)).rejects.toThrow();
    await expect(q.saveTaskEdit(TASK, { ...edit, deleted: ['no-es-uuid'] })).rejects.toThrow();
    await expect(q.saveTaskEdit(TASK, { ...edit, entries: [{ id: E1, started_at: '2026-01-21T15:00:00.000Z', ended_at: '2026-01-21T16:00:00.000Z', note: null, duration_only: true }] })).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
  it('traduce los errores de la RPC', () => {
    expect(q.errorMessage(new Error('entries: entry not found or still open'))).toBe('Un tramo cambió mientras editabas. Cancela y vuelve a abrir la tarea.');
    expect(q.errorMessage(new Error('entries: overlap'))).toBe('Hay tramos que se traslapan.');
    expect(q.errorMessage(new Error('task not found'))).toBe('La tarea ya no existe.');
  });
});

describe('fetchOverlappingEntries y modo de traslape (P-020)', () => {
  it('pide los tramos con horas de OTRAS tareas: cerrados que terminan después del inicio y abiertos', async () => {
    mock.calls.length = 0;
    mock.push({ data: [{ task_id: 'otra', started_at: '2026-01-20T15:00:00.000Z', ended_at: '2026-01-20T16:00:00.000Z' }] });
    mock.push({ data: [{ task_id: 'abierta', started_at: '2026-01-20T15:30:00.000Z', ended_at: null }] });
    const rows = await q.fetchOverlappingEntries(TASK, '2026-01-20T14:00:00.000Z', '2026-01-20T22:00:00.000Z');
    expect(rows.map((r) => r.task_id)).toEqual(['otra', 'abierta']);
    expect(mock.calls).toHaveLength(2);
    for (const c of mock.calls) {
      expect(c.table).toBe('time_entries');
      expect(c.chain).toEqual(expect.arrayContaining([
        { method: 'neq', args: ['task_id', TASK] },
        { method: 'eq', args: ['duration_only', false] },
        { method: 'lt', args: ['started_at', '2026-01-20T22:00:00.000Z'] },
      ]));
    }
    expect(mock.calls[0].chain).toContainEqual({ method: 'gt', args: ['ended_at', '2026-01-20T14:00:00.000Z'] });
    expect(mock.calls[1].chain).toContainEqual({ method: 'is', args: ['ended_at', null] });
  });
  it('rechaza fechas o id inválidos sin consultar', async () => {
    mock.calls.length = 0;
    await expect(q.fetchOverlappingEntries('x', '2026-01-20T14:00:00.000Z', '2026-01-20T22:00:00.000Z')).rejects.toThrow();
    await expect(q.fetchOverlappingEntries(TASK, 'ayer', '2026-01-20T22:00:00.000Z')).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
  it('updateOverlapMode solo acepta split o full', async () => {
    mock.calls.length = 0;
    await expect(q.updateOverlapMode('otro' as 'full')).rejects.toThrow();
    expect(mock.calls).toHaveLength(0);
  });
});
