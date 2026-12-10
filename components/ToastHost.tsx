import { StyleSheet, Text, View } from 'react-native';
import { useBoard } from '@/hooks/useBoard';
import { colors, fonts, radius } from '@/theme/tokens';

/**
 * Confirmación breve sobre cualquier pantalla ("Guardado", P-020). No bloquea toques y se anuncia
 * a los lectores de pantalla; se borra sola (useBoard.showToast).
 */
export function ToastHost() {
  const { toast } = useBoard();
  if (!toast) return null;
  return (
    <View style={styles.host} pointerEvents="none">
      <View style={styles.toast} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="toast">
        <Text style={styles.text}>{toast}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center' },
  toast: { backgroundColor: colors.navy, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 18 },
  text: { fontFamily: fonts.textSemiBold, fontSize: 14, lineHeight: 18, color: colors.onNavy },
});
