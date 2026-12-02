import { useWindowDimensions } from 'react-native';

/** Ancho mínimo (px) del layout de escritorio: barra lateral + grid (P-011). */
export const DESKTOP_MIN_WIDTH = 1024;

export function isDesktopWidth(width: number): boolean {
  return width >= DESKTOP_MIN_WIDTH;
}

/** true en ventanas ≥ 1024 px (escritorio); false en celular. Se reevalúa al redimensionar. */
export function useIsDesktop(): boolean {
  const { width } = useWindowDimensions();
  return isDesktopWidth(width);
}
