import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, fonts, radius, type } from '@/theme/tokens';

/** Encabezado de sección: "ACTIVAS · 2" con acción opcional a la derecha. */
export function SectionHeader({ title, count, right, testID }: { title: string; count?: number; right?: ReactNode; testID?: string }) {
  return (
    <View style={styles.sectionHeader} testID={testID}>
      <Text style={type.sectionTitle} accessibilityRole="header">
        {title}
        {count !== undefined ? ` · ${count}` : ''}
      </Text>
      {right}
    </View>
  );
}

export interface CardProps {
  children: ReactNode;
  /** surface: blanca con borde. navy: oscura (activa principal). dashed: borde punteado (por iniciar). */
  tone?: 'surface' | 'navy' | 'dashed';
  padding?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

export function Card({ children, tone = 'surface', padding = 14, style, testID, accessibilityLabel }: CardProps) {
  return (
    <View style={[styles.card, styles[tone], paddingStyle(padding), style]} testID={testID} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

/**
 * El padding de Card se registra con StyleSheet.create (uno por valor) en vez de pasarse como
 * objeto inline: en react-native-web un objeto inline se emite como `style="padding:0px"` y pisa
 * los paddingVertical/paddingHorizontal que el consumidor pone en `style` (P-012: la tarjeta
 * activa compacta se dibujaba sin padding). Como clase, los longhands del consumidor ganan.
 */
const paddingStyles = new Map<number, ViewStyle>();
function paddingStyle(padding: number): ViewStyle {
  let s = paddingStyles.get(padding);
  if (!s) {
    s = StyleSheet.create({ p: { padding } }).p;
    paddingStyles.set(padding, s);
  }
  return s;
}

/** Estado vacío: una línea gris, discreta. */
export function Empty({ text, testID }: { text: string; testID?: string }) {
  return (
    <Text style={styles.empty} testID={testID}>
      {text}
    </Text>
  );
}

/** Aviso con acciones (cronómetro olvidado, "se guardó pero…"). */
export function Banner({ tone, text, actions, testID }: { tone: 'warn' | 'info'; text: string; actions: ReactNode; testID?: string }) {
  return (
    <View style={[styles.banner, tone === 'warn' ? styles.bannerWarn : styles.bannerInfo]} testID={testID} accessibilityRole="alert">
      <Text style={styles.bannerText}>{text}</Text>
      <View style={styles.bannerActions}>{actions}</View>
    </View>
  );
}

/** Etiqueta de campo (12 px, semibold, gris). */
export function FieldLabel({ children, nativeID }: { children: string; nativeID?: string }) {
  return (
    <Text style={type.label} nativeID={nativeID}>
      {children}
    </Text>
  );
}

/** Campo de texto del sistema: 46 px, radio 12, borde cerulean (2 px) al enfocar. */
export function Input({ style, onFocus, onBlur, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={colors.textSecondary}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[styles.input, props.multiline && styles.inputMultiline, focused && styles.inputFocused, style]}
    />
  );
}

/** Fila "etiqueta + descripción" con un control a la derecha (p. ej. el Switch). */
export function SettingRow({ title, description, control, nativeID, testID }: { title: string; description?: string; control: ReactNode; nativeID?: string; testID?: string }) {
  return (
    <View style={styles.settingRow} testID={testID}>
      <View style={styles.settingText} nativeID={nativeID}>
        <Text style={type.bodyStrong}>{title}</Text>
        {description ? <Text style={[type.caption, { marginTop: 2 }]}>{description}</Text> : null}
      </View>
      {control}
    </View>
  );
}

/** Punto de color de área (7–8 px). */
export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} accessibilityElementsHidden />;
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 },
  card: { borderRadius: radius.lg, borderWidth: 1 },
  surface: { backgroundColor: colors.surface, borderColor: colors.border },
  navy: { backgroundColor: colors.navy, borderColor: colors.navy },
  dashed: { backgroundColor: colors.surface, borderColor: colors.borderDashed, borderStyle: 'dashed' },
  empty: { fontFamily: fonts.text, fontSize: 13, lineHeight: 18, color: colors.textSecondary, paddingVertical: 6 },
  banner: { borderRadius: radius.md, padding: 12, gap: 10, borderWidth: 1 },
  bannerWarn: { backgroundColor: colors.soonBg, borderColor: '#F3D9A8' },
  bannerInfo: { backgroundColor: colors.ceruleanTint, borderColor: '#C7D9FB' },
  bannerText: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, color: colors.text },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // minWidth 0: en web un <input> no encoge por debajo de su ancho intrínseco dentro de una fila flex.
  input: { minWidth: 0, height: 46, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontFamily: fonts.text, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  inputMultiline: { height: undefined, minHeight: 88, paddingVertical: 10, textAlignVertical: 'top' },
  inputFocused: { borderWidth: 2, borderColor: colors.cerulean, paddingHorizontal: 11 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.background },
  settingText: { flex: 1, minWidth: 0 },
});
