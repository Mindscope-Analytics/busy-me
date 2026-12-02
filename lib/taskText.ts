import { formatHm } from './time';

/** Texto de confirmación al borrar una tarea (P-013): incluye el tiempo registrado. */
export function deleteTaskMessage(clockSeconds: number): string {
  return `Se borrará la tarea y su tiempo registrado (${formatHm(clockSeconds)}). No se puede deshacer.`;
}
