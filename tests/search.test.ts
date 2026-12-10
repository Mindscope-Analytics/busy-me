/** P-017: búsqueda por título o solicitante sin importar fecha ni estado. */
import { isSearching, normalizeText, searchTasks } from '../lib/search';
import { makeTask, TEST_REQUESTER_ID } from './supabase-app-mock';

const tasks = [
  makeTask({ id: 'a1', title: 'Caso de soporte: Área A', status: 'done', completed_at: '2026-10-09T18:50:00Z', updated_at: '2026-10-09T18:50:00Z', requester_id: TEST_REQUESTER_ID }),
  makeTask({ id: 'a2', title: 'Caso de soporte (duplicado)', status: 'started', updated_at: '2026-12-02T18:00:00Z' }),
  makeTask({ id: 'a3', title: 'Tarea de ejemplo', status: 'backlog', started_at: null, updated_at: '2026-11-01T00:00:00Z' }),
];
const requester = (t: { requester_id: string | null }) => (t.requester_id === TEST_REQUESTER_ID ? 'Solicitante Uno' : undefined);

describe('searchTasks', () => {
  it('normaliza acentos y mayúsculas', () => {
    expect(normalizeText('  Soporte Técnico ')).toBe('soporte tecnico');
    expect(isSearching('   ')).toBe(false);
    expect(isSearching('x')).toBe(true);
  });
  it('encuentra por título en cualquier estado y ordena por última actividad', () => {
    expect(searchTasks(tasks, 'SOPORTE', requester).map((t) => t.id)).toEqual(['a2', 'a1']);
    expect(searchTasks(tasks, 'caso duplicado', requester).map((t) => t.id)).toEqual(['a2']);
  });
  it('encuentra por solicitante y devuelve vacío sin consulta', () => {
    expect(searchTasks(tasks, 'solicitante uno', requester).map((t) => t.id)).toEqual(['a1']);
    expect(searchTasks(tasks, '', requester)).toEqual([]);
    expect(searchTasks(tasks, 'nada que ver', requester)).toEqual([]);
  });
});

describe('búsqueda por cliente y oportunidad (P-019)', () => {
  // La pantalla arma el texto asociado: solicitante + cliente + oportunidad.
  const extra = (t: { id: string }) => (t.id === 'a2' ? 'Cliente Uno Oportunidad de renovación' : undefined);
  it('encuentra por cliente y por oportunidad, sin acentos ni mayúsculas, y combina con el título', () => {
    expect(searchTasks(tasks, 'cliente uno', extra).map((t) => t.id)).toEqual(['a2']);
    expect(searchTasks(tasks, 'RENOVACION', extra).map((t) => t.id)).toEqual(['a2']);
    expect(searchTasks(tasks, 'soporte renovación', extra).map((t) => t.id)).toEqual(['a2']);
    expect(searchTasks(tasks, 'cliente dos', extra)).toEqual([]);
  });
});
