/** El nombre del widget en app.config.ts (clase Java generada) y en el código debe ser el mismo. */
import type { ConfigContext } from 'expo/config';
import appConfig from '../app.config';
import { WIDGET_NAME } from '../lib/widget/types';

it('el plugin declara el widget que el código actualiza, con el periodo mínimo de Android', () => {
  const { plugins } = appConfig({ config: {} } as ConfigContext);
  const entry = plugins?.find((p) => Array.isArray(p) && p[0] === 'react-native-android-widget') as [string, { widgets: { name: string; updatePeriodMillis: number }[] }];
  expect(entry[1].widgets.map((w) => w.name)).toEqual([WIDGET_NAME]);
  expect(entry[1].widgets[0].updatePeriodMillis).toBe(30 * 60 * 1000);
});
