/** Lógica pura del widget de Android (ADR-0018): qué muestra, qué avisa y qué toques acepta. */
import { buildReadyState, busyMessage, failedMessage, MAX_PENDING, parseRequest, sinceLabel } from '../lib/widget/snapshot';
import { fixtureAreas, makeTask, TEST_AREA_B_ID } from './supabase-app-mock';

// 12:37 en America/Mexico_City (UTC-6).
const NOW = new Date('2026-01-20T18:37:00Z');
const minutesAgo = (m: number, now = NOW) => new Date(now.getTime() - m * 60_000).toISOString();

describe('buildReadyState', () => {
  it('separa activas y pendientes con el orden del tablero y descarta lo no iniciado', () => {
    const s = buildReadyState(
      [
        makeTask({ id: 'pen-media' }),
        makeTask({ id: 'pen-alta', priority: 1 }),
        makeTask({ id: 'act', is_active: true, active_since: minutesAgo(125) }),
        makeTask({ id: 'backlog', status: 'backlog' }),
        makeTask({ id: 'done', status: 'done' }),
      ],
      fixtureAreas,
      NOW
    );
    expect(s.active.map((t) => t.id)).toEqual(['act']);
    expect(s.pending.map((t) => t.id)).toEqual(['pen-alta', 'pen-media']);
    expect(s.active[0].since).toBe('desde 10:32');
    expect(s.updatedAt).toBe('12:37');
    expect(s.notice).toBeNull();
  });

  it('marca las horas a partir de 4 h abiertas', () => {
    const at = (m: number) => buildReadyState([makeTask({ id: 'a', is_active: true, active_since: minutesAgo(m) })], fixtureAreas, NOW).active[0].forgottenHours;
    expect(at(239)).toBeNull();
    expect(at(240)).toBe(4);
    expect(at(330)).toBe(5);
  });

  it('avisa después de las 21:00 solo si algo sigue corriendo; un aviso de la acción manda', () => {
    const night = new Date('2026-01-21T03:05:00Z'); // 21:05
    const running = [makeTask({ id: 'a', is_active: true, active_since: minutesAgo(30, night) })];
    expect(buildReadyState(running, fixtureAreas, night).notice).toMatch(/21:00/);
    expect(buildReadyState([makeTask({ id: 'a' })], fixtureAreas, night).notice).toBeNull();
    expect(buildReadyState(running, fixtureAreas, night, 'La tarea ya no existe.').notice).toBe('La tarea ya no existe.');
  });

  it('con 3 activas ya no activa desde el widget (la app pide confirmar la 4ª)', () => {
    const active = (n: number) => Array.from({ length: n }, (_, i) => makeTask({ id: `a${i}`, is_active: true, active_since: minutesAgo(5) }));
    expect(buildReadyState(active(2), fixtureAreas, NOW).canActivate).toBe(true);
    expect(buildReadyState(active(3), fixtureAreas, NOW).canActivate).toBe(false);
  });

  it('limita las pendientes y usa el color de su área', () => {
    const many = Array.from({ length: MAX_PENDING + 3 }, (_, i) => makeTask({ id: `p${i}`, area_id: TEST_AREA_B_ID }));
    const s = buildReadyState(many, fixtureAreas, NOW);
    expect(s.pending).toHaveLength(MAX_PENDING);
    expect(s.pending[0].color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('sinceLabel', () => {
  it('lleva la fecha si empezó otro día de negocio', () => {
    expect(sinceLabel('2026-01-20T00:10:00Z', NOW)).toBe('desde Lun 19 ene 18:10');
    expect(sinceLabel(null, NOW)).toBe('');
  });
});

describe('parseRequest (datos que llegan del Intent)', () => {
  it('acepta las acciones conocidas', () => {
    expect(parseRequest('PAUSE', { taskId: 'x' })).toEqual({ action: 'PAUSE', taskId: 'x' });
    expect(parseRequest('PAUSE_ALL', {})).toEqual({ action: 'PAUSE_ALL' });
  });
  it('nunca convierte un toque incompleto en otra acción: solo actualiza', () => {
    expect(parseRequest('PAUSE', {})).toEqual({ action: 'REFRESH' });
    expect(parseRequest('ACTIVATE', { taskId: 7 })).toEqual({ action: 'REFRESH' });
    expect(parseRequest('BORRAR', { taskId: 'x' })).toEqual({ action: 'REFRESH' });
    expect(parseRequest(undefined, undefined)).toEqual({ action: 'REFRESH' });
  });
  it('los mensajes corresponden a la acción', () => {
    expect(busyMessage({ action: 'PAUSE_ALL' })).toBe('Pausando…');
    expect(failedMessage({ action: 'ACTIVATE' })).toMatch(/activó/);
  });
});
