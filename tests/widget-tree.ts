/**
 * Recorre el JSX del widget igual que react-native-android-widget al dibujarlo (llama a cada
 * componente hasta llegar a sus primitivas) y junta los textos y las zonas tocables.
 */
import type { ReactElement } from 'react';

export interface WidgetClick {
  action: string;
  data: Record<string, unknown> | undefined;
  label: string | undefined;
}
interface Props {
  children?: unknown;
  text?: string;
  clickAction?: string;
  clickActionData?: Record<string, unknown>;
  accessibilityLabel?: string;
}
type Primitive = ((props: Props) => unknown) & { __name__?: string };

export function readWidget(root: ReactElement): { texts: string[]; clicks: WidgetClick[] } {
  const texts: string[] = [];
  const clicks: WidgetClick[] = [];
  const visit = (node: unknown): void => {
    if (!node) return;
    if (Array.isArray(node)) return node.forEach(visit);
    const element = node as ReactElement<Props>;
    const type = element.type as unknown as Primitive;
    if (!type.__name__) return visit(type(element.props));
    const { text, clickAction, clickActionData, accessibilityLabel, children } = element.props;
    if (text !== undefined) texts.push(text);
    if (clickAction) clicks.push({ action: clickAction, data: clickActionData, label: accessibilityLabel });
    visit(children);
  };
  visit(root);
  return { texts, clicks };
}
