import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { useFonts } from 'expo-font';

/**
 * Fuentes del diseño v1: Inter (texto), Space Grotesk (títulos), JetBrains Mono (cronómetros).
 * Importaciones por peso (subpath) para no empaquetar las familias completas. Los nombres de
 * familia son los de theme/tokens.ts (fonts.*).
 */
export const FONT_MAP = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  JetBrainsMono_500Medium,
};

/** true cuando las fuentes están listas (o fallaron: se cae a la fuente del sistema). */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(FONT_MAP);
  return loaded || error !== null;
}
