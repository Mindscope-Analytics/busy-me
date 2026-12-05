/**
 * P-017: Completadas dice en pantalla el periodo que muestra; la búsqueda ignora fecha y estado,
 * lo anuncia y marca las tareas sin cerrar como "abierta".
 */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const old = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const mock = m.createAppSupabaseMock({
    signedIn: true,
    tasks: [
      m.makeTask({ id: 'don-recent', title: 'Tarea completada reciente', status: 'done', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
      m.makeTask({ id: 'don-old', title: 'Caso de soporte antiguo', status: 'done', completed_at: old, updated_at: old, requester_id: m.TEST_REQUESTER_ID }),
      m.makeTask({ id: 'pen-open', title: 'Caso de soporte abierto', status: 'started', updated_at: new Date().toISOString() }),
    ],
    areas: m.fixtureAreas,
    requesters: m.fixtureRequesters,
    // El reporte filtra por tiempo trabajado en el periodo: la reciente tiene 1 h hoy.
    today: [{ task_id: 'don-recent', day: m.todayYmd(), allocated_seconds: 3600 }],
  });
  return { supabase: mock.client, __mock: mock };
});

import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';

describe('Completadas › rango visible y búsqueda', () => {
  it('muestra el rango de 30 días y la búsqueda encuentra tareas fuera del periodo y abiertas', async () => {
    renderRouter('./app', { initialUrl: '/done' });
    await waitFor(() => expect(screen.getByTestId('task-don-recent')).toBeTruthy());
    expect(screen.getByTestId('range-label')).toHaveTextContent(/^Mostrando: Q[1-4] FY\d\d · \d{1,2} [a-z]{3} (\d{4} )?– \d{1,2} [a-z]{3} \d{4}$/);
    expect(screen.queryByTestId('task-don-old')).toBeNull();
    expect(screen.queryByTestId('task-pen-open')).toBeNull();

    fireEvent.changeText(screen.getByTestId('search'), 'soporte');
    expect(screen.getByTestId('range-label')).toHaveTextContent('Buscando en todas las fechas · 2 resultados');
    expect(screen.queryByTestId('task-don-recent')).toBeNull();
    expect(screen.getByTestId('task-don-old')).toBeTruthy();
    const open = screen.getByTestId('task-pen-open');
    expect(open).toHaveTextContent(/· abierta/);
    expect(screen.getAllByTestId('reopen')).toHaveLength(1);
    expect(screen.getAllByTestId('delete')).toHaveLength(1); // la abierta no ofrece Borrar

    // Por solicitante, sin acentos ni mayúsculas.
    fireEvent.changeText(screen.getByTestId('search'), 'SOLICITANTE 1');
    expect(screen.getByTestId('range-label')).toHaveTextContent(/· 1 resultado$/);
    expect(screen.getByTestId('task-don-old')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('search'), '');
    expect(screen.getByTestId('task-don-recent')).toBeTruthy();
    expect(screen.queryByTestId('task-don-old')).toBeNull();
  });
});
