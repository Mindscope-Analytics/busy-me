/** P-017: Ajustes › Reporte: el mes de inicio del año fiscal se lee del perfil y se guarda en profiles. */
jest.mock('@/lib/supabase', () => {
  const m = jest.requireActual<typeof import('./supabase-app-mock')>('./supabase-app-mock');
  const mock = m.createAppSupabaseMock({ signedIn: true, areas: m.fixtureAreas, profile: { fiscal_year_start_month: 4 } });
  return { supabase: mock.client, __mock: mock };
});

import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import '@/lib/supabase';
import { TEST_USER_ID, type createAppSupabaseMock } from './supabase-app-mock';

const mock = (jest.requireMock('@/lib/supabase') as { __mock: ReturnType<typeof createAppSupabaseMock> }).__mock;

describe('Ajustes › mes de inicio del año fiscal', () => {
  it('muestra el mes del perfil (abril) y guarda el elegido solo en la fila propia', async () => {
    renderRouter('./app', { initialUrl: '/settings' });
    await waitFor(() => expect(screen.getByTestId('fiscal-start-month')).toHaveTextContent('abril'));

    fireEvent.press(screen.getByTestId('fiscal-start-month'));
    fireEvent.press(screen.getByTestId('fiscal-start-month-option-10'));
    await waitFor(() => expect(mock.calls.filter((c) => c.table === 'profiles' && c.methods.includes('update'))).toHaveLength(1));
    const call = mock.calls.find((c) => c.table === 'profiles' && c.methods.includes('update'))!;
    expect(call.args[call.methods.indexOf('update')]).toEqual([{ fiscal_year_start_month: 10 }]);
    expect(call.args[call.methods.indexOf('eq')]).toEqual(['id', TEST_USER_ID]);
  });
});
