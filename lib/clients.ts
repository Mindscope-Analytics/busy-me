/**
 * Campos comerciales (P-019): tipo de cliente y oportunidad. El tipo vive en el cliente del
 * catálogo (se elige una vez). Funciones puras: se prueban con jest.
 */
import type { Area, BoardTask, Client, ClientType } from './types';

export const CLIENT_TYPES = ['EU', 'SI', 'OEM'] as const satisfies readonly ClientType[];

/** Etiqueta larga (Ajustes y ayuda); en los chips van solo las siglas. */
export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  EU: 'EU (usuario final)',
  SI: 'SI (integrador)',
  OEM: 'OEM',
};

export const CLIENT_TYPE_HELP = 'EU: usuario final · SI: integrador · OEM: fabricante de equipo';

export function isClientType(v: unknown): v is ClientType {
  return typeof v === 'string' && (CLIENT_TYPES as readonly string[]).includes(v);
}

/** Oportunidad de una sola línea, recortada; null si queda vacía. */
export function normalizeOpportunity(input: string | null | undefined): string | null {
  const s = (input ?? '').replace(/[\r\n]+/g, ' ').trim();
  return s === '' ? null : s;
}

/** 'Cliente 1 · SI' (o solo el nombre si el cliente no tiene tipo). */
export function clientLabel(client: Client | undefined): string | undefined {
  if (!client) return undefined;
  return client.client_type ? `${client.name} · ${client.client_type}` : client.name;
}

/**
 * Cliente de la tarea solo si su área usa campos comerciales: una tarea que cambió a un área sin
 * ellos conserva el dato en la base pero no se muestra ni se reporta.
 */
export function commercialClient(task: BoardTask, area: Area | undefined, clients: Map<string, Client>): Client | undefined {
  if (!area?.uses_commercial_fields || !task.client_id) return undefined;
  return clients.get(task.client_id);
}

/** Oportunidad de la tarea con la misma regla que commercialClient. */
export function commercialOpportunity(task: BoardTask, area: Area | undefined): string | undefined {
  return area?.uses_commercial_fields ? (task.opportunity ?? undefined) : undefined;
}
