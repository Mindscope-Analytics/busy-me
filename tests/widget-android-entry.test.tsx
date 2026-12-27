/** Registro del widget en Android (ADR-0018): eventos del sistema, sincronización y cierre de sesión. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

jest.mock('react-native-android-widget', () => ({
  ...jest.requireActual<typeof import('react-native-android-widget')>('react-native-android-widget'),
  registerWidgetTaskHandler: jest.fn(),
  requestWidgetUpdate: jest.fn(async () => undefined),
}));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: () => undefined } } })) } },
}));
jest.mock('@/lib/widget/run', () => ({ runWidgetRequest: jest.fn(async () => ({ kind: 'signed-out' })) }));
// jest corre como iOS: './sync' resolvería el archivo vacío; aquí se prueba el de Android.
jest.mock('@/lib/widget/sync', () => jest.requireActual('../lib/widget/sync.android'));

import type { ReactElement } from 'react';
import { registerWidgetTaskHandler, requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { supabase } from '@/lib/supabase';
import { handleWidgetTask } from '../lib/widget/register.android';
import { runWidgetRequest } from '../lib/widget/run';
import { syncWidget } from '../lib/widget/sync.android';
import { fixtureAreas, makeTask } from './supabase-app-mock';
import { readWidget } from './widget-tree';

const mockUpdate = requestWidgetUpdate as unknown as jest.Mock;
/** El oyente que register.android dejó en Supabase al cargarse. */
const emitAuth = (supabase.auth.onAuthStateChange as unknown as jest.Mock).mock.calls[0][0] as (event: string) => void;

const info = { widgetName: 'ActiveTasks', widgetId: 1, width: 360, height: 190 } as WidgetInfo;
async function run(props: Partial<WidgetTaskHandlerProps>) {
  const frames: string[][] = [];
  await handleWidgetTask({ widgetInfo: info, widgetAction: 'WIDGET_UPDATE', renderWidget: (w) => frames.push(readWidget(w as ReactElement).texts), ...props });
  return frames;
}

beforeEach(() => {
  (runWidgetRequest as jest.Mock).mockClear();
  mockUpdate.mockClear();
});

it('registra el manejador al cargar la app', () => {
  expect(registerWidgetTaskHandler).toHaveBeenCalledWith(handleWidgetTask);
});

it('un toque responde de inmediato y luego muestra el resultado', async () => {
  const frames = await run({ widgetAction: 'WIDGET_CLICK', clickAction: 'PAUSE', clickActionData: { taskId: 'x' } });
  expect(runWidgetRequest).toHaveBeenCalledWith({ action: 'PAUSE', taskId: 'x' });
  expect(frames).toHaveLength(2);
  expect(frames[0]).toEqual(['Pausando…']);
});

it('la actualización periódica solo lee; al quitarlo no hace nada', async () => {
  // Un clickAction ajeno a un toque no debe ejecutarse.
  expect(await run({ widgetAction: 'WIDGET_UPDATE', clickAction: 'PAUSE_ALL' })).toHaveLength(1);
  expect(runWidgetRequest).toHaveBeenCalledWith({ action: 'REFRESH' });
  (runWidgetRequest as jest.Mock).mockClear();
  expect(await run({ widgetAction: 'WIDGET_DELETED' })).toHaveLength(0);
  expect(runWidgetRequest).not.toHaveBeenCalled();
});

function lastSynced(): string[] {
  const props = mockUpdate.mock.calls.at(-1)?.[0] as { widgetName: string; renderWidget: (i: WidgetInfo) => ReactElement };
  expect(props.widgetName).toBe('ActiveTasks');
  return readWidget(props.renderWidget(info)).texts;
}

it('la app redibuja el widget con lo que acaba de leer y lo vacía al cerrar sesión', () => {
  syncWidget({ tasks: [makeTask({ id: 'a', title: 'Tarea en curso', is_active: true, active_since: new Date().toISOString() })], areas: fixtureAreas });
  expect(lastSynced()).toContain('Tarea en curso');
  emitAuth('TOKEN_REFRESHED');
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  emitAuth('SIGNED_OUT');
  expect(lastSynced()).toEqual(expect.arrayContaining(['Entra a Busy Me']));
  expect(lastSynced()).not.toContain('Tarea en curso');
});

it('cada archivo .android tiene su par con la MISMA extensión (Metro prueba .ts antes que .android.tsx)', () => {
  const files = readdirSync(join(__dirname, '../lib/widget'));
  const android = files.filter((f) => f.includes('.android.'));
  expect(android.length).toBeGreaterThan(0);
  for (const f of android) {
    expect(files).toContain(f.replace('.android', ''));
    expect(files.filter((g) => g.replace(/\.\w+$/, '') === f.replace(/\.android\.\w+$/, ''))).toHaveLength(1);
  }
});
