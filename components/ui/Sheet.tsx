import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/ui/IconButton';
import { useIsDesktop } from '@/theme/responsive';
import { colors, radius, type } from '@/theme/tokens';

export interface SheetFrameProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Pie fijo (botón principal) fuera del scroll. */
  footer?: ReactNode;
  testID?: string;
  /** Contenido que no debe hacer scroll (listas cortas). */
  scroll?: boolean;
}

/**
 * Marco visual de la hoja: inferior con asa en celular, diálogo centrado en escritorio. Lo usa
 * Sheet (dentro de un Modal) y la ruta task/new (a pantalla completa, sin Modal).
 */
export function SheetFrame({ title, onClose, children, footer, testID, scroll = true }: SheetFrameProps) {
  const desktop = useIsDesktop();
  const body = (
    <>
      <View style={styles.header}>
        <Text style={type.h2} accessibilityRole="header">
          {title}
        </Text>
        <IconButton icon={X} label="Cerrar" onPress={onClose} variant="subtle" size={36} testID={testID ? `${testID}-close` : undefined} />
      </View>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bounces={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={styles.content}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.backdropLayout, desktop && styles.backdropLayoutDesktop]} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" accessibilityRole="button" />
      <View style={[styles.frame, desktop ? styles.dialog : styles.bottom]} testID={testID} accessibilityViewIsModal>
        {!desktop ? <View style={styles.handle} accessibilityElementsHidden /> : null}
        {body}
      </View>
    </KeyboardAvoidingView>
  );
}

export interface SheetProps extends SheetFrameProps {
  visible: boolean;
}

/**
 * Hoja modal: inferior en celular, diálogo centrado en escritorio. Sin animación: en web el fundido
 * de salida del Modal dura 250 ms con pointer-events none, y un segundo toque en ese lapso caía
 * en el formulario de abajo (P-017).
 */
export function Sheet({ visible, ...rest }: SheetProps) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={rest.onClose}>
      <View style={styles.scrim}>
        <SheetFrame {...rest} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,27,45,0.55)' },
  backdropLayout: { flex: 1, justifyContent: 'flex-end' },
  backdropLayoutDesktop: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  frame: { backgroundColor: colors.surface, maxHeight: '92%' },
  bottom: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, paddingBottom: 24 },
  dialog: { width: '100%', maxWidth: 520, borderRadius: radius.xl, paddingTop: 20, paddingBottom: 24 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 18 },
  content: { paddingHorizontal: 20, gap: 18 },
  footer: { paddingHorizontal: 20, paddingTop: 18 },
});
