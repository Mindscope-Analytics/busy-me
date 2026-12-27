/**
 * Ejecuta un toque (o una actualización periódica) del widget con la sesión de la app: mismas RPC
 * y misma RLS que la pantalla "Ahora" (ADR-0006, ADR-0018). Nunca guarda tareas en el teléfono.
 */
import * as q from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { buildReadyState, failedMessage, type WidgetRequest, type WidgetState } from './snapshot';

/** Android corta la tarea en segundo plano a los 30 s: tres pasos de 8 s caben con margen. */
export const STEP_TIMEOUT_MS = 8000;

/** Sin red o sin respuesta: no se sabe si el servidor alcanzó a aplicar la acción. */
class UnreachableError extends Error {}

export async function withTimeout<T>(work: Promise<T>, ms: number = STEP_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new UnreachableError('timeout')), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

function isUnreachable(e: unknown): boolean {
  return e instanceof UnreachableError || (e instanceof Error && /network|fetch|abort/i.test(e.message));
}

/** true con sesión; false si hay que entrar. Sin red al renovar el token lanza (no es "sin sesión"). */
async function hasSession(): Promise<boolean> {
  const { data, error } = await withTimeout(supabase.auth.getSession());
  if (data.session) return true;
  if (error?.name === 'AuthRetryableFetchError') throw new UnreachableError(error.message);
  return false;
}

async function perform(request: WidgetRequest): Promise<void> {
  if (request.action === 'PAUSE_ALL') return q.pauseAll();
  if (request.action === 'PAUSE' && request.taskId) return q.pauseTask(request.taskId);
  if (request.action === 'ACTIVATE' && request.taskId) return q.activateTask(request.taskId);
}

export async function runWidgetRequest(request: WidgetRequest): Promise<WidgetState> {
  const failed: WidgetState = { kind: 'failed', message: failedMessage(request), retry: request };
  try {
    if (!(await hasSession())) return { kind: 'signed-out' };
  } catch {
    return failed;
  }

  let notice: string | null = null;
  try {
    await withTimeout(perform(request));
  } catch (e) {
    if (isUnreachable(e)) return failed;
    // El servidor respondió que no (p. ej. la tarea ya se cerró en otro lado): se dice y se relee.
    notice = q.errorMessage(e);
  }

  try {
    const [tasks, areas] = await withTimeout(Promise.all([q.fetchStartedTasks(), q.fetchAreaColors()]));
    return buildReadyState(tasks, areas, new Date(), notice);
  } catch {
    // Rechazada (o el servidor respondió un error, p. ej. 502) y tampoco se pudo releer: no se sabe.
    if (notice !== null) return failed;
    // La acción sí se aplicó; lo que falló es la relectura: reintentar no debe repetirla.
    const refresh: WidgetRequest = { action: 'REFRESH' };
    return { kind: 'failed', message: failedMessage(refresh), retry: refresh };
  }
}
