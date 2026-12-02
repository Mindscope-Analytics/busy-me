/**
 * P-011: el corte celular/escritorio es 1024 px y se lee del ancho de la ventana.
 */
import { renderHook } from '@testing-library/react-native';
import { DESKTOP_MIN_WIDTH, isDesktopWidth, useIsDesktop } from '../theme/responsive';

// react-native expone useWindowDimensions con un getter perezoso: se mocka el módulo de origen.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const spy = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;

describe('responsive', () => {
  afterEach(() => jest.restoreAllMocks());

  it('isDesktopWidth: 1023 es celular, 1024 es escritorio', () => {
    expect(DESKTOP_MIN_WIDTH).toBe(1024);
    expect(isDesktopWidth(390)).toBe(false);
    expect(isDesktopWidth(1023)).toBe(false);
    expect(isDesktopWidth(1024)).toBe(true);
    expect(isDesktopWidth(1440)).toBe(true);
  });

  it('useIsDesktop sigue el ancho de la ventana', () => {
    spy.mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });
    expect(renderHook(() => useIsDesktop()).result.current).toBe(false);
    spy.mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
    expect(renderHook(() => useIsDesktop()).result.current).toBe(true);
  });
});
