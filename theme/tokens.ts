/**
 * Tokens del diseño v1 (P-011). Única fuente de colores, radios, espaciado y tipografías de la
 * app; las pantallas y los componentes de components/ui no escriben valores sueltos.
 *
 * Desviaciones respecto a la referencia, por contraste ≥ 4.5:1 (tests/contrast.test.ts):
 *  · cerulean #2E6FF2 → #2B6BF0: blanco sobre el original da 4.49:1; sobre el ajustado 4.70:1.
 *  · Los botones "Finalizar" usan tealDeep (#0B7A6C) de fondo, no teal (#12A594): blanco sobre
 *    teal da 3.07:1. teal se conserva como acento (puntos, chips, cronómetro en tarjeta clara).
 */
export const colors = {
  // Marca
  navy: '#0F1B2D',
  navyRaised: '#1C2B42',
  navyBorder: '#33435C',
  cerulean: '#2B6BF0',
  ceruleanHover: '#1D4FC0',
  ceruleanTint: '#E8F0FE',
  teal: '#12A594',
  tealDeep: '#0B7A6C',
  tealOnNavy: '#5EE0C2',

  // Superficies
  background: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F4F8',
  border: '#DCE3EC',
  borderDashed: '#C5D0DE',
  divider: '#EEF2F7',

  // Texto
  text: '#0F1B2D',
  textSecondary: '#5B6B82',
  onNavy: '#FFFFFF',
  onNavySecondary: '#9FB3CF',
  onNavyMuted: '#B8C6DA',
  onNavyDim: '#7E8FA8',

  // Vencimiento
  overdue: '#B42318',
  overdueBg: '#FDE8E6',
  soon: '#8A4B00',
  soonBg: '#FFF1DB',
  soonOnNavy: '#FFC97A',

  white: '#FFFFFF',
} as const;

/** Paleta de 8 colores de área (solo punto/acento; el usuario elige en Ajustes). */
export const AREA_PALETTE: readonly string[] = [
  '#2E6FF2', // cerulean
  '#12A594', // teal
  '#8B5CF6', // violeta
  '#E8590C', // naranja
  '#0891B2', // cian
  '#DB2777', // rosa
  '#B45309', // ámbar
  '#64748B', // pizarra
];

export const radius = { sm: 10, md: 12, lg: 14, xl: 16, sheet: 22, pill: 999 } as const;

/** Escala de espaciado base 4: space(3) = 12. */
export const space = (n: number): number => n * 4;

/**
 * Familias cargadas con @expo-google-fonts (theme/fonts.ts). En React Native el peso va en el
 * nombre de la familia: no combinar con fontWeight, que en web sintetizaría negritas.
 */
export const fonts = {
  text: 'Inter_400Regular',
  textMedium: 'Inter_500Medium',
  textSemiBold: 'Inter_600SemiBold',
  display: 'SpaceGrotesk_600SemiBold',
  displayMedium: 'SpaceGrotesk_500Medium',
  mono: 'JetBrainsMono_500Medium',
} as const;

/** Presets tipográficos de la referencia. */
export const type = {
  h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.28, color: colors.text },
  h1Desktop: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, color: colors.text },
  h2: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.text },
  sectionTitle: { fontFamily: fonts.textSemiBold, fontSize: 13, lineHeight: 18, letterSpacing: 0.78, textTransform: 'uppercase' as const, color: colors.textSecondary },
  eyebrow: { fontFamily: fonts.textMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.72, textTransform: 'uppercase' as const, color: colors.textSecondary },
  body: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, color: colors.text },
  bodyStrong: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 20, color: colors.text },
  title: { fontFamily: fonts.textSemiBold, fontSize: 15, lineHeight: 20, color: colors.text },
  caption: { fontFamily: fonts.text, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  label: { fontFamily: fonts.textSemiBold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  monoLg: { fontFamily: fonts.mono, fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums' as const] },
  monoXl: { fontFamily: fonts.mono, fontSize: 26, lineHeight: 32, fontVariant: ['tabular-nums' as const] },
  monoMd: { fontFamily: fonts.mono, fontSize: 16, lineHeight: 20, fontVariant: ['tabular-nums' as const] },
  monoSm: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums' as const] },
} as const;

/** Mezcla un color con blanco (0..1) para puntos de área sobre navy. */
export function tintForDark(hex: string, amount = 0.3): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const mix = (c: string) => Math.round(parseInt(c, 16) + (255 - parseInt(c, 16)) * amount).toString(16).padStart(2, '0');
  return `#${mix(m[1])}${mix(m[2])}${mix(m[3])}`;
}

export const shadow = {
  fab: { shadowColor: colors.cerulean, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  segment: { shadowColor: colors.navy, shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
} as const;
