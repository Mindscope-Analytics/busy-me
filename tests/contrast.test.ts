/**
 * P-011: los pares de tokens que se usan como texto sobre fondo cumplen WCAG AA (≥ 4.5:1).
 * Si se cambia un token y rompe el contraste, este test lo detecta antes de que llegue a la UI.
 */
import { contrastRatio, relativeLuminance } from '../theme/contrast';
import { AREA_PALETTE, colors, tintForDark } from '../theme/tokens';

const AA = 4.5;

describe('contrastRatio', () => {
  it('blanco sobre negro = 21:1 y un color sobre sí mismo = 1:1', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#2B6BF0', '#2B6BF0')).toBe(1);
  });
  it('es simétrico', () => {
    expect(contrastRatio(colors.text, colors.surface)).toBe(contrastRatio(colors.surface, colors.text));
  });
  it('rechaza colores que no sean #rrggbb', () => {
    expect(() => relativeLuminance('blue')).toThrow();
  });
});

describe('pares de texto del diseño v1 (≥ 4.5:1)', () => {
  const pairs: [string, string, string][] = [
    ['texto sobre fondo', colors.text, colors.background],
    ['texto sobre superficie', colors.text, colors.surface],
    ['texto secundario sobre fondo', colors.textSecondary, colors.background],
    ['texto secundario sobre superficie', colors.textSecondary, colors.surface],
    ['texto secundario sobre superficie atenuada', colors.textSecondary, colors.surfaceMuted],
    ['blanco sobre navy', colors.onNavy, colors.navy],
    ['secundario sobre navy', colors.onNavySecondary, colors.navy],
    ['atenuado sobre navy', colors.onNavyMuted, colors.navy],
    ['tenue sobre navy', colors.onNavyDim, colors.navy],
    ['blanco sobre navy elevado', colors.onNavy, colors.navyRaised],
    ['cronómetro teal sobre navy', colors.tealOnNavy, colors.navy],
    ['ámbar sobre navy', colors.soonOnNavy, colors.navy],
    ['ámbar sobre navy elevado (aviso de cronómetro olvidado)', colors.soonOnNavy, colors.navyRaised],
    ['blanco sobre cerulean (botón primario)', colors.white, colors.cerulean],
    ['blanco sobre cerulean hover', colors.white, colors.ceruleanHover],
    ['texto del botón tint', colors.ceruleanHover, colors.ceruleanTint],
    ['blanco sobre teal profundo (Finalizar)', colors.white, colors.tealDeep],
    ['cronómetro teal sobre superficie', colors.tealDeep, colors.surface],
    ['vencida', colors.overdue, colors.overdueBg],
    ['vencida sobre superficie', colors.overdue, colors.surface],
    ['pronto', colors.soon, colors.soonBg],
    ['pronto sobre superficie', colors.soon, colors.surface],
    ['blanco sobre rojo (botón peligro)', colors.white, colors.overdue],
  ];
  it.each(pairs)('%s', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA);
  });
});

describe('paleta de áreas', () => {
  it('tiene 8 colores #rrggbb distintos e incluye cerulean, teal y violeta', () => {
    expect(AREA_PALETTE).toHaveLength(8);
    expect(new Set(AREA_PALETTE).size).toBe(8);
    for (const c of AREA_PALETTE) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(AREA_PALETTE).toEqual(expect.arrayContaining(['#2E6FF2', '#12A594', '#8B5CF6']));
  });
  it('cada color se distingue del fondo claro y del navy como acento (≥ 3:1, no es texto)', () => {
    for (const c of AREA_PALETTE) {
      expect(contrastRatio(c, colors.surface)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(tintForDark(c), colors.navy)).toBeGreaterThanOrEqual(3);
    }
  });
  it('tintForDark aclara y deja intacto un valor inválido', () => {
    expect(tintForDark('#000000', 0.5)).toBe('#808080');
    expect(tintForDark('rojo')).toBe('rojo');
  });
});
