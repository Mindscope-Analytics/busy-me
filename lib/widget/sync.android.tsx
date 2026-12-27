import { requestWidgetUpdate } from 'react-native-android-widget';
import { ActiveTasksWidget } from '@/components/widget/ActiveTasksWidget';
import { buildReadyState, type WidgetState } from './snapshot';
import { WIDGET_NAME, type WidgetBoard } from './types';

/**
 * Redibuja los widgets colocados con lo que la app acaba de leer (cada refresh del tablero, también
 * los que dispara Realtime). `null` = se cerró la sesión: quita las tareas de la pantalla de inicio.
 */
export function syncWidget(board: WidgetBoard | null): void {
  const state: WidgetState = board ? buildReadyState(board.tasks, board.areas, new Date()) : { kind: 'signed-out' };
  void requestWidgetUpdate({
    widgetName: WIDGET_NAME,
    renderWidget: (info) => <ActiveTasksWidget state={state} width={info.width} height={info.height} />,
  }).catch(() => undefined); // un widget que no se pudo dibujar no debe tocar la app
}
