import { registerWidgetTaskHandler, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { ActiveTasksWidget } from '@/components/widget/ActiveTasksWidget';
import { supabase } from '@/lib/supabase';
import { runWidgetRequest } from './run';
import { busyMessage, parseRequest, type WidgetState } from './snapshot';
import { syncWidget } from './sync';

/**
 * Manejador del widget. Android lo invoca al colocarlo, al cambiar su tamaño, cada 30 min y con cada
 * toque, aunque la app esté cerrada (tarea headless de React Native).
 */
export async function handleWidgetTask({ widgetInfo, widgetAction, clickAction, clickActionData, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  if (widgetAction === 'WIDGET_DELETED') return;
  const draw = (state: WidgetState) => renderWidget(<ActiveTasksWidget state={state} width={widgetInfo.width} height={widgetInfo.height} />);
  const request = widgetAction === 'WIDGET_CLICK' ? parseRequest(clickAction, clickActionData) : parseRequest('REFRESH', undefined);
  // Respuesta inmediata al toque: la red (Tailscale) puede tardar un par de segundos.
  if (widgetAction === 'WIDGET_CLICK') draw({ kind: 'busy', message: busyMessage(request) });
  draw(await runWidgetRequest(request));
}

registerWidgetTaskHandler(handleWidgetTask);

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') syncWidget(null);
});
