/**
 * Doble de supabase-js para montar pantallas completas (expo-router/testing-library) sin red:
 * sesión fija, Realtime inerte y consultas que resuelven filas por tabla (vacío por defecto).
 * Complementa a supabase-mock.ts (cola de respuestas para lib/queries).
 */
import { toBusinessDate } from '../lib/time';
import type { BoardTask } from '../lib/types';

export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';
export const TEST_TASK_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_AREA_ID = '11111111-1111-4111-8111-111111111111';

export const testTask: BoardTask = {
  id: TEST_TASK_ID,
  area_id: TEST_AREA_ID,
  project_id: null,
  requester_id: null,
  work_type_id: null,
  title: 'Tarea de ejemplo',
  notes: null,
  due_date: null,
  priority: 2,
  status: 'started',
  started_at: '2026-01-10T12:00:00Z',
  completed_at: null,
  created_at: '2026-01-10T12:00:00Z',
  updated_at: '2026-01-10T12:00:00Z',
  is_active: false,
  active_since: null,
  closed_clock_seconds: 0,
  total_clock_seconds: 0,
  total_allocated_seconds: 0,
  days_to_due: null,
  client_id: null,
  opportunity: null,
};

/** Día de negocio de hoy (America/Mexico_City), para filas de v_time_allocated en los tests. */
export const todayYmd = () => toBusinessDate(new Date());

export const TEST_AREA_B_ID = '11111111-1111-4111-8111-222222222222';
export const TEST_REQUESTER_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_WORK_TYPE_ID = '44444444-4444-4444-8444-444444444444';
export const TEST_CLIENT_ID = '55555555-5555-4555-8555-555555555555';
export const TEST_CLIENT_B_ID = '55555555-5555-4555-8555-666666666666';

/** Tarea ficticia a partir de la de ejemplo. */
export function makeTask(partial: Partial<BoardTask> & { id: string }): BoardTask {
  return { ...testTask, title: `Tarea ${partial.id}`, ...partial };
}

/**
 * Tablero ficticio de P-011: 2 activas, 3 pendientes, 4 por iniciar y 1 completada. P-016: la
 * primera activa, la pendiente vencida y la primera por iniciar llevan tipo de trabajo (Área A
 * desglosa por tipo); la pendiente 2 es prioridad Alta y la por iniciar 4 es Baja.
 */
export function boardFixture(now = new Date()): BoardTask[] {
  const iso = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const ymd = (days: number) => {
    // Día de negocio (America/Mexico_City), no UTC: cerca de medianoche UTC difieren.
    return toBusinessDate(new Date(now.getTime() + days * 86_400_000));
  };
  return [
    makeTask({ id: 'act-1', title: 'Tarea activa 1', is_active: true, active_since: iso(84), requester_id: TEST_REQUESTER_ID, work_type_id: TEST_WORK_TYPE_ID, due_date: ymd(3) }),
    makeTask({ id: 'act-2', title: 'Tarea activa 2', is_active: true, active_since: iso(18), area_id: TEST_AREA_B_ID }),
    makeTask({ id: 'pen-1', title: 'Tarea pendiente 1', due_date: ymd(-1), requester_id: TEST_REQUESTER_ID, work_type_id: TEST_WORK_TYPE_ID, closed_clock_seconds: 7500 }),
    makeTask({ id: 'pen-2', title: 'Tarea pendiente 2', due_date: ymd(1), priority: 1 }),
    makeTask({ id: 'pen-3', title: 'Tarea pendiente 3', due_date: ymd(4), area_id: TEST_AREA_B_ID }),
    makeTask({ id: 'bak-1', title: 'Tarea por iniciar 1', status: 'backlog', started_at: null, work_type_id: TEST_WORK_TYPE_ID }),
    makeTask({ id: 'bak-2', title: 'Tarea por iniciar 2', status: 'backlog', started_at: null }),
    makeTask({ id: 'bak-3', title: 'Tarea por iniciar 3', status: 'backlog', started_at: null }),
    makeTask({ id: 'bak-4', title: 'Tarea por iniciar 4', status: 'backlog', started_at: null, priority: 3 }),
    makeTask({ id: 'don-1', title: 'Tarea completada 1', status: 'done', completed_at: iso(600) }),
  ];
}

export const fixtureAreas = [
  { id: TEST_AREA_ID, name: 'Área A', color: '#2E6FF2', track_by_type: true, sort_order: 0 },
  { id: TEST_AREA_B_ID, name: 'Área B', color: '#12A594', track_by_type: false, sort_order: 1 },
];
export const fixtureRequesters = [{ id: TEST_REQUESTER_ID, area_id: TEST_AREA_ID, name: 'Solicitante 1' }];
export const fixtureWorkTypes = [{ id: TEST_WORK_TYPE_ID, area_id: TEST_AREA_ID, name: 'Tipo A' }];
/** P-019: las mismas áreas con campos comerciales activos en el Área A, y dos clientes ficticios. */
export const fixtureCommercialAreas = fixtureAreas.map((a) => ({ ...a, uses_commercial_fields: a.id === TEST_AREA_ID }));
export const fixtureClients: { id: string; name: string; client_type: 'EU' | 'SI' | 'OEM' | null }[] = [
  { id: TEST_CLIENT_ID, name: 'Cliente 1', client_type: 'SI' },
  { id: TEST_CLIENT_B_ID, name: 'Cliente 2', client_type: null },
];

export interface AppMockOptions {
  signedIn: boolean;
  tasks?: BoardTask[];
  areas?: unknown[];
  requesters?: unknown[];
  workTypes?: unknown[];
  clients?: unknown[];
  /** Filas de v_time_allocated: se devuelven para cualquier consulta (hoy o rango). */
  today?: { task_id: string; allocated_seconds: number; day?: string; time_entry_id?: string }[];
  /** Fila de profiles (ajustes). */
  profile?: { fiscal_year_start_month: number; forgotten_timer_hours?: number; overlap_mode?: string };
  /** Filas de time_entries (detalle de tarea, corrección de un cronómetro olvidado). */
  timeEntries?: unknown[];
}

export function createAppSupabaseMock(opts: AppMockOptions) {
  const rows: Record<string, unknown[]> = {
    v_tasks_board: opts.tasks ?? [testTask],
    areas: opts.areas ?? [{ id: TEST_AREA_ID, name: 'Área A', color: '#2E6FF2', track_by_type: false, sort_order: 0 }],
    requesters: opts.requesters ?? [],
    work_types: opts.workTypes ?? [],
    clients: opts.clients ?? [],
    v_time_allocated: opts.today ?? [],
    profiles: opts.profile ? [opts.profile] : [],
    time_entries: opts.timeEntries ?? [],
  };
  const session = opts.signedIn
    ? { user: { id: TEST_USER_ID, email: 'usuario@example.com' }, access_token: 't', refresh_token: 'r' }
    : null;
  const subscriptions: string[] = [];
  /** Consultas y RPC realizadas (para afirmar que una acción llamó a la base). */
  const calls: { table: string; methods: string[]; args: unknown[][] }[] = [];
  const rpcCalls: { fn: string; args: unknown }[] = [];

  /** time_entries respeta eq/neq por task_id: el detalle pide los tramos propios y los de otras tareas por separado (P-020); is('ended_at', null) deja solo los abiertos. */
  function byTask(all: unknown[], call: { methods: string[]; args: unknown[][] }) {
    let out = all as { task_id?: string; ended_at?: string | null }[];
    call.methods.forEach((m, i) => {
      const [column, value] = call.args[i] as [string, string | null];
      if (m === 'is' && column === 'ended_at' && value === null) out = out.filter((r) => r.ended_at === null);
      if (column !== 'task_id') return;
      if (m === 'eq') out = out.filter((r) => r.task_id === value);
      if (m === 'neq') out = out.filter((r) => r.task_id !== value);
    });
    return out;
  }

  function builder(table: string) {
    const call = { table, methods: [] as string[], args: [] as unknown[][] };
    calls.push(call);
    const b: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve({ data: table === 'time_entries' ? byTask(rows[table] ?? [], call) : (rows[table] ?? []), error: null }).then(resolve, reject),
    };
    for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'is', 'gt', 'lt', 'gte', 'lte', 'order', 'limit', 'range', 'single']) {
      b[m] = (...args: unknown[]) => {
        call.methods.push(m);
        call.args.push(args);
        return b;
      };
    }
    return b;
  }

  const channel = {
    on: () => channel,
    subscribe: () => {
      subscriptions.push('subscribed');
      return channel;
    },
  };

  return {
    subscriptions,
    calls,
    rpcCalls,
    client: {
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
        signOut: async () => ({ error: null }),
      },
      channel: () => channel,
      removeChannel: async () => 'ok',
      from: (table: string) => builder(table),
      rpc: async (fn: string, args?: unknown) => {
        rpcCalls.push({ fn, args });
        return { data: { id: TEST_TASK_ID }, error: null };
      },
    },
  };
}
