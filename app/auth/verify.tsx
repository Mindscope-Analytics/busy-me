import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, FieldLabel, Input } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { authErrorMessage, normalizeOtp } from '@/lib/validators';
import { colors, fonts, type } from '@/theme/tokens';

const RESEND_COOLDOWN_S = 60;

export default function Verify() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const { verifyCode, requestCode } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function onVerify() {
    if (!email) return router.replace('/auth/login');
    if (!normalizeOtp(code)) return setError('El código debe tener 6 dígitos.');
    setBusy(true);
    setError('');
    try {
      await verifyCode(email, code);
      router.replace('/');
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    if (!email || cooldown > 0) return;
    try {
      await requestCode(email);
      setCooldown(RESEND_COOLDOWN_S);
    } catch (e) {
      setError(authErrorMessage(e));
    }
  }

  return (
    <View style={styles.center}>
      <Card padding={24} style={styles.card} testID="verify">
        <Text style={type.h2} accessibilityRole="header">
          Revisa tu correo
        </Text>
        <Text style={type.body}>Escribe el código que enviamos a {email}.</Text>
        <View style={styles.field}>
          <FieldLabel>Código</FieldLabel>
          <Input testID="otp" style={styles.otp} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} onSubmitEditing={onVerify} accessibilityLabel="Código de 6 dígitos" />
        </View>
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button label={busy ? 'Verificando…' : 'Entrar'} variant="primary" size="lg" onPress={() => void onVerify()} disabled={busy} />
        <Button label={cooldown > 0 ? `Reenviar código en ${cooldown}s` : 'Reenviar código'} variant="ghost" onPress={() => void onResend()} disabled={cooldown > 0} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  card: { width: '100%', maxWidth: 400, gap: 14 },
  field: { gap: 6 },
  otp: { fontFamily: fonts.mono, fontSize: 22, letterSpacing: 6, textAlign: 'center', height: 52 },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
