import { router } from 'expo-router';
import { Timer } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { Button, Card, FieldLabel, Input } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { authErrorMessage, normalizeEmail } from '@/lib/validators';
import { colors, fonts, type } from '@/theme/tokens';

export default function Login() {
  const { requestCode } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    const normalized = normalizeEmail(email);
    if (!normalized) return setError('El correo no es válido.');
    setBusy(true);
    setError('');
    try {
      await requestCode(normalized);
      router.push({ pathname: '/auth/verify', params: { email: normalized } });
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.center}>
      <Card padding={24} style={styles.card} testID="login">
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Timer size={16} color={colors.white} strokeWidth={2.2} />
          </View>
          <Text style={styles.brandText}>Busy Me</Text>
        </View>
        <Text style={type.h2} accessibilityRole="header">
          Entrar
        </Text>
        <Text style={type.body}>Te enviaremos un código de 6 dígitos a tu correo.</Text>
        <View style={styles.field}>
          <FieldLabel>Correo</FieldLabel>
          <Input testID="email" placeholder="tu@correo.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} onSubmitEditing={onSubmit} accessibilityLabel="Correo" />
        </View>
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button label={busy ? 'Enviando…' : 'Enviar código'} variant="primary" size="lg" onPress={() => void onSubmit()} disabled={busy} />
      </Card>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  card: { width: '100%', maxWidth: 400, gap: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  logo: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.cerulean, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  field: { gap: 6 },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
