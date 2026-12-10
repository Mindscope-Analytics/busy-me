/**
 * Búsqueda de tareas por título y por sus textos asociados: solicitante (P-017), cliente y
 * oportunidad (P-019): sin importar fecha ni estado, sin acentos
 * ni mayúsculas. Función pura: se prueba con jest.
 */
import type { BoardTask } from './types';

/** Minúsculas y sin diacríticos ('Soporte Técnico' → 'soporte tecnico'). */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Tareas cuyo título o texto asociado (`extraText`: solicitante, cliente, oportunidad) contiene
 * todas las palabras de `query`. Vacío si la consulta
 * está en blanco. Orden: última actividad primero (updated_at), que para una tarea cerrada es su
 * cierre y para una abierta su último cambio.
 */
export function searchTasks(tasks: BoardTask[], query: string, extraText: (t: BoardTask) => string | undefined): BoardTask[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return tasks
    .filter((t) => {
      const hay = normalizeText(`${t.title} ${extraText(t) ?? ''}`);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/** true si la consulta tiene algo que buscar. */
export const isSearching = (query: string) => normalizeText(query).length > 0;
