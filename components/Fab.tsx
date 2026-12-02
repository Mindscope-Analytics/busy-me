import { Plus } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { colors, shadow } from '@/theme/tokens';

/** Botón flotante "+" (celular): 56 px, cerulean, radio 18, sombra. */
export function Fab({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={({ pressed }) => [styles.fab, pressed && styles.pressed]}>
      <Plus size={24} color={colors.white} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', right: 16, bottom: 16, width: 56, height: 56, borderRadius: 18, backgroundColor: colors.cerulean, alignItems: 'center', justifyContent: 'center', ...shadow.fab },
  pressed: { backgroundColor: colors.ceruleanHover },
});
