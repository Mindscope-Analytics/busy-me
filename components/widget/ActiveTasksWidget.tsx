import type { ReactNode } from 'react';
import { FlexWidget, ListWidget, SvgWidget, TextWidget, type HexColor } from 'react-native-android-widget';
import type { WidgetRequest, WidgetState, WidgetTask } from '@/lib/widget/snapshot';
import { colors } from '@/theme/tokens';

/**
 * Widget "Tareas activas" (ADR-0018). No es una pantalla: react-native-android-widget llama a estas
 * funciones y dibuja el resultado como imagen con zonas tocables, así que no admite hooks ni
 * componentes de components/ui. Siempre navy: se lee igual con tema claro u oscuro.
 */
export interface ActiveTasksWidgetProps {
  state: WidgetState;
  /** Tamaño colocado, en dp. */
  width: number;
  height: number;
}

/** Por debajo de este ancho no caben título y botón en la misma fila. */
export const NARROW_WIDTH = 240;
const TOUCH = 48;

const hex = (c: string) => c as HexColor;
const icon = (body: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const PAUSE = '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
const PLAY = '<path d="M6 4l14 8-14 8z"/>';
const REFRESH = '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>';

const click = (request: WidgetRequest) => ({
  clickAction: request.action,
  clickActionData: request.taskId ? { taskId: request.taskId } : {},
});

/** Título del encabezado: "2 activas" · "1 activa" · "Nada corriendo". */
export function headline(activeCount: number): string {
  if (activeCount === 0) return 'Nada corriendo';
  return activeCount === 1 ? '1 activa' : `${activeCount} activas`;
}

/** Segunda línea de una activa; a partir de 4 h agrega cuánto lleva. */
export function activeDetail(task: WidgetTask): string {
  return task.forgottenHours === null ? task.since : `${task.since} · lleva ${task.forgottenHours} h`;
}

function Pill({ label, svg, request, accessibilityLabel, primary, wide }: { label: string; svg?: string; request: WidgetRequest | 'OPEN_APP'; accessibilityLabel?: string; primary?: boolean; wide?: boolean }) {
  return (
    <FlexWidget
      {...(request === 'OPEN_APP' ? { clickAction: 'OPEN_APP' } : click(request))}
      accessibilityLabel={accessibilityLabel ?? label}
      style={{
        height: TOUCH - 6,
        width: wide ? 'match_parent' : 'wrap_content',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 21,
        backgroundColor: hex(primary ? colors.cerulean : colors.navyRaised),
        borderWidth: 1,
        borderColor: hex(primary ? colors.cerulean : colors.navyBorder),
      }}
    >
      {svg ? <SvgWidget svg={icon(svg, colors.onNavy)} style={{ width: 16, height: 16, marginRight: 6 }} /> : null}
      <TextWidget text={label} maxLines={1} style={{ fontSize: 14, fontWeight: '600', color: hex(colors.onNavy) }} />
    </FlexWidget>
  );
}

function RefreshButton() {
  return (
    <FlexWidget {...click({ action: 'REFRESH' })} accessibilityLabel="Actualizar" style={{ width: TOUCH - 8, height: TOUCH - 6, alignItems: 'center', justifyContent: 'center' }}>
      <SvgWidget svg={icon(REFRESH, colors.onNavySecondary)} style={{ width: 18, height: 18 }} />
    </FlexWidget>
  );
}

function TaskRow({ task, active, canActivate }: { task: WidgetTask; active: boolean; canActivate: boolean }) {
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'wrap_content', flexDirection: 'row', alignItems: 'center', paddingVertical: 5 }}>
      <FlexWidget style={{ width: 8, height: 8, borderRadius: 4, marginRight: 10, backgroundColor: hex(task.color) }} />
      <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`Abrir Busy Me: ${task.title}`} style={{ flex: 1, height: 'wrap_content', flexDirection: 'column', marginRight: 10 }}>
        <TextWidget text={task.title} maxLines={active ? 1 : 2} truncate="END" style={{ fontSize: 15, fontWeight: active ? '600' : '400', color: hex(colors.onNavy) }} />
        {active ? (
          <TextWidget
            text={activeDetail(task)}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 12, marginTop: 2, color: hex(task.forgottenHours === null ? colors.onNavySecondary : colors.soonOnNavy) }}
          />
        ) : null}
      </FlexWidget>
      {active ? (
        <Pill label="Pausar" svg={PAUSE} request={{ action: 'PAUSE', taskId: task.id }} accessibilityLabel={`Pausar ${task.title}`} />
      ) : (
        <Pill label="Activar" svg={PLAY} request={canActivate ? { action: 'ACTIVATE', taskId: task.id } : 'OPEN_APP'} accessibilityLabel={canActivate ? `Activar ${task.title}` : `Abrir Busy Me para activar ${task.title}`} />
      )}
    </FlexWidget>
  );
}

function Notice({ text }: { text: string }) {
  return <TextWidget text={text} maxLines={2} truncate="END" style={{ fontSize: 12, color: hex(colors.soonOnNavy), marginBottom: 4 }} />;
}

function Narrow({ state }: { state: Extract<WidgetState, { kind: 'ready' }> }) {
  const [first] = state.active;
  const count = state.active.length;
  return (
    <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'column', justifyContent: 'space-between' }}>
      <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${headline(count)}. Abrir Busy Me`} style={{ width: 'match_parent', height: 'wrap_content', flexDirection: 'column' }}>
        <TextWidget text={headline(count)} maxLines={1} style={{ fontSize: 18, fontWeight: '700', color: hex(colors.onNavy) }} />
        {first ? <TextWidget text={first.title} maxLines={1} truncate="END" style={{ fontSize: 14, marginTop: 4, color: hex(colors.onNavyMuted) }} /> : null}
        {state.notice ? <Notice text={state.notice} /> : null}
        {first && !state.notice ? <TextWidget text={activeDetail(first)} maxLines={1} truncate="END" style={{ fontSize: 12, color: hex(first.forgottenHours === null ? colors.onNavySecondary : colors.soonOnNavy) }} /> : null}
      </FlexWidget>
      {count > 0 ? <Pill label={count > 1 ? 'Pausar todas' : 'Pausar'} svg={PAUSE} request={{ action: 'PAUSE_ALL' }} primary wide /> : <Pill label="Actualizar" svg={REFRESH} request={{ action: 'REFRESH' }} wide />}
    </FlexWidget>
  );
}

function Wide({ state }: { state: Extract<WidgetState, { kind: 'ready' }> }) {
  const rows = [
    ...state.active.map((t) => <TaskRow key={t.id} task={t} active canActivate />),
    ...(state.pending.length > 0 ? [<TextWidget key="pending" text="Pendientes" style={{ fontSize: 12, fontWeight: '600', marginTop: 6, color: hex(colors.onNavySecondary) }} />] : []),
    ...state.pending.map((t) => <TaskRow key={t.id} task={t} active={false} canActivate={state.canActivate} />),
  ];
  return (
    <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'column' }}>
      <FlexWidget style={{ width: 'match_parent', height: TOUCH - 4, flexDirection: 'row', alignItems: 'center' }}>
        <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${headline(state.active.length)}. Abrir Busy Me`} style={{ flex: 1, height: 'wrap_content', flexDirection: 'column' }}>
          <TextWidget text={headline(state.active.length)} maxLines={1} style={{ fontSize: 18, fontWeight: '700', color: hex(colors.onNavy) }} />
          <TextWidget text={`Leído a las ${state.updatedAt}`} maxLines={1} style={{ fontSize: 11, color: hex(colors.onNavySecondary) }} />
        </FlexWidget>
        <RefreshButton />
        {state.active.length > 1 ? <Pill label="Pausar todas" svg={PAUSE} request={{ action: 'PAUSE_ALL' }} primary /> : null}
      </FlexWidget>
      {state.notice ? <Notice text={state.notice} /> : null}
      {rows.length > 0 ? (
        <ListWidget style={{ width: 'match_parent', height: 'match_parent' }}>{rows}</ListWidget>
      ) : (
        <TextWidget text="No hay tareas iniciadas." style={{ fontSize: 14, marginTop: 8, color: hex(colors.onNavySecondary) }} />
      )}
    </FlexWidget>
  );
}

function Message({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'column', justifyContent: 'space-between' }}>
      <FlexWidget style={{ width: 'match_parent', height: 'wrap_content', flexDirection: 'column' }}>
        <TextWidget text={title} maxLines={2} truncate="END" style={{ fontSize: 16, fontWeight: '600', color: hex(colors.onNavy) }} />
        {detail ? <TextWidget text={detail} maxLines={2} truncate="END" style={{ fontSize: 13, marginTop: 4, color: hex(colors.onNavySecondary) }} /> : null}
      </FlexWidget>
      {children}
    </FlexWidget>
  );
}

function Body({ state, width }: { state: WidgetState; width: number }) {
  switch (state.kind) {
    case 'ready':
      return width < NARROW_WIDTH ? <Narrow state={state} /> : <Wide state={state} />;
    case 'busy':
      return <Message title={state.message} />;
    case 'signed-out':
      return (
        <Message title="Entra a Busy Me" detail="Aquí verás lo que está corriendo.">
          <Pill label="Abrir" request="OPEN_APP" primary wide />
        </Message>
      );
    case 'failed':
      return (
        <Message title={state.message} detail="Revisa Tailscale y que el servidor esté encendido.">
          <Pill label="Reintentar" svg={REFRESH} request={state.retry} primary wide />
        </Message>
      );
  }
}

export function ActiveTasksWidget({ state, width }: ActiveTasksWidgetProps) {
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', padding: 14, borderRadius: 24, backgroundColor: hex(colors.navy) }}>
      <Body state={state} width={width} />
    </FlexWidget>
  );
}
