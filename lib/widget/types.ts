import type { Area, BoardTask } from '@/lib/types';

/** Lo que la app ya tiene en pantalla y el widget necesita para redibujarse sin otra consulta. */
export interface WidgetBoard {
  tasks: BoardTask[];
  areas: Pick<Area, 'id' | 'color'>[];
}

/** Nombre del widget: es también la clase Java que genera el plugin (app.config.ts). No cambiarlo: los widgets ya colocados dejarían de actualizarse. */
export const WIDGET_NAME = 'ActiveTasks';
