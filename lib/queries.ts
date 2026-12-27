/**
 * Acceso a datos. Solo PostgREST parametrizado (.from().select()/.insert()) y RPC con
 * argumentos; toda entrada se valida con Zod antes de tocar la base. user_id nunca se envía:
 * lo pone el trigger desde la sesión.
 */
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { isValidYmd } from '@/lib/time';
import { AREA_PALETTE } from '@/theme/tokens';
import { DEFAULT_OVERLAP_MODE, DEFAULT_STALE_TIMER_HOURS, normalizeOverlapMode, normalizeStaleHours, OVERLAP_MODES, type OverlapMode, type TodayRow } from '@/lib/board';
import { DEFAULT_FISCAL_START_MONTH, normalizeStartMonth } from '@/lib/fiscal';
import type { AllocRow } from '@/lib/report';
import type { OtherEntry } from '@/lib/taskEdit';
import { CLIENT_TYPES } from '@/lib/clients';
import type { Area, BoardTask, Client, Project, Requester, TimeAllocated, TimeEntry, WorkType } from '@/lib/types';

const uuid = z.string().uuid();
const name = z.string().trim().min(1, 'Escribe un nombre.').max(80, 'Máximo 80 caracteres.');
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido.');
export const ymdSchema = z.string().refine(isValidYmd, 'Fecha inválida (AAAA-MM-DD).');
const isoDate = z.string().datetime({ offset: true });

/** Oportunidad: una línea, recortada, ≤ 200; vacío = null (el check de la base exige lo mismo). */
export const opportunitySchema = z
  .string()
  .transform((s) => s.replace(/[\r\n]+/g, ' ').trim())
  .pipe(z.string().max(200, 'Máximo 200 caracteres.'))
  .transform((s) => (s === '' ? null : s))
  .nullable();
const clientTypeSchema = z.enum(CLIENT_TYPES).nullable();
const clientName = z.string().trim().min(1, 'Escribe un nombre.').max(120, 'Máximo 120 caracteres.');

export const newTaskSchema = z.object({
  title: z.string().trim().min(1, 'Escribe un título.').max(200, 'Máximo 200 caracteres.'),
  area_id: uuid,
  requester_id: uuid.nullable(),
  work_type_id: uuid.nullable(),
  project_id: uuid.nullable(),
  due_date: ymdSchema.nullable(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  notes: z.string().trim().max(2000).nullable(),
  /** Campos comerciales (P-019): solo en áreas que los usan. */
  client_id: uuid.nullable().optional(),
  opportunity: opportunitySchema.optional(),
});
export type NewTask = z.infer<typeof newTaskSchema>;

export const newAreaSchema = z.object({
  name: name.pipe(z.string().max(60, 'Máximo 60 caracteres.')),
  color: colorSchema,
  track_by_type: z.boolean(),
  uses_commercial_fields: z.boolean().optional(),
});
export type NewArea = z.infer<typeof newAreaSchema>;

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export interface Catalogs {
  areas: Area[];
  requesters: Requester[];
  workTypes: WorkType[];
  projects: Project[];
  /** Catálogo de clientes del usuario (campos comerciales, P-019). */
  clients: Client[];
}

export async function fetchBoard(): Promise<BoardTask[]> {
  return unwrap(await supabase.from('v_tasks_board').select('*').neq('status', 'cancelled'));
}

/** Solo Activas y Pendientes: lo que dibuja el widget de Android (ADR-0018). */
export async function fetchStartedTasks(): Promise<BoardTask[]> {
  return unwrap(await supabase.from('v_tasks_board').select('*').eq('status', 'started'));
}

export async function fetchAreaColors(): Promise<Pick<Area, 'id' | 'color'>[]> {
  return unwrap(await supabase.from('areas').select('id,color'));
}

/** Tiempo repartido de un día (YYYY-MM-DD, America/Mexico_City) para "Hoy Xh Ym". */
export async function fetchTodayAllocated(day: string): Promise<TodayRow[]> {
  return unwrap(await supabase.from('v_time_allocated').select('task_id,allocated_seconds').eq('day', ymdSchema.parse(day)));
}

/** Tamaño de página al leer el reparto: PostgREST corta en silencio en `max_rows` (1000, supabase/config.jsonc). */
export const ALLOCATED_PAGE = 1000;

/**
 * Tiempo repartido por tarea y día dentro de un rango (reporte de Completadas, P-017). Una fila
 * por tramo y día: un trimestre cargado supera las 1000 filas, así que se pagina con orden
 * estable (día, tramo) hasta recibir una página corta.
 */
export async function fetchAllocatedRange(from: string, to: string): Promise<AllocRow[]> {
  const f = ymdSchema.parse(from);
  const t = ymdSchema.parse(to);
  const all: AllocRow[] = [];
  for (let offset = 0; ; offset += ALLOCATED_PAGE) {
    const page = unwrap(
      await supabase.from('v_time_allocated').select('task_id,day,allocated_seconds').gte('day', f).lte('day', t).order('day').order('time_entry_id').range(offset, offset + ALLOCATED_PAGE - 1),
    ) as AllocRow[];
    all.push(...page);
    if (page.length < ALLOCATED_PAGE) return all;
  }
}

export interface UserSettings {
  /** Mes (1–12) en que empieza el año fiscal; 10 = octubre. */
  fiscalStartMonth: number;
  /** Horas con el cronómetro abierto a partir de las cuales la tarjeta activa avisa (1–48; 10 por defecto). */
  staleTimerHours: number;
  /** Al traslapar tareas: 'split' reparte el tiempo entre ellas (por defecto); 'full' lo cuenta completo en cada una. */
  overlapMode: OverlapMode;
}
export const DEFAULT_SETTINGS: UserSettings = { fiscalStartMonth: DEFAULT_FISCAL_START_MONTH, staleTimerHours: DEFAULT_STALE_TIMER_HOURS, overlapMode: DEFAULT_OVERLAP_MODE };
const overlapModeSchema = z.enum(OVERLAP_MODES);
const monthSchema = z.number().int().min(1).max(12);
const staleHoursSchema = z.number().int().min(1).max(48);

async function sessionUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return uuid.parse(data.session?.user.id);
}

/** Ajustes del perfil propio, filtrado por el id de sesión (un admin lee todas las filas). Sin fila → defaults. */
export async function fetchSettings(): Promise<UserSettings> {
  const rows = unwrap(await supabase.from('profiles').select('fiscal_year_start_month,forgotten_timer_hours,overlap_mode').eq('id', await sessionUserId()).limit(1)) as { fiscal_year_start_month: number | null; forgotten_timer_hours?: number | null; overlap_mode?: string | null }[];
  return { fiscalStartMonth: normalizeStartMonth(rows[0]?.fiscal_year_start_month), staleTimerHours: normalizeStaleHours(rows[0]?.forgotten_timer_hours), overlapMode: normalizeOverlapMode(rows[0]?.overlap_mode) };
}

export async function updateOverlapMode(mode: OverlapMode): Promise<void> {
  const m = overlapModeSchema.parse(mode);
  unwrap(await supabase.from('profiles').update({ overlap_mode: m }).eq('id', await sessionUserId()));
}

export async function updateStaleTimerHours(hours: number): Promise<void> {
  const h = staleHoursSchema.parse(hours);
  unwrap(await supabase.from('profiles').update({ forgotten_timer_hours: h }).eq('id', await sessionUserId()));
}

export async function updateFiscalStartMonth(month: number): Promise<void> {
  const m = monthSchema.parse(month);
  unwrap(await supabase.from('profiles').update({ fiscal_year_start_month: m }).eq('id', await sessionUserId()));
}

export async function fetchCatalogs(): Promise<Catalogs> {
  const [areas, requesters, workTypes, projects, clients] = await Promise.all([
    supabase.from('areas').select('id,name,color,track_by_type,uses_commercial_fields,sort_order').order('sort_order').order('name'),
    supabase.from('requesters').select('id,area_id,name').order('name'),
    supabase.from('work_types').select('id,area_id,name').order('name'),
    supabase.from('projects').select('id,area_id,name,archived').eq('archived', false).order('name'),
    supabase.from('clients').select('id,name,client_type').order('name'),
  ]);
  return {
    areas: unwrap(areas),
    requesters: unwrap(requesters),
    workTypes: unwrap(workTypes),
    projects: unwrap(projects),
    clients: unwrap(clients),
  };
}

// ── RPC (el cliente nunca hace update directo de status ni de tramos abiertos) ──────────
async function rpcTask(fn: 'start_task' | 'activate_task' | 'complete_task' | 'reopen_task', taskId: string) {
  uuid.parse(taskId);
  unwrap(await supabase.rpc(fn, { p_task_id: taskId }));
}
export const startTask = (id: string) => rpcTask('start_task', id);
export const activateTask = (id: string) => rpcTask('activate_task', id);
export const completeTask = (id: string) => rpcTask('complete_task', id);
export const reopenTask = (id: string) => rpcTask('reopen_task', id);
export async function pauseTask(taskId: string) {
  uuid.parse(taskId);
  unwrap(await supabase.rpc('pause_task', { p_task_id: taskId }));
}
export async function pauseAll() {
  unwrap(await supabase.rpc('pause_all'));
}

// ── Altas ────────────────────────────────────────────────────────────────────────────────
export interface CreatedTask {
  id: string;
  /** Mensaje si la tarea se creó pero no se pudo iniciar (queda en "Por iniciar"). */
  startError?: string;
}
/**
 * Inserta la tarea: nace en "Por iniciar" (backlog). Crear nunca activa el cronómetro (P-010).
 * Si se pide iniciar, la pasa a "Pendientes" con start_task (sin cronómetro). Si el insert
 * funciona y el start falla, NO lanza: la tarea ya existe y un reintento del formulario la
 * duplicaría (hallazgo de claude-review).
 */
export async function createTask(input: NewTask, startNow: boolean): Promise<CreatedTask> {
  const row = newTaskSchema.parse(input);
  const created = unwrap(await supabase.from('tasks').insert(row).select('id').single()) as { id: string };
  if (!startNow) return { id: created.id };
  try {
    await startTask(created.id);
    return { id: created.id };
  } catch (e) {
    return { id: created.id, startError: `La tarea se guardó pero no se pudo iniciar: ${errorMessage(e)}` };
  }
}

/**
 * "Empezó antes" (P-019): crea la tarea ya Activa con el cronómetro abierto desde `startedAt`
 * (ISO, pasado). Una sola RPC atómica: el cliente no puede insertar una tarea started ni un tramo
 * abierto por su cuenta (ADR-0006).
 */
export async function createStartedTask(input: NewTask, startedAt: string): Promise<{ id: string }> {
  const t = newTaskSchema.parse(input);
  const row = unwrap(
    await supabase.rpc('create_started_task', {
      p_title: t.title,
      p_area_id: t.area_id,
      p_started_at: isoDate.parse(startedAt),
      p_requester_id: t.requester_id,
      p_work_type_id: t.work_type_id,
      p_project_id: t.project_id,
      p_priority: t.priority,
      p_notes: t.notes,
      p_due_date: t.due_date,
      p_client_id: t.client_id ?? null,
      p_opportunity: t.opportunity ?? null,
    })
  ) as { id: string };
  return { id: row.id };
}

export async function createArea(input: NewArea): Promise<Area> {
  const row = newAreaSchema.parse(input);
  return unwrap(await supabase.from('areas').insert(row).select('id,name,color,track_by_type,uses_commercial_fields,sort_order').single());
}

export async function createRequester(areaId: string, requesterName: string): Promise<Requester> {
  const row = { area_id: uuid.parse(areaId), name: name.parse(requesterName) };
  return unwrap(await supabase.from('requesters').insert(row).select('id,area_id,name').single());
}

export async function createWorkType(areaId: string, typeName: string): Promise<WorkType> {
  const row = { area_id: uuid.parse(areaId), name: name.parse(typeName) };
  return unwrap(await supabase.from('work_types').insert(row).select('id,area_id,name').single());
}

/** Alta de cliente en el catálogo del usuario; el tipo (EU · SI · OEM) es opcional y se puede fijar después. */
export async function createClient(clientNameInput: string, clientType: Client['client_type'] = null): Promise<Client> {
  const row = { name: clientName.parse(clientNameInput), client_type: clientTypeSchema.parse(clientType) };
  return unwrap(await supabase.from('clients').insert(row).select('id,name,client_type').single());
}

export const clientPatchSchema = z.object({ name: clientName, client_type: clientTypeSchema }).partial();
/** Renombra el cliente o corrige su tipo: vale para todas sus tareas (el tipo vive en el cliente). */
export async function updateClient(clientId: string, patch: z.input<typeof clientPatchSchema>): Promise<void> {
  const row = clientPatchSchema.parse(patch);
  unwrap(await supabase.from('clients').update(row).eq('id', uuid.parse(clientId)));
}

export async function deleteClient(clientId: string): Promise<void> {
  const safeId = uuid.parse(clientId);
  unwrap(await supabase.from('clients').delete().eq('id', safeId));
}

/** Primer uso: tres áreas genéricas editables. */
export const DEFAULT_AREAS: NewArea[] = [
  { name: 'Trabajo', color: AREA_PALETTE[0], track_by_type: true },
  { name: 'Personal', color: AREA_PALETTE[1], track_by_type: false },
  { name: 'Estudios', color: AREA_PALETTE[2], track_by_type: false },
];
/** Idempotente: si ya hay áreas (doble toque, otra pestaña) no inserta nada. */
export async function createDefaultAreas(): Promise<void> {
  const existing = unwrap(await supabase.from('areas').select('id').limit(1)) as { id: string }[];
  if (existing.length > 0) return;
  const rows = DEFAULT_AREAS.map((a, i) => ({ ...newAreaSchema.parse(a), sort_order: i }));
  unwrap(await supabase.from('areas').insert(rows));
}

/** Mensaje legible para la persona a partir de un error de Zod/PostgREST. */
export function errorMessage(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? 'Datos inválidos.';
  if (e instanceof Error) {
    if (/network|fetch/i.test(e.message)) return 'Sin conexión. Inténtalo de nuevo.';
    if (/cannot be activated|cannot be started|cannot be reopened/.test(e.message)) return 'Esa tarea ya está cerrada.';
    if (/entry not found or still open/.test(e.message)) return 'Un tramo cambió mientras editabas. Cancela y vuelve a abrir la tarea.';
    if (/not found/.test(e.message)) return 'La tarea ya no existe.';
    if (/clients_user_name_key/.test(e.message)) return 'Ya existe un cliente con ese nombre.';
    if (/tasks_area_id_fkey/.test(e.message)) return 'No se puede borrar el área: tiene tareas asociadas.';
    if (/ended_after_started|entries: end must be after start/.test(e.message)) return 'El fin debe ser posterior al inicio.';
    if (/entries: overlap/.test(e.message)) return 'Hay tramos que se traslapan.';
    if (/entries: cannot be in the future|started_at: cannot be in the future|task times: cannot be in the future|completed_at: cannot be in the future/.test(e.message)) return 'Las fechas no pueden estar en el futuro.';
    if (/completed_at: cannot be before started_at/.test(e.message)) return 'El término no puede ser anterior al inicio.';
    if (/entries: at least one entry/.test(e.message)) return 'Agrega al menos un tramo.';
    if (/has no times to update|cannot take completed_at/.test(e.message)) return 'Esa tarea no admite ese cambio de fechas.';
    if (/completed_at: not allowed when the task stays open/.test(e.message)) return 'Una tarea que sigue abierta no lleva fecha de término.';
    if (/solo se (crea|modifica) con/.test(e.message)) return 'Pausa el cronómetro antes de editar ese tramo.';
    return e.message;
  }
  return 'Algo salió mal.';
}

// ── Detalle de tarea ─────────────────────────────────────────────────────────────────────
export const taskPatchSchema = newTaskSchema.partial();
export type TaskPatch = z.infer<typeof taskPatchSchema>;

export async function updateTask(taskId: string, patch: TaskPatch): Promise<void> {
  const row = taskPatchSchema.parse(patch);
  unwrap(await supabase.from('tasks').update(row).eq('id', uuid.parse(taskId)));
}

export async function deleteTask(taskId: string): Promise<void> {
  const safeId = uuid.parse(taskId);
  unwrap(await supabase.from('tasks').delete().eq('id', safeId));
}

export async function fetchTimeEntries(taskId: string): Promise<TimeEntry[]> {
  return unwrap(
    await supabase
      .from('time_entries')
      .select('id,task_id,started_at,ended_at,duration_seconds,note,duration_only')
      .eq('task_id', uuid.parse(taskId))
      .order('started_at', { ascending: false })
  );
}

export async function fetchAllocated(taskId: string): Promise<TimeAllocated[]> {
  return unwrap(
    await supabase
      .from('v_time_allocated')
      .select('time_entry_id,task_id,day,clock_seconds,allocated_seconds')
      .eq('task_id', uuid.parse(taskId))
  );
}

export const manualEntrySchema = z
  .object({
    task_id: uuid,
    started_at: isoDate,
    ended_at: isoDate,
    note: z.string().trim().max(500).nullable(),
  })
  .refine((e) => new Date(e.ended_at) > new Date(e.started_at), { message: 'El fin debe ser posterior al inicio.' });

/** Tramo manual: siempre cerrado (los abiertos solo se crean con activate_task). */
export async function insertManualEntry(input: z.input<typeof manualEntrySchema>): Promise<void> {
  const row = manualEntrySchema.parse(input);
  unwrap(await supabase.from('time_entries').insert(row));
}

export const entryPatchSchema = z
  .object({ started_at: isoDate, ended_at: isoDate, note: z.string().trim().max(500).nullable() })
  .refine((e) => new Date(e.ended_at) > new Date(e.started_at), { message: 'El fin debe ser posterior al inicio.' });

export const durationEntriesSchema = z
  .array(
    z
      .object({ task_id: uuid, started_at: isoDate, ended_at: isoDate, note: z.null(), duration_only: z.literal(true) })
      .refine((e) => new Date(e.ended_at) > new Date(e.started_at), { message: 'El fin debe ser posterior al inicio.' })
      .refine((e) => new Date(e.ended_at).getTime() <= Date.now(), { message: 'Los días no pueden estar en el futuro.' })
  )
  .min(1, 'Elige al menos un día.')
  .max(62);

/** "Agregar días": un tramo cerrado y marcado "duración" por día, en un solo insert. */
export async function insertDurationEntries(taskId: string, entries: { started_at: string; ended_at: string }[]): Promise<void> {
  const rows = durationEntriesSchema.parse(entries.map((e) => ({ task_id: taskId, started_at: e.started_at, ended_at: e.ended_at, note: null, duration_only: true })));
  unwrap(await supabase.from('time_entries').insert(rows));
}

/** Corrige un tramo CERRADO. Un tramo abierto no se edita: primero se pausa. */
export async function updateTimeEntry(entryId: string, patch: z.input<typeof entryPatchSchema>): Promise<void> {
  const row = entryPatchSchema.parse(patch);
  unwrap(await supabase.from('time_entries').update(row).eq('id', uuid.parse(entryId)));
}

export async function deleteTimeEntry(entryId: string): Promise<void> {
  const safeId = uuid.parse(entryId);
  unwrap(await supabase.from('time_entries').delete().eq('id', safeId));
}

/**
 * "Cortar a las HH:mm": cierra el cronómetro por RPC y recorta el fin del tramo recién cerrado
 * al instante de corte (edición de un tramo ya cerrado, permitida por la guarda).
 */
export async function cutTimerAt(taskId: string, cutoff: Date): Promise<void> {
  uuid.parse(taskId);
  await pauseTask(taskId);
  const entries = await fetchTimeEntries(taskId);
  // El tramo recién pausado es el cerrado con el fin más reciente (un tramo manual con inicio
  // posterior no lo desplaza).
  const last = entries
    .filter((e): e is TimeEntry & { ended_at: string } => e.ended_at !== null)
    .sort((a, b) => b.ended_at.localeCompare(a.ended_at))[0];
  if (!last) return;
  if (cutoff > new Date(last.started_at) && cutoff < new Date(last.ended_at)) {
    await updateTimeEntry(last.id, { started_at: last.started_at, ended_at: cutoff.toISOString(), note: last.note });
  }
}

// ── Trabajo pasado (P-013): todo por RPC, nunca insert directo de una tarea done ─────────
const closedEntrySchema = z
  .object({ started_at: isoDate, ended_at: isoDate, note: z.string().trim().max(500).nullable(), duration_only: z.boolean().optional() })
  .refine((e) => new Date(e.ended_at) > new Date(e.started_at), { message: 'El fin debe ser posterior al inicio.' });

export const pastTaskSchema = newTaskSchema
  .extend({
    entries: z.array(closedEntrySchema).min(1, 'Agrega al menos un tramo.'),
    /** ISO; null = fin del último tramo. */
    completed_at: isoDate.nullable(),
    /** true: queda en Pendientes (started, sin cronómetro) con sus tramos (P-017). */
    leave_open: z.boolean().default(false),
  })
  .refine((t) => !t.leave_open || t.completed_at === null, { message: 'Una tarea que sigue abierta no lleva fecha de término.' });
export type PastTask = z.infer<typeof pastTaskSchema>;

/** Registra una tarea con sus tramos pasados: en Completadas o, con leave_open, en Pendientes (register_past_task valida de nuevo en la base). */
export async function registerPastTask(input: z.input<typeof pastTaskSchema>): Promise<{ id: string }> {
  const t = pastTaskSchema.parse(input);
  const row = unwrap(
    await supabase.rpc('register_past_task', {
      p_title: t.title,
      p_area_id: t.area_id,
      p_entries: t.entries,
      p_completed_at: t.completed_at,
      p_requester_id: t.requester_id,
      p_work_type_id: t.work_type_id,
      p_project_id: t.project_id,
      p_priority: t.priority,
      p_notes: t.notes,
      p_due_date: t.due_date,
      p_leave_open: t.leave_open,
      p_client_id: t.client_id ?? null,
      p_opportunity: t.opportunity ?? null,
    })
  ) as { id: string };
  return { id: row.id };
}

export const taskTimesSchema = z
  .object({ started_at: isoDate.nullable(), completed_at: isoDate.nullable() })
  .refine((t) => !t.started_at || !t.completed_at || new Date(t.completed_at) >= new Date(t.started_at), { message: 'El término no puede ser anterior al inicio.' });

/** Corrige inicio/término de una tarea started o done (null conserva el valor). */
export async function updateTaskTimes(taskId: string, times: z.input<typeof taskTimesSchema>): Promise<void> {
  const t = taskTimesSchema.parse(times);
  unwrap(await supabase.rpc('update_task_times', { p_task_id: uuid.parse(taskId), p_started_at: t.started_at, p_completed_at: t.completed_at }));
}

// ── Modo edición (P-020): datos + tramos en una sola RPC atómica ─────────────────────────
const savedEntrySchema = z
  .object({ id: uuid.optional(), started_at: isoDate, ended_at: isoDate, note: z.string().trim().max(500).nullable(), duration_only: z.literal(true).optional() })
  .refine((e) => new Date(e.ended_at) > new Date(e.started_at), { message: 'El fin debe ser posterior al inicio.' })
  .refine((e) => !(e.id && e.duration_only), { message: 'Un tramo de duración no se corrige: se borra y se agrega de nuevo.' });

export const taskEditSchema = z.object({
  title: newTaskSchema.shape.title,
  area_id: uuid,
  requester_id: uuid.nullable(),
  work_type_id: uuid.nullable(),
  priority: newTaskSchema.shape.priority,
  notes: z.string().trim().max(2000).nullable(),
  due_date: ymdSchema.nullable(),
  client_id: uuid.nullable(),
  opportunity: opportunitySchema,
  /** Tramos cerrados a dar de alta (sin id) o corregir (con id). */
  entries: z.array(savedEntrySchema).max(200),
  /** Tramos cerrados a borrar. */
  deleted: z.array(uuid).max(200),
});
export type TaskEdit = z.input<typeof taskEditSchema>;

/**
 * Guarda la edición completa de una tarea: datos y tramos, todo o nada (save_task_edit valida de
 * nuevo y deriva inicio y término de los tramos).
 */
export async function saveTaskEdit(taskId: string, input: TaskEdit): Promise<void> {
  const t = taskEditSchema.parse(input);
  unwrap(
    await supabase.rpc('save_task_edit', {
      p_task_id: uuid.parse(taskId),
      p_title: t.title,
      p_area_id: t.area_id,
      p_requester_id: t.requester_id,
      p_work_type_id: t.work_type_id,
      p_priority: t.priority,
      p_notes: t.notes === '' ? null : t.notes,
      p_due_date: t.due_date,
      p_client_id: t.client_id,
      p_opportunity: t.opportunity,
      p_entries: t.entries,
      p_deleted_entry_ids: t.deleted,
    })
  );
}

/**
 * Tramos con horas de OTRAS tareas que coinciden con el intervalo [from, to] (ISO): con ellos el
 * detalle dice con qué tareas se traslapó esta. Dos consultas parametrizadas: los cerrados que
 * terminan después de `from` y los abiertos.
 */
export async function fetchOverlappingEntries(taskId: string, from: string, to: string): Promise<OtherEntry[]> {
  const id = uuid.parse(taskId);
  const f = isoDate.parse(from);
  const t = isoDate.parse(to);
  const base = () => supabase.from('time_entries').select('task_id,started_at,ended_at').neq('task_id', id).eq('duration_only', false).lt('started_at', t);
  const [closed, open] = await Promise.all([base().gt('ended_at', f).limit(500), base().is('ended_at', null)]);
  return [...(unwrap(closed) as OtherEntry[]), ...(unwrap(open) as OtherEntry[])];
}

// ── Ajustes: catálogos ───────────────────────────────────────────────────────────────────
export async function updateArea(areaId: string, patch: Partial<NewArea>): Promise<void> {
  const row = newAreaSchema.partial().parse(patch);
  unwrap(await supabase.from('areas').update(row).eq('id', uuid.parse(areaId)));
}
export async function deleteArea(areaId: string): Promise<void> {
  const safeId = uuid.parse(areaId);
  unwrap(await supabase.from('areas').delete().eq('id', safeId));
}
export async function renameRequester(id: string, newName: string): Promise<void> {
  unwrap(await supabase.from('requesters').update({ name: name.parse(newName) }).eq('id', uuid.parse(id)));
}
export async function deleteRequester(id: string): Promise<void> {
  const safeId = uuid.parse(id);
  unwrap(await supabase.from('requesters').delete().eq('id', safeId));
}
export async function renameWorkType(id: string, newName: string): Promise<void> {
  unwrap(await supabase.from('work_types').update({ name: name.parse(newName) }).eq('id', uuid.parse(id)));
}
export async function deleteWorkType(id: string): Promise<void> {
  const safeId = uuid.parse(id);
  unwrap(await supabase.from('work_types').delete().eq('id', safeId));
}
