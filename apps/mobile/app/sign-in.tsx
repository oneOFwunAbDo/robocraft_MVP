import { createApi } from '@friday/api-client';
import { SignInBody, SignUpBody } from '@friday/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { API_URL, useSession } from '../src/session';
import { useTheme } from '../src/theme';
import { Button } from '../src/ui';

type Mode = 'sign-up' | 'sign-in';
const auth = createApi({ baseUrl: API_URL, getToken: () => null });

export default function SignIn() {
  const t = useTheme();
  const session = useSession();
  const [mode, setMode] = useState<Mode>('sign-up');
  const [form, setForm] = useState({ name: '', businessName: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const input = (key: keyof typeof form, props: TextInputProps) => (
    <TextInput
      value={form[key]}
      onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
      placeholderTextColor={t.muted}
      style={[styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.card }]}
      {...props}
    />
  );

  const go = async () => {
    setError(null);
    const parsed = mode === 'sign-up' ? SignUpBody.safeParse(form) : SignInBody.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the form');
      return;
    }
    setBusy(true);
    try {
      const s = mode === 'sign-up' ? await auth.signUp(form) : await auth.signIn(form);
      await session.signIn(s.token);
      router.replace('/chat');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const tab = (m: Mode, label: string) => (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: mode === m }}
      onPress={() => {
        setMode(m);
        setError(null);
      }}
      style={[styles.tab, mode === m && { backgroundColor: t.card }]}
    >
      <Text style={{ color: mode === m ? t.ink : t.muted, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.paper }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={[styles.logo, { color: t.ink }]}>Friday</Text>
        <Text style={[styles.lead, { color: t.muted }]}>
          Your business partner. It works, and calls you when it needs you.
        </Text>
        <View style={[styles.tabs, { backgroundColor: t.line }]} accessibilityRole="tablist">
          {tab('sign-up', 'Create account')}
          {tab('sign-in', 'Sign in')}
        </View>
        <View style={styles.form}>
          {mode === 'sign-up' && (
            <>
              {input('name', { placeholder: 'Your name', autoComplete: 'name' })}
              {input('businessName', { placeholder: 'Business name', autoComplete: 'off' })}
            </>
          )}
          {input('email', {
            placeholder: 'Email',
            autoComplete: 'email',
            keyboardType: 'email-address',
            autoCapitalize: 'none',
            autoCorrect: false,
          })}
          {input('password', {
            placeholder: mode === 'sign-up' ? 'Password (8+ characters)' : 'Password',
            autoComplete: mode === 'sign-up' ? 'new-password' : 'current-password',
            secureTextEntry: true,
            autoCapitalize: 'none',
          })}
          {error && (
            <Text accessibilityRole="alert" style={{ color: t.bad }}>
              {error}
            </Text>
          )}
          <Button
            title={mode === 'sign-up' ? 'Create account' : 'Sign in'}
            onPress={() => void go()}
            busy={busy}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  logo: { fontSize: 34, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 16, textAlign: 'center', marginTop: 8, marginBottom: 28 },
  tabs: { flexDirection: 'row', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 9 },
  form: { gap: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
});
